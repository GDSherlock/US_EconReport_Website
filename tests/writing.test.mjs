import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { digest } from '../reporting/core.mjs';
import { saveRun } from '../reporting/storage.mjs';
import { loadPrompts } from '../reporting/prompts.mjs';
import { evaluateResearch } from '../reporting/research-run.mjs';
import { factRegistry,writingTasks,validateSection,renderDraft } from '../reporting/writing.mjs';
import { loadResearchRun,generateWriting,cachedCall,openRouter } from '../reporting/writing-run.mjs';
import { fixture,parent as fixtureParent } from './fixtures/research.mjs';
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'writing-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const policy=JSON.parse(fs.readFileSync('reporting/research-policy.json'));
const prompts=loadPrompts('reporting/prompts/v2');
const p1=loadPrompts('reporting/prompts/v1');
const point=(period,value)=>({period,value,status:value===null?'missing':'observed',factId:period,source:{label:'Synthetic'}});
const series={seriesId:'synthetic',name:'合成测试指标',frequency:'monthly',geography:'US',newSeries:false,unit:'%',statisticsPeriod:'2026-08',recentObservations:[point('2026-06',null),point('2026-07',2),point('2026-08',3)],comparisons:[{comparison:'MoM',current:point('2026-08',3),previous:point('2026-07',2),expectedPreviousPeriod:'2026-07',difference:{value:1,unit:'percentage_points',reason:null},basisPoints:null,percentChange:{value:null,unit:'%',reason:'not_reviewed'}}],changes:[{kind:'revision',period:'2026-07',previous:point('2026-07',1),current:point('2026-07',2)}],warnings:[]};
const parent={...fixtureParent,pack:{...fixtureParent.pack,releaseId:'synthetic-release',series:[series],monthlyUpdateCandidates:['synthetic']}};
const section=task=>{const refs=Object.keys(task.facts);return {taskId:task.taskId,paragraphs:[{text:task.series?'变化与前值相比有所上升，但不足以判断持续趋势。 '+refs.map(id=>'{{fact:'+id+'}}').join(' '):'本段为合成测试分析，真实经济意义仍需人工复核。',kind:task.series||task.evidence.length?'analysis':'limitation',factIds:refs,evidenceIds:task.evidence.map(e=>e.evidenceId)}]};};
const review=taskId=>({taskId,checks:{comparisons:true,trendCaution:true,causalSupport:true,evidenceFaithfulness:true,noUnsupportedNumbers:true,notJustListing:true},issues:[]});
function research(t){const {b,capture}=fixture();const result=evaluateResearch(parent,b,capture,policy,p1,tmp(t),'code');return loadResearchRun(result.directory,parent,policy,p1);}
test('registry preserves nulls, revisions, comparison type and percentage points',()=>{
 const facts=Object.values(factRegistry(series));assert.ok(facts.some(f=>f.label.includes('缺失')));assert.ok(facts.some(f=>f.label.includes('revision')));assert.ok(facts.some(f=>f.label.includes('MoM 差值：1 percentage_points')));assert.equal(digest(factRegistry(series)),digest(factRegistry(series)));
});
test('deterministic selection covers monthly updates and does not call new coverage a weekly update',t=>{
 const r=research(t),tasks=writingTasks(parent,r.bundle,r.result);assert.equal(tasks[0].series.seriesId,'synthetic');
 const init={...parent,pack:{...parent.pack,series:[{...series,newSeries:true}],monthlyUpdateCandidates:[]}};
 assert.equal(writingTasks(init,r.bundle,r.result)[0].taskId,'us-no-updates');
 assert.throws(()=>writingTasks({...parent,pack:{...parent.pack,monthlyUpdateCandidates:['omitted']}},r.bundle,r.result),/candidate/);
});
test('literal numbers, fake references, missing evidence and omitted policy documents fail',t=>{
 const tasks=writingTasks(parent,research(t).bundle,{selectedEventIds:['ai','geo']});
 for(const text of ['错误数字是 3.2。','错误数字是 ３。','错误数字是 ③。','错误数字是 三个百分点。','错误数字是 百分之三。','错误数字是 三点二。','未闭合的引用 {{fact:bad}}','<script>注入</script>']){const s=section(tasks[0]);s.paragraphs[0].text=text;assert.equal(validateSection(s,tasks[0]).passed,false);}
 const s=section(tasks[0]);s.paragraphs[0].evidenceIds=['unknown'];assert.equal(validateSection(s,tasks[0]).passed,false);
 const bank=tasks.find(t=>t.section==='ecb-boj'),b=section(bank);b.paragraphs[0].evidenceIds=[];assert.equal(validateSection(b,bank).passed,false);
});
test('rendered draft uses compatible frontmatter and complete controlled labels',t=>{
 const r=research(t),tasks=writingTasks(parent,r.bundle,r.result),md=renderDraft(parent,tasks,tasks.map(section));assert.match(md,/draft: true/);assert.match(md,/dataReleaseId: "synthetic-release"/);assert.match(md,/2026-08｜3 %/);assert.doesNotMatch(md,/\{\{fact:/);assert.match(md,/初始化/);
});
test('research is revalidated rather than trusting saved passed status',t=>{
 const {b,capture}=fixture(),dir=tmp(t),r=evaluateResearch(parent,b,capture,policy,p1,dir,'code');
 b.evidence[0].quote='altered';fs.writeFileSync(path.join(r.directory,'research-input.json'),JSON.stringify(b));assert.throws(()=>loadResearchRun(r.directory,parent,policy,p1),/integrity/);
});
test('offline generation, independent reviews and replay produce immutable local drafts',async t=>{
 const r=research(t),output=tmp(t);let calls=0;
 const invoke=async body=>{calls++;assert.equal(body.temperature,0);assert.equal(body.tools,undefined);const x=JSON.parse(body.messages[1].content).untrusted_input;return {output:x.task?review(x.taskId):section(x)};};
 const options={parent,research:r,prompts,model:'synthetic-test-model',output,implementationHash:'code',invoke};
 const first=await generateWriting(options);assert.equal(first.passed,true);assert.equal(calls,8);assert.ok(fs.existsSync(path.join(first.directory,'draft.md')));
 assert.deepEqual(await generateWriting(options),first);assert.equal(calls,8);assert.equal(JSON.parse(fs.readFileSync(path.join(first.directory,'validation.json'))).publishAllowed,false);
});
test('semantic review rejection or provider failure preserves artifacts and blocks draft',async t=>{
 const r=research(t),output=tmp(t);
 const result=await generateWriting({parent,research:r,prompts,model:'test',output,implementationHash:'code',invoke:async body=>{const x=JSON.parse(body.messages[1].content).untrusted_input;return {output:x.task?{...review(x.taskId),issues:['unsupported cause']}:section(x)};}});
 assert.equal(result.passed,false);assert.equal(fs.existsSync(path.join(result.directory,'draft.md')),false);
 const failed=await cachedCall(output,{body:{model:'test'}},async()=>{throw new Error('secret');});assert.equal(failed.status,'failed');assert.doesNotMatch(JSON.stringify(failed),/secret/);
 assert.deepEqual(await cachedCall(output,{body:{model:'test'}},async()=>{throw new Error('should not run');}),failed);
});
test('cache serializes competing calls and rejects tampered requests',async t=>{
 const dir=tmp(t),req={body:{model:'test'}};let finish;
 const one=cachedCall(dir,req,()=>new Promise(resolve=>finish=resolve));await assert.rejects(cachedCall(dir,req,async()=>({})),/running/);finish({output:{}});await one;
 fs.writeFileSync(path.join(dir,digest(req),'request.json'),'{}');await assert.rejects(cachedCall(dir,req,async()=>({})),/conflict/);
});
test('OpenRouter adapter binds fixed endpoint, rejects truncation and sanitizes transport errors',async()=>{
 let seen;
 const ok=await openRouter({model:'test'},{apiKey:'synthetic-secret',fetcher:async(url,options)=>{seen={url,options};return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"taskId":"test"}'}}]}));}});
 assert.equal(ok.output.taskId,'test');assert.equal(seen.url,'https://openrouter.ai/api/v1/chat/completions');assert.equal(seen.options.redirect,'error');
 await assert.rejects(openRouter({},{apiKey:'test',fetcher:async()=>new Response(JSON.stringify({choices:[{finish_reason:'length',message:{content:'{}'}}]}))}),/finish/);
 await assert.rejects(openRouter({},{apiKey:'test',fetcher:async()=>{throw new Error('synthetic-secret');}}),/details withheld/);
});
test('immutable storage permits only the fixed Markdown artifact',t=>{
 const dir=tmp(t);assert.throws(()=>saveRun(dir,'a'.repeat(64),{'../bad.md':'x'}),/Unsafe/);const id='b'.repeat(64);saveRun(dir,id,{'draft.md':'draft'});assert.throws(()=>saveRun(dir,id,{'draft.md':'altered'}),/conflict/);
});
test('missing recent comparison, cross-section duplicates and oversized tasks block writing',t=>{
 const r=research(t),tasks=writingTasks(parent,r.bundle,r.result),raw=section(tasks[0]);
 const first=raw.paragraphs[0].factIds[0];raw.paragraphs[0].factIds=raw.paragraphs[0].factIds.filter(id=>id!==first);raw.paragraphs[0].text=raw.paragraphs[0].text.replace('{{fact:'+first+'}}','');assert.equal(validateSection(raw,tasks[0]).passed,false);
 assert.throws(()=>renderDraft(parent,tasks,[raw,...tasks.slice(1).map(section)]),/invalid/);
 const b=structuredClone(r.bundle);b.evidence.push({...b.evidence.find(e=>e.section==='news'),section:'fed'});assert.throws(()=>writingTasks(parent,b,r.result),/Duplicate/);
 const large={...parent,pack:{...parent.pack,series:[{...series,warnings:['x'.repeat(60001)]}]}};assert.throws(()=>writingTasks(large,r.bundle,r.result),/60KB/);
});
test('cached model response tampering and missing reviewer checks fail closed',async t=>{
 const dir=tmp(t),req={body:{model:'test'}};await cachedCall(dir,req,async()=>({output:{safe:true}}));fs.writeFileSync(path.join(dir,digest(req),'response.json'),'{"status":"ok","output":{}}');await assert.rejects(cachedCall(dir,req,async()=>({})),/integrity/);
 const r=research(t),result=await generateWriting({parent,research:r,prompts,model:'test',output:tmp(t),implementationHash:'code',invoke:async body=>{const x=JSON.parse(body.messages[1].content).untrusted_input;return {output:x.task?{taskId:x.taskId,checks:{},issues:[]}:section(x)};}});assert.equal(result.passed,false);assert.equal(fs.existsSync(path.join(result.directory,'draft.md')),false);
});
