# Repository rules

These rules are durable. When a task conflicts with one of them, stop and ask the user.

## Code changes

- Make the smallest scoped change that solves the task. Do not refactor, rename, reformat, or "tidy" unrelated code.
- Preserve current UI behaviour, layout, copy, and navigation unless the change is explicitly requested. The homepage renders the latest report through `ReportLayout` with `isHome`. Do not restructure it without being asked.
- Follow existing conventions:
  - `src/lib/*.mjs` uses terse ESM with JSDoc where present.
  - `.astro` files use typed `Props` interfaces.
  - Internal links go through `href()` from `src/lib/reports.ts` so the Pages base path works.
  - UI copy is Simplified Chinese.
- Do not add dependencies, frameworks, CSS libraries, or chart libraries unless the user asks.
- Validation lives in `src/lib/chart-data.mjs` and `src/content.config.ts`. Extend it there rather than bypassing it. Behaviour changes to data/report logic need a matching test in `tests/`.

## Data (SQLite and immutable snapshots)

- **Never invent macroeconomic numbers.** Every value needs an explicit source the user supplied or pointed to. Never fill values from memory, interpolation, forward-fill, or zero-fill.
- **Never hand-edit** `current.json`, `releases/*.json`, `series/*.json`, or `charts/*.json`. Objects are content-addressed by SHA-256, and releases are immutable. The only write path is `scripts/update-macro-data.mjs` (dry-run first, then apply).
- Every batch creates a new, unique `releaseId`. Old releases stay, because published reports pin them.
- Classify every incoming point. The update script counts added vs. revised points, and you must know why each revision happens.
  - **New observation**: a period not yet in the series.
  - **Official revision**: an existing period with a different value. The batch `reason` is required.
  - **Provisional → final**: a `provisional` point replaced by an `observed` one. The script treats this as a revision, so give a reason.
  - **Forecast → actual**: the data model has no forecast field. Never store forecasts or consensus as observations.
- Points cannot be deleted through the update script. If a point must be removed, stop and ask the user.
- A change in unit, frequency, seasonal adjustment, or meaning requires a **new `seriesId`**. The script rejects semantic changes to an existing series.
- Keep chronology valid: periods must be ascending, unique, and no later than the release date. The single exception is a monthly `provisional` point for the current month.
- Period formats: daily/weekly `YYYY-MM-DD`, monthly `YYYY-MM`, quarterly `YYYY-Qn`.
- Missing values are `value: null, status: "missing"`.
- Preserve source metadata. Each point's `sourceRef` must resolve to a `sources` entry with `label`, `locator`, and `retrievedAt`. A new source gets a new `sourceRef` key; never redefine an existing one. `sourcePublishedAt` is the real publication date or `null`. Never substitute the period end or the retrieval date.
- Unit conventions:
  - `百万美元` is stored as-is and displayed as `亿美元` (÷100).
  - A percent is written `3.64`, not `0.0364`.
  - Derived spreads are in `bp`. Do not mix bp and percentage points.

## Reports (`src/content/reports/`)

- One Markdown file per report, named `YYYY-MM-DD.md`. The frontmatter `date` is unique and determines the route.
- A new weekly report is a **new file**. Never overwrite or repurpose an earlier report to "become" the latest one. The latest report is derived by date sort. There is no separate latest file.
- Do not edit a published report's text, numbers, or chart `releaseId` unless the user explicitly asks for a correction. If report numbers conflict with the dataset, flag the conflict. Do not silently change either side.
- Research content belongs in Markdown and frontmatter. Do not put report prose, numbers, or takeaways into components or layouts.
- `draft: true` hides a report from the homepage, archive, and routes. Dates are not a scheduling mechanism: every `draft: false` report is published on the next build.

## Charts

- Charts render from the SQLite export through `resolveChart()` or the local read API through shared `resolveChartData()`. Never hard-code economic observations in components, pages, the renderer, or client scripts.
- Chart definitions are data. Add or change them through a batch's `chartDefinitions` with an increased `version`, not through page code.
- Keep units, periods, and provenance intact. Series in one panel must share frequency and unit. Split them into separate panels otherwise.
- Do not duplicate a dataset under a second `seriesId` or copy data into other files.
- Public source labels come from the allowlist in `chart-public.mjs`: legacy Wind/Bloomberg plus actual official providers. Workbook filenames, cell locators and credential-bearing URLs must never reach public payloads or HTML. Add provenance and review attribution when introducing a provider.
- Reuse the existing SVG renderer (`chart-render.mjs`, `chart-geometry.mjs`, `chart-controls.ts`). Keep both wide and narrow (≤480px) outputs working.

## Git and deployment

- Do not commit, push, merge, or open PRs unless the user asks. **A push to `update` triggers a production deploy.**
- Do not modify `.github/workflows/deploy.yml` unless the task requires it. Keep its assumptions: `update` branch trigger, Node 22, `npm ci` → test → check → build, `PAGES_SITE`/`PAGES_BASE_PATH` from `configure-pages`, and deployment to the `github-pages` environment.
- Never edit generated output: `dist/`, `.astro/`. Both are git-ignored.
- `docs/` is intentionally git-ignored. Do not change `.gitignore` to include it, and do not `git add -f` anything under it.
- Do not commit stray artifacts (`__pycache__/`, batch JSON files, Excel files) or unrelated working-tree changes.

## Database rules

- Read `DATA_ARCHITECTURE.md` before data-layer changes. Do not directly mutate SQL tables; use validated batches and the importer so normalized rows and exact snapshots remain consistent.
- Preserve release-version links, nulls and provenance. Import conflicts must roll back.
- Build/dev use generated `var/export/macro/`; never hand-edit it. Keep SQLite and `.venv` out of Git and `dist`.
- Run backend tests alongside Node tests/check/build/route checks.
- Keys are backend environment variables only. Official ingestion uses `backend/ingestion.py` and `backend/providers/series-mappings.json`; see `DATA_INGESTION.md`. Never claim a live fetch, scheduled run or deployment succeeded based only on offline tests.
