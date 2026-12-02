import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { digest } from '../reporting/core.mjs';
import { loadDataRun } from '../reporting/research-run.mjs';
import { loadPrompts } from '../reporting/prompts.mjs';
import { loadResearchRun,generateWriting,openRouter } from '../reporting/writing-run.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function main(argv=process.argv.slice(2)) {
 const {values:v}=parseArgs({args:argv,options:{run:{type:'string'},research:{type:'string'},output:{type:'string'},attempt:{type:'string'},model:{type:'string'},'data-root':{type:'string'},'reports-root':{type:'string'},help:{type:'boolean'}}});
 if(v.help){console.log('write-report --run DATA_RUN --research VALIDATED_RESEARCH_RUN [--model MODEL --attempt ID --output DIR]\nUses existing OPENROUTER_API_KEY / OPENROUTER_MODEL; writes private local drafts only. Paid calls are cached; failures require an explicit new attempt.');return;}
 if(!v.run||!v.research)throw new Error('--run and --research required');
 const parent=loadDataRun(path.resolve(v.run),{dataRoot:path.resolve(v['data-root']??path.join(ROOT,'src/data/macro')),reportsRoot:path.resolve(v['reports-root']??path.join(ROOT,'src/content/reports')),policyFile:path.join(ROOT,'reporting/policy.json')});
 const policy=JSON.parse(fs.readFileSync(path.join(ROOT,'reporting/research-policy.json'),'utf8'));
 const research=loadResearchRun(path.resolve(v.research),parent,policy,loadPrompts(path.join(ROOT,'reporting/prompts/v1')));
 // Match the existing backend .env convention without adding a dependency or printing values.
 if(fs.existsSync(path.join(ROOT,'.env')))process.loadEnvFile(path.join(ROOT,'.env'));
 const model=v.model??process.env.OPENROUTER_MODEL;
 if(!model||!process.env.OPENROUTER_API_KEY)throw new Error('Configure OPENROUTER_MODEL and OPENROUTER_API_KEY locally');
 const implementationHash=digest(['reporting/writing.mjs','reporting/writing-run.mjs','reporting/synthesis.mjs','reporting/research-run.mjs','reporting/research.mjs','reporting/core.mjs','reporting/storage.mjs','reporting/prompts.mjs','scripts/write-report.mjs'].map(f=>fs.readFileSync(path.join(ROOT,f),'utf8')));
 const result=await generateWriting({parent,research,prompts:loadPrompts(path.join(ROOT,'reporting/prompts/v3')),model,attempt:v.attempt??'initial',output:path.resolve(v.output??path.join(ROOT,'var/writing-runs')),implementationHash,invoke:request=>openRouter(request,{apiKey:process.env.OPENROUTER_API_KEY})});
 console.log(JSON.stringify(result));if(!result.passed)process.exitCode=1;return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{await main();}catch(error){console.error(error.message);process.exitCode=1;}}
