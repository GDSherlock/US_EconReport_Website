import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { digest } from '../reporting/core.mjs';
import { saveRun } from '../reporting/storage.mjs';
import { loadDataRun } from '../reporting/research-run.mjs';
import { loadResearchRun } from '../reporting/writing-run.mjs';
import { loadPrompts } from '../reporting/prompts.mjs';
import { publicationHold,assertNoPublicationHold } from '../reporting/publication-holds.mjs';
import { loadWritingRun,reviewTemplate,recordReview,loadHumanReview,publishLocal } from '../reporting/publication.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
export function main(argv=process.argv.slice(2)) {
 const {positionals,values:v}=parseArgs({args:argv,allowPositionals:true,options:{run:{type:'string'},research:{type:'string'},writing:{type:'string'},input:{type:'string'},'human-review':{type:'string'},output:{type:'string'},'data-root':{type:'string'},'reports-root':{type:'string'},'baselines-root':{type:'string'},'journal-root':{type:'string'},help:{type:'boolean'}}});
 if(v.help){console.log('publish-report review-plan|review|publish --run DATA_RUN --research RESEARCH_RUN --writing WRITING_RUN\nreview: --input HUMAN_REVIEW_JSON; publish: --human-review REVIEW_DIR\nOptional: --data-root DIR --reports-root DIR --baselines-root DIR --journal-root DIR --output DIR\nRecords operator-supplied human decisions; never auto-approves. Publish writes local Markdown and baseline only.');return;}
 const command=positionals[0];if(positionals.length!==1||!['review-plan','review','publish'].includes(command)||!v.run||!v.research||!v.writing)throw new Error('Use review-plan/review/publish with --run --research --writing');
 const dataRoot=path.resolve(v['data-root']??path.join(ROOT,'src/data/macro')),reportsRoot=path.resolve(v['reports-root']??path.join(ROOT,'src/content/reports'));
 const parent=loadDataRun(path.resolve(v.run),{dataRoot,reportsRoot,policyFile:path.join(ROOT,'reporting/policy.json')});
 if(command==='publish')assertNoPublicationHold(parent);
 const research=loadResearchRun(path.resolve(v.research),parent,read(path.join(ROOT,'reporting/research-policy.json')),loadPrompts(path.join(ROOT,'reporting/prompts/v1')));
 const writing=loadWritingRun(path.resolve(v.writing),parent,research,loadPrompts(path.join(ROOT,'reporting/prompts/v3')));
 if(command==='review-plan'){
  const template=reviewTemplate(writing),id=digest(template);
  const directory=saveRun(path.resolve(v.output??path.join(ROOT,'var/report-review-plans')),id,{'human-review-template.json':template,'metadata.json':{schemaVersion:1,runId:id,stage:'human_review_plan',writingRunId:writing.meta.runId,publishAllowed:false}});
  console.log(JSON.stringify({directory,draft:path.join(writing.directory,'draft.md'),mode:parent.metadata.inputs.mode,publishAllowed:false}));return directory;
 }
 if(command==='review'){
  if(!v.input)throw new Error('--input HUMAN_REVIEW_JSON required');
  const record=recordReview(writing,read(path.resolve(v.input)),path.resolve(v.output??path.join(ROOT,'var/human-review-runs')));
  console.log(JSON.stringify({directory:record.directory,decision:record.review.decision,publishAllowed:record.review.decision==='approved'&&parent.metadata.inputs.mode==='since_published_report'&&!publicationHold(parent)}));return record.directory;
 }
 if(!v['human-review'])throw new Error('--human-review REVIEW_DIR required');
 const record=loadHumanReview(path.resolve(v['human-review']),writing);
 const result=publishLocal(writing,record,{dataRoot,reportsRoot,baselinesRoot:path.resolve(v['baselines-root']??path.join(ROOT,'reporting/baselines')),journalRoot:path.resolve(v['journal-root']??path.join(ROOT,'var/publication-runs'))});
 console.log(JSON.stringify({...result,deployed:false}));return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
