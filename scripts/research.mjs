import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL,fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { digest } from '../reporting/core.mjs';
import { saveRun } from '../reporting/storage.mjs';
import { loadPrompts } from '../reporting/prompts.mjs';
import { captureSources,captureRequestSchema,captureSchema } from '../reporting/source-capture.mjs';
import { loadDataRun,savePlan,evaluateResearch } from '../reporting/research-run.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
export async function main(argv=process.argv.slice(2)) {
 const {positionals,values:v}=parseArgs({args:argv,allowPositionals:true,options:{run:{type:'string'},roster:{type:'string'},input:{type:'string'},capture:{type:'string'},output:{type:'string'},'data-root':{type:'string'},'reports-root':{type:'string'},help:{type:'boolean'}}});
 if(v.help){console.log('research plan --run DATA_RUN\nresearch capture --run DATA_RUN --input SOURCE_REQUEST_JSON\nresearch validate --run DATA_RUN --input EVIDENCE_JSON --capture CAPTURE_DIR\nOptional: --output DIR --data-root DIR --reports-root DIR\nplan exports search tasks; it does not execute searches. capture fetches explicit allowlisted URLs. No LLM invocation or publish.');return;}
 if(positionals.length!==1||!['plan','capture','validate'].includes(positionals[0])||!v.run)throw new Error('Use plan/capture/validate with --run DATA_RUN');
 const parent=loadDataRun(path.resolve(v.run),{dataRoot:path.resolve(v['data-root']??path.join(ROOT,'src/data/macro')),reportsRoot:path.resolve(v['reports-root']??path.join(ROOT,'src/content/reports')),policyFile:path.join(ROOT,'reporting/policy.json')});
 const policy=read(path.join(ROOT,'reporting/research-policy.json'));
 const prompts=loadPrompts(path.join(ROOT,'reporting/prompts/v1'));
 const implementationHash=digest(['reporting/research.mjs','reporting/source-capture.mjs','reporting/pdf.mjs','backend/research_pdf.py','backend/requirements.txt','reporting/research-run.mjs','reporting/prompts.mjs','scripts/research.mjs','reporting/core.mjs','reporting/storage.mjs','src/lib/chart-data.mjs','src/lib/report-utils.mjs'].map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')));
 const output=path.resolve(v.output??path.join(ROOT,'var/research-runs'));
 if(positionals[0]==='plan'){
  const directory=savePlan(parent,policy,prompts,output,implementationHash,v.roster?read(path.resolve(v.roster)):null);
  console.log(JSON.stringify({directory,stage:'research_plan',searchExecuted:false,publishAllowed:false}));return directory;
 }
 if(!v.input)throw new Error('--input required');
 const input=read(path.resolve(v.input));
 if(positionals[0]==='capture'){
  const request=captureRequestSchema.parse(input);
  if(request.parentRunId!==parent.metadata.runId)throw new Error('Source request belongs to a different data run');
  const inputs={requestHash:digest(request),policyHash:digest(policy),implementationHash},id=digest(inputs),target=path.join(output,id);
  let captured;
  if(fs.existsSync(target)){
   captured=captureSchema.parse(read(path.join(target,'sources.json')));
   const meta=read(path.join(target,'metadata.json'));
   if(digest(captured)!==meta.captureHash||captured.requestHash!==inputs.requestHash||digest(meta.inputs)!==id)throw new Error('Cached capture integrity failure');
  }else{
   captured=await captureSources(request,policy);
  }
  const directory=saveRun(output,id,{'source-request.json':request,'sources.json':captured,
   'metadata.json':{schemaVersion:1,runId:id,inputs,captureHash:digest(captured),stage:'source_capture',publishAllowed:false}});
  const failed=captured.sources.filter(s=>s.status!=='ok').length;
  console.log(JSON.stringify({directory,failed,sources:captured.sources.length,publishAllowed:false}));
  if(failed)process.exitCode=1;return directory;
 }
 if(!v.capture)throw new Error('--capture CAPTURE_DIR required');
 const captureDirectory=path.resolve(v.capture),captured=read(path.join(captureDirectory,'sources.json')),captureMeta=read(path.join(captureDirectory,'metadata.json'));
 if(captureMeta.stage!=='source_capture'||captureMeta.captureHash!==digest(captured)||captureMeta.runId!==digest(captureMeta.inputs)||path.basename(captureDirectory)!==captureMeta.runId)throw new Error('Capture integrity failure');
 const result=evaluateResearch(parent,input,captured,policy,prompts,output,implementationHash);
 console.log(JSON.stringify({directory:result.directory,passed:result.result.passed,errors:result.result.errors.length,selectedEventIds:result.result.selectedEventIds,publishAllowed:false}));
 if(!result.result.passed)process.exitCode=1;return result.directory;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{await main();}catch(error){console.error(error.message);process.exitCode=1;}}
