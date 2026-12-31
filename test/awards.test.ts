// End-of-game awards: the stats the engine keeps, the picking rules (fairness, determinism), the
// awards phase (timing, Next, pause, restore), and how the TV, the phones and Timmy show them.
import { beforeEach, describe, expect, it } from 'vitest';
import { AWARD_DEFS, AWARDS_MAX, awardInfo, emptyStats, pickAwards, type PlayerStats } from '../src/shared/awards';
import { Engine, AWARD_MS, DEFAULT_TIMING, VOICE_TIMING, type CreateOptions } from '../worker/engine';
import type { Award, AwardId, ChoiceIndex, PlayerView, Standing, StateMsg } from '../src/shared/protocol';
import { ROUND_NAMES } from '../src/shared/protocol';
import type { Question } from '../src/shared/content';
import { renderScreen, type RenderCtx } from '../src/host/render';
import { momentsFor } from '../src/host/moments';
import { setPiecesFor } from '../src/host/setpieces';
import { podiumState } from '../src/host/castview';
import { LinePicker, normaliseScript } from '../src/host/lines';
import { DEFAULT_SETTINGS } from '../src/host/settings';
import { screenFor } from '../src/play/model';
import fixture from './fixtures/questions.json';
import { readFileSync } from 'node:fs';

const QUESTIONS = fixture as Question[];
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
const ALL_IDS = [...AWARD_DEFS.map((d) => d.id), 'spoon'] as AwardId[];

const stats = (o: Partial<PlayerStats>): PlayerStats => ({ ...emptyStats(), ...o });
const ranks = (...ids: string[]): Standing[] => ids.map((id, i) => ({ playerId: id, score: 1000 - i * 100, rank: i + 1 }));
const ps = (...ids: string[]) => ids.map((id) => ({ id }));

describe('pickAwards: who gets what', () => {
  it('gives the fastest finger to the fastest, never the runner-up, and spreads the awards', () => {
    const s = {
      a: stats({ fastestMs: 900, correct: 9, bestStreak: 6 }),
      b: stats({ fastestMs: 1500, correct: 5, stole: 600, robberies: 2 }),
      c: stats({ fastestMs: 2000, lost: 600, robbed: 2, wrong: 4 }),
      d: stats({ bombHeld: 3, explosions: 1, bombLost: 500 }),
    };
    const out = pickAwards(ps('a', 'b', 'c', 'd'), s, ranks('a', 'b', 'c', 'd'));
    const by = Object.fromEntries(out.map((x) => [x.id, x.playerId]));
    // a is the winner: the others get the first pick, so a's fastest finger waits for the second pass
    expect(by.fastest).toBe('a');
    expect(by.robber).toBe('b');
    expect(by.robbed).toBe('c');
    expect(by.magnet).toBe('d');
    // everyone has one, nobody has two
    expect(new Set(out.map((x) => x.playerId)).size).toBe(4);
    expect(out.length).toBeLessThanOrEqual(AWARDS_MAX);
  });

  it('skips an award whose best player already has one rather than hand it to the runner-up', () => {
    const s = { a: stats({ fastestMs: 900, stole: 900 }), b: stats({ fastestMs: 1000, stole: 300 }), c: stats({ wrong: 3 }) };
    const out = pickAwards(ps('a', 'b', 'c'), s, ranks('b', 'a', 'c'));
    // a (second place) gets the fastest; b never gets "fastest" or "robber", they were not the best
    expect(out.find((x) => x.id === 'fastest')!.playerId).toBe('a');
    expect(out.filter((x) => x.playerId === 'b').map((x) => x.id)).not.toContain('fastest');
    expect(out.filter((x) => x.id === 'robber').every((x) => x.playerId === 'a')).toBe(true);
  });

  it('gives last place (on their own) the kind consolation, first of all the cards', () => {
    const s = { a: stats({ fastestMs: 900, correct: 9 }), b: stats({ correct: 4, fastestMs: 1200 }), c: stats({}) };
    const out = pickAwards(ps('a', 'b', 'c'), s, ranks('a', 'b', 'c'));
    expect(out[0]).toMatchObject({ id: 'spoon', playerId: 'c' });
    // no spoon on a tie for last, or for a winner
    const tie = pickAwards(ps('a', 'b', 'c'), s, [{ playerId: 'a', score: 9, rank: 1 }, { playerId: 'b', score: 1, rank: 2 }, { playerId: 'c', score: 1, rank: 2 }]);
    expect(tie.some((x) => x.id === 'spoon')).toBe(false);
  });

  it('caps the cards at five, keeping the spoon when last place has nothing else', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const s: Record<string, PlayerStats> = {
      a: stats({ fastestMs: 800 }), b: stats({ stole: 300 }), c: stats({ lost: 300 }), d: stats({ bombHeld: 4 }),
      e: stats({ explosions: 2 }), f: stats({ lucky: 2 }), g: stats({ bestStreak: 5 }), h: stats({}),
    };
    const out = pickAwards(ps(...ids), s, ranks(...ids));
    expect(out).toHaveLength(5);
    expect(new Set(out.map((x) => x.playerId)).size).toBe(5);
    expect(out[0]).toMatchObject({ id: 'spoon', playerId: 'h' });
  });

  it('tops a small room up to three cards (a player may then get two)', () => {
    const s = { a: stats({ fastestMs: 900, correct: 6, bestStreak: 4 }), b: stats({ fastestMs: 1100, wrong: 5 }) };
    const out = pickAwards(ps('a', 'b'), s, ranks('a', 'b'));
    expect(out.length).toBe(3);
    expect(new Set(out.map((x) => x.playerId))).toEqual(new Set(['a', 'b']));
    // one player alone: up to three awards, all theirs
    const solo = pickAwards(ps('a'), { a: s.a }, ranks('a'));
    expect(solo.length).toBe(3);
    expect(solo.every((x) => x.playerId === 'a')).toBe(true);
  });

  it('ties go to someone without an award, then the lower-placed player', () => {
    const s = { a: stats({ fastestMs: 1000 }), b: stats({ fastestMs: 1000 }), c: stats({ fastestMs: 1000 }) };
    const out = pickAwards(ps('a', 'b', 'c'), s, ranks('a', 'b', 'c'));
    expect(out.find((x) => x.id === 'fastest')!.playerId).toBe('c');
  });

  it('is deterministic: the same game gives the same awards, in the build-up order (worst place first)', () => {
    const s = { a: stats({ fastestMs: 900, bestStreak: 5 }), b: stats({ stole: 300, robberies: 1 }), c: stats({ lost: 300, robbed: 1, wrong: 3 }), d: stats({ lucky: 1 }) };
    const r = ranks('b', 'a', 'd', 'c');
    const one = pickAwards(ps('a', 'b', 'c', 'd'), s, r);
    expect(pickAwards(ps('a', 'b', 'c', 'd'), structuredClone(s), structuredClone(r))).toEqual(one);
    const place = new Map(r.map((x) => [x.playerId, x.rank]));
    const order = one.filter((x) => x.id !== 'spoon').map((x) => place.get(x.playerId)!);
    expect([...order].sort((x, y) => y - x)).toEqual(order);
  });

  it('nothing worth an award (a silent room): no cards', () => {
    expect(pickAwards(ps('a'), {}, ranks('a'))).toEqual([]);
    expect(pickAwards([], {}, [])).toEqual([]);
  });
});

describe('awardInfo: the wording', () => {
  const sample = (id: AwardId): Award => ({ id, playerId: 'p1', value: id === 'fastest' || id === 'speedy' || id === 'thinker' ? 1840 : 3, detail: 2 });
  it('every award has a name, a stat line, a pose and a prize, at every level', () => {
    for (const id of ALL_IDS)
      for (const level of ['child', 'teen', 'adult'] as const) {
        const i = awardInfo(sample(id), level);
        expect(i.title.length, id).toBeGreaterThan(3);
        expect(i.stat, id).not.toMatch(/undefined|NaN/);
        expect(i.stat.length, id).toBeGreaterThan(5);
      }
    expect(awardInfo(sample('fastest'), 'adult').stat).toBe('A right answer in 1.8 seconds');
    expect(awardInfo({ id: 'comeback', playerId: 'p', value: 3, detail: 5 }, 'adult').stat).toBe('From 5th place up to 2nd');
  });

  it('children get gentler names', () => {
    expect(awardInfo(sample('robbed'), 'adult').title).toBe('Most Robbed');
    expect(awardInfo(sample('robbed'), 'child').title).toBe('Most Generous');
    expect(awardInfo(sample('spoon'), 'adult').title).toBe('The Wooden Spoon');
    expect(awardInfo(sample('spoon'), 'child').title).toBe('Super Trier');
    expect(awardInfo(sample('blasted'), 'child').title).toBe('Pop Star');
    for (const id of ALL_IDS) expect(awardInfo(sample(id), 'child').stat).not.toMatch(/robb|lost|blown/i);
  });
});

// ---------------------------------------------------------------- the engine

const T = { ...DEFAULT_TIMING, ...VOICE_TIMING };
const HOST = { role: 'host' } as const;
let t = 1_000_000;
let e: Engine;
const view = (pid?: string) => e.view(t, pid);
const wait = (ms: number) => {
  t += ms;
  e.tick(t);
};
/** Let the timers run until the room reaches this phase. */
const toPhase = (p: string) => {
  for (let g = 0; g < 30 && view().phase !== p; g++) wait(Math.max(1, (e.nextWake() ?? t + 1) - t));
  expect(view().phase).toBe(p);
};
const right = (): ChoiceIndex => byId.get(view().question!.id)!.answer;
const answer = (pid: string, c: ChoiceIndex) => e.apply({ role: 'play', playerId: pid }, { type: 'answer', questionId: view().question!.id, choice: c }, t);
function game(cfg: CreateOptions = {}) {
  e = Engine.create(QUESTIONS, { seed: 7, now: t, settings: { pace: 'snappy' }, ...cfg });
  const ids = ['Aoife', 'Brid', 'Cathal'].map((n) => {
    const r = e.join(n, 'fox', t);
    if (!r.ok) throw new Error(r.error.code);
    return r.playerId;
  });
  e.apply(HOST, { type: 'start' }, t);
  return ids;
}
beforeEach(() => {
  t = 1_000_000;
});

describe('engine: the awards phase', () => {
  it('counts the stats through a game: speed, streaks, the last second, wrong answers', () => {
    const [a, b, c] = game({ rounds: ['fastest'], questionsPerRound: { fastest: 4 } });
    wait(T.intro);
    for (let q = 0; q < 4; q++) {
      t += 400 + q * 100;
      answer(a, right());
      answer(b, ((right() + 1) % 4) as ChoiceIndex);
      // Cathal locks in right with under a second left
      t = view().deadline! - 500;
      answer(c, right());
      wait(e.data.deadline! - t);
      if (view().phase === 'ready') wait(e.data.deadline! - t);
    }
    const st = e.data.stats!;
    expect(st[a]).toMatchObject({ answered: 4, correct: 4, wrong: 0, bestStreak: 4, fastestMs: 400, lucky: 0 });
    expect(st[b]).toMatchObject({ answered: 4, correct: 0, wrong: 4, streak: 0 });
    expect(st[c]).toMatchObject({ correct: 4, lucky: 4 });
  });

  it('after the last scoreboard: one card at a time, then the winner (the awards stay in the end state)', () => {
    const [a] = game({ rounds: ['fastest'], questionsPerRound: { fastest: 1 } });
    wait(T.intro);
    answer(a, right());
    toPhase('scores');
    wait(e.data.deadline! - t);
    const v = view();
    expect(v.phase).toBe('awards');
    expect(v.award).toBe(0);
    const list = v.results!.awards!;
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list.find((x) => x.id === 'fastest')?.playerId).toBe(a);
    expect(v.deadline! - t).toBe(AWARD_MS.snappy);
    for (let i = 1; i < list.length; i++) {
      wait(AWARD_MS.snappy);
      expect(view()).toMatchObject({ phase: 'awards', award: i });
    }
    wait(AWARD_MS.snappy);
    const over = view();
    expect(over.phase).toBe('over');
    expect(over.award).toBeUndefined();
    expect(over.results!.awards).toEqual(list);
    // a new game starts with clean stats
    e.apply(HOST, { type: 'start' }, t);
    expect(e.data.stats).toEqual({});
    expect(e.data.awards).toBeNull();
  });

  it('the host skips a card with Next; pause stops the card clock; it survives a restore', () => {
    const [a, b] = game({ rounds: ['fastest'], questionsPerRound: { fastest: 1 }, settings: { pace: 'relaxed', voice: false } });
    wait(T.intro);
    answer(a, right());
    answer(b, right());
    toPhase('awards');
    const n = view().results!.awards!.length;
    expect(view().deadline! - t).toBe(AWARD_MS.relaxed - 1000); // voice off: a second less
    expect(e.apply(HOST, { type: 'next' }, t).ok).toBe(true);
    expect(view().award).toBe(1);
    expect(e.apply(HOST, { type: 'pause', on: true }, t).ok).toBe(true);
    const dl = view().deadline!;
    t += 60_000;
    expect(e.tick(t)).toBe(false);
    e = Engine.restore(JSON.parse(JSON.stringify(e.data)), QUESTIONS);
    e.apply(HOST, { type: 'pause', on: false }, t);
    expect(view()).toMatchObject({ phase: 'awards', award: 1, deadline: dl + 60_000 });
    // the level can't change and the game can't restart during the awards
    expect(e.apply(HOST, { type: 'start' }, t)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    for (let i = 1; i < n; i++) e.apply(HOST, { type: 'next' }, t);
    expect(view().phase).toBe('over');
  });

  it('counts robberies, bomb holds and explosions', () => {
    const [a, b] = game({ rounds: ['steal', 'bomb'], questionsPerRound: { steal: 1, bomb: 1 }, fuseMs: 30_000 });
    wait(T.intro);
    // give Brid something to lose first: Aoife steals from her
    e.data.players.find((p) => p.id === b)!.score = 1000;
    t += 500;
    answer(a, right());
    wait(e.data.deadline! - t); // question closes -> steal
    expect(view().phase).toBe('steal');
    e.apply({ role: 'play', playerId: a }, { type: 'steal', targetId: b }, t);
    expect(e.data.stats![a]).toMatchObject({ stole: 300, robberies: 1 });
    expect(e.data.stats![b]).toMatchObject({ lost: 300, robbed: 1 });
    // to the bomb round
    for (let g = 0; g < 10 && view().phase !== 'question'; g++) wait(e.data.deadline! - t);
    const holder = view().bomb!.holderId;
    expect(e.data.stats![holder].bombHeld).toBe(1);
    // nobody answers: it goes off
    for (let g = 0; g < 50 && view().phase !== 'explode'; g++) wait(Math.max(1, (e.nextWake() ?? t + 1) - t));
    expect(view().phase).toBe('explode');
    const victim = view().results!.explosion!.playerId;
    expect(e.data.stats![victim].explosions).toBe(1);
  });

  it('rooms saved before the awards carry on, and awards: false goes straight to the end', () => {
    const [a] = game({ rounds: ['fastest'], questionsPerRound: { fastest: 1 }, awards: false });
    wait(T.intro);
    answer(a, right());
    toPhase('scores');
    wait(e.data.deadline! - t);
    expect(view().phase).toBe('over');
    // an older room: no stats object at all
    game({ rounds: ['fastest'], questionsPerRound: { fastest: 1 } });
    const old = JSON.parse(JSON.stringify(e.data));
    delete old.stats;
    delete old.config.awards;
    e = Engine.restore(old, QUESTIONS);
    toPhase('scores');
    wait(e.data.deadline! - t);
    // nobody answered anything: no award is earned, straight to the winner
    expect(view().phase).toBe('over');
  });
});

// ---------------------------------------------------------------- screens and Timmy

const NOW = 1_800_000_000_000;
const players: PlayerView[] = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 2200, connected: true, character: 'granny' },
  { id: 'p2', name: 'Seán <b>', avatar: 'fox', score: 800, connected: true, character: 'gull' },
  { id: 'p3', name: 'Niamh', avatar: 'puffin', score: 300, connected: true, character: 'cow' },
];
const AW: Award[] = [
  { id: 'spoon', playerId: 'p3', value: 0 },
  { id: 'robbed', playerId: 'p2', value: 600, detail: 2 },
  { id: 'fastest', playerId: 'p1', value: 1240 },
];
const standings = players.map((p, i) => ({ playerId: p.id, score: p.score, rank: i + 1 }));
const R = { index: 4, kind: 'final' as const, name: ROUND_NAMES.final, total: 5, questionNumber: 6, questionCount: 6 };
const st = (o: Partial<StateMsg> = {}): StateMsg => ({ type: 'state', phase: 'awards', round: R, players, now: NOW, award: 1, results: { perPlayer: [], standings, awards: AW }, ...o });
const ctx = (o: Partial<RenderCtx> = {}): RenderCtx => ({ role: 'host', joinUrl: 'x', now: NOW, line: null, buzzing: [], settings: DEFAULT_SETTINGS, ...o });

describe('the TV: award cards', () => {
  it('draws the card on screen: its title, the winner (escaped), their character in the pose, the stat and the prize', () => {
    const html = renderScreen(st(), ctx());
    expect(html).toContain('data-phase="awards"');
    expect(html).toContain('class="aw-card aw-robbed prize-rosette"');
    expect(html).toContain('Most Robbed');
    expect(html).toContain('Seán &lt;b&gt;');
    expect(html).toContain('Lost 600 points to robbers, twice');
    expect(html).toMatch(/class="cast cast-gull st-wrong aw-cast"/);
    expect(html).toContain('pz-rosette');
    // the progress dots: one done, one on, one to come
    expect(html).toMatch(/<span class="aw-dots"[^>]*><i class="done"><\/i><i class="on"><\/i><i class=""><\/i><\/span>/);
    // the card's winner also celebrates on their podium
    expect(podiumState(players[1], st(), { now: NOW, buzzing: [] })).toBe('correct');
    expect(podiumState(players[0], st(), { now: NOW, buzzing: [] })).toBe('idle');
  });

  it('the first card waits for the title; the spoon is a wooden spoon; children see the gentle names', () => {
    const first = renderScreen(st({ award: 0 }), ctx());
    expect(first).toContain('class="awards aw-first"');
    expect(first).toContain('pz-spoon');
    expect(first).toContain('The Wooden Spoon');
    const child = renderScreen(st({ settings: { pubMode: false, voice: true, level: 'child', pace: 'relaxed' } }), ctx());
    expect(child).toContain('Most Generous');
    expect(child).not.toContain('Most Robbed');
  });

  it('every award renders a card in its pose', () => {
    for (const id of ALL_IDS) {
      const a: Award = { id, playerId: 'p1', value: 2, detail: 4 };
      const html = renderScreen(st({ award: 0, results: { perPlayer: [], standings, awards: [a] } }), ctx());
      expect(html, id).toContain(`aw-${id}`);
      expect(html, id).toContain(`st-${awardInfo(a, 'adult').pose} aw-cast`);
    }
  });

  it('Timmy hands out each card with its own line kind, and the crowd reacts', () => {
    const scores = st({ phase: 'scores', award: undefined, results: { perPlayer: [], standings } });
    const m = momentsFor(scores, st({ award: 0 })).find((x) => x.line)!;
    expect(m.line).toMatchObject({ kind: 'award', award: 'spoon', vars: { name: 'Niamh' } });
    const m2 = momentsFor(st({ award: 0 }), st({ award: 1 })).find((x) => x.line)!;
    expect(m2.line).toMatchObject({ kind: 'award', award: 'robbed' });
    expect(m2.sfx).toBe('steal');
    // the same card again (a redraw): nothing new
    expect(momentsFor(st(), st())).toEqual([]);
    const pieces = setPiecesFor(scores, st({ award: 0 }));
    expect(pieces).toEqual([{ kind: 'card', text: 'Awards!', style: 'ready' }, { kind: 'crowd', mood: 'ovation' }, { kind: 'confetti', big: false }]);
    expect(setPiecesFor(st({ award: 0 }), st({ award: 1 }))).toEqual([{ kind: 'crowd', mood: 'gasp' }]);
  });

  it('award lines are picked by their award', () => {
    const lines = normaliseScript([
      { id: 'award-fastest-family-01', kind: 'award', tone: 'family', award: 'fastest', text: 'Fast, {name}!', audio: 'a.ogg', durationMs: 2000 },
      { id: 'award-spoon-family-01', kind: 'award', tone: 'family', award: 'spoon', text: 'Spoon, {name}!', audio: 'b.ogg', durationMs: 2000 },
    ]);
    const p = new LinePicker(lines, () => 0);
    expect(p.pick('award', { pubMode: false, award: 'spoon', vars: { name: 'Niamh' } })?.text).toBe('Spoon, Niamh!');
    expect(p.pick('award', { pubMode: false, award: 'spoon', vars: { name: 'Niamh' } })).toBeNull();
    expect(p.peek('award', { pubMode: false, award: 'fastest' })?.id).toBe('award-fastest-family-01');
  });

  it('the voiced lines cover every award (family tone, name-free speech, short enough for a card)', () => {
    const script = JSON.parse(readFileSync('content/host/script.json', 'utf8')) as { lines: { kind: string; award?: string; tone: string; speech: string; durationMs: number }[] };
    const aw = script.lines.filter((l) => l.kind === 'award');
    for (const id of ALL_IDS) expect(aw.filter((l) => l.award === id).length, id).toBeGreaterThanOrEqual(2);
    for (const l of aw) {
      expect(l.tone).toBe('family');
      expect(l.speech).not.toMatch(/[{}]/);
      expect(l.durationMs).toBeLessThan(AWARD_MS.normal);
    }
  });
});

describe('the phones: your award', () => {
  it('shows the card on the TV; yours big, with your pose', () => {
    expect(screenFor(st(), 'p2')).toMatchObject({ screen: 'award', title: 'Most Robbed', mine: true, pose: 'wrong', index: 1, count: 3 });
    expect(screenFor(st(), 'p1')).toMatchObject({ screen: 'award', title: 'Most Robbed', name: 'Seán <b>', mine: false });
    expect(screenFor(st({ paused: { since: NOW } }), 'p1')).toEqual({ screen: 'paused' });
  });

  it('the end screen lists the awards you won', () => {
    const over = st({ phase: 'over', award: undefined });
    expect(screenFor(over, 'p1')).toMatchObject({ screen: 'scores', over: true, awards: ['Fastest Finger'] });
    expect(screenFor(st({ phase: 'over', award: undefined, results: { perPlayer: [], standings } }), 'p1')).not.toHaveProperty('awards');
  });
});
