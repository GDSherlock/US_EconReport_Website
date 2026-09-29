# Project overview

## Purpose

观澜 · 美国宏观周报 (Guanlan US Macro Weekly) is a personal research site in Chinese. Each week it publishes a long-form report on US liquidity, the economy, central-bank policy and major events. A versioned chart dataset backs the reports ("data & evidence layer"). SQLite and FastAPI serve local development. Production stays static on GitHub Pages, without a deployed backend or login. See [DATA_ARCHITECTURE.md](../DATA_ARCHITECTURE.md).

## Technology stack

| Item | Value | Source of truth |
| --- | --- | --- |
| Runtime | Node.js `>=22.19.0`. `.nvmrc` = `22`. CI uses Node 22. | `package.json` `engines`, `.nvmrc`, `deploy.yml` |
| Framework | Astro `^7.3.2` (7.3.2 installed), `output: 'static'`, `trailingSlash: 'always'` | `package.json`, `astro.config.mjs` |
| Markdown | `@astrojs/markdown-satteri` `0.4.1` (pinned), plus a custom mdast plugin for chart embeds | `astro.config.mjs`, `src/lib/satteri-charts.mjs` |
| Types / checks | TypeScript `^5.9.2` (strict preset), `@astrojs/check` `^0.9.4` | `package.json`, `tsconfig.json` |
| Tests | Node built-in test runner (`node --test`) | `package.json` `test` script |
| Charts | Custom server-side SVG renderer. No third-party chart library. | `src/lib/chart-render.mjs`, `chart-geometry.mjs` |
| Styling | Plain CSS (`global.css`, `charts.css`) plus scoped `<style>` blocks in `.astro` files | `src/styles/` |
| Package manager | npm with a committed `package-lock.json` (CI runs `npm ci`) | |
| Python | >=3.9; SQLite migration/export and FastAPI. CI uses 3.12. Excel adapter additionally needs openpyxl. | `backend/requirements.txt` |

Runtime dependencies are only `astro` and `@astrojs/markdown-satteri`. Do not add dependencies unless the user asks.

## Features that exist today

| Route | What it is | Source |
| --- | --- | --- |
| `/` | Latest published report, rendered in full (the report *is* the homepage) | `src/pages/index.astro` |
| `/report/YYYY-MM-DD/` | Permanent page for every published report | `src/pages/report/[date].astro` |
| `/archive/` | All published reports, grouped by year, newest first | `src/pages/archive.astro` |
| `/charts/` | Index of 7 chart topics | `src/pages/charts/index.astro` |
| `/charts/<topic>/` | All charts of one topic from the current data release. Topics: `liquidity`, `rates`, `growth`, `inflation`, `labor`, `housing`, `financial-conditions` | `src/pages/charts/[topic].astro` |
| `/contact/` | "关于与联系" (About & contact) plus disclaimer. Linked from the footer, not the main nav. | `src/pages/contact.astro` |
| 404 | Not-found page | `src/pages/404.astro` |

Other shipped behaviour:

- Reports can embed charts pinned to a specific data release.
- Chart pages have range buttons (1y/3y/5y/all), a date picker for the yield curve, hover readouts, and an accessible data table.

Current content, as of this document: 2 reports (`2026-09-05`, `2026-09-11`), 2 data releases (`bootstrap-20260911` → `international-20260911`, current), 66 series and 29 chart definitions. Run `npm run data:inventory` for live numbers. Do not trust this snapshot.

## Planned or not yet implemented

These items fit the site's long-term direction but **do not exist** in this checkout. Do not describe them as implemented.

- **Evaluation** page or section (e.g. scoring past calls against outcomes). No route, data, or component exists.
- A dedicated **About** route. About content currently lives at `/contact/`.
- **Provider coverage beyond the configured registry.** Official fetching exists for FRED, BLS, BEA, NY Fed SOFR, Treasury and six Bundesbank yields; additional data sources still need reviewed mappings/adapters. See `DATA_INGESTION.md`. Remote scheduling requires GitHub activation; local code alone is not a deployed schedule.
- **Forecast data.** The data model has no forecast/consensus field. Point statuses are only `observed`, `missing`, `provisional`.
- Note: `origin/master` has commits not on this `update` branch (e.g. bilingual pages and an English brand name). If those are merged, re-verify these docs.

## Data storage

- Reports: one Markdown file per report in `src/content/reports/`. The frontmatter is validated by `src/content.config.ts`.
- Chart data: SQLite in `var/macro.sqlite3`, generated build inputs in `var/export/macro/`, and immutable migration snapshots in `src/data/macro/` (`current.json`, `releases/`, `series/`, `charts/`). See [architecture.md](architecture.md).
- Published source attribution uses allowlisted provider names, retaining Wind/Bloomberg for legacy observations. Internal workbook filenames and cell locators are never rendered.

## Deployment target

GitHub Pages via GitHub Actions (`.github/workflows/deploy.yml`). The workflow runs on push to the **`update`** branch and on manual `workflow_dispatch`. The site origin and base path come from `actions/configure-pages` through the `PAGES_SITE` and `PAGES_BASE_PATH` env vars.

## Key directories

| Path | Contents |
| --- | --- |
| `src/pages/` | Routes (see table above) |
| `src/layouts/` | `BaseLayout` (shell, nav, footer), `ReportLayout` (home + report pages), `ChartLayout` (chart pages) |
| `src/components/` | `TableOfContents`, `Takeaways`, `MacroChart` |
| `src/lib/` | Report queries/utilities, chart data store, chart rendering, Markdown chart plugin, topic list |
| `src/scripts/chart-controls.ts` | Client-side chart interactivity |
| `src/content/reports/` | Report Markdown |
| `src/data/macro/` | Versioned chart data (never hand-edit) |
| `scripts/` | Data validation, update, inventory, route check, Excel bootstrap adapter and its column maps |
| `tests/` | `node --test` suites for reports, chart data, rendering, report embeds, international charts |
| `public/` | Static assets (`favicon.svg`) |
| `docs/` | **Git-ignored**, local only. It may hold the owner's agent prompts (`docs/Agent_workbook/`), specs and plans. It may be absent in other checkouts. Never commit it. |
