import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../reporting/core.mjs';
import { monthlyInventory,calendarEvents,prepareMonthlyCalendar } from '../reporting/monthly-calendar.mjs';
import { validateReadiness } from '../reporting/readiness.mjs';
import fs from 'node:fs';
const policy=JSON.parse(fs.readFileSync('reporting/research-policy.json','utf8'));
const s={seriesId:'synthetic',name:'美国合成指标',frequency:'monthly',geography:'US',unit:'%',adjustment:'sa',measure:'synthetic',statisticsPeriod:'2026-07',recentObservations:[]};
const semanticHash=digest({name:s.name,frequency:s.frequency,unit:s.unit,adjustment:s.adjustment,measure:s.measure});
const mapping={schemaVersion:1,version:'fixture',groups:['industrial','chicago-activity','pce-income','retail'].map(groupId=>({groupId,discoveryUrl:'https://www.bea.gov/',series:[{seriesId:groupId,semanticHash}]}))};
const src=(sourceId,text)=>({sourceId,text,status:'ok'});
test('source calendars supply dates and native statistics periods; values are never parsed',()=>{
 const c={sources:[src('fed-industrial','Release Date: September 18, 2026 Industrial production (IP) was unchanged in August after increasing.'),src('chicago-calendar','Chicago Fed National Activity Index (CFNAI) Date of Release Monthly Data September 21, 2026 August 2026 Back to top other survey September 22, 2026 September 2026'),src('bea-calendar','Clear Year 2026 Release September 30 8:30 AM N ews Personal Income and Outlays, August 2026'),src('census-calendar','Advance Monthly Sales for Retail and Food Services September 16, 2026 8:30 AM August 2026')]};
 const r=calendarEvents(c,mapping);assert.equal(r.events.length,4);assert.ok(r.events.every(e=>e.statisticsPeriod==='2026-08'));assert.ok(r.events.every(e=>!('value' in e)));
 assert.equal(r.events.find(e=>e.sourceId==='bea-calendar').publicationDate,'2026-09-30');
 assert.equal(r.events.filter(e=>e.sourceId==='chicago-calendar').length,1);
});
test('failed or changed calendars do not become no-event declarations',()=>{
 const r=calendarEvents({sources:[{sourceId:'census-calendar',status:'failed',error:'http_403'},src('bea-calendar','Year unknown September 30'),src('fed-industrial','unrecognized publication')]},mapping);
 assert.equal(r.events.length,0);assert.equal(r.issues.length,3);
 assert.equal(calendarEvents({sources:[src('census-calendar','Year 2027 format changed')]},mapping).issues[0].reason,'calendar_rows_unrecognized');
});
test('calendar preparation retains every series, selects only relevant events and never asserts review complete',()=>{
 const series=[{...s,seriesId:'industrial'},{...s,seriesId:'pce-income'},{...s,seriesId:'retail'}, {...s,seriesId:'new-monthly'}, {...s,seriesId:'chicago-activity',unit:'bp'}];
 const p={metadata:{runId:digest('fixture')},pack:{window:{start:'2026-09-12',end:'2026-09-29',cutoff:'2026-09-29T23:59:59.999Z'},series}};
 const c={sources:[src('fed-industrial','Release Date: September 18, 2026 Industrial production (IP) was unchanged in August.'),src('bea-calendar','Clear Year 2026 Release September 10 8:30 AM N ews Personal Income and Outlays, July 2026 September 30 8:30 AM N ews Personal Income and Outlays, August 2026'),src('chicago-calendar','Chicago Fed National Activity Index (CFNAI) September 21, 2026 August 2026 Back to top'),{sourceId:'census-calendar',url:'https://www.bea.gov/',status:'failed',error:'http_403'}]};
 const r=prepareMonthlyCalendar(p,c,mapping);
 assert.equal(r.inventory.length,5);assert.equal(r.manifest.review.complete,false);
 assert.deepEqual(r.manifest.events.map(e=>e.sourceId).sort(),['bea-calendar','fed-industrial']);
 assert.equal(r.manifest.events.find(e=>e.sourceId==='bea-calendar').publicationDate,'2026-09-30');
 assert.equal(r.manifest.gaps.find(e=>e.seriesId==='retail').reason,'source_access_failed');
 assert.ok(r.manifest.gaps.filter(e=>['new-monthly','chicago-activity'].includes(e.seriesId)).every(e=>e.reason==='definition_unverified'));
 assert.equal(new Set([...r.manifest.events.flatMap(e=>e.seriesIds),...r.manifest.gaps.map(e=>e.seriesId)]).size,5);
});
test('repository mapping contains unique identities and no observations',()=>{
 const m=JSON.parse(fs.readFileSync('reporting/monthly-calendar-map.json','utf8'));
 assert.equal(new Set(m.groups.flatMap(g=>g.series.map(s=>s.seriesId))).size,m.groups.reduce((n,g)=>n+g.series.length,0));
 const sentix=m.groups.find(g=>g.groupId==='sentix');assert.equal(sentix.series.length,3);
 // Membership only: a map cannot silently override units or contain observations.
 assert.ok(m.groups.every(g=>g.series.every(s=>Object.keys(s).sort().join(',')==='semanticHash,seriesId')));
});
test('CFNAI navigation cannot hide the dated CFNAI table or mix CFSEC rows into it',()=>{
 const text='Data Name Chicago Fed National Activity Index (CFNAI) Navigation Back to top Chicago Fed National Activity Index (CFNAI) Releases at 8:30 a.m. Date of Release Reference Period September 21, 2026 August 2026 Back to top Chicago Fed Survey of Economic Conditions (CFSEC) September 22, 2026 September 2026';
 const r=calendarEvents({sources:[src('chicago-calendar',text)]},mapping);
 assert.equal(r.events.length,1);assert.equal(r.events[0].statisticsPeriod,'2026-08');
 assert.equal(r.events[0].publicationDate,'2026-09-21');
});
test('mapping is exhaustive for the pack, detects new series and refuses semantic drift',()=>{
 const map={schemaVersion:1,version:'fixture',groups:[{groupId:'fixture',series:[{seriesId:s.seriesId,semanticHash}]}]};
 assert.equal(monthlyInventory({series:[s]},map)[0].mappingStatus,'mapped');
 assert.equal(monthlyInventory({series:[{...s,unit:'bp'}]},map)[0].mappingStatus,'semantic_mismatch');
 assert.equal(monthlyInventory({series:[{...s,seriesId:'new'}]},map)[0].mappingStatus,'unmapped');
 assert.throws(()=>monthlyInventory({series:[s]},{...map,groups:[...map.groups,...map.groups]}),/Duplicate/);
});
test('declared historical gaps complete an inventory but always prevent data readiness',()=>{
 const window={start:'2026-09-12',end:'2026-09-29',cutoff:'2026-09-29T23:59:59.999Z'},parentRunId=digest('fixture');
 const p={metadata:{runId:parentRunId},pack:{window,series:[s]}};
 const c={schemaVersion:1,parentRunId,requestHash:digest('request'),sources:[]};
 const m={schemaVersion:1,parentRunId,window,review:{reviewer:'Synthetic review',complete:true},events:[],gaps:[{seriesId:s.seriesId,groupId:'fixture',reason:'historical_vintage_unavailable',details:'No historical vintage proof',sourceIds:[]}]};
 const r=validateReadiness(m,p,c,policy);assert.equal(r.inventoryComplete,true);assert.equal(r.passed,false);assert.deepEqual(r.uncoveredSeries,[]);assert.equal(r.declaredGaps.length,1);
 m.gaps.push({...m.gaps[0]});assert.equal(validateReadiness(m,p,c,policy).inventoryComplete,false);
});
test('BEA year context must be exact official heading; a naked year cannot certify a date',()=>{
 const window={start:'2026-09-12',end:'2026-09-29',cutoff:'2026-09-29T23:59:59.999Z'},parentRunId=digest('fixture');
 const text='Clear Year 2026 Release September 30 8:30 AM N ews Personal Income and Outlays, August 2026';
 const source={...src('bea-calendar',text),url:'https://www.bea.gov/news/schedule/full',finalUrl:'https://www.bea.gov/news/schedule/full',retrievedAt:'2026-10-09T10:00:00.000Z',statusCode:200,textHash:digest(text),error:null};
 const c={schemaVersion:1,parentRunId,requestHash:digest('request'),sources:[source]},p={metadata:{runId:parentRunId},pack:{window,series:[{...s,seriesId:'pce-income'}]}};
 const m={schemaVersion:1,parentRunId,window,review:{reviewer:'Fixture',complete:true},events:calendarEvents(c,mapping).events};
 assert.equal(validateReadiness(m,p,c,policy).passed,true);
 m.events[0].yearContextQuote='2026';assert.equal(validateReadiness(m,p,c,policy).passed,false);
});
