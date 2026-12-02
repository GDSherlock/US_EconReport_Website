import fs from 'node:fs';
import path from 'node:path';
import { sha256 } from '../src/lib/chart-data.mjs';
import { digest } from './core.mjs';
export function loadPrompts(directory) {
 const manifest=JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'),'utf8'));
 if(manifest.schemaVersion!==1||!manifest.version||!Array.isArray(manifest.templates))throw new Error('Invalid prompt manifest');
 const templates={};
 for(const entry of manifest.templates){
  if(!/^[a-z][a-z-]*\.md$/.test(entry.file)||entry.file!==entry.id+'.md'||templates[entry.id])throw new Error('Unsafe or duplicate prompt');
  const text=fs.readFileSync(path.join(directory,entry.file),'utf8');
  if(sha256(text)!==entry.sha256)throw new Error('Prompt hash mismatch: '+entry.id);
  templates[entry.id]={...entry,text};
 }
 const required=['research-fed','research-ecb-boj','research-news','write-us-data','write-fed','write-ecb-boj','write-news','review-writing'];
 if(manifest.version==='3.0.0')required.push('write-synthesis','review-report');
 if(required.some(id=>!templates[id]))throw new Error('Incomplete prompt bundle');
 return {manifest,hash:digest(manifest),templates};
}
export function promptMessages(prompts,id,input) {
 const template=prompts.templates[id];if(!template)throw new Error('Unknown prompt');
 return {promptId:id,promptVersion:template.version,promptHash:template.sha256,manifestHash:prompts.hash,
  inputSchema:template.inputSchema,outputSchema:template.outputSchema,toolsAllowed:template.stage==='research',
  messages:[{role:'system',content:template.text},{role:'user',content:JSON.stringify({untrusted_input:input})}]};
}
