// Assemble reviewed extraction into existing immutable release machinery.
// Usage: node scripts/prepare-macro-expansion.mjs --batch /tmp/expansion.json [--apply]
import fs from 'node:fs';
import {DATA_ROOT,readRelease,readObject,validateDefinition} from '../src/lib/chart-data.mjs';
import {prepareUpdate,writeUpdate} from './update-macro-data.mjs';
const args=process.argv.slice(2),batchPath=args[args.indexOf('--batch')+1];
if(!args.includes('--batch')||!batchPath)throw new Error('Use --batch FILE [--apply]');
const manifest=JSON.parse(fs.readFileSync('scripts/macro-expansion-map.json','utf8'));
const batch=JSON.parse(fs.readFileSync(batchPath,'utf8'));
const audit=JSON.parse(fs.readFileSync(batchPath.replace(/\.json$/,'.audit.json'),'utf8'));
const quarantine=JSON.parse(fs.readFileSync(batchPath.replace(/\.json$/,'.quarantine.json'),'utf8'));
const parent=readRelease(DATA_ROOT,manifest.parentReleaseId);
const all=Object.fromEntries(Object.entries(parent.series).map(([id,ref])=>[id,readObject(DATA_ROOT,ref)]));
for(const s of batch.newSeries)all[s.seriesId]=s;
const copy={'万短吨':'10,000 short tons','美元':'USD','美元/桶':'USD/barrel','个百分点':'Percentage points'};
const guides={zh:{},en:{}};
const newDefinitions=[];
const text=(zh,en)=>(copy[zh]=en,zh);
const standardNote=text('保留来源频率、季调和缺失值；不补零，不前向填充。历史修订另建版本。','Retains source frequency, seasonal adjustment and missing values. No zero filling or forward filling; revisions require a new release.');
for(const m of manifest.series.filter(m=>m.decision==='import')){
 copy[m.name]=m.nameEn;
 copy[m.expectedHeader]=m.nameEn+'; '+({sa:'seasonally adjusted',nsa:'not seasonally adjusted',unknown:'seasonal adjustment not specified'}[m.adjustment])+'.';
}
function addGuide(d,zh,en,calculation){
 const covers=[...new Set(d.panels.flatMap(p=>p.seriesIds))];
 guides.zh[d.chartId]={covers,summary:zh,definition:zh,purpose:'用于对照本主题不同分项的历史变化，支持周报中的证据核对。',reading:'先选择指标，再比较同一统计口径内的时间变化；单位与最新有效期间随分项展示。',limits:'本文件版本为2026-09-11。缺失、稀疏历史与来源日历差异保留；未核实的未来月末值不发布。父子分项可能重叠，不能机械加总。',...(calculation?{calculation:calculation.zh}:{}),references:[]};
 guides.en[d.chartId]={covers,summary:en,definition:en,purpose:'Compare component histories and check the evidence behind weekly research.',reading:'Select an indicator and compare changes within the same statistical definition. Units and latest valid periods are shown per component.',limits:'The source edition is September 11, 2026. Missing or sparse history and source-calendar differences are retained. Unconfirmed future month-end values are withheld. Nested components may overlap and must not be mechanically summed.',...(calculation?{calculation:calculation.en}:{}),references:[]};
}
for(const [group,g] of Object.entries(manifest.groups)){
 const ids=[...new Set(manifest.series.filter(m=>m.group===group&&['import','reuse','alias'].includes(m.decision)).map(m=>m.seriesId))];
 if(!ids.length)continue;
 const panels=ids.map(id=>{
  const s=all[id];if(!s)throw new Error('Missing selected series '+id);
  return {title:s.name,type:'line',unit:s.unit,seriesIds:[id],derive:null};
 });
 const extra=group==='cpi-weights'?' 权重按原始年度保存，不扩展为月度。':group==='jolts-openings'?' 行业区块缺失2017年部分月份，私人总量采用完整的重复区块。':'';
 const extraEn=group==='cpi-weights'?' Weights retain their original annual frequency and are not expanded into monthly observations.':group==='jolts-openings'?' Some industry observations in 2017 are absent; private-sector total uses the complete duplicate block.':'';
 const d={chartId:group,version:1,title:text(g.title,g.titleEn),topic:g.topic,defaultRange:'5y',selectablePanels:panels.length>1,note:text(g.description+extra+' '+standardNote,g.descriptionEn+extraEn+' '+copy[standardNote]),panels};
 validateDefinition(d,all);newDefinitions.push(d);addGuide(d,g.description+extra,g.descriptionEn+extraEn);
}
// Curve objects share observations with each country's time-series group.
for(const [country,title,en,tenors] of [['de','德国国债收益率曲线','German government yield curve',[2,5,7,10,15,30]],['jp','日本国债收益率曲线','Japanese government yield curve',[1,2,3,5,7,10,30]]]){
 const ids=tenors.map(n=>n===10?`international-${country}-10y`:`${country}-treasury-${n}y`);
 const note=text('同一日期全部期限均有观测时才绘制曲线；期限等距排列，不补交易日。','Curves require valid observations for every tenor on one date. Tenors are equally spaced; missing market days are not filled.');
 const d={chartId:`${country}-yield-curve`,version:1,title:text(title,en),topic:'rates',defaultRange:'5y',note,panels:[{title:text(title,en),type:'yield-curve',unit:'%',seriesIds:ids,derive:null,tenors:tenors.map(n=>({label:`${n}年`,months:n*12}))}]};
 validateDefinition(d,all);newDefinitions.push(d);addGuide(d,note,copy[note]);
}
const spreadRows=[['美国10年−3个月','US 10Y minus 3M','treasury-10y','treasury-3m'],['美国30年−10年','US 30Y minus 10Y','treasury-30y','treasury-10y'],['德国10年−2年','Germany 10Y minus 2Y','international-de-10y','de-treasury-2y'],['日本10年−2年','Japan 10Y minus 2Y','international-jp-10y','jp-treasury-2y']];
const derivedNote=text('按相同观测日匹配，(长端收益率−短端收益率)×100，单位bp；任一输入缺失则不计算。','Match the same observation date: (long yield minus short yield) × 100, in bp. A missing input produces no result.');
const spreads={chartId:'additional-term-spreads',version:1,title:text('主要期限利差','Additional term spreads'),topic:'rates',defaultRange:'5y',selectablePanels:true,note:derivedNote,panels:spreadRows.map(([zh,en,a,b])=>({title:text(zh,en),type:'line',unit:'bp',seriesIds:[a,b],derive:'spread-bp'}))};
validateDefinition(spreads,all);newDefinitions.push(spreads);addGuide(spreads,derivedNote,copy[derivedNote],{zh:derivedNote,en:copy[derivedNote]});
// Preserve disputed numeric history. Only the new chart definition clarifies the unresolved conflict.
const ois=readObject(DATA_ROOT,parent.charts['sofr-ois']);
const oisNote=text('2026-09-04 OIS存在未解决冲突：历史区3.8092%、摘要区3.65245%、9月5日报告3.7933%。保留历史区既有值，不代表已确认；SOFR−OIS利差同样受影响。OIS期限仍待核实。','Unresolved OIS conflict on September 4, 2026: history 3.8092%, summary 3.65245%, September 5 report 3.7933%. The existing history is retained without confirmation; its SOFR–OIS spread is also affected. The OIS tenor remains unverified.');
batch.chartDefinitions=[...newDefinitions,{...ois,version:ois.version+1,note:oisNote}];
const prepared=prepareUpdate(DATA_ROOT,batch);
if(prepared.diff.some(d=>d.revised))throw new Error('Expansion must not revise historical observations');
const quality={sourceEdition:manifest.sourceEdition,sourceFileSha256:manifest.sourceFileSha256,releaseId:manifest.releaseId,sourceCount:manifest.series.length,decisions:manifest.decisions,unavailable:manifest.unavailable,audit};
// Dry-run outputs are inspectable outside the immutable data store.
const preparedPath=batchPath.replace(/\.json$/,'.prepared.json');fs.writeFileSync(preparedPath,JSON.stringify(batch)+'\n');
if(args.includes('--apply')){
 // Install editorial metadata first; publishing current is the final mutation.
 fs.writeFileSync('src/data/macro-expansion-copy.en.mjs','// Generated from reviewed macro-expansion-map.json.\nexport default '+JSON.stringify(copy,null,2)+';\n');
 fs.writeFileSync('src/data/macro-expansion-guides.mjs','// Generated research group coverage and bilingual methodology.\nexport const expansionGuides='+JSON.stringify(guides,null,2)+';\n');
 fs.mkdirSync('src/data/macro/catalog',{recursive:true});
 fs.mkdirSync('src/data/macro/quarantine',{recursive:true});
 fs.writeFileSync('src/data/macro/quarantine/expanded-20260911.json',JSON.stringify(quarantine,null,2)+'\n');
 fs.writeFileSync('src/data/macro/catalog/expanded-20260911-quality.json',JSON.stringify(quality,null,2)+'\n');
 const catalog=Object.values(all).map(s=>({seriesId:s.seriesId,name:s.name,unit:s.unit,frequency:s.frequency,adjustment:s.adjustment,dataKind:s.dataKind??'source-observation',sourceEdition:manifest.sourceEdition,latestPeriod:s.points.filter(p=>p.value!==null).at(-1).period,observations:s.points.filter(p=>p.value!==null).length,missing:s.points.filter(p=>p.value===null).length,chartIds:[...Object.values(parent.charts).map(ref=>readObject(DATA_ROOT,ref)),...newDefinitions].filter(d=>d.panels.some(p=>p.seriesIds.includes(s.seriesId))).map(d=>d.chartId),...(s.seriesId==='ois'?{qualityStatus:'disputed',disputedPeriods:['2026-09-04']}:{} )}));
 fs.writeFileSync('src/data/macro/catalog/expanded-20260911.json',JSON.stringify({releaseId:manifest.releaseId,sourceEdition:manifest.sourceEdition,series:catalog},null,2)+'\n');
 writeUpdate(DATA_ROOT,prepared);
}
console.log(JSON.stringify({apply:args.includes('--apply'),idempotent:!!prepared.idempotent,addedSeries:batch.newSeries.length,newChartGroups:newDefinitions.length,totalSeries:Object.keys(all).length,totalCharts:Object.keys(parent.charts).length+newDefinitions.length,historicalRevisions:prepared.diff.filter(d=>d.revised).length}));
