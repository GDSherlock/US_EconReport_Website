# Macro data architecture

## Two execution paths

Local: source evidence / future provider → validated batch → SQLite → FastAPI → existing chart renderer.

Production: SQLite → lossless JSON export → Astro build → public chart JSON + HTML/SVG → GitHub Pages. Pages never runs Python or contacts a provider.

`src/data/macro/` remains an immutable, version-controlled snapshot archive for migration, audit and reproducible CI. It is not removed. `var/macro.sqlite3` is the local query database; `var/export/macro/` is its generated build input. Both are ignored. A clean CI worker reconstructs the database from committed snapshots before export. **Local database changes alone do not reach production**: data updates must also have their immutable snapshots in the repository. No database binary is committed or uploaded.

## Setup and commands

Node >=22.19 and Python >=3.9 (CI: 3.12):

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci
npm run data:prepare
npm run dev
```

`dev` starts FastAPI on 127.0.0.1:8000 and Astro on 127.0.0.1:4321. Ctrl-C stops both. Astro proxies same-origin `/api` requests, including a configured Pages base path. The initial SVG is built from the SQLite export; interactive chart pages then prefer FastAPI with an explicit release ID. If the API fails, they use static chart JSON, with the embedded snapshot as the offline fallback. Historical report embeds remain fixed to their release.

```sh
npm run data:migrate                 # archive → SQLite, transactional/idempotent
npm run data:export                  # SQLite → var/export/macro
npm run data:prepare                 # both steps
npm run api                          # API only; database must already exist
npm run build                        # prepare → validate export → Astro build
npm run preview                      # production files, no API needed
npm run test:api
```

`PYTHON=/path/to/python` overrides the Python used by data/dev scripts. CLI accepts `--db`, `--source`, `--output`; `MACRO_DB_PATH` in `.env` changes the API database only (use matching CLI `--db`). `MACRO_DATA_ROOT` selects the Node reader root; normal production/dev scripts set this to the generated export. Direct diagnostic scripts default to the source archive.

## Schema (backend/schema.sql)

| Table | Key and role |
| --- | --- |
| `series` | Stable indicator ID |
| `series_versions` | SHA-256 object hash; indicator ID + metadata, including unit/frequency/adjustment/measure |
| `sources` | Version hash + sourceRef; complete provenance metadata |
| `observations` | Version hash + period; nullable value, status, sourceRef and original point payload (including sourcePublishedAt) |
| `releases` | Immutable release ID + all original release metadata |
| `release_series` | Release + indicator → exact series version |
| `charts` / `release_charts` | Immutable chart definitions and release membership |
| `settings` | Explicit current release pointer; latest does not mean maximum date |
| `files` | Byte-exact original JSON for deterministic exports, including additional metadata and quarantine files |

Foreign keys are enabled on every connection. Missing values remain null. Different vintages never overwrite each other. All imported JSON, even unreferenced immutable objects, is retained. Existing validation checks hashes, paths, dates, units and provenance before the transaction. Conflicting immutable files, rollback/fork of the current pointer and broken references fail the import; failures do not partially update query tables. API connections are read-only. `PRAGMA user_version=1` identifies this initial schema; future schema changes require an explicit migration.

The byte archive and relational rows are written together by the importer. Do not modify tables manually: direct SQL edits would bypass validation and make the archive disagree with query results.

## API

Interactive documentation: `http://127.0.0.1:8000/docs`.

| GET endpoint | Response |
| --- | --- |
| `/api/series?release_id=...` | Release ID + series metadata list |
| `/api/series/{id}?release_id=...` | Complete series, sources and observations |
| `/api/series/{id}/observations` | `observations`, `total`, `offset`, release/series IDs |
| `/api/releases/latest` | Current release metadata |
| `/api/releases/{id}` | Historical release metadata |
| `/api/charts/{id}?release_id=...` | Definition + referenced original series for the shared renderer |

Omitted `release_id` uses the current pointer. Observations accept inclusive `start` / `end` in the series' native period format (`YYYY-MM-DD`, `YYYY-MM`, `YYYY-Qn`), `limit` (1–100000, default 10000), `offset` (>=0). Unknown release/series/chart returns 404; invalid bounds/pagination 422; absent database 503. Chart and series detail endpoints return complete histories; paginate observations for analytical clients.

The API is a local research service, not an authenticated public deployment. Public GitHub Pages exposes only sanitized `/chart-data/{releaseId}/{chartId}.json`; raw provenance and source locators are excluded, using the same sanitizer as embedded payloads.

## Updating data and recovery

1. Prepare a source-backed batch using the existing `updates`, `newSeries`, `chartDefinitions` contract; retain revision reasons and source publication/retrieval dates.
2. `node scripts/update-macro-data.mjs --batch /path/batch.json --dry-run`.
3. `node scripts/update-macro-data.mjs --batch /path/batch.json --apply` writes immutable snapshots, then transactionally syncs SQLite and regenerates the export.
4. Run the verification sequence below. Reload local pages after updates; this is not a push subscription.
5. Commit/push only when explicitly requested. The deployment branch remains `update`.

Snapshot publication and SQLite sync span two storage systems. If synchronization fails after a snapshot was saved, the command reports failure; fix the cause and rerun `npm run data:prepare`. Never delete or rewrite old releases to recover. Import rejects an older/forked archive instead of silently rewinding a newer database. For a deliberate clean rebuild, use a new `--db` path and preserve the old database for inspection.

## Providers and secrets

`backend/providers/` defines a typed adapter contract and registrations for FRED, BLS, BEA and NY Fed. These are extension points, **not implemented live ingestion clients**. A future adapter produces the existing batch format and uses the same dry-run/apply validation path; it must not insert SQL rows directly. Add fixtures and verify mappings, units, revisions, frequency, missing values and publication dates before enabling fetches. Existing chart attribution remains Wind/Bloomberg; review attribution before introducing other providers.

Copy `.env.example` to `.env` for backend-only keys. Never use `PUBLIC_` / `VITE_` prefixes, embed keys in source URLs, log them, or put them in batches/snapshots. CI provider jobs, if added, read GitHub Secrets in the Python ingestion step only. Current deployment requires no provider credentials or network data fetches. `.env`, database files and derived exports are ignored and are outside `dist/`.

## Verification and deployment

```sh
npm test
npm run test:api
npm run check
npm run build
node scripts/check-chart-routes.mjs
PAGES_SITE=https://example.github.io PAGES_BASE_PATH=/macro npm run build
node scripts/check-chart-routes.mjs --base /macro
```

CI installs Node/Python dependencies, runs backend and Node tests, checks Astro, imports/exports data through `prebuild`, builds and validates the configured base-path routes, then uploads only `dist/` to Pages. No service, SQLite file or private snapshot archive is deployed.

Implementation references: [FastAPI testing](https://fastapi.tiangolo.com/tutorial/testing/) and [Vite proxy configuration](https://vite.dev/config/server-options/#server-proxy).
