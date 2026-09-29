---
name: create-report
description: Add a new weekly macro research report (or apply a user-requested correction to an existing one) as Markdown in src/content/reports/, optionally embedding pinned charts.
---

# Create or update a weekly report

Reports are Markdown files in `src/content/reports/`, validated by `src/content.config.ts`. The homepage, archive, and `/report/<date>/` routes are derived automatically. No page or component changes are needed to publish a report.

## New weekly report

1. **Look at how reports are represented now.** Read the latest file in `src/content/reports/` and `src/content.config.ts`. Match their structure and editorial style (Simplified Chinese):
   - a bold conclusion-first lead sentence per section
   - Markdown tables for comparable data
   - `<small>` data notes under tables
   - `##` chapters and `###` subsections. These drive the table of contents. A `###` title's text before `：` is used as the short TOC label.

2. **Create a new file** `src/content/reports/YYYY-MM-DD.md`. Never rename, overwrite, or reuse an earlier report. Earlier reports become archive entries automatically once a newer date exists.

3. **Frontmatter.** Quote the date.
   ```yaml
   ---
   title: 本期标题               # a '，' splits the page title onto two lines
   date: 'YYYY-MM-DD'            # unique, real calendar date; sets the route and sort order
   description: 一至两句摘要。
   draft: false                  # true = not built, not on home or archive
   takeaways:                    # at least 1 item
     - title: 判断标题
       text: 判断与依据。
   focus: 接下来关注的数据与事件。   # optional
   charts: []                    # optional, see step 5
   ---
   ```

4. **Body content comes from the user.** Keep the user's numbers and wording. Do not invent or "update" figures, and do not verify facts against memory. If numbers in the text conflict with `src/data/macro/`, point out the conflict. Do not silently edit either side.

5. **Optional chart embeds.**
   - Declare each chart in `charts:` with `chartId`, `releaseId`, `range: {from, to}`, `caption`, and `versionNote`. Add `selectedPeriod` if the chart is a yield curve.
   - Put one standalone `<!-- chart: <chartId> -->` line where the chart belongs.
   - Each marker needs exactly one declaration and each declaration exactly one marker. A chart may appear at most once per report.
   - Pin `releaseId` to the release that actually backs the report, usually the value in `src/data/macro/current.json` at writing time.
   - `range` endpoints must use the chart's series frequency format (`YYYY-MM-DD` / `YYYY-MM` / `YYYY-Qn`).
   - Write a `versionNote` that states the real situation. Do not copy the "根据…补充；非原始发布快照" wording from older reports unless it is true.
   - Available chart IDs are listed by `npm run data:inventory`. To create a new chart, use `.agents/skills/add-chart/SKILL.md`.

6. **Verify.** Run `npm test`, `npm run check`, `npm run build`, and `node scripts/check-chart-routes.mjs`. Then confirm in `dist/`:
   - `index.html` shows the new report.
   - `report/<new-date>/` exists.
   - `archive/` lists both the new and the previous reports.

   `check-chart-routes.mjs` hard-codes `2026-09-11` as the latest report, so it will fail once a newer report exists. Report that failure explicitly. Do not rewrite the script as part of a content change unless the user asks.

## Correcting an existing report

Only make a correction when the user explicitly asks. Change only the requested passage. Keep the `date`, file name, and pinned chart `releaseId` values unchanged unless the correction is specifically about them.

## Do not

- Put report prose, numbers, or takeaways into layouts or components.
- Change `ReportLayout`, `index.astro`, or the archive page to publish content.
- Delete or set `draft: true` on a published report without explicit instruction.
- Commit or push (a push to `update` deploys) unless asked.
