import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {renderPanels,formatValue,displayUnit} from '../src/lib/chart-render.mjs';
import {selectRange,curveDates,periodTime} from '../src/lib/chart-geometry.mjs';
const source=fs.readFileSync('src/scripts/chart-controls.ts','utf8').replace(/^import .*;\n/gm,'');
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(ok=true){
 const handlers={};
 const control=key=>({disabled:true,dataset:{range:key},addEventListener:(name,fn)=>handlers[key+':'+name]=fn,setAttribute(){}});
 const selector=control('select'),button=control('1y'),container={innerHTML:''};
 const data={definition:{defaultRange:'all',selectablePanels:true},metadata:[],panels:[0,1].map(i=>({title:'Indicator '+i,type:'line',unit:'%',series:[{name:'Indicator '+i,frequency:'annual',points:[{period:'2023',value:i},{period:'2024',value:i+1}]}]}))};
 const figure={dataset:{locale:'en'},id:'group',clientWidth:640,addEventListener(){},append(node){this.error=node.textContent;},querySelector:s=>s==='.chart-payload'?{textContent:'{"src":"/chart-data/test.json"}'}:s==='.chart-panels'?container:s==='[data-panel-select]'?selector:null,querySelectorAll:s=>s==='button, select'?[selector,button]:s==='[data-range]'?[button]:[]};
 let intersection,resize,requests=0;
 vm.runInNewContext(code,{document:{querySelectorAll:()=>[figure],createElement:()=>({setAttribute(){}})},window:{IntersectionObserver:true},IntersectionObserver:class{constructor(fn){intersection=fn;}observe(){}unobserve(){}},ResizeObserver:class{constructor(fn){resize=fn;}observe(){resize();}},fetch:async()=>{requests++;return {ok,json:async()=>data};},renderPanels,formatValue,displayUnit,selectRange,curveDates,periodTime});
 return {figure,container,selector,button,handlers,enter:()=>intersection([{isIntersecting:true,target:figure}]),requests:()=>requests};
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
