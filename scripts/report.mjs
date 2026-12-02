import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { VERSION, loadSnapshot, detectUpdates, buildFactPack, validateFactPack, requireDescendant, digest, makeReconstructedBaseline, baselineContext } from '../reporting/core.mjs';
import { readReports, captureBaseline, previousBaseline, saveBaseline, saveRun } from '../reporting/storage.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function main(argv=process.argv.slice(2)) {
 const {values:v,positionals}=parseArgs({args:argv,allowPositionals:true,options:{
  start:{type:'string'},end:{type:'string'},cutoff:{type:'string'},release:{type:'string'},report:{type:'string'},
  reconstruct:{type:'boolean',default:false},authorization:{type:'string'},mapping:{type:'string'},
  initial:{type:'boolean',default:false},'data-root':{type:'string'},'reports-root':{type:'string'},
  'baselines-root':{type:'string'},output:{type:'string'},help:{type:'boolean',default:false}}});
 if (v.help) { console.log('report prepare --start YYYY-MM-DD --end YYYY-MM-DD [--cutoff UTC] [--release ID] [--initial]\nreport baseline --report YYYY-MM-DD [--reconstruct --release ID --mapping FILE --authorization TEXT]\nOptional: --data-root PATH --reports-root PATH --baselines-root PATH --output PATH\nNo research, writing or publication in phase 1.'); return; }
 const root=path.resolve(v['data-root']??path.join(ROOT,'src/data/macro'));
 const reports=readReports(path.resolve(v['reports-root']??path.join(ROOT,'src/content/reports')));
 const baselines=path.resolve(v['baselines-root']??path.join(ROOT,'reporting/baselines'));
 if (positionals.length!==1) throw new Error('Choose prepare or baseline');
 if (positionals[0]==='baseline') {
  const report=reports.find(r=>r.data.date===v.report);
  if (!report) throw new Error('Report not found');
  let baseline;
  if(v.reconstruct){
   if(!v.release || !v.mapping || !v.authorization)throw new Error('Reconstruction requires --release, --mapping and --authorization');
   const mapping=JSON.parse(fs.readFileSync(v.mapping,'utf8'));
   if(mapping.releaseId!==v.release)throw new Error('Mapping release mismatch');
   const editionEvidence=report.data.charts?.find(c=>c.versionNote?.includes(mapping.sourceEdition))?.versionNote;
   baseline=makeReconstructedBaseline(loadSnapshot(root,v.release),report,{kind:'user_authorized_database_edition_reconstruction',
    authorization:v.authorization,sourceEdition:mapping.sourceEdition,editionEvidence,
    sourceFileSha256:mapping.sourceFileSha256,mappingHash:digest(mapping)});
  }else baseline=captureBaseline(root,report);
  const file=saveBaseline(baselines,baseline);
  console.log(JSON.stringify({baseline:file})); return;
 }
 if (positionals[0]!=='prepare') throw new Error('Choose prepare or baseline; publish is not implemented');
 if (!v.start || !v.end) throw new Error('Explicit --start and --end required');
 const cutoff=v.cutoff??v.end+'T23:59:59.999Z';
 const prior=v.initial?null:previousBaseline(root,reports,baselines,v.start);
 const current=loadSnapshot(root,v.release);
 if (prior) requireDescendant(root,prior.snapshot.release,current.release);
 const policy=JSON.parse(fs.readFileSync(path.join(ROOT,'reporting/policy.json'),'utf8'));
 const context=baselineContext(prior?.baseline);
 const options={start:v.start,end:v.end,cutoff,policy,baselineContext:context};
 const updates=detectUpdates(prior?.snapshot??null,current);
 const pack=buildFactPack(prior?.snapshot??null,current,updates,options);
 const validation=validateFactPack(pack,prior?.snapshot??null,current,options);
 const implementationHash=digest(['reporting/core.mjs','reporting/storage.mjs','scripts/report.mjs'].map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')));
 const inputs={algorithmVersion:VERSION,implementationHash,releaseId:current.release.releaseId,releaseHash:current.releaseHash,
  baselineId:prior?.baseline.baselineId??null,window:pack.window,policyHash:pack.policyHash,mode:v.initial?'initialization':'since_published_report'};
 const runId=digest(inputs);
 const metadata={schemaVersion:1,runId,inputs,stage:'fact_pack',publishAllowed:false,
  warnings:v.initial?['No authentic published-report baseline. This is a coverage inventory, not a weekly release list.']:context?[context.warning]:[],
  stages:{data:validation.passed?'passed':'failed',research:'not_run',writing:'not_run',humanReview:'not_run',publish:'disabled'}};
 const artifacts={'baseline.json':prior?.baseline??{schemaVersion:1,status:'unavailable',reason:'explicit_initialization'},
  'detected-updates.json':updates,'weekly-fact-pack.json':pack,'validation.json':validation,'metadata.json':metadata};
 const destination=saveRun(path.resolve(v.output??path.join(ROOT,'var/report-runs')),runId,artifacts);
 console.log(JSON.stringify({runId,directory:destination,mode:inputs.mode,series:pack.series.length,
  changedSeries:updates.series.filter(s=>s.changes.length).length,monthlyUpdateCandidates:pack.monthlyUpdateCandidates.length,
  dataValidation:validation.passed,publishAllowed:false}));
 if (!validation.passed) throw new Error('Data validation failed');
 return destination;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
 try { main(); } catch(error) { console.error(error.message); process.exitCode=1; }
}
