import { beforeEach, describe, expect, it } from 'vitest';
import { Engine, BOMB_PASS_HOLD_MS, BOMB_WRONG_MS, HISTORY_MAX, DEFAULT_TIMING, MIN_DWELL_MS, PACE_TIMING, SCORING, VOICE_TIMING, type CreateOptions } from '../worker/engine';
import type { Question } from '../src/shared/content';
import type { ChoiceIndex, RoundKind, StateMsg } from '../src/shared/protocol';
import { ROUND_ORDER, roundsFor } from '../src/shared/protocol';
import fixture from './fixtures/questions.json';

const QUESTIONS = fixture as Question[];
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
/** Phase lengths with the voice on (the default): the talked-over phases are longer. */
const T = { ...DEFAULT_TIMING, ...VOICE_TIMING };
const HOST = { role: 'host' } as const;
const as = (playerId: string) => ({ role: 'play', playerId }) as const;

let t = 1_000_000;
let e: Engine;

function make(cfg: CreateOptions = {}) {
  // the existing rules are written at the normal pace (pace tests below set their own)
  // the rules tests go straight from the last scoreboard to the end (the awards have their own tests: awards.test.ts)
  return Engine.create(QUESTIONS, { seed: 7, now: t, awards: false, ...cfg, settings: { pace: 'normal', ...cfg.settings } });
}
function view(pid?: string): StateMsg {
  return e.view(t, pid);
}
function join(name: string, avatar = 'fox') {
  const r = e.join(name, avatar, t);
  if (!r.ok) throw new Error(r.error.code);
  return r.playerId;
}
/** The rules tests step straight over the breather between questions (the pace tests turn this off). */
let skipReady = true;
/** Move the clock and let the engine fire every due timer. */
function wait(ms: number) {
  t += ms;
  e.tick(t);
  if (skipReady && e.data.phase === 'ready') {
    t = e.data.deadline!;
    e.tick(t);
  }
}
function right(): ChoiceIndex {
  return byId.get(view().question!.id)!.answer;
}
function wrong(): ChoiceIndex {
  return ((right() + 1) % 4) as ChoiceIndex;
}
function answer(pid: string, choice: ChoiceIndex) {
  return e.apply(as(pid), { type: 'answer', questionId: view().question!.id, choice }, t);
}
function score(pid: string) {
  return view().players.find((p) => p.id === pid)!.score;
}
/** Start a game with only the given round and get to its first question. */
function startRound(kind: RoundKind, players: string[], cfg: CreateOptions = {}) {
  e = make({ rounds: [kind], ...cfg });
  const ids = players.map((n) => join(n));
  expect(e.apply(HOST, { type: 'start' }, t).ok).toBe(true);
  expect(view().phase).toBe('intro');
  wait(T.intro);
  return ids;
}

beforeEach(() => {
  t = 1_000_000;
  skipReady = true;
  e = make();
});

describe('joining', () => {
  it('gives each player an id and a rejoin token', () => {
    const r = e.join('  Aoife  ', 'hare', t);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.token).toMatch(/^[0-9a-f]{32}$/);
    expect(view().players).toEqual([{ id: r.playerId, name: 'Aoife', avatar: 'hare', score: 0, connected: true, character: 'hare' }]);
  });

  it('rejects bad names and avatars, de-duplicates names', () => {
    expect(e.join('   ', 'fox', t)).toMatchObject({ ok: false, error: { code: 'bad_name' } });
    expect(e.join('Seán', 'unicorn', t)).toMatchObject({ ok: false, error: { code: 'bad_avatar' } });
    join('Seán');
    join('seán');
    expect(view().players.map((p) => p.name)).toEqual(['Seán', 'seán 2']);
    join('A very long name indeed, far too long');
    expect(view().players[2].name.length).toBeLessThanOrEqual(16);
  });

  it('caps the room at 8 players', () => {
    for (let i = 0; i < 8; i++) join('P' + i);
    expect(e.join('Ninth', 'fox', t)).toMatchObject({ ok: false, error: { code: 'room_full' } });
  });

  it('rejoins with the token only', () => {
    const r = e.join('Niamh', 'seal', t);
    if (!r.ok) throw new Error();
    e.setConnected(r.playerId, false, t);
    expect(view().players[0].connected).toBe(false);
    expect(e.rejoin(r.playerId, 'nope', t)).toMatchObject({ ok: false, error: { code: 'bad_token' } });
    expect(e.rejoin('p99', r.token, t)).toMatchObject({ ok: false, error: { code: 'bad_token' } });
    expect(e.rejoin(r.playerId, r.token, t)).toMatchObject({ ok: true });
    expect(view().players[0].connected).toBe(true);
  });

  it('allows late joining mid-game with zero points', () => {
    const [a] = startRound('fastest', ['A']);
    answer(a, right());
    const late = join('Late');
    expect(score(late)).toBe(0);
    expect(view().phase).toBe('reveal');
  });
});

describe('host control', () => {
  it('only the host may start, next and change settings', () => {
    const a = join('A');
    for (const msg of [{ type: 'start' }, { type: 'next' }, { type: 'settings', pubMode: true, voice: false }] as const)
      expect(e.apply(as(a), msg, t)).toMatchObject({ ok: false, error: { code: 'not_host' } });
  });

  it('needs a player to start', () => {
    expect(e.apply(HOST, { type: 'start' }, t)).toMatchObject({ ok: false, error: { code: 'not_enough_players' } });
  });

  it('next skips the intro and ends a live question', () => {
    e = make({ rounds: ['fastest'] });
    join('A');
    e.apply(HOST, { type: 'start' }, t);
    e.apply(HOST, { type: 'next' }, t);
    expect(view().phase).toBe('question');
    e.apply(HOST, { type: 'next' }, t);
    expect(view().phase).toBe('reveal');
    expect(view().results!.perPlayer[0]).toMatchObject({ choice: null, correct: false, delta: 0 });
  });

  it('settings are stored and shown', () => {
    e.apply(HOST, { type: 'settings', pubMode: true, voice: false }, t);
    expect(view().settings).toEqual({ pubMode: true, voice: false, level: 'adult', pace: 'normal' });
  });
});

describe('buzz', () => {
  it('returns a buzz event to broadcast', () => {
    const a = join('A');
    expect(e.apply(as(a), { type: 'buzz' }, t)).toMatchObject({ ok: true, events: [{ type: 'buzz', playerId: a }] });
  });
});

describe('question flow', () => {
  it('hides the answer while live and reveals it after', () => {
    const [a] = startRound('fastest', ['A', 'B']);
    const v = view(a);
    expect(v.phase).toBe('question');
    expect(v.question!.answer).toBeUndefined();
    expect(v.deadline).toBe(t + T.fastest);
    expect(v.round).toMatchObject({ index: 0, kind: 'fastest', questionNumber: 1, total: 1 });
    wait(T.fastest);
    expect(view().phase).toBe('reveal');
    expect(view().question!.answer).toBe(right());
  });

  it('refuses double answers, stale ids and answers outside a question', () => {
    const [a] = startRound('fastest', ['A', 'B']);
    expect(answer(a, 0).ok).toBe(true);
    expect(answer(a, 1)).toMatchObject({ ok: false, error: { code: 'already_answered' } });
    expect(view(a).you).toEqual({ id: a, choice: 0 });
    expect(view().answered).toEqual([a]);
    expect(e.apply(as('p2'), { type: 'answer', questionId: 'old', choice: 0 }, t)).toMatchObject({ ok: false, error: { code: 'stale_question' } });
    wait(T.fastest);
    expect(answer(a, 0)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
  });

  it('closes early once every connected player has answered', () => {
    const [a, b, c] = startRound('fastest', ['A', 'B', 'C']);
    e.setConnected(c, false, t);
    answer(a, 0);
    expect(view().phase).toBe('question');
    answer(b, 1);
    expect(view().phase).toBe('reveal');
  });

  it('plays all questions of a round then shows scores, then the next round, then the end', () => {
    e = make({ rounds: ['fastest', 'countdown'], questionsPerRound: { fastest: 2, countdown: 1 } });
    join('A');
    e.apply(HOST, { type: 'start' }, t);
    wait(T.intro);
    const seen = new Set<string>();
    for (let i = 1; i <= 2; i++) {
      expect(view().round!.questionNumber).toBe(i);
      seen.add(view().question!.id);
      wait(T.fastest);
      wait(T.reveal);
    }
    expect(seen.size).toBe(2);
    expect(view().phase).toBe('scores');
    expect(view().results!.standings).toHaveLength(1);
    wait(T.scores);
    expect(view()).toMatchObject({ phase: 'intro', round: { index: 1, kind: 'countdown' } });
    wait(T.intro);
    wait(T.countdown);
    wait(T.reveal);
    wait(T.scores);
    expect(view().phase).toBe('over');
  });

  it('never repeats a question within a game', () => {
    e = make({ questionsPerRound: { fastest: 8, steal: 6, bomb: 1, countdown: 8, final: 6 }, rounds: ['fastest', 'steal', 'countdown', 'final'] });
    join('A');
    e.apply(HOST, { type: 'start' }, t);
    const ids: string[] = [];
    for (let guard = 0; guard < 500 && view().phase !== 'over'; guard++) {
      const v = view();
      if (v.phase === 'question' && ids[ids.length - 1] !== v.question!.id) ids.push(v.question!.id);
      e.apply(HOST, { type: 'next' }, t);
    }
    expect(view().phase).toBe('over');
    expect(ids).toHaveLength(28);
    expect(new Set(ids).size).toBe(28);
  });
});

describe('round 1: fastest finger', () => {
  it('scores base points plus a speed bonus that shrinks with time', () => {
    const [a, b, c] = startRound('fastest', ['A', 'B', 'C']);
    answer(a, right()); // instant
    t += T.fastest / 2;
    answer(b, right()); // half time
    answer(c, wrong());
    expect(view().phase).toBe('reveal');
    expect(score(a)).toBe(SCORING.fastest.base + SCORING.fastest.bonus);
    expect(score(b)).toBe(SCORING.fastest.base + SCORING.fastest.bonus / 2);
    expect(score(c)).toBe(0);
    const r = view().results!;
    expect(r.perPlayer.find((p) => p.playerId === b)).toMatchObject({ correct: true, ms: T.fastest / 2 });
  });
});

describe('round 2: point steal', () => {
  it('the fastest correct player steals from a chosen target', () => {
    const [a, b, c] = startRound('steal', ['A', 'B', 'C'], { questionsPerRound: { steal: 2 } });
    // Q1: everyone right, so everyone has points; B is fastest.
    answer(b, right());
    t += 100;
    answer(a, right());
    answer(c, right());
    expect(view().phase).toBe('steal');
    expect(view().stealerId).toBe(b);
    expect(view().question!.answer).toBe(right());
    expect(e.apply(as(a), { type: 'steal', targetId: c }, t)).toMatchObject({ ok: false, error: { code: 'not_your_turn' } });
    expect(e.apply(as(b), { type: 'steal', targetId: b }, t)).toMatchObject({ ok: false, error: { code: 'bad_target' } });
    expect(e.apply(as(b), { type: 'steal', targetId: c }, t).ok).toBe(true);
    const gain = SCORING.steal.correct;
    expect(score(b)).toBe(gain + SCORING.steal.amount);
    expect(score(c)).toBe(gain - SCORING.steal.amount);
    expect(view().phase).toBe('reveal');
    expect(view().results!.steal).toEqual({ stealerId: b, targetId: c, amount: SCORING.steal.amount });
  });

  it('cannot steal more than the target has, nor from someone on zero', () => {
    const [a, b] = startRound('steal', ['A', 'B'], { questionsPerRound: { steal: 1 } });
    answer(a, right());
    answer(b, wrong());
    // B has 0 points: nobody to rob, so no steal phase.
    expect(view().phase).toBe('reveal');
    expect(view().results!.steal).toBeUndefined();
  });

  it('caps the steal at the target score', () => {
    const [a, b] = startRound('steal', ['A', 'B'], { questionsPerRound: { steal: 2 } });
    answer(a, right());
    answer(b, right());
    expect(view().phase).toBe('steal');
    // Simulate a target with few points via the countdown penalty path: use a timeout instead.
    wait(T.stealPick); // no pick: no steal
    expect(view().results!.steal).toEqual({ stealerId: a, targetId: null, amount: 0 });
    expect(score(a)).toBe(SCORING.steal.correct);
    expect(score(b)).toBe(SCORING.steal.correct);
    // Cap: target B has 500; steal amount 300 < 500, so check the min() via a custom scoring amount.
    e = make({ rounds: ['steal'], questionsPerRound: { steal: 1 }, scoring: { steal: { correct: 200, amount: 300 } } });
    const x = join('X');
    const y = join('Y');
    e.apply(HOST, { type: 'start' }, t);
    wait(T.intro);
    answer(x, right());
    answer(y, right());
    e.apply(as(x), { type: 'steal', targetId: y }, t);
    expect(score(x)).toBe(400);
    expect(score(y)).toBe(0);
  });
});

describe('round 3: pass the bomb', () => {
  it('only the holder answers; right answer lets them pass it on', () => {
    const [a, b, c] = startRound('bomb', ['A', 'B', 'C'], { fuseMs: 60_000 });
    const holder = view().bomb!.holderId;
    expect(view().bomb!.bombNumber).toBe(1);
    const other = [a, b, c].find((p) => p !== holder)!;
    expect(answer(other, right())).toMatchObject({ ok: false, error: { code: 'not_your_turn' } });
    expect(answer(holder, right()).ok).toBe(true);
    expect(score(holder)).toBe(SCORING.bomb.correct);
    expect(view().phase).toBe('pass');
    expect(e.apply(as(holder), { type: 'pass', targetId: holder }, t)).toMatchObject({ ok: false, error: { code: 'bad_target' } });
    expect(e.apply(as(holder), { type: 'pass', targetId: other }, t).ok).toBe(true);
    expect(view()).toMatchObject({ phase: 'question', bomb: { holderId: other } });
  });

  it('a wrong answer keeps the bomb, shows the right answer for a moment, then brings a new question', () => {
    startRound('bomb', ['A', 'B'], { fuseMs: 60_000 });
    const holder = view().bomb!.holderId;
    const q1 = view().question!.id;
    const choice = wrong();
    answer(holder, choice);
    // the flash: the question that was missed, with its answer and the holder's pick, bomb still held
    expect(view()).toMatchObject({ phase: 'reveal', bomb: { holderId: holder }, deadline: t + BOMB_WRONG_MS.voice });
    expect(view().question).toMatchObject({ id: q1, answer: byId.get(q1)!.answer });
    expect(view().results!.perPlayer).toEqual([expect.objectContaining({ playerId: holder, correct: false, choice })]);
    // the phones see it too (it is over), but the holder alone answers: nobody can act on it
    expect(view(holder).question!.answer).toBe(byId.get(q1)!.answer);
    wait(BOMB_WRONG_MS.voice);
    expect(view()).toMatchObject({ phase: 'question', bomb: { holderId: holder } });
    expect(view().question!.id).not.toBe(q1);
    expect(view().question!.answer).toBeUndefined();
    expect(view().results!.perPlayer).toEqual([expect.objectContaining({ playerId: holder, correct: false })]);
    // timing out also keeps it, after the same flash
    const q2 = view().question!.id;
    wait(T.bomb);
    expect(view()).toMatchObject({ phase: 'reveal', question: { id: q2 } });
    expect(view().results!.perPlayer).toEqual([expect.objectContaining({ playerId: holder, choice: null })]);
    wait(BOMB_WRONG_MS.voice);
    expect(view().bomb!.holderId).toBe(holder);
    expect(view().question!.id).not.toBe(q2);
  });

  it('the fuse does not burn during the right-answer flash; the host skip goes straight on', () => {
    startRound('bomb', ['A', 'B'], { fuseMs: 20_000 });
    const holder = view().bomb!.holderId;
    t += 4_000;
    answer(holder, wrong());
    // 16 s of fuse left, frozen through the flash
    expect(e.nextWake()).toBe(t + BOMB_WRONG_MS.voice);
    wait(BOMB_WRONG_MS.voice);
    expect(view().phase).toBe('question');
    expect(e.data.bomb!.fuseAt).toBe(t + 16_000);
    // Next during the flash: the retry opens at once and the fuse keeps only what it really had
    t += 1_000;
    answer(holder, wrong());
    t += 500;
    expect(e.apply(HOST, { type: 'next' }, t).ok).toBe(true);
    expect(view().phase).toBe('question');
    expect(e.data.bomb!.fuseAt).toBe(t + 15_000);
    // Next on a live bomb question skips the flash (it counts as a miss: same holder, new question)
    const q = view().question!.id;
    expect(e.apply(HOST, { type: 'next' }, t).ok).toBe(true);
    expect(view()).toMatchObject({ phase: 'question', bomb: { holderId: holder } });
    expect(view().question!.id).not.toBe(q);
  });

  it('when the bomb goes off mid-question the blast shows that question\'s answer', () => {
    startRound('bomb', ['A', 'B'], { fuseMs: 5_000, questionsPerRound: { bomb: 2 } });
    const q = view().question!.id;
    wait(5_000);
    expect(view()).toMatchObject({ phase: 'explode', question: { id: q, answer: byId.get(q)!.answer }, results: { questionId: q, answer: byId.get(q)!.answer } });
    // going off in the pass phase (the question was answered right): nothing to show
    wait(view().deadline! - t);
    const h = view().bomb!.holderId;
    t += 4_000;
    answer(h, right());
    expect(view().phase).toBe('pass');
    wait(1_000);
    expect(view().phase).toBe('explode');
    expect(view().question).toBeUndefined();
    expect(view().results!.questionId).toBeUndefined();
  });

  it('a pass timeout hands the bomb to someone else', () => {
    startRound('bomb', ['A', 'B'], { fuseMs: 60_000 });
    const holder = view().bomb!.holderId;
    answer(holder, right());
    wait(T.pass);
    expect(view().phase).toBe('question');
    expect(view().bomb!.holderId).not.toBe(holder);
  });

  it('the fuse is secret and the holder loses points when it goes off', () => {
    const [a, b] = startRound('bomb', ['A', 'B'], { fuseMs: 25_000, questionsPerRound: { bomb: 2 } });
    // earn some points first: A and B each answer right once
    let holder = view().bomb!.holderId;
    answer(holder, right());
    const next = holder === a ? b : a;
    e.apply(as(holder), { type: 'pass', targetId: next }, t);
    answer(next, right());
    e.apply(as(next), { type: 'pass', targetId: holder }, t);
    holder = view().bomb!.holderId;
    expect(JSON.stringify(view())).not.toContain('fuse');
    const before = score(holder);
    for (let i = 0; i < 400 && view().phase !== 'explode'; i++) wait(250);
    expect(view().phase).toBe('explode');
    expect(view().results!.explosion).toEqual({ playerId: holder, delta: -Math.min(before, SCORING.bomb.explode) });
    expect(score(holder)).toBe(Math.max(0, before - SCORING.bomb.explode));
    wait(T.explode);
    // second bomb starts with the next player
    expect(view()).toMatchObject({ phase: 'question', bomb: { bombNumber: 2 } });
    expect(view().round!.questionNumber).toBe(2);
    for (let i = 0; i < 400 && view().phase !== 'explode'; i++) wait(250);
    wait(T.explode);
    expect(view().phase).toBe('scores');
  });

  it('works with one player (nobody to pass to)', () => {
    const [a] = startRound('bomb', ['Solo'], { fuseMs: 60_000 });
    answer(a, right());
    expect(view()).toMatchObject({ phase: 'question', bomb: { holderId: a } });
  });
});

describe('round 4: countdown', () => {
  it('points drain while you think; wrong answers cost points but never below zero', () => {
    const [a, b, c] = startRound('countdown', ['A', 'B', 'C'], { questionsPerRound: { countdown: 2 } });
    const { max, min } = SCORING.countdown;
    expect(view().value).toEqual({ max, min, startedAt: t });
    answer(a, right());
    t += T.countdown / 2;
    answer(b, right());
    answer(c, wrong());
    expect(score(a)).toBe(max);
    expect(score(b)).toBe(Math.round(min + (max - min) / 2));
    expect(score(c)).toBe(0);
    wait(T.reveal);
    answer(a, wrong());
    answer(b, wrong());
    answer(c, wrong());
    expect(score(a)).toBe(max - SCORING.countdown.wrong);
    expect(view().results!.perPlayer.find((p) => p.playerId === c)!.delta).toBe(0);
  });
});

describe('round 5: the final', () => {
  it('splits the pot between everyone who gets it right; an unwon pot rolls over', () => {
    const [a, b, c] = startRound('final', ['A', 'B', 'C'], { questionsPerRound: { final: 3 } });
    const pot = SCORING.final.potPerPlayer * 3;
    expect(view().pot).toBe(pot);
    answer(a, right());
    answer(b, right());
    answer(c, wrong());
    expect(score(a)).toBe(pot / 2);
    expect(score(c)).toBe(0);
    expect(view().results!.pot).toEqual({ amount: pot, share: pot / 2, winners: [a, b], rollover: 0 });
    wait(T.reveal);
    for (const p of [a, b, c]) answer(p, wrong());
    expect(view().results!.pot).toMatchObject({ share: 0, winners: [], rollover: pot });
    wait(T.reveal);
    expect(view().pot).toBe(pot * 2);
    answer(c, right());
    wait(T.final);
    expect(score(c)).toBe(pot * 2);
  });
});

describe('end of game', () => {
  it('ranks players with ties sharing a rank, and start plays again from zero', () => {
    const [a, b, c] = startRound('fastest', ['A', 'B', 'C'], { questionsPerRound: { fastest: 1 } });
    answer(a, right());
    answer(b, right());
    answer(c, wrong());
    wait(T.reveal);
    wait(T.scores);
    expect(view().phase).toBe('over');
    const s = view().results!.standings!;
    expect(s.map((x) => x.rank)).toEqual([1, 1, 3]);
    expect(s[2].playerId).toBe(c);
    e.apply(HOST, { type: 'start' }, t);
    expect(view().phase).toBe('intro');
    expect(view().players.every((p) => p.score === 0)).toBe(true);
  });

  it('a default game has six rounds in order (the picture round before the final) with the spec names', () => {
    join('A');
    e.apply(HOST, { type: 'start' }, t);
    const kinds: string[] = [];
    for (let guard = 0; guard < 2000 && view().phase !== 'over'; guard++) {
      const v = view();
      if (v.phase === 'intro') kinds.push(v.round!.kind);
      e.apply(HOST, { type: 'next' }, t);
      if (v.phase === 'question' && v.round!.kind === 'bomb') wait(T.bomb);
    }
    expect(kinds).toEqual(['fastest', 'steal', 'bomb', 'countdown', 'picture', 'final']);
  });

  it("the TV's rounds setting picks the start of the order with the final last, between games only", () => {
    expect(roundsFor(6)).toEqual([...ROUND_ORDER]);
    expect(roundsFor(3)).toEqual(['fastest', 'steal', 'final']);
    expect(roundsFor(1)).toEqual(['fastest']);
    join('A');
    e.apply(HOST, { type: 'settings', pubMode: false, voice: true, rounds: 3 }, t);
    expect(e.data.config.rounds).toEqual(['fastest', 'steal', 'final']);
    e.apply(HOST, { type: 'start' }, t);
    expect(view().round!.total).toBe(3);
    // mid-game it is kept for later: the running game is not changed
    e.apply(HOST, { type: 'settings', pubMode: false, voice: true, rounds: 6 }, t);
    expect(e.data.config.rounds).toEqual(['fastest', 'steal', 'final']);
  });
});

describe('pub mode', () => {
  it('pub-tone questions only appear when the host turns pub mode on', () => {
    const tones = (pub: boolean) => {
      e = make({ rounds: ['fastest'], questionsPerRound: { fastest: 40 }, seed: 3 });
      join('A');
      e.apply(HOST, { type: 'settings', pubMode: pub, voice: true }, t);
      e.apply(HOST, { type: 'start' }, t);
      const seen = new Set<string>();
      for (let guard = 0; guard < 300 && view().phase !== 'over'; guard++) {
        if (view().phase === 'question') seen.add(byId.get(view().question!.id)!.tone);
        e.apply(HOST, { type: 'next' }, t);
      }
      return seen;
    };
    expect(tones(false)).toEqual(new Set(['family']));
    expect(tones(true).has('pub')).toBe(true);
  });
});

describe('persistence', () => {
  it('restores from JSON and carries on identically', () => {
    const [a, b] = startRound('bomb', ['A', 'B'], { fuseMs: 30_000 });
    const copy = Engine.restore(JSON.parse(JSON.stringify(e.data)), QUESTIONS);
    for (const g of [e, copy]) {
      const h = g.view(t).bomb!.holderId;
      const q = byId.get(g.view(t).question!.id)!;
      g.apply(as(h), { type: 'answer', questionId: q.id, choice: q.answer }, t);
      g.apply(as(h), { type: 'pass', targetId: h === a ? b : a }, t);
      g.tick(t + 40_000);
    }
    expect(copy.view(t + 40_000)).toEqual(e.view(t + 40_000));
  });

  it('reports when it next needs waking', () => {
    expect(e.nextWake()).toBeNull();
    startRound('fastest', ['A']);
    expect(e.nextWake()).toBe(t + T.fastest);
  });
});

// ------------------------------------------------------------------ levels and read-aloud (docs/levels.md)

const levelQ = (level: 'child' | 'teen', i: number): Question => ({
  id: `${level}-animals-${String(i + 1).padStart(3, '0')}`,
  category: 'animals',
  difficulty: ((i % 4) + 1) as Question['difficulty'],
  tone: 'family',
  question: `${level} question ${i}?`,
  choices: ['Cow', 'Dog', 'Duck', 'Sheep'],
  answer: (i % 4) as Question['answer'],
  source: 'https://example.org/',
  checked: true,
  level,
  ...(level === 'child' ? { emoji: ['🐄', '🐕', '🦆', '🐑'] as [string, string, string, string] } : {}),
});
const LEVEL_QS = (['child', 'teen'] as const).flatMap((l) => Array.from({ length: 40 }, (_, i) => levelQ(l, i)));
for (const q of LEVEL_QS) byId.set(q.id, q);
const BANK = [...QUESTIONS, ...LEVEL_QS];
const READ_MS = 2_000;
const READ_BANK = BANK.map((q) => ({ ...q, readMs: READ_MS }));
const levelOf = (id: string) => byId.get(id)!.level ?? 'adult';

/** Like startRound, on the bank with level questions, with the level (and voice) set in the lobby. */
function startLevel(kind: RoundKind, players: string[], level: 'child' | 'teen' | 'adult', cfg: CreateOptions = {}, bank: Question[] = BANK) {
  e = Engine.create(bank, { seed: 7, now: t, rounds: [kind], ...cfg, settings: { pace: 'normal', ...cfg.settings } });
  const ids = players.map((n) => join(n));
  expect(e.apply(HOST, { type: 'settings', pubMode: false, voice: true, level, ...cfg.settings }, t).ok).toBe(true);
  expect(e.apply(HOST, { type: 'start' }, t).ok).toBe(true);
  const intro = cfg.settings?.voice === false ? DEFAULT_TIMING.intro : T.intro;
  expect(view().deadline).toBe(t + intro); // the intro is never stretched for the level
  wait(intro);
  return ids;
}

describe('voice timing', () => {
  /** Lengths of intro, reveal, explode and scores in a one-player game, fastest + bomb rounds. */
  const phases = (cfg: CreateOptions) => {
    e = make({ rounds: ['fastest', 'bomb'], questionsPerRound: { fastest: 1, bomb: 1 }, fuseMs: 60_000, ...cfg });
    join('A');
    const out: Record<string, number> = {};
    e.apply(HOST, { type: 'start' }, t);
    for (let guard = 0; guard < 200 && view().phase !== 'over'; guard++) {
      const { phase, deadline } = view();
      if (['intro', 'reveal', 'explode', 'scores'].includes(phase) && !(phase in out)) out[phase] = deadline! - t;
      wait(deadline! - t); // questions and passes time out; the fuse goes off in the end
    }
    return out;
  };

  it('with the voice on the talked-over phases run VOICE_TIMING; with it off, DEFAULT_TIMING', () => {
    expect(phases({})).toEqual(VOICE_TIMING);
    expect(phases({ settings: { voice: false } })).toEqual({ intro: DEFAULT_TIMING.intro, reveal: DEFAULT_TIMING.reveal, explode: DEFAULT_TIMING.explode, scores: DEFAULT_TIMING.scores });
    for (const k of Object.keys(VOICE_TIMING) as (keyof typeof VOICE_TIMING)[]) expect(VOICE_TIMING[k]).toBeGreaterThanOrEqual(DEFAULT_TIMING[k]);
  });

  it('timingScale scales them; a phase set in timing is not stretched', () => {
    expect(phases({ timingScale: 0.1 })).toEqual({ intro: 800, reveal: 550, explode: 450, scores: 1000 });
    expect(phases({ timing: { intro: 1234 } }).intro).toBe(1234);
  });

  it('older rooms without voiceTiming keep the plain timing', () => {
    e = make({ rounds: ['fastest'] });
    join('A');
    const data = JSON.parse(JSON.stringify(e.data));
    delete data.config.voiceTiming;
    e = Engine.restore(data, QUESTIONS);
    e.apply(HOST, { type: 'start' }, t);
    expect(view().deadline).toBe(t + DEFAULT_TIMING.intro);
  });
});

describe('levels', () => {
  it('the level defaults to adult, is set by the host and only changes between games', () => {
    e = Engine.create(BANK, { seed: 7, now: t });
    expect(view().settings).toEqual({ pubMode: false, voice: true, level: 'adult', pace: 'relaxed' });
    e.apply(HOST, { type: 'settings', pubMode: false, voice: true, level: 'child' }, t);
    expect(view().settings!.level).toBe('child');
    // a settings message without a level keeps it
    e.apply(HOST, { type: 'settings', pubMode: true, voice: false }, t);
    expect(view().settings).toEqual({ pubMode: true, voice: false, level: 'child', pace: 'relaxed' });
    const a = join('A');
    e.apply(HOST, { type: 'start' }, t);
    // mid-game the other settings change but the level stays
    expect(e.apply(HOST, { type: 'settings', pubMode: false, voice: true, level: 'teen' }, t).ok).toBe(true);
    expect(view().settings).toEqual({ pubMode: false, voice: true, level: 'child', pace: 'relaxed' });
    expect(e.apply(as(a), { type: 'settings', pubMode: false, voice: true, level: 'adult' }, t)).toMatchObject({ ok: false, error: { code: 'not_host' } });
  });

  it('each level plays only its own bank; pub mode only applies at the adult level', () => {
    const seen = (level: 'child' | 'teen' | 'adult', pubMode: boolean) => {
      e = Engine.create(BANK, { seed: 3, now: t, rounds: ['fastest'], questionsPerRound: { fastest: 30 }, settings: { pace: 'normal' } });
      join('A');
      e.apply(HOST, { type: 'settings', pubMode, voice: true, level }, t);
      e.apply(HOST, { type: 'start' }, t);
      const out = { levels: new Set<string>(), tones: new Set<string>() };
      for (let guard = 0; guard < 300 && view().phase !== 'over'; guard++) {
        const v = view();
        if (v.phase === 'question') {
          out.levels.add(levelOf(v.question!.id));
          out.tones.add(byId.get(v.question!.id)!.tone);
        }
        e.apply(HOST, { type: 'next' }, t);
      }
      return out;
    };
    expect(seen('child', true)).toEqual({ levels: new Set(['child']), tones: new Set(['family']) });
    expect(seen('teen', true)).toEqual({ levels: new Set(['teen']), tones: new Set(['family']) });
    expect(seen('adult', false)).toEqual({ levels: new Set(['adult']), tones: new Set(['family']) });
    const pub = seen('adult', true);
    expect(pub.levels).toEqual(new Set(['adult']));
    expect(pub.tones.has('pub')).toBe(true);
  });

  it('round difficulty preferences hold within the level pool', () => {
    // fastest finger prefers difficulty 1-2; the child pool has 20 of those
    startLevel('fastest', ['A'], 'child', { questionsPerRound: { fastest: 8 } });
    const diffs = new Set<number>();
    for (let guard = 0; guard < 100 && view().phase !== 'scores'; guard++) {
      if (view().phase === 'question') diffs.add(byId.get(view().question!.id)!.difficulty);
      e.apply(HOST, { type: 'next' }, t);
    }
    expect([...diffs].every((d) => d <= 2)).toBe(true);
  });

  it('a level with no questions yet falls back to the adult family bank', () => {
    startLevel('fastest', ['A'], 'teen', {}, QUESTIONS);
    const q = byId.get(view().question!.id)!;
    expect([q.level ?? 'adult', q.tone]).toEqual(['adult', 'family']);
  });

  it('answering timers stretch: child x2, teen x1.25; reveal is unchanged', () => {
    for (const [level, k] of [['child', 2], ['teen', 1.25], ['adult', 1]] as const) {
      const [a] = startLevel('fastest', ['A'], level);
      expect(view().deadline).toBe(t + T.fastest * k);
      answer(a, right());
      expect(view()).toMatchObject({ phase: 'reveal', deadline: t + T.reveal });
    }
    startLevel('countdown', ['A'], 'child');
    expect(view().deadline).toBe(t + T.countdown * 2);
    startLevel('final', ['A'], 'teen');
    expect(view().deadline).toBe(t + T.final * 1.25);
    startLevel('steal', ['A'], 'child');
    expect(view().deadline).toBe(t + T.steal * 2);
  });

  it('steal pick, bomb answer and pass times stretch too', () => {
    const [a, b] = startLevel('steal', ['A', 'B'], 'child', { questionsPerRound: { steal: 2 } });
    answer(a, right());
    answer(b, right());
    expect(view()).toMatchObject({ phase: 'steal', deadline: t + T.stealPick * 2 });

    startLevel('bomb', ['A', 'B'], 'teen', { fuseMs: 120_000 });
    expect(view().deadline).toBe(t + T.bomb * 1.25);
    answer(view().bomb!.holderId, right());
    expect(view()).toMatchObject({ phase: 'pass', deadline: t + T.pass * 1.25 });
  });

  it('sends the emoji with child questions', () => {
    startLevel('fastest', ['A'], 'child');
    expect(view().question!.emoji).toEqual(['🐄', '🐕', '🦆', '🐑']);
    startLevel('fastest', ['A'], 'adult');
    expect(view().question!.emoji).toBeUndefined();
  });

  it('restoring a game saved before levels existed plays at adult level', () => {
    startRound('fastest', ['A']);
    const old = JSON.parse(JSON.stringify(e.data));
    delete old.settings.level;
    expect(Engine.restore(old, QUESTIONS).view(t).settings!.level).toBe('adult');
  });
});

describe('read-aloud gate', () => {
  it('opens answers at readUntil; every clock runs from there', () => {
    const [a, b] = startLevel('fastest', ['A', 'B'], 'adult', {}, READ_BANK);
    const v = view(a);
    expect(v.readUntil).toBe(t + READ_MS);
    expect(v.question!.readMs).toBe(READ_MS);
    expect(v.deadline).toBe(t + READ_MS + T.fastest);
    expect(v.question!.answer).toBeUndefined();
    expect(answer(a, right())).toMatchObject({ ok: false, error: { code: 'too_early' } });
    expect(e.apply(as(b), { type: 'buzz' }, t)).toMatchObject({ ok: false, error: { code: 'too_early' } });
    t += READ_MS - 1;
    expect(answer(a, right())).toMatchObject({ ok: false, error: { code: 'too_early' } });
    t += 1;
    // the speed bonus is measured from readUntil: answering on the dot gets all of it
    expect(answer(a, right()).ok).toBe(true);
    t += T.fastest / 2;
    answer(b, right());
    expect(score(a)).toBe(SCORING.fastest.base + SCORING.fastest.bonus);
    expect(score(b)).toBe(SCORING.fastest.base + SCORING.fastest.bonus / 2);
    expect(view().results!.perPlayer.find((p) => p.playerId === b)).toMatchObject({ ms: T.fastest / 2 });
    expect(view().readUntil).toBeUndefined(); // reveal
  });

  it('a timeout comes readMs later; the reading time never counts against the player', () => {
    startLevel('fastest', ['A'], 'child', {}, READ_BANK);
    wait(READ_MS + T.fastest * 2 - 1);
    expect(view().phase).toBe('question');
    wait(1);
    expect(view().phase).toBe('reveal');
  });

  it('countdown value drains from readUntil', () => {
    const [a] = startLevel('countdown', ['A'], 'adult', {}, READ_BANK);
    expect(view().value!.startedAt).toBe(t + READ_MS);
    t += READ_MS;
    answer(a, right());
    expect(score(a)).toBe(SCORING.countdown.max);
  });

  it('the bomb fuse does not burn while the question is read', () => {
    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 5_000 }, READ_BANK);
    expect(view().readUntil).toBe(t + READ_MS);
    expect(e.nextWake()).toBe(t + READ_MS + 5_000);
    wait(READ_MS + 4_999);
    expect(view().phase).toBe('question');
    wait(1);
    expect(view().phase).toBe('explode');
  });

  it('a host skip mid-read only credits the fuse with the reading actually spent', () => {
    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 5_000 }, READ_BANK);
    const first = view().question!.id;
    t += 500;
    expect(e.apply(HOST, { type: 'next' }, t).ok).toBe(true);
    // a fresh question, read in full; 500 ms of reading was spent and none of the fuse burned
    expect(view()).toMatchObject({ phase: 'question', readUntil: t + READ_MS });
    expect(view().question!.id).not.toBe(first);
    expect(e.nextWake()).toBe(t + READ_MS + 5_000);
    wait(READ_MS + 4_999);
    expect(view().phase).toBe('question');
    wait(1);
    expect(view().phase).toBe('explode');
  });

  it('timingScale scales the read-aloud time too', () => {
    e = Engine.create(READ_BANK, { seed: 7, now: t, rounds: ['fastest'], timingScale: 0.1, settings: { pace: 'normal' } });
    join('A');
    e.apply(HOST, { type: 'start' }, t);
    wait(Math.round(T.intro * 0.1));
    expect(view()).toMatchObject({ phase: 'question', readUntil: t + READ_MS * 0.1, deadline: t + (READ_MS + T.fastest) * 0.1 });
    expect(view().question!.readMs).toBe(READ_MS * 0.1);
  });

  it('no read-aloud gate with the voice off or without audio', () => {
    const [a] = startLevel('fastest', ['A'], 'adult', { settings: { voice: false } }, READ_BANK);
    expect(view().readUntil).toBeUndefined();
    expect(view().question!.readMs).toBeUndefined();
    expect(view().deadline).toBe(t + T.fastest);
    expect(answer(a, right()).ok).toBe(true);
    startLevel('fastest', ['A'], 'adult');
    expect(view().readUntil).toBeUndefined();
  });
});

describe('bomb pass hold (voice on)', () => {
  const HOLD = BOMB_PASS_HOLD_MS;
  /** Bomb round with read-aloud on; the holder answers right on readUntil and the room is in the pass phase. */
  function toPass(cfg: CreateOptions = {}) {
    const ids = startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 5_000, ...cfg }, READ_BANK);
    t = view().readUntil ?? t;
    const holder = view().bomb!.holderId;
    expect(answer(holder, right()).ok).toBe(true);
    expect(view().phase).toBe('pass');
    return { holder, other: ids.find((p) => p !== holder)! };
  }

  it('after a pass the read starts after the hold: readUntil, the gate and the deadline all move back', () => {
    const { holder, other } = toPass();
    expect(e.apply(as(holder), { type: 'pass', targetId: other }, t).ok).toBe(true);
    const v = view(other);
    expect(v).toMatchObject({ phase: 'question', bomb: { holderId: other }, readUntil: t + HOLD + READ_MS, deadline: t + HOLD + READ_MS + T.bomb });
    // readMs is the read itself: the host starts the clip at readUntil - readMs, after the hold
    expect(v.question!.readMs).toBe(READ_MS);
    t += HOLD + READ_MS - 1;
    expect(answer(other, right())).toMatchObject({ ok: false, error: { code: 'too_early' } });
    t += 1 + 300;
    expect(answer(other, right()).ok).toBe(true);
    // answer time is measured from readUntil
    expect(view().results!.perPlayer).toEqual([expect.objectContaining({ playerId: other, correct: true, ms: 300 })]);
  });

  it('the fuse does not burn during the hold or the read', () => {
    const { holder, other } = toPass();
    // the first question was answered on readUntil, so the whole 5 s fuse is left
    e.apply(as(holder), { type: 'pass', targetId: other }, t);
    expect(e.nextWake()).toBe(t + HOLD + READ_MS + 5_000);
    wait(HOLD + READ_MS + 4_999);
    expect(view().phase).toBe('question');
    wait(1);
    expect(view()).toMatchObject({ phase: 'explode', results: { explosion: { playerId: other } } });
  });

  it('a pass timeout holds too', () => {
    const { holder } = toPass({ fuseMs: 60_000 });
    wait(T.pass);
    expect(view()).toMatchObject({ phase: 'question', readUntil: t + HOLD + READ_MS });
    expect(view().bomb!.holderId).not.toBe(holder);
  });

  it('a host skip during the hold gives the fuse back all the unspent hold and read', () => {
    const { holder, other } = toPass();
    e.apply(as(holder), { type: 'pass', targetId: other }, t);
    t += 500; // in the hold
    expect(e.apply(HOST, { type: 'next' }, t).ok).toBe(true);
    // the skipped question counts as a miss: same holder, a fresh read with no hold, and the fuse still whole
    expect(view()).toMatchObject({ phase: 'question', bomb: { holderId: other }, readUntil: t + READ_MS });
    expect(e.nextWake()).toBe(t + READ_MS + 5_000);
  });

  it('no hold on a retry after a wrong answer, on a new bomb, or with the voice off', () => {
    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 60_000 }, READ_BANK);
    expect(view().readUntil).toBe(t + READ_MS); // a new bomb
    t = view().readUntil!;
    answer(view().bomb!.holderId, wrong());
    wait(BOMB_WRONG_MS.voice); // the right-answer flash, then the retry: read at once
    expect(view().readUntil).toBe(t + READ_MS);

    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 60_000, settings: { voice: false } }, READ_BANK);
    const holder = view().bomb!.holderId;
    answer(holder, right());
    e.apply(as(holder), { type: 'pass', targetId: view().players.find((p) => p.id !== holder)!.id }, t);
    expect(view().phase).toBe('question');
    expect(view().readUntil).toBeUndefined();
    expect(view().deadline).toBe(t + T.bomb);
    // no audio for the question: nothing to hold for either
    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 60_000 });
    const h2 = view().bomb!.holderId;
    answer(h2, right());
    e.apply(as(h2), { type: 'pass', targetId: view().players.find((p) => p.id !== h2)!.id }, t);
    expect(view().readUntil).toBeUndefined();
    expect(view().deadline).toBe(t + T.bomb);
  });

  it('timingScale scales the hold', () => {
    e = Engine.create(READ_BANK, { seed: 7, now: t, rounds: ['bomb'], timingScale: 0.1, fuseMs: 60_000, settings: { pace: 'normal' } });
    const ids = ['A', 'B'].map((n) => join(n));
    e.apply(HOST, { type: 'start' }, t);
    wait(Math.round(T.intro * 0.1));
    t = view().readUntil!;
    const holder = view().bomb!.holderId;
    answer(holder, right());
    e.apply(as(holder), { type: 'pass', targetId: ids.find((p) => p !== holder)! }, t);
    expect(view().readUntil).toBe(t + (HOLD + READ_MS) * 0.1);
  });
});

describe('pace', () => {
  /** A one-round game at a pace (voice on unless cfg says otherwise), through the intro to the first question. */
  function startPace(kind: RoundKind, players: string[], pace: 'relaxed' | 'normal' | 'snappy', cfg: CreateOptions = {}, level: 'child' | 'teen' | 'adult' = 'adult') {
    skipReady = false;
    e = Engine.create(BANK, { seed: 7, now: t, rounds: [kind], ...cfg });
    const ids = players.map((n) => join(n));
    expect(e.apply(HOST, { type: 'settings', pubMode: false, voice: cfg.settings?.voice ?? true, level, pace }, t).ok).toBe(true);
    e.apply(HOST, { type: 'start' }, t);
    expect(view().deadline).toBe(t + (cfg.settings?.voice === false ? DEFAULT_TIMING.intro : T.intro)); // the intro never changes with the pace
    wait(view().deadline! - t);
    return ids;
  }

  it('new rooms default to relaxed; the host sets it between games only; a message without it keeps it', () => {
    e = Engine.create(BANK, { seed: 7, now: t });
    expect(view().settings!.pace).toBe('relaxed');
    e.apply(HOST, { type: 'settings', pubMode: false, voice: true, pace: 'snappy' }, t);
    expect(view().settings).toEqual({ pubMode: false, voice: true, level: 'adult', pace: 'snappy' });
    e.apply(HOST, { type: 'settings', pubMode: true, voice: true }, t);
    expect(view().settings!.pace).toBe('snappy');
    join('A');
    e.apply(HOST, { type: 'start' }, t);
    expect(e.apply(HOST, { type: 'settings', pubMode: false, voice: true, pace: 'relaxed' }, t).ok).toBe(true);
    expect(view().settings!.pace).toBe('snappy'); // fixed during a game
  });

  it('a room saved before the pace setting keeps the normal timing', () => {
    startRound('fastest', ['A']);
    const old = JSON.parse(JSON.stringify(e.data));
    delete old.settings.pace;
    delete old.upcoming;
    const restored = Engine.restore(old, QUESTIONS);
    expect(restored.view(t).settings!.pace).toBe('normal');
    expect(restored.view(t).deadline).toBe(t + T.fastest);
  });

  it('relaxed: a breather between questions shows the next number and category, then opens that question', () => {
    const [a] = startPace('fastest', ['A'], 'relaxed', { questionsPerRound: { fastest: 2 } });
    expect(view().round!.questionNumber).toBe(1);
    answer(a, right());
    expect(view()).toMatchObject({ phase: 'reveal', deadline: t + VOICE_TIMING.reveal + PACE_TIMING.relaxed.reveal });
    wait(view().deadline! - t);
    const r = view(a);
    expect(r).toMatchObject({ phase: 'ready', deadline: t + PACE_TIMING.relaxed.ready, round: { questionNumber: 2 } });
    expect(r.question).toBeUndefined();
    expect(r.results).toBeUndefined();
    const cat = r.upNext!.category;
    expect(cat).toBeTruthy();
    expect(e.apply(as(a), { type: 'answer', questionId: 'x', choice: 0 }, t)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    wait(PACE_TIMING.relaxed.ready);
    expect(view()).toMatchObject({ phase: 'question', round: { questionNumber: 2 }, question: { category: cat } });
    // the last question of a round goes straight to the scoreboard
    answer(a, right());
    wait(view().deadline! - t);
    expect(view()).toMatchObject({ phase: 'scores', deadline: t + VOICE_TIMING.scores + PACE_TIMING.relaxed.scores });
  });

  it('the host can skip: Next on a reveal goes straight to the question, Next on the breather opens it', () => {
    const [a] = startPace('fastest', ['A'], 'relaxed', { questionsPerRound: { fastest: 3 } });
    answer(a, right());
    e.apply(HOST, { type: 'next' }, t);
    expect(view()).toMatchObject({ phase: 'question', round: { questionNumber: 2 } });
    answer(a, right());
    wait(view().deadline! - t);
    expect(view().phase).toBe('ready');
    e.apply(HOST, { type: 'next' }, t);
    expect(view()).toMatchObject({ phase: 'question', round: { questionNumber: 3 } });
  });

  it('normal: a short breather and the original reveal and scoreboard; snappy: no breather, shorter dwell', () => {
    let [a] = startPace('fastest', ['A'], 'normal', { questionsPerRound: { fastest: 2 } });
    answer(a, right());
    expect(view().deadline).toBe(t + VOICE_TIMING.reveal);
    wait(VOICE_TIMING.reveal);
    expect(view()).toMatchObject({ phase: 'ready', deadline: t + PACE_TIMING.normal.ready });

    [a] = startPace('fastest', ['A'], 'snappy', { questionsPerRound: { fastest: 2 } });
    answer(a, right());
    expect(view().deadline).toBe(t + VOICE_TIMING.reveal + PACE_TIMING.snappy.reveal);
    wait(view().deadline! - t);
    expect(view()).toMatchObject({ phase: 'question', round: { questionNumber: 2 } });
    answer(a, right());
    wait(view().deadline! - t);
    expect(view()).toMatchObject({ phase: 'scores', deadline: t + VOICE_TIMING.scores + PACE_TIMING.snappy.scores });
    // never below the floor (voice off: 5 s reveal - 1 s)
    [a] = startPace('fastest', ['A'], 'snappy', { settings: { voice: false } });
    answer(a, right());
    expect(view().deadline! - t).toBe(Math.max(MIN_DWELL_MS, DEFAULT_TIMING.reveal + PACE_TIMING.snappy.reveal));
  });

  it('answer times scale with the pace and stack with the level', () => {
    for (const [pace, level, f] of [
      ['relaxed', 'adult', 1.3],
      ['normal', 'adult', 1],
      ['snappy', 'adult', 0.85],
      ['relaxed', 'child', 2.6],
      ['relaxed', 'teen', 1.625],
    ] as const) {
      startPace('fastest', ['A'], pace, {}, level);
      expect(view().deadline).toBe(t + Math.round(T.fastest * f));
    }
    const [a, b] = startPace('steal', ['A', 'B'], 'relaxed', { questionsPerRound: { steal: 2 } });
    answer(a, right());
    answer(b, right());
    expect(view()).toMatchObject({ phase: 'steal', deadline: t + Math.round(T.stealPick * 1.3) });
  });

  it('the countdown drains over the longer clock', () => {
    const [a, b] = startPace('countdown', ['A', 'B'], 'relaxed');
    const { max, min } = SCORING.countdown;
    expect(view().deadline).toBe(t + T.countdown * 1.3);
    t += (T.countdown * 1.3) / 2;
    answer(a, right());
    answer(b, wrong());
    expect(score(a)).toBe(Math.round(min + (max - min) / 2));
  });

  it('the bomb fuse scales too, and the next bomb gets a breather', () => {
    startPace('bomb', ['A', 'B'], 'relaxed', { fuseMs: 20_000, questionsPerRound: { bomb: 2 } });
    const start = t;
    for (let i = 0; i < 400 && view().phase !== 'explode'; i++) wait(250);
    // the holder never answers: retries come round on each timeout (after the right-answer flash,
    // which does not burn the fuse) until it goes off: 26 s of fuse over two 13 s questions
    expect(view().phase).toBe('explode');
    expect(t - start).toBeGreaterThanOrEqual(26_000 + BOMB_WRONG_MS.voice);
    expect(t - start).toBeLessThan(26_250 + BOMB_WRONG_MS.voice);
    wait(view().deadline! - t);
    expect(view()).toMatchObject({ phase: 'ready', round: { questionNumber: 2 } });
    wait(PACE_TIMING.relaxed.ready);
    expect(view()).toMatchObject({ phase: 'question', bomb: { bombNumber: 2 }, round: { questionNumber: 2 } });
  });

  it('timingScale scales the breather and the extra dwell', () => {
    skipReady = false;
    e = Engine.create(BANK, { seed: 7, now: t, rounds: ['fastest'], questionsPerRound: { fastest: 2 }, timingScale: 0.1 });
    const a = join('A');
    e.apply(HOST, { type: 'start' }, t);
    wait(view().deadline! - t);
    answer(a, right());
    expect(view().deadline).toBe(t + (VOICE_TIMING.reveal + PACE_TIMING.relaxed.reveal) * 0.1);
    wait(view().deadline! - t);
    expect(view()).toMatchObject({ phase: 'ready', deadline: t + PACE_TIMING.relaxed.ready * 0.1 });
  });
});

// ------------------------------------------------------------------ pause, prefetch, no repeats

describe('pause', () => {
  const pause = (on: boolean) => e.apply(HOST, { type: 'pause', on }, t);

  it('only the host pauses, and only during a game', () => {
    const a = join('A');
    expect(e.apply(as(a), { type: 'pause', on: true }, t)).toMatchObject({ ok: false, error: { code: 'not_host' } });
    expect(pause(true)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    e.apply(HOST, { type: 'start' }, t);
    expect(pause(true).ok).toBe(true);
    expect(view()).toMatchObject({ phase: 'intro', paused: { since: t } });
    expect(pause(true).ok).toBe(true); // twice is fine: still paused since the first
    expect(view().paused).toEqual({ since: t });
  });

  it('freezes every clock: nothing fires, and the deadline and read gate move on by the paused time', () => {
    const [a] = startLevel('fastest', ['A', 'B'], 'adult', {}, READ_BANK);
    const v0 = view();
    t += 500; // mid-read
    pause(true);
    expect(e.nextWake()).toBeNull();
    wait(60_000);
    expect(view()).toMatchObject({ phase: 'question', deadline: v0.deadline, readUntil: v0.readUntil });
    expect(pause(false).ok).toBe(true);
    expect(view().paused).toBeUndefined();
    expect(view()).toMatchObject({ phase: 'question', deadline: v0.deadline! + 60_000, readUntil: v0.readUntil! + 60_000 });
    expect(e.nextWake()).toBe(v0.deadline! + 60_000);
    // the read gate still holds for the 1.5 s of reading that was left
    t += READ_MS - 500 - 1;
    expect(answer(a, right())).toMatchObject({ ok: false, error: { code: 'too_early' } });
  });

  it('refuses buzzes, answers, steals, passes and Next while paused', () => {
    const [a] = startRound('fastest', ['A', 'B']);
    pause(true);
    for (const msg of [{ type: 'buzz' }, { type: 'answer', questionId: view().question!.id, choice: 0 }, { type: 'steal', targetId: 'p2' }, { type: 'pass', targetId: 'p2' }] as const)
      expect(e.apply(as(a), msg, t)).toMatchObject({ ok: false, error: { code: 'paused' } });
    expect(e.apply(HOST, { type: 'next' }, t)).toMatchObject({ ok: false, error: { code: 'paused' } });
    // settings still change (voice, pub mode)
    expect(e.apply(HOST, { type: 'settings', pubMode: false, voice: false }, t).ok).toBe(true);
    pause(false);
    expect(answer(a, right()).ok).toBe(true);
  });

  it('points are as if the pause never happened: speed bonus and the countdown drain', () => {
    const run = (withPause: boolean) => {
      t = 1_000_000;
      const [a, b] = startRound('countdown', ['A', 'B']);
      t += 4_000;
      answer(b, right()); // locked in before the pause
      if (withPause) {
        pause(true);
        t += 30_000;
        pause(false);
      }
      t += 3_000;
      answer(a, right());
      return [score(a), score(b)];
    };
    const plain = run(false);
    expect(run(true)).toEqual(plain);
    expect(plain[1]).toBeGreaterThan(plain[0]);
  });

  it('freezes the bomb fuse, the breather and the reveal', () => {
    startRound('bomb', ['A', 'B'], { fuseMs: 5_000 });
    t += 2_000;
    pause(true);
    wait(100_000);
    expect(view().phase).toBe('question');
    pause(false);
    wait(2_999);
    expect(view().phase).toBe('question');
    wait(1);
    expect(view().phase).toBe('explode');

    skipReady = false;
    const [a] = startRound('fastest', ['A'], { questionsPerRound: { fastest: 2 } });
    answer(a, right());
    expect(view().phase).toBe('reveal');
    const reveal = view().deadline! - t;
    pause(true);
    wait(reveal + 10_000);
    expect(view().phase).toBe('reveal');
    pause(false);
    wait(reveal);
    expect(view().phase).toBe('ready');
    pause(true);
    wait(10_000);
    expect(view().phase).toBe('ready');
    pause(false);
    wait(view().deadline! - t);
    expect(view().phase).toBe('question');
  });

  it('a player dropping out while paused closes the question on resume, not before', () => {
    const [a, b] = startRound('fastest', ['A', 'B']);
    answer(a, right());
    pause(true);
    e.setConnected(b, false, t);
    expect(view().phase).toBe('question');
    pause(false);
    expect(view().phase).toBe('reveal');
  });

  it('survives a restore (the pause is in the saved data)', () => {
    startRound('fastest', ['A']);
    const deadline = view().deadline!;
    pause(true);
    e = Engine.restore(JSON.parse(JSON.stringify(e.data)), QUESTIONS);
    expect(view().paused).toEqual({ since: t });
    expect(e.nextWake()).toBeNull();
    t += 5_000;
    pause(false);
    expect(view().deadline).toBe(deadline + 5_000);
  });

  it('a new game is never paused', () => {
    const [a] = startRound('fastest', ['A'], { questionsPerRound: { fastest: 1 } });
    answer(a, right());
    for (let i = 0; i < 10 && view().phase !== 'over'; i++) wait(view().deadline! - t);
    expect(view().phase).toBe('over');
    expect(pause(true)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    e.apply(HOST, { type: 'start' }, t);
    expect(view().paused).toBeUndefined();
  });
});

describe('next question prefetch', () => {
  it('the host (only) is told the next question id ahead: in the intro, the reveal and the breather', () => {
    skipReady = false;
    const [a, b] = startLevel('fastest', ['A', 'B'], 'adult', { questionsPerRound: { fastest: 2 } }, READ_BANK);
    // back in the intro the first question was already picked
    e = Engine.create(READ_BANK, { seed: 7, now: t, rounds: ['fastest'], questionsPerRound: { fastest: 2 }, settings: { pace: 'normal' } });
    const ids = ['A', 'B'].map((n) => join(n));
    e.apply(HOST, { type: 'start' }, t);
    const first = e.view(t, undefined, true).nextQuestionId;
    expect(first).toBeTruthy();
    expect(view().nextQuestionId).toBeUndefined(); // a spectator
    expect(view(ids[0]).nextQuestionId).toBeUndefined(); // a phone
    wait(T.intro);
    expect(view().question!.id).toBe(first);
    expect(e.view(t, undefined, true).nextQuestionId).toBeUndefined(); // nothing picked while it is live
    t = view().readUntil!;
    answer(ids[0], right());
    answer(ids[1], right());
    const next = e.view(t, undefined, true).nextQuestionId;
    expect(view().phase).toBe('reveal');
    expect(next).toBeTruthy();
    expect(next).not.toBe(first);
    // the phones get no hint of it in the reveal
    expect(JSON.stringify(view(ids[0]))).not.toContain(next!);
    wait(view().deadline! - t);
    expect(view().phase).toBe('ready');
    expect(e.view(t, undefined, true).nextQuestionId).toBe(next);
    expect(JSON.stringify(view(ids[0]))).not.toContain(next!);
    wait(view().deadline! - t);
    expect(view().question!.id).toBe(next);
    // the last question of the round: nothing to prefetch
    expect(e.view(t, undefined, true).nextQuestionId).toBeUndefined();
    void a;
    void b;
  });

  it('the bomb round keeps one ready for a retry or a pass; none with the voice off or without audio', () => {
    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 60_000 }, READ_BANK);
    const next = e.view(t, undefined, true).nextQuestionId;
    expect(next).toBeTruthy();
    t = view().readUntil!;
    answer(view().bomb!.holderId, wrong());
    wait(BOMB_WRONG_MS.voice);
    expect(view().question!.id).toBe(next);

    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 60_000, settings: { voice: false } }, READ_BANK);
    expect(e.view(t, undefined, true).nextQuestionId).toBeUndefined();
    startLevel('bomb', ['A', 'B'], 'adult', { fuseMs: 60_000 });
    expect(e.view(t, undefined, true).nextQuestionId).toBeUndefined();
  });

  it('a question picked ahead is dropped if pub mode is turned off before it opens', () => {
    const pub = QUESTIONS.filter((q) => q.tone === 'pub');
    expect(pub.length).toBeGreaterThan(0);
    // pub mode on, with a bank of only pub questions to pick from ahead
    e = Engine.create([...pub, ...QUESTIONS.filter((q) => q.tone === 'family')], { seed: 7, now: t, rounds: ['fastest'], settings: { pace: 'normal' } });
    join('A');
    e.apply(HOST, { type: 'settings', pubMode: true, voice: true }, t);
    e.apply(HOST, { type: 'start' }, t);
    for (let seed = 0; seed < 50 && byId.get(e.data.upcoming!)!.tone !== 'pub'; seed++) {
      e = Engine.create(QUESTIONS, { seed, now: t, rounds: ['fastest'], settings: { pace: 'normal', pubMode: true } });
      join('A');
      e.apply(HOST, { type: 'start' }, t);
    }
    expect(byId.get(e.data.upcoming!)!.tone).toBe('pub');
    e.apply(HOST, { type: 'settings', pubMode: false, voice: true }, t);
    wait(T.intro);
    expect(byId.get(view().question!.id)!.tone).toBe('family');
  });
});

describe('no repeats across games', () => {
  /** Ids asked in one game of `n` fastest questions. */
  function playGame(n: number, seen?: string[]): string[] {
    const asked: string[] = [];
    if (!e.data.players.length) join('A');
    expect(e.apply(HOST, seen ? { type: 'start', seen } : { type: 'start' }, t).ok).toBe(true);
    for (let guard = 0; guard < 500 && view().phase !== 'over'; guard++) {
      const v = view();
      if (v.phase === 'question') asked.push(v.question!.id);
      e.apply(HOST, { type: 'next' }, t);
    }
    expect(asked).toHaveLength(n);
    return asked;
  }
  const family = QUESTIONS.filter((q) => q.tone === 'family' && !q.level);

  it('"Play again" in the same room asks new questions until the pool runs low', () => {
    e = make({ rounds: ['fastest'], questionsPerRound: { fastest: 10 } });
    const g1 = playGame(10);
    const g2 = playGame(10);
    expect(new Set(g1).size).toBe(10);
    expect(g2.filter((id) => g1.includes(id))).toEqual([]);
    expect(e.data.history).toEqual([...g1, ...g2]);
  });

  it('when everything has been seen, the longest-unseen questions come back first; a game never repeats itself', () => {
    const n = family.length;
    e = make({ rounds: ['fastest'], questionsPerRound: { fastest: n } });
    const g1 = playGame(n);
    expect(new Set(g1).size).toBe(n); // the whole family pool, once each: nothing repeats within a game
    // every question has been seen now (g1, oldest first): the next game reuses the longest-unseen first
    const history = [...e.data.history!];
    e = make({ rounds: ['fastest'], questionsPerRound: { fastest: 4 } });
    e.data.history = history;
    const again = playGame(4);
    expect(new Set(again).size).toBe(4);
    for (const id of again) expect(g1.indexOf(id)).toBeLessThan(n / 2);
    // and they move to the newest end of the history
    expect(e.data.history!.slice(-4)).toEqual(again);
  });

  it('a TV\'s own seen list (sent with start) is avoided too, unknown ids ignored', () => {
    e = make({ rounds: ['fastest'], questionsPerRound: { fastest: 6 } });
    const seen = family.slice(0, family.length - 6).map((q) => q.id);
    const asked = playGame(6, [...seen, 'nope-001']);
    expect(asked.filter((id) => seen.includes(id))).toEqual([]);
    expect(e.data.history).not.toContain('nope-001');
    expect(e.data.history!.length).toBeLessThanOrEqual(HISTORY_MAX);
  });

  it('rounds still fill when their difficulties are all seen: unseen nearby difficulties before any repeat', () => {
    e = make({ rounds: ['final'], questionsPerRound: { final: 6 } });
    // everything at the final's difficulties (3-4) seen
    const hard = family.filter((q) => q.difficulty >= 3).map((q) => q.id);
    const asked = playGame(6, hard);
    expect(asked).toHaveLength(6);
    const fresh = family.filter((q) => q.difficulty === 2 && !hard.includes(q.id)).length;
    // unseen difficulty-2 questions are used before any repeat
    expect(asked.slice(0, Math.min(6, fresh)).every((id) => byId.get(id)!.difficulty === 2)).toBe(true);
  });

  it('the history is capped and survives a restore', () => {
    e = make({ rounds: ['fastest'], questionsPerRound: { fastest: 3 } });
    const many = Array.from({ length: HISTORY_MAX + 50 }, (_, i) => family[i % family.length].id);
    playGame(3, many.slice(0, 500));
    expect(e.data.history!.length).toBeLessThanOrEqual(HISTORY_MAX);
    const copy = Engine.restore(JSON.parse(JSON.stringify(e.data)), QUESTIONS);
    expect(copy.data.history).toEqual(e.data.history);
  });
});
