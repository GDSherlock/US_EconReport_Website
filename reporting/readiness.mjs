/** Official release expectations are reviewed evidence; availability checks are code. */
import { z } from 'astro/zod';
import { digest } from './core.mjs';
import { sourceIdentity, parsedDate } from './research.mjs';
import { captureSchema } from './source-capture.mjs';
import { isISODate } from '../src/lib/report-utils.mjs';
const id=z.string().regex(/^[a-z][a-z0-9-]*$/),hash=z.string().regex(/^[a-f0-9]{64}$/);
const date=z.string().refine(isISODate),text=z.string().trim().min(1);
export const readinessManifestSchema=z.strictObject({schemaVersion:z.literal(1),parentRunId:hash,
 window:z.strictObject({start:date,end:date,cutoff:z.iso.datetime({precision:3})}),
 review:z.strictObject({reviewer:text,complete:z.boolean()}),
 events:z.array(z.strictObject({eventId:id,publicationDate:date,statisticsPeriod:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  seriesIds:z.array(id).min(1),sourceId:id,publicationDateQuote:text,releaseQuote:text,yearContextQuote:text.optional()})),
 gaps:z.array(z.strictObject({seriesId:id,groupId:id,reason:z.enum(['source_access_failed','historical_vintage_unavailable','calendar_unverified','definition_unverified']),details:text,sourceIds:z.array(id)})).optional()});

export function validateReadiness(raw,parent,rawCapture,policy) {
 const errors=[],fail=(code,message)=>errors.push({code,message}),checks=[];
 const parsed=readinessManifestSchema.safeParse(raw),captured=captureSchema.safeParse(rawCapture);
 if(!parsed.success||!captured.success)return {schemaVersion:1,passed:false,publishAllowed:false,checks,errors:[{code:'schema',message:'Invalid readiness manifest or source capture'}]};
 const manifest=parsed.data,capture=captured.data,pack=parent.pack;
 if(manifest.parentRunId!==parent.metadata.runId||capture.parentRunId!==parent.metadata.runId)fail('parent','Readiness evidence belongs to another Fact Pack');
 if(digest(manifest.window)!==digest(pack.window))fail('window','Release review must cover the exact report window');
 if(!manifest.review.complete)fail('incomplete_review','Official release calendar review is not complete');
 // Derive the universe from the entire Fact Pack, never from last report prose.
 const monthly=new Map(pack.series.filter(s=>s.geography==='US'&&s.frequency==='monthly').map(s=>[s.seriesId,s]));
 const sources=new Map(),events=new Set(),coverage=new Set();
 for(const s of capture.sources){if(sources.has(s.sourceId))fail('duplicate_source',s.sourceId);sources.set(s.sourceId,s);}
 for(const event of [...manifest.events].sort((a,b)=>a.eventId.localeCompare(b.eventId))){
  if(events.has(event.eventId))fail('duplicate_event',event.eventId);events.add(event.eventId);
  const source=sources.get(event.sourceId);let supported=true;
  const reject=(code,message)=>{supported=false;fail(code,message);};
  if(!source||source.status!=='ok')reject('missing_source',event.sourceId);
  else {
   if(digest(source.text)!==source.textHash)reject('source_hash',event.sourceId);
   try {const a=sourceIdentity(source.url,policy),b=sourceIdentity(source.finalUrl,policy);
    if(!['official_statistics','central_bank','official_document'].includes(a.type)||!['official_statistics','central_bank','official_document'].includes(b.type))reject('unofficial_calendar',event.eventId);
   }catch{reject('source_url',event.sourceId);}
   for(const quote of [event.publicationDateQuote,event.releaseQuote])if(!source.text.includes(quote))reject('quote_not_found',event.eventId);
   if(source.retrievedAt<pack.window.cutoff)reject('stale_calendar',event.sourceId);
  }
  let publicationDate=parsedDate(event.publicationDateQuote);
  if(!publicationDate&&event.yearContextQuote&&source?.status==='ok'){
   // BEA's full schedule prints the year once in its explicit selected-year heading.
   if(!source.text.includes(event.yearContextQuote)||!/^https:\/\/(www\.)?bea\.gov\//.test(source.finalUrl))reject('year_context',event.eventId);
   const year=event.yearContextQuote.match(/^Clear Year (20\d{2}) Release$/)?.[1];
   if(year)publicationDate=parsedDate(`${event.publicationDateQuote}, ${year}`);
  }
  if(publicationDate!==event.publicationDate)reject('publication_date',event.eventId);
  if(event.statisticsPeriod>event.publicationDate.slice(0,7))reject('future_statistics_period',event.eventId);
  if(new Set(event.seriesIds).size!==event.seriesIds.length)reject('duplicate_series',event.eventId);
  // A schedule published retrospectively is acceptable evidence of a date, not of vintage values.
  for(const seriesId of [...event.seriesIds].sort()){
   const series=monthly.get(seriesId);
   if(!series){reject('unknown_monthly_series',seriesId);continue;}
   if(supported)coverage.add(seriesId);
   const observed=series.recentObservations.find(p=>p.period===event.statisticsPeriod);
   let status='unverified';
   if(supported){
    if(event.publicationDate>pack.window.end){
     status='after_cutoff';
     if(observed?.value!==null&&observed!==undefined){
      // A later scheduled revision does not make an earlier observed vintage future data.
      if(!observed.sourcePublishedAt){status='future_vintage_unverified';fail(status,`${seriesId}/${event.statisticsPeriod}`);}
      else if(observed.sourcePublishedAt>pack.window.end){status='future_observation';fail(status,`${seriesId}/${event.statisticsPeriod}`);}
     }
    }else if(event.publicationDate<pack.window.start){
     // An old release alone cannot certify that no new release occurred during the window.
     status='outside_window';coverage.delete(seriesId);
    }else if(event.publicationDate===pack.window.end&&!pack.window.cutoff.endsWith('T23:59:59.999Z')){
     status='intraday_unknown';fail(status,event.eventId);
    }else if(!observed){status='released_period_missing';fail(status,`${seriesId}/${event.statisticsPeriod}`);}
    else if(observed.value===null||observed.status==='missing'){status='released_value_missing';fail(status,`${seriesId}/${event.statisticsPeriod}`);}
    else if(observed.status!=='observed'){status='provisional_value';fail(status,`${seriesId}/${event.statisticsPeriod}`);}
    else {status='available';}
   }
   checks.push({eventId:event.eventId,seriesId,statisticsPeriod:event.statisticsPeriod,publicationDate:event.publicationDate,
    status,factId:observed?.factId??null,sourceId:event.sourceId});
  }
 }
 const gaps=new Map();
 for(const gap of manifest.gaps??[]){
  if(!monthly.has(gap.seriesId)||gaps.has(gap.seriesId)){fail('gap_identity',gap.seriesId);continue;}
  if(gap.sourceIds.some(id=>!sources.has(id)))fail('gap_source',gap.seriesId);
  gaps.set(gap.seriesId,gap);fail('declared_gap',`${gap.seriesId}: ${gap.reason}`);
 }
 const uncoveredSeries=[...monthly.keys()].filter(id=>!coverage.has(id)&&!gaps.has(id)).sort();
 for(const id of uncoveredSeries)fail('uncovered_monthly_series',id);
 return {schemaVersion:1,passed:errors.length===0,publishAllowed:false,checks,errors,uncoveredSeries,
  inventoryComplete:uncoveredSeries.length===0&&!errors.some(e=>e.code==='gap_identity'||e.code==='gap_source'),
  declaredGaps:[...gaps.values()].sort((a,b)=>a.seriesId.localeCompare(b.seriesId)),
  manifestHash:digest(manifest),captureHash:digest(capture),factPackHash:digest(pack),
  limits:['Calendar-to-series mapping and review completeness require source review; exact quote matching cannot prove exhaustive coverage.',
   'Available means the expected observed period exists in the Fact Pack; it does not independently prove the official vintage or absence of revisions.',
   'Older expected periods outside the retained recent observations require a separate history audit; they are not assumed available.',
   'This stage never imports numbers or authorizes publication. Research, writing and human review remain separate gates.']};
}
