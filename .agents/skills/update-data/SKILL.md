---
name: update-data
description: Add new observations, official revisions, provisional-to-final replacements, or new series to the versioned macro dataset in src/data/macro/ using scripts/update-macro-data.mjs.
---

# Update macro data

The immutable snapshot archive is `src/data/macro/`; SQLite provides local queries and generates build inputs. See `DATA_ARCHITECTURE.md`. The **only** write path is `scripts/update-macro-data.mjs` applied to a batch JSON file. Read the Data rules in `.agents/rules.md` before starting.

## Inputs you need from the user

Real source evidence for every value: the file, table, URL, or explicit figures. It must include the period, value, and unit. If the evidence is missing or unclear, stop and ask. Never fill gaps from memory.

## Workflow

1. **Find the latest existing observation.** Run `npm run data:inventory`. It lists each series' `seriesId`, frequency, stored unit, latest valid period, and value. The current release is in `src/data/macro/current.json`. To inspect a full series, read it through the release reference (`releases/<id>.json` → `series/<sha>.json`).

2. **Identify genuinely new data.** Compare the evidence with the stored points. Drop points whose period and value already match exactly: the script treats an identical point as a no-op.

3. **Classify every remaining point.**
   - *New observation*: the period is absent from the series.
   - *Official revision*: the period exists and the value differs. Set `reason` on that series' update (for example, "BLS revision in 2026-10 release").
   - *Provisional → final*: the stored point has `status: "provisional"`. The final point uses `"observed"`. This counts as a revision, so set `reason`.
   - *Forecast → actual*: the model has no forecast field. A forecast was never stored, so the actual is simply a new observation. Never store forecasts or consensus figures.

4. **Validate identity and shape.**
   - `seriesId` must exist. The evidence's unit, frequency, seasonal adjustment, and definition must match the series. If any of them differs, it is a **new series** with a new `seriesId`, not an update.
   - Period format: daily/weekly `YYYY-MM-DD`, monthly `YYYY-MM`, quarterly `YYYY-Qn`. No future periods, except a monthly `provisional` point for the current month.
   - Units: `百万美元` values are stored in millions (not 亿). Percent values are `3.64` style.
   - Missing values are `{"value": null, "status": "missing"}`. Do not interpolate or zero-fill.

5. **Write the batch** in a temp location outside the repo. Do not commit it.
   ```json
   {
     "releaseId": "<new-unique-lowercase-id>",
     "sourceEdition": "<source date / edition>",
     "updates": [{
       "seriesId": "sofr",
       "reason": "<required if any existing period changes>",
       "sources": { "<newSourceRef>": { "label": "...", "locator": "...", "retrievedAt": "YYYY-MM-DD", "fileSha256": null, "url": null } },
       "points": [{ "period": "YYYY-MM-DD", "value": 0, "status": "observed", "sourceRef": "<newSourceRef>", "sourcePublishedAt": null }]
     }],
     "newSeries": [],
     "chartDefinitions": []
   }
   ```
   - `releaseId` must match `^[a-z0-9][a-z0-9-]*$` and must not already exist.
   - A new source needs a new `sourceRef` key. Redefining an existing key fails.
   - `sourcePublishedAt` is the real publication date or `null`.
   - `newSeries` entries are complete series objects: `seriesId`, `name`, `frequency`, `unit`, `adjustment` (sa/nsa/unknown), `measure`, `sources`, and sorted `points`.
   - An update may not change `name`, `unit`, `frequency`, `adjustment`, or `measure`.

6. **Dry run.** Run `node scripts/update-macro-data.mjs --batch <file> --dry-run`. Check that the reported `added` and `revised` counts per series match your classification from step 3. A revision count you did not expect means stop and investigate.

7. **Apply.** Run `node scripts/update-macro-data.mjs --batch <file> --apply`. This writes new objects plus `releases/<id>.json` and moves `current.json`. Existing objects and releases are never modified, and history is preserved automatically. The CLI then syncs SQLite and regenerates the build export. If synchronization fails, fix the cause and rerun `npm run data:prepare`; never rewrite history. The script cannot delete points. If deletion seems necessary, ask the user.

8. **Check downstream effects.**
   - Topic pages (`/charts/<topic>/`) now show the new current release.
   - Reports stay pinned to their declared `releaseId`. Do **not** re-point old reports to the new release.
   - Run `npm run data:inventory` again and confirm the new latest periods and values.

9. **Verify.** Run `npm test`, `npm run test:api`, `npm run check`, `npm run build` (includes `data:check`), and `node scripts/check-chart-routes.mjs`. Report the results, plus the release ID and per-series added/revised counts. Do not commit or push unless asked.

## Limitations

- There is no automated fetcher. `scripts/import-macro-xlsx.py` is a one-time bootstrap adapter for the original workbook (needs `openpyxl`). It is not the routine update path.
- Batch files and source evidence are not stored in the repo. Provenance is recorded only in each series' `sources` entries.
