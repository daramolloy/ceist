// Picture questions (docs/levels.md "Picture questions"): the banks and their pictures (files exist,
// licences recorded, nothing gives the answer away), the picture round in the engine, and the TV and
// phone rendering.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { IMAGES_DIR, PICTURE_LEVELS, loadPictureQuestions, normalise, validatePictureQuestion, type PictureQuestion } from '../scripts/questions.ts';
// @ts-ignore: a plain .mjs build script with no types
import { COUNTY_COLOURS } from '../scripts/pictures/bank.mjs';
import { Engine } from '../worker/engine';
import { validateQuestion, type Question } from '../src/shared/content';
import { ROUND_NAMES, ROUND_ORDER, type ChoiceIndex, type StateMsg } from '../src/shared/protocol';
import { renderScreen, type RenderCtx } from '../src/host/render';
import { DEFAULT_SETTINGS } from '../src/host/settings';
import { emojiCount, pictureFrame, preloadPicture, PICTURE_BASE } from '../src/host/pictures';
import { PREVIEWS, PREVIEW_PICTURES } from '../src/host/preview';
import { screenFor } from '../src/play/model';
import fixture from './fixtures/questions.json';

const BANKS = Object.fromEntries(PICTURE_LEVELS.map((l) => [l, loadPictureQuestions(l)])) as Record<string, PictureQuestion[]>;
const ALL = Object.values(BANKS).flat();
const REGISTRY: Record<string, { file: string; kind: string; maker: string; source: string; licence: string }> = JSON.parse(
  readFileSync(join(IMAGES_DIR, '..', '..', '..', 'content', 'pictures', 'images.json'), 'utf8'),
);
const CREDITS = readFileSync(join(IMAGES_DIR, 'CREDITS.md'), 'utf8');
const FILES = [...new Set(ALL.map((q) => q.image.src).filter((s): s is string => !!s))];

describe('picture banks', () => {
  it.each(PICTURE_LEVELS)('%s: 40 to 90 checked questions that pass the schema', (level) => {
    const qs = BANKS[level];
    expect(qs.length).toBeGreaterThanOrEqual(40);
    expect(qs.length).toBeLessThanOrEqual(90);
    const problems = qs.flatMap((q) => validatePictureQuestion(q, level).map((p) => `${q.id}: ${p}`));
    expect(problems).toEqual([]);
    // the worker's own schema check too (src/shared/content.ts)
    expect(qs.flatMap((q) => validateQuestion(q).map((p) => `${q.id}: ${p}`))).toEqual([]);
    for (const q of qs) expect(q.source, q.id).toMatch(/^https:\/\/\S+$/);
  });

  it('ids are unique across every bank, picture or not', () => {
    const ids = ALL.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    const bundled = JSON.parse(readFileSync('worker/generated/questions.json', 'utf8')) as Question[];
    const all = bundled.map((q) => q.id);
    expect(new Set(all).size).toBe(all.length);
    for (const id of ids) expect(all, id).toContain(id);
  });

  it('every level has flags, landmarks and emoji puzzles; teen and adult have county colours and maps', () => {
    for (const l of PICTURE_LEVELS) for (const c of ['flags', 'emoji']) expect(BANKS[l].some((q) => q.category === c), `${l} ${c}`).toBe(true);
    for (const l of ['teen', 'adult']) for (const c of ['county-colours', 'maps', 'landmarks']) expect(BANKS[l].some((q) => q.category === c), `${l} ${c}`).toBe(true);
    for (const l of PICTURE_LEVELS) expect(BANKS[l].some((q) => q.image.zoom), `${l} zoom`).toBe(true);
  });

  it('four different choices, and the answer spread over A-D', () => {
    for (const q of ALL) expect(new Set(q.choices.map(normalise)).size, q.id).toBe(4);
    const at = [0, 1, 2, 3].map((i) => ALL.filter((q) => q.answer === i).length);
    for (const n of at) expect(n).toBeGreaterThan(ALL.length / 8);
  });

  it('a county colours question never offers two counties that wear the same colours', () => {
    for (const q of ALL.filter((x) => x.category === 'county-colours')) {
      const sets = q.choices.map((c) => (COUNTY_COLOURS as Record<string, { set: string }>)[c]?.set);
      expect(sets.every(Boolean), q.id).toBe(true);
      expect(new Set(sets).size, q.id).toBe(4);
    }
  });

  it('emoji puzzles are emoji only, and child questions stay short', () => {
    for (const q of ALL.filter((x) => x.image.emoji)) expect(q.image.emoji, q.id).not.toMatch(/[A-Za-z0-9]/);
    for (const q of BANKS.child) {
      expect(q.question.split(/\s+/).length, q.id).toBeLessThanOrEqual(15);
      for (const c of q.choices) expect(c.split(/\s+/).length, q.id).toBeLessThanOrEqual(5);
    }
  });
});

describe('picture files', () => {
  it('every picture exists, is a small clean SVG and is credited with its licence', () => {
    expect(FILES.length).toBeGreaterThan(100);
    for (const f of FILES) {
      const path = join(IMAGES_DIR, f);
      expect(existsSync(path), f).toBe(true);
      expect(statSync(path).size, f).toBeLessThanOrEqual(100 * 1024);
      const svg = readFileSync(path, 'utf8');
      expect(svg.startsWith('<svg'), f).toBe(true);
      // nothing that runs, fetches or names anything
      expect(svg, f).not.toMatch(/<script|<foreignObject|<title|<desc|<metadata|<text|\son\w+=|(?:href|src)="(?:https?:)?\/\//i);
      const rec = Object.values(REGISTRY).find((r) => r.file === f);
      expect(rec, f).toBeTruthy();
      expect(rec!.licence, f).toMatch(/public domain|CC0/i);
      expect(rec!.source, f).toBeTruthy();
      expect(CREDITS, f).toContain(`| ${f} | ${rec!.kind} |`);
    }
  });

  it('the flags are public domain files from Wikimedia Commons, linked by page id', () => {
    const flags = Object.entries(REGISTRY).filter(([k]) => k.startsWith('flag/'));
    expect(flags.length).toBeGreaterThan(40);
    for (const [k, r] of flags) {
      expect(r.licence, k).toMatch(/^public domain$/i);
      expect(r.source, k).toMatch(/^https:\/\/commons\.wikimedia\.org\/\?curid=\d+$/);
    }
    for (const [k, r] of Object.entries(REGISTRY).filter(([k]) => /^(map|county-map|county-shape)\//.test(k))) expect(r.maker, k).toMatch(/Natural Earth/);
  });

  it('the preview screens use real pictures', () => {
    for (const f of Object.values(PREVIEW_PICTURES)) expect(existsSync(join(IMAGES_DIR, f)), f).toBe(true);
  });
});

describe('no answer leaks', () => {
  /** Words of an answer long enough to give it away (a generic word like "tower" alone does not). */
  const GENERIC = new Set(['the', 'tower', 'bridge', 'house', 'building', 'great', 'mount', 'island', 'lighthouse', 'round', 'state', 'statue', 'heads', 'united', 'kingdom', 'south', 'north', 'new', 'and', 'of', 'a', 'an']);
  const tells = (answer: string) => normalise(answer).split(' ').filter((w) => w.length >= 4 && !GENERIC.has(w));

  it('a picture file name is an opaque hash, its contents and alt text never name the answer', () => {
    for (const q of ALL) {
      const answer = q.choices[q.answer];
      const alt = normalise(q.image.alt);
      for (const w of tells(answer)) expect(alt.split(' '), `${q.id} alt`).not.toContain(w);
      if (!q.image.src) continue;
      expect(q.image.src, q.id).toMatch(/^[0-9a-f]{12}\.svg$/);
      // the words in it (attribute values), not the element names (a <circle> is not a clue)
      const svg = normalise(readFileSync(join(IMAGES_DIR, q.image.src), 'utf8').replace(/<\/?[a-zA-Z]+/g, ' '));
      for (const w of tells(answer)) expect(svg.split(' '), `${q.id} file`).not.toContain(w);
    }
  });

  it('the credits list says what kind of picture a file is, not what it shows', () => {
    const rows = CREDITS.split('\n').filter((l) => /^\| [0-9a-f]{12}\.svg /.test(l));
    expect(rows.length).toBe(new Set(Object.values(REGISTRY).map((r) => r.file)).size);
    for (const q of ALL.filter((x) => x.image.src)) {
      const row = normalise(rows.find((r) => r.startsWith(`| ${q.image.src} `)) ?? '');
      expect(row, q.id).not.toBe('');
      for (const w of tells(q.choices[q.answer])) expect(row.split(' '), q.id).not.toContain(w);
    }
  });

  it('the question text never names its own answer', () => {
    for (const q of ALL) for (const w of tells(q.choices[q.answer])) expect(normalise(q.question).split(' '), q.id).not.toContain(w);
  });
});

// ---------------------------------------------------------------- engine

const BASE = fixture as Question[];
const PICS = ALL as unknown as Question[];
const POOL = [...BASE, ...PICS.filter((q) => q.level === 'adult')];
const byId = new Map(POOL.map((q) => [q.id, q]));
let t = 5_000_000;
const HOST = { role: 'host' } as const;

function game(rounds: ('fastest' | 'picture' | 'final')[], bank = POOL, settings = {}) {
  t = 5_000_000;
  const e = Engine.create(bank, { seed: 3, now: t, awards: false, rounds, settings: { pace: 'snappy', voice: false, ...settings } } as never);
  const a = e.join('Aoife', 'hare', t);
  const b = e.join('Brian', 'fox', t);
  if (!a.ok || !b.ok) throw new Error('join');
  expect(e.apply(HOST, { type: 'start' }, t).ok).toBe(true);
  return { e, a: a.playerId, b: b.playerId };
}
function to(e: Engine, phase: string) {
  for (let i = 0; i < 50 && e.data.phase !== phase; i++) {
    t = Math.max(t, e.nextWake() ?? t);
    e.tick(t);
  }
  expect(e.data.phase).toBe(phase);
}

describe('the picture round', () => {
  it('is in the standard game, before the final, with its own name', () => {
    expect(ROUND_ORDER).toContain('picture');
    expect(ROUND_ORDER.indexOf('picture')).toBe(ROUND_ORDER.length - 2);
    expect(ROUND_NAMES.picture).toMatch(/^Pictiúr! /);
  });

  it('asks only picture questions, and the other rounds never do', () => {
    const { e } = game(['fastest', 'picture']);
    const asked: { kind: string; q: Question }[] = [];
    for (let i = 0; i < 400 && e.data.phase !== 'over'; i++) {
      if (e.data.phase === 'question' && e.data.live && asked.at(-1)?.q.id !== e.data.live.questionId)
        asked.push({ kind: e.data.config.rounds[e.data.roundIndex], q: byId.get(e.data.live.questionId)! });
      t = Math.max(t, e.nextWake() ?? t);
      e.tick(t);
    }
    expect(asked.filter((x) => x.kind === 'picture').length).toBe(6);
    for (const x of asked) expect(!!x.q.image, `${x.kind} ${x.q.id}`).toBe(x.kind === 'picture');
  });

  it('a level with no picture questions still plays the round with its usual questions', () => {
    const { e } = game(['picture'], BASE);
    to(e, 'question');
    expect(byId.get(e.data.live!.questionId)?.image).toBeUndefined();
  });

  it('scores like fastest finger: the sooner the right answer, the more', () => {
    const { e, a, b } = game(['picture']);
    to(e, 'question');
    const q = byId.get(e.data.live!.questionId)!;
    t = e.data.live!.startedAt + 500;
    e.apply({ role: 'play', playerId: a }, { type: 'answer', questionId: q.id, choice: q.answer }, t);
    t += 8000;
    e.apply({ role: 'play', playerId: b }, { type: 'answer', questionId: q.id, choice: q.answer }, t);
    const r = e.data.results!.perPlayer;
    const da = r.find((x) => x.playerId === a)!.delta, db = r.find((x) => x.playerId === b)!.delta;
    expect(da).toBeGreaterThan(db);
    expect(db).toBeGreaterThanOrEqual(500);
    expect(da).toBeLessThanOrEqual(1000);
  });

  it('the TV and spectators get the picture; a phone gets it only when it is not a zoom', () => {
    const zoomed = PICS.find((q) => q.level === 'adult' && q.image?.zoom)!;
    const plain = PICS.find((q) => q.level === 'adult' && q.image?.src && !q.image.zoom)!;
    for (const q of [zoomed, plain]) {
      const { e, a } = game(['picture'], [...BASE, q]);
      to(e, 'question');
      expect(e.data.live!.questionId).toBe(q.id);
      const host = e.view(t, undefined, true).question!.image!;
      const watch = e.view(t).question!.image!;
      const phone = e.view(t, a).question!.image;
      expect(host.src).toBe(q.image!.src);
      expect(watch.src).toBe(q.image!.src);
      if (q.image!.zoom) {
        expect(phone).toBeUndefined();
        expect(host.focus).toEqual(q.image!.focus);
        expect(host.zoom).toEqual({ from: e.data.live!.startedAt, to: e.data.deadline });
      } else {
        expect(phone).toEqual({ alt: q.image!.alt, src: q.image!.src });
        expect(host.zoom).toBeUndefined();
      }
      // answered: the reveal shows the whole picture everywhere, with no zoom timing
      e.apply({ role: 'play', playerId: a }, { type: 'answer', questionId: q.id, choice: 0 as ChoiceIndex }, t);
      t += 60_000;
      e.tick(t);
      const rv = e.view(t, a);
      if (rv.phase === 'reveal') {
        expect(rv.question!.image!.src).toBe(q.image!.src);
        expect(rv.question!.image!.zoom).toBeUndefined();
      }
    }
  });

  it('the next picture goes to the host screen only, ahead of its question', () => {
    const { e, a } = game(['picture'], POOL, { pace: 'relaxed' });
    to(e, 'intro');
    const up = byId.get(e.data.upcoming!)!;
    expect(up.image).toBeTruthy();
    const h = e.view(t, undefined, true);
    if (up.image!.src) expect(h.nextImage).toBe(up.image!.src);
    expect(e.view(t, a).nextImage).toBeUndefined();
    expect(e.view(t).nextImage).toBeUndefined();
    // through a question and its reveal into the breather: the one after is already announced
    to(e, 'question');
    const q = byId.get(e.data.live!.questionId)!;
    for (const pid of [a, ...e.data.players.map((p) => p.id).filter((x) => x !== a)]) e.apply({ role: 'play', playerId: pid }, { type: 'answer', questionId: q.id, choice: q.answer }, t);
    expect(e.data.phase).toBe('reveal');
    const next = byId.get(e.data.upcoming!)!;
    expect(e.view(t, undefined, true).nextImage).toBe(next.image!.src);
    expect(JSON.stringify(e.view(t, a))).not.toContain('nextImage');
  });
});

// ---------------------------------------------------------------- rendering

const NOW = 1_800_000_000_000;
const ctx = (over: Partial<RenderCtx> = {}): RenderCtx => ({ role: 'host', joinUrl: 'http://localhost/play', now: NOW, line: null, buzzing: [], settings: DEFAULT_SETTINGS, ...over });

describe('picture rendering', () => {
  it('the picture round has its own title card: icon, rules diagram, dressing and blurb', () => {
    const html = renderScreen(PREVIEWS['intro-picture'](NOW), ctx());
    expect(html).toContain('round-picture');
    expect(html).toContain('demo-picture');
    expect(html).toContain('deco-picture');
    expect(html).toContain('Pictiúr!');
    expect(html).toMatch(/zoomed right in/);
  });

  it('a zooming picture: the frame, the server-clock zoom, the focus, a badge', () => {
    const s = PREVIEWS.picture(NOW);
    const html = renderScreen(s, ctx());
    expect(html).toContain('class="pic-q"');
    expect(html).toContain(`src="${PICTURE_BASE}${PREVIEW_PICTURES.canada}"`);
    expect(html).toMatch(/class="pic-frame zoom" style="--fx:50\.0%;--fy:45\.0%;--z0:4;--zt:\d+ms;--zd:-6000ms;"/);
    expect(html).toContain('Zooming out');
    expect(html).toContain('alt="A national flag"');
    expect(html.match(/class="answer a\d/g)).toHaveLength(4);
  });

  it('while Timmy reads, the zoom holds (a positive delay) until the clock starts', () => {
    const html = renderScreen(PREVIEWS['picture-read'](NOW), ctx());
    expect(html).toContain('--zd:2500ms');
    expect(html).toContain('Listen…');
  });

  it('the reveal shows the whole picture beside the chart', () => {
    const html = renderScreen(PREVIEWS['picture-reveal'](NOW), ctx());
    expect(html).toContain('class="pic-q charted"');
    expect(html).toContain('class="pic-frame whole"');
    expect(html).not.toContain('--zd');
    expect(html).toContain('answers chart');
  });

  it('an emoji puzzle is drawn big in the emoji font, sized by how many there are', () => {
    const html = renderScreen(PREVIEWS['picture-emoji'](NOW), ctx());
    expect(html).toMatch(/class="pic-art pic-emoji" role="img" aria-label="Emoji clues" style="--n:3">🚢🧊💔</);
    expect(emojiCount('👦👧🌲🏠🍬🧙‍♀️')).toBe(6);
  });

  it('a question without a picture is unchanged', () => {
    const s: StateMsg = { ...PREVIEWS.picture(NOW), question: { ...PREVIEWS.picture(NOW).question!, image: undefined } };
    expect(renderScreen(s, ctx())).not.toContain('pic-');
  });

  it('pictureFrame escapes what it is given', () => {
    const s = PREVIEWS['picture-reveal'](NOW);
    expect(pictureFrame({ src: 'x"y.svg', alt: '<b>' }, s, NOW)).not.toMatch(/<b>|x"y/);
  });

  it('preloading is a no-op without a browser', () => {
    expect(() => preloadPicture('abc.svg')).not.toThrow();
  });

  it('the phone shows a picture small, never a zoom while it is live', () => {
    const me = 'p1';
    const plain = { ...PREVIEWS['picture-county'](NOW), you: { id: me, choice: null } } as StateMsg;
    const sc = screenFor(plain, me, NOW);
    expect(sc.screen === 'answer' && sc.image).toEqual({ alt: 'A plain jersey in county colours', src: PREVIEW_PICTURES.kerry });
    const zoomed = { ...PREVIEWS.picture(NOW), you: { id: me, choice: null } } as StateMsg;
    const sz = screenFor(zoomed, me, NOW);
    expect(sz.screen === 'answer' && sz.image).toBeFalsy();
  });
});
