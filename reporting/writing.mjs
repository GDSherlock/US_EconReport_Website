import { z } from 'astro/zod';
import { digest } from './core.mjs';

const paragraph=z.strictObject({text:z.string().min(10).max(2400),kind:z.enum(['analysis','interpretation','limitation']),factIds:z.array(z.string()).max(30),evidenceIds:z.array(z.string()).max(30)});
export const sectionSchema=z.strictObject({taskId:z.string(),paragraphs:z.array(paragraph).min(1).max(8)});
export const reviewSchema=z.strictObject({taskId:z.string(),checks:z.strictObject({comparisons:z.boolean(),trendCaution:z.boolean(),causalSupport:z.boolean(),evidenceFaithfulness:z.boolean(),noUnsupportedNumbers:z.boolean(),notJustListing:z.boolean()}),issues:z.array(z.string().min(1)).max(30)});
export const outputSchema=z.toJSONSchema(sectionSchema);
export const reviewOutputSchema=z.toJSONSchema(reviewSchema);
const safe=text=>String(text).replace(/[\\`*_{}\[\]<>#|]/g,'\\$&').replace(/[\r\n]+/g,' ');
export const hasLiteralQuantity=text=>/[\p{N}%％]/u.test(text)||/(?:百分之|千分之|万分之)[零〇一二两三四五六七八九十百千万亿点]+|[零〇一二两三四五六七八九十百千万亿点]+(?:个百分点|百分点|基点|成|倍|美元|欧元|日元|万人|人)|[零〇一二两三四五六七八九十百千万亿]+(?:点|分之)[零〇一二两三四五六七八九十百千万亿]+/u.test(text);
const value=v=>v===null?'缺失（不可当作零）':String(v);

/** Registry labels are rendered in code: models cannot choose a period, unit or comparison label. */
export function factRegistry(series) {
 const facts={};
 const add=(key,label,record)=>{const id=digest({seriesId:series.seriesId,key,record});facts[id]={id,seriesId:series.seriesId,label,...record};return id;};
 for(const p of series.recentObservations)add('observation:'+p.period,`${series.name}｜${p.period}｜${value(p.value)} ${series.unit}｜${p.status}`,{type:'observation',observation:p});
 for(const c of series.comparisons)for(const metric of ['difference','basisPoints','percentChange']){
  const m=c[metric];if(!m)continue;
  const name={difference:'差值',basisPoints:'基点变化',percentChange:'相对增长率'}[metric];
  add(c.comparison+':'+metric,`${series.name}｜${c.current.period} 对 ${c.expectedPreviousPeriod}｜${c.comparison} ${name}：${value(m.value)} ${m.unit}${m.reason?'（'+m.reason+'）':''}`,{type:'comparison',comparison:c.comparison,metric,current:c.current,previous:c.previous,result:m});
 }
 for(const c of series.changes)add('change:'+c.period,`${series.name}｜${c.period}｜${c.kind}：${value(c.previous?.value??null)} → ${value(c.current.value)} ${series.unit}`,{type:'change',change:c});
 return facts;
}
export function writingTasks(parent,bundle,researchResult) {
 const pack=parent.pack;
 const selected=pack.series.filter(s=>s.geography==='US'&&!s.newSeries&&s.changes.length).sort((a,b)=>a.seriesId.localeCompare(b.seriesId));
 for(const id of pack.monthlyUpdateCandidates)if(!selected.some(s=>s.seriesId===id))throw new Error('Monthly candidate missing from writing selection');
 const common={window:pack.window,dataMode:parent.metadata.inputs.mode,releaseId:pack.releaseId,
  ...(pack.baselineContext?{baselineContext:pack.baselineContext}:{})};
 const tasks=selected.map(s=>({taskId:'us-'+s.seriesId,promptId:'write-us-data',section:'us',...common,series:s,facts:factRegistry(s),evidence:[]}));
 if(!tasks.length)tasks.push({taskId:'us-no-updates',promptId:'write-us-data',section:'us',...common,series:null,facts:{},evidence:[],notice:'No confirmed US updates against a published baseline. Initialization is not a weekly release.'});
 for(const section of ['fed','ecb-boj','news']){
  const evidence=bundle.evidence.filter(e=>section==='ecb-boj'?['ecb','boj'].includes(e.section):e.section===section&&(section!=='news'||researchResult.selectedEventIds.includes(e.eventId)));
  tasks.push({taskId:section,promptId:'write-'+section,section,...common,facts:{},evidence,
   assessments:section==='ecb-boj'?bundle.assessments:[],coverage:bundle.coverage.filter(c=>section==='ecb-boj'?/^(ecb|boj)\./.test(c.key):c.key.startsWith(section+'.'))});
 }
 const owners=new Map();
 for(const t of tasks)for(const e of t.evidence){if(owners.has(e.eventId)&&owners.get(e.eventId)!==t.section)throw new Error('Duplicate event across writing sections');owners.set(e.eventId,t.section);}
 for(const t of tasks)if(Buffer.byteLength(JSON.stringify(t))>60000)throw new Error('Writing context exceeds 60KB; split explicitly before calling model: '+t.taskId);
 return tasks;
}
export function validateSection(raw,task) {
 const errors=[],parsed=sectionSchema.safeParse(raw);
 if(!parsed.success)return {passed:false,errors:['Invalid section schema'],publishAllowed:false};
 const section=parsed.data;if(section.taskId!==task.taskId)errors.push('Task identity mismatch');
 const evidence=new Set(task.evidence.map(e=>e.evidenceId));
 for(const p of section.paragraphs){
  const refs=[...p.text.matchAll(/\{\{fact:([a-f0-9]{64})\}\}/g)].map(m=>m[1]);
  const plain=p.text.replace(/\{\{fact:[a-f0-9]{64}\}\}/g,'');
  if(hasLiteralQuantity(plain)||/https?:|[<>\[\]{}#`]/i.test(plain))errors.push('Literal number, markup or malformed reference');
  if(refs.some(id=>!task.facts[id])||p.factIds.some(id=>!task.facts[id])||digest([...new Set(refs)].sort())!==digest([...new Set(p.factIds)].sort()))errors.push('Unbound fact reference');
  if(p.evidenceIds.some(id=>!evidence.has(id)))errors.push('Unknown or cross-section evidence');
  if(p.kind!=='limitation'&&!p.factIds.length&&!p.evidenceIds.length)errors.push('Analysis without evidence');
  if(task.section!=='us'&&p.kind!=='limitation'&&!p.evidenceIds.length)errors.push('Policy/news claim requires research evidence');
 }
 if(task.series){
  const used=new Set(section.paragraphs.flatMap(p=>p.factIds));
  if(!Object.values(task.facts).some(f=>used.has(f.id)&&f.type==='observation'&&f.observation.period===task.series.statisticsPeriod))errors.push('Missing latest observation discussion');
  const requiredFacts=Object.values(task.facts).filter(f=>f.type==='observation'||f.type==='change');
  if(requiredFacts.some(f=>!used.has(f.id)))errors.push('Missing recent observation or update comparison');
  const comparisons=Object.values(task.facts).filter(f=>f.type==='comparison');
  for(const horizon of new Set(comparisons.map(f=>f.comparison)))if(!comparisons.some(f=>f.comparison===horizon&&used.has(f.id)))errors.push('Missing comparison horizon: '+horizon);
  if(!section.paragraphs.some(p=>p.kind!=='limitation'))errors.push('Missing economic analysis');
 }
 // All current policy documents and selected news evidence must be considered, not silently dropped.
 const required=task.evidence.filter(e=>e.scope==='current'&&(e.eventType==='policy_document'||e.eventType==='policy_speech'||task.section==='news'));
 const cited=new Set(section.paragraphs.flatMap(p=>p.evidenceIds));
 if(required.some(e=>!cited.has(e.evidenceId)))errors.push('Omitted current policy document or selected news evidence');
 return {passed:!errors.length,errors,publishAllowed:false};
}
export function validateReview(raw,task) {
 const parsed=reviewSchema.safeParse(raw);
 return Boolean(parsed.success&&parsed.data.taskId===task.taskId&&!parsed.data.issues.length&&Object.values(parsed.data.checks).every(Boolean));
}
export function renderDraft(parent,tasks,sections) {
 if(tasks.length!==sections.length||tasks.some((t,i)=>!validateSection(sections[i],t).passed))throw new Error('Cannot render invalid sections');
 const pack=parent.pack;
 const metadata={locale:'zh',title:'美国宏观周报（待人工复核）',date:pack.window.end,description:'基于固定数据版本及研究证据生成的本地草稿。',draft:true,takeaways:[{title:'待复核',text:'请完成事实、语义和跨板块人工复核。'}],dataReleaseId:pack.releaseId,dataCutoff:pack.window.cutoff};
 const lines=['---',...Object.entries(metadata).map(([k,v])=>`${k}: ${JSON.stringify(v)}`),'---','','> 本地草稿：尚未获得人工发布批准。',...(parent.metadata.inputs.mode==='initialization'?['> 初始化数据不代表本周新增发布，不能正式发布。']:[]),''];
 const titles={us:'美国宏观数据',fed:'美联储货币政策','ecb-boj':'欧洲央行与日本央行',news:'重要新闻事件'};
 let current;
 for(let i=0;i<tasks.length;i++){
  const t=tasks[i];if(t.section!==current){lines.push('## '+titles[t.section],'');current=t.section;}
  if(t.series){lines.push('### '+safe(t.series.name),'',...Object.values(t.facts).map(f=>'- '+safe(f.label)),...t.series.warnings.map(w=>'> '+safe(w)),'');}
  for(const p of sections[i].paragraphs){lines.push(safe(p.text).replace(/\\\{\\\{fact:([a-f0-9]{64})\\\}\\\}/g,(_,id)=>safe(t.facts[id].label)),'');
   for(const id of p.evidenceIds){const e=t.evidence.find(e=>e.evidenceId===id);lines.push(`[来源：${safe(e.institution)} · ${safe(e.eventDate)}](${e.sourceUrl.replace(/[()]/g,c=>c==='('?'%28':'%29')})`);}
   lines.push('');
  }
 }
 return lines.join('\n');
}
