/** Deterministic, read-only reporting over the existing immutable snapshot contract. */
import fs from 'node:fs';
import path from 'node:path';
import { readRelease, validateRelease, sha256 } from '../src/lib/chart-data.mjs';
import { isISODate } from '../src/lib/report-utils.mjs';

export const VERSION = '1.0.0';
const check = (ok, message) => { if (!ok) throw new Error(message); };
export function canonical(value) {
 if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
 if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
 return JSON.stringify(value);
}
export const digest = value => sha256(canonical(value));
export const encode = value => canonical(value) + '\n';
const equal = (a,b) => canonical(a) === canonical(b);
export function loadSnapshot(root, id) {
 const release = readRelease(root, id);
 const series = validateRelease(release, root);
 return { release, series, releaseHash: sha256(fs.readFileSync(path.join(root,'releases',release.releaseId+'.json'))) };
}
export function checkCutoff(snapshot, cutoff) {
 check(typeof cutoff === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(cutoff) && new Date(cutoff).toISOString() === cutoff, 'Use an exact UTC cutoff (YYYY-MM-DDTHH:mm:ss.sssZ)');
 check(Date.parse(snapshot.release.publishedAt) <= Date.parse(cutoff), 'Release published after cutoff: filtering observation periods cannot undo future revisions');
 for (const s of Object.values(snapshot.series)) for (const p of s.points) {
  check(p.sourcePublishedAt === null || p.sourcePublishedAt <= cutoff.slice(0,10), `Future source publication: ${s.seriesId}`);
  check(s.sources[p.sourceRef].retrievedAt <= cutoff.slice(0,10), `Future source retrieval: ${s.seriesId}`);
 }
}
export function makeBaseline(snapshot, {reportDate, reportHash, cutoff}) {
 check(isISODate(reportDate) && /^[a-f0-9]{64}$/.test(reportHash), 'Invalid report identity');
 checkCutoff(snapshot, cutoff);
 check(cutoff.slice(0,10) <= reportDate, 'Cutoff is after report date');
 const payload = {schemaVersion:1, reportDate, reportHash, cutoff, releaseId:snapshot.release.releaseId,
  releaseHash:snapshot.releaseHash, series:snapshot.release.series};
 return {...payload, baselineId:digest(payload)};
}
export function verifyBaseline(baseline, snapshot, report) {
 if (baseline.schemaVersion === 2) {
  const expected = makeReconstructedBaseline(snapshot, report, baseline.provenance);
  check(equal(baseline, expected), 'Reconstructed baseline/report/release mismatch');
  return baseline;
 }
 const expected = makeBaseline(snapshot, {reportDate:report.data.date, reportHash:report.hash, cutoff:report.data.dataCutoff});
 check(!report.data.draft && report.data.dataReleaseId === snapshot.release.releaseId, 'Baseline must belong to a published report with an explicit dataReleaseId');
 check(equal(baseline,expected), 'Baseline/report/release mismatch');
 return baseline;
}
/** Explicit historical assumption; never relax the authentic snapshot cutoff gate. */
export function makeReconstructedBaseline(snapshot, report, provenance) {
 check(!report.data.draft && isISODate(report.data.date) && /^[a-f0-9]{64}$/.test(report.hash), 'Invalid published report');
 check(!report.data.dataReleaseId && !report.data.dataCutoff, 'Use the explicit published-report binding instead');
 check(provenance?.kind === 'user_authorized_database_edition_reconstruction' && typeof provenance.authorization === 'string' && provenance.authorization.trim().length > 0, 'Explicit reconstruction authorization required');
 check(provenance.sourceEdition === report.data.date && snapshot.release.sourceEdition === provenance.sourceEdition, 'Reconstruction edition mismatch');
 check(typeof provenance.editionEvidence === 'string' && provenance.editionEvidence.includes(provenance.sourceEdition) && report.data.charts?.some(c=>c.versionNote === provenance.editionEvidence), 'Database edition evidence missing from report');
 check(/^[a-f0-9]{64}$/.test(provenance.sourceFileSha256) && /^[a-f0-9]{64}$/.test(provenance.mappingHash), 'Reconstruction mapping provenance required');
 check(Object.values(snapshot.series).some(s=>Object.values(s.sources).some(source=>source.fileSha256===provenance.sourceFileSha256)), 'Source workbook hash absent from archive');
 const cutoff=report.data.date+'T23:59:59.999Z';
 for (const s of Object.values(snapshot.series)) for (const p of s.points) {
  check(p.sourcePublishedAt === null || p.sourcePublishedAt <= report.data.date, `Future source publication: ${s.seriesId}`);
  if (['daily','weekly'].includes(s.frequency)) check(p.period <= report.data.date, `Future observation: ${s.seriesId}`);
 }
 const payload={schemaVersion:2,reportDate:report.data.date,reportHash:report.hash,cutoff,
  releaseId:snapshot.release.releaseId,releaseHash:snapshot.releaseHash,series:snapshot.release.series,
  archivePublishedAt:snapshot.release.publishedAt,provenance};
 return {...payload,baselineId:digest(payload)};
}
export function baselineContext(baseline) {
 return baseline?.schemaVersion===2 ? {kind:baseline.provenance.kind,reportDate:baseline.reportDate,
  sourceEdition:baseline.provenance.sourceEdition,archivePublishedAt:baseline.archivePublishedAt,
  warning:'User-authorized retrospective database baseline, not an original publication snapshot. Differences identify database changes; they do not by themselves establish releases during the report window.'} : null;
}
export function requireDescendant(root, previous, current) {
 let r = current; const seen = new Set();
 while (r.releaseId !== previous.releaseId) {
  check(!seen.has(r.releaseId) && r.parentReleaseId, 'Current release does not descend from baseline');
  seen.add(r.releaseId); r = readRelease(root,r.parentReleaseId);
 }
}
export function classifyObservation(previous, current, previousLastPeriod = '') {
 if (!previous) return current.period <= previousLastPeriod ? (current.value === null ? 'unchanged' : 'filled_missing_value') : 'new_period';
 if (previous.value === null && current.value !== null) return 'filled_missing_value';
 if (previous.value !== current.value || previous.status !== current.status) return 'revision';
 return 'unchanged'; // Provenance-only edits are recorded separately, not economic revisions.
}
export function detectUpdates(previous, current) {
 const results = [];
 for (const id of Object.keys(previous?.series ?? {})) check(current.series[id], `Series removed: ${id}`);
 for (const id of Object.keys(current.series).sort()) {
  const s = current.series[id], old = previous?.series[id];
  if (old) for (const k of ['name','frequency','unit','adjustment','measure']) check(equal(old[k],s[k]), `Semantic change requires a new seriesId: ${id}/${k}`);
  const before = new Map((old?.points ?? []).map(p=>[p.period,p]));
  const after = new Map(s.points.map(p=>[p.period,p]));
  for (const period of before.keys()) check(after.has(period), `Observation removed: ${id}/${period}`);
  const counts = {new_period:0,revision:0,filled_missing_value:0,unchanged:0};
  const changes = [], provenanceChanges = [];
  // A newly covered series has no comparable history. Do not classify decades of
  // imported observations as this week's new periods. Its full state is hash-pinned.
  if (!old) {
   results.push({seriesId:id,frequency:s.frequency,newSeries:true,counts,changes,provenanceChanges,
    introducedCoverage:{observationCount:s.points.length,firstPeriod:s.points[0].period,lastPeriod:s.points.at(-1).period}});
   continue;
  }
  for (const p of s.points) {
   const prior = before.get(p.period), kind = classifyObservation(prior,p,old?.points.at(-1)?.period);
   counts[kind]++;
   if (kind !== 'unchanged') changes.push({kind, period:p.period, previous:prior??null, current:p,
    reason:!old?'series_introduced':!prior?(kind==='filled_missing_value'?'historical_gap':'period_added'):prior.value===null?'explicit_missing':prior.value!==p.value?'value_changed':'status_changed'});
   else if (!prior || !equal(prior,p) || !equal(old.sources[prior.sourceRef],s.sources[p.sourceRef])) provenanceChanges.push(p.period);
  }
  results.push({seriesId:id, frequency:s.frequency, newSeries:!old, counts, changes, provenanceChanges});
 }
 return {schemaVersion:1, baselineReleaseId:previous?.release.releaseId??null, currentReleaseId:current.release.releaseId, series:results};
}
const round = n => {
 check(Number.isFinite(n), 'Non-finite derived fact');
 return Number(n.toPrecision(12));
};
function lag(period, frequency, years = false) {
 if (frequency === 'monthly') {
  const [y,m] = period.split('-').map(Number), n = y*12+m-1-(years?12:1);
  return `${Math.floor(n/12)}-${String(n%12+1).padStart(2,'0')}`;
 }
 if (frequency === 'quarterly') { const n = Number(period.slice(0,4))*4+Number(period.at(-1))-1-(years?4:1); return `${Math.floor(n/4)}-Q${n%4+1}`; }
 if (frequency === 'annual') return String(Number(period)-1);
 if (years) return null; // No invented daily/weekly same-week-last-year convention.
 return new Date(Date.parse(period+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
}
function geography(s, policy) {
 if (policy.usSeries.includes(s.seriesId) || /美国/.test(s.name+' '+s.measure)) return 'US';
 if (policy.globalSeries.includes(s.seriesId) || s.seriesId.startsWith('usd-')) return 'global';
 if (/德国/.test(s.name+' '+s.measure)) return 'DE';
 if (/日本/.test(s.name+' '+s.measure)) return 'JP';
 if (/中国/.test(s.name+' '+s.measure)) return 'CN';
 return 'unknown';
}
function observation(snapshot,s,p) {
 if (!p) return null;
 const source = s.sources[p.sourceRef];
 return {factId:`${s.seriesId}:${snapshot.release.series[s.seriesId].sha256}:${p.period}`, ...p,
  unit:s.unit, source:{label:source.label,url:source.url, retrievedAt:source.retrievedAt,
   mappingHash:source.mappingHash??null, fileSha256:source.fileSha256??null}};
}
function comparisons(snapshot,s,policy) {
 const latest = s.points.at(-1), byPeriod = new Map(s.points.map(p=>[p.period,p]));
 const horizon = {monthly:'MoM',quarterly:'QoQ',annual:'YoY',weekly:'WoW',daily:'WoW'}[s.frequency];
 const horizons = [[horizon,lag(latest.period,s.frequency)]];
 if (['monthly','quarterly'].includes(s.frequency)) horizons.push(['YoY',lag(latest.period,s.frequency,true)]);
 return horizons.map(([comparison,period])=>{
  const previous = byPeriod.get(period);
  const unsupported = policy.nativeCalendarSeries.includes(s.seriesId);
  const reason = unsupported?'native_calendar_requires_review':!previous?'missing_period':latest.value===null||previous.value===null?'missing_value':null;
  const delta = reason?null:round(latest.value-previous.value);
  const differenceUnit = s.unit==='%'?'percentage_points':s.unit;
  const isRate = s.unit==='%' && /利率|收益率|SOFR|OIS/.test(s.name) && !/同比|环比|增长|增速/.test(s.name);
  const relativeAllowed = policy.relativeChangeSeries.includes(s.seriesId) && !['%','个百分点','bp'].includes(s.unit);
  const relativeReason = reason??(!relativeAllowed?'not_reviewed_for_relative_growth':previous.value<=0?'nonpositive_denominator':null);
  return {comparison, current:observation(snapshot,s,latest), previous:observation(snapshot,s,previous), expectedPreviousPeriod:period,
   difference:{value:delta,unit:differenceUnit,formula:'current - previous',reason},
   basisPoints:isRate?{value:delta===null?null:round(delta*100),unit:'bp',formula:'(current - previous) * 100',reason}:null,
   percentChange:{value:relativeReason?null:round((latest.value/previous.value-1)*100),unit:'%',formula:'(current / previous - 1) * 100',reason:relativeReason}};
 });
}
export function buildFactPack(previous, current, updates, {start,end,cutoff,policy,baselineContext:context=null}) {
 check(isISODate(start) && isISODate(end) && start<=end, 'Invalid report window');
 check(cutoff.slice(0,10)===end, 'Cutoff must fall on window end (UTC)');
 checkCutoff(current,cutoff);
 check(policy.schemaVersion===1 && policy.version, 'Unsupported reporting policy');
 const series = updates.series.map(update=>{
  const s=current.series[update.seriesId], old=previous?.series[s.seriesId];
  const recent=s.points.slice(-3).map(p=>observation(current,s,p));
  const changes=update.changes.map(c=>({...c,
   previous:old?observation(previous,old,c.previous):null, current:observation(current,s,c.current),
   publicationInWindow:c.current.sourcePublishedAt===null?null:c.current.sourcePublishedAt>=start&&c.current.sourcePublishedAt<=end}));
  return {seriesId:s.seriesId,name:s.name,frequency:s.frequency,unit:s.unit,adjustment:s.adjustment,measure:s.measure,
   geography:geography(s,policy), statisticsPeriod:recent.at(-1).period,latestValue:recent.at(-1).value,
   previousValue:recent.at(-2)?.value??null, previousPeriod:recent.at(-2)?.period??null,
   previousMeaning:'previous stored observation, not necessarily the previous calendar period',
   recentObservations:recent, comparisons:comparisons(current,s,policy),
   baselineLatest:old?observation(previous,old,old.points.at(-1)):null,
   releaseId:current.release.releaseId, dataVersion:current.release.series[s.seriesId].sha256,
   counts:update.counts, newSeries:update.newSeries, introducedCoverage:update.introducedCoverage??null, changes,
   revisions:changes.filter(c=>c.kind==='revision'),
   warnings:[...(policy.warnings[s.seriesId]?[policy.warnings[s.seriesId]]:[]),
    ...(recent.at(-1).sourcePublishedAt===null?['Release date unknown; database update is not proof of publication this week.']:[]),
    ...(update.newSeries?['New coverage: historical observations are not all new releases this week.']:[]),
    ...(recent.at(-1).value===null?['Latest observation is missing; do not substitute an earlier value.']:[])]};
 });
 const monthly=series.filter(s=>s.frequency==='monthly' && s.geography==='US' && s.changes.length);
 return {schemaVersion:1,algorithmVersion:VERSION,window:{start,end,cutoff},releaseId:current.release.releaseId,
  ...(context?{baselineContext:context}:{}),
  releaseHash:current.releaseHash,releasePublishedAt:current.release.publishedAt,sourceEdition:current.release.sourceEdition,
  baselineReleaseId:previous?.release.releaseId??null,policyVersion:policy.version,policyHash:digest(policy),
  timingBasis:'snapshot changes since baseline; source publication dates may be unknown',
  monthlyUpdateCandidates:monthly.filter(s=>!s.newSeries).map(s=>s.seriesId),
  newMonthlyCoverage:series.filter(s=>s.frequency==='monthly' && s.geography==='US' && s.newSeries).map(s=>s.seriesId),
  unclassifiedSeries:series.filter(s=>s.geography==='unknown').map(s=>s.seriesId),series};
}
/** Recompute from trusted releases, rather than accepting a writer's self-reported numbers. */
export function validateFactPack(pack, previous, current, options) {
 const expected=buildFactPack(previous,current,detectUpdates(previous,current),options);
 return {schemaVersion:1,scope:'deterministic_data_only',passed:equal(pack,expected),
  errors:equal(pack,expected)?[]:['Fact Pack differs from deterministic recomputation'],
  publishAllowed:false, pending:['research','writing','human_review','publication_gate']};
}
