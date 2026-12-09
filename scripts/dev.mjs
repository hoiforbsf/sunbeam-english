// Local preview (npm run preview / npm run dev): http://localhost:4321, updates as files change.
// Audio is served from the local copies in ..\work\media\<workSite> (no internet needed). Stop with Ctrl+C.
import { spawn } from 'node:child_process';
process.env.AUDIO_BASE = '/local-media';
console.log('Preview starting. Open http://localhost:4321 in a browser. Stop it with Ctrl+C.');
spawn(process.execPath, ['node_modules/astro/bin/astro.mjs', 'dev', ...process.argv.slice(2)], { stdio: 'inherit', env: process.env })
  .on('exit', (c) => process.exit(c ?? 0));
