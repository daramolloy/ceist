// The cast's sounds on the TV (src/host/castsound.ts): who buzzes with which sound, which catchphrase is picked,
// the rate limit, and Timmy's priority (never over him; his next line cuts a catchphrase off, src/host/audio.ts).
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import {
  AFTER_TIMMY_MS,
  BUZZ_GAP_MS,
  BUZZ_UNDER_DB,
  CAST_BUZZ_DB,
  CAST_SOUNDS,
  CATCH_GAP_MS,
  CastSound,
  CatchGate,
  catchCue,
  catchSlot,
  newLocks,
  pickLine,
  PHASE_MARGIN_MS,
  type CastLine,
  type CastManifest,
} from '../src/host/castsound';
import { CHARACTER_IDS } from '../src/shared/cast';
import type { StateMsg } from '../src/shared/protocol';
import { ShowAudio, type Ctx } from '../src/host/audio';

const line = (id: string, kind: CastLine['kind'], durationMs = 1200): CastLine => ({ id, kind, text: id, audio: `/audio/cast/lines/${id}.ogg`, durationMs });
const MANIFEST: CastManifest = {
  characters: {
    gull: { buzz: { audio: '/audio/cast/sfx/gull.ogg', durationMs: 700 }, lines: [line('gull-right-01', 'right'), line('gull-right-02', 'right', 2500), line('gull-wrong-01', 'wrong'), line('gull-win-01', 'win')] },
    sheep: { buzz: { audio: '/audio/cast/sfx/sheep.ogg', durationMs: 700 }, lines: [line('sheep-wrong-01', 'wrong', 900), line('sheep-win-01', 'win')] },
  },
};

const players = [
  { id: 'a', name: 'Aoife', score: 300, connected: true, character: 'gull' },
  { id: 'b', name: 'Brian', score: 100, connected: true, character: 'sheep' },
];
const st = (o: Record<string, unknown>) => ({ players, ...o }) as unknown as StateMsg;
const question = (answered: string[] = []) => st({ phase: 'question', round: { index: 0, kind: 'fastest-finger' }, question: { id: 'q1' }, answered });
const reveal = (perPlayer: unknown[], pot?: unknown) => st({ phase: 'reveal', round: { index: 0 }, question: { id: 'q1' }, results: { perPlayer, pot } });
const castOf = (id: string) => players.find((p) => p.id === id)?.character;

function fakeAudio() {
  const calls: string[] = [];
  const a = {
    talking: false,
    clip: (src: string, db: number, o?: { speech?: boolean }) => void calls.push(`clip ${src} ${db}${o?.speech ? ' speech' : ''}`),
    sfx: (id: string, _rate?: number, db = 0) => void calls.push(`sfx ${id} ${db}`),
  };
  return { a, calls };
}
function rig(rnd = () => 0) {
  const { a, calls } = fakeAudio();
  let clock = 0;
  const timers: { fn: () => void; ms: number; dead?: boolean }[] = [];
  const cs = new CastSound({
    audio: a,
    manifest: MANIFEST,
    rnd,
    clock: () => clock,
    setTimeout: (fn, ms) => {
      const t = { fn, ms };
      timers.push(t);
      return t;
    },
    clearTimeout: (t) => void ((t as { dead?: boolean }).dead = true),
  });
  const fire = () => timers.filter((t) => !t.dead).forEach((t) => ((t.dead = true), t.fn()));
  return { cs, a, calls, timers, fire, tick: (ms: number) => (clock += ms) };
}

describe('the manifest (scripts/build_cast.py)', () => {
  it('has every character, a buzz under 0.8 s and voiced catchphrases of every kind, files on disk', () => {
    const chars = CAST_SOUNDS.characters;
    if (!Object.keys(chars).length) return; // not built yet: every buzz is the generic one
    expect(Object.keys(chars).sort()).toEqual([...CHARACTER_IDS].sort());
    for (const id of CHARACTER_IDS) {
      const c = chars[id];
      expect(c.buzz, id).toBeTruthy();
      expect(c.buzz!.durationMs).toBeLessThanOrEqual(800);
      expect(existsSync(`public${c.buzz!.audio}`)).toBe(true);
      expect(existsSync(`public${c.buzz!.audio.replace(/\.ogg$/, '.mp3')}`)).toBe(true);
      if (!c.lines.length) continue; // buzz-only build (--sfx-only)
      for (const k of ['right', 'wrong', 'win'] as const) expect(c.lines.some((l) => l.kind === k), `${id} ${k}`).toBe(true);
      for (const l of c.lines) {
        expect(l.durationMs, l.id).toBeLessThan(3500);
        expect(existsSync(`public${l.audio}`), l.audio).toBe(true);
        expect(existsSync(`public${l.audio.replace(/\.ogg$/, '.mp3')}`), l.audio).toBe(true);
      }
    }
  });

  it('every character has a block in the source, with a voice description and a seed', () => {
    const src = readFileSync('content/cast/lines.src.txt', 'utf8');
    for (const id of CHARACTER_IDS) expect(src).toMatch(new RegExp(`\\[${id}\\]\\nvoice: .{30,}\\nseed: \\d+`));
  });
});

describe('who and what', () => {
  it('newLocks: only answers new to this question, in order', () => {
    expect(newLocks(question(['a']), question(['a', 'b']))).toEqual(['b']);
    expect(newLocks(null, question(['a']))).toEqual([]);
    expect(newLocks(st({ phase: 'question', question: { id: 'q0' } }), question(['a']))).toEqual([]);
  });

  it('catchCue: the best right answer, else the pot winner, else the first wrong one; the bomb victim; the winner', () => {
    const q = question();
    expect(catchCue(q, reveal([{ playerId: 'b', correct: true, delta: 100, choice: 1 }, { playerId: 'a', correct: true, delta: 300, choice: 1 }]))).toMatchObject({ playerId: 'a', kind: 'right' });
    expect(catchCue(q, reveal([], { winners: ['b'] }))).toMatchObject({ playerId: 'b', kind: 'right' });
    expect(catchCue(q, reveal([{ playerId: 'a', correct: false, delta: 0, choice: 2, ms: 900 }, { playerId: 'b', correct: false, delta: 0, choice: 0, ms: 400 }]))).toMatchObject({ playerId: 'b', kind: 'wrong' });
    expect(catchCue(q, reveal([{ playerId: 'a', correct: false, delta: 0, choice: null }]))).toBeNull(); // nobody answered
    expect(catchCue(q, st({ phase: 'explode', results: { explosion: { playerId: 'b' } } }))).toMatchObject({ playerId: 'b', kind: 'wrong' });
    expect(catchCue(st({ phase: 'scores' }), st({ phase: 'over' }))).toMatchObject({ playerId: 'a', kind: 'win' });
    expect(catchCue(reveal([]), reveal([]))).toBeNull(); // same phase: not a new moment
    expect(catchCue(null, st({ phase: 'over' }))).toBeNull(); // a reload on the end screen
  });

  it('pickLine: the kind asked for, fitting the time, not the same line twice running', () => {
    const ls = MANIFEST.characters.gull.lines;
    expect(pickLine(ls, 'right', 1500, undefined, () => 0.9)?.id).toBe('gull-right-01'); // 02 is too long
    expect(pickLine(ls, 'right', 9999, 'gull-right-01', () => 0)?.id).toBe('gull-right-02');
    expect(pickLine(ls, 'win', 9999, 'gull-win-01', () => 0)?.id).toBe('gull-win-01'); // the only one: again is fine
    expect(pickLine(ls, 'wrong', 500, undefined, () => 0)).toBeNull();
  });

  it('catchSlot: after Timmy and a breath, ending before the phase does', () => {
    expect(catchSlot(1000, 0, Infinity, 1200)).toBe(1000);
    expect(catchSlot(1000, 3000, Infinity, 1200)).toBe(3000 + AFTER_TIMMY_MS);
    expect(catchSlot(1000, 3000, 3000 + AFTER_TIMMY_MS + 1200, 1200)).toBe(3250);
    expect(catchSlot(1000, 3000, 3000 + AFTER_TIMMY_MS + 1199, 1200)).toBeNull();
  });

  it('CatchGate: one per gap, a coin toss for right and wrong, the winner always', () => {
    const g = new CatchGate(10_000, 0.35);
    expect(g.allow(0, 'right', () => 0.5)).toBe(false); // lost the toss
    expect(g.allow(0, 'right', () => 0.1)).toBe(true);
    g.used(0);
    expect(g.allow(9_999, 'wrong', () => 0)).toBe(false); // too soon
    expect(g.allow(10_000, 'wrong', () => 0)).toBe(true);
    expect(g.allow(1, 'win', () => 0.99)).toBe(true);
  });
});

describe('CastSound', () => {
  it('a buzz plays the character sound with the buzzer quietly under it; unknown characters get the plain buzzer', () => {
    const { cs, calls, tick } = rig();
    cs.buzz('gull');
    expect(calls).toEqual([`clip /audio/cast/sfx/gull.ogg ${CAST_BUZZ_DB}`, `sfx buzz ${BUZZ_UNDER_DB}`]);
    calls.length = 0;
    tick(BUZZ_GAP_MS - 1);
    cs.buzz('sheep'); // a pile-up: only the first
    expect(calls).toEqual([]);
    tick(1);
    cs.buzz('sheep');
    expect(calls[0]).toBe(`clip /audio/cast/sfx/sheep.ogg ${CAST_BUZZ_DB}`);
    calls.length = 0;
    cs.buzz('nobody');
    cs.buzz(undefined);
    expect(calls).toEqual(['sfx buzz 0', 'sfx buzz 0']);
  });

  it('a lock-in plays the first new answerer’s sound', () => {
    const { cs, calls } = rig();
    cs.locks(question(['a']), question(['a', 'b']), castOf);
    expect(calls).toEqual([`clip /audio/cast/sfx/sheep.ogg ${CAST_BUZZ_DB}`, `sfx buzz ${BUZZ_UNDER_DB}`]);
  });

  it('a catchphrase waits for Timmy, fits the phase, and is rate-limited', () => {
    const { cs, calls, timers, fire } = rig(() => 0);
    const r = reveal([{ playerId: 'a', correct: true, delta: 300, choice: 1 }]);
    cs.onState(question(), r, castOf, { now: 0, voiceUntil: 2000, deadline: 5500 });
    expect(timers.at(-1)!.ms).toBe(2000 + AFTER_TIMMY_MS);
    expect(cs.busyUntil).toBe(2250 + 1200);
    fire();
    expect(calls).toEqual(['clip /audio/cast/lines/gull-right-01.ogg -2 speech']);
    // the next reveal is too soon
    cs.onState(question(), r, castOf, { now: CATCH_GAP_MS - 1, voiceUntil: 0, deadline: CATCH_GAP_MS + 5000 });
    expect(timers.filter((t) => !t.dead)).toHaveLength(0);
    // later: allowed, and not the same line again (02 fits in a long phase)
    cs.onState(question(), r, castOf, { now: CATCH_GAP_MS, voiceUntil: 0, deadline: CATCH_GAP_MS + 9000 });
    fire();
    expect(calls.at(-1)).toBe('clip /audio/cast/lines/gull-right-02.ogg -2 speech');
  });

  it('no room after Timmy before the phase ends: no catchphrase', () => {
    const { cs, timers } = rig(() => 0);
    const r = reveal([{ playerId: 'b', correct: false, delta: 0, choice: 1, ms: 100 }]);
    cs.onState(question(), r, castOf, { now: 0, voiceUntil: 4500, deadline: 4500 + AFTER_TIMMY_MS + 900 + PHASE_MARGIN_MS - 1 });
    expect(timers).toHaveLength(0);
    cs.onState(question(), r, castOf, { now: 0, voiceUntil: 4500, deadline: 4500 + AFTER_TIMMY_MS + 900 + PHASE_MARGIN_MS });
    expect(timers).toHaveLength(1);
  });

  it('Timmy talking when it is due: it stays quiet; the game moving on drops it', () => {
    const { cs, a, calls, timers, fire } = rig(() => 0);
    const r = reveal([{ playerId: 'a', correct: true, delta: 300, choice: 1 }]);
    cs.onState(question(), r, castOf, { now: 0, voiceUntil: 0, deadline: 9000 });
    a.talking = true;
    fire();
    expect(calls).toEqual([]);
    // the winner (always allowed), then the room moves on before it is due
    const over = st({ phase: 'over' });
    cs.onState(st({ phase: 'scores' }), over, castOf, { now: 99_000, voiceUntil: 104_000 });
    expect(timers.at(-1)!.dead).toBeUndefined();
    cs.onState(over, st({ phase: 'lobby' }), castOf, { now: 100_000, voiceUntil: 0 });
    expect(timers.at(-1)!.dead).toBe(true);
    expect(cs.busyUntil).toBe(0);
  });

  it('the winner always gets their line, after the outro', () => {
    const { cs, calls, timers, fire } = rig(() => 0.99);
    cs.onState(st({ phase: 'scores' }), st({ phase: 'over' }), castOf, { now: 0, voiceUntil: 6000 });
    expect(timers[0].ms).toBe(6000 + AFTER_TIMMY_MS);
    fire();
    expect(calls).toEqual(['clip /audio/cast/lines/gull-win-01.ogg -2 speech']);
  });
});

// ShowAudio's side: cast clips go on the right bus, need the right switch, and give way to Timmy.
describe('ShowAudio cast clips', () => {
  function audio() {
    const sources: { buffer: unknown; stopped: boolean; out: { out: unknown } | null }[] = [];
    const gain = () => ({ gain: { value: 1, setTargetAtTime() {}, cancelScheduledValues() {} }, out: null as unknown, connect(n: unknown) { this.out = n; } });
    const ctx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      onstatechange: null,
      resume: () => Promise.resolve(),
      createGain: gain,
      createBuffer: () => ({ duration: 0 }),
      createBufferSource() {
        const s = { buffer: null, stopped: false, out: null as { out: unknown } | null, playbackRate: { value: 1 }, onended: null, connect(n: { out: unknown }) { s.out = n; }, start() {}, stop() { s.stopped = true; } };
        sources.push(s);
        return s;
      },
      decodeAudioData: (d: ArrayBuffer) => Promise.resolve({ duration: 1, src: new TextDecoder().decode(d) }),
    };
    const a = new ShowAudio({ ctx: ctx as unknown as Ctx, dom: false, format: 'ogg', fetch: async (src) => new TextEncoder().encode(src).buffer as ArrayBuffer });
    return { a, sources };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('a catchphrase is cut off when Timmy starts, and needs the voice on; a buzz needs the effects on', async () => {
    const { a, sources } = audio();
    await flush();
    const before = sources.length;
    a.clip('/audio/cast/lines/x.ogg', -2, { speech: true });
    await flush();
    const phrase = sources[before];
    expect(phrase).toBeTruthy();
    expect(a.talking).toBe(false);
    a.say('/audio/host/y.ogg');
    expect(a.talking).toBe(true);
    await flush();
    await flush();
    expect(phrase.stopped).toBe(true);
    // over Timmy: a catchphrase is not started at all
    const n = sources.length;
    a.clip('/audio/cast/lines/z.ogg', -2, { speech: true });
    await flush();
    expect(sources.length).toBe(n);
    a.voiceOn = false;
    a.clip('/audio/cast/lines/z.ogg', -2, { speech: true });
    a.sfxOn = false;
    a.clip('/audio/cast/sfx/gull.ogg', -2);
    await flush();
    expect(sources.length).toBe(n);
    a.sfxOn = true;
    a.clip('/audio/cast/sfx/gull.ogg', -2);
    await flush();
    expect(sources.length).toBe(n + 1);
  });
});
