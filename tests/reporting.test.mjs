import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { prepareUpdate, writeUpdate } from '../scripts/update-macro-data.mjs';
import { sha256 } from '../src/lib/chart-data.mjs';
import { canonical, digest, loadSnapshot, makeBaseline, makeReconstructedBaseline, baselineContext, verifyBaseline, requireDescendant, classifyObservation, detectUpdates, buildFactPack, validateFactPack } from '../reporting/core.mjs';
import { readReports, captureBaseline, previousBaseline, saveBaseline, saveRun } from '../reporting/storage.mjs';
import { writingTasks } from '../reporting/writing.mjs';
import { synthesisTask } from '../reporting/synthesis.mjs';

// All numbers below are synthetic fixtures, never economic observations.
const point=(period,value,extra={})=>({period,value,status:value===null?'missing':'observed',sourceRef:'fixture',sourcePublishedAt:null,...extra});
const series=(extra={})=>({seriesId:'test-monthly',name:'美国测试',frequency:'monthly',unit:'万人',adjustment:'sa',measure:'Synthetic US test level',sources:{fixture:{label:'Synthetic fixture',locator:'test only',retrievedAt:'2026-09-01',url:null}},points:[point('2025-08',100),point('2026-06',null),point('2026-07',110),point('2026-08',120)],...extra});
const policy=JSON.parse(fs.readFileSync('reporting/policy.json','utf8'));
const options={start:'2026-09-12',end:'2026-09-18',cutoff:'2026-09-18T23:59:59.999Z',policy:{...policy,relativeChangeSeries:[...policy.relativeChangeSeries,'test-monthly']}};
function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'reporting-test-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true})); return root;
}
function write(root,batch,date) {
 const prepared=prepareUpdate(root,{sourceEdition:'Synthetic fixture',...batch});
 prepared.release.publishedAt=date+'T12:00:00.000Z'; prepared.release.importedAt=prepared.release.publishedAt;
 writeUpdate(root,prepared); return loadSnapshot(root,batch.releaseId);
}
function versions(t) {
 const root=fixture(t);
 const before=write(root,{releaseId:'before',newSeries:[series()]},'2026-09-11');
 const after=write(root,{releaseId:'after',updates:[{seriesId:'test-monthly',reason:'Synthetic revision',points:[point('2026-06',105),point('2026-07',115),point('2026-09',130,{status:'provisional',sourcePublishedAt:'2026-09-15'})]}]},'2026-09-18');
 return {root,before,after};
}
const pack=(before,after,opts=options)=>buildFactPack(before,after,detectUpdates(before,after),opts);
function historical(t) {
 const {before,after}=versions(t),edition='2026-09-11',quote=`根据 ${edition} 数据库版本补充；非原始发布快照。`;
 before.release.sourceEdition=edition;before.release.publishedAt='2026-09-17T12:00:00.000Z';
 const fileSha256=digest('synthetic workbook');before.series['test-monthly'].sources.fixture.fileSha256=fileSha256;
 const report={data:{date:edition,draft:false,charts:[{versionNote:quote}]},hash:digest('synthetic historical report')};
 const provenance={kind:'user_authorized_database_edition_reconstruction',authorization:'Use the cited database edition',sourceEdition:edition,editionEvidence:quote,sourceFileSha256:fileSha256,mappingHash:digest('synthetic map')};
 return {before,after,report,provenance};
}
test('explicit reconstruction binds complete edition without pretending later import existed at publication',t=>{
 const {before,report,provenance}=historical(t),baseline=makeReconstructedBaseline(before,report,provenance);
 assert.equal(baseline.schemaVersion,2);assert.equal(baseline.archivePublishedAt,before.release.publishedAt);
 assert.deepEqual(baseline.series,before.release.series);assert.equal(verifyBaseline(baseline,before,report),baseline);
 assert.deepEqual(makeReconstructedBaseline(before,report,provenance),baseline);
 assert.throws(()=>makeBaseline(before,{reportDate:report.data.date,reportHash:report.hash,cutoff:baseline.cutoff}),/after cutoff/);
});
test('reconstruction fails for absent permission, mismatched edition, missing report evidence and wrong workbook',t=>{
 const {before,report,provenance}=historical(t);
 for(const delta of [{authorization:''},{sourceEdition:'2026-09-10'},{editionEvidence:'Unsubstantiated 2026-09-11'},{sourceFileSha256:digest('other workbook')}])assert.throws(()=>makeReconstructedBaseline(before,report,{...provenance,...delta}));
 assert.throws(()=>makeReconstructedBaseline(before,{...report,data:{...report.data,dataReleaseId:'before'}},provenance),/explicit/);
});
test('reconstructed baseline rejects known future publications and tampered report/release identity',t=>{
 const {before,report,provenance}=historical(t),baseline=makeReconstructedBaseline(before,report,provenance);
 assert.throws(()=>verifyBaseline(baseline,before,{...report,hash:digest('changed report')}),/mismatch/);
 assert.throws(()=>verifyBaseline({...baseline,releaseHash:digest('changed archive')},before,report),/mismatch/);
 before.series['test-monthly'].points.at(-1).sourcePublishedAt='2026-09-12';
 assert.throws(()=>makeReconstructedBaseline(before,report,provenance),/Future source/);
});
test('reconstruction caveat is part of Fact Pack and deterministic validation',t=>{
 const {before,after,report,provenance}=historical(t),baseline=makeReconstructedBaseline(before,report,provenance);
 const opts={...options,baselineContext:baselineContext(baseline)},result=pack(before,after,opts);
 assert.match(result.baselineContext.warning,/not an original/);
 assert.equal(validateFactPack(result,before,after,opts).passed,true);
 const parent={pack:result,metadata:{inputs:{mode:'since_published_report'}}};
 const tasks=writingTasks(parent,{evidence:[],assessments:[],coverage:[]},{selectedEventIds:[]});
 assert.ok(tasks.every(task=>task.baselineContext.warning===result.baselineContext.warning));
 assert.deepEqual(synthesisTask(parent,tasks,tasks.map(()=>({paragraphs:[]}))).baselineContext,result.baselineContext);
 delete result.baselineContext;assert.equal(validateFactPack(result,before,after,opts).passed,false);
});
function authored(directory,date='2026-09-11',extra='') {
 const raw=`---\ntitle: Test\ndate: '${date}'\ndescription: Test\ndraft: false\ndataReleaseId: before\ndataCutoff: '2026-09-11T23:59:59.999Z'\n${extra}---\nSynthetic report.\n`;
 fs.mkdirSync(directory,{recursive:true}); fs.writeFileSync(path.join(directory,date+'.md'),raw);
 return readReports(directory).find(r=>r.data.date===date);
}

test('classification separates new periods, revisions, explicit null fill, historical gap, unchanged and status revision',()=>{
 assert.equal(classifyObservation(null,point('2026-08',2),'2026-07'),'new_period');
 assert.equal(classifyObservation(null,point('2026-06',2),'2026-07'),'filled_missing_value');
 assert.equal(classifyObservation(null,point('2026-06',null),'2026-07'),'unchanged');
 assert.equal(classifyObservation(point('2026-08',null),point('2026-08',0)),'filled_missing_value');
 assert.equal(classifyObservation(point('2026-08',1),point('2026-08',2)),'revision');
 assert.equal(classifyObservation(point('2026-08',1,{status:'provisional'}),point('2026-08',1)),'revision');
 assert.equal(classifyObservation(point('2026-08',1),point('2026-08',null)),'revision');
 assert.equal(classifyObservation(point('2026-08',1),point('2026-08',1)),'unchanged');
});
test('full-release comparison finds older revisions and all monthly updates without inspecting report prose',t=>{
 const {before,after}=versions(t), updates=detectUpdates(before,after), result=pack(before,after);
 assert.deepEqual(updates.series[0].counts,{new_period:1,revision:1,filled_missing_value:1,unchanged:2});
 assert.deepEqual(result.monthlyUpdateCandidates,['test-monthly']);
 const s=result.series[0];
 assert.equal(s.latestValue,130);assert.equal(s.previousValue,120);
 assert.equal(s.revisions[0].previous.value,110); assert.equal(s.revisions[0].current.value,115);
 assert.equal(s.changes.find(c=>c.period==='2026-09').publicationInWindow,true);
 assert.equal(s.changes.find(c=>c.period==='2026-07').publicationInWindow,null);
 assert.equal(s.baselineLatest.value,120);
});
test('provenance-only changes do not become economic revisions',t=>{
 const {before}=versions(t), after=structuredClone(before);
 after.series['test-monthly'].sources.fixture.label='Corrected fixture attribution';
 const update=detectUpdates(before,after).series[0];
 assert.equal(update.counts.revision,0); assert.equal(update.provenanceChanges.length,4);
});
test('new series coverage and unknown geography do not masquerade as known weekly US releases',t=>{
 const {before,after}=versions(t);
 const current=structuredClone(after); current.series.new=series({seriesId:'new',name:'Unclassified',measure:'Unclassified'});
 current.release.series.new=current.release.series['test-monthly'];
 const result=pack(before,current);
 assert.deepEqual(result.unclassifiedSeries,['new']);
 assert.equal(result.series.find(s=>s.seriesId==='new').introducedCoverage.observationCount,4);
 assert.deepEqual(result.series.find(s=>s.seriesId==='new').changes,[]);
 const initial=pack(null,after); assert.deepEqual(initial.monthlyUpdateCandidates,[]); assert.deepEqual(initial.newMonthlyCoverage,['test-monthly']);
});
test('semantic changes, removed series and removed observations fail closed',t=>{
 const {before,after}=versions(t);
 for (const change of [s=>delete s.series['test-monthly'],s=>s.series['test-monthly'].points.shift(),s=>s.series['test-monthly'].unit='美元',s=>s.series['test-monthly'].frequency='weekly']) {
  const copy=structuredClone(after);change(copy);assert.throws(()=>detectUpdates(before,copy),/removed|Semantic/);
 }
});
test('missing latest value stays null, calendar gaps are not bridged and zero is not missing',t=>{
 const {before}=versions(t), current=structuredClone(before),s=current.series['test-monthly'];
 s.points=[point('2026-06',100),point('2026-08',null)];
 const result=pack(null,current).series[0];
 assert.equal(result.latestValue,null);assert.equal(result.previousValue,100);
 assert.equal(result.comparisons[0].expectedPreviousPeriod,'2026-07');assert.equal(result.comparisons[0].difference.value,null);
 s.points=[point('2026-07',0),point('2026-08',10)];
 const zero=pack(null,current).series[0].comparisons[0];
 assert.equal(zero.difference.value,10);assert.equal(zero.percentChange.value,null);assert.equal(zero.percentChange.reason,'nonpositive_denominator');
});
test('monthly percent growth uses calendar lags; published growth series compare in percentage points',t=>{
 const {before}=versions(t),s=pack(null,before).series[0];
 assert.equal(s.comparisons[1].comparison,'YoY');assert.equal(s.comparisons[1].percentChange.value,20);
 const current=structuredClone(before);current.series['test-monthly'].unit='%';current.series['test-monthly'].name='美国同比增速';
 const r=pack(null,current).series[0].comparisons[0];
 assert.equal(r.difference.unit,'percentage_points');assert.equal(r.difference.value,10);assert.equal(r.basisPoints,null);assert.equal(r.percentChange.value,null);
});
test('interest rate changes retain percent levels, percentage points and basis points separately',t=>{
 const {before}=versions(t), current=structuredClone(before),s=current.series['test-monthly'];
 Object.assign(s,{name:'美国测试利率',unit:'%',frequency:'weekly',points:[point('2026-09-04',3),point('2026-09-11',3.25)]});
 const r=pack(null,current).series[0].comparisons[0];
 assert.equal(r.comparison,'WoW'); assert.equal(r.difference.value,0.25);assert.equal(r.basisPoints.value,25);assert.equal(r.current.value,3.25);
});
test('daily WoW uses exactly seven days, never the previous trading row',t=>{
 const {before}=versions(t),current=structuredClone(before),s=current.series['test-monthly'];
 Object.assign(s,{frequency:'daily',points:[point('2026-09-10',1),point('2026-09-11',2)]});
 const r=pack(null,current).series[0];assert.equal(r.previousPeriod,'2026-09-10');assert.equal(r.comparisons[0].expectedPreviousPeriod,'2026-09-04');assert.equal(r.comparisons[0].difference.value,null);
});
test('native CARTS calendar is retained without fabricated weekly changes',t=>{
 const {before}=versions(t),current=structuredClone(before),s=current.series['test-monthly'];
 Object.assign(s,{frequency:'weekly',points:[point('2026-08-28',10),point('2026-09-07',11)]});
 const result=pack(null,current,{...options,policy:{...options.policy,nativeCalendarSeries:['test-monthly']}}).series[0];
 assert.equal(result.latestValue,11);assert.equal(result.comparisons[0].difference.reason,'native_calendar_requires_review');
});
test('future vintages, future retrievals and malformed report windows are rejected',t=>{
 const {before,after}=versions(t);
 assert.throws(()=>pack(before,after,{...options,end:'2026-09-17',cutoff:'2026-09-17T23:59:59.999Z'}),/after cutoff/);
 assert.throws(()=>pack(before,after,{...options,start:'2026-02-30'}),/Invalid report/);
 assert.throws(()=>pack(before,after,{...options,cutoff:'2026-09-19T00:00:00.000Z'}),/window end/);
 const current=structuredClone(after);current.series['test-monthly'].sources.fixture.retrievedAt='2026-09-19';
 assert.throws(()=>pack(before,current),/Future source retrieval/);
});
test('baseline pins the entire data state and verifies both report and release integrity',t=>{
 const {root,before}=versions(t),report=authored(path.join(root,'reports'));
 const baseline=captureBaseline(root,report);
 assert.deepEqual(baseline.series,before.release.series);
 assert.equal(verifyBaseline(baseline,before,report),baseline);
 assert.throws(()=>verifyBaseline(baseline,before,{...report,hash:'f'.repeat(64)}),/mismatch/);
 assert.throws(()=>verifyBaseline({...baseline,releaseHash:'f'.repeat(64)},before,report),/mismatch/);
 assert.throws(()=>captureBaseline(root,{...report,data:{...report.data,draft:true}}),/Published report/);
 assert.throws(()=>makeBaseline(before,{reportDate:'2026-09-05',reportHash:report.hash,cutoff:'2026-09-05T23:59:59.999Z'}),/after cutoff/);
});
test('latest published baseline selection ignores drafts and refuses fallback past a missing baseline',t=>{
 const {root}=versions(t),dir=path.join(root,'reports'),report=authored(dir),baseDir=path.join(root,'baselines');
 const baseline=captureBaseline(root,report);saveBaseline(baseDir,baseline);
 fs.writeFileSync(path.join(dir,'2026-09-12.md'),"---\ndate: '2026-09-12'\ndraft: true\n---\nDraft");
 assert.equal(previousBaseline(root,readReports(dir),baseDir,'2026-09-13').baseline.baselineId,baseline.baselineId);
 fs.writeFileSync(path.join(dir,'2026-09-12.md'),"---\ndate: '2026-09-12'\ndraft: false\n---\nNew report with no baseline");
 assert.throws(()=>previousBaseline(root,readReports(dir),baseDir,'2026-09-13'),/Missing baseline.*2026-09-12/);
});
test('legacy chart pins cannot be used as body-wide baseline',()=>{
 const reports=readReports('src/content/reports');
 for (const report of reports) assert.throws(()=>captureBaseline('src/data/macro',report),/explicit dataReleaseId/);
});
test('fork/rollback rejection and immutable source hashes',t=>{
 const {root,before,after}=versions(t);
 requireDescendant(root,before.release,after.release);
 assert.throws(()=>requireDescendant(root,after.release,before.release),/descend/);
 const ref=before.release.series['test-monthly'];fs.appendFileSync(path.join(root,ref.path),' ');
 assert.throws(()=>loadSnapshot(root,'before'),/hash mismatch/);
});
test('tampered numbers, units, comparison labels, dates, revisions and nulls fail recomputation',t=>{
 const {before,after}=versions(t),result=pack(before,after);
 assert.equal(validateFactPack(result,before,after,options).passed,true);
 for(const mutate of [p=>p.series[0].latestValue=0,p=>p.series[0].unit='wrong',p=>p.series[0].comparisons[0].comparison='WoW',p=>p.series[0].statisticsPeriod='2026-08',p=>p.series[0].changes[0].kind='new_period',p=>p.series[0].comparisons[1].difference.value=0]) {
  const copy=structuredClone(result);mutate(copy);assert.equal(validateFactPack(copy,before,after,options).passed,false);
 }
 assert.equal(validateFactPack(result,before,after,options).publishAllowed,false);
});
test('baseline and run persistence are immutable and byte-identical on retry',t=>{
 const {root}=versions(t),report=authored(path.join(root,'reports')),baseline=captureBaseline(root,report),dir=path.join(root,'baselines');
 const file=saveBaseline(dir,baseline),first=fs.statSync(file).mtimeMs;
 saveBaseline(dir,baseline);assert.equal(fs.statSync(file).mtimeMs,first);
 assert.throws(()=>saveBaseline(dir,{...baseline,reportHash:'a'.repeat(64)}),/conflict/);
 const artifacts={'metadata.json':{test:true}},id=digest(artifacts),out=path.join(root,'runs');
 const run=saveRun(out,id,artifacts);assert.equal(saveRun(out,id,artifacts),run);
 assert.throws(()=>saveRun(out,id,{'metadata.json':{test:false}}),/conflict/);
 assert.equal(digest({a:1,b:2}),digest({b:2,a:1}));assert.equal(canonical({a:null}),'{"a":null}');
});
test('CLI runs end to end from published baseline; retries create neither releases nor reports',t=>{
 const {root}=versions(t),reports=path.join(root,'reports'),baselines=path.join(root,'baselines'),out=path.join(root,'runs');
 authored(reports);
 const common=['--data-root',root,'--reports-root',reports,'--baselines-root',baselines];
 const run=args=>spawnSync(process.execPath,['scripts/report.mjs',...args,...common],{encoding:'utf8'});
 const b=run(['baseline','--report','2026-09-11']);assert.equal(b.status,0,b.stderr);
 const args=['prepare','--start',options.start,'--end',options.end,'--output',out];
 const state=()=>sha256(fs.readFileSync(path.join(root,'current.json'))+fs.readFileSync(path.join(reports,'2026-09-11.md')));
 const initialState=state(),one=run(args),two=run(args);assert.equal(one.status,0,one.stderr);assert.equal(two.status,0,two.stderr);assert.equal(one.stdout,two.stdout);
 assert.equal(state(),initialState);assert.equal(fs.readdirSync(out).length,1);
 const result=JSON.parse(one.stdout);assert.equal(result.publishAllowed,false);assert.equal(result.monthlyUpdateCandidates,1);
 assert.deepEqual(fs.readdirSync(result.directory).sort(),['baseline.json','detected-updates.json','metadata.json','validation.json','weekly-fact-pack.json']);
 const failed=run(['prepare','--start','2026-09-10','--end','2026-09-11','--output',out]);assert.notEqual(failed.status,0);
 const init=run([...args,'--initial']);assert.equal(init.status,0,init.stderr);assert.equal(JSON.parse(init.stdout).mode,'initialization');
});

test('quarterly and annual comparisons preserve their own calendars',t=>{
 const {before}=versions(t),current=structuredClone(before),s=current.series['test-monthly'];
 Object.assign(s,{frequency:'quarterly',points:[point('2025-Q2',10),point('2026-Q1',11),point('2026-Q2',12)]});
 const quarter=pack(null,current).series[0].comparisons;
 assert.equal(quarter[0].comparison,'QoQ');assert.equal(quarter[0].expectedPreviousPeriod,'2026-Q1');
 assert.equal(quarter[1].comparison,'YoY');assert.equal(quarter[1].expectedPreviousPeriod,'2025-Q2');
 Object.assign(s,{frequency:'annual',points:[point('2024',10),point('2025',12)]});
 const annual=pack(null,current).series[0].comparisons;
 assert.equal(annual.length,1);assert.equal(annual[0].comparison,'YoY');assert.equal(annual[0].expectedPreviousPeriod,'2024');
});
test('non-finite derived values fail instead of becoming JSON null',t=>{
 const {before}=versions(t),current=structuredClone(before);
 current.series['test-monthly'].points=[point('2026-07',-1e308),point('2026-08',1e308)];
 assert.throws(()=>pack(null,current),/Non-finite derived fact/);
});
test('unchanged data in a new release produce no monthly update candidates',t=>{
 const {before}=versions(t),current=structuredClone(before);current.release.releaseId='metadata-only';
 const result=pack(before,current);
 assert.deepEqual(result.monthlyUpdateCandidates,[]);assert.deepEqual(result.series[0].changes,[]);
 assert.equal(result.series[0].counts.unchanged,4);
});
