import { z } from 'astro/zod';
import { digest } from './core.mjs';
import { validateSection,validateReview,renderDraft,hasLiteralQuantity } from './writing.mjs';

const claim=z.strictObject({text:z.string().min(10).max(2400),kind:z.enum(['analysis','interpretation','limitation']),factIds:z.array(z.string()).max(30),evidenceIds:z.array(z.string()).max(30),sectionIds:z.array(z.string()).max(100)});
export const synthesisSchema=z.strictObject({taskId:z.literal('synthesis'),title:z.string().min(5).max(80),description:claim,takeaways:z.array(z.strictObject({title:z.string().min(2).max(50),claim})).min(1).max(4),macroSynthesis:z.array(claim).min(1).max(8),focus:claim});
export const reportReviewSchema=z.strictObject({taskId:z.literal('report-review'),checks:z.strictObject({crossIndicatorSupport:z.boolean(),causalSupport:z.boolean(),trendCaution:z.boolean(),noDuplicateEvents:z.boolean(),takeawaysSupported:z.boolean(),coverage:z.boolean(),noUnsupportedNumbers:z.boolean()}),issues:z.array(z.string().min(1)).max(30)});
export const synthesisOutputSchema=z.toJSONSchema(synthesisSchema),reportReviewOutputSchema=z.toJSONSchema(reportReviewSchema);
const unsafeTitle=/[\d０-９%％<>\[\]{}#`]|https?:/i;
const safe=text=>String(text).replace(/[\\`*_{}\[\]<>#|]/g,'\\$&').replace(/[\r\n]+/g,' ');
export function synthesisTask(parent,tasks,sections) {
 const facts={},evidence=new Map();
 for(const t of tasks){for(const [id,f] of Object.entries(t.facts))facts[id]=f;for(const e of t.evidence)evidence.set(e.evidenceId,e);}
 const input={taskId:'synthesis',promptId:'write-synthesis',section:'synthesis',window:parent.pack.window,dataMode:parent.metadata.inputs.mode,
  ...(parent.pack.baselineContext?{baselineContext:parent.pack.baselineContext}:{}),
  facts,evidence:[...evidence.values()],sections:tasks.map((t,i)=>({taskId:t.taskId,section:t.section,seriesId:t.series?.seriesId??null,paragraphs:sections[i].paragraphs})),requiredSeriesIds:tasks.filter(t=>t.series).map(t=>t.series.seriesId)};
 if(Buffer.byteLength(JSON.stringify(input))>85000)throw new Error('Synthesis context exceeds 85KB; explicit additional synthesis chunks required');
 return input;
}
export function validateSynthesis(raw,task) {
 const parsed=synthesisSchema.safeParse(raw),errors=[];
 if(!parsed.success)return {passed:false,errors:['Invalid synthesis schema'],publishAllowed:false};
 const s=parsed.data,claims=[s.description,...s.takeaways.map(t=>t.claim),...s.macroSynthesis,s.focus],sectionMap=new Map(task.sections.map(s=>[s.taskId,s]));
 if(unsafeTitle.test(s.title)||hasLiteralQuantity(s.title)||s.takeaways.some(t=>unsafeTitle.test(t.title)||hasLiteralQuantity(t.title)))errors.push('Title includes unsupported number or markup');
 for(const c of claims){
  // Per-claim validation checks only cited evidence; full document coverage was already checked by sections.
  const knownEvidence=new Set(task.evidence.map(e=>e.evidenceId));
  const onlyFacts=validateSection({taskId:task.taskId,paragraphs:[{text:c.text,kind:c.kind,factIds:c.factIds,evidenceIds:c.evidenceIds}]},{...task,section:'us',series:null,evidence:task.evidence.filter(e=>c.evidenceIds.includes(e.evidenceId))});
  if(!onlyFacts.passed)errors.push(...onlyFacts.errors);
  if(c.evidenceIds.some(id=>!knownEvidence.has(id)))errors.push('Unknown synthesis evidence');
  if(c.sectionIds.some(id=>!sectionMap.has(id)))errors.push('Unknown synthesis section');
  if(c.kind!=='limitation'&&!c.sectionIds.length)errors.push('Synthesis claim not bound to a source section');
  const allowedFacts=new Set(c.sectionIds.flatMap(id=>sectionMap.get(id)?.paragraphs.flatMap(p=>p.factIds)??[]));
  const allowedEvidence=new Set(c.sectionIds.flatMap(id=>sectionMap.get(id)?.paragraphs.flatMap(p=>p.evidenceIds)??[]));
  if(c.factIds.some(id=>!allowedFacts.has(id))||c.evidenceIds.some(id=>!allowedEvidence.has(id)))errors.push('Synthesis extends beyond cited section claims');
 }
 const usIds=new Set(task.requiredSeriesIds),linked=new Set(s.macroSynthesis.flatMap(c=>c.factIds.map(id=>task.facts[id]?.seriesId)));
 if(usIds.size>=2&&!s.macroSynthesis.some(c=>new Set(c.factIds.map(id=>task.facts[id]?.seriesId).filter(id=>usIds.has(id))).size>=2))errors.push('Missing cross-indicator comparison');
 // Each changed indicator remains in the detailed body, while the synthesis may prioritize a subset.
 if(usIds.size&&!linked.size)errors.push('Macro synthesis omits updated data');
 return {passed:!errors.length,errors:[...new Set(errors)],publishAllowed:false};
}
export function validateReportReview(raw) {
 const p=reportReviewSchema.safeParse(raw);return Boolean(p.success&&!p.data.issues.length&&Object.values(p.data.checks).every(Boolean));
}
function claimText(c,task,markdown=false) {
 const text=c.text.replace(/\{\{fact:([a-f0-9]{64})\}\}/g,(_,id)=>task.facts[id].label);
 return markdown?safe(text):text;
}
function claimMarkdown(c,task) {
 return [claimText(c,task,true),'',...c.evidenceIds.map(id=>{const e=task.evidence.find(e=>e.evidenceId===id);return `[来源：${safe(e.institution)} · ${safe(e.eventDate)}](${e.sourceUrl.replace(/[()]/g,c=>c==='('?'%28':'%29')})`;}),''].join('\n');
}
export function renderCompleteDraft(parent,tasks,sections,synthesis,{published=false}={}) {
 const task=synthesisTask(parent,tasks,sections);
 if(!validateSynthesis(synthesis,task).passed)throw new Error('Cannot render invalid synthesis');
 const metadata={locale:'zh',title:synthesis.title,date:parent.pack.window.end,description:claimText(synthesis.description,task),draft:!published,
  takeaways:synthesis.takeaways.map(t=>({title:t.title,text:claimText(t.claim,task)})),focus:claimText(synthesis.focus,task),dataReleaseId:parent.pack.releaseId,dataCutoff:parent.pack.window.cutoff};
 // The base renderer revalidates every section. Remove only its fixed frontmatter and status note.
 const base=renderDraft(parent,tasks,sections),body=base.slice(base.indexOf('\n## ')+1);
 const header=['---',...Object.entries(metadata).map(([k,v])=>`${k}: ${JSON.stringify(v)}`),'---','',...(!published?['> 本地草稿：尚未获得人工发布批准。','']:[]),...(parent.metadata.inputs.mode==='initialization'?['> 初始化数据不代表本周新增发布，不能正式发布。','']:[]),...(parent.pack.baselineContext?['> 数据比较基于用户指定历史数据库版本的事后重建基线，非原始发布快照；数据库变化不等于本报告周期内的官方发布。','']:[])];
 return [...header,'## 综合判断','',claimMarkdown(synthesis.description,task),'### 美国数据交叉验证','',...synthesis.macroSynthesis.map(c=>claimMarkdown(c,task)),body,'','## 后续观察','',claimMarkdown(synthesis.focus,task)].join('\n');
}
export function writingValidation(tasks,sections,reviews,synthesis,synthesisInput,reportReview) {
 const errors=[];
 if(tasks.length!==sections.length||tasks.length!==reviews.length)errors.push('Incomplete section set');
 tasks.forEach((t,i)=>{const r=validateSection(sections[i],t);if(!r.passed)errors.push(...r.errors.map(e=>t.taskId+': '+e));if(!validateReview(reviews[i],t))errors.push(t.taskId+': semantic review failed');});
 const r=validateSynthesis(synthesis,synthesisInput);errors.push(...r.errors);
 if(!validateReportReview(reportReview))errors.push('Report semantic review failed or unavailable');
 return {schemaVersion:2,passed:!errors.length,errors,publishAllowed:false,pending:['human_review','publication_gate'],contentHash:digest({sections,reviews,synthesis,reportReview})};
}
