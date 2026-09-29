# Official macro data updates

The reviewed registry `backend/providers/series-mappings.json` contains 128 targets: 109 for FRED, BLS, BEA, NY Fed SOFR and U.S. Treasury yields, 13 for ISM, NY Fed SCE/GSCPI, Michigan, Cboe and Chicago Fed publications, and six Bundesbank yields. Three targets use new definitions: official daily SOFR, official daily VIX and the CARTS weekly retail index. This is not coverage of the entire macro database; configured adapters do not imply that every live source is currently accessible.

## Run locally

Install the existing Python requirements in `.venv`, use Node >=22.19, and set
`FRED_API_KEY`, `BLS_API_KEY`, `BEA_API_KEY` in the repository-root `.env`.
Environment variables take precedence over `.env`. SOFR and Treasury require no
key. Do not put keys in frontend environment variables, source locators, URLs,
Git, or audit files.

```sh
npm run data:fetch -- --dry-run
npm run data:fetch -- --apply
```

Both commands fetch official data. The first saves a reviewable batch,
per-series audit and successful Node preflight in a private temporary directory
whose path is printed. The second also preflights, publishes the immutable
release through `scripts/update-macro-data.mjs`, and synchronizes SQLite/export.
Neither command commits, pushes, or deploys.

To inspect a subset or use an explicit date window:

```sh
npm run data:fetch -- --providers treasury nyfed --start 2024-01-01 --dry-run
```

`--providers` is an explicit partial-source request; the default requires every
configured source to succeed. `--output /tmp/macro-audit-unique` selects a local
audit directory. `--as-of YYYY-MM-DD` caps observations; it is **not** a historical
vintage query (provider responses contain the latest revisions). `--release-id`
can assign an immutable ID; the default is `official-<UTC timestamp>`.

The default fetch starts January 1 three calendar years ago. This provides
calendar-aligned lags for growth calculations and a recent revision window;
it does not rescan every historical observation. Use an earlier `--start` for
an intentional wider revision check. A request starting after an existing
series' latest period is rejected to avoid creating a gap.

## Exact coverage

- **FRED, 3:** Fed liabilities (`WLTLECL`), TGA weekly average (`WTREGEN`),
  total reverse repos (`WLRRAL`). Units stay USD million. Neither Wednesday
  TGA levels nor overnight reverse repo operation volume is substituted.
- **BLS, 11:** unemployment; nonfarm monthly change and its three-month mean;
  hourly earnings monthly/yearly growth; headline/core CPI yearly growth;
  seasonally adjusted headline CPI yearly growth; headline/core monthly CPI;
  total JOLTS openings. Sectoral employment/wages/JOLTS and detailed CPI are
  outside the configured scope. CES stock changes and JOLTS levels convert
  thousands to ten-thousands; CPI and earnings growth use the exact calendar lag.
- **BEA, 77:** 73 GDP growth/component/contribution series (`T10101`, `T10102`,
  `T10106`), PCE/core PCE inflation (`T20804`, lines 1/25), personal income and
  nominal PCE monthly growth (`T20600`, lines 1/29). The registry checks returned
  line descriptions, series codes and available unit/metric metadata. Chained
  dollar levels produce year-over-year growth; contributions use the official
  contribution table, not an estimated weighting formula.
- **Treasury, 17:** nominal 1/2/3/6-month and 1/2/3/5/7/10/20/30-year par yields;
  real 5/7/10/20/30-year par yields. Uses the official annual XML feeds, including
  `BC_2MONTH`, without requiring a FRED alias. Existing weekly yield series and
  the ambiguous `tips-long` series are not automatically resampled or replaced.
- **NY Fed, 1:** `sofr-daily-official`, a new daily series using `effectiveDate`.
  The existing `sofr-ois` chart receives a separate daily panel in a new chart
  version. The legacy weekly SOFR and OIS values are not equivalent to the daily
  source and remain unchanged, including the existing OIS conflict note.

Every mapping specifies its target definition, transform, precision and source
identifier. Changes to unit, frequency or meaning require a new series ID.
The registry's version/hash is stored in provenance so a changed mapping cannot
automatically revise observations belonging to another mapping.

## Data handling and review

1. Fetch from fixed official hosts; timeout and retry network errors, HTTP 429
   and selected server errors. Do not follow redirects carrying credentials.
   API-level errors inside HTTP 200, malformed responses, missing requested
   series/fields and changed metadata fail the run. HTTP 403 is a failure, not
   an empty dataset or a reason to fabricate values.
2. Calculate calendar-aligned growth/differences. Missing operands remain
   missing; absent lag periods are not bridged. Ignore BLS `M13` annual averages.
   Preserve preliminary status, including when a growth calculation uses a
   preliminary denominator. Do not interpolate or forward-fill non-trading days.
3. Exclude unfinished periods except explicitly provisional current-month
   observations. Source publication dates stay null when the API does not
   establish them; observation dates are not fabricated publication dates.
4. Compare against the current immutable snapshot. Equal value/status is a
   no-op. Append new periods; automatically revise only observations previously
   produced by the same provider **and mapping hash**. Legacy Excel differences,
   historical gaps, mapping changes and withdrawals of a valid official value
   are quarantined in the audit report. Legacy conflicts do not prevent new
   observations from the reviewed mapping being appended, but are never silently
   accepted as official revisions of legacy values.
5. Apply through the existing Node validator. A parent-release guard rejects a
   batch if the current pointer changed after fetching. A local lock prevents
   concurrent ingestion commands. Historical reports, snapshots and chart
   versions remain immutable. No new release is created for a no-op.
6. The existing importer updates normalized SQLite rows and the byte archive;
   export produces static build inputs. FastAPI remains a read-only data service.

Audit `report.json` includes per-series added/revised/unchanged counts, fetched
periods, mapping hashes and quarantined differences. `batch.json` contains only
sanitized data/provenance. BEA's echoed request is never saved; HTTP response
bodies/credential-bearing URLs are never included in error messages. A source's
`fileSha256` is the hash of canonical parsed observations, not an assertion that
a workbook was downloaded. Missing or quarantined indicators should not be
reported as refreshed merely because the release date advanced.

## Scheduled updates and GitHub Pages

`.github/workflows/update-data.yml` runs daily at 01:30 UTC and supports manual
Actions dispatch. It checks out `update`, installs the existing dependencies,
fetches all configured sources, preflights/applies, and runs backend tests, Node
tests, Astro checks, build and route checks. Only after those pass does it commit
new snapshots and push `update`, then explicitly dispatch `deploy.yml`. The
explicit dispatch is necessary because pushes using `GITHUB_TOKEN` do not start
ordinary push workflows. A no-op skips commit/build/deployment. Failed acquisition
never publishes a partial batch. Concurrent remote branch changes reject the
push; the workflow never force-pushes.

Activation prerequisites:

- The workflow must be present on the repository's default branch for scheduled
  events; the implementation must also exist on `update`, which it checks out.
- Configure repository Secrets `FRED_API_KEY`, `BLS_API_KEY`, `BEA_API_KEY`.
- Permit the job's `contents: write` and `actions: write`; branch protection must
  allow the intended bot update. A protected branch rejection is surfaced as a
  failed run, not bypassed.
- `deploy.yml` must be available for dispatch on `update` and Pages configured.

Each run retains the sanitized audit report for 30 days, including on failure.
A deployment-dispatch failure after a successful snapshot push can be recovered
by manually running `deploy.yml` on `update`; the data commit is already saved.
A local snapshot/SQLite synchronization failure is recovered with
`npm run data:prepare`. No SQLite binary, backend code, key or raw provenance is
uploaded in the Pages artifact. Chart source labels are allowlisted provider
names; mixed histories retain the Wind/Bloomberg attribution alongside official
sources. Report excerpts retain their report-source label.

## Verification

```sh
npm run test:api
npm test
npm run check
npm run build
node scripts/check-chart-routes.mjs
```

Tests use synthetic observations and temporary databases for deterministic
failure, revision, no-op, stale-parent, API and export checks. Live dry runs are
separate verification and require network access/valid keys. A passing offline
test suite is not evidence that a live provider or scheduled deployment ran.

Official specifications: [FRED](https://fred.stlouisfed.org/docs/api/fred/series_observations.html),
[BLS](https://www.bls.gov/developers/api_signature_v2.htm),
[BEA](https://apps.bea.gov/api/_pdf/bea_web_service_api_user_guide.pdf),
[NY Fed](https://markets.newyorkfed.org/static/docs/markets-api.html),
[Treasury XML](https://home.treasury.gov/treasury-daily-interest-rate-xml-feed).

## Public publications and scheduled extraction

`backend/providers/publications.py` adds 13 target mappings to the same validated batch pipeline. It uses public official downloads and adds no Python dependency. Source bytes are hashed; actual URLs and mapping identity are retained privately in snapshot provenance. Public chart payloads expose only allowlisted provider names.

| Provider selection | Covered series | Acquisition and definition |
| --- | --- | --- |
| `ism` | Manufacturing and Services headline PMI | Discover each sector's `View Report` link on the public [ISM PMI Reports homepage](https://www.ismworld.org/supply-management-news-and-reports/reports/ism-pmi-reports/), then read the matching PMI row and month/year from that report's `At a Glance` table. If that public entry is unavailable, check the public ISM Reports index, the previous month's direct report path, then the corresponding Inside Supply Management PMI roundup article with explicit sector/month/year and PMI value. Authentication pages are never fetched; components are not included. |
| `nyfed-sce` | Median inflation expectations at 1, 3 and 5 years | Official [SCE chart workbook](https://www.newyorkfed.org/microeconomics/sce), exact sheet and median-density column headers; never substitute point-prediction or demographic columns. Retain existing six-decimal precision. |
| `nyfed-gscpi` | GSCPI | Official [interactive data](https://www.newyorkfed.org/research/policy/gscpi), latest available vintage column; row dates are observation months, column dates are vintages. |
| `michigan` | Sentiment, current conditions, expectations, 1-year and 5-year inflation expectations | Official [monthly CSV tables](https://www.sca.isr.umich.edu/tables.html); homepage release heading identifies preliminary/final status. Unknown status or inconsistent month fails. |
| `cboe` | `vix-daily-official` | Official [VIX history](https://www.cboe.com/tradable-products/vix/vix-historical-data), daily CLOSE, without inferring the sampling of legacy weekly `vix`. Separate panel under market volatility. |
| `chicagofed` | `chicago-retail-weekly` | Official [CARTS weekly index](https://www.chicagofed.org/research/data/carts/current-data), nominal retail and food services excluding autos, millions of dollars at a seasonally adjusted monthly rate. Preserve the native day 7/14/21/28 labels; do not convert them to Sundays or import `Projection for MARTS`. Separate weekly-activity panel; not a replacement for Redbook or WEI. |
| `bundesbank` | German 2, 5, 7, 10, 15 and 30-year federal-security yields | Official [Bundesbank SDMX CSV](https://www.bundesbank.de/en/statistics/money-and-capital-markets/interest-rates-and-yields/daily-yields-of-current-federal-securities-772220) for the current federal security of each stated original maturity. Require exact series ID, daily frequency and percent unit. All six matched the existing workbook on 2026-09-10; older discrepancies and missing dates remain quarantined. |

```sh
# All public providers independently. Exit 1 if ANY provider fails; keep each audit report.
npm run data:publications -- --output var/publications-review
npm run data:publications -- --apply --output var/publications-refresh
# Or an atomic selection using the original CLI:
npm run data:fetch -- --dry-run --providers nyfed-sce nyfed-gscpi michigan
npm run data:fetch -- --apply --providers cboe chicagofed
```

The independent runner includes Bundesbank and continues after a provider failure; each successful `--apply` creates its own release only when data change. It never masks a failure as a no-op. Each report records latest fetched/eligible periods, deferred points, age and quarantined conflicts. Publications older than the reviewed mapping's `maxAgeDays` fail closed (monthly 65 days, daily VIX 7 days, CARTS 50 days, Bundesbank 10 days). These are failure thresholds, not promises of expected release dates.

Other reviewed sources are not wired as automatic publishers yet: NAR's [Existing-Home Sales page](https://www.nar.realtor/research-and-statistics/housing-statistics/existing-home-sales) explicitly restricts storage and redistribution without consent for non-members; the NFIB report HTML returned HTTP 403 to the backend client, while its documented [SBET API](https://www.nfib-sbet.org/Developers.html) returned an empty result or timed out in live tests and has not passed a source/overlap validation; the BOJ API requires a reviewed series code and a definition matching the existing data (the existing Japan bond series is not inferred from unrelated BOJ statistics), and its [API notice](https://www.stat-search.boj.or.jp/info/api_notice_en.pdf) requests release notification and visible credit for services using it; ChinaBond's public yield-curve page directs data-product users to obtain permission. These failures and source rights must be resolved before scheduled publication, not bypassed or silently replaced with another provider.

For ISM, the audit also records `requested_url`, HTTP status, sanitized `Location`, and `final_url` for every public-page request; redirect query parameters are omitted because they can contain opaque tokens. Only HTTPS `www.ismworld.org`/`ismworld.org` public news/report pages may be followed. A redirect to login, SSO, auth, or another domain is recorded and stopped before the target is requested. The report's `candidateReleaseId` is an audit identifier; `releaseId` is set only after a validated changed batch is applied. Fetch/parse failures and no-op runs do not create a release or change the current pointer.

The existing period rule still applies: a current-month preliminary survey may be stored as provisional; a final current-month observation waits until month end. Consequently a successful Michigan download can defer final values even when the official release has already occurred. No final value is mislabeled preliminary. Historical Excel values are never overwritten automatically; official revisions only update observations owned by the identical adapter mapping. Equal overlapping values remain attributed to their original source.

### OpenRouter extraction agent

Optional backend environment configuration:

```dotenv
OPENROUTER_API_KEY=
OPENROUTER_MODEL=
```

Set an explicit model that supports [OpenRouter structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs). There is no default paid model. In GitHub, use Secret `OPENROUTER_API_KEY` and repository Variable `OPENROUTER_MODEL`. The agent remains available for separate evidence diagnostics, but the ISM ingestion path requires the public `At a Glance` table and does not call the agent. Structured CSV/XLSX sources do not require an AI key.

`backend/providers/extraction_agent.py` sends at most 24,000 characters of public page text in one request per report, with a 40-second timeout and 500 output-token limit. It has no tools, filesystem, database, arbitrary URL or shell authority. It returns an exact source quote, not authoritative numbers. The backend independently checks the quote exists, identifies the requested PMI/month/year, rejects conflicting evidence, and derives the observation from the source text. Unsupported evidence fails; HTTP rejection, CAPTCHA, missing configuration and invalid output never produce observations. No page instruction can modify mappings, run tools or expose local credentials. Request/response bodies and keys are never logged or embedded in snapshots.

### Publication workflow

`.github/workflows/update-publications.yml` runs at 02:15 UTC daily (10:15 China time) and by manual dispatch. It shares the `official-macro-update` concurrency group with the existing updater, checks out `update`, runs independent providers, verifies successful updates, commits only snapshots, and dispatches Pages. It uploads sanitized reports and marks the workflow failed when any provider failed, even if other verified updates were persisted. The existing updater explicitly selects FRED/BLS/BEA/SOFR/Treasury, so a BLS outage does not block public publications. Deployment still builds offline from committed snapshots.

The remote schedule is **not enabled by local implementation**: workflows must be installed on the repository default branch, the implementation and snapshots available on `update`, and repository write/Actions permissions configured. No push or deployment is performed by the local verification commands above.

### Local verification snapshot (2026-09-27 UTC)

Release `official-20260927-162530-985382` added 964 Cboe daily closes (latest 2026-09-25) and 176 CARTS observations (latest 2026-08-28), with zero revisions. A repeat fetch produced no changes for SCE (132 overlapping points), GSCPI (44), Michigan (220 eligible points), Cboe and CARTS. Michigan's five September final readings were fetched but deferred by the period rule. SCE's full-precision file matches existing history after applying its original six-decimal precision.

On 2026-09-28 the ISM homepage returned HTTP 302 to `ecommerce.ismworld.org/SSO/Login.aspx` even with browser-style headers; the adapter recorded and rejected that destination without requesting it. After correcting the `At a Glance` comparison-month check, a live dry-run obtained August 2026 Manufacturing and Services PMI from the public direct monthly reports, passed Node batch preflight, and returned no-op (two unchanged series, no release or pointer change). Earlier guarded attempts had successfully used the corresponding public Inside Supply Management articles as fallback. OpenRouter is not required by this path. Scheduling and deployment have not been activated remotely.

On 2026-09-29 China time, a Bundesbank live dry-run and validated apply added 108 daily observations across six existing German yield series through 2026-09-28, with zero revisions. Twelve legacy value differences and 60 older gaps were quarantined. Local release `official-20260928-161226-405774` was written through the updater and synchronized to SQLite/export; this is not evidence of a remote scheduled run or GitHub Pages deployment.
