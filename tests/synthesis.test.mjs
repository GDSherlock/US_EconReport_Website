import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSynthesis,validateReportReview,synthesisTask } from '../reporting/synthesis.mjs';
const a='a'.repeat(64),b='b'.repeat(64);
const claim={text:`合成测试指标有共同信号，但仍需检验持续性。 {{fact:${a}}} {{fact:${b}}}`,kind:'analysis',factIds:[a,b],evidenceIds:[],sectionIds:['us-a','us-b']};
const input={taskId:'synthesis',section:'synthesis',requiredSeriesIds:['synthetic-a','synthetic-b'],facts:{[a]:{seriesId:'synthetic-a',type:'observation',label:'Synthetic A'},[b]:{seriesId:'synthetic-b',type:'observation',label:'Synthetic B'}},evidence:[],sections:[{taskId:'us-a',section:'us',paragraphs:[{factIds:[a],evidenceIds:[]}]},{taskId:'us-b',section:'us',paragraphs:[{factIds:[b],evidenceIds:[]}]}]};
const output=()=>({taskId:'synthesis',title:'合成测试综合判断',description:structuredClone(claim),takeaways:[{title:'合成判断',claim:structuredClone(claim)}],macroSynthesis:[structuredClone(claim)],focus:{text:'关注后续验证，暂不外推持续趋势。',kind:'limitation',factIds:[],evidenceIds:[],sectionIds:[]}});
test('synthesis requires genuine distinct indicator references and source-section bindings',()=>{
 assert.equal(validateSynthesis(output(),input).passed,true);
 const single=output();single.macroSynthesis[0]={...single.macroSynthesis[0],text:`合成测试只是单项信号。 {{fact:${a}}}`,factIds:[a],sectionIds:['us-a']};assert.ok(validateSynthesis(single,input).errors.includes('Missing cross-indicator comparison'));
 const unbound=output();unbound.description.sectionIds=['us-a'];assert.equal(validateSynthesis(unbound,input).passed,false);
 const missing=output();missing.description.sectionIds=['unknown'];assert.equal(validateSynthesis(missing,input).passed,false);
});
test('synthesis titles and takeaways cannot inject literal numbers or unknown evidence',()=>{
 for(const mutation of [s=>s.title='错误的 3% 判断',s=>s.title='错误的百分之三判断',s=>s.takeaways[0].claim.text='错误的 3% 判断',s=>s.description.evidenceIds=['invented'],s=>s.description.text='{{fact:unknown}} 不明数据不可引入结论。']){const s=output();mutation(s);assert.equal(validateSynthesis(s,input).passed,false);}
});
test('report review rejects partial checks and duplicate-event findings',()=>{
 const checks={crossIndicatorSupport:true,causalSupport:true,trendCaution:true,noDuplicateEvents:true,takeawaysSupported:true,coverage:true,noUnsupportedNumbers:true};assert.equal(validateReportReview({taskId:'report-review',checks,issues:[]}),true);assert.equal(validateReportReview({taskId:'report-review',checks:{...checks,noDuplicateEvents:false},issues:['duplicate']}),false);assert.equal(validateReportReview({taskId:'report-review',checks:{},issues:[]}),false);
});
test('synthesis context size is bounded without silently removing changed indicators',()=>{
 assert.throws(()=>synthesisTask({pack:{window:{},metadata:{}},metadata:{inputs:{mode:'since_published_report'}}},[{taskId:'us-a',section:'us',series:{seriesId:'a'},facts:{a:{label:'x'.repeat(85001)}},evidence:[]}],[{paragraphs:[]}]),/85KB/);
});
