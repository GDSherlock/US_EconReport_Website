import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { parseFrontmatter } from 'astro/markdown';
import { readReports } from '../reporting/storage.mjs';
import { publishedReports } from '../src/lib/report-utils.mjs';
import { DATA_ROOT, readRelease, readObject } from '../src/lib/chart-data.mjs';
const args=process.argv.slice(2);
const arg=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const root=path.resolve(arg('--dist','dist'));
const reportsRoot=path.resolve(arg('--reports-root','src/content/reports'));
const reports=publishedReports(readReports(reportsRoot));
assert.ok(reports.length,'No published report to verify');
const latest=reports[0].data.date;
const base=arg('--base','/').replace(/\/?$/,'/');
const topics=['liquidity','rates','growth','inflation','labor','housing','financial-conditions'];
const read=route=>fs.readFileSync(path.join(root,route,'index.html'),'utf8');
assert.ok(read('charts').includes('数据图表'));
const release=readRelease();
for(const topic of topics) {
 const html=read(`charts/${topic}`);
 const defs=Object.values(release.charts).map(ref=>readObject(DATA_ROOT,ref)).filter(d=>d.topic===topic);
 for(const d of defs) {
  assert.ok(html.includes(`id="${d.chartId}"`),`Missing chart ${d.chartId}`);
  assert.ok(html.includes(`id="${d.chartId}-explanation-title"`),`Missing indicator explanation ${d.chartId}`);
 }
}
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
for(const file of walk(root).filter(f=>f.endsWith('.html'))) {
 const html=fs.readFileSync(file,'utf8');
 for(const match of html.matchAll(/<script type="application\/json" class="chart-payload">(.*?)<\/script>/gs)){
  const descriptor=JSON.parse(match[1]);if(!descriptor.src)continue;
  assert.ok(descriptor.src.startsWith(base),'Chart data URL missing base');
  const payload=JSON.parse(fs.readFileSync(path.join(root,descriptor.src.slice(base.length)),'utf8'));
  assert.ok(payload.definition.chartId&&payload.panels.length,'Invalid deferred chart data');
  assert.deepEqual(payload.sources,[],'Private source locators must not be shipped');
 }

 for(const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
  const value=match[1].replaceAll('&amp;','&');
  if(!value.startsWith('/')||value.startsWith('//'))continue;
  assert.ok(value.startsWith(base),`Missing base ${base}: ${value} in ${file}`);
  const url=new URL(value,'https://example.org');
  const relative=decodeURIComponent(url.pathname.slice(base.length));
  let target=path.join(root,relative);
  if(url.pathname.endsWith('/'))target=path.join(target,'index.html');
  assert.ok(fs.existsSync(target),`Broken target: ${value} in ${file}`);
  if(url.hash)assert.ok(fs.readFileSync(target,'utf8').includes(`id="${decodeURIComponent(url.hash.slice(1))}"`),`Broken anchor ${value}`);
 }
}
// Verify every authored embed instead of a fixed count for one issue.
for(const report of reports)for(const locale of ['zh','en']) {
 const date=report.data.date;
 const prefix=locale==='en'?'en/':'';
 const sourceFile=path.join(reportsRoot,prefix,date+'.md');
 const routes=[`${prefix}report/${date}`,...date===latest?[prefix]:[]];
 if(!fs.existsSync(sourceFile)){
  assert.equal(locale,'en','Missing Chinese report source');
  for(const route of routes)assert.ok(read(route).includes('class="translation-pending"'),`${route}: missing translation pending notice`);
  continue;
 }
 const source=fs.readFileSync(sourceFile,'utf8');
 const metadata=parseFrontmatter(source).frontmatter;
 if(metadata.draft){
  assert.equal(locale,'en','Published Chinese source cannot be a draft');
  for(const route of routes)assert.ok(read(route).includes('class="translation-pending"'),`${route}: draft translation requires pending notice`);
  continue;
 }
 const expected=[...source.matchAll(/<!-- chart: ([a-z0-9-]+) -->/g)].map(m=>m[1]);
 for(const route of routes){
  const html=read(route);
  assert.ok(!html.includes('class="indicator-explanation"'),'Full guides belong on Chart Pages');
  assert.deepEqual([...html.matchAll(/data-chart-id="([^"]+)"/g)].map(m=>m[1]),expected,`${route}: report chart coverage/order`);
  assert.ok(!html.includes('<!-- chart:'),'Unrendered report marker');
  assert.ok(!html.includes('No observations available')&&!html.includes('暂无可用观测'),`${route}: empty chart`);
  const panelCount=(html.match(/class="chart-panel"/g)??[]).length;
  assert.equal((html.match(/class="chart-svg-narrow"/g)??[]).length,panelCount,'Missing narrow SVG');
  const curve=html.match(/<figure[^>]*data-chart-id="yield-curve"[\s\S]*?<\/figure>/)?.[0];
  if(expected.includes('yield-curve')){
   assert.ok(curve,'Missing declared curve');
   const selectedPeriod=metadata.charts?.find(c=>c.chartId==='yield-curve')?.selectedPeriod;
   if(selectedPeriod)assert.ok(curve.includes(selectedPeriod),'Wrong curve date');
  assert.equal((curve.match(/<tbody>[\s\S]*?<\/tbody>/g)??[]).length,1);
  assert.equal((curve.match(/<th scope="row">/g)??[]).length,12,'Curve must include all 12 tenors');
  }
 }
}
console.log(`Verified chart routes, local targets, all bilingual report embeds, curves, narrow SVGs and base ${base}`);
