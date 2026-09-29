import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const python=process.env.PYTHON || (fs.existsSync('.venv/bin/python')?'.venv/bin/python':'python3');
const result=spawnSync(python,['-m','backend.publication_refresh',...process.argv.slice(2)],{stdio:'inherit'});
if(result.error)console.error(result.error.message);
process.exitCode=result.status??1;
