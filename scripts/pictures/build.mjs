// Builds the picture questions (docs/levels.md, "Picture questions"):
//   - every picture the banks in scripts/pictures/bank.mjs use, into public/images/q/<hash>.svg
//     (opaque names: a file name must not give the answer away; stale files are removed),
//   - content/pictures/images.json (picture key -> file, kind, maker, source, licence),
//   - public/images/q/CREDITS.md (per file: what kind of picture, who made it, licence),
//   - content/questions/pictures/<level>.json (the banks, choices shuffled by id, `checked: true`).
// Run in WSL from the repo root:  node scripts/pictures/build.mjs [--fetch]
//   --fetch  download what is missing first (the flags from Wikimedia Commons, Natural Earth data).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BANKS, COL, COUNTY_COLOURS } from './bank.mjs';
import { LANDMARKS, balloon, countOf, jersey, shape } from './draw.mjs';
import { FLAG_CACHE } from './fetch-flags.mjs';
import { NE_DIR, NE_FILES, countryMap, countyOnIsland, countyShape } from './maps.mjs';
import { hashName, minifySvg } from './svgmin.mjs';

const OUT = 'public/images/q';
const BANK_DIR = 'content/questions/pictures';
const REGISTRY = 'content/pictures/images.json';
const MAX_BYTES = 100 * 1024;

if (process.argv.includes('--fetch')) {
  execFileSync(process.execPath, ['scripts/pictures/fetch-flags.mjs'], { stdio: 'inherit' });
  mkdirSync(NE_DIR, { recursive: true });
  for (const { file, url } of Object.values(NE_FILES)) {
    if (existsSync(join(NE_DIR, file))) continue;
    console.log(`fetching ${url}`);
    writeFileSync(join(NE_DIR, file), Buffer.from(await (await fetch(url)).arrayBuffer()));
  }
}

const flagMeta = JSON.parse(readFileSync(join(FLAG_CACHE, 'licences.json'), 'utf8'));
const NE = { maker: 'Ceist! (drawn from Natural Earth data)', source: 'https://www.naturalearthdata.com/', licence: 'Public domain (Natural Earth terms of use); this rendering CC0 1.0' };
const OWN = { maker: 'Ceist! (original drawing)', source: 'scripts/pictures/draw.mjs', licence: 'CC0 1.0 (own work)' };

/** Draw (or load) one picture by key. */
function picture(key) {
  const [kind, a, b, c] = key.split('/');
  switch (kind) {
    case 'flag': {
      const m = flagMeta[a];
      if (!m) throw new Error(`no flag ${a} (run with --fetch)`);
      // not the artist: Commons names the maker by country often enough ("Government of the Republic of Korea") to give the answer away
      return { svg: readFileSync(join(FLAG_CACHE, `${a}.svg`), 'utf8'), kind: 'flag', maker: 'Wikimedia Commons contributors (authors named on the file page)', source: m.page, licence: m.licence };
    }
    case 'landmark':
      if (!LANDMARKS[a]) throw new Error(`no drawing ${a}`);
      return { svg: LANDMARKS[a](), kind: 'drawing', ...OWN };
    case 'county':
      return { svg: jersey(COUNTY_COLOURS[a]), kind: 'county colours', ...OWN };
    case 'shape':
      return { svg: shape(a, COL[b]), kind: 'shape', ...OWN };
    case 'balloon':
      return { svg: balloon(COL[a]), kind: 'shape', ...OWN };
    case 'count':
      return { svg: countOf(a, Number(b), COL[c]), kind: 'shape', ...OWN };
    case 'map':
      return { svg: countryMap(a, BANK_OPTS.get(key) ?? {}), kind: 'map', ...NE };
    case 'county-map':
      return { svg: countyOnIsland(a), kind: 'map', ...NE };
    case 'county-shape':
      return { svg: countyShape(a), kind: 'map', ...NE };
  }
  throw new Error(`unknown picture ${key}`);
}

const BANK_OPTS = new Map();
for (const qs of Object.values(BANKS)) for (const q of qs) if (q.img?.startsWith('map/') && q.minShare) BANK_OPTS.set(q.img, { minShare: q.minShare });

// ---------------------------------------------------------------- pictures
const keys = [...new Set(Object.values(BANKS).flatMap((qs) => qs.map((q) => q.img).filter(Boolean)))].sort();
mkdirSync(OUT, { recursive: true });
const registry = {};
for (const key of keys) {
  const p = picture(key);
  let svg = minifySvg(p.svg);
  // a big one (Mexico's eagle): one decimal place is still sharp at 1920x1080
  if (svg.length > MAX_BYTES) svg = minifySvg(p.svg, { digits: 2 });
  if (svg.length > MAX_BYTES) svg = minifySvg(p.svg, { digits: 1 });
  if (!/^<svg[\s>]/.test(svg) || /<html/i.test(svg)) throw new Error(`${key}: not an SVG`);
  if (svg.length > MAX_BYTES) throw new Error(`${key}: ${svg.length} bytes (over ${MAX_BYTES})`);
  const file = hashName(svg);
  writeFileSync(join(OUT, file), svg);
  registry[key] = { file, kind: p.kind, maker: p.maker, source: p.source, licence: p.licence, bytes: svg.length };
}
const used = new Set(Object.values(registry).map((r) => r.file));
for (const f of readdirSync(OUT)) if (f.endsWith('.svg') && !used.has(f)) rmSync(join(OUT, f));
mkdirSync('content/pictures', { recursive: true });
writeFileSync(REGISTRY, JSON.stringify(registry, null, 1) + '\n');

// credits: by file, with no word of what each picture shows (that would give answers away)
const rows = Object.values(registry)
  .sort((x, y) => x.file.localeCompare(y.file))
  .map((r) => `| ${r.file} | ${r.kind} | ${r.maker.replace(/\|/g, '/')} | ${r.source.startsWith('http') ? r.source : `\`${r.source}\``} | ${r.licence} |`);
writeFileSync(
  join(OUT, 'CREDITS.md'),
  `# Picture question credits

The pictures in this folder are shown with Ceist!'s picture questions. File names are hashes, so that a name says nothing
about the answer; for the same reason this list says what kind of picture each file is and where it came from, not what it shows.

- **Flags**: national flags from Wikimedia Commons, each marked public domain on its Commons page (the Commons API's
  licence field is recorded below for every file, with a link to the file page). Minified for the TV (titles, metadata and
  ids removed; the drawing is unchanged).
- **Maps**: outlines drawn by Ceist! from Natural Earth data (1:50m admin-0 countries, 1:10m admin-1 states and provinces).
  Natural Earth is in the public domain (https://www.naturalearthdata.com/about/terms-of-use/).
- **Drawings** (landmarks, county colours, shapes): original drawings made for Ceist! in code (scripts/pictures/draw.mjs),
  no photos traced and no logos, crests or kit designs used. The county pictures are a plain jersey in each county's
  traditional GAA colours. Released under CC0 1.0.
- **Emoji puzzles** have no files: they use the device's own emoji font.

Built by \`node scripts/pictures/build.mjs\`.

| File | Kind | Made by | Source | Licence |
|---|---|---|---|---|
${rows.join('\n')}
`,
);

// ---------------------------------------------------------------- banks
const seeded = (s) => parseInt(createHash('sha1').update(s).digest('hex').slice(0, 8), 16);
mkdirSync(BANK_DIR, { recursive: true });
const counts = {};
for (const [level, qs] of Object.entries(BANKS)) {
  const num = {};
  const out = qs.map((q) => {
    num[q.type] = (num[q.type] ?? 0) + 1;
    const id = `pic-${level}-${q.type}-${String(num[q.type]).padStart(3, '0')}`;
    if (q.wrong.length !== 3 || new Set([q.right, ...q.wrong]).size !== 4) throw new Error(`${id}: needs 3 different wrong answers`);
    const h = seeded(id);
    const answer = h % 4;
    const wrong = [...q.wrong];
    // a seeded order for the wrong ones too
    for (let i = wrong.length - 1; i > 0; i--) {
      const j = (h >>> (i * 3)) % (i + 1);
      [wrong[i], wrong[j]] = [wrong[j], wrong[i]];
    }
    const choices = [...wrong];
    choices.splice(answer, 0, q.right);
    const image = q.emoji ? { emoji: q.emoji, alt: q.alt } : { src: registry[q.img].file, alt: q.alt };
    if (q.zoom) Object.assign(image, { zoom: true, focus: q.focus ?? [0.5, 0.5] });
    return { id, category: q.type, difficulty: q.d, tone: 'family', question: q.q, choices, answer, source: q.source, checked: true, level, image };
  });
  writeFileSync(join(BANK_DIR, `${level}.json`), JSON.stringify(out, null, 1) + '\n');
  counts[level] = Object.fromEntries(Object.entries(num));
}
console.log(`pictures: ${keys.length} files (${Math.round(Object.values(registry).reduce((a, r) => a + r.bytes, 0) / 1024)} KB)`);
for (const [l, c] of Object.entries(counts)) console.log(`${l}: ${Object.values(c).reduce((a, b) => a + b, 0)} questions`, JSON.stringify(c));
