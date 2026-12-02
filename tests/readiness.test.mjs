import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../reporting/core.mjs';
import { validateReadiness } from '../reporting/readiness.mjs';
import fs from 'node:fs';
const policy=JSON.parse(fs.readFileSync('reporting/research-policy.json','utf8'));
// Synthetic calendar and observations; never real macroeconomic values.
function fixture(){
 const window={start:'2026-09-12',end:'2026-09-29',cutoff:'2026-09-29T23:59:59.999Z'},parentRunId=digest('fixture');
 const parent={metadata:{runId:parentRunId},pack:{window,series:[{seriesId:'synthetic-monthly',frequency:'monthly',geography:'US',
  recentObservations:[{period:'2026-08',value:7,status:'observed',factId:'synthetic-fact'}]}]}};
 const text='September 29, 2026 Synthetic August release';
 const capture={schemaVersion:1,parentRunId,requestHash:digest('request'),sources:[{sourceId:'calendar',url:'https://www.bls.gov/schedule/',finalUrl:'https://www.bls.gov/schedule/',retrievedAt:'2026-09-30T10:00:00.000Z',status:'ok',statusCode:200,text,textHash:digest(text),error:null}]};
 const manifest={schemaVersion:1,parentRunId,window,review:{reviewer:'Synthetic reviewer',complete:true},events:[{eventId:'release',publicationDate:'2026-09-29',statisticsPeriod:'2026-08',seriesIds:['synthetic-monthly'],sourceId:'calendar',publicationDateQuote:'September 29, 2026',releaseQuote:'Synthetic August release'}]};
 return {parent,capture,manifest};
}
const evaluate=f=>validateReadiness(f.manifest,f.parent,f.capture,policy);
test('release audit uses the entire monthly universe even when data has no detected changes',()=>{
 const f=fixture();f.parent.pack.monthlyUpdateCandidates=[];
 assert.equal(evaluate(f).passed,true);
 f.parent.pack.series.push({seriesId:'another-series',frequency:'monthly',geography:'US',recentObservations:[]});
 const result=evaluate(f);assert.equal(result.passed,false);assert.deepEqual(result.uncoveredSeries,['another-series']);
});
test('released but absent, null and provisional values all block readiness; zero remains a valid value',()=>{
 for(const [observations,status] of [[[],'released_period_missing'],[[{period:'2026-08',value:null,status:'missing'}],'released_value_missing'],[[{period:'2026-08',value:7,status:'provisional'}],'provisional_value']]){
  const f=fixture();f.parent.pack.series[0].recentObservations=observations;const r=evaluate(f);
  assert.equal(r.passed,false);assert.equal(r.checks[0].status,status);
 }
 const f=fixture();f.parent.pack.series[0].recentObservations[0].value=0;assert.equal(evaluate(f).passed,true);
});
test('after-cutoff release is excluded and cannot legitimize an already populated future observation',()=>{
 const f=fixture(),s=f.capture.sources[0];s.text='September 30, 2026 Synthetic August release';s.textHash=digest(s.text);
 f.manifest.events[0].publicationDate='2026-09-30';f.manifest.events[0].publicationDateQuote='September 30, 2026';
 assert.equal(evaluate(f).checks[0].status,'future_vintage_unverified');assert.equal(evaluate(f).passed,false);
 f.parent.pack.series[0].recentObservations[0].sourcePublishedAt='2026-09-30';assert.equal(evaluate(f).checks[0].status,'future_observation');
 f.parent.pack.series[0].recentObservations[0].sourcePublishedAt='2026-09-10';assert.equal(evaluate(f).checks[0].status,'after_cutoff');assert.equal(evaluate(f).passed,true);
 f.parent.pack.series[0].recentObservations=[];assert.equal(evaluate(f).checks[0].status,'after_cutoff');assert.equal(evaluate(f).passed,true);
});
test('failed sources, edited captures, invented quotes, mismatched dates and news calendars cannot pass',()=>{
 const mutations=[f=>{f.capture.sources[0].status='failed';},f=>{f.capture.sources[0].text+=' changed';},f=>{f.manifest.events[0].releaseQuote='invented';},f=>{f.manifest.events[0].publicationDate='2026-09-28';},f=>{f.capture.sources[0].url=f.capture.sources[0].finalUrl='https://www.reuters.com/calendar';}];
 for(const mutate of mutations){const f=fixture();mutate(f);assert.equal(evaluate(f).passed,false);}
});
test('wrong parent, incomplete review, duplicate events and intraday ambiguity fail closed',()=>{
 const mutations=[f=>{f.manifest.parentRunId=digest('other');},f=>{f.manifest.review.complete=false;},f=>{f.manifest.events.push({...f.manifest.events[0]});},f=>{f.parent.pack.window.cutoff=f.manifest.window.cutoff='2026-09-29T10:00:00.000Z';}];
 for(const mutate of mutations){const f=fixture();mutate(f);assert.equal(evaluate(f).passed,false);}
});
test('stale captures and old releases cannot certify coverage of the current report window',()=>{
 const f=fixture();f.capture.sources[0].retrievedAt='2026-09-28T00:00:00.000Z';assert.equal(evaluate(f).passed,false);
 const g=fixture(),s=g.capture.sources[0];s.text='September 11, 2026 Synthetic August release';s.textHash=digest(s.text);
 g.manifest.events[0].publicationDate='2026-09-11';g.manifest.events[0].publicationDateQuote='September 11, 2026';
 assert.equal(evaluate(g).checks[0].status,'outside_window');assert.equal(evaluate(g).passed,false);
});
test('identical inputs replay deterministically and never authorize publication',()=>{
 const f=fixture();assert.deepEqual(evaluate(f),evaluate(f));assert.equal(evaluate(f).publishAllowed,false);
 assert.equal(validateReadiness({},f.parent,f.capture,policy).passed,false);
});
test('a calendar cannot declare a statistics period later than its release month',()=>{
 const f=fixture();f.manifest.events[0].statisticsPeriod='2026-10';
 assert.ok(evaluate(f).errors.some(e=>e.code==='future_statistics_period'));
});
