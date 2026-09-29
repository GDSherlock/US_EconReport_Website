---
name: add-chart
description: Add or revise a macro chart (chart definition in the versioned dataset), place it on a topic page, or embed it in a report, reusing the project's own SVG renderer.
---

# Add or change a chart

Charts are **data**, not components. A chart is a definition object in `src/data/macro/charts/`, referenced by a release. It is rendered by the project's own SVG renderer (`src/lib/chart-render.mjs` + `chart-geometry.mjs`, with `src/scripts/chart-controls.ts` in the browser). There is no third-party chart library, and you must not add one.

## Workflow

1. **Identify the canonical dataset.** Run `npm run data:inventory` to find the `seriesId`s. If the data is not in the store yet, add it first with `.agents/skills/update-data/SKILL.md`. Never embed values in a chart definition or in component code.

2. **Verify units and dates.**
   - All series in one panel must share `frequency` and `unit`. Otherwise use separate panels.
   - A non-derived panel's `unit` must equal the series unit.
   - Derived panels:
     - `net-liquidity` and `weekly-contribution`: 3 × `百万美元` inputs → `百万美元`
     - `spread-bp`: 2 × `%` inputs → `bp`
   - Yield curves need `tenors` (`label`, `months`) aligned with `seriesIds`.

3. **Write the definition** and add it through a batch's `chartDefinitions` (see the update-data skill for the batch file and dry-run/apply commands):
   ```json
   { "chartId": "kebab-id", "version": 1, "title": "图表标题", "topic": "rates",
     "defaultRange": "5y",
     "panels": [{ "title": "面板标题", "unit": "%", "type": "line", "seriesIds": ["..."], "derive": null }],
     "note": "optional 口径说明" }
   ```
   - `topic` is one of `liquidity`, `rates`, `growth`, `inflation`, `labor`, `housing`, `financial-conditions`.
   - `defaultRange` is one of `1y`, `3y`, `5y`, `all`. `type` is one of `line`, `bar`, `yield-curve`.
   - To revise an existing chart, submit the same `chartId` with a **higher** `version`. Old releases keep the old definition.

4. **Placement.**
   - *Topic page:* nothing else to do. `/charts/<topic>/` lists every current-release chart with that topic.
   - *Report:* declare the chart and add its marker as described in `.agents/skills/create-report/SKILL.md`.

5. **Reuse existing code.** A new chart that uses the existing panel types and derivations needs **no code changes**. Change code only when the user explicitly needs something new:
   - *New panel type or derivation:* extend `validateDefinition()` and `resolveChart()` in `src/lib/chart-data.mjs` plus the renderer, and add tests in `tests/`. Missing inputs must stay `null` and never become 0. If the renderer gains a new source file, add it to the hash list in `src/lib/satteri-charts.mjs`.
   - *New topic:* update `src/lib/chart-topics.ts`, the topic list in `validateDefinition()`, and the `topics` array in `scripts/check-chart-routes.mjs` together.

6. **Title, units, source.**
   - The title comes from the definition, units from the panels, and 口径 details from the series metadata. `百万美元` displays as `亿美元`.
   - The public source line is fixed as `Wind、Bloomberg`. If the chart uses data from another source, raise it with the user instead of mislabeling it.
   - Never expose workbook filenames or cell locators in visible text. Tests enforce this.

7. **Responsive layout.** The renderer emits a wide SVG and a 320px narrow SVG (shown at ≤480px) plus a data table. Keep both. Do not add fixed widths to chart CSS.

8. **Verify.**
   - Run `npm test`, `npm run check`, `npm run build`, and `node scripts/check-chart-routes.mjs`. The route check confirms every current-release chart ID appears on its topic page.
   - For visual confirmation, run `npm run preview` and open `/charts/<topic>/#<chartId>` at desktop width and at ≤480px. Check the range buttons, the hover readout, and the data table.
