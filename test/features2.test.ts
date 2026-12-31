// Pause, the bomb round's right-answer flash, prefetching the next read-aloud and the TV's seen list:
// the host screen, phone and sound parts (the engine side is in test/engine.test.ts).
import { describe, expect, it } from 'vitest';
import { ROUND_NAMES, type PlayerView, type StateMsg } from '../src/shared/protocol';
import { renderScreen, toolbarHtml, type RenderCtx } from '../src/host/render';
import { DEFAULT_SETTINGS } from '../src/host/settings';
import { keyAction, KEY_HELP, KEY_HINT } from '../src/host/keys';
import { canFullscreen, mediaKey } from '../src/host/nav';
import { loadSeen, recordSeen, seenKey } from '../src/host/seen';
import { LinePicker, type Line } from '../src/host/lines';
import { momentsFor } from '../src/host/moments';
import { ShowAudio, VOICE_CACHE, type Ctx } from '../src/host/audio';
import { screenFor } from '../src/play/model';
import { MAX_SEEN } from '../src/shared/protocol';

const NOW = 1_800_000_000_000;
const players: PlayerView[] = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 1200, connected: true },
  { id: 'p2', name: 'Seán', avatar: 'sheep', score: 800, connected: true },
];
const question = { id: 'q1', category: 'places', difficulty: 2 as const, question: 'Which county is the Banner County?', choices: ['Clare', 'Kerry', 'Mayo', 'Cork'] as [string, string, string, string] };
const bombRound = { index: 2, kind: 'bomb' as const, name: ROUND_NAMES.bomb, total: 5, questionNumber: 1, questionCount: 3 };
const st = (o: Partial<StateMsg>): StateMsg => ({ type: 'state', phase: 'lobby', round: null, players, code: 'BHKQ', ...o });
const ctx = (over: Partial<RenderCtx> = {}): RenderCtx => ({ role: 'host', joinUrl: 'http://x/play?code=BHKQ', now: NOW, line: null, buzzing: [], settings: DEFAULT_SETTINGS, ...over });

describe('pause on the host screen', () => {
  const paused = st({ phase: 'question', round: { ...bombRound, kind: 'fastest', name: ROUND_NAMES.fastest, index: 0 }, question, deadline: NOW + 9_000, paused: { since: NOW } });

  it('a big Paused card over the frozen show, a Resume button on the host only', () => {
    const html = renderScreen(paused, ctx());
    expect(html).toContain('is-paused');
    expect(html).toContain('class="paused-overlay"');
    expect(html).toContain('>Paused<');
    expect(html).toMatch(/data-key="pause" data-nav="resume">Resume ▶ <kbd>K<\/kbd>/);
    const watch = renderScreen(paused, ctx({ role: 'watch' }));
    expect(watch).toContain('paused-overlay');
    expect(watch).not.toContain('data-nav="resume"');
    expect(renderScreen({ ...paused, paused: undefined }, ctx())).not.toContain('paused-overlay');
  });

  it('the timer digits render from the frozen clock', () => {
    // app.ts passes the paused-at time as `now`: 9 s left stays 9 s however long the pause
    expect(renderScreen(paused, ctx({ now: NOW }))).toMatch(/class="timer"[^>]*>9</);
  });

  it('the toolbar has a Pause button (K) after Next', () => {
    const tb = toolbarHtml();
    expect(tb).toMatch(/data-nav="tb-next".*data-nav="tb-pause".*data-nav="tb-settings"/);
    expect(tb).toContain('<span class="tb-label">Pause</span> <kbd>K</kbd>');
  });

  it('keys: K pauses in a game (P stays pub mode); the remote media keys', () => {
    expect(keyAction('k', 'question')).toBe('pause');
    expect(keyAction('K', 'reveal')).toBe('pause');
    expect(keyAction('k', 'lobby')).toBeNull();
    expect(keyAction('p', 'question')).toBe('pub');
    expect(KEY_HINT.pause).toBe('K');
    expect(KEY_HELP.some(([k]) => k.includes('K'))).toBe(true);
    expect(mediaKey({ key: 'MediaPlayPause' })).toBe('toggle');
    expect(mediaKey({ key: 'MediaPlay' })).toBe('play');
    expect(mediaKey({ key: 'MediaPause' })).toBe('pause');
    expect(mediaKey({ key: 'Unidentified', keyCode: 179 })).toBe('toggle');
    expect(mediaKey({ key: '', keyCode: 10252 })).toBe('toggle');
    expect(mediaKey({ keyCode: 415 })).toBe('play');
    expect(mediaKey({ key: 'Unidentified', keyCode: 19 })).toBe('pause');
    expect(mediaKey({ key: 'k', keyCode: 75 })).toBeNull();
    expect(mediaKey({ key: 'ArrowUp', keyCode: 38 })).toBeNull();
  });

  it('phones show "Paused" with nothing to press', () => {
    expect(screenFor({ ...paused, you: { id: 'p1', choice: null } }, 'p1')).toEqual({ screen: 'paused' });
    expect(screenFor({ ...paused, phase: 'over', results: { perPlayer: [], standings: [] } }, 'p1').screen).toBe('scores');
  });
});

describe('full screen in a WebView', () => {
  it('is offered only with the API there and enabled', () => {
    const fn = () => {};
    expect(canFullscreen({ fullscreenEnabled: true, documentElement: { requestFullscreen: fn } })).toBe(true);
    expect(canFullscreen({ webkitFullscreenEnabled: true, documentElement: { webkitRequestFullscreen: fn } })).toBe(true);
    expect(canFullscreen({ fullscreenEnabled: false, documentElement: { requestFullscreen: fn } })).toBe(false);
    expect(canFullscreen({ documentElement: { requestFullscreen: fn } })).toBe(false);
    expect(canFullscreen({ fullscreenEnabled: true, documentElement: {} })).toBe(false);
  });
});

describe('the bomb round: the right answer after a wrong one', () => {
  const flash = st({
    phase: 'reveal', round: bombRound, question: { ...question, answer: 0 }, deadline: NOW + 3_000, bomb: { holderId: 'p2', bombNumber: 1 },
    results: { questionId: 'q1', answer: 0, perPlayer: [{ playerId: 'p2', choice: 2, correct: false, delta: 0, ms: 2100 }] },
  });

  it('the TV highlights the right answer, the holder still holds the bomb, no chart or stickers', () => {
    const html = renderScreen(flash, ctx());
    expect(html).toMatch(/class="answer a0 right"/);
    expect(html).toMatch(/class="answer a2 wrong"/);
    expect(html).not.toContain('answers chart');
    expect(html).not.toContain('class="stickers"');
    expect(html).toContain('Wrong! Seán still has the bomb');
    expect(html).toMatch(/podium av-sheep[^"]*has-bomb/);
    const timeout = { ...flash, results: { ...flash.results!, perPlayer: [{ playerId: 'p2', choice: null, correct: false, delta: 0, ms: null }] } };
    expect(renderScreen(timeout, ctx())).toContain('Too slow! Seán still has the bomb');
  });

  it('Timmy: the wrong sound and a wrong line naming the holder, with the answer to fill in', () => {
    const prev = st({ phase: 'question', round: bombRound, question, bomb: { holderId: 'p2', bombNumber: 1 } });
    const m = momentsFor(prev, flash);
    expect(m).toContainEqual(expect.objectContaining({ sfx: 'wrong', pose: 'wrong', line: expect.objectContaining({ kind: 'wrong', vars: expect.objectContaining({ name: 'Seán', answer: 'Clare' }) }) }));
  });

  it('phones: the holder sees their result, the others the right answer', () => {
    expect(screenFor(flash, 'p2')).toMatchObject({ screen: 'result', correct: false, answerText: 'Clare' });
    expect(screenFor(flash, 'p1')).toEqual({ screen: 'wait', text: 'Wrong, Seán! It was Clare' });
  });

  it('a blast mid-question shows the answer on the TV and the phones', () => {
    const boom = st({ phase: 'explode', round: bombRound, question: { ...question, answer: 1 }, results: { questionId: 'q1', answer: 1, perPlayer: [], explosion: { playerId: 'p1', delta: -500 } } });
    expect(renderScreen(boom, ctx())).toMatch(/class="boom-answer">The answer was <span class="shape a1">.*<b>Kerry<\/b>/);
    expect(screenFor(boom, 'p2')).toMatchObject({ screen: 'boom', mine: false, answerText: 'Kerry' });
    const noQ = st({ phase: 'explode', round: bombRound, results: { perPlayer: [], explosion: { playerId: 'p1', delta: -500 } } });
    expect(renderScreen(noQ, ctx())).not.toContain('boom-answer');
    expect(screenFor(noQ, 'p2')).not.toHaveProperty('answerText');
  });
});

describe("the TV's seen list", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };

  it('records each asked question per level, newest last, no duplicates, capped', () => {
    const s = mem();
    recordSeen(s, 'adult', 'general-001');
    recordSeen(s, 'adult', 'general-002');
    recordSeen(s, 'adult', 'general-001');
    recordSeen(s, 'child', 'child-animals-001');
    recordSeen(s, 'adult', 'Bad Id!');
    expect(loadSeen(s, 'adult')).toEqual(['general-002', 'general-001']);
    expect(loadSeen(s, 'child')).toEqual(['child-animals-001']);
    for (let i = 0; i < MAX_SEEN + 20; i++) recordSeen(s, 'teen', `teen-general-${i}`);
    const teen = loadSeen(s, 'teen');
    expect(teen).toHaveLength(MAX_SEEN);
    expect(teen.at(-1)).toBe(`teen-general-${MAX_SEEN + 19}`);
  });

  it('survives a broken entry or no storage', () => {
    const s = mem();
    s.m.set(seenKey('adult'), '{not json');
    expect(loadSeen(s, 'adult')).toEqual([]);
    expect(loadSeen(null, 'adult')).toEqual([]);
    recordSeen(null, 'adult', 'general-001');
  });
});

describe('prefetching host lines', () => {
  const L = (id: string, kind: Line['kind'], text = id): Line => ({ id, kind, tone: 'family', text, audio: `/audio/host/${id}.ogg`, durationMs: 2000 });
  it('peek holds a line; the next pick of that kind says it', () => {
    const p = new LinePicker([L('w1', 'wrong'), L('w2', 'wrong'), L('w3', 'wrong')], () => 0.99);
    const held = p.peek('wrong', { pubMode: false })!;
    expect(p.peek('wrong', { pubMode: false })).toBe(held); // stable until said
    expect(p.pick('wrong', { pubMode: false, vars: {} })!.id).toBe(held.id);
    expect(p.pick('wrong', { pubMode: false, vars: {} })!.id).not.toBe(held.id);
  });
  it('a held line that cannot be filled is skipped', () => {
    const p = new LinePicker([L('w1', 'wrong', '{name}, no!'), L('w2', 'wrong', 'No!')], () => 0);
    expect(p.peek('wrong', { pubMode: false })!.id).toBe('w1');
    expect(p.pick('wrong', { pubMode: false, vars: {} })!.id).toBe('w2');
  });
});

// ---- sound: pause and prefetch against a tiny fake context
function fake() {
  const started: { src: string; offset?: number }[] = [];
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    onstatechange: null as null | (() => void),
    resume() {
      ctx.state = 'running';
      ctx.onstatechange?.();
      return Promise.resolve();
    },
    suspend() {
      ctx.state = 'suspended';
      ctx.onstatechange?.();
      return Promise.resolve();
    },
    createGain: () => ({ gain: { value: 1, setTargetAtTime() {}, cancelScheduledValues() {} }, connect() {} }),
    createBuffer: () => ({ duration: 0 }),
    createBufferSource() {
      const s = {
        buffer: null as null | { src: string },
        playbackRate: { value: 1, setTargetAtTime() {}, cancelScheduledValues() {} },
        onended: null,
        connect() {},
        start(_w?: number, offset?: number) {
          if (s.buffer?.src) started.push({ src: s.buffer.src, offset });
        },
        stop() {},
      };
      return s;
    },
    decodeAudioData: (d: ArrayBuffer) => Promise.resolve({ duration: 3, src: new TextDecoder().decode(d) }),
  };
  let t = 0;
  const fetched: string[] = [];
  const audio = new ShowAudio({
    ctx: ctx as unknown as Ctx,
    dom: false,
    now: () => t,
    fetch: (src) => {
      fetched.push(src);
      return Promise.resolve(new TextEncoder().encode(src).buffer as ArrayBuffer);
    },
  });
  return { ctx, audio, started, fetched, advance: (ms: number) => (t += ms) };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('ShowAudio: pause and prefetch', () => {
  it('pause suspends the context (no new sounds, no unlock on a key press); resume carries on', async () => {
    const f = fake();
    await flush();
    f.audio.pause();
    expect(f.ctx.state).toBe('suspended');
    expect(f.audio.paused).toBe(true);
    f.audio.unlock(); // a key press while paused
    expect(f.ctx.state).toBe('suspended');
    f.audio.sfx('buzz');
    await flush();
    expect(f.started.filter((s) => s.src.includes('sfx'))).toHaveLength(0);
    f.audio.resume();
    expect(f.ctx.state).toBe('running');
    expect(f.audio.paused).toBe(false);
  });

  it('a question read asked for while paused starts on resume from where the room stopped', async () => {
    const f = fake();
    await flush();
    f.audio.pause();
    f.audio.readAloud('/audio/q/q1.ogg', 0);
    await flush();
    expect(f.started).toHaveLength(0);
    f.advance(60_000); // a long pause does not count as being late
    f.audio.resume();
    await flush();
    await flush();
    expect(f.started).toEqual([{ src: '/audio/q/q1.ogg', offset: 0 }]);
  });

  it('prefetch fetches once in the chosen format and never evicts the clip playing', async () => {
    const f = fake();
    await flush();
    f.audio.readAloud('/audio/q/now.ogg', 0);
    await flush();
    await flush();
    f.audio.prefetch('/audio/q/next.ogg');
    f.audio.prefetch('/audio/q/next.ogg');
    expect(f.fetched.filter((s) => s === '/audio/q/next.ogg')).toHaveLength(1);
    for (let i = 0; i < VOICE_CACHE + 3; i++) f.audio.prefetch(`/audio/host/l${i}.ogg`);
    expect(f.audio.cachedVoice).toContain('/audio/q/now.ogg');
    expect(f.audio.cachedVoice.length).toBeLessThanOrEqual(VOICE_CACHE);
    // asking for a prefetched clip starts it without another fetch
    const before = f.fetched.length;
    f.audio.prefetch('/audio/q/soon.ogg');
    f.audio.readAloud('/audio/q/soon.ogg', 0);
    await flush();
    await flush();
    expect(f.fetched.length).toBe(before + 1);
    expect(f.started.at(-1)?.src).toBe('/audio/q/soon.ogg');
    const mp3 = new ShowAudio({ ctx: fake().ctx as unknown as Ctx, dom: false, format: 'mp3', fetch: (s) => (f.fetched.push(s), Promise.resolve(new ArrayBuffer(1))) });
    mp3.prefetch('/audio/q/x.ogg');
    expect(f.fetched).toContain('/audio/q/x.mp3');
  });
});
