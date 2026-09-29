// Public payloads must not expose workbook filenames, cell locators or source URLs.
const providers={fred:'FRED',bls:'BLS',bea:'BEA',nyfed:'NY Fed',treasury:'U.S. Treasury',bundesbank:'Deutsche Bundesbank',ism:'ISM','nyfed-sce':'Survey of Consumer Expectations, New York Fed','nyfed-gscpi':'NY Fed',michigan:'University of Michigan',cboe:'Cboe',chicagofed:'Chicago Fed'};
export function publicSourceLabels(resolved) {
 const labels=new Set();
 for(const source of resolved.sources??[]) {
  if(providers[source.provider]) labels.add(providers[source.provider]);
  else {labels.add('Wind');labels.add('Bloomberg');}
 }
 // Public API/static payloads retain only an allowlisted display label array.
 for(const label of resolved.sourceLabels??[]) if(['Wind','Bloomberg',...Object.values(providers)].includes(label))labels.add(label);
 if(!labels.size){labels.add('Wind');labels.add('Bloomberg');}
 return [...labels];
}
export function publicChart(resolved) {
 return {...resolved,sourceLabels:publicSourceLabels(resolved),panels:resolved.panels.map(p=>({...p,series:p.series.map(s=>({name:s.name,frequency:s.frequency,points:s.points.map(q=>({period:q.period,value:q.value,...q.status==='provisional'?{status:q.status}:{}}))}))})),sources:[]};
}
