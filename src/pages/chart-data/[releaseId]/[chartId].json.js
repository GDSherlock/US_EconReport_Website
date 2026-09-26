import fs from 'node:fs';
import path from 'node:path';
import { DATA_ROOT, readRelease, resolveChart } from '../../../lib/chart-data.mjs';
import { publicChart } from '../../../lib/chart-public.mjs';

export function getStaticPaths() {
 return fs.readdirSync(path.join(DATA_ROOT,'releases')).filter(file=>file.endsWith('.json')).flatMap(file=>{
  const release=readRelease(DATA_ROOT,file.slice(0,-5));
  return Object.keys(release.charts).map(chartId=>({params:{releaseId:release.releaseId,chartId}}));
 });
}
export function GET({params}) {
 return new Response(JSON.stringify(publicChart(resolveChart(DATA_ROOT,params.releaseId,params.chartId))),{headers:{'Content-Type':'application/json'}});
}
