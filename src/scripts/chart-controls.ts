import { resolveChartData } from '../lib/chart-resolve.mjs';
import { localizeChart } from '../data/chart-copy.en.mjs';
import { renderPanels, formatValue, displayUnit } from '../lib/chart-render.mjs';
import { selectRange, curveDates, periodTime } from '../lib/chart-geometry.mjs';

async function initializeChart(figure: HTMLElement) {
 const payload=figure.querySelector('.chart-payload');
 if (!payload?.textContent) return;
 const locale=figure.dataset.locale??'zh';
 const descriptor=JSON.parse(payload.textContent);
 const controls=figure.querySelectorAll<HTMLButtonElement|HTMLSelectElement>('button, select');
 controls.forEach(control=>control.disabled=true);
 let data;
 try {
  if (import.meta.env.DEV) {
   try {
    const releaseId=figure.dataset.release!;
    const chartId=figure.dataset.chartId!;
    const url=`${import.meta.env.BASE_URL}api/charts/${encodeURIComponent(chartId)}/?release_id=${encodeURIComponent(releaseId)}`;
    const response=await fetch(url,{signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw new Error(`Macro API: ${response.status}`);
    const result=await response.json();
    if(result.release.releaseId!==releaseId || result.definition.chartId!==chartId)throw new Error('Release mismatch');
    data=localizeChart(resolveChartData(result.release,result.definition,result.series),locale);
    figure.dataset.dataSource='api';
   } catch {
    figure.dataset.dataSource='static';
   }
  }
  if(!data && descriptor.src){
   const response=await fetch(descriptor.src);
   if(!response.ok)throw new Error('Chart data unavailable');
   data=await response.json();
  }else if(!data) data=descriptor;
 }catch{
  const message=document.createElement('p');
  message.className='chart-method';message.setAttribute('role','status');
  message.textContent=locale==='en'?'Historical controls are unavailable. Refresh to retry.':'历史数据暂未加载，刷新页面可重试。';
  figure.append(message);return;
 }
 controls.forEach(control=>control.disabled=false);
 let range=data.definition.defaultRange;
 const curve=data.panels.find((p: any)=>p.type==='yield-curve');
 let selectedPeriod=curve?curveDates(curve).at(-1):undefined;
 let selectedPanel=data.definition.selectablePanels?0:undefined;
 let lastWidth=0;

 const update=()=>{
  const width=Math.max(280,Math.round(figure.clientWidth));
  const container=figure.querySelector<HTMLElement>('.chart-panels')!;
  container.innerHTML=renderPanels(data,{locale,range,selectedPeriod,selectedPanel,instanceId:figure.id,width});
  lastWidth=figure.clientWidth;
 };
 figure.querySelectorAll<HTMLButtonElement>('[data-range]').forEach(button=>button.addEventListener('click',()=>{
  range=button.dataset.range;
  figure.querySelectorAll('[data-range]').forEach(el=>el.setAttribute('aria-pressed',String(el===button)));
  update();
 }));
 figure.querySelector<HTMLSelectElement>('[data-panel-select]')?.addEventListener('change',event=>{
  selectedPanel=Number((event.target as HTMLSelectElement).value);update();
 });
 figure.querySelector<HTMLSelectElement>('[data-curve-date]')?.addEventListener('change',event=>{
  selectedPeriod=(event.target as HTMLSelectElement).value;update();
 });
 figure.addEventListener('pointermove',event=>{
  const svg=(event.target as Element).closest('svg');
  if(!svg)return;
  const section=svg.closest<HTMLElement>('[data-panel]')!;
  const panel=data.panels[Number(section.dataset.panel)];
  const rect=svg.getBoundingClientRect();
  const frac=Math.max(0,Math.min(1,(event.clientX-rect.left-68)/(rect.width-86)));
  let text='';
  if(panel.type==='yield-curve') {
   const i=Math.round(frac*(panel.series.length-1));
   const value=panel.series[i].points.find((p:any)=>p.period===selectedPeriod)?.value??null;
   text=`${selectedPeriod} · ${panel.tenors[i].label}${locale==='en'?': ':'：'}${formatValue(value,panel.unit,4)}${displayUnit(panel.unit,locale)}`;
  } else {
   const end=panel.series.flatMap((s:any)=>s.points.filter((p:any)=>p.value!==null).map((p:any)=>p.period)).sort().at(-1);
   const filtered=panel.series.map((s:any)=>({...s,points:selectRange(s.points,range,end)}));
   const periods=[...new Set<string>(filtered.flatMap((s:any)=>s.points.map((p:any)=>p.period)))].sort();
   const target=periods.length?periodTime(periods[0])+frac*(periodTime(periods.at(-1)!)-periodTime(periods[0])):0;
   const period=periods.reduce<string|undefined>((closest,p)=>!closest||Math.abs(periodTime(p)-target)<Math.abs(periodTime(closest)-target)?p:closest,undefined);
   text=`${period??''} · `+filtered.map((s:any)=>`${s.name}${locale==='en'?': ':'：'}${formatValue(s.points.find((p:any)=>p.period===period)?.value??null,panel.unit,4)}`).join(locale==='en'?'; ':'；');
  }
  const readout=section.querySelector('.chart-readout');if(readout)readout.textContent=text;
 });
 new ResizeObserver(()=>{if(Math.abs(figure.clientWidth-lastWidth)>5)requestAnimationFrame(()=>{if(Math.abs(figure.clientWidth-lastWidth)>5)update();});}).observe(figure);
}
// Default figures and their tables are already rendered; fetch full histories near the viewport.
const figures=document.querySelectorAll<HTMLElement>('.macro-chart[data-mode="page"]');
if('IntersectionObserver' in window){
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){
   observer.unobserve(entry.target);void initializeChart(entry.target as HTMLElement);
  }
 },{rootMargin:'600px'});
 figures.forEach(figure=>observer.observe(figure));
}else figures.forEach(figure=>void initializeChart(figure));
