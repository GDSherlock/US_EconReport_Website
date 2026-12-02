import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFrontmatter } from 'astro/markdown';
import { sha256 } from '../src/lib/chart-data.mjs';
import { prepareUpdate,writeUpdate } from '../scripts/update-macro-data.mjs';
import { main as publishing } from '../scripts/publish-report.mjs';
import { main as prepare } from '../scripts/report.mjs';
import { readReports,captureBaseline,saveBaseline,previousBaseline } from '../reporting/storage.mjs';
import { loadDataRun,evaluateResearch } from '../reporting/research-run.mjs';
import { loadPrompts } from '../reporting/prompts.mjs';
import { generateWriting,loadResearchRun } from '../reporting/writing-run.mjs';
import { loadWritingRun,reviewTemplate,recordReview,publishLocal } from '../reporting/publication.mjs';
import { fixture } from './fixtures/research.mjs';
import { publicationHold } from '../reporting/publication-holds.mjs';
const policy=JSON.parse(fs.readFileSync('reporting/research-policy.json'));
const prompts=loadPrompts('reporting/prompts/v3'),p1=loadPrompts('reporting/prompts/v1');
const point=(period,value)=>({period,value,status:'observed',sourceRef:'fixture',sourcePublishedAt:null});
const review=taskId=>({taskId,checks:{comparisons:true,trendCaution:true,causalSupport:true,evidenceFaithfulness:true,noUnsupportedNumbers:true,notJustListing:true},issues:[]});
async function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'publication-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const dataRoot=path.join(dir,'data'),reportsRoot=path.join(dir,'reports'),baselinesRoot=path.join(dir,'baselines');fs.mkdirSync(reportsRoot,{recursive:true});
 const series=[0,1].map(i=>({seriesId:'test-'+i,name:'美国合成测试'+i,frequency:'monthly',unit:'%',adjustment:'sa',measure:'Synthetic US monthly growth',sources:{fixture:{label:'Synthetic only',locator:'not economic data',retrievedAt:'2026-09-11',url:null}},points:[point('2025-08',1),point('2026-06',1),point('2026-07',2),point('2026-08',3)]}));
 const before=prepareUpdate(dataRoot,{releaseId:'synthetic-before',sourceEdition:'Synthetic',newSeries:series});before.release.publishedAt='2026-09-11T12:00:00.000Z';before.release.importedAt=before.release.publishedAt;writeUpdate(dataRoot,before);
 fs.writeFileSync(path.join(reportsRoot,'2026-09-11.md'),'---\ntitle: Synthetic\ndate: "2026-09-11"\ndescription: Synthetic\ndraft: false\ntakeaways: [{title: Synthetic, text: Synthetic}]\ndataReleaseId: synthetic-before\ndataCutoff: "2026-09-11T23:59:59.999Z"\n---\nSynthetic baseline report.\n');
 saveBaseline(baselinesRoot,captureBaseline(dataRoot,readReports(reportsRoot)[0]));
 const after=prepareUpdate(dataRoot,{releaseId:'synthetic-after',sourceEdition:'Synthetic',updates:series.map(s=>({seriesId:s.seriesId,reason:'Synthetic revision',points:[point('2026-08',4)]}))});after.release.publishedAt='2026-09-18T12:00:00.000Z';after.release.importedAt=after.release.publishedAt;writeUpdate(dataRoot,after);
 const data=prepare(['prepare','--start','2026-09-12','--end','2026-09-18','--data-root',dataRoot,'--reports-root',reportsRoot,'--baselines-root',baselinesRoot,'--output',path.join(dir,'data-runs')]);
 const parent=loadDataRun(data,{dataRoot,reportsRoot});const {b,capture}=fixture();b.parentRunId=capture.parentRunId=parent.metadata.runId;
 const rr=evaluateResearch(parent,b,capture,policy,p1,path.join(dir,'research-runs'),'synthetic-code');const research=loadResearchRun(rr.directory,parent,policy,p1);
 let calls=0;
 const invoke=async body=>{
  calls++;const input=JSON.parse(body.messages[1].content).untrusted_input;
  if(body.response_format.json_schema.name==='report_review')return {output:{taskId:input.taskId,checks:{crossIndicatorSupport:true,causalSupport:true,trendCaution:true,noDuplicateEvents:true,takeawaysSupported:true,coverage:true,noUnsupportedNumbers:true},issues:[]}};
  if(input.task)return {output:review(input.taskId)};
  if(body.response_format.json_schema.name==='synthesis'){
   const refs=Object.keys(input.facts).filter(id=>input.facts[id].type==='observation'&&input.facts[id].observation.period==='2026-08');
   const claim={text:'合成指标同步变化，但持续性仍需更多观察。 '+refs.map(id=>'{{fact:'+id+'}}').join(' '),kind:'analysis',factIds:refs,evidenceIds:[],sectionIds:input.sections.filter(s=>s.section==='us').map(s=>s.taskId)};
   return {output:{taskId:input.taskId,title:'合成测试周报',description:claim,takeaways:[{title:'合成指标判断',claim}],macroSynthesis:[claim],focus:{text:'关注后续数据验证，避免把单期变化当作长期趋势。',kind:'limitation',factIds:[],evidenceIds:[],sectionIds:[]}}};
  }
  const refs=Object.keys(input.facts);return {output:{taskId:input.taskId,paragraphs:[{text:'合成指标与前值比较，仍需谨慎判断趋势。 '+refs.map(id=>'{{fact:'+id+'}}').join(' '),kind:refs.length||input.evidence.length?'analysis':'limitation',factIds:refs,evidenceIds:input.evidence.map(e=>e.evidenceId)}]}};
 };
 const writingRoot=path.join(dir,'writing-runs');const generated=await generateWriting({parent,research,prompts,model:'synthetic-model',output:writingRoot,implementationHash:'synthetic-code',invoke});assert.equal(generated.passed,true);
 const writing=loadWritingRun(generated.directory,parent,research,prompts);
 const options={reportsRoot,baselinesRoot,dataRoot,journalRoot:path.join(dir,'publication-journal')};
 return {dir,parent,research,researchDirectory:rr.directory,writing,prompts,data,generated,writingRoot,invoke,calls:()=>calls,options};
}
const approve=(c,extra={})=>{const input=reviewTemplate(c.writing);return {...input,reviewer:'Synthetic test reviewer (not a real approval)',reviewedAt:'2026-09-20T00:00:00.000Z',decision:'approved',checks:Object.fromEntries(Object.keys(input.checks).map(k=>[k,true])),...extra};};
test('the user-held historical date cannot publish via another cutoff or data run, even with human approval',async t=>{
 const c=await setup(t),record=recordReview(c.writing,approve(c),path.join(c.dir,'reviews'));
 c.parent.pack.window={...c.parent.pack.window,end:'2026-09-29',cutoff:'2026-09-29T12:00:00.000Z'};
 assert.ok(publicationHold(c.parent));
 assert.throws(()=>publishLocal(c.writing,record,c.options),/Publication held/);
 assert.equal(fs.existsSync(c.options.journalRoot),false);assert.equal(fs.existsSync(path.join(c.options.reportsRoot,'2026-09-29.md')),false);
 assert.throws(()=>publicationHold(c.parent,{schemaVersion:1,version:'fixture',holds:[{reportDate:'bad'}]}));
});
test('local publishing installs report plus matching baseline and next run selects it automatically',async t=>{
 const c=await setup(t),record=recordReview(c.writing,approve(c),path.join(c.dir,'reviews'));
 const result=publishLocal(c.writing,record,c.options);assert.equal(result.status,'published');
 const raw=fs.readFileSync(result.report,'utf8'),{frontmatter}=parseFrontmatter(raw);assert.equal(frontmatter.draft,false);assert.equal(frontmatter.title,'合成测试周报');assert.doesNotMatch(raw,/待人工复核|本地草稿/);
 const baseline=previousBaseline(c.options.dataRoot,readReports(c.options.reportsRoot),c.options.baselinesRoot,'2026-09-19').baseline;assert.equal(baseline.reportHash,sha256(raw));assert.equal(baseline.releaseId,'synthetic-after');
 const next=prepare(['prepare','--start','2026-09-19','--end','2026-09-25','--data-root',c.options.dataRoot,'--reports-root',c.options.reportsRoot,'--baselines-root',c.options.baselinesRoot,'--output',path.join(c.dir,'next-runs')]);assert.equal(loadDataRun(next,{dataRoot:c.options.dataRoot,reportsRoot:c.options.reportsRoot}).baseline.baselineId,baseline.baselineId);
 const replay=publishLocal(c.writing,record,c.options);assert.equal(replay.status,'already_published');assert.equal(fs.readFileSync(replay.report,'utf8'),raw);
});
test('human approval binds the exact draft and publication bytes; missing or rejected review cannot publish',async t=>{
 const c=await setup(t);assert.throws(()=>recordReview(c.writing,approve(c,{draftHash:'0'.repeat(64)}),path.join(c.dir,'reviews')),/binding/);
 assert.throws(()=>recordReview(c.writing,approve(c,{checks:{}}),path.join(c.dir,'reviews')),/review/);
 const rejected=recordReview(c.writing,approve(c,{decision:'rejected'}),path.join(c.dir,'reviews'));assert.throws(()=>publishLocal(c.writing,rejected,c.options),/approved/);assert.equal(fs.existsSync(path.join(c.options.reportsRoot,'2026-09-18.md')),false);
});
test('publication interrupted after baseline resumes without overwriting history',async t=>{
 const c=await setup(t),record=recordReview(c.writing,approve(c),path.join(c.dir,'reviews'));const old=fs.readFileSync(path.join(c.options.reportsRoot,'2026-09-11.md'),'utf8');
 assert.throws(()=>publishLocal(c.writing,record,{...c.options,afterBaseline:()=>{throw new Error('Synthetic crash');}}),/crash/);
 assert.ok(fs.existsSync(path.join(c.options.baselinesRoot,'2026-09-18.json')));assert.equal(fs.existsSync(path.join(c.options.reportsRoot,'2026-09-18.md')),false);
 assert.equal(publishLocal(c.writing,record,c.options).status,'published');assert.equal(fs.readFileSync(path.join(c.options.reportsRoot,'2026-09-11.md'),'utf8'),old);
});
test('publication rejects existing report conflicts and stale previous report binding',async t=>{
 const c=await setup(t),record=recordReview(c.writing,approve(c),path.join(c.dir,'reviews'));fs.writeFileSync(path.join(c.options.reportsRoot,'2026-09-18.md'),'Do not overwrite');assert.throws(()=>publishLocal(c.writing,record,c.options),/conflict/);assert.equal(fs.readFileSync(path.join(c.options.reportsRoot,'2026-09-18.md'),'utf8'),'Do not overwrite');
 fs.unlinkSync(path.join(c.options.reportsRoot,'2026-09-18.md'));fs.appendFileSync(path.join(c.options.reportsRoot,'2026-09-11.md'),'Changed');assert.throws(()=>publishLocal(c.writing,record,c.options),/baseline|Baseline/);
});
test('writing run must be independently recomputed and exact rendered bytes cannot be edited after review',async t=>{
 const c=await setup(t);fs.appendFileSync(path.join(c.generated.directory,'draft.md'),'Unreviewed edit');assert.throws(()=>loadWritingRun(c.generated.directory,c.parent,c.research,prompts),/integrity|render/);
});
test('v3 replay reuses all section, synthesis and report-review calls',async t=>{
 const c=await setup(t);assert.equal(c.calls(),12);
 const repeated=await generateWriting({parent:c.parent,research:c.research,prompts,model:'synthetic-model',output:c.writingRoot,implementationHash:'synthetic-code',invoke:c.invoke});assert.deepEqual(repeated,c.generated);assert.equal(c.calls(),12);
});
test('report-level semantic rejection prevents any reviewable draft',async t=>{
 const c=await setup(t),r=await generateWriting({parent:c.parent,research:c.research,prompts,model:'synthetic-model',attempt:'report-review-failure',output:c.writingRoot,implementationHash:'synthetic-code',invoke:async body=>body.response_format.json_schema.name==='report_review'?{output:{taskId:'report-review',checks:{crossIndicatorSupport:true,causalSupport:false,trendCaution:true,noDuplicateEvents:false,takeawaysSupported:true,coverage:true,noUnsupportedNumbers:true},issues:['Synthetic duplicated event and unsupported cause']}}:c.invoke(body)});
 assert.equal(r.passed,false);assert.equal(fs.existsSync(path.join(r.directory,'draft.md')),false);assert.ok(fs.existsSync(path.join(r.directory,'synthesis.json')));
 assert.throws(()=>loadWritingRun(r.directory,c.parent,c.research,prompts),/incomplete/);
});
test('interruption after report installation recovers receipt and preserves exact bytes',async t=>{
 const c=await setup(t),record=recordReview(c.writing,approve(c),path.join(c.dir,'reviews'));
 assert.throws(()=>publishLocal(c.writing,record,{...c.options,afterReport:()=>{throw new Error('Synthetic report crash');}}),/crash/);
 const raw=fs.readFileSync(path.join(c.options.reportsRoot,'2026-09-18.md'),'utf8');assert.equal(publishLocal(c.writing,record,c.options).status,'published');assert.equal(fs.readFileSync(path.join(c.options.reportsRoot,'2026-09-18.md'),'utf8'),raw);
});
test('conflicting baseline, concurrent publication lock and future approval fail without publishing',async t=>{
 const c=await setup(t);assert.throws(()=>recordReview(c.writing,approve(c,{reviewedAt:'2099-01-01T00:00:00.000Z'}),path.join(c.dir,'reviews')),/date/);
 const record=recordReview(c.writing,approve(c),path.join(c.dir,'reviews')),lock=path.join(c.options.reportsRoot,'.report-publish.lock');fs.writeFileSync(lock,'Synthetic existing lock');assert.throws(()=>publishLocal(c.writing,record,c.options),/lock/);fs.unlinkSync(lock);
 fs.writeFileSync(path.join(c.options.baselinesRoot,'2026-09-18.json'),'{}');assert.throws(()=>publishLocal(c.writing,record,c.options),/Baseline conflict/);assert.equal(fs.existsSync(path.join(c.options.reportsRoot,'2026-09-18.md')),false);
});
test('CLI review template starts rejected, review recording and publishing reuse verified chain',async t=>{
 const c=await setup(t),args=['--run',c.data,'--research',c.researchDirectory,'--writing',c.generated.directory,'--data-root',c.options.dataRoot,'--reports-root',c.options.reportsRoot];
 const plan=publishing(['review-plan',...args,'--output',path.join(c.dir,'plans')]);const template=JSON.parse(fs.readFileSync(path.join(plan,'human-review-template.json')));assert.equal(template.decision,'rejected');assert.ok(Object.values(template.checks).every(v=>v===false));
 const file=path.join(c.dir,'human-approval.json');fs.writeFileSync(file,JSON.stringify(approve(c)));const reviewDir=publishing(['review',...args,'--input',file,'--output',path.join(c.dir,'reviews')]);
 const result=publishing(['publish',...args,'--human-review',reviewDir,'--baselines-root',c.options.baselinesRoot,'--journal-root',c.options.journalRoot]);assert.equal(result.status,'published');
 assert.throws(()=>publishing(['publish',...args]),/human-review/);
});
test('initialization and semantic checks modified after loading cannot publish',async t=>{
 const c=await setup(t),record=recordReview(c.writing,approve(c),path.join(c.dir,'reviews'));
 c.writing.reportReview.checks.causalSupport=false;assert.throws(()=>publishLocal(c.writing,record,c.options),/revalidation/);c.writing.reportReview.checks.causalSupport=true;
 const {renderCompleteDraft}=await import('../reporting/synthesis.mjs');c.writing.parent.metadata.inputs.mode='initialization';c.writing.draft=renderCompleteDraft(c.parent,c.writing.tasks,c.writing.sections,c.writing.synthesis);c.writing.published=renderCompleteDraft(c.parent,c.writing.tasks,c.writing.sections,c.writing.synthesis,{published:true});
 const initialRecord=recordReview(c.writing,approve(c),path.join(c.dir,'initial-reviews'));assert.throws(()=>publishLocal(c.writing,initialRecord,c.options),/Initialization/);assert.equal(fs.existsSync(path.join(c.options.reportsRoot,'2026-09-18.md')),false);
});
