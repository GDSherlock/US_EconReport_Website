# MacroWatch · US Macro Weekly

[中文](./README.md) · **EN**

**Observing the economy. Understanding change.**

MacroWatch is a bilingual macroeconomic research site covering the US economy, liquidity, monetary policy and key developments. Each weekly report follows a research argument supported by data and analysis, helping readers understand what changed and what to watch next.

## Research-first reading

The homepage presents the latest complete report, moving from the title and summary through key takeaways, evidence and analysis to what to watch. Reports include a publication date, estimated reading time and table of contents. The research archive groups earlier issues by year in reverse chronological order.

The visual system uses a warm off-white background, serif headings, restrained accent colors, fine rules and generous spacing. Desktop pages pair the article with a sidebar contents list; mobile pages use a single column and collapsible contents. Chinese navigation reads “最新周报 / 研究归档 / 数据图表”; English navigation reads “Latest report / Archive / Charts”. A lightweight “中文 · EN” text selector identifies the current language.

Charts form the research evidence layer. Dedicated chart pages provide historical trends and methodology, while charts embedded in reports support the surrounding analysis. The research narrative remains central.

## Pages and language switching

| Page | Chinese URL | English URL |
| --- | --- | --- |
| Latest report | `/` | `/en/` |
| Research archive | `/archive/` | `/en/archive/` |
| Individual report | `/report/YYYY-MM-DD/` | `/en/report/YYYY-MM-DD/` |
| Chart index | `/charts/` | `/en/charts/` |
| Chart topic | `/charts/{topic}/` | `/en/charts/{topic}/` |
| About and contact | `/contact/` | `/en/contact/` |

Switching languages opens the same report or chart topic. Chart anchors are preserved; report sections map to their counterparts by their matching order in the two editions.

Both homepages select the issue dated most recently among published Chinese reports. If its English edition is missing or still a draft, the English homepage and issue page show a publication-pending notice and link to that issue in Chinese. The English archive retains the issue and marks its translation as pending. The site neither substitutes an older English issue nor generates a translation when a reader visits.

## Charts and indicator explanations

| Topic | Main measures |
| --- | --- |
| Liquidity | Financial liquidity proxy, Fed liabilities, TGA, reverse repos, weekly contributions, M2 growth and depository assets |
| Rates and yield curves | SOFR / OIS, US/German/Japanese yield curves, TIPS, term and international spreads |
| Growth and demand | GDP and ISM components, retail, income and consumption, NFIB, business activity, trade, productivity and current account |
| Inflation and costs | CPI components and annual weights, PCE, consumer expectations, supply chains and WTI |
| Employment and wages | Industry jobs and wages, participation, employment-population ratio, U1–U6, JOLTS and claims |
| Housing | Home transactions and prices, inventory, months supply, starts, mortgages, vacancies and ownership |
| Financial conditions | Financial conditions and stress, credit spreads, leverage, MOVE / VIX, dollar indices and currencies |

Charts offer historical range controls, accessible data tables and observation-date selection for yield curves. Research groups with multiple components provide an indicator selector. Default figures and tables are generated statically; versioned JSON histories load near the viewport. “Understanding this indicator” provides a short introduction beneath each chart, with expandable definitions, research uses, interpretation and limitations. Site-constructed or processed measures also explain their calculations and boundaries.

Both languages share chart components, historical observations and data releases. Report charts retain their declared release and date range. “View latest data and full history” opens the corresponding topic in the current language.

After initialization, an Agent adds or revises observations through standardized batches, retaining releases referenced by earlier reports. Public data sources are labeled Wind and Bloomberg. Data update dates remain distinct from each series’ latest reference period. Definition and methodology links in the indicator explanations describe the concepts separately from the historical data sources.

Report charts cover every Liquidity and high-frequency indicators and US economy subsection, plus the Federal Reserve section: 19 figures for September 11 and 14 for September 5, identical across languages. Treasury curves are pinned to September 10 and September 4 respectively. Historical charts retain an explicit notice that the later database may differ from the report text.

The existing NFIB, job openings, trade and selected employment, housing and ISM report-excerpt charts remain pinned in both historical issues. Only explicitly quoted observations are plotted; single points do not imply a trend. Immutable releases `report-excerpts-20260905` / `report-excerpts-20260911` do not replace `current.json`. These figures identify their source as report text excerpts and do not link to nonexistent Chart Pages. Their display translations live in `src/data/report-chart-copy.en.mjs`.

See the [report chart acceptance checklist](docs/report-chart-acceptance.md) for manual browser verification.

### Historical data expansion

The current release, `expanded-20260911`, contains **413 historical series and 75 chart definitions** within the same seven topic pages. All 474 source-column locations have a disposition: 347 new series, 66 reused, 14 duplicate or alternative-source comparisons, 22 redundant change columns, nine derived columns and 16 columns awaiting unit confirmation. CPI weights retain annual frequency.

Earlier releases and all 66 existing series objects are unchanged, as are report prose and pinned charts. The disputed OIS observation is not revised and is explicitly identified on its chart. Six future month-end observations are withheld. The 16 ambiguous-unit columns remain unpublished as requested. Missing source histories, including NFIB uncertainty, are recorded as gaps rather than fabricated.

- [Coverage, mapping and quality notes](docs/macro-expansion.md)
- Explicit mapping: `scripts/macro-expansion-map.json`
- Historical catalog and quality audit: `src/data/macro/catalog/`
- Expansion chart explanations and display translations: `src/data/macro-expansion-guides.mjs`, `src/data/macro-expansion-copy.en.mjs`

## Content and component structure

| Content | Maintenance location |
| --- | --- |
| Chinese reports | `src/content/reports/YYYY-MM-DD.md`, with `locale: zh` (the default for earlier reports) |
| English reports | `src/content/reports/en/YYYY-MM-DD.md`, with `locale: en` |
| Chinese indicator explanations | `src/data/indicator-guides.mjs` |
| English indicator explanations | `src/data/indicator-guides.en.mjs` |
| English chart display copy | `src/data/chart-copy.en.mjs` |
| Shared historical data and releases | `src/data/macro/` |
| Shared pages and layouts | `src/components/pages/`, `src/layouts/` |
| Language and URL helpers | `src/lib/i18n.mjs` |

Astro generates the site statically. Language-specific routes provide entry points into shared pages, layouts, chart rendering and interaction. Report prose and indicator explanations are edited separately. Publication dates associate report editions, and new reports require no manual route creation.

When updating a Chinese report, prepare a complete English edition and verify every number, unit conversion, comparison period and qualification. Preserve section hierarchy and order. Both editions must retain the same `chartId`, `releaseId`, `range`, `selectedPeriod` and chart order; translate only `caption` and `versionNote`. If the English edition cannot be completed, keep its missing-translation status explicit.

When adding charts or changing their associated indicators, update explanations and display copy in both languages. Validation checks explanation coverage, English chart copy and pinned chart references across report editions to prevent content or release mismatches.

Agent prompts for report formatting, English translation and data maintenance are kept locally in `docs/Agent_workbook/`; the report workflow starts with `01_周报正文更新_Prompt.md`. This directory remains ignored and is not included in repository commits. Browser acceptance follows the scope agreed for each task.

## Local development and validation

### Report automation

The local reporting CLI now supports full-release baselines, deterministic update detection and a Weekly Fact Pack. Historical reports have no authentic body-wide data baseline; use explicit initialization for the first inventory:

```sh
npm run report:prepare -- --start 2026-09-12 --end 2026-09-29 --initial
```

Artifacts live in `var/report-runs/<hash>/`; identical inputs reuse the same artifacts without creating data releases. Once a future published report explicitly pins `dataReleaseId` and `dataCutoff`, save its baseline with `npm run report:baseline -- --report YYYY-MM-DD`. Subsequent preparation selects the previous published report automatically. See [REPORT_AUTOMATION.md](REPORT_AUTOMATION.md) for architecture.

Phase two adds `report:research-plan`, `report:research-capture` and `report:research-validate`: export search tasks, fetch explicit public URLs, validate structured evidence, and produce section-specific writing inputs. Searches still require a connected researcher/agent; prompts are versioned separately and failed runs retain their audit artifacts. LLM prose generation and local publication remain unimplemented and publication stays disabled. See [REPORT_RESEARCH.md](REPORT_RESEARCH.md).

Requires Node.js **>= 22.19.0** and Python **>= 3.9**. Install backend dependencies before running the site; see the SQLite section below.

```sh
npm install
npm run dev
```

```sh
npm run data:inventory
npm test
npm run check
npm run build
node scripts/check-chart-routes.mjs
node scripts/check-i18n-routes.mjs
npm run preview
```

`data:inventory` lists the maintained indicators, latest valid periods and values, charts and their relationships. Builds automatically run data validation first; run the route checks after building.

For deployment under a subpath, configure `PAGES_BASE_PATH` and set the site URL with `PAGES_SITE`. Pass the corresponding `--base /subpath/` argument to both route-checking scripts. Local data updates, builds and previews do not automatically push or deploy the site.

Content is provided for research and discussion only and does not constitute investment advice. Contact details and the full disclaimer are available on the site’s “About & contact” page.

## SQLite data service and static deployment

Local development uses SQLite and FastAPI; production builds export SQLite to JSON before Astro renders the static GitHub Pages site. The bilingual pages, report embeds, grouped charts and deferred histories remain available. Immutable snapshots in `src/data/macro/` reconstruct the database; builds read `var/export/macro/`.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm run data:prepare
npm run test:api
```

`npm run dev` starts FastAPI and Astro. Chart controls prefer the pinned local API in development and fall back to localized static histories. Production uses static histories only. `npm run build` prepares and validates the export automatically. See [DATA_ARCHITECTURE.md](DATA_ARCHITECTURE.md) for API and recovery details. Official clients support FRED, BLS, BEA, NY Fed SOFR and U.S. Treasury yield curves. Run `npm run data:fetch -- --dry-run` to preflight or `--apply` to publish validated snapshots. See [DATA_INGESTION.md](DATA_INGESTION.md) for exact coverage, revision safeguards and prerequisites for activating scheduled GitHub updates.

Public official sources: `npm run data:publications -- --output var/publications-review` checks ISM, NY Fed SCE/GSCPI, Michigan, Cboe, Chicago Fed and Bundesbank independently. Add `--apply` to publish verified updates. Any provider failure makes the run fail while other providers continue. Optional OpenRouter assistance is restricted to evidence selection after ISM parsing fails; see [DATA_INGESTION.md](DATA_INGESTION.md).

Phase 3 adds structured local writing, controlled fact rendering, independent semantic review and immutable response caching. Run `npm run report:write -- --run <data-run> --research <validated-research-run>` with the existing OpenRouter configuration. Drafts stay in `var/`; publication remains disabled. A fully validated research bundle is required. See [REPORT_WRITING.md](REPORT_WRITING.md) for boundaries and recovery.

Phase 4 adds evidence-bound synthesis, report-level review, human approval tied to exact content, and recoverable local publication with automatic baseline registration. Commands: `report:review-plan`, `report:review`, `report:publish`. Initialization and unreviewed reports remain blocked. See [REPORT_PUBLICATION.md](REPORT_PUBLICATION.md).

Monthly release coverage: `report:calendar` prepares the full inventory and a draft calendar manifest; `report:readiness` checks official evidence, missing periods, nulls and cutoffs. Unchanged snapshots do not imply no official releases. Universal writing/publication binding is pending; a durable user-directed hold blocks the historical September 29 report. See [REPORT_READINESS.md](REPORT_READINESS.md) and [REPORT_DATA_PREPARATION.md](REPORT_DATA_PREPARATION.md) for live gaps and boundaries.
