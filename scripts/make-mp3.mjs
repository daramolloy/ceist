#!/usr/bin/env node
// MP3 copies of the game's Ogg audio, for browsers without Ogg (Safari on macOS, iPhone
// and iPad before 18.4). For every .ogg under the given folders (default public/audio:
// host lines, question reads, sound effects and music) writes a .mp3 next to it, CBR, mono
// (32 kbps for speech, 64 kbps for the effects) or stereo 96 kbps for the music, same loudness.
// (scripts/make-music.py writes the music's MP3s itself, from the masters; this redoes them from the Ogg.)
// Skips files whose .mp3 is newer than the .ogg; runs one ffmpeg per CPU.
// src/host/audio.ts asks for the .mp3 sibling when the browser can't play Ogg.
//
//   npm run audio:mp3                      # everything under public/audio
//   npm run audio:mp3 -- public/audio/sfx  # one folder
//   options: --force (redo all), --jobs N
import { spawn } from 'node:child_process';
import { readdirSync, statSync, existsSync, renameSync, rmSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, relative, sep } from 'node:path';

const args = process.argv.slice(2);
const force = args.includes('--force');
const ji = args.indexOf('--jobs');
const jobs = ji >= 0 ? Math.max(1, Number(args[ji + 1]) || 1) : Math.max(1, cpus().length);
const dirs = args.filter((a, i) => !a.startsWith('--') && !(ji >= 0 && i === ji + 1));
if (!dirs.length) dirs.push('public/audio');

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.ogg')) out.push(p);
  }
  return out;
}

/** Speech at 32 kbps (mono voice stays clear and keeps the repo small); the effects (music, bangs) at 64 kbps. */
const inDir = (file, d) => file.split(sep).includes(d) || file.includes(`/${d}/`);
const bitrate = (file) => (inDir(file, 'music') ? '96k' : inDir(file, 'sfx') ? '64k' : '32k');
/** The music (public/audio/music, scripts/make-music.py) stays stereo; speech and effects are mono. */
const channels = (file) => (inDir(file, 'music') ? '2' : '1');

function ffmpeg(src, dst) {
  const tmp = dst.replace(/\.mp3$/, '.tmp.mp3');
  const a = ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-map_metadata', '-1', '-vn', '-ac', channels(src), '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', bitrate(src), tmp];
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', a, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) {
        renameSync(tmp, dst);
        resolve();
      } else {
        rmSync(tmp, { force: true });
        reject(new Error(`ffmpeg ${src}: exit ${code}\n${err}`));
      }
    });
  });
}

const all = dirs.flatMap((d) => walk(d));
const todo = all.filter((f) => {
  const mp3 = f.replace(/\.ogg$/, '.mp3');
  return force || !existsSync(mp3) || statSync(mp3).mtimeMs < statSync(f).mtimeMs;
});
console.log(`${all.length} .ogg files, ${todo.length} to convert (${jobs} at a time)`);

let next = 0;
let done = 0;
let failed = 0;
async function worker() {
  while (next < todo.length) {
    const f = todo[next++];
    try {
      await ffmpeg(f, f.replace(/\.ogg$/, '.mp3'));
    } catch (e) {
      failed++;
      console.error(String(e.message ?? e));
    }
    if (++done % 50 === 0 || done === todo.length) console.log(`[${done}/${todo.length}] ${relative('.', f)}`);
  }
}
await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, worker));

let ogg = 0;
let mp3 = 0;
for (const f of all) {
  ogg += statSync(f).size;
  const m = f.replace(/\.ogg$/, '.mp3');
  if (existsSync(m)) mp3 += statSync(m).size;
}
console.log(`ogg ${(ogg / 1024).toFixed(0)} KB, mp3 ${(mp3 / 1024).toFixed(0)} KB${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
