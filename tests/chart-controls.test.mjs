import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {renderPanels,formatValue,displayUnit} from '../src/lib/chart-render.mjs';
import {selectRange,curveDates,periodTime} from '../src/lib/chart-geometry.mjs';
const source=fs.readFileSync('src/scripts/chart-controls.ts','utf8').replace(/^import .*;\n/gm,'').replaceAll('import.meta.env.DEV','devMode').replaceAll('import.meta.env.BASE_URL',"'/macro/'");
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(ok=true,devMode=false,apiMode='ok'){
 const handlers={};
 const control=key=>({disabled:true,dataset:{range:key},addEventListener:(name,fn)=>handlers[key+':'+name]=fn,setAttribute(){}});
 const selector=control('select'),button=control('1y'),container={innerHTML:''};
 const data={definition:{defaultRange:'all',selectablePanels:true},metadata:[],panels:[0,1].map(i=>({title:'Indicator '+i,type:'line',unit:'%',series:[{name:'Indicator '+i,frequency:'annual',points:[{period:'2023',value:i},{period:'2024',value:i+1}]}]}))};
 const figure={dataset:{locale:'en',release:'test-release',chartId:'test-chart'},id:'group',clientWidth:640,addEventListener(){},append(node){this.error=node.textContent;},querySelector:s=>s==='.chart-payload'?{textContent:'{"src":"/chart-data/test.json"}'}:s==='.chart-panels'?container:s==='[data-panel-select]'?selector:null,querySelectorAll:s=>s==='button, select'?[selector,button]:s==='[data-range]'?[button]:[]};
 let intersection,resize,requests=0;const urls=[];
 vm.runInNewContext(code,{devMode,AbortSignal,requestAnimationFrame:fn=>fn(),resolveChartData:()=>data,localizeChart:(value,locale)=>{assert.equal(locale,'en');return value;},document:{querySelectorAll:()=>[figure],createElement:()=>({setAttribute(){}})},window:{IntersectionObserver:true},IntersectionObserver:class{constructor(fn){intersection=fn;}observe(){}unobserve(){}},ResizeObserver:class{constructor(fn){resize=fn;}observe(){resize();}},fetch:async url=>{requests++;urls.push(url);if(url.includes('/api/'))return {ok:apiMode!=='fail',json:async()=>({release:{releaseId:apiMode==='mismatch'?'wrong-release':'test-release'},definition:{chartId:'test-chart'},series:{}})};return {ok,json:async()=>data};},renderPanels,formatValue,displayUnit,selectRange,curveDates,periodTime});
 return {figure,container,selector,button,handlers,urls,enter:()=>intersection([{isIntersecting:true,target:figure}]),requests:()=>requests};
}
test('histories load near the viewport; panel selection survives range changes',async()=>{
 const ui=setup();assert.equal(ui.requests(),0);ui.enter();await tick();
 assert.equal(ui.requests(),1);assert.equal(ui.selector.disabled,false);
 ui.handlers['select:change']({target:{value:'1'}});
 assert.match(ui.container.innerHTML,/data-panel="1"/);
 ui.handlers['1y:click']();assert.match(ui.container.innerHTML,/Indicator 1/);
 assert.ok(!ui.container.innerHTML.includes('Indicator 0'));
});
test('failed history fetch keeps controls disabled with a visible status',async()=>{
 const ui=setup(false);ui.enter();await tick();
 assert.equal(ui.selector.disabled,true);assert.match(ui.figure.error,/unavailable/);
});

test('development prefers the pinned API and enables localized grouped controls',async()=>{
 const ui=setup(true,true);ui.enter();await tick();
 assert.equal(ui.requests(),1);assert.match(ui.urls[0],/^\/macro\/api\/charts\/test-chart\/\?release_id=test-release$/);
 assert.equal(ui.figure.dataset.dataSource,'api');assert.equal(ui.selector.disabled,false);
 ui.handlers['select:change']({target:{value:'1'}});
 ui.handlers['1y:click']();assert.match(ui.container.innerHTML,/Indicator 1/);
});
for(const failure of ['fail','mismatch'])test(`development falls back to localized static history on API ${failure}`,async()=>{
 const ui=setup(true,true,failure);ui.enter();await tick();
 assert.equal(ui.requests(),2);assert.equal(ui.urls[1],'/chart-data/test.json');
 assert.equal(ui.figure.dataset.dataSource,'static');assert.equal(ui.selector.disabled,false);
});
