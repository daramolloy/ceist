// The soundtrack (src/host/music.ts): which bed and sting each state calls for, and the music bus
// against a fake Web Audio context: loops, crossfades, ducking, the bomb's intensity layers, mute,
// pause, the fetch-ahead and the decoded budget, and the hook into ShowAudio (audio.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StateMsg } from '../src/shared/protocol';
import { ShowAudio, type Ctx } from '../src/host/audio';
import {
  BED_CUES, BOMB_RATE, CUE_INFO, DUCK_BED, DUCK_STING, MUSIC_BUDGET_S, MUSIC_CUES, MUSIC_DB, OVER_AFTER_WINNER_S,
  bedFor, bombIntensity, cueSrc, nextRoundKind, ShowMusic, stingsFor, wantedCues, type CueId, type MusicHost,
} from '../src/host/music';
import { dbToGain } from '../src/host/audio';

// ---------------------------------------------------------------- states

type Kind = 'fastest' | 'steal' | 'bomb' | 'picture' | 'countdown' | 'final';
function st(phase: StateMsg['phase'], o: Partial<StateMsg> & { kind?: Kind; index?: number; total?: number } = {}): StateMsg {
  const { kind, index = 0, total = 5, ...rest } = o;
  return {
    type: 'state',
    phase,
    players: [{ id: 'a', name: 'A', score: 0 }, { id: 'b', name: 'B', score: 0 }],
    ...(kind ? { round: { kind, index, total, questionNumber: 1, questionCount: 5 } } : {}),
    settings: { pubMode: false, voice: true, level: 'adult', pace: 'normal' },
    ...rest,
  } as unknown as StateMsg;
}
const right = { results: { perPlayer: [{ playerId: 'a', correct: true, delta: 500, choice: 1 }] } } as Partial<StateMsg>;
const wrong = { results: { perPlayer: [{ playerId: 'a', correct: false, delta: 0, choice: 2 }] } } as Partial<StateMsg>;

describe('which bed and which sting', () => {
  it('a bed per part of the show', () => {
    expect(bedFor(null)).toBe(null);
    expect(bedFor(st('lobby'))).toBe('lobby');
    expect(bedFor(st('lobby'), true)).toBe('opening');
    expect(bedFor(st('intro', { kind: 'fastest' }))).toBe(null);
    for (const k of ['fastest', 'steal', 'countdown', 'final'] as const) {
      expect(bedFor(st('question', { kind: k }))).toBe('think');
      expect(bedFor(st('reveal', { kind: k }))).toBe('think');
      expect(bedFor(st('ready', { kind: k }))).toBe('think');
    }
    expect(bedFor(st('steal', { kind: 'steal' }))).toBe('think');
    expect(bedFor(st('question', { kind: 'bomb' }))).toBe('bomb');
    expect(bedFor(st('pass', { kind: 'bomb' }))).toBe('bomb');
    expect(bedFor(st('reveal', { kind: 'bomb' }))).toBe('bomb');
    expect(bedFor(st('explode', { kind: 'bomb' }))).toBe(null);
    expect(bedFor(st('ready', { kind: 'bomb' }))).toBe('think');
    expect(bedFor(st('scores', { kind: 'steal' }))).toBe('scores');
    expect(bedFor(st('over'))).toBe('over');
    expect(bedFor(st('awards'))).toBe('scores');
  });

  it('stings on the changes that call for them, never on a reload', () => {
    expect(stingsFor(st('lobby'), st('intro', { kind: 'bomb' }))).toEqual(['sting-bomb']);
    expect(stingsFor(st('scores', { kind: 'bomb', index: 2 }), st('intro', { kind: 'picture' as Kind, index: 3 }))).toEqual(['sting-picture']);
    expect(stingsFor(st('scores', { kind: 'countdown', index: 3 }), st('intro', { kind: 'final', index: 4 }))).toEqual(['sting-final']);
    expect(stingsFor(st('question', { kind: 'fastest' }), st('reveal', { kind: 'fastest', ...right }))).toEqual(['correct']);
    expect(stingsFor(st('question', { kind: 'fastest' }), st('reveal', { kind: 'fastest', ...wrong }))).toEqual(['wrong']);
    expect(stingsFor(st('question', { kind: 'bomb' }), st('explode', { kind: 'bomb' }))).toEqual(['boom']);
    expect(stingsFor(st('scores', { kind: 'final', index: 4 }), st('over'))).toEqual(['winner']);
    expect(stingsFor(null, st('intro', { kind: 'bomb' }))).toEqual([]);
    expect(stingsFor(st('question', { kind: 'fastest' }), st('question', { kind: 'fastest' }))).toEqual([]);
    expect(stingsFor(st('reveal', { kind: 'fastest', ...right }), st('reveal', { kind: 'fastest', ...right }))).toEqual([]);
  });

  it('the next round (the final always last) and what to fetch ahead', () => {
    expect(nextRoundKind(st('scores', { kind: 'fastest', index: 0, total: 3 }))).toBe('steal');
    expect(nextRoundKind(st('scores', { kind: 'steal', index: 1, total: 3 }))).toBe('final');
    expect(nextRoundKind(st('scores', { kind: 'final', index: 2, total: 3 }))).toBe(null);
    expect(wantedCues(st('lobby'))).toEqual(expect.arrayContaining(['lobby', 'opening', 'sting-fastest', 'think']));
    expect(wantedCues(st('scores', { kind: 'steal', index: 1 }))).toEqual(expect.arrayContaining(['scores', 'sting-bomb', 'bomb0', 'bomb1', 'bomb2', 'boom']));
    expect(wantedCues(st('scores', { kind: 'final', index: 4 }))).toEqual(expect.arrayContaining(['winner', 'over']));
    expect(wantedCues(st('question', { kind: 'final', index: 4 }))).toEqual(expect.arrayContaining(['think', 'winner']));
    // nothing of the lobby's in a game
    expect(wantedCues(st('question', { kind: 'fastest' }))).not.toContain('lobby');
  });

  it('the bomb gets tenser as the holder runs out of time and as the bomb gets old', () => {
    const q = (left: number, o: Partial<StateMsg> = {}) => st('question', { kind: 'bomb', deadline: 100_000 + left, ...o });
    expect(bombIntensity(q(9000), 100_000, 0)).toBe(0);
    expect(bombIntensity(q(5000), 100_000, 0)).toBe(1);
    expect(bombIntensity(q(2000), 100_000, 0)).toBe(2);
    // the holder's clock does not run while the question is read
    // the holder's clock does not run while the question is read: 5 s once the read ends in 1.5 s
    expect(bombIntensity(q(6500, { readUntil: 101_500 }), 100_000, 0)).toBe(1);
    expect(bombIntensity(q(6500), 100_000, 0)).toBe(0);
    expect(bombIntensity(st('pass', { kind: 'bomb', deadline: 100_000 + 7000 }), 100_000, 0)).toBe(1);
    // no fuse is shorter than 25 s (normal pace, adult): an old bomb is at full tension
    expect(bombIntensity(q(9000), 100_000, 16_000)).toBe(1);
    expect(bombIntensity(q(9000), 100_000, 26_000)).toBe(2);
    // a child's relaxed game has a longer minimum fuse (x2 x1.3)
    const kid = { settings: { pubMode: false, voice: true, level: 'child', pace: 'relaxed' } } as Partial<StateMsg>;
    expect(bombIntensity(q(9000, kid), 100_000, 26_000)).toBe(0);
    expect(bombIntensity(st('question', { kind: 'fastest', deadline: 100_500 }), 100_000, 0)).toBe(0);
  });

  it('loop points and lengths match the files (public/audio/music/cues.json)', () => {
    const cues = JSON.parse(readFileSync('public/audio/music/cues.json', 'utf8')) as Record<string, { loop: boolean; seconds: number; loopStart?: number; loopEnd?: number }>;
    expect(Object.keys(cues).sort()).toEqual([...MUSIC_CUES].sort());
    for (const id of MUSIC_CUES) {
      const c = cues[id];
      expect(CUE_INFO[id].seconds).toBeCloseTo(c.seconds, 4);
      if (c.loop) expect(CUE_INFO[id].loop).toEqual([c.loopStart, c.loopEnd]);
      else expect(CUE_INFO[id].loop).toBeUndefined();
    }
    // the bomb's three layers are one loop (they crossfade in step)
    expect(new Set(BED_CUES.bomb.map((c) => CUE_INFO[c].loop!.join()))).toHaveProperty('size', 1);
  });
});

// ---------------------------------------------------------------- the bus, against a fake context

class FakeParam {
  value = 1;
  calls: Array<[number, number]> = [];
  setTargetAtTime(v: number, t: number) {
    this.value = v;
    this.calls.push([v, t]);
  }
  cancelScheduledValues() {}
}
class FakeGain {
  gain = new FakeParam();
  out: unknown = null;
  connect(n: unknown) {
    this.out = n;
  }
}
interface FakeSrc {
  buffer: { duration: number; src: string } | null;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  playbackRate: FakeParam;
  started: { when?: number; offset?: number } | null;
  stoppedAt: number | null;
  out: FakeGain | null;
  onended: (() => void) | null;
}
function fakeCtx() {
  const sources: FakeSrc[] = [];
  const ctx = {
    state: 'running',
    currentTime: 10,
    destination: {},
    onstatechange: null,
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    createGain: () => new FakeGain(),
    createBuffer: () => ({ duration: 0 }),
    createBufferSource() {
      const s: FakeSrc & { connect(n: FakeGain): void; start(w?: number, o?: number): void; stop(w?: number): void } = {
        buffer: null, loop: false, loopStart: 0, loopEnd: 0, playbackRate: new FakeParam(), started: null, stoppedAt: null, out: null, onended: null,
        connect(n) {
          s.out = n;
        },
        start(when, offset) {
          s.started = { when, offset };
        },
        stop(when) {
          s.stoppedAt = when ?? 0;
        },
      };
      sources.push(s);
      return s;
    },
    decodeAudioData: (data: ArrayBuffer) => {
      const src = new TextDecoder().decode(data);
      const id = src.replace(/^.*\/|\.(ogg|mp3)$/g, '') as CueId;
      return Promise.resolve({ duration: CUE_INFO[id]?.seconds ?? 1, src });
    },
  };
  return { ctx, sources };
}

function host(over: Partial<{ muted: boolean; paused: boolean; unlocked: boolean; volume: number }> = {}) {
  const { ctx, sources } = fakeCtx();
  const bus = new FakeGain();
  const fetched: string[] = [];
  let onDuck: (on: boolean) => void = () => {};
  const h: MusicHost & { muted: boolean; paused: boolean; unlocked: boolean; volume: number } = {
    muted: false, paused: false, unlocked: true, volume: 0.8, ...over,
    sfxCover: null,
    musicBus(f) {
      onDuck = f;
      return { ctx: ctx as unknown as Ctx, bus };
    },
    loadBuffer(src) {
      fetched.push(src);
      return ctx.decodeAudioData(new TextEncoder().encode(src).buffer as ArrayBuffer);
    },
  };
  let now = 1_000_000;
  const music = new ShowMusic(h, { now: () => now });
  return { h, ctx, sources, bus, fetched, music, duck: (on: boolean) => onDuck(on), advance: (ms: number) => (now += ms), now: () => now };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const playing = (sources: FakeSrc[]) => sources.filter((s) => s.started && s.stoppedAt === null);
const cueOf = (s: FakeSrc) => s.buffer!.src.replace(/^.*\/|\.(ogg|mp3)$/g, '');

describe('the music bus', () => {
  it('loops the lobby theme between its loop points, then crossfades to the next bed', async () => {
    const t = host();
    t.music.onState(null, st('lobby'));
    await flush();
    const [lobby] = playing(t.sources);
    expect(cueOf(lobby)).toBe('lobby');
    expect(lobby).toMatchObject({ loop: true, loopStart: CUE_INFO.lobby.loop![0], loopEnd: CUE_INFO.lobby.loop![1] });
    expect(lobby.started!.offset).toBe(CUE_INFO.lobby.loop![0]);
    // it fades in to its level
    expect(lobby.out!.gain.value).toBeCloseTo(dbToGain(MUSIC_DB.lobby));
    // the game starts (intro: the sting cuts the bed), then a question: the thinking bed
    t.music.onState(st('lobby'), st('intro', { kind: 'fastest' }));
    expect(lobby.out!.gain.value).toBe(0);
    expect(lobby.stoppedAt).not.toBe(null);
    await flush();
    t.music.onState(st('intro', { kind: 'fastest' }), st('question', { kind: 'fastest' }));
    await flush();
    expect(playing(t.sources).map(cueOf)).toContain('think');
    // the same bed carries on (not restarted) through the reveal and the breather
    const think = playing(t.sources).find((s) => cueOf(s) === 'think')!;
    t.music.onState(st('question', { kind: 'fastest' }), st('reveal', { kind: 'fastest', ...right }));
    t.music.onState(st('reveal', { kind: 'fastest' }), st('ready', { kind: 'fastest' }));
    await flush();
    expect(think.stoppedAt).toBe(null);
    expect(t.sources.filter((s) => cueOf(s) === 'think')).toHaveLength(1);
  });

  it('a decoded sting stands in for its effect; one still loading does not', async () => {
    const t = host();
    t.music.onState(null, st('lobby')); // fetches the first round's sting ahead
    await flush();
    t.music.onState(st('lobby'), st('intro', { kind: 'fastest' }));
    expect(t.music.covers('fanfare')).toBe(true);
    expect(t.h.sfxCover!('fanfare')).toBe(true);
    const sting = t.sources.find((s) => cueOf(s) === 'sting-fastest')!;
    expect(sting.started).not.toBe(null);
    expect(sting.loop).toBe(false);
    // a sting that was not fetched ahead: the effect plays instead
    const u = host();
    u.music.onState(st('scores', { kind: 'countdown', index: 3 }), st('intro', { kind: 'countdown', index: 3 }));
    expect(u.music.covers('fanfare')).toBe(false);
    // the next change forgets it
    t.music.onState(st('intro', { kind: 'fastest' }), st('question', { kind: 'fastest' }));
    expect(t.music.covers('fanfare')).toBe(false);
  });

  it('the right/wrong jingle stands in for the effect and the bed dips under it', async () => {
    const t = host();
    t.music.onState(null, st('question', { kind: 'fastest' }));
    await flush();
    t.music.onState(st('question', { kind: 'fastest' }), st('reveal', { kind: 'fastest', ...wrong }));
    expect(t.music.covers('wrong')).toBe(true);
    expect(t.music.covers('correct')).toBe(false);
    expect(playing(t.sources).map(cueOf)).toEqual(expect.arrayContaining(['think', 'wrong']));
  });

  it('ducks the beds deeper than the stings while Timmy talks, and back', async () => {
    const t = host();
    t.music.onState(null, st('lobby'));
    await flush();
    const beds = playing(t.sources)[0].out!.out as FakeGain; // voice gain -> beds bus
    t.duck(true);
    expect(beds.gain.value).toBe(DUCK_BED);
    t.music.onState(st('lobby'), st('intro', { kind: 'fastest' }));
    const sting = t.sources.find((s) => cueOf(s) === 'sting-fastest')!;
    expect((sting.out!.out as FakeGain).gain.value).toBe(DUCK_STING);
    t.duck(false);
    expect(beds.gain.value).toBe(1);
    expect(DUCK_BED).toBeLessThan(0.45); // deeper than the effects (audio.ts DUCK)
  });

  it('the music level, lower with the voice on; off and mute stop it, and it comes back', async () => {
    const t = host();
    t.music.level = 0.5;
    t.music.voiceOn = false;
    expect(t.bus.gain.value).toBeCloseTo(0.5);
    t.music.voiceOn = true;
    expect(t.bus.gain.value).toBeLessThan(0.5);
    t.music.onState(null, st('scores', { kind: 'steal', index: 1 }));
    await flush();
    const first = playing(t.sources)[0];
    expect(cueOf(first)).toBe('scores');
    t.h.muted = true;
    t.music.tick(t.now());
    expect(first.stoppedAt).not.toBe(null);
    expect(playing(t.sources)).toHaveLength(0);
    t.h.muted = false;
    t.music.tick(t.now());
    await flush();
    expect(playing(t.sources).map(cueOf)).toEqual(['scores']);
    t.music.on = false;
    expect(playing(t.sources)).toHaveLength(0);
    t.music.on = true;
    await flush();
    expect(playing(t.sources).map(cueOf)).toEqual(['scores']);
  });

  it('waits for the sound to be unlocked and for the pause to end before starting', async () => {
    const t = host({ unlocked: false });
    t.music.onState(null, st('lobby'));
    await flush();
    expect(playing(t.sources)).toHaveLength(0);
    t.h.unlocked = true;
    t.music.tick(t.now());
    await flush();
    expect(playing(t.sources).map(cueOf)).toEqual(['lobby']);
    // paused: the context is suspended (everything holds where it is); nothing new starts
    t.h.paused = true;
    t.music.tick(t.now());
    expect(playing(t.sources)).toHaveLength(1);
    const p = host({ paused: true });
    p.music.onState(null, st('question', { kind: 'fastest', paused: { since: 1 } }));
    await flush();
    expect(playing(p.sources)).toHaveLength(0);
    p.h.paused = false;
    p.music.tick(p.now());
    await flush();
    expect(playing(p.sources).map(cueOf)).toEqual(['think']);
  });

  it('the bomb bed: three layers in step, crossfaded and sped up as it gets tense; the blast cuts it', async () => {
    const t = host();
    const q = (left: number) => st('question', { kind: 'bomb', index: 2, deadline: t.now() + left, bomb: { holderId: 'a', bombNumber: 1 } });
    t.music.onState(st('intro', { kind: 'bomb', index: 2 }), q(9000));
    await flush();
    const layers = playing(t.sources);
    expect(layers.map(cueOf)).toEqual(['bomb0', 'bomb1', 'bomb2']);
    expect(new Set(layers.map((s) => s.started!.when)).size).toBe(1);
    expect(layers.map((s) => s.out!.gain.value)).toEqual([dbToGain(MUSIC_DB.bomb0), 0, 0]);
    t.music.tick(t.now());
    expect(layers.map((s) => s.out!.gain.value)).toEqual([dbToGain(MUSIC_DB.bomb0), 0, 0]);
    // the holder has 2 s left
    const tense = q(2000);
    t.music.onState(q(9000), tense);
    t.music.tick(t.now());
    expect(layers.map((s) => s.out!.gain.value)).toEqual([0, 0, dbToGain(MUSIC_DB.bomb2)]);
    expect(layers.map((s) => s.playbackRate.value)).toEqual([BOMB_RATE[2], BOMB_RATE[2], BOMB_RATE[2]]);
    // the blast: the bed stops dead, the boom sting plays
    t.music.onState(tense, st('explode', { kind: 'bomb', index: 2 }));
    for (const s of layers) expect(s.stoppedAt! - t.ctx.currentTime).toBeLessThan(0.15);
    await flush();
    expect(t.sources.some((s) => cueOf(s) === 'boom' && s.started)).toBe(true);
  });

  it('the winner fanfare, then the game-over loop comes in over its end', async () => {
    const t = host();
    t.music.onState(null, st('scores', { kind: 'final', index: 4 })); // fetches the winner ahead
    await flush();
    t.music.onState(st('scores', { kind: 'final', index: 4 }), st('over'));
    expect(t.music.covers('winner')).toBe(true);
    await flush();
    const over = t.sources.find((s) => cueOf(s) === 'over')!;
    expect(over.started!.when).toBeCloseTo(t.ctx.currentTime + OVER_AFTER_WINNER_S);
  });

  it('the opening titles replace the lobby theme and ring on until the game starts', async () => {
    const t = host();
    t.music.onState(null, st('lobby'));
    await flush();
    t.music.opening(true);
    expect(t.music.covers('fanfare')).toBe(true);
    await flush();
    expect(playing(t.sources).map(cueOf)).toEqual(['opening']);
    t.music.opening(false); // Start sent; the room has not answered yet
    await flush();
    expect(playing(t.sources).map(cueOf)).toEqual(['opening']);
    t.music.onState(st('lobby'), st('intro', { kind: 'fastest' }));
    expect(playing(t.sources).map(cueOf)).toEqual(['sting-fastest']);
  });

  it('fetches each file once, ahead of need, and drops decoded music past the budget', async () => {
    const t = host();
    const states = [
      st('lobby'), st('intro', { kind: 'fastest' }), st('question', { kind: 'fastest' }), st('scores', { kind: 'fastest' }),
      st('intro', { kind: 'steal', index: 1 }), st('scores', { kind: 'steal', index: 1 }), st('intro', { kind: 'bomb', index: 2 }),
      st('question', { kind: 'bomb', index: 2 }), st('scores', { kind: 'bomb', index: 2 }), st('question', { kind: 'countdown', index: 3 }),
      st('scores', { kind: 'final', index: 4 }), st('over'),
    ];
    let prev: StateMsg | null = null;
    for (const s of states) {
      t.music.onState(prev, s);
      await flush();
      prev = s;
      const decoded = t.music.debug.decoded;
      const total = decoded.reduce((a, c) => a + CUE_INFO[c as CueId].seconds, 0);
      const wanted = wantedCues(s).reduce((a, c) => a + CUE_INFO[c].seconds, 0);
      expect(total).toBeLessThanOrEqual(Math.max(MUSIC_BUDGET_S, wanted) + 32);
    }
    // the lobby theme went once the game was under way, and came back for the next game
    expect(t.fetched.filter((f) => f === cueSrc('lobby')).length).toBe(2);
    // never the same file twice while it is kept
    expect(t.fetched.filter((f) => f === cueSrc('think')).length).toBe(1);
  });
});

describe('the hook in ShowAudio', () => {
  it('a music bus under the master, told when Timmy talks; covered effects are skipped', async () => {
    const { ctx, sources } = fakeCtx();
    const audio = new ShowAudio({ ctx: ctx as unknown as Ctx, fetch: async (src) => new TextEncoder().encode(src).buffer as ArrayBuffer, dom: false });
    const ducks: boolean[] = [];
    const io = audio.musicBus((on) => ducks.push(on))!;
    expect(io).not.toBe(null);
    expect((io.bus as unknown as FakeGain).out).not.toBe(null);
    await flush();
    audio.say('/audio/host/x.ogg');
    await flush();
    await flush();
    expect(ducks).toEqual([true]);
    audio.hush();
    expect(ducks).toEqual([true, false]);
    audio.sfxCover = (id) => id === 'fanfare';
    const before = sources.length;
    audio.sfx('fanfare');
    audio.sfx('buzz');
    await flush();
    expect(sources.slice(before).map((s) => s.buffer?.src)).toEqual(['/audio/sfx/buzz.ogg']);
    const buf = await audio.loadBuffer('/audio/music/think.ogg');
    expect(buf?.duration).toBe(CUE_INFO.think.seconds);
  });
});
