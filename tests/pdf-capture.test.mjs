import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractPdf,byteHash,PDF_VERSION } from '../reporting/pdf.mjs';
import { captureSources,captureSchema } from '../reporting/source-capture.mjs';
import { digest } from '../reporting/core.mjs';
import { parsedDate } from '../reporting/research.mjs';
const policy=JSON.parse(fs.readFileSync('reporting/research-policy.json','utf8'));
const request={schemaVersion:1,parentRunId:digest('fixture'),attempt:'pdf-test',sources:[{sourceId:'pdf',url:'https://www.boj.or.jp/test.pdf'}]};
// A synthetic PDF with a complete xref table; no economic observations.
function pdf(text='September 18, 2026 Synthetic official research evidence <literal text> for offline testing.'){
 const stream=`BT /F1 12 Tf 10 100 Td (${text.replace(/[\\()]/g,'\\$&')}) Tj ET`;
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
 let raw='%PDF-1.4\n',offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(raw));raw+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=Buffer.byteLength(raw);raw+=`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return Buffer.from(raw);
}
test('real pinned Python parser extracts page text without interpreting HTML-like literals',async()=>{
 const parsed=await extractPdf(pdf());assert.equal(parsed.parserVersion,PDF_VERSION);
 assert.equal(parsed.pages.length,1);assert.ok(parsed.text.includes('<literal text>'));
 assert.equal(parsed.pages[0].textHash,digest(parsed.pages[0].text));
});
test('PDF capture retains exact bytes, raw and page hashes and feeds the existing text contract',async()=>{
 const bytes=pdf(),result=await captureSources(request,policy,{fetcher:async()=>new Response(bytes,{headers:{'content-type':'application/pdf'}})});
 const s=result.sources[0];assert.equal(s.status,'ok');assert.equal(s.pdf.bytesHash,byteHash(bytes));
 assert.deepEqual(Buffer.from(s.pdf.bytesBase64,'base64'),bytes);assert.equal(s.textHash,digest(s.text));
 for(const mutate of [s=>{s.pdf.bytesHash='0'.repeat(64);},s=>{s.pdf.pages[0].text+=' edited';},s=>{s.text+=' edited';},s=>{s.pdf.byteLength++;}]){
  const copy=structuredClone(result);mutate(copy.sources[0]);assert.equal(captureSchema.safeParse(copy).success,false);
 }
});
test('invalid, image-only or blank PDFs and a missing parser fail without leaking bytes or exception details',async()=>{
 for(const [bytes,parser] of [[Buffer.from('not PDF'),undefined],[pdf(''),undefined],[Buffer.from('%PDF-1.4\ninvalid'),undefined],[pdf(),async()=>{throw new Error('private diagnostic secret');}]]){
  const r=await captureSources(request,policy,{fetcher:async()=>new Response(bytes,{headers:{'content-type':'application/pdf'}}),...(parser?{pdfParser:parser}:{})});
  assert.equal(r.sources[0].status,'failed');assert.equal(r.sources[0].pdf,undefined);assert.equal(r.sources[0].text,'');assert.equal(JSON.stringify(r).includes('secret'),false);
 }
 await assert.rejects(()=>extractPdf(pdf(),{python:'/nonexistent/pdf-python'}),/pdf_parser_unavailable/);
});
test('PDF byte limit and disallowed redirects are checked before parsing',async()=>{
 let calls=0;const pdfParser=async()=>{calls++;throw new Error('should not run');};
 const tooLarge=await captureSources(request,{...policy,maxSourceBytes:40},{fetcher:async()=>new Response(pdf(),{headers:{'content-type':'application/pdf'}}),pdfParser});
 assert.equal(tooLarge.sources[0].error,'source_too_large');assert.equal(calls,0);
 const redirect=await captureSources(request,policy,{fetcher:async()=>new Response(null,{status:302,headers:{location:'https://private.example/login'}}),pdfParser});
 assert.equal(redirect.sources[0].status,'failed');assert.equal(calls,0);
});
test('visible dates with a split PDF year can be validated without editing the source quote',()=>{
 assert.equal(parsedDate('September 18, 202 6'),'2026-09-18');
 assert.equal(parsedDate('July 31, 202 6'),'2026-07-31');
 assert.equal(parsedDate('September 18, 20 26'),null);
});
