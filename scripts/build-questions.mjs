// Bundles content/questions/*.json into worker/generated/questions.json for the Worker.
// Until ticket C lands questions, falls back to test/fixtures/questions.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'content/questions';
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
let questions = [];
let from;
if (files.length) {
  for (const f of files) questions.push(...JSON.parse(readFileSync(join(dir, f), 'utf8')));
  from = `${files.length} file(s) in ${dir}`;
} else {
  questions = JSON.parse(readFileSync('test/fixtures/questions.json', 'utf8'));
  from = 'test/fixtures/questions.json (no content/questions/*.json yet)';
}
const ids = new Set();
for (const q of questions) {
  if (ids.has(q.id)) throw new Error(`duplicate question id ${q.id}`);
  ids.add(q.id);
}
mkdirSync('worker/generated', { recursive: true });
writeFileSync('worker/generated/questions.json', JSON.stringify(questions));
console.log(`questions: ${questions.length} from ${from}`);
