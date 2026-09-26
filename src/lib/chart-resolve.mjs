// Shared pure transformations for SQLite API and static builds.
export function derivePoints(rule, values) {
 if (values.some(v=>v===null || v===undefined)) return null;
 if (rule==='net-liquidity' && values.length===3) return values[0]-values[1]-values[2];
 if (rule==='spread-bp' && values.length===2) return (values[0]-values[1])*100;
 throw new Error(`Unknown derivation: ${rule}`);
}
export function resolveChartData(release, definition, all) {
 const panels=definition.panels.map(panel=>{
  let series=panel.seriesIds.map(id=>all[id]);
  if (panel.derive) {
   const periods=[...new Set(series.flatMap(s=>s.points.map(p=>p.period)))].sort();
   const maps=series.map(s=>new Map(s.points.map(p=>[p.period,p])));
   if (panel.derive==='weekly-contribution') {
    series=series.map((s,i)=>({...s,name:['负债变化','TGA贡献','逆回购贡献'][i],points:periods.map(period=>{
     const prev=new Date(Date.parse(period+'T00:00:00Z')-7*86400000).toISOString().slice(0,10);
     const a=maps[i].get(period)?.value, b=maps[i].get(prev)?.value;
     return {period,value:a==null||b==null?null:(a-b)*(i===0?1:-1)};
    })}));
    series.push({...series[0],name:'净变化',points:periods.map((period,index)=>{
     const values=series.map(s=>s.points[index].value);
     return {period,value:values.some(v=>v===null)?null:values.reduce((a,b)=>a+b,0)};
    })});
   } else series=[{...series[0],name:panel.title,unit:panel.unit,points:periods.map(period=>({period,value:derivePoints(panel.derive,maps.map(m=>m.get(period)?.value??null))}))}];
  }
  return {...panel,series};
 });
 const sources=[...new Map(Object.values(all).flatMap(s=>Object.values(s.sources)).map(s=>[JSON.stringify(s),s])).values()];
 const metadata=Object.values(all).map(({seriesId,name,unit,frequency,adjustment,measure})=>({seriesId,name,unit,frequency,adjustment,measure}));
 return {releaseId:release.releaseId,sourceEdition:release.sourceEdition,definition,panels,sources,metadata};
}
