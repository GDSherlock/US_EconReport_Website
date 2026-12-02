import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { digest } from '../reporting/core.mjs';
import { loadDataRun } from '../reporting/research-run.mjs';
import { captureSchema } from '../reporting/source-capture.mjs';
import { prepareMonthlyCalendar } from '../reporting/monthly-calendar.mjs';
import { saveRun } from '../reporting/storage.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
export function main(argv=process.argv.slice(2)){
 const {values:v}=parseArgs({args:argv,options:{run:{type:'string'},capture:{type:'string'},mapping:{type:'string'},output:{type:'string'},'data-root':{type:'string'},'reports-root':{type:'string'},help:{type:'boolean'}}});
 if(v.help){console.log('report-calendar --run DATA_RUN --capture SOURCE_CAPTURE_DIR [--mapping FILE] [--output DIR]\nRead-only inventory and draft release manifest. Human calendar review remains pending.');return;}
 if(!v.run||!v.capture)throw new Error('--run and --capture required');
 const parent=loadDataRun(path.resolve(v.run),{dataRoot:path.resolve(v['data-root']??path.join(ROOT,'src/data/macro')),reportsRoot:path.resolve(v['reports-root']??path.join(ROOT,'src/content/reports')),policyFile:path.join(ROOT,'reporting/policy.json')});
 const directory=path.resolve(v.capture),raw=read(path.join(directory,'sources.json')),meta=read(path.join(directory,'metadata.json'));
 const capture=captureSchema.parse(raw);
 if(meta.stage!=='source_capture'||meta.captureHash!==digest(raw)||meta.runId!==digest(meta.inputs)||path.basename(directory)!==meta.runId||meta.inputs.requestHash!==capture.requestHash||capture.parentRunId!==parent.metadata.runId)throw new Error('Capture integrity or parent failure');
 for(const s of capture.sources)if(s.status==='ok'&&digest(s.text)!==s.textHash)throw new Error('Source text integrity failure');
 const mapping=read(path.resolve(v.mapping??path.join(ROOT,'reporting/monthly-calendar-map.json')));
 const result=prepareMonthlyCalendar(parent,capture,mapping);
 const implementationHash=digest(['reporting/monthly-calendar.mjs','reporting/research.mjs','scripts/report-calendar.mjs'].map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')));
 const inputs={parentRunId:parent.metadata.runId,captureHash:digest(raw),mappingHash:digest(mapping),implementationHash};
 const runId=digest(inputs),destination=saveRun(path.resolve(v.output??path.join(ROOT,'var/calendar-runs')),runId,{
  'monthly-inventory.json':{schemaVersion:1,mappingVersion:mapping.version,series:result.inventory},
  'calendar-extraction.json':{schemaVersion:1,...result.parsed},'release-manifest.json':result.manifest,
  'metadata.json':{schemaVersion:1,runId,inputs,stage:'monthly_calendar_preparation',reviewComplete:false,publishAllowed:false}});
 console.log(JSON.stringify({directory:destination,series:result.inventory.length,events:result.manifest.events.length,declaredGaps:result.manifest.gaps.length,reviewComplete:false,publishAllowed:false}));return destination;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
