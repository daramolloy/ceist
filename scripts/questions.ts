// Question bank helpers: load, validate, stats (README) and a random sample.
// Runs under Node 22 type stripping (erasable TypeScript only) and under vitest.
//   node scripts/questions.ts validate            exit 1 on any schema problem
//   node scripts/questions.ts readme              rewrite content/questions/README.md
//   node scripts/questions.ts sample <n> <out>    write n random questions as markdown
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Tone = 'family' | 'pub';
export interface Question {
  id: string;
  category: string;
  difficulty: 1 | 2 | 3 | 4;
  tone: Tone;
  question: string;
  choices: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  source: string;
  checked: true;
  note?: string;
  /** Child and teen banks only (docs/levels.md). */
  level?: 'child' | 'teen';
  emoji?: [string, string, string, string];
}

// File name (without .json) = category value. Order is the display order.
export const CATEGORY_LABELS: Record<string, string> = {
  sport: 'Sport (incl. GAA)',
  history: 'History',
  places: 'Places and counties',
  screen: 'TV, film and music',
  food: 'Food and drink',
  'cupla-focal': 'Cúpla focal',
  slang: 'Slang and sayings',
  abroad: 'The Irish abroad',
  general: 'General knowledge',
};
export const CATEGORIES = Object.keys(CATEGORY_LABELS);

const KEYS = new Set(['id', 'category', 'difficulty', 'tone', 'question', 'choices', 'answer', 'source', 'checked', 'note']);

export const QUESTIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'content', 'questions');

/** Lower case, strip accents and punctuation, collapse spaces: used for duplicate checks. */
export function normalise(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Returns a list of problems (empty when the question is valid). */
export function validateQuestion(q: any): string[] {
  const p: string[] = [];
  if (typeof q !== 'object' || q === null) return ['not an object'];
  for (const k of Object.keys(q)) if (!KEYS.has(k)) p.push(`unknown key ${k}`);
  if (typeof q.id !== 'string' || !/^[a-z-]+-\d{3,4}$/.test(q.id)) p.push('id must look like category-001');
  if (!CATEGORIES.includes(q.category)) p.push(`unknown category ${q.category}`);
  if (![1, 2, 3, 4].includes(q.difficulty)) p.push('difficulty must be 1-4');
  if (q.tone !== 'family' && q.tone !== 'pub') p.push('tone must be family or pub');
  if (typeof q.question !== 'string' || q.question.trim().length < 8) p.push('question text missing');
  if (!Array.isArray(q.choices) || q.choices.length !== 4) p.push('choices must have 4 entries');
  else if (q.choices.some((c: unknown) => typeof c !== 'string' || c.trim() === '')) p.push('empty choice');
  if (![0, 1, 2, 3].includes(q.answer)) p.push('answer must be 0-3');
  if (typeof q.source !== 'string' || !/^https?:\/\/\S+$/.test(q.source)) p.push('source must be a URL');
  if (q.checked !== true) p.push('checked must be true');
  if (q.note !== undefined && typeof q.note !== 'string') p.push('note must be a string');
  return p;
}

export function loadQuestions(dir = QUESTIONS_DIR): { files: Record<string, Question[]>; questions: Question[] } {
  const files: Record<string, Question[]> = {};
  // audio.json (read-aloud manifest) and audio-cache.json (TTS resume cache) are not banks.
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'audio.json' && f !== 'audio-cache.json').sort()) {
    files[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  }
  return { files, questions: Object.values(files).flat() };
}

// ---------------------------------------------------------------- child and teen banks (docs/levels.md)

export type BankLevel = 'child' | 'teen';
/** Categories of the child and teen banks: content/questions/<level>/<category>.json. */
export const LEVEL_CATEGORIES: Record<BankLevel, string[]> = {
  child: ['animals', 'colours-numbers', 'food', 'nature-space', 'ireland', 'stories-rhymes'],
  teen: ['sport', 'music-film-tv', 'games-internet', 'science-tech', 'geography', 'history', 'ireland', 'general'],
};
const LEVEL_KEYS = new Set([...KEYS, 'level', 'emoji']);

/** Schema check for a child or teen question (the adult schema plus level, family tone, id format, emoji for child). */
export function validateLevelQuestion(q: any, level: BankLevel): string[] {
  if (typeof q !== 'object' || q === null) return ['not an object'];
  const p = validateQuestion(q).filter((x) => !/^unknown key (level|emoji)$/.test(x) && !x.startsWith('id must') && !x.startsWith('unknown category'));
  for (const k of Object.keys(q)) if (!LEVEL_KEYS.has(k) && !p.includes(`unknown key ${k}`)) p.push(`unknown key ${k}`);
  if (q.level !== level) p.push(`level must be ${level}`);
  if (q.tone !== 'family') p.push('tone must be family');
  if (!LEVEL_CATEGORIES[level].includes(q.category)) p.push(`unknown category ${q.category}`);
  if (typeof q.id !== 'string' || q.id !== `${level}-${q.category}-${q.id.slice(-3)}` || !/-\d{3}$/.test(q.id)) p.push(`id must look like ${level}-<category>-001`);
  if (level === 'child') {
    if (!Array.isArray(q.emoji) || q.emoji.length !== 4 || q.emoji.some((e: unknown) => typeof e !== 'string' || !e.trim())) p.push('emoji must have 4 entries');
  } else if (q.emoji !== undefined) p.push('emoji is for child questions only');
  return p;
}

/** The bank of one level, or null when content/questions/<level>/ does not exist yet. */
export function loadLevelQuestions(level: BankLevel, dir = QUESTIONS_DIR): { files: Record<string, Question[]>; questions: Question[] } | null {
  const d = join(dir, level);
  if (!existsSync(d)) return null;
  return loadQuestions(d);
}

// ---------------------------------------------------------------- picture questions (docs/levels.md "Picture questions")

export type PictureLevel = 'child' | 'teen' | 'adult';
export const PICTURE_LEVELS: PictureLevel[] = ['child', 'teen', 'adult'];
export const PICTURE_CATEGORIES = ['flags', 'county-colours', 'landmarks', 'maps', 'emoji', 'things', 'shapes'];
export const PICTURES_DIR = join(QUESTIONS_DIR, 'pictures');
export const IMAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images', 'q');
export interface PictureQuestion extends Omit<Question, 'level'> {
  level: PictureLevel;
  image: { src?: string; emoji?: string; alt: string; zoom?: boolean; focus?: [number, number] };
}
const PICTURE_KEYS = new Set([...KEYS, 'level', 'image']);

/** content/questions/pictures/<level>.json (built by scripts/pictures/build.mjs), or [] when missing. */
export function loadPictureQuestions(level: PictureLevel, dir = PICTURES_DIR): PictureQuestion[] {
  const f = join(dir, `${level}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
}

/** Schema check for a picture question: the adult schema plus level, family tone, an id pic-<level>-<category>-001 and the picture. */
export function validatePictureQuestion(q: any, level: PictureLevel): string[] {
  if (typeof q !== 'object' || q === null) return ['not an object'];
  const p = validateQuestion(q).filter((x) => !/^unknown key (level|image)$/.test(x) && !x.startsWith('id must') && !x.startsWith('unknown category'));
  for (const k of Object.keys(q)) if (!PICTURE_KEYS.has(k) && !p.includes(`unknown key ${k}`)) p.push(`unknown key ${k}`);
  if (q.level !== level) p.push(`level must be ${level}`);
  if (q.tone !== 'family') p.push('tone must be family');
  if (!PICTURE_CATEGORIES.includes(q.category)) p.push(`unknown category ${q.category}`);
  if (typeof q.id !== 'string' || !new RegExp(`^pic-${level}-${q.category}-\\d{3}$`).test(q.id)) p.push(`id must look like pic-${level}-<category>-001`);
  const im = q.image;
  if (typeof im !== 'object' || im === null) p.push('image missing');
  else {
    for (const k of Object.keys(im)) if (!['src', 'emoji', 'alt', 'zoom', 'focus'].includes(k)) p.push(`unknown image key ${k}`);
    if ((im.src === undefined) === (im.emoji === undefined)) p.push('image needs exactly one of src and emoji');
    if (im.src !== undefined && !/^[0-9a-f]{12}\.(svg|webp)$/.test(im.src)) p.push('image src must be an opaque hash name');
    if (typeof im.alt !== 'string' || !im.alt.trim()) p.push('image alt missing');
    if (im.zoom !== undefined && im.zoom !== true) p.push('image zoom must be true when set');
    if (im.zoom && (!Array.isArray(im.focus) || im.focus.length !== 2 || im.focus.some((v: unknown) => typeof v !== 'number' || v < 0 || v > 1))) p.push('a zoomed image needs a focus in 0..1');
    if (!im.zoom && im.focus !== undefined) p.push('focus is for zoomed images');
  }
  return p;
}

function pct(n: number, d: number): string {
  return d ? `${Math.round((100 * n) / d)} %` : '-';
}

export function readme(questions: Question[]): string {
  const rows = CATEGORIES.map((c) => {
    const qs = questions.filter((q) => q.category === c);
    const d = [1, 2, 3, 4].map((n) => qs.filter((q) => q.difficulty === n).length);
    const pub = qs.filter((q) => q.tone === 'pub').length;
    return `| ${CATEGORY_LABELS[c]} | \`${c}.json\` | ${qs.length} | ${d.join(' | ')} | ${qs.length - pub} | ${pub} |`;
  });
  const d = [1, 2, 3, 4].map((n) => questions.filter((q) => q.difficulty === n).length);
  const pub = questions.filter((q) => q.tone === 'pub').length;
  return `# Question bank

One JSON file per category; each file is an array of questions in the spec schema
(\`docs/spec.md\`): \`{id, category, difficulty 1-4, tone 'family'|'pub', question, choices[4], answer 0-3, source, checked: true, note?}\`.

- \`difficulty\`: 1 easy, 2 medium, 3 hard, 4 fiendish.
- \`tone\`: \`family\` is the default pack; \`pub\` questions are cheekier and only shown when the host switches on the 'after the pub' pack.
- \`source\`: a page that supports the answer. Every question was drafted, then checked by a separate agent that saw only the question, choices, answer and the source text; disputed questions were dropped, so \`checked\` is \`true\` everywhere.
- \`note\`: optional one-line explanation the host screen may show after the reveal.

Generated by \`npm run questions:readme\`; checked by \`npm test\` (\`test/questions.test.ts\`).

## Counts

| Category | File | Total | D1 | D2 | D3 | D4 | Family | Pub |
|---|---|---:|---:|---:|---:|---:|---:|---:|
${rows.join('\n')}
| **All** | | **${questions.length}** | ${d.join(' | ')} | ${questions.length - pub} | ${pub} (${pct(pub, questions.length)}) |
`;
}

/** Deterministic shuffle (mulberry32) so a sample can be regenerated. */
export function sample(questions: Question[], n: number, seed = 28122026): Question[] {
  let a = seed >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const xs = [...questions];
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs.slice(0, n);
}

export function sampleMarkdown(qs: Question[], total: number): string {
  const letters = ['A', 'B', 'C', 'D'];
  const body = qs
    .map((q, i) => {
      const ch = q.choices.map((c, k) => (k === q.answer ? `**${letters[k]}. ${c}**` : `${letters[k]}. ${c}`)).join(' · ');
      return `${i + 1}. \`${q.id}\` (${CATEGORY_LABELS[q.category]}, difficulty ${q.difficulty}, ${q.tone})\n   ${q.question}\n   ${ch}\n   Answer: ${letters[q.answer]}. ${q.choices[q.answer]}${q.note ? ` (${q.note})` : ''}\n   Source: ${q.source}`;
    })
    .join('\n\n');
  return `# Ceist! question sample\n\n${qs.length} random questions out of ${total} (seeded shuffle, \`npm run questions:sample\`). The answer is in bold.\n\n${body}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, ...args] = process.argv.slice(2);
  const { questions } = loadQuestions();
  if (cmd === 'validate') {
    const problems = questions.flatMap((q) => validateQuestion(q).map((p) => `${q.id}: ${p}`));
    console.log(problems.length ? problems.join('\n') : `${questions.length} questions OK`);
    process.exit(problems.length ? 1 : 0);
  } else if (cmd === 'readme') {
    writeFileSync(join(QUESTIONS_DIR, 'README.md'), readme(questions));
  } else if (cmd === 'sample') {
    const n = Number(args[0] ?? 60);
    const out = args[1] ?? 'sample.md';
    writeFileSync(out, sampleMarkdown(sample(questions, n), questions.length));
  } else {
    console.error('usage: node scripts/questions.ts validate | readme | sample <n> <out>');
    process.exit(2);
  }
}
