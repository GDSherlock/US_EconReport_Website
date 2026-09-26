import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';

const {values}=parseArgs({options:{port:{type:'string',default:'4321'}}});
const port=Number(values.port);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid dev port');
const python=process.env.PYTHON || (fs.existsSync('.venv/bin/python')?'.venv/bin/python':'python3');
process.env.MACRO_DATA_ROOT='var/export/macro';
const api=spawn(python,['-m','uvicorn','backend.app:app','--host','127.0.0.1','--port','8000'],{stdio:'inherit'});
let server, stopping=false;
async function stop(code=0) {
 if(stopping)return; stopping=true;
 api.kill('SIGTERM');
 await server?.stop();
 process.exitCode=code;
}
api.on('error',error=>{console.error(error.message);void stop(1);});
api.on('exit',code=>{void stop(code??1);});
process.on('SIGINT',()=>{void stop();});
process.on('SIGTERM',()=>{void stop();});
try {
 // The public API stays in this process even when the Astro CLI detects an agent.
 const {dev}=await import('astro');
 if(!stopping) {
  server=await dev({server:{host:'127.0.0.1',port}});
  if(stopping)await server.stop();
 }
} catch(error) {
 console.error(error);
 await stop(1);
}
