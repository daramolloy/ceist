// Bundles the question banks into worker/generated/questions.json for the Worker:
//   content/questions/*.json          adult bank (audio.json is the read-aloud manifest, not a bank)
//   content/questions/child/*.json    child bank (docs/levels.md)
//   content/questions/teen/*.json     teen bank
//   content/questions/pictures/<level>.json  picture questions (the picture round; scripts/pictures/build.mjs)
// content/questions/audio.json ({ "<id>": { file, ms } }), if it exists, gives each question its `readMs`
// (ms + 300): how long Timmy reads it aloud before the clock starts. No entry = not read aloud.
// Until ticket C lands questions, falls back to test/fixtures/questions.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'content/questions';
const jsonIn = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.json')).sort() : []);
// audio.json (read-aloud manifest) and audio-cache.json (the TTS build's resume cache) are not banks.
const NOT_BANKS = new Set(['audio.json', 'audio-cache.json']);
const files = jsonIn(dir).filter((f) => !NOT_BANKS.has(f));
const levelDirs = ['child', 'teen'].map((l) => [l, join(dir, l)]).filter(([, d]) => existsSync(d));

let questions = [];
let from;
if (files.length) {
  for (const f of files) questions.push(...JSON.parse(readFileSync(join(dir, f), 'utf8')));
  from = `${files.length} file(s) in ${dir}`;
  for (const [l, d] of levelDirs) {
    const fs = jsonIn(d);
    for (const f of fs) questions.push(...JSON.parse(readFileSync(join(d, f), 'utf8')));
    if (fs.length) from += `, ${fs.length} ${l} file(s)`;
  }
  // picture questions (all levels): content/questions/pictures/<level>.json, built by scripts/pictures/build.mjs
  const pics = ['child', 'teen', 'adult'].map((l) => join(dir, 'pictures', `${l}.json`)).filter((f) => existsSync(f));
  let picCount = 0;
  for (const f of pics) {
    const qs = JSON.parse(readFileSync(f, 'utf8'));
    picCount += qs.length;
    questions.push(...qs);
  }
  if (picCount) from += `, ${picCount} picture questions`;
} else {
  questions = JSON.parse(readFileSync('test/fixtures/questions.json', 'utf8'));
  from = 'test/fixtures/questions.json (no content/questions/*.json yet)';
}

const ids = new Set();
for (const q of questions) {
  if (ids.has(q.id)) throw new Error(`duplicate question id ${q.id}`);
  ids.add(q.id);
}

let audioCount = 0;
const manifest = join(dir, 'audio.json');
if (existsSync(manifest)) {
  const audio = JSON.parse(readFileSync(manifest, 'utf8'));
  for (const q of questions) {
    const a = audio[q.id];
    if (a && Number.isFinite(a.ms) && a.ms > 0) {
      q.readMs = Math.round(a.ms) + 300;
      audioCount++;
    }
  }
  from += `; ${audioCount} read-aloud`;
}

mkdirSync('worker/generated', { recursive: true });
writeFileSync('worker/generated/questions.json', JSON.stringify(questions));
console.log(`questions: ${questions.length} from ${from}`);
