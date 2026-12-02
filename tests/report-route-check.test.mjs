import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { DATA_ROOT,readRelease,readObject } from '../src/lib/chart-data.mjs';
test('chart route verification follows actual latest report and allows an honest pending translation',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'report-route-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const dist=path.join(dir,'dist'),reports=path.join(dir,'reports');fs.mkdirSync(reports,{recursive:true});
 fs.writeFileSync(path.join(reports,'2026-09-18.md'),'---\ntitle: Synthetic route fixture\ndate: "2026-09-18"\ndescription: Synthetic\ndraft: false\ntakeaways: [{title: Synthetic, text: Synthetic}]\n---\nSynthetic only.');
 fs.writeFileSync(path.join(reports,'2026-09-25.md'),'---\ntitle: Hidden draft\ndate: "2026-09-25"\ndraft: true\n---\nNever a published route.');
 const page=(route,html)=>{fs.mkdirSync(path.join(dist,route),{recursive:true});fs.writeFileSync(path.join(dist,route,'index.html'),html);};
 page('charts','数据图表');const release=readRelease();
 for(const topic of ['liquidity','rates','growth','inflation','labor','housing','financial-conditions']){
  const defs=Object.values(release.charts).map(ref=>readObject(DATA_ROOT,ref)).filter(d=>d.topic===topic);page('charts/'+topic,defs.map(d=>`<div id="${d.chartId}"></div><div id="${d.chartId}-explanation-title"></div>`).join(''));
 }
 page('report/2026-09-18','Synthetic body');page('','Synthetic body');page('en/report/2026-09-18','<div class="translation-pending">Pending</div>');page('en','<div class="translation-pending">Pending</div>');
 const run=()=>spawnSync(process.execPath,['scripts/check-chart-routes.mjs','--dist',dist,'--reports-root',reports],{encoding:'utf8'});
 const good=run();assert.equal(good.status,0,good.stderr);fs.mkdirSync(path.join(reports,'en'));fs.writeFileSync(path.join(reports,'en','2026-09-18.md'),'---\ndate: "2026-09-18"\ndraft: true\n---\nSynthetic pending draft.');assert.equal(run().status,0);page('en','Missing translation without pending notice');const bad=run();assert.notEqual(bad.status,0);assert.match(bad.stderr,/translation/i);
});
