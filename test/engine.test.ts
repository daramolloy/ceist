import { beforeEach, describe, expect, it } from 'vitest';
import { Engine, DEFAULT_TIMING, SCORING, type CreateOptions } from '../worker/engine';
import type { Question } from '../src/shared/content';
import type { ChoiceIndex, RoundKind, StateMsg } from '../src/shared/protocol';
import fixture from './fixtures/questions.json';

const QUESTIONS = fixture as Question[];
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
const T = DEFAULT_TIMING;
const HOST = { role: 'host' } as const;
const as = (playerId: string) => ({ role: 'play', playerId }) as const;

let t = 1_000_000;
let e: Engine;

function make(cfg: CreateOptions = {}) {
  return Engine.create(QUESTIONS, { seed: 7, now: t, ...cfg });
}
function view(pid?: string): StateMsg {
  return e.view(t, pid);
}
function join(name: string, avatar = 'fox') {
  const r = e.join(name, avatar, t);
  if (!r.ok) throw new Error(r.error.code);
  return r.playerId;
}
/** Move the clock and let the engine fire every due timer. */
function wait(ms: number) {
  t += ms;
  e.tick(t);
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
  e = make();
});

describe('joining', () => {
  it('gives each player an id and a rejoin token', () => {
    const r = e.join('  Aoife  ', 'hare', t);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.token).toMatch(/^[0-9a-f]{32}$/);
    expect(view().players).toEqual([{ id: r.playerId, name: 'Aoife', avatar: 'hare', score: 0, connected: true }]);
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
    expect(view().settings).toEqual({ pubMode: true, voice: false });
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

  it('a wrong answer keeps the bomb and brings a new question', () => {
    startRound('bomb', ['A', 'B'], { fuseMs: 60_000 });
    const holder = view().bomb!.holderId;
    const q1 = view().question!.id;
    answer(holder, wrong());
    expect(view()).toMatchObject({ phase: 'question', bomb: { holderId: holder } });
    expect(view().question!.id).not.toBe(q1);
    expect(view().results!.perPlayer).toEqual([expect.objectContaining({ playerId: holder, correct: false })]);
    // timing out also keeps it
    const q2 = view().question!.id;
    wait(T.bomb);
    expect(view().bomb!.holderId).toBe(holder);
    expect(view().question!.id).not.toBe(q2);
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

  it('a default game has five rounds in order with the spec names', () => {
    join('A');
    e.apply(HOST, { type: 'start' }, t);
    const kinds: string[] = [];
    for (let guard = 0; guard < 2000 && view().phase !== 'over'; guard++) {
      const v = view();
      if (v.phase === 'intro') kinds.push(v.round!.kind);
      e.apply(HOST, { type: 'next' }, t);
      if (v.phase === 'question' && v.round!.kind === 'bomb') wait(T.bomb);
    }
    expect(kinds).toEqual(['fastest', 'steal', 'bomb', 'countdown', 'final']);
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
