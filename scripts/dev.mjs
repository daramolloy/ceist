// Runs Vite (5310, the pages) and wrangler dev (5311, the API) together. Open http://localhost:5310/
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true }); // wrangler wants the assets dir to exist
const procs = [
  spawn('npx', ['vite', '--port', '5310', '--strictPort'], { stdio: 'inherit' }),
  spawn('npx', ['wrangler', 'dev', '--port', '5311', '--local'], { stdio: 'inherit' }),
];
const stop = () => procs.forEach((p) => p.kill('SIGINT'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
procs.forEach((p) => p.on('exit', (code) => { stop(); process.exitCode = code ?? 0; }));
