import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DATA_ROOT,readRelease,readObject,resolveChart,periodEnd} from '../src/lib/chart-data.mjs';
const manifest=JSON.parse(fs.readFileSync('scripts/macro-expansion-map.json','utf8'));
test('expansion preserves every old series object and all report release pins',()=>{
 const old=readRelease(DATA_ROOT,'international-20260911');
 const current=readRelease(DATA_ROOT,'expanded-20260911');
 for(const [id,ref] of Object.entries(old.series))assert.deepEqual(current.series[id],ref,id+' historical object changed');
 assert.equal(Object.keys(current.series).length,413);
 assert.ok(!Object.keys(current.series).some(id=>id.startsWith('excerpt-')));
 for(const s of manifest.series.filter(m=>m.decision==='import')){
  const data=readObject(DATA_ROOT,current.series[s.seriesId]);
  assert.equal(data.unit,s.unit);
  assert.ok(data.points.every(p=>periodEnd(p.period,data.frequency)<=manifest.sourceEdition));
 }
});
test('every source column has a decision and unresolved units cannot become published series',()=>{
 assert.equal(manifest.series.length,474);
 const keys=manifest.series.map(m=>`${m.sheet}!${m.column}`);
 assert.equal(new Set(keys).size,474);
 const current=readRelease(DATA_ROOT,'expanded-20260911');
 for(const m of manifest.series){
  assert.ok(['reuse','import','alias','derive','redundant','quarantine'].includes(m.decision));
  if(m.decision==='quarantine')assert.ok(!current.series[m.seriesId]);
 }
});
test('new series are discoverable in research chart groups with definitions',()=>{
 const current=readRelease(DATA_ROOT,'expanded-20260911');
 const charts=Object.values(current.charts).map(r=>readObject(DATA_ROOT,r));
 const linked=new Set(charts.flatMap(d=>d.panels.flatMap(p=>p.seriesIds)));
 for(const m of manifest.series.filter(m=>m.decision==='import'))assert.ok(linked.has(m.seriesId),m.seriesId+' has no chart group');
 const ois=readObject(DATA_ROOT,current.charts['sofr-ois']);
 assert.match(ois.note,/3\.8092.*3\.65245.*3\.7933/);
});
test('additional spreads align calendars and remain basis points',()=>{
 const resolved=resolveChart(DATA_ROOT,'expanded-20260911','additional-term-spreads');
 assert.equal(resolved.panels[0].unit,'bp');
 const value=resolved.panels[0].series[0].points.find(p=>p.period==='2026-09-10').value;
 assert.ok(Math.abs(value-95)<1e-8);
 const germany=resolveChart(DATA_ROOT,'expanded-20260911','de-yield-curve');
 assert.deepEqual(germany.panels[0].tenors.map(t=>t.months),[24,60,84,120,180,360]);
});
test('CPI weights remain annual and equivalent core CPI reuses the established ID',()=>{
 const r=readRelease(DATA_ROOT,'expanded-20260911');
 assert.ok(!r.series['core-cpi-nsa-yoy']);
 const weights=readObject(DATA_ROOT,r.series['cpi-food-weight']);
 assert.equal(weights.frequency,'annual');
 assert.ok(weights.points.every(p=>/^\d{4}$/.test(p.period)));
 assert.equal(weights.points.at(-1).period,'2024');
});
test('unconfirmed units retain raw source observations outside the release',()=>{
 const q=JSON.parse(fs.readFileSync('src/data/macro/quarantine/expanded-20260911.json','utf8'));
 assert.equal(q.unitUnconfirmed.length,16);
 const retail=q.unitUnconfirmed.find(s=>s.candidateSeriesId==='retail-total-level');
 assert.equal(retail.unit,null);
 assert.equal(retail.rawObservations.find(p=>p.cell==='BA32').value,763602);
 const current=readRelease(DATA_ROOT,'expanded-20260911');
 assert.ok(q.unitUnconfirmed.every(s=>!current.series[s.candidateSeriesId]));
 const privateJobs=readObject(DATA_ROOT,current.series['jolts-openings-private']);
 assert.equal(privateJobs.points.find(p=>p.period==='2017-06').value,573.1);
 for(const id of ['payroll-change-3m-average','nondefense-shipments-minus-inventory','credit-aaa-spread','credit-bb-spread'])assert.equal(readObject(DATA_ROOT,current.series[id]).dataKind,'source-derived');
});
