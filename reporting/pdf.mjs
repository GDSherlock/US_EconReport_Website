import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { z } from 'astro/zod';
import { digest } from './core.mjs';
export const PDF_VERSION='6.19.0';
export const byteHash=bytes=>createHash('sha256').update(bytes).digest('hex');
const parsedSchema=z.strictObject({parserVersion:z.literal(PDF_VERSION),pages:z.array(z.strictObject({page:z.number().int().positive(),text:z.string()})).min(1).max(200)});
export async function extractPdf(bytes,{python=process.env.PYTHON??fileURLToPath(new URL('../.venv/bin/python',import.meta.url))}={}) {
 if(!Buffer.isBuffer(bytes)||!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))throw new Error('invalid_pdf');
 const raw=await new Promise((resolve,reject)=>{
  const child=execFile(python,[fileURLToPath(new URL('../backend/research_pdf.py',import.meta.url))],{timeout:20000,maxBuffer:4*1024*1024},(error,stdout)=>error?reject(new Error(error.code==='ENOENT'?'pdf_parser_unavailable':'pdf_parse_failed')):resolve(stdout));
  child.stdin.on('error',()=>{});child.stdin.end(bytes);
 });
 let parsed;try {parsed=JSON.parse(raw);}catch{throw new Error('pdf_parse_failed');}
 if(parsed.error)throw new Error(['pdf_parser_unavailable','invalid_pdf','encrypted_pdf','pdf_page_limit','pdf_text_limit','source_too_large','insufficient_text'].includes(parsed.error)?parsed.error:'pdf_parse_failed');
 const result=parsedSchema.safeParse(parsed);if(!result.success)throw new Error('pdf_parse_failed');
 const pages=result.data.pages.map((p,i)=>{if(p.page!==i+1)throw new Error('pdf_parse_failed');return {...p,textHash:digest(p.text)};});
 return {parserVersion:PDF_VERSION,pages,text:pages.map(p=>p.text).join(' ').trim()};
}
