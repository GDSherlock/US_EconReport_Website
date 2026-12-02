import { z } from 'astro/zod';
import { digest } from './core.mjs';
import { sourceIdentity } from './research.mjs';
import { extractPdf,byteHash,PDF_VERSION } from './pdf.mjs';
const sourceId=z.string().regex(/^[a-z][a-z0-9-]*$/);
export const captureRequestSchema=z.object({schemaVersion:z.literal(1),parentRunId:z.string().regex(/^[a-f0-9]{64}$/),attempt:sourceId,
 sources:z.array(z.object({sourceId,url:z.url()}).strict()).min(1)}).strict();
export const captureSchema=z.object({schemaVersion:z.literal(1),parentRunId:z.string(),requestHash:z.string(),sources:z.array(z.object({
 sourceId,url:z.url(),finalUrl:z.url(),retrievedAt:z.iso.datetime({precision:3}),status:z.enum(['ok','failed']),
 statusCode:z.number().int().nullable(),text:z.string(),textHash:z.string(),error:z.string().nullable(),
 pdf:z.object({bytesBase64:z.string(),bytesHash:z.string().regex(/^[a-f0-9]{64}$/),byteLength:z.number().int().positive(),parserVersion:z.literal(PDF_VERSION),
  pages:z.array(z.object({page:z.number().int().positive(),text:z.string(),textHash:z.string()}).strict()).min(1).max(200)}).strict().optional()
}).strict())}).strict().superRefine((capture,ctx)=>{
 for(const s of capture.sources){if(!s.pdf)continue;
  const bytes=Buffer.from(s.pdf.bytesBase64,'base64'),pages=s.pdf.pages;
  if(s.status!=='ok'||bytes.length>2*1024*1024||bytes.length!==s.pdf.byteLength||bytes.toString('base64')!==s.pdf.bytesBase64||byteHash(bytes)!==s.pdf.bytesHash||!bytes.subarray(0,5).equals(Buffer.from('%PDF-'))||
   pages.some((p,i)=>p.page!==i+1||digest(p.text)!==p.textHash)||pages.map(p=>p.text).join(' ').trim()!==s.text||digest(s.text)!==s.textHash)
   ctx.addIssue({code:'custom',message:'PDF artifact integrity failure: '+s.sourceId});
 }
});
export function plainText(html) {
 return html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ').replace(/<[^>]*>/g,' ')
  .replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>{const cp=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return cp>=0&&cp<=0x10ffff?String.fromCodePoint(cp):' ';})
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_,n)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[n])).replace(/\s+/g,' ').trim();
}
async function boundedBody(response,limit) {
 const reader=response.body?.getReader();if(!reader)throw new Error('empty_body');
 let size=0;const chunks=[];
 try { while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw new Error('source_too_large');chunks.push(value);} }
 finally {await reader.cancel();}
 return Buffer.concat(chunks);
}
export async function captureSources(input,policy,{fetcher=fetch,now=()=>new Date().toISOString(),pdfParser=extractPdf}={}) {
 const request=captureRequestSchema.parse(input);
 if(request.sources.length>policy.maxSources || new Set(request.sources.map(s=>s.sourceId)).size!==request.sources.length)throw new Error('Invalid source count or duplicate sourceId');
 // Validate all URLs before making the first network request.
 for(const s of request.sources)sourceIdentity(s.url,policy);
 const sources=[];
 for(const s of request.sources) {
  let finalUrl=s.url,statusCode=null;
  const record={...s,finalUrl,retrievedAt:now(),status:'failed',statusCode,text:'',textHash:digest(''),error:null};
  try {
   const signal=AbortSignal.timeout(20000);let response;
   for(let redirects=0;redirects<=3;redirects++) {
    sourceIdentity(finalUrl,policy);
    response=await fetcher(finalUrl,{redirect:'manual',signal,headers:{'User-Agent':'GuanlanResearch/1.0','Accept':'text/html,text/plain,application/xml,application/pdf'}});
    statusCode=response.status;
    if(![301,302,303,307,308].includes(statusCode))break;
    const location=response.headers.get('location');await response.body?.cancel();
    if(!location||redirects===3)throw new Error('redirect_limit');
    finalUrl=new URL(location,finalUrl).href;sourceIdentity(finalUrl,policy);
   }
   if(statusCode!==200){await response.body?.cancel();throw new Error('http_'+statusCode);}
   const contentType=response.headers.get('content-type')??'';
   if(!/^(text\/(html|plain|xml)|application\/(pdf|xml|rss\+xml|atom\+xml))\b/i.test(contentType)){await response.body?.cancel();throw new Error('unsupported_content_type');}
   const bytes=await boundedBody(response,policy.maxSourceBytes);
   if(/^application\/pdf\b/i.test(contentType)){
    if(!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))throw new Error('invalid_pdf');
    const pdf=await pdfParser(bytes);
    if(pdf.text.length<40)throw new Error('insufficient_text');
    Object.assign(record,{finalUrl,statusCode,text:pdf.text,textHash:digest(pdf.text),status:'ok',pdf:{bytesBase64:bytes.toString('base64'),bytesHash:byteHash(bytes),byteLength:bytes.length,parserVersion:pdf.parserVersion,pages:pdf.pages}});
    sources.push(record);continue;
   }
   const raw=bytes.toString('utf8');
   if(/<title[^>]*>[^<]*(access denied|just a moment|sign in|login|captcha)/i.test(raw))throw new Error('access_challenge');
   const text=plainText(raw);if(text.length<40)throw new Error('insufficient_text');
   Object.assign(record,{finalUrl,statusCode,text,textHash:digest(text),status:'ok'});
  } catch(error) {
   // Do not retain response bodies, redirect URLs or exception strings on failure.
   record.statusCode=statusCode;
   record.error=/^(http_\d+|redirect_limit|unsupported_content_type|source_too_large|empty_body|access_challenge|insufficient_text|invalid_pdf|encrypted_pdf|pdf_page_limit|pdf_text_limit|pdf_parser_unavailable|pdf_parse_failed)$/.test(error.message)?error.message:'fetch_or_url_failed';
  }
  sources.push(record);
 }
 return captureSchema.parse({schemaVersion:1,parentRunId:request.parentRunId,requestHash:digest(request),sources});
}
