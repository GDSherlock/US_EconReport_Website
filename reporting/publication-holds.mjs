import fs from 'node:fs';
import { z } from 'astro/zod';
import { isISODate } from '../src/lib/report-utils.mjs';
const schema=z.strictObject({schemaVersion:z.literal(1),version:z.string().min(1),holds:z.array(z.strictObject({
 reportDate:z.string().refine(isISODate),reason:z.string().trim().min(1),readinessRunId:z.string().regex(/^[a-f0-9]{64}$/)}))});
/** Durable user-directed holds: changing a release, cutoff or run cannot evade a held report date. */
export function publicationHold(parent,raw=JSON.parse(fs.readFileSync(new URL('./publication-holds.json',import.meta.url),'utf8'))){
 const policy=schema.parse(raw);
 if(new Set(policy.holds.map(h=>h.reportDate)).size!==policy.holds.length)throw new Error('Duplicate publication hold');
 return policy.holds.find(h=>h.reportDate===parent.pack.window.end)??null;
}
export function assertNoPublicationHold(parent){
 const hold=publicationHold(parent);
 if(hold)throw new Error(`Publication held for ${hold.reportDate}: ${hold.reason} (readiness ${hold.readinessRunId})`);
}
