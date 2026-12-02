/** Evidence contracts and fail-closed checks. Semantic truth still requires source review. */
import { z } from 'astro/zod';
import { digest } from './core.mjs';
import { isISODate } from '../src/lib/report-utils.mjs';
const id=z.string().regex(/^[a-z][a-z0-9-]*$/), text=z.string().trim().min(1);
const date=z.string().refine(isISODate), timestamp=z.iso.datetime({precision:3});
const ids=z.array(id).min(1).refine(a=>new Set(a).size===a.length,'Duplicate IDs');
const section=z.enum(['fed','ecb','boj','news']);
export const ROLES=['chair','vice_chair','governor','ny_fed_president','voting_president'];
export const DOCUMENTS=['meeting','statement','sep_dot_plot','press_conference','minutes'];
const quoteRef=z.object({sourceId:id,quote:text}).strict();
export const rosterSchema=z.object({year:z.number().int(),validFrom:date,validTo:date,
 review:z.object({reviewer:text,complete:z.literal(true)}).strict(),
 sources:z.array(quoteRef).min(1),members:z.array(z.object({personId:id,name:text,institution:text,
 roles:z.array(z.enum(ROLES)).min(1),sourceId:id,quote:text}).strict()).min(1)}).strict();
const evidenceSchema=z.object({evidenceId:id,eventId:id,topic:text,section,coverageKey:text,
 eventDate:date,publicationDate:date,publicationDateQuote:text,publishedAt:timestamp.optional(),publishedAtQuote:text.optional(),
 eventType:z.enum(['policy_document','policy_speech','macro_release','news_event','roster']),
 institution:text,personId:id.optional(),summary:text,sourceId:id,sourceUrl:z.url(),sourceType:z.enum(['central_bank','official_statistics','official_document','news']),
 relevance:text,kind:z.enum(['fact','statement','market_reaction','interpretation']),scope:z.enum(['current','background']),
 quote:text,corroborationKey:text.optional(),originalPublisherGroup:id,originQuote:text.optional()}).strict();
const coverageSchema=z.object({key:text,status:z.enum(['found','searched_no_event','failed']),query:text,searchedAt:timestamp,
 sourceIds:ids,evidenceIds:z.array(id),notes:text}).strict();
const candidateSchema=z.object({eventId:id,category:text,evidenceIds:ids,macroImpact:text,channels:z.array(text),
 exclusion:z.enum(['none','routine_macro','fed_policy','ordinary_news','duplicate']),
 scores:z.object({impact:z.number().int().min(0).max(3),breadth:z.number().int().min(0).max(3),confidence:z.number().int().min(0).max(3)}).strict()}).strict();
const assessmentSchema=z.object({section:z.enum(['ecb','boj']),stance:text,conditions:text,change:text,
 currentEvidenceIds:ids,backgroundEvidenceIds:ids}).strict();
export const bundleSchema=z.object({schemaVersion:z.literal(1),parentRunId:z.string().regex(/^[a-f0-9]{64}$/),
 roster:rosterSchema,evidence:z.array(evidenceSchema),coverage:z.array(coverageSchema),
 candidates:z.array(candidateSchema),assessments:z.array(assessmentSchema),
 meetings:z.array(z.object({eventId:id,section:z.enum(['fed','ecb','boj']),sepExpected:z.boolean(),pressConferenceExpected:z.boolean(),scheduleEvidenceId:id}).strict())}).strict();
export function sourceIdentity(url,policy) {
 const u=new URL(url);
 if (u.protocol!=='https:' || u.username || u.password || u.port || u.search || u.hash) throw new Error('Only credential-free HTTPS URLs without query/fragment are supported');
 const domain=Object.keys(policy.sources).find(d=>u.hostname===d||u.hostname===`www.${d}`);
 if (!domain || /\/(login|signin|auth|sso)(\/|\.|$)/i.test(u.pathname)) throw new Error('Source URL is not allowlisted');
 return {domain,...policy.sources[domain]};
}
export function researchPlan(parent,policy,roster=null) {
 const window=parent.pack.window;
 if (roster) rosterSchema.parse(roster);
 const tasks=DOCUMENTS.map(kind=>({key:`fed.${kind}`,section:'fed',query:`FOMC ${kind.replaceAll('_',' ')} ${window.start} ${window.end}`,entrypoints:policy.entrypoints.fed}));
 tasks.push({key:'fed.roster',section:'fed',query:`FOMC official membership voting presidents governors ${window.end.slice(0,4)} effective ${window.start} to ${window.end}`,entrypoints:policy.entrypoints.fed});
 if(roster) for(const member of roster.members) tasks.push({key:`fed.speech.${member.personId}`,section:'fed',roles:member.roles,personId:member.personId,
  query:`${member.name} ${member.institution} speech interview monetary policy ${window.start} ${window.end}`,entrypoints:policy.entrypoints.fed});
 else for(const role of ROLES) tasks.push({key:`fed.unresolved.${role}`,section:'fed',query:`Resolve all current ${role} members from official roster before speech searches`,entrypoints:policy.entrypoints.fed});
 tasks.push({key:'fed.other_speeches',section:'fed',query:`Other Federal Reserve influential policy speeches interviews ${window.start} ${window.end}`,entrypoints:policy.entrypoints.fed});
 for(const bank of ['ecb','boj']) for(const kind of ['meeting','statement','press_conference','minutes','speeches','official_statistics']) tasks.push({key:`${bank}.${kind}`,section:bank,query:`${bank.toUpperCase()} ${kind.replaceAll('_',' ')} ${window.start} ${window.end}`,entrypoints:policy.entrypoints[bank]});
 for(const category of policy.newsCategories) tasks.push({key:`news.${category}`,section:'news',query:`${category.replaceAll('_',' ')} macro cross market impact ${window.start} ${window.end}`,entrypoints:[]});
 return {schemaVersion:1,parentRunId:parent.metadata.runId,window,rosterRequired:!roster,policyHash:digest(policy),tasks,
  warnings:['Query suggestions are not executed searches. Every task must have an audited result.','Meeting/minutes coverage never substitutes for individual speech searches.']};
}
export function parsedDate(quote) {
 // PDF glyph spacing may split the year. Keep the stored quote unchanged.
 quote=quote.replace(/\b(20\d)\s+(\d)\b/g,'$1$2');
 const iso=quote.match(/\b\d{4}-\d{2}-\d{2}\b/); if(iso && isISODate(iso[0]))return iso[0];
 const months='Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
 const forward=quote.match(new RegExp(`\\b(${months})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`,'i'));
 const reverse=quote.match(new RegExp(`\\b(\\d{1,2})\\s+(${months})\\.?\\s+(\\d{4})\\b`,'i'));
 if(!forward&&!reverse)return null;
 const month=(forward?forward[1]:reverse[2]).slice(0,3).toLowerCase();
 const m=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(month)+1;
 const value=`${(forward??reverse)[3]}-${String(m).padStart(2,'0')}-${String(forward?forward[2]:reverse[1]).padStart(2,'0')}`;
 return isISODate(value)?value:null;
}
export function validateResearch(input,parent,capture,policy) {
 const errors=[],warnings=[];const fail=(code,message)=>errors.push({code,message});
 const parsed=bundleSchema.safeParse(input);
 if(!parsed.success)return {schemaVersion:1,passed:false,errors:parsed.error.issues.map(i=>({code:'schema',message:`${i.path.join('.')}: ${i.message}`})),warnings,selectedEventIds:[],publishAllowed:false};
 const b=parsed.data,w=parent.pack.window;
 if(b.parentRunId!==parent.metadata.runId || capture.parentRunId!==b.parentRunId)fail('parent','Evidence/capture belongs to a different Fact Pack run');
 const sources=new Map();
 for(const s of capture.sources??[]) {
  if(sources.has(s.sourceId))fail('duplicate_source',s.sourceId);
  sources.set(s.sourceId,s);
  if(s.status==='ok' && (typeof s.text!=='string'||digest(s.text)!==s.textHash))fail('source_hash',s.sourceId);
 }
 const sourceFor=(sid)=>{
  const s=sources.get(sid);
  if(!s||s.status!=='ok'){fail('missing_source',sid);return null;}
  try{sourceIdentity(s.url,policy);sourceIdentity(s.finalUrl,policy);}catch{fail('source_url',sid);return null;}
  if(!timestamp.safeParse(s.retrievedAt).success)fail('retrieval_date',sid);
  return s;
 };
 const exact=(s,quote,context)=>{if(s&&!s.text.includes(quote))fail('quote_not_found',context);};
 const r=b.roster;
 if(r.year!==Number(w.end.slice(0,4))||w.start.slice(0,4)!==w.end.slice(0,4)||r.validFrom>w.start||r.validTo<w.end)fail('roster_period','Roster must cover the complete report window within one voting year');
 const persons=new Set();
 for(const ref of r.sources){const s=sourceFor(ref.sourceId);exact(s,ref.quote,'roster');if(s&&sourceIdentity(s.finalUrl,policy).section!=='fed')fail('roster_source','Official Federal Reserve roster required');}
 for(const m of r.members){
  if(persons.has(m.personId))fail('duplicate_person',m.personId);persons.add(m.personId);
  const s=sourceFor(m.sourceId);exact(s,m.quote,m.personId);
  if(!m.quote.includes(m.name))fail('roster_name',m.personId);
  if(s&&sourceIdentity(s.finalUrl,policy).section!=='fed')fail('roster_source',m.personId);
 }
 for(const role of ROLES)if(!r.members.some(m=>m.roles.includes(role)))fail('roster_role',role);
 const plan=researchPlan(parent,policy,r),keys=new Set(plan.tasks.map(t=>t.key)),evidence=new Map();
 for(const e of b.evidence){
  if(evidence.has(e.evidenceId))fail('duplicate_evidence',e.evidenceId);evidence.set(e.evidenceId,e);
  if(!keys.has(e.coverageKey)||!e.coverageKey.startsWith(e.section+'.'))fail('evidence_task',e.evidenceId);
  if(e.coverageKey.startsWith('fed.speech.') && (e.personId!==e.coverageKey.slice('fed.speech.'.length)||!persons.has(e.personId)))fail('speaker',e.evidenceId);
  const s=sourceFor(e.sourceId);if(!s)continue;
  if(e.sourceUrl!==s.url)fail('source_binding',e.evidenceId);
  const identity=sourceIdentity(s.finalUrl,policy);
  if(e.sourceType!==identity.type)fail('source_type',e.evidenceId);
  if(/^(fed|ecb|boj)\.(meeting|statement|sep_dot_plot|press_conference|minutes)$/.test(e.coverageKey)&&identity.section!==e.section)fail('official_document',e.evidenceId);
  if(e.personId && !s.text.includes(r.members.find(m=>m.personId===e.personId)?.name??'\u0000'))fail('speaker_source',e.evidenceId);
  if(['fed','ecb','boj'].includes(e.section) && e.kind==='statement' && identity.section!==e.section)fail('official_statement',e.evidenceId);
  if(!Object.values(policy.sources).some(p=>p.group===e.originalPublisherGroup))fail('publisher_group',e.evidenceId);
  if(e.sourceType==='news'&&e.originalPublisherGroup!==identity.group)exact(s,e.originQuote??'',e.evidenceId+':origin');
  if(e.originalPublisherGroup!==identity.group && (!e.originQuote||!e.originQuote.toLowerCase().includes(e.originalPublisherGroup.replaceAll('-',' '))))fail('syndication_origin',e.evidenceId);
  // Visible wire credits cannot be promoted to an independent publisher by input metadata.
  if(identity.type==='news')for(const [pattern,group] of [[/\(Reuters\)|\b(?:by|source|copyright)\s*:?\s*Reuters\b/i,'reuters'],[/\bAssociated Press\b/i,'associated-press']]) {
   if(pattern.test(s.text)&&e.originalPublisherGroup!==group)fail('syndication_credit',e.evidenceId);
  }
  exact(s,e.quote,e.evidenceId);exact(s,e.publicationDateQuote,e.evidenceId+':date');
  if(parsedDate(e.publicationDateQuote)!==e.publicationDate)fail('publication_date_evidence',e.evidenceId);
  if(e.publishedAt && e.publishedAt.slice(0,10)!==e.publicationDate)fail('publication_timestamp',e.evidenceId);
  if(e.publishedAt){exact(s,e.publishedAtQuote??'',e.evidenceId+':timestamp');if(!e.publishedAtQuote?.includes(e.publishedAt))fail('timestamp_evidence',e.evidenceId);}
  if(e.eventDate>w.end||e.publicationDate>w.end||(e.publishedAt&&e.publishedAt>w.cutoff))fail('future_evidence',e.evidenceId);
  if(e.publicationDate>s.retrievedAt?.slice(0,10))fail('publication_after_retrieval',e.evidenceId);
  if(e.publicationDate===w.end&&!e.publishedAt&&!w.cutoff.endsWith('T23:59:59.999Z'))fail('intraday_unknown','Same-day date-only evidence cannot satisfy an intraday cutoff');
  // Minutes may describe an earlier meeting but are current by their release date.
  if(e.scope==='current' && (e.publicationDate<w.start || (e.eventDate<w.start&&!e.coverageKey.endsWith('.minutes'))))fail('stale_current',e.evidenceId);
  if(e.scope==='background' && e.publicationDate>=w.start)fail('background_label',e.evidenceId);
  if(s.retrievedAt>w.cutoff)warnings.push({code:'retrospective_retrieval',message:e.evidenceId+': fetched after cutoff; publication date checked, mutable page history not independently proven'});
 }
 const coverage=new Map();
 for(const c of b.coverage){
  if(coverage.has(c.key))fail('duplicate_coverage',c.key);coverage.set(c.key,c);
  if(!keys.has(c.key))fail('unknown_coverage',c.key);
  if(c.searchedAt<w.cutoff)fail('incomplete_search_window',c.key);
  for(const sid of c.sourceIds)sourceFor(sid);
  if(c.sourceIds.some(sid=>sources.get(sid)?.retrievedAt>c.searchedAt))fail('search_before_capture',c.key);
  if(!c.sourceIds.some(sid=>sources.get(sid)?.retrievedAt>=w.cutoff))fail('stale_search_capture',c.key);
  if(c.status==='failed')fail('search_failed',c.key);
  const matches=c.evidenceIds.map(eid=>evidence.get(eid));
  if(matches.some(e=>!e||e.coverageKey!==c.key||e.scope!=='current'||!c.sourceIds.includes(e.sourceId)))fail('coverage_evidence',c.key);
  if(c.status==='found'&&!matches.length && c.key!=='fed.roster')fail('empty_found',c.key);
  if(c.status==='searched_no_event'&&(matches.length||b.evidence.some(e=>e.coverageKey===c.key&&e.scope==='current')))fail('contradictory_no_event',c.key);
  if(c.status==='searched_no_event'&&c.key==='fed.roster')fail('roster_missing','Roster cannot be searched_no_event');
  if(!c.key.startsWith('news.')&&!c.sourceIds.some(sid=>{const s=sources.get(sid);try{return s?.status==='ok'&&sourceIdentity(s.finalUrl,policy).section===c.key.split('.')[0];}catch{return false;}}))fail('official_coverage',c.key);
 }
 for(const task of plan.tasks)if(!coverage.has(task.key))fail('missing_coverage',task.key);
 for(const e of b.evidence)if(e.scope==='current'&&!coverage.get(e.coverageKey)?.evidenceIds.includes(e.evidenceId))fail('unaccounted_evidence',e.evidenceId);
 for(const m of b.meetings){
  const schedule=evidence.get(m.scheduleEvidenceId);
  if(!schedule||schedule.eventId!==m.eventId||schedule.section!==m.section||!schedule.coverageKey.endsWith('.meeting'))fail('meeting_schedule',m.eventId);
  const required=['statement',...(m.pressConferenceExpected?['press_conference']:[]),...(m.section==='fed'&&m.sepExpected?['sep_dot_plot']:[])];
  for(const kind of required)if(!b.evidence.some(e=>e.eventId===m.eventId&&e.coverageKey===`${m.section}.${kind}`&&e.scope==='current'&&e.sourceType==='central_bank'))fail('missing_policy_document',m.eventId+':'+kind);
 }
 for(const e of b.evidence)if(e.scope==='current'&&e.coverageKey.endsWith('.meeting')&&!b.meetings.some(m=>m.eventId===e.eventId&&m.section===e.section))fail('missing_meeting_inventory',e.eventId);
 for(const bank of ['ecb','boj']){
  const entries=b.assessments.filter(a=>a.section===bank);if(entries.length!==1){fail('policy_assessment',bank);continue;}
  for(const [scope,refs] of [['current',entries[0].currentEvidenceIds],['background',entries[0].backgroundEvidenceIds]])
   if(refs.some(eid=>{const e=evidence.get(eid);return !e||e.section!==bank||e.scope!==scope;}))fail('assessment_evidence',bank+':'+scope);
 }
 const events=new Set(),eligible=[];
 const fedEvents=new Set(b.evidence.filter(e=>e.section==='fed'&&e.scope==='current').map(e=>e.eventId));
 for(const c of b.candidates){
  if(events.has(c.eventId))fail('duplicate_candidate',c.eventId);events.add(c.eventId);
  if(!policy.newsCategories.includes(c.category))fail('candidate_category',c.eventId);
  const refs=c.evidenceIds.map(eid=>evidence.get(eid));
  if(refs.some(e=>!e||e.eventId!==c.eventId||e.scope!=='current'))fail('candidate_evidence',c.eventId);
  if(c.exclusion!=='none')continue;
  if(refs.some(e=>e?.eventType!=='news_event')){fail('non_news_event',c.eventId);continue;}
  if(fedEvents.has(c.eventId)){fail('fed_news_duplicate',c.eventId);continue;}
  if(refs.some(e=>e?.section!=='news')){fail('news_section',c.eventId);continue;}
  if(c.channels.length<2||c.scores.impact<2){fail('insufficient_macro_impact',c.eventId);continue;}
  if(c.category==='geopolitical'){
   const claims=new Map();
   for(const e of refs)if(e?.kind==='fact'&&e.corroborationKey){const groups=claims.get(e.corroborationKey)??new Set();groups.add(e.originalPublisherGroup);claims.set(e.corroborationKey,groups);}
   if(![...claims.values()].some(groups=>groups.size>=2)){fail('geopolitical_crosscheck',c.eventId);continue;}
  }
  eligible.push(c);
 }
 const score=c=>c.scores.impact*3+c.scores.breadth*2+c.scores.confidence;
 eligible.sort((a,b)=>score(b)-score(a)||a.eventId.localeCompare(b.eventId));
 const selected=eligible.slice(0,policy.newsSelection.maximum).map(c=>c.eventId);
 if(selected.length<policy.newsSelection.minimum)fail('insufficient_news','Need 2–3 evidenced macro-relevant events; never pad the list');
 return {schemaVersion:1,passed:errors.length===0,errors,warnings,selectedEventIds:errors.length?[]:selected,
  evidenceHash:digest(b),captureHash:digest(capture),policyHash:digest(policy),publishAllowed:false,
  limits:['Coverage and scores are source-reviewed assertions; quote matching does not prove semantic entailment or exhaustive web coverage.','Publication and human review gates are not implemented.']};
}
