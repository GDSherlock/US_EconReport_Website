import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_ROOT, readRelease, readObject, resolveChart } from '../src/lib/chart-data.mjs';
import { resolveChartData } from '../src/lib/chart-resolve.mjs';
import { publicChart } from '../src/lib/chart-public.mjs';

test('API-shaped inputs resolve identically for every historical chart and omit private sources',()=>{
 for(const file of fs.readdirSync(path.join(DATA_ROOT,'releases'))) {
  const release=readRelease(DATA_ROOT,file.replace(/\.json$/,''));
  for(const [id,ref] of Object.entries(release.charts)) {
   const definition=readObject(DATA_ROOT,ref);
   const series=Object.fromEntries([...new Set(definition.panels.flatMap(p=>p.seriesIds))].map(sid=>[sid,readObject(DATA_ROOT,release.series[sid])]));
   const actual=publicChart(resolveChartData(release,definition,series));
   assert.deepEqual(actual,publicChart(resolveChart(DATA_ROOT,release.releaseId,id)));
   assert.deepEqual(actual.sources,[]);
   for(const panel of actual.panels)for(const s of panel.series) {
    assert.equal(s.sources,undefined);
    for(const point of s.points)assert.equal(point.sourceRef,undefined);
   }
  }
 }
});
