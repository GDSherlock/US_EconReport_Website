# Architecture

See [DATA_ARCHITECTURE.md](../DATA_ARCHITECTURE.md) for schema, API, update/recovery and deployment details.

- Local: source-backed batches → immutable snapshots + SQLite → FastAPI → existing SVG renderer.
- Production: SQLite → `var/export/macro/` → static Astro HTML and sanitized chart JSON → GitHub Pages.
- `src/data/macro/` is the retained immutable archive for migration, audit and clean CI reconstruction. Never hand-edit it.
- `backend/schema.sql` defines versioned series/observations/sources, releases, chart definitions and relationships. Original JSON bytes are retained for deterministic export.
- `backend/store.py` validates snapshots using the Node validator, then imports transactionally. API connections are read-only.
- `backend/app.py` exposes local query endpoints. `backend/providers/` reserves adapter contracts without live fetching.
- `chart-data.mjs` reads exported snapshots for builds; `chart-resolve.mjs` shares derivations between static builds and API clients. `chart-public.mjs` strips internal provenance.
- `src/pages/chart-data/[releaseId]/[chartId].json.js` generates public static chart payloads. Dev clients prefer the API, falling back to static JSON and embedded snapshots.
- Homepage remains the latest report through `ReportLayout`. Historical Markdown and pinned release IDs are preserved. Topic pages select the current release.
- `satteri-charts.mjs` includes shared chart modules in its cache key.
- Build prepares SQLite, exports, validates all exported releases and runs Astro. CI uploads only `dist/`.

Known limits: attribution is still Wind/Bloomberg and needs review before new providers; route checks have fixed report expectations; no forecast model or automatic fetching exists. Snapshot publication and SQLite sync are recoverable sequential steps, not a cross-storage transaction.
