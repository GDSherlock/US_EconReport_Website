# Architecture

See [DATA_ARCHITECTURE.md](../DATA_ARCHITECTURE.md) for schema, API, update/recovery and deployment details.

- Local: source-backed batches → immutable snapshots + SQLite → FastAPI → existing SVG renderer.
- Production: SQLite → `var/export/macro/` → static Astro HTML and sanitized chart JSON → GitHub Pages.
- `src/data/macro/` is the retained immutable archive for migration, audit and clean CI reconstruction. Never hand-edit it.
- `backend/schema.sql` defines versioned series/observations/sources, releases, chart definitions and relationships. Original JSON bytes are retained for deterministic export.
- `backend/store.py` validates snapshots using the Node validator, then imports transactionally. API connections are read-only.
- `backend/app.py` exposes local query endpoints. `backend/providers/` implements official clients and reviewed mappings; `backend/ingestion.py` produces validated immutable batches. See `DATA_INGESTION.md`.
- `chart-data.mjs` reads exported snapshots for builds; `chart-resolve.mjs` shares derivations between static builds and API clients. `chart-public.mjs` strips internal provenance.
- `src/pages/chart-data/[releaseId]/[locale]/[chartId].json.ts` generates public static chart payloads. Dev clients prefer the API, falling back to static JSON and embedded snapshots.
- Homepage remains the latest report through `ReportLayout`. Historical Markdown and pinned release IDs are preserved. Topic pages select the current release.
- `satteri-charts.mjs` includes shared chart modules in its cache key.
- Build prepares SQLite, exports, validates all exported releases and runs Astro. CI uploads only `dist/`.

Known limits: legacy/API differences are quarantined rather than automatically overwritten; weekly SOFR/OIS remains separate from official daily SOFR; route checks have fixed report expectations; no forecast model exists. Scheduled fetching requires remote workflow/Secrets activation. Snapshot publication and SQLite sync are recoverable sequential steps, not a cross-storage transaction.

Public publication adapters and bounded evidence extraction live in `backend/providers/publications.py` and `extraction_agent.py`. The independent runner is `backend/publication_refresh.py`; `update-publications.yml` schedules it and reports partial failures after preserving verified updates. Native frequency/calendars and historical source ownership remain unchanged.
