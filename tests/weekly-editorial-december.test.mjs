import test from 'node:test';
import assert from 'node:assert/strict';
import {DATA_ROOT,readRelease,resolveChart} from '../src/lib/chart-data.mjs';
import {renderChartFigure} from '../src/lib/chart-render.mjs';

test('December charts reproduce cited points, statuses, and approved source labels',()=>{
 const id='official-20261205-editorial', read=c=>resolveChart(DATA_ROOT,id,c);
 const labor=read('weekly-labor-release');
 assert.equal(labor.panels[0].series[0].points.find(p=>p.period==='2026-11').status,'provisional');
 assert.equal(labor.panels[0].series[0].points.find(p=>p.period==='2026-11').value,-0.6);
 const html=renderChartFigure(labor,{range:{from:'2026-11',to:'2026-11'}});
 assert.match(html,/Labor Statistics/);
 assert.match(html,/初值，可能修订/);
 const funding=read('weekly-funding-rates');
 assert.deepEqual(funding.panels[0].series.map(s=>s.points.at(-1).value),[4.03,4.79,5.01]);
 const fin=read('weekly-financial-monthly');
 assert.deepEqual(fin.panels.map(p=>p.series[0].points.at(-1).value),[-0.42675,-0.392025]);
 assert.equal(readRelease(DATA_ROOT,id).parentReleaseId,'international-20260911');
});
test('restricted ISM panels contain source links but not observation payloads',()=>{
 const figure=renderChartFigure(resolveChart(DATA_ROOT,'official-20261205-editorial','ism-activity'));
 assert.match(figure,/ismworld\.org/);
 assert.doesNotMatch(figure,/chart-payload|<svg|<table/);
});
