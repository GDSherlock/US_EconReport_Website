import fs from 'node:fs';
import path from 'node:path';
import { digest,canonical,loadSnapshot,verifyBaseline,requireDescendant,detectUpdates,validateFactPack,baselineContext } from './core.mjs';
import { readReports,saveRun } from './storage.mjs';
import { captureSchema } from './source-capture.mjs';
import { researchPlan,validateResearch } from './research.mjs';
import { promptMessages } from './prompts.mjs';
import { z } from 'astro/zod';
import { bundleSchema } from './research.mjs';
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
export function loadDataRun(directory,{dataRoot='src/data/macro',reportsRoot='src/content/reports',policyFile='reporting/policy.json'}={}) {
 const metadata=json(path.join(directory,'metadata.json')),pack=json(path.join(directory,'weekly-fact-pack.json')),baseline=json(path.join(directory,'baseline.json'));
 if(metadata.stage!=='fact_pack'||digest(metadata.inputs)!==metadata.runId||path.basename(directory)!==metadata.runId)throw new Error('Invalid data-run identity');
 if(metadata.inputs.releaseId!==pack.releaseId||metadata.inputs.releaseHash!==pack.releaseHash||canonical(metadata.inputs.window)!==canonical(pack.window))throw new Error('Data-run input mismatch');
 const policy=json(policyFile),current=loadSnapshot(dataRoot,pack.releaseId);
 let previous=null;
 if(metadata.inputs.mode==='since_published_report'){
  previous=loadSnapshot(dataRoot,baseline.releaseId);
  const report=readReports(reportsRoot).find(r=>r.data.date===baseline.reportDate);
  if(!report)throw new Error('Baseline report missing');verifyBaseline(baseline,previous,report);
  if(metadata.inputs.baselineId!==baseline.baselineId)throw new Error('Baseline ID mismatch');
  requireDescendant(dataRoot,previous.release,current.release);
 }else if(metadata.inputs.mode!=='initialization'||metadata.inputs.baselineId!==null||baseline.status!=='unavailable')throw new Error('Invalid baseline mode');
 if(metadata.inputs.policyHash!==digest(policy))throw new Error('Data policy changed; prepare a new Fact Pack');
 const options={...pack.window,policy,baselineContext:baselineContext(baseline)};
 if(!validateFactPack(pack,previous,current,options).passed||canonical(detectUpdates(previous,current))!==canonical(json(path.join(directory,'detected-updates.json'))))throw new Error('Data artifacts failed deterministic recomputation');
 return {metadata,pack,baseline};
}
export function savePlan(parent,policy,prompts,output,implementationHash,roster=null) {
 const plan=researchPlan(parent,policy,roster);
 const inputs={parentRunId:parent.metadata.runId,planHash:digest(plan),rosterHash:digest(roster),promptHash:prompts.hash,implementationHash};
 const requests=['research-fed','research-ecb-boj','research-news'].map(id=>promptMessages(prompts,id,{plan,roster}));
 const runId=digest(inputs);
 const sourceRequest={schemaVersion:1,parentRunId:parent.metadata.runId,attempt:'initial',sources:Object.entries(policy.entrypoints).flatMap(([bank,urls])=>urls.map((url,i)=>({sourceId:`${bank}-entry-${i+1}`,url})))};
 return saveRun(output,runId,{'research-plan.json':plan,'research-requests.json':requests,'source-request.json':sourceRequest,
  'research-schema.json':z.toJSONSchema(bundleSchema),
  'metadata.json':{schemaVersion:1,runId,inputs,stage:'research_plan',researchStatus:'not_run',publishAllowed:false}});
}
export function evaluateResearch(parent,raw,captured,policy,prompts,output,implementationHash) {
 const capture=captureSchema.parse(captured);
 const result=validateResearch(raw,parent,capture,policy);
 const inputs={parentRunId:parent.metadata.runId,evidenceHash:digest(raw),captureHash:digest(capture),policyHash:digest(policy),promptHash:prompts.hash,implementationHash};
 const runId=digest(inputs),valid=result.passed;
 const artifacts={'research-input.json':raw,'sources.json':capture,'research-validation.json':result,
  'metadata.json':{schemaVersion:1,runId,inputs,stage:'research_validation',researchStatus:valid?'passed':'failed',writingStatus:'not_run',publishAllowed:false}};
 if(valid){
  const plan=researchPlan(parent,policy,raw.roster),selected=new Set(result.selectedEventIds);
  const priority=e=>e.eventType==='policy_document'?0:e.eventType==='policy_speech'?1:2;
  const fed=raw.evidence.filter(e=>e.section==='fed').sort((a,b)=>priority(a)-priority(b)||a.evidenceId.localeCompare(b.evidenceId));
  const banks=raw.evidence.filter(e=>['ecb','boj'].includes(e.section));
  const news=raw.evidence.filter(e=>e.section==='news'&&selected.has(e.eventId));
  Object.assign(artifacts,{'research-plan.json':plan,'fed-evidence.json':fed,'ecb-boj-evidence.json':banks,
   'news-candidates.json':raw.candidates,'news-evidence.json':news});
  const common={window:parent.pack.window,factPack:parent.pack,dataMode:parent.metadata.inputs.mode};
  artifacts['writing-inputs.json']={schemaVersion:1,runId,requests:[
   promptMessages(prompts,'write-us-data',{...common,monthlyUpdateCandidates:parent.pack.monthlyUpdateCandidates}),
   promptMessages(prompts,'write-fed',{...common,evidence:fed}),
   promptMessages(prompts,'write-ecb-boj',{...common,evidence:banks,assessments:raw.assessments}),
   promptMessages(prompts,'write-news',{...common,evidence:news,selectedEventIds:result.selectedEventIds})],
   publishAllowed:false,warning:'These are inputs, not generated or approved report prose.'};
 }
 const directory=saveRun(output,runId,artifacts);
 return {directory,runId,result};
}
