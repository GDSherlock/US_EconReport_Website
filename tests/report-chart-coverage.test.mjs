import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DATA_ROOT,readRelease,resolveChart} from '../src/lib/chart-data.mjs';
import {renderChartFigure} from '../src/lib/chart-render.mjs';

for(const date of ['2026-09-05','2026-09-11'])test(`${date}: bilingual chart placement and dates match the issue`,()=>{
 const editions=['','en/'].map(prefix=>fs.readFileSync(`src/content/reports/${prefix}${date}.md`,'utf8'));
 const pins=source=>[...source.matchAll(/chartId: ([^\n]+)\n\s+releaseId: ([^\n]+)\n\s+range: \{from: '([^']+)', to: '([^']+)'\}(?:\n\s+selectedPeriod: '([^']+)')?/g)].map(m=>m.slice(1));
 assert.deepEqual(pins(editions[0]),pins(editions[1]));
 for(const source of editions){
  const body=source.split(/^---\s*$/m)[2];
  const sections=body.split(/^### /m).slice(1);
  if(date==='2026-09-11'){
   const expected=['net-liquidity','payrolls','existing-home-sales'];
   assert.deepEqual(pins(source).map(([id])=>id),expected);
   assert.deepEqual([...body.matchAll(/<!-- chart: ([a-z0-9-]+) -->/g)].map(([,id])=>id),expected);
   for(const [section,id] of [[0,'net-liquidity'],[4,'payrolls'],[5,'existing-home-sales']]){
    assert.ok(sections[section].includes(`<!-- chart: ${id} -->`));
   }
  }else{
   for(const section of sections.slice(0,8))assert.match(section,/<!-- chart: /,section.split('\n')[0]);
   assert.match(sections[7],/<!-- chart: yield-curve -->/);
   assert.ok(!sections[8].includes('<!-- chart: yield-curve -->'));
  }
  for(const [, ,from,to,selected] of pins(source)){
   assert.ok(to<=date,`${to} exceeds issue ${date}`);
   assert.ok(from<=to);
   if(selected)assert.ok(selected>=from&&selected<=to);
  }
 }
 const release=readRelease(DATA_ROOT,`report-excerpts-${date.replaceAll('-','')}`);
 for(const id of Object.keys(release.charts)){
  const resolved=resolveChart(DATA_ROOT,release.releaseId,id);
  if(!resolved.definition.reportOnly)continue;
  for(const panel of resolved.panels)for(const s of panel.series){
   assert.ok(Object.values(s.sources).every(source=>source.locator.startsWith(`src/content/reports/${date}.md`)));
   assert.ok(s.points.every(p=>p.period<=date));
  }
  const en=renderChartFigure(resolved,{mode:'report',locale:'en'});
  assert.ok(!/[\u3400-\u9fff]/u.test(en),'Excerpt chart has untranslated text');
  assert.ok(en.includes('Sources: Report text excerpts'));
 }
});

test('excerpt data preserve negative trade balances and reported job-opening units',()=>{
 const release='report-excerpts-20260905';
 const trade=resolveChart(DATA_ROOT,release,'trade');
 assert.deepEqual(trade.panels[2].series[0].points.map(p=>p.value),[-757.52,-711.82,-885.76]);
 assert.equal(trade.panels[2].unit,'亿美元');
 const jobs=resolveChart(DATA_ROOT,release,'job-openings');
 assert.equal(jobs.panels[0].series[0].points.at(-1).value,727.1);
 assert.equal(jobs.panels[0].unit,'万人');
 assert.ok(!Object.keys(readRelease().series).some(id=>id.startsWith('excerpt-')),'Report excerpts must not replace historical chart-page series');
});
