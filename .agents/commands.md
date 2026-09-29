# Commands

Run every command from the repository root with Node `>=22.19.0` (`nvm use` reads `.nvmrc` = `22`). If Astro cannot write its telemetry directory in a sandbox, prefix commands with `ASTRO_TELEMETRY_DISABLED=1`. CI sets this too.

## npm scripts (from `package.json`)

| Command | What it does |
| --- | --- |
| `npm ci` | Install exact dependencies from `package-lock.json` (same as CI) |
| `npm run dev` | SQLite prepare + FastAPI + Astro dev server on `http://127.0.0.1:4321/` |
| `npm test` | `node --test tests/*.test.mjs`: report selection, data store, rendering, report embeds |
| `npm run check` | `astro check`: Astro/TypeScript diagnostics |
| `npm run data:check` | Validate every release in `src/data/macro/releases/` plus the current release (hashes, periods, units, provenance, chart definitions) |
| `npm run build` | Runs `prebuild` (= SQLite prepare/export + exported data check) first, then `astro build` → `dist/` |
| `npm run preview` | Serve the built `dist/` on `http://127.0.0.1:4321/` |
| `npm run data:inventory` | Print a Markdown table of every series (latest valid period/value) and chart for the current release |

There is no lint script and no formatter config. Do not invent one.

## Scripts that are not npm scripts

| Command | Notes |
| --- | --- |
| `node scripts/check-chart-routes.mjs [--dist dist] [--base /]` | Post-build check of `dist/`: all 8 chart routes, every internal `href`/`src` target and anchor, base-path prefixes, report chart embeds. **Also run in CI.** It hard-codes the expectation that the latest report is `2026-09-11` (3 embedded charts) and that `2026-09-05` has none. Adding a newer report makes it fail until those expectations are updated. |
| `node scripts/update-macro-data.mjs --batch FILE --dry-run` | Preflight a data batch. Prints added/revised counts and writes nothing. |
| `node scripts/update-macro-data.mjs --batch FILE --apply` | Write a new immutable release and move `current.json`. Local only: it does not commit, push, or deploy. |
| `python3 scripts/import-macro-xlsx.py --input X.xlsx --edition YYYY-MM-DD --out FILE [--map ...] [--release-id ...]` | One-time, read-only Excel → batch adapter used for the bootstrap. Needs `openpyxl`. Not part of routine updates. |

## Base-path build (simulates the GitHub Pages project path)

```bash
PAGES_SITE=https://example.github.io PAGES_BASE_PATH=/macro npm run build
```

```bash
node scripts/check-chart-routes.mjs --base /macro
```

## What CI runs (`.github/workflows/deploy.yml`)

On push to `update` or manual dispatch: install Python dependencies → backend tests → `npm ci` → `npm test` → `npm run check` → `npm run build` (SQLite import/export + validation + Astro, with Pages origin/base) → route check → upload only `dist/` → `actions/deploy-pages`.

## Recommended verification before completing a change

Run all five (install `backend/requirements.txt` in `.venv` first):

```bash
npm test
```

```bash
npm run test:api
```

```bash
npm run check
```

```bash
npm run build
```

```bash
node scripts/check-chart-routes.mjs
```

- `npm run build` already includes `data:check`.
- For docs-only changes, `npm run check` and `npm run build` are enough to confirm nothing broke.
- If `check-chart-routes.mjs` fails *only* on its hard-coded latest-report expectations after a new report was added, say so explicitly. Do not report it as passing.
- For visual/UI changes, also run `npm run preview` and check the affected pages at desktop width and at ≤480px. Below 480px, charts switch to a separate narrow SVG.
- Report actual command output. Never claim a check passed without running it.

## SQLite and FastAPI

See [DATA_ARCHITECTURE.md](../DATA_ARCHITECTURE.md).

- `npm run data:migrate`: import immutable snapshots to SQLite.
- `npm run data:export`: SQLite → generated build JSON.
- `npm run data:prepare`: import + export, automatic before dev/build.
- `npm run api`: loopback FastAPI using the prepared database.
- `npm run test:api`: migration, integrity and API tests.
- CI additionally installs Python dependencies, runs backend tests and checks routes after building.
- Applying a batch now synchronizes SQLite/export after snapshot publication. If sync fails, recover with `npm run data:prepare`.

## Official-source updates

See [DATA_INGESTION.md](../DATA_INGESTION.md). `npm run data:fetch -- --dry-run` fetches all configured official sources and saves a sanitized batch/report in a temporary directory. `npm run data:fetch -- --apply` also preflights, publishes snapshots and syncs SQLite/export. Use `--providers fred bls bea nyfed treasury` to select sources explicitly. A provider failure aborts publication; a no-op creates no release. The separate `update-data.yml` workflow schedules acquisition, checks, validated data commits and deployment dispatch; deployment itself still builds offline from committed snapshots.

Public publications: `npm run data:publications -- --output var/publications-review` checks ISM, SCE, GSCPI, Michigan, Cboe, CARTS and Bundesbank independently; add `--apply` to publish validated updates. Exit 1 means at least one failed provider, even when others succeeded. See `DATA_INGESTION.md` for optional backend OpenRouter configuration.
