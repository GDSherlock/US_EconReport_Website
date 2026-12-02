import fs from 'node:fs';
import path from 'node:path';
import { digest,canonical } from './core.mjs';
import { saveRun } from './storage.mjs';
import { captureSchema } from './source-capture.mjs';
import { validateResearch } from './research.mjs';
import { promptMessages } from './prompts.mjs';
import { writingTasks,validateSection,validateReview,renderDraft,outputSchema,reviewOutputSchema } from './writing.mjs';
import { synthesisTask,validateSynthesis,validateReportReview,synthesisOutputSchema,reportReviewOutputSchema,renderCompleteDraft,writingValidation } from './synthesis.mjs';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
export function loadResearchRun(directory,parent,policy,prompts) {
 const meta=read(path.join(directory,'metadata.json')),bundle=read(path.join(directory,'research-input.json')),capture=captureSchema.parse(read(path.join(directory,'sources.json')));
 if(meta.stage!=='research_validation'||meta.runId!==path.basename(directory)||digest(meta.inputs)!==meta.runId||meta.inputs.parentRunId!==parent.metadata.runId||meta.inputs.evidenceHash!==digest(bundle)||meta.inputs.captureHash!==digest(capture)||meta.inputs.policyHash!==digest(policy)||meta.inputs.promptHash!==prompts.hash)throw new Error('Research run integrity failure');
 const result=validateResearch(bundle,parent,capture,policy);
 if(!result.passed)throw new Error('Research revalidation failed; writing blocked');
 return {meta,bundle,result};
}
/** Only this fixed provider endpoint receives a key. No tools, redirects, retries, or model-supplied URLs. */
export async function openRouter(request,{apiKey,fetcher=fetch}={}) {
 if(!apiKey)throw new Error('OPENROUTER_API_KEY required');
 let response;
 try{response=await fetcher('https://openrouter.ai/api/v1/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body:JSON.stringify(request)});}catch{throw new Error('Model transport failed (details withheld)');}
 if(!response.ok)throw new Error('Model HTTP '+response.status);
 if(!response.body)throw new Error('Missing model response');
 const chunks=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;if(size>1000000)throw new Error('Model response exceeds limit');chunks.push(chunk);}
 let raw;try{raw=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new Error('Invalid model response JSON');}
 const choice=raw.choices?.[0];
 if(choice?.finish_reason!=='stop'||typeof choice.message?.content!=='string')throw new Error('Model did not finish structured output');
 try{return {output:JSON.parse(choice.message.content),usage:raw.usage??null,returnedModel:raw.model??null};}catch{throw new Error('Model content is not JSON');}
}
export async function cachedCall(directory,request,invoke) {
 const id=digest(request),target=path.join(directory,id);
 const existing=()=>{const cached=read(path.join(target,'response.json')),meta=read(path.join(target,'metadata.json'));if(meta.responseHash!==digest(cached)||meta.requestHash!==id)throw new Error('Model cache integrity failure');saveRun(directory,id,{'request.json':request,'response.json':cached,'metadata.json':meta});return cached;};
 if(fs.existsSync(target))return existing();
 fs.mkdirSync(directory,{recursive:true});
 const lock=path.join(directory,id+'.lock');
 let fd;try{fd=fs.openSync(lock,'wx');}catch{throw new Error('Model call already running or interrupted; inspect lock before retry');}
 try{
  if(fs.existsSync(target))return existing();
  // Persist request before network: an interrupted attempt remains auditable.
  fs.writeFileSync(fd,JSON.stringify({request,startedAt:new Date().toISOString()}));
  let result;
  try{result={status:'ok',...await invoke(request.body)};}catch{result={status:'failed',error:'Model call failed; inspect provider configuration. Use a new explicit attempt to retry.'};}
  saveRun(directory,id,{'request.json':request,'response.json':result,'metadata.json':{requestHash:id,responseHash:digest(result)}});return result;
 }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
export async function generateWriting({parent,research,prompts,model,attempt='initial',output,implementationHash,invoke}) {
 if(!model?.trim()||!attempt?.trim())throw new Error('Explicit model and attempt required');
 const tasks=writingTasks(parent,research.bundle,research.result);
 const inputs={parentRunId:parent.metadata.runId,researchRunId:research.meta.runId,tasksHash:digest(tasks),promptHash:prompts.hash,model,attempt,implementationHash};
 const id=digest(inputs),sections=[],reviews=[],errors=[];
 const call=async(promptId,input,schema,stage)=>{
  const prompt=promptMessages(prompts,promptId,JSON.parse(canonical(input)));
  if(prompt.toolsAllowed)throw new Error('Writing cannot use research tools');
  const request={runId:id,taskId:input.taskId??input.task.taskId,stage,promptHash:prompt.promptHash,body:{model,temperature:0,max_tokens:6000,provider:{require_parameters:true},response_format:{type:'json_schema',json_schema:{name:stage,strict:true,schema}},messages:prompt.messages}};
  if(Buffer.byteLength(JSON.stringify(request))>120000)throw new Error('Model request exceeds 120KB');
  return cachedCall(path.join(output,'calls'),request,invoke);
 };
 for(const task of tasks){
  const response=await call(task.promptId,task,outputSchema,'section');
  sections.push(response.output??null);
  const validation=validateSection(response.output,task);
  if(!validation.passed){errors.push({taskId:task.taskId,errors:validation.errors});reviews.push(null);continue;}
  const review=await call('review-writing',{taskId:task.taskId,task,section:response.output},reviewOutputSchema,'review');reviews.push(review.output??null);
  if(!validateReview(review.output,task))errors.push({taskId:task.taskId,errors:['Independent semantic review failed or unavailable']});
 }
 const complete=Boolean(prompts.templates['write-synthesis']);
 const artifacts={'tasks.json':tasks,'sections.json':sections,'reviews.json':reviews};
 let synthesisInput=null,synthesis=null,reportReview=null;
 if(complete&&!errors.length){
  synthesisInput=synthesisTask(parent,tasks,sections);
  const response=await call('write-synthesis',synthesisInput,synthesisOutputSchema,'synthesis');synthesis=response.output??null;
  const checked=validateSynthesis(synthesis,synthesisInput);
  if(!checked.passed)errors.push({taskId:'synthesis',errors:checked.errors});
  else{
   const response=await call('review-report',{taskId:'report-review',task:synthesisInput,synthesis},reportReviewOutputSchema,'report_review');reportReview=response.output??null;
   if(!validateReportReview(reportReview))errors.push({taskId:'report-review',errors:['Report semantic review failed or unavailable']});
  }
  Object.assign(artifacts,{'synthesis-task.json':synthesisInput,'synthesis.json':synthesis,'report-review.json':reportReview});
 }
 const passed=!errors.length;
 artifacts['validation.json']=complete&&passed?writingValidation(tasks,sections,reviews,synthesis,synthesisInput,reportReview):{schemaVersion:complete?2:1,passed,errors,publishAllowed:false,pending:complete?['human_review','publication_gate']:['human_review','cross_section_synthesis','publication_gate']};
 if(passed)artifacts['draft.md']=complete?renderCompleteDraft(parent,tasks,sections,synthesis):renderDraft(parent,tasks,sections);
 artifacts['metadata.json']={schemaVersion:complete?2:1,runId:id,inputs,stage:'writing',publishAllowed:false,
  ...(complete?{artifactHashes:Object.fromEntries(Object.entries(artifacts).map(([k,v])=>[k,digest(v)]))}: {})};
 const directory=saveRun(output,id,artifacts);
 return {directory,passed,publishAllowed:false};
}
