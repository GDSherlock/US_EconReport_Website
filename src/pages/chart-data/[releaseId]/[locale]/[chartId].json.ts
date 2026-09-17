import {DATA_ROOT,readRelease,resolveChart} from '../../../../lib/chart-data.mjs';
import {localizeChart} from '../../../../data/chart-copy.en.mjs';
import {chartPayload} from '../../../../lib/chart-render.mjs';
export function getStaticPaths(){
 const release=readRelease();
 return ['zh','en'].flatMap(locale=>Object.keys(release.charts).map(chartId=>({params:{releaseId:release.releaseId,locale,chartId}})));
}
export function GET({params}:{params:Record<string,string|undefined>}){
 const resolved=resolveChart(DATA_ROOT,params.releaseId,params.chartId);
 return new Response(JSON.stringify(chartPayload(localizeChart(resolved,params.locale))),{headers:{'Content-Type':'application/json; charset=utf-8'}});
}
