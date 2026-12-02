import { digest } from './core.mjs';
import { parsedDate } from './research.mjs';
const months='January|February|March|April|May|June|July|August|September|October|November|December';
const monthList=months.split('|');
const period=(m,y)=>`${y}-${String(monthList.indexOf(m)+1).padStart(2,'0')}`;
export function monthlyInventory(pack,mapping){
 if(mapping.schemaVersion!==1||!mapping.version||!Array.isArray(mapping.groups))throw new Error('Invalid monthly mapping');
 const groups=new Map(),ids=new Map();
 for(const group of mapping.groups){
  if(groups.has(group.groupId))throw new Error('Duplicate monthly group');groups.set(group.groupId,group);
  for(const member of group.series){if(ids.has(member.seriesId))throw new Error('Duplicate monthly series mapping');ids.set(member.seriesId,{group,member});}
 }
 return pack.series.filter(s=>s.frequency==='monthly'&&s.geography==='US').map(s=>{
  const entry=ids.get(s.seriesId),semanticHash=digest({name:s.name,frequency:s.frequency,unit:s.unit,adjustment:s.adjustment,measure:s.measure});
  return {seriesId:s.seriesId,name:s.name,statisticsPeriod:s.statisticsPeriod,groupId:entry?.group.groupId??null,
   mappingStatus:!entry?'unmapped':semanticHash!==entry.member.semanticHash?'semantic_mismatch':'mapped',
   discoveryUrl:entry?.group.discoveryUrl??null};
 }).sort((a,b)=>a.seriesId.localeCompare(b.seriesId));
}
export function calendarEvents(capture,mapping){
 const events=[],issues=[];
 const members=group=>mapping.groups.find(g=>g.groupId===group)?.series.map(s=>s.seriesId)??[];
 function add(source,group,date,statisticsPeriod,dateQuote,quote,yearContextQuote){
  const seriesIds=members(group);if(!seriesIds.length)return;
  events.push({eventId:`${group}-${date.replaceAll('-','')}-${statisticsPeriod.replace('-','')}`,publicationDate:date,statisticsPeriod,
   seriesIds,sourceId:source.sourceId,publicationDateQuote:dateQuote,releaseQuote:quote,...(yearContextQuote?{yearContextQuote}:{})});
 }
 for(const source of capture.sources){
  if(source.status!=='ok'){issues.push({sourceId:source.sourceId,reason:source.error??'source_failed'});continue;}
  const count=events.length;
  const t=source.text;
  if(source.sourceId==='fed-industrial'){
   const d=t.match(new RegExp(`Release Date: ((${months}) \\d{1,2}, (20\\d{2}))`));
   const m=t.match(new RegExp(`Industrial production \\(IP\\) was [^.]+ in (${months})`));
   if(d&&m)add(source,'industrial',parsedDate(d[1]),period(m[1],d[3]),d[1],m[0]);else issues.push({sourceId:source.sourceId,reason:'industrial_format_changed'});
  }else if(source.sourceId==='chicago-calendar'){
   const sections=t.split('Chicago Fed National Activity Index (CFNAI)').slice(1).map(s=>s.split('Back to top')[0])
    .filter(s=>/^ (?:Releases at .*? )?Date of Release (?:Monthly Data|Reference Period) /.test(s));
   const section=sections.length===1?sections[0]:null;
   if(!section){issues.push({sourceId:source.sourceId,reason:'chicago_section_missing'});continue;}
   for(const m of section.matchAll(new RegExp(`((${months}) \\d{1,2}, (20\\d{2})) (${months}) (20\\d{2})`,'g')))
    add(source,'chicago-activity',parsedDate(m[1]),period(m[4],m[5]),m[1],m[0]);
  }else if(source.sourceId==='bea-calendar'){
   const heading=t.match(/Clear Year (20\d{2}) Release/);
   if(!heading){issues.push({sourceId:source.sourceId,reason:'bea_year_heading_missing'});continue;}
   for(const m of t.matchAll(new RegExp(`((${months}) \\d{1,2}) 8:30 AM N ews Personal Income and Outlays, (${months}) (20\\d{2})`,'g')))
    add(source,'pce-income',parsedDate(`${m[1]}, ${heading[1]}`),period(m[3],m[4]),m[1],m[0],heading[0]);
  }else if(source.sourceId==='census-calendar'){
   const labels=[['retail','Advance Monthly Sales for Retail and Food Services'],['housing','New Residential Construction (Building Permits, Housing Starts, and Housing Completions)'],['durable',"Advance Report on Durable Goods--Manufacturers' Shipments, Inventories, and Orders"],['construction','Construction Spending (Construction Put in Place)'],['trade','U.S. International Trade in Goods and Services']];
   for(const [group,label] of labels){const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    for(const m of t.matchAll(new RegExp(`${escaped} ((${months}) \\d{1,2}, (20\\d{2})) \\d{1,2}:\\d{2} (?:AM|PM) (${months}) (20\\d{2})`,'g')))
     add(source,group,parsedDate(m[1]),period(m[4],m[5]),m[1],m[0]);
   }
  }else {
   issues.push({sourceId:source.sourceId,reason:'calendar_adapter_unavailable'});
  }
  if(events.length===count&&!issues.some(i=>i.sourceId===source.sourceId))issues.push({sourceId:source.sourceId,reason:'calendar_rows_unrecognized'});
 }
 if(new Set(events.map(e=>e.eventId)).size!==events.length)throw new Error('Duplicate parsed calendar event');
 return {events:events.sort((a,b)=>a.eventId.localeCompare(b.eventId)),issues};
}

/** Prepare an explicitly incomplete calendar review. Missing evidence is never a no-release assertion. */
export function prepareMonthlyCalendar(parent,capture,mapping){
 const inventory=monthlyInventory(parent.pack,mapping),parsed=calendarEvents(capture,mapping);
 const valid=new Set(inventory.filter(s=>s.mappingStatus==='mapped').map(s=>s.seriesId));
 const events=[];
 for(const group of mapping.groups){
  const ids=new Set(group.series.map(s=>s.seriesId)),candidates=parsed.events.filter(e=>e.seriesIds.some(id=>ids.has(id)));
  const current=candidates.filter(e=>e.publicationDate>=parent.pack.window.start&&e.publicationDate<=parent.pack.window.end);
  const next=candidates.filter(e=>e.publicationDate>parent.pack.window.end).sort((a,b)=>a.publicationDate.localeCompare(b.publicationDate))[0];
  for(const event of current.length?current:next?[next]:[]){
   const seriesIds=event.seriesIds.filter(id=>valid.has(id));
   if(seriesIds.length)events.push({...event,seriesIds});
  }
 }
 const covered=new Set(events.flatMap(e=>e.seriesIds)),gaps=[];
 for(const item of inventory){
  if(covered.has(item.seriesId))continue;
  const related=capture.sources.filter(s=>s.url===item.discoveryUrl),failed=related.some(s=>s.status!=='ok');
  const definition=item.mappingStatus!=='mapped'||item.groupId==='monthly-financial';
  gaps.push({seriesId:item.seriesId,groupId:item.groupId??'unmapped',
   reason:definition?'definition_unverified':failed?'source_access_failed':'calendar_unverified',
   details:definition?`Mapping requires review (${item.mappingStatus}); monthly aggregate definitions are not inferred.`:
    failed?'Official source capture failed; no inference that the report window had no release.':
    'No verified calendar event in the window or next release; historical vintage and revisions remain unverified.',
   sourceIds:related.map(s=>s.sourceId)});
 }
 const manifest={schemaVersion:1,parentRunId:parent.metadata.runId,window:parent.pack.window,
  review:{reviewer:'Deterministic calendar preparation; human source review pending',complete:false},
  events:events.sort((a,b)=>a.eventId.localeCompare(b.eventId)),gaps};
 return {inventory,parsed,manifest};
}
