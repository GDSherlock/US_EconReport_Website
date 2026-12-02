import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from 'astro/markdown';
import { publishedReports } from '../src/lib/report-utils.mjs';
import { sha256 } from '../src/lib/chart-data.mjs';
import { encode, makeBaseline, verifyBaseline, loadSnapshot } from './core.mjs';

export function readReports(directory) {
 return fs.readdirSync(directory,{withFileTypes:true}).filter(f=>f.isFile()&&f.name.endsWith('.md')).map(file=>{
  const raw=fs.readFileSync(path.join(directory,file.name),'utf8');
  const {frontmatter:data}=parseFrontmatter(raw);
  if (data.draft!==undefined && typeof data.draft!=='boolean') throw new Error(`Invalid draft flag: ${file.name}`);
  if (file.name!==`${data.date}.md`) throw new Error(`Report date/filename mismatch: ${file.name}`);
  return {id:file.name,data,hash:sha256(raw)};
 }).filter(r=>(r.data.locale??'zh')==='zh');
}
export function captureBaseline(root,report) {
 if (report.data.draft || !report.data.dataReleaseId || !report.data.dataCutoff) throw new Error('Published report needs explicit dataReleaseId and dataCutoff; historical chart pins are not a baseline');
 const snapshot=loadSnapshot(root,report.data.dataReleaseId);
 return makeBaseline(snapshot,{reportDate:report.data.date,reportHash:report.hash,cutoff:report.data.dataCutoff});
}
export function previousBaseline(root,reports,baselineDirectory,start) {
 const report=publishedReports(reports).find(r=>r.data.date<start);
 if (!report) throw new Error('No previous published report; use --initial for a non-publishable initialization run');
 const file=path.join(baselineDirectory,report.data.date+'.json');
 if (!fs.existsSync(file)) throw new Error(`Missing baseline for latest published report ${report.data.date}; cannot infer it from prose or chart pins. Use --initial for initialization only`);
 const baseline=JSON.parse(fs.readFileSync(file,'utf8'));
 const snapshot=loadSnapshot(root,baseline.releaseId);
 verifyBaseline(baseline,snapshot,report);
 return {baseline,snapshot};
}
export function saveBaseline(directory,baseline) {
 fs.mkdirSync(directory,{recursive:true});
 const file=path.join(directory,baseline.reportDate+'.json'), text=encode(baseline);
 if (fs.existsSync(file)) {
  if (fs.readFileSync(file,'utf8')!==text) throw new Error('Immutable baseline conflict');
  return file;
 }
 // Link a complete file without ever replacing an existing baseline.
 const temp=fs.mkdtempSync(path.join(directory,'.baseline-'));
 try { const staged=path.join(temp,'baseline.json'); fs.writeFileSync(staged,text); fs.linkSync(staged,file); }
 catch(error) { if (error.code!=='EEXIST' || fs.readFileSync(file,'utf8')!==text) throw error; }
 finally { fs.rmSync(temp,{recursive:true,force:true}); }
 return file;
}
export function saveRun(directory,id,artifacts) {
 if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Invalid run ID');
 const content=(name,value)=>name==='draft.md'&&typeof value==='string'?value:encode(value);
 for(const name of Object.keys(artifacts))if(!/^[a-z][a-z-]*\.json$/.test(name)&&name!=='draft.md')throw new Error('Unsafe artifact name');
 const target=path.join(directory,id);
 const verify=()=>{
  const actual=fs.readdirSync(target).sort(), expected=Object.keys(artifacts).sort();
  if (encode(actual)!==encode(expected) || expected.some(name=>fs.readFileSync(path.join(target,name),'utf8')!==content(name,artifacts[name]))) throw new Error('Immutable run conflict or incomplete run');
 };
 if (fs.existsSync(target)) { verify(); return target; }
 fs.mkdirSync(directory,{recursive:true});
 const temp=fs.mkdtempSync(path.join(directory,'.run-'));
 try {
  for (const [name,value] of Object.entries(artifacts)) {
   if (!/^[a-z][a-z-]*\.json$/.test(name)&&name!=='draft.md') throw new Error('Unsafe artifact name');
   fs.writeFileSync(path.join(temp,name),content(name,value));
  }
  try { fs.renameSync(temp,target); }
  catch(error) { if (!['EEXIST','ENOTEMPTY'].includes(error.code)) throw error; verify(); }
 } finally { if (fs.existsSync(temp)) fs.rmSync(temp,{recursive:true,force:true}); }
 return target;
}
