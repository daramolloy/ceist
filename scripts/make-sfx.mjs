// Generates the host screen's sound effects (original, synthesised here, CC0) into
// public/audio/sfx/*.ogg. Needs ffmpeg with libvorbis. Run: node scripts/make-sfx.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const SR = 44100;
const OUT = 'public/audio/sfx';
const TAU = Math.PI * 2;

// deterministic noise so the files are reproducible
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;

const buf = (sec) => new Float32Array(Math.round(sec * SR));
const env = (t, a, d, len) => (t < a ? t / a : t > len - d ? Math.max(0, (len - t) / d) : 1);
const sq = (p) => (Math.sin(p) >= 0 ? 1 : -1);
const saw = (p) => ((p / TAU) % 1) * 2 - 1;
const tri = (p) => 2 * Math.abs(saw(p)) - 1;

/** add a tone: freq may be a function of t; shape sine|square|saw|tri */
function tone(b, { at = 0, dur, f, shape = 'sine', vol = 0.5, a = 0.005, d = 0.05, vib = 0 }) {
  const fn = typeof f === 'function' ? f : () => f;
  const osc = { sine: Math.sin, square: sq, saw, tri }[shape];
  let ph = 0;
  const s0 = Math.round(at * SR);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n && s0 + i < b.length; i++) {
    const t = i / SR;
    ph += (TAU * fn(t) * (1 + vib * Math.sin(TAU * 6 * t))) / SR;
    b[s0 + i] += osc(ph) * vol * env(t, a, d, dur);
  }
}
function noise(b, { at = 0, dur, vol = 0.5, a = 0.002, d = 0.1, lp = 1 }) {
  // lp: 0..1 one-pole low-pass coefficient (1 = none); may be a function of t
  const fn = typeof lp === 'function' ? lp : () => lp;
  let y = 0;
  const s0 = Math.round(at * SR);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n && s0 + i < b.length; i++) {
    const t = i / SR;
    y += fn(t) * (rnd() - y);
    b[s0 + i] += y * vol * env(t, a, d, dur);
  }
}
const note = (n) => 440 * 2 ** ((n - 69) / 12); // midi -> Hz
function brass(b, at, dur, midis, vol = 0.18) {
  for (const m of midis) {
    tone(b, { at, dur, f: note(m), shape: 'saw', vol, a: 0.03, d: 0.15, vib: 0.004 });
    tone(b, { at, dur, f: note(m) * 2, shape: 'sine', vol: vol * 0.4, a: 0.03, d: 0.15 });
  }
}

const S = {
  buzz() {
    const b = buf(0.55);
    tone(b, { dur: 0.55, f: 140, shape: 'square', vol: 0.3, d: 0.08 });
    tone(b, { dur: 0.55, f: 211, shape: 'saw', vol: 0.25, d: 0.08 });
    tone(b, { dur: 0.55, f: 283, shape: 'square', vol: 0.12, d: 0.08 });
    return b;
  },
  join() {
    const b = buf(0.45);
    tone(b, { dur: 0.18, f: note(76), shape: 'tri', vol: 0.5, d: 0.1 });
    tone(b, { at: 0.12, dur: 0.33, f: note(83), shape: 'tri', vol: 0.5, d: 0.25 });
    return b;
  },
  lock() {
    const b = buf(0.16);
    noise(b, { dur: 0.02, vol: 0.6, d: 0.015 });
    tone(b, { dur: 0.16, f: (t) => 900 + 600 * t * 6, shape: 'sine', vol: 0.4, d: 0.1 });
    return b;
  },
  question() {
    const b = buf(1.0);
    noise(b, { dur: 0.5, vol: 0.5, a: 0.3, d: 0.15, lp: (t) => 0.02 + t * 0.6 });
    brass(b, 0.45, 0.5, [64, 68, 71], 0.14);
    return b;
  },
  tick() {
    const b = buf(0.09);
    tone(b, { dur: 0.09, f: 1800, shape: 'sine', vol: 0.6, a: 0.001, d: 0.08 });
    noise(b, { dur: 0.01, vol: 0.4, d: 0.008 });
    return b;
  },
  correct() {
    const b = buf(0.9);
    [72, 76, 79, 84].forEach((m, i) => tone(b, { at: i * 0.09, dur: 0.9 - i * 0.09, f: note(m), shape: 'tri', vol: 0.35, d: 0.5 }));
    [84, 88].forEach((m) => tone(b, { at: 0.27, dur: 0.6, f: note(m), shape: 'sine', vol: 0.2, d: 0.5 }));
    return b;
  },
  wrong() {
    const b = buf(1.1);
    [[0, 0.3, 58], [0.3, 0.3, 57], [0.6, 0.5, 56]].forEach(([at, dur, m]) =>
      tone(b, { at, dur, f: (t) => note(m) * (1 - (at === 0.6 ? t * 0.15 : 0)), shape: 'saw', vol: 0.3, a: 0.02, d: 0.08, vib: 0.02 }),
    );
    return b;
  },
  steal() {
    const b = buf(0.8);
    tone(b, { dur: 0.3, f: (t) => 300 + 3000 * t, shape: 'square', vol: 0.15, d: 0.05 });
    [88, 91, 96].forEach((m, i) => tone(b, { at: 0.3 + i * 0.06, dur: 0.5 - i * 0.06, f: note(m), shape: 'sine', vol: 0.3, d: 0.4 }));
    return b;
  },
  fuse() {
    const b = buf(1.5);
    noise(b, { dur: 1.5, vol: 0.35, a: 0.05, d: 0.05, lp: (t) => 0.5 + 0.4 * Math.abs(Math.sin(t * 37)) });
    for (let t = 0; t < 1.5; t += 0.25) tone(b, { at: t, dur: 0.05, f: 1400, vol: 0.3, d: 0.04 });
    return b;
  },
  boom() {
    const b = buf(1.8);
    noise(b, { dur: 1.8, vol: 1.0, a: 0.003, d: 1.6, lp: (t) => 0.25 * Math.exp(-t * 3) + 0.01 });
    tone(b, { dur: 1.2, f: (t) => 70 * Math.exp(-t * 1.5) + 30, shape: 'sine', vol: 0.8, d: 1.0 });
    return b;
  },
  fanfare() {
    const b = buf(2.0);
    brass(b, 0.0, 0.18, [67]);
    brass(b, 0.2, 0.18, [67]);
    brass(b, 0.4, 0.18, [67]);
    brass(b, 0.6, 1.4, [72, 76, 79]);
    noise(b, { at: 0.6, dur: 1.4, vol: 0.12, d: 1.2, lp: 0.9 });
    return b;
  },
  scores() {
    const b = buf(1.8);
    for (let t = 0; t < 1.3; t += 0.045) noise(b, { at: t, dur: 0.04, vol: 0.25 + 0.3 * (t / 1.3), d: 0.03, lp: 0.3 });
    noise(b, { at: 1.3, dur: 0.5, vol: 0.5, d: 0.45, lp: 0.95 });
    tone(b, { at: 1.3, dur: 0.5, f: 80, vol: 0.6, d: 0.4 });
    return b;
  },
  winner() {
    const b = buf(3.2);
    const seq = [[0, 0.2, [67, 72]], [0.22, 0.2, [69, 74]], [0.44, 0.2, [71, 76]], [0.66, 0.6, [72, 76, 79]], [1.3, 0.25, [71, 74, 79]], [1.6, 1.6, [72, 76, 79, 84]]];
    for (const [at, dur, ms] of seq) brass(b, at, dur, ms, 0.13);
    for (let i = 0; i < 12; i++) tone(b, { at: 1.6 + i * 0.1, dur: 0.15, f: note(96 + ((i * 5) % 12)), vol: 0.08, d: 0.1 });
    noise(b, { at: 1.6, dur: 1.6, vol: 0.15, d: 1.4, lp: 0.95 });
    return b;
  },
  timeup() {
    const b = buf(0.7);
    brass(b, 0, 0.7, [55, 61], 0.2);
    return b;
  },
};

function wav(b) {
  let peak = 0;
  for (const v of b) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? 0.9 / peak : 1;
  const data = Buffer.alloc(b.length * 2);
  b.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * g)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24);
  h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'ceist-sfx-'));
for (const [name, fn] of Object.entries(S)) {
  const w = join(tmp, name + '.wav');
  writeFileSync(w, wav(fn()));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', w, '-c:a', 'libvorbis', '-q:a', '3', '-map_metadata', '-1', join(OUT, name + '.ogg')]);
  console.log('wrote', join(OUT, name + '.ogg'));
}
rmSync(tmp, { recursive: true, force: true });
