// Public payloads must not expose workbook filenames, cell locators or source URLs.
export function publicChart(resolved) {
 return {...resolved,panels:resolved.panels.map(p=>({...p,series:p.series.map(s=>({name:s.name,frequency:s.frequency,points:s.points.map(q=>({period:q.period,value:q.value,...q.status==='provisional'?{status:q.status}:{}}))}))})),sources:[]};
}
