import test from 'node:test';
import assert from 'node:assert/strict';
import { selectRange, buildPanelGeometry } from '../src/lib/chart-geometry.mjs';
import { renderChartFigure, renderPanels, chartPayload } from '../src/lib/chart-render.mjs';
const panel={title:'Test',unit:'%',type:'line',series:[{name:'rate',frequency:'monthly',points:[{period:'2025-01',value:1},{period:'2025-02',value:null},{period:'2025-03',value:3}]}]};
test('missing observations split the line; negative bars retain a zero baseline',()=>{
 const g=buildPanelGeometry(panel); assert.equal(g.lines[0].segments.length,2);
 const bars=buildPanelGeometry({...panel,type:'bar',series:[{...panel.series[0],points:[{period:'2025-01',value:-2},{period:'2025-02',value:5}]}]});
 assert.ok(bars.yMin<=-2 && bars.yMax>=5 && bars.zeroY>0);
});
test('date ranges respect actual monthly and quarterly periods',()=>{
 const p=[{period:'2020-Q1',value:1},{period:'2025-Q1',value:2},{period:'2026-Q1',value:3}];
 assert.deepEqual(selectRange(p,'1y','2026-Q1').map(x=>x.value),[2,3]);
 assert.throws(()=>selectRange(p,{from:'2026-Q1',to:'2025-Q1'}),/range/i);
});
test('an absent monthly period breaks the trend instead of implying continuous observations',()=>{
 const gap={...panel,series:[{...panel.series[0],points:[{period:'2025-01',value:1},{period:'2025-03',value:3}]}]};
 assert.equal(buildPanelGeometry(gap).lines[0].segments.length,2);
});
test('report cutoff is respected by the displayed latest observation label',()=>{
 const resolved={releaseId:'a',sourceEdition:'test',definition:{chartId:'cutoff',title:'Test',defaultRange:'all'},panels:[panel],sources:[]};
 const html=renderChartFigure(resolved,{mode:'report',range:{from:'2025-01',to:'2025-01'}});
 assert.ok(!html.includes('2025-03'));
});
test('figure escapes source text, provides a data table, and report has no range controls',()=>{
 const resolved={releaseId:'a',sourceEdition:'2026-09-11',definition:{chartId:'test',title:'<script>alert(1)</script>',note:'Test',defaultRange:'all'},panels:[panel],sources:[{label:'<img src=x>',locator:'Sheet A1:B4'}]};
 const html=renderChartFigure(resolved,{mode:'report',instanceId:'test',range:'all',detailHref:'/charts/labor/#test',caption:'safe',versionNote:'source edition'});
 assert.ok(!html.includes('<script>alert'));
 assert.ok(html.includes('&lt;script&gt;'));
 assert.ok(html.includes('<table') && html.includes('<caption'));
 assert.ok(!html.includes('data-range='));
 assert.ok(html.includes('source edition'));
 assert.ok(html.includes('chart-svg-narrow'), 'server-rendered report must have a readable narrow-screen graph without JavaScript');
});
test('public sources omit workbook filenames and internal locators while retaining the data date',()=>{
 const resolved={releaseId:'bootstrap-20260911',sourceEdition:'2026-09-11',definition:{chartId:'sources',title:'Source test',defaultRange:'all'},panels:[panel],sources:[{label:'美国数据库20260911.xlsx',locator:'私人文件.xlsx!A1:B7'}]};
 for(const mode of ['page','report']) {
  const html=renderChartFigure(resolved,{mode});
  assert.ok(html.includes('来源：Wind、Bloomberg'));
  assert.ok(html.includes('数据更新日期：2026-09-11'));
  assert.ok(!html.includes('.xlsx')&&!html.includes('A1:B7'));
 }
});
test('FX axes retain enough decimals to distinguish nearby exchange rates',()=>{
 const fx={...panel,unit:'欧元/美元',series:[{...panel.series[0],points:[{period:'2025-01',value:0.861},{period:'2025-02',value:0.863}]}]};
 const html=renderChartFigure({releaseId:'fx',sourceEdition:'2026-09-11',definition:{chartId:'fx',title:'FX',defaultRange:'all'},panels:[fx],sources:[]},{mode:'report'});
 const axis=html.match(/class="chart-axis">([\s\S]*?)<\/g>/)[1];
 assert.ok(axis.includes('0.861'));
});

test('selectable chart groups render one panel and retain the original panel index',()=>{
 const resolved={releaseId:'test',sourceEdition:'2026-09-11',metadata:[],sources:[],definition:{chartId:'group',title:'Group',defaultRange:'all',selectablePanels:true},panels:[0,1].map(i=>({title:'Measure '+i,type:'line',unit:'%',series:[{name:'Measure '+i,frequency:'monthly',points:[{period:'2026-08',value:i+1}]}]}))};
 const html=renderChartFigure(resolved,{mode:'page'});
 assert.ok(html.includes('data-panel-select'));
 assert.equal((html.match(/class="chart-panel"/g)??[]).length,1);
 assert.ok(html.includes('value="1"'));
 const selected=renderPanels(resolved,{selectedPanel:1});
 assert.ok(selected.includes('data-panel="1"'));
 assert.ok(!selected.includes('Measure 0'));
 assert.ok(selected.includes('chart-svg-narrow'));
 const report=renderChartFigure(resolved,{mode:'report'});
 assert.equal((report.match(/class="chart-panel"/g)??[]).length,2);
});
test('annual geometry and range filters retain yearly labels and gap boundaries',()=>{
 const annual={title:'Weights',unit:'%',type:'line',series:[{name:'Food',frequency:'annual',points:[{period:'2020',value:10},{period:'2022',value:11},{period:'2024',value:12}]}]};
 assert.deepEqual(selectRange(annual.series[0].points,'3y').map(p=>p.period),['2022','2024']);
 const g=buildPanelGeometry(annual);
 assert.equal(g.lines[0].segments.length,3);
 assert.ok(g.ticks.every(t=>/^\d{4}$/.test(t.period)));
});
test('deferred data keeps the default figure and table while excluding full histories from HTML',()=>{
 const resolved={releaseId:'test',sourceEdition:'2026-09-11',metadata:[],sources:[],definition:{chartId:'deferred',title:'Deferred',defaultRange:'all'},panels:[panel]};
 const html=renderChartFigure(resolved,{mode:'page',payloadHref:'/research/chart-data/test/en/deferred.json'});
 assert.ok(html.includes('<svg'));
 assert.ok(html.includes('chart-data-table'));
 assert.ok(html.includes('"src":"/research/chart-data/test/en/deferred.json"'));
 assert.ok(!html.includes('"points":'));
 assert.ok(html.includes('disabled'));
});

test('mixed official attribution survives public sanitization without source locators',()=>{
 const resolved={releaseId:'test',sourceEdition:'test',definition:{chartId:'mixed',title:'Mixed',defaultRange:'all'},panels:[panel],sources:[{label:'private.xlsx',locator:'secret A1'}, {provider:'bea',label:'BEA',url:'https://example.invalid/key=private'}, {provider:'treasury',label:'Treasury'}]};
 const payload=chartPayload(resolved);
 assert.deepEqual(payload.sourceLabels,['Wind','Bloomberg','BEA','U.S. Treasury']);
 assert.ok(!JSON.stringify(payload).includes('private'));
 assert.match(renderChartFigure(payload,{mode:'report'}),/Wind、Bloomberg、BEA、U.S. Treasury/);
});
