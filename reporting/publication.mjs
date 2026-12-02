import fs from 'node:fs';
import path from 'node:path';
import { z } from 'astro/zod';
import { parseFrontmatter } from 'astro/markdown';
import { sha256 } from '../src/lib/chart-data.mjs';
import { reportSchema } from '../src/lib/report-schema.mjs';
import { digest,canonical,encode,loadSnapshot,makeBaseline,verifyBaseline } from './core.mjs';
import { saveRun,saveBaseline,readReports } from './storage.mjs';
import { writingTasks } from './writing.mjs';
import { synthesisTask,writingValidation,renderCompleteDraft } from './synthesis.mjs';
import { publicationHold,assertNoPublicationHold } from './publication-holds.mjs';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const timestamp=z.iso.datetime({precision:3,offset:false});
export const humanReviewSchema=z.strictObject({schemaVersion:z.literal(1),writingRunId:hash,dataRunId:hash,researchRunId:hash,draftHash:hash,publishedHash:hash,reportDate:z.string(),reviewer:z.string().trim().min(2).max(100),reviewedAt:timestamp,decision:z.enum(['approved','rejected']),checks:z.strictObject({numbers:z.boolean(),periodsAndUnits:z.boolean(),sourcesAndDates:z.boolean(),monthlyCoverage:z.boolean(),crossIndicatorAnalysis:z.boolean(),causalAndTrendClaims:z.boolean(),duplicates:z.boolean(),takeaways:z.boolean(),publication:z.boolean()}),notes:z.string().max(4000)});

export function loadWritingRun(directory,parent,research,prompts) {
 const meta=read(path.join(directory,'metadata.json'));
 if(meta.schemaVersion!==2||meta.stage!=='writing'||meta.runId!==path.basename(directory)||digest(meta.inputs)!==meta.runId||meta.inputs.parentRunId!==parent.metadata.runId||meta.inputs.researchRunId!==research.meta.runId||meta.inputs.promptHash!==prompts.hash)throw new Error('Writing run integrity failure; complete v3 synthesis required');
 const names=Object.keys(meta.artifactHashes??{}),expected=['tasks.json','sections.json','reviews.json','synthesis-task.json','synthesis.json','report-review.json','validation.json','draft.md'].sort();
 if(canonical(names.sort())!==canonical(expected)||canonical(fs.readdirSync(directory).sort())!==canonical([...expected,'metadata.json'].sort()))throw new Error('Writing artifacts incomplete');
 const artifacts={};for(const name of names){const raw=fs.readFileSync(path.join(directory,name),'utf8');artifacts[name]=name==='draft.md'?raw:JSON.parse(raw);if(digest(artifacts[name])!==meta.artifactHashes[name])throw new Error('Writing artifact integrity failure');}
 const tasks=writingTasks(parent,research.bundle,research.result),sections=artifacts['sections.json'],reviews=artifacts['reviews.json'];
 if(digest(tasks)!==meta.inputs.tasksHash||canonical(tasks)!==canonical(artifacts['tasks.json']))throw new Error('Writing tasks differ from deterministic selection');
 const input=synthesisTask(parent,tasks,sections),synthesis=artifacts['synthesis.json'],reportReview=artifacts['report-review.json'];
 if(canonical(input)!==canonical(artifacts['synthesis-task.json']))throw new Error('Synthesis context integrity failure');
 const validation=writingValidation(tasks,sections,reviews,synthesis,input,reportReview);
 if(!validation.passed||canonical(validation)!==canonical(artifacts['validation.json']))throw new Error('Writing revalidation failed');
 const draft=renderCompleteDraft(parent,tasks,sections,synthesis);
 if(draft!==artifacts['draft.md'])throw new Error('Draft differs from deterministic render');
 const published=renderCompleteDraft(parent,tasks,sections,synthesis,{published:true});
 reportSchema.parse(parseFrontmatter(draft).frontmatter);reportSchema.parse(parseFrontmatter(published).frontmatter);
 return {meta,parent,research,tasks,sections,reviews,synthesis,reportReview,validation,draft,published,directory};
}
export function reviewTemplate(writing) {
 return {schemaVersion:1,writingRunId:writing.meta.runId,dataRunId:writing.parent.metadata.runId,researchRunId:writing.research.meta.runId,draftHash:sha256(writing.draft),publishedHash:sha256(writing.published),reportDate:writing.parent.pack.window.end,
  reviewer:'',reviewedAt:'',decision:'rejected',checks:{numbers:false,periodsAndUnits:false,sourcesAndDates:false,monthlyCoverage:false,crossIndicatorAnalysis:false,causalAndTrendClaims:false,duplicates:false,takeaways:false,publication:false},notes:''};
}
export function validateHumanReview(writing,input,{now=new Date()}={}) {
 const parsed=humanReviewSchema.safeParse(input);if(!parsed.success)throw new Error('Invalid human review schema');
 const r=parsed.data,expected=reviewTemplate(writing);
 for(const key of ['writingRunId','dataRunId','researchRunId','draftHash','publishedHash','reportDate'])if(r[key]!==expected[key])throw new Error('Human review binding mismatch: '+key);
 if(Date.parse(r.reviewedAt)>now.valueOf()||r.reviewedAt<writing.parent.pack.window.cutoff)throw new Error('Human review date is future or before the cutoff');
 if(r.decision==='approved'&&!Object.values(r.checks).every(Boolean))throw new Error('Approved human review has incomplete checks');
 return r;
}
export function recordReview(writing,input,output) {
 const review=validateHumanReview(writing,input),id=digest(review);
 const directory=saveRun(output,id,{'human-review.json':review,'metadata.json':{schemaVersion:1,runId:id,stage:'human_review',decision:review.decision,writingRunId:writing.meta.runId,publishAllowed:review.decision==='approved'&&writing.parent.metadata.inputs.mode==='since_published_report'&&!publicationHold(writing.parent)}});
 return {id,directory,review};
}
export function loadHumanReview(directory,writing) {
 const review=validateHumanReview(writing,read(path.join(directory,'human-review.json'))),meta=read(path.join(directory,'metadata.json')),id=digest(review);
 if(path.basename(directory)!==id||meta.runId!==id||meta.stage!=='human_review'||meta.writingRunId!==writing.meta.runId||meta.decision!==review.decision)throw new Error('Human review record integrity failure');
 return {id,directory,review};
}
function exactFile(file,text,label){if(fs.existsSync(file)&&(!fs.lstatSync(file).isFile()||fs.lstatSync(file).isSymbolicLink()||fs.readFileSync(file,'utf8')!==text))throw new Error(label+' conflict; existing file will not be overwritten');}
function install(file,text) {
 exactFile(file,text,'Report');if(fs.existsSync(file))return;
 fs.mkdirSync(path.dirname(file),{recursive:true});const temp=fs.mkdtempSync(path.join(path.dirname(file),'.publication-'));
 try{const staged=path.join(temp,'report');fs.writeFileSync(staged,text);try{fs.linkSync(staged,file);}catch(e){if(e.code!=='EEXIST')throw e;exactFile(file,text,'Report');}}
 finally{fs.rmSync(temp,{recursive:true,force:true});}
}
/** Publish is ordered baseline -> report -> receipt. Interrupted operations resume from immutable intent. */
export function publishLocal(writing,record,{dataRoot,reportsRoot,baselinesRoot,journalRoot,afterBaseline,afterReport}={}) {
 assertNoPublicationHold(writing.parent);
 const recomputed=writingValidation(writing.tasks,writing.sections,writing.reviews,writing.synthesis,synthesisTask(writing.parent,writing.tasks,writing.sections),writing.reportReview);
 if(!recomputed.passed||canonical(recomputed)!==canonical(writing.validation)||renderCompleteDraft(writing.parent,writing.tasks,writing.sections,writing.synthesis)!==writing.draft||renderCompleteDraft(writing.parent,writing.tasks,writing.sections,writing.synthesis,{published:true})!==writing.published)throw new Error('Publication writing revalidation failed');
 const review=validateHumanReview(writing,record.review);
 if(record.id!==digest(review)||review.decision!=='approved')throw new Error('Explicit approved human review required');
 if(writing.parent.metadata.inputs.mode!=='since_published_report')throw new Error('Initialization cannot publish; authentic previous report baseline required');
 const snapshot=loadSnapshot(dataRoot,writing.parent.pack.releaseId);
 if(snapshot.releaseHash!==writing.parent.pack.releaseHash)throw new Error('Publication release mismatch');
 const fm=reportSchema.parse(parseFrontmatter(writing.published).frontmatter);
 if(fm.draft||fm.date!==review.reportDate||fm.dataReleaseId!==snapshot.release.releaseId||fm.dataCutoff!==writing.parent.pack.window.cutoff||sha256(writing.published)!==review.publishedHash||sha256(writing.draft)!==review.draftHash||!writing.validation.passed)throw new Error('Publication content binding failure');
 const baseline=makeBaseline(snapshot,{reportDate:fm.date,reportHash:review.publishedHash,cutoff:fm.dataCutoff});
 const report=path.join(reportsRoot,fm.date+'.md'),baselineFile=path.join(baselinesRoot,fm.date+'.json');
 const inputs={writingRunId:writing.meta.runId,humanReviewId:record.id,reportHash:review.publishedHash,baselineId:baseline.baselineId},id=digest(inputs);
 const intent={'publication.json':{schemaVersion:1,publicationId:id,inputs,reportDate:fm.date},'report.json':{markdown:writing.published},'baseline.json':baseline,'human-review.json':review};
 fs.mkdirSync(reportsRoot,{recursive:true});const lock=path.join(reportsRoot,'.report-publish.lock');let fd;
 try{fd=fs.openSync(lock,'wx');}catch{throw new Error('Local publication is running or interrupted; inspect publication lock');}
 try{
  fs.writeFileSync(fd,encode({publicationId:id}));
  exactFile(report,writing.published,'Report');exactFile(baselineFile,encode(baseline),'Baseline');
  const receiptDirectory=path.join(journalRoot,'completed',id);
  if(fs.existsSync(receiptDirectory)){
   if(!fs.existsSync(report)||!fs.existsSync(baselineFile))throw new Error('Published receipt has missing report or baseline');
   saveRun(path.join(journalRoot,'intents'),id,intent);
   saveRun(path.join(journalRoot,'completed'),id,{'receipt.json':{schemaVersion:1,publicationId:id,inputs,status:'published',reportDate:fm.date}});
   return {status:'already_published',publicationId:id,report,baseline:baselineFile};
  }
  const reports=readReports(reportsRoot).filter(r=>r.data.date!==fm.date);
  const previous=reports.filter(r=>!r.data.draft).sort((a,b)=>b.data.date.localeCompare(a.data.date))[0];
  if(!previous||previous.data.date>=writing.parent.pack.window.start||previous.data.date!==writing.parent.baseline.reportDate)throw new Error('Latest published report changed; prepare a new baseline run');
  const previousSnapshot=loadSnapshot(dataRoot,writing.parent.baseline.releaseId);verifyBaseline(writing.parent.baseline,previousSnapshot,previous);
  const storedPrevious=read(path.join(baselinesRoot,previous.data.date+'.json'));
  if(canonical(storedPrevious)!==canonical(writing.parent.baseline))throw new Error('Previous stored baseline changed');
  saveRun(path.join(journalRoot,'intents'),id,intent);
  saveBaseline(baselinesRoot,baseline);afterBaseline?.();
  install(report,writing.published);afterReport?.();
  saveRun(path.join(journalRoot,'completed'),id,{'receipt.json':{schemaVersion:1,publicationId:id,inputs,status:'published',reportDate:fm.date}});
  return {status:'published',publicationId:id,report,baseline:baselineFile};
 }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
