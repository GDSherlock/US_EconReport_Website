import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { digest } from '../reporting/core.mjs';
import { loadDataRun } from '../reporting/research-run.mjs';
import { validateReadiness } from '../reporting/readiness.mjs';
import { saveRun } from '../reporting/storage.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
export function main(argv=process.argv.slice(2)){
 const {values:v}=parseArgs({args:argv,options:{run:{type:'string'},input:{type:'string'},capture:{type:'string'},output:{type:'string'},'data-root':{type:'string'},'reports-root':{type:'string'},help:{type:'boolean'}}});
 if(v.help){console.log('report-readiness --run DATA_RUN --input RELEASE_MANIFEST_JSON --capture SOURCE_CAPTURE_DIR [--output DIR]\nRead-only official monthly release coverage audit. No ingestion, model calls or publication.');return;}
 if(!v.run||!v.input||!v.capture)throw new Error('--run, --input and --capture required');
 const parent=loadDataRun(path.resolve(v.run),{dataRoot:path.resolve(v['data-root']??path.join(ROOT,'src/data/macro')),reportsRoot:path.resolve(v['reports-root']??path.join(ROOT,'src/content/reports')),policyFile:path.join(ROOT,'reporting/policy.json')});
 const directory=path.resolve(v.capture),capture=read(path.join(directory,'sources.json')),meta=read(path.join(directory,'metadata.json'));
 if(meta.stage!=='source_capture'||meta.captureHash!==digest(capture)||meta.runId!==digest(meta.inputs)||path.basename(directory)!==meta.runId||meta.inputs.requestHash!==capture.requestHash)throw new Error('Capture integrity failure');
 const manifest=read(path.resolve(v.input)),policy=read(path.join(ROOT,'reporting/research-policy.json'));
 const result=validateReadiness(manifest,parent,capture,policy);
 const implementationHash=digest(['reporting/readiness.mjs','reporting/research.mjs','scripts/report-readiness.mjs'].map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')));
 const inputs={parentRunId:parent.metadata.runId,manifestHash:digest(manifest),captureHash:digest(capture),policyHash:digest(policy),implementationHash};
 const id=digest(inputs),destination=saveRun(path.resolve(v.output??path.join(ROOT,'var/readiness-runs')),id,{'release-manifest.json':manifest,'sources.json':capture,'readiness-validation.json':result,
  'metadata.json':{schemaVersion:1,runId:id,inputs,stage:'data_readiness',passed:result.passed,publishAllowed:false}});
 console.log(JSON.stringify({directory:destination,passed:result.passed,errors:result.errors.length,publishAllowed:false}));
 if(!result.passed)process.exitCode=1;return destination;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
