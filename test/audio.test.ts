// The show's sound (src/host/audio.ts) against a fake Web Audio context: locked until
// a gesture, stale sounds dropped, superseded lines never start, question reads join
// at the room's point, ducking and levels.
import { describe, expect, it } from 'vitest';
import { chooseFormat, DUCK, dbToGain, formatSrc, pickToFit, SFX_DB, ShowAudio, voiceStartAt, type AudioFormat, type Ctx } from '../src/host/audio';
import { SFX } from '../src/host/sfx';

interface FakeSource {
  buffer: { duration: number; src: string } | null;
  started: { when?: number; offset?: number } | null;
  stopped: boolean;
  out: FakeGain | null;
  playbackRate: { value: number };
}
class FakeParam {
  value = 1;
  setTargetAtTime(v: number) {
    this.value = v;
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

function fakeCtx(state = 'suspended') {
  const sources: FakeSource[] = [];
  const ctx = {
    state,
    currentTime: 0,
    destination: {},
    onstatechange: null as null | (() => void),
    resume() {
      ctx.state = 'running';
      ctx.onstatechange?.();
      return Promise.resolve();
    },
    createGain: () => new FakeGain(),
    createBuffer: () => ({ duration: 0, src: 'silence' }),
    createBufferSource() {
      const s = {
        buffer: null as FakeSource['buffer'],
        started: null as FakeSource['started'],
        stopped: false,
        out: null as FakeGain | null,
        playbackRate: new FakeParam(),
        onended: null,
        connect(n: FakeGain) {
          s.out = n;
        },
        start(when?: number, offset?: number) {
          s.started = { when, offset };
        },
        stop() {
          s.stopped = true;
        },
      };
      sources.push(s as unknown as FakeSource);
      return s;
    },
    // the fake "file" is its duration in ms, as text
    decodeAudioData: (data: ArrayBuffer) => {
      const [src, ms] = new TextDecoder().decode(data).split('|');
      return Promise.resolve({ duration: Number(ms) / 1000, src });
    },
  };
  return { ctx, sources };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(state = 'suspended', durations: Record<string, number> = {}, opts: { format?: AudioFormat; noOgg?: boolean } = {}) {
  const { ctx, sources } = fakeCtx(state);
  let t = 0;
  const pending: Array<() => void> = [];
  let holdFetch = false;
  const fetched: string[] = [];
  if (opts.noOgg) {
    // an old Safari: says nothing useful, then fails to decode any Ogg
    const decode = ctx.decodeAudioData;
    ctx.decodeAudioData = (data: ArrayBuffer) =>
      new TextDecoder().decode(data).split('|')[0].endsWith('.ogg') ? Promise.reject(new Error('EncodingError')) : decode(data);
  }
  const audio = new ShowAudio({
    ctx: ctx as unknown as Ctx,
    dom: false,
    now: () => t,
    format: opts.format,
    fetch: (src) => {
      fetched.push(src);
      const data = new TextEncoder().encode(`${src}|${durations[src] ?? 3000}`).buffer as ArrayBuffer;
      if (!holdFetch) return Promise.resolve(data);
      return new Promise((r) => pending.push(() => r(data)));
    },
  });
  const played = () => sources.filter((s) => s.started && s.buffer && s.buffer.src !== 'silence');
  return {
    ctx,
    audio,
    played,
    fetched,
    advance: (ms: number) => (t += ms),
    hold: (v: boolean) => (holdFetch = v),
    release: () => pending.splice(0).forEach((f) => f()),
  };
}

describe('ShowAudio', () => {
  it('drops sound effects while the browser has the sound locked, plays them after a gesture', async () => {
    const s = setup();
    await flush();
    expect(s.audio.unlocked).toBe(false);
    s.audio.sfx('buzz');
    await flush();
    expect(s.played()).toHaveLength(0); // no burst of stale buzzes on unlock
    s.audio.unlock();
    expect(s.audio.unlocked).toBe(true);
    s.audio.sfx('buzz', 1.2);
    await flush();
    expect(s.played().map((x) => x.buffer!.src)).toEqual([SFX.buzz]);
    expect(s.played()[0].playbackRate.value).toBe(1.2);
    expect(s.played()[0].out!.gain.value).toBeCloseTo(dbToGain(SFX_DB.buzz));
  });

  it('overlapping effects each get their own source (no cloned elements)', async () => {
    const s = setup('running');
    await flush();
    s.audio.sfx('tick');
    s.audio.sfx('tick');
    s.audio.sfx('lock');
    await flush();
    expect(s.played()).toHaveLength(3);
  });

  it('respects the mute and volume settings', async () => {
    const s = setup('running');
    await flush();
    s.audio.sfxOn = false;
    s.audio.sfx('buzz');
    s.audio.sfxOn = true;
    s.audio.volume = 0;
    s.audio.sfx('buzz');
    s.audio.say('/a.ogg');
    await flush();
    expect(s.played()).toHaveLength(0);
    s.audio.voiceOn = false;
    s.audio.volume = 0.5;
    s.audio.say('/a.ogg');
    await flush();
    expect(s.played()).toHaveLength(0);
  });

  it('a line replaced before its clip loaded never starts (no two lines at once)', async () => {
    const s = setup('running');
    await flush();
    s.hold(true);
    s.audio.say('/one.ogg');
    s.audio.say('/two.ogg');
    s.release();
    await flush();
    await flush();
    expect(s.played().map((x) => x.buffer!.src)).toEqual(['/two.ogg']);
  });

  it('a new line fades out the old one and ducks the effects while he talks', async () => {
    const s = setup('running');
    await flush();
    s.audio.say('/one.ogg');
    await flush();
    await flush();
    const [first] = s.played();
    expect(first.started!.offset).toBe(0);
    // the sfx bus is the master's second child; check through a new effect's chain
    s.audio.sfx('correct');
    await flush();
    const fx = s.played()[1];
    expect((fx.out!.out as FakeGain).gain.value).toBe(DUCK);
    s.audio.say('/two.ogg');
    expect(first.stopped).toBe(true);
    expect(first.out!.gain.value).toBe(0); // faded, not cut
    s.audio.hush();
    expect((fx.out!.out as FakeGain).gain.value).toBe(1);
  });

  it('a question read asked for while locked starts on unlock at the point the room has reached', async () => {
    const s = setup('suspended', { '/audio/q/q1.ogg': 6000 });
    await flush();
    s.audio.readAloud('/audio/q/q1.ogg', 0);
    await flush();
    expect(s.played()).toHaveLength(0);
    s.advance(2000);
    s.audio.unlock();
    await flush();
    await flush();
    expect(s.played()[0].started!.offset).toBeCloseTo(2);
  });

  it('a host line that could not start for a while is dropped, not played late', async () => {
    const s = setup();
    await flush();
    s.audio.say('/one.ogg');
    s.advance(5000);
    s.audio.unlock();
    await flush();
    await flush();
    expect(s.played()).toHaveLength(0);
  });

  it('hush cancels a read still loading', async () => {
    const s = setup('running');
    await flush();
    s.hold(true);
    s.audio.readAloud('/audio/q/q2.ogg');
    s.audio.hush();
    s.release();
    await flush();
    await flush();
    expect(s.played()).toHaveLength(0);
  });

  it('sound effects sit under the voice, every effect has a level', () => {
    for (const id of Object.keys(SFX)) expect(SFX_DB[id as keyof typeof SFX]).toBeLessThan(0);
  });
});

describe('voiceStartAt', () => {
  it('question clips follow the room clock; host lines play from the top or not at all', () => {
    expect(voiceStartAt(true, 0, 100, 5000)).toBe(0);
    expect(voiceStartAt(true, 0, 2000, 5000)).toBe(2000);
    expect(voiceStartAt(true, 1500, 1000, 5000)).toBe(2500);
    expect(voiceStartAt(true, 0, 4500, 5000)).toBeNull();
    expect(voiceStartAt(false, 0, 300, 5000)).toBe(0);
    expect(voiceStartAt(false, 0, 4000, 5000)).toBeNull();
  });
});

describe('pickToFit', () => {
  it('takes the first line that fits the phase, else the shortest tried', () => {
    const queue = (ms: number[]) => () => (ms.length ? { durationMs: ms.shift()! } : null);
    expect(pickToFit(queue([6000, 4000, 3000]), 4500)).toEqual({ durationMs: 4000 });
    expect(pickToFit(queue([6000, 5500, 7000, 4700, 1000]), 4500)).toEqual({ durationMs: 4700 });
    // over by more than the slack (300 ms): it would be cut off mid-sentence, so nothing
    expect(pickToFit(queue([6000, 5500, 7000, 5200, 1000]), 4500)).toBeNull();
    expect(pickToFit(queue([6000, 5500, 7000, 5200]), 4500, 4, 1500)).toEqual({ durationMs: 5200 });
    expect(pickToFit(queue([3000, 2500]), 500)).toBeNull(); // reload with half a second left: say nothing
    expect(pickToFit(queue([]), 4500)).toBeNull();
    expect(pickToFit(queue([9000]), Infinity)).toEqual({ durationMs: 9000 });
  });
});

describe('MP3 fallback (Safari before 18.4 has no Ogg)', () => {
  const says = (answers: Record<string, string>) => (t: string) => answers[t] ?? '';
  it('picks Ogg only when the browser plays both Ogg Opus (voice) and Ogg Vorbis (effects)', () => {
    expect(chooseFormat(says({ 'audio/ogg; codecs="opus"': 'probably', 'audio/ogg; codecs="vorbis"': 'probably' }))).toBe('ogg');
    expect(chooseFormat(says({ 'audio/ogg; codecs="opus"': 'maybe', 'audio/ogg; codecs="vorbis"': 'maybe' }))).toBe('ogg');
    expect(chooseFormat(says({}))).toBe('mp3'); // Safari 17: ""
    expect(chooseFormat(says({ 'audio/ogg; codecs="vorbis"': 'probably' }))).toBe('mp3');
    expect(chooseFormat(says({ 'audio/ogg; codecs="opus"': 'probably' }))).toBe('mp3');
    expect(chooseFormat(() => { throw new Error('no'); })).toBe('mp3');
    expect(chooseFormat(null)).toBe('ogg'); // no DOM (tests): leave the paths alone
  });
  it('the MP3 sibling has the same path', () => {
    expect(formatSrc('/audio/q/child-animals-001.ogg', 'mp3')).toBe('/audio/q/child-animals-001.mp3');
    expect(formatSrc('/audio/host/intro-family-01.ogg', 'mp3')).toBe('/audio/host/intro-family-01.mp3');
    expect(formatSrc('/audio/sfx/buzz.ogg?v=2', 'mp3')).toBe('/audio/sfx/buzz.mp3?v=2');
    expect(formatSrc('/audio/sfx/buzz.ogg', 'ogg')).toBe('/audio/sfx/buzz.ogg');
    expect(formatSrc('/audio/host/x.mp3', 'mp3')).toBe('/audio/host/x.mp3');
  });
  it('in MP3 mode every effect, line and question read is fetched as .mp3', async () => {
    const s = setup('running', {}, { format: 'mp3' });
    await flush();
    s.audio.say('/audio/host/intro-family-01.ogg');
    await flush();
    await flush();
    expect(s.fetched.length).toBe(Object.keys(SFX).length + 1);
    expect(s.fetched.every((f) => f.endsWith('.mp3'))).toBe(true);
    expect(s.played().map((x) => x.buffer!.src)).toEqual(['/audio/host/intro-family-01.mp3']);
    expect(s.audio.format).toBe('mp3');
  });
  it('switches to MP3 when the browser claims Ogg but cannot decode it', async () => {
    const s = setup('running', {}, { noOgg: true });
    await flush();
    await flush();
    expect(s.audio.format).toBe('mp3');
    s.audio.sfx('buzz');
    s.audio.say('/audio/host/a.ogg');
    await flush();
    await flush();
    await flush();
    expect(s.played().map((x) => x.buffer!.src)).toEqual([SFX.buzz.replace('.ogg', '.mp3'), '/audio/host/a.mp3']);
  });
});

describe('mute (the big button / M)', () => {
  it('silences effects and the voice, and hides the "sound is off" prompt; unmuting restores the volume', async () => {
    const s = setup('running');
    await flush();
    s.audio.volume = 0.6;
    s.audio.muted = true;
    s.audio.sfx('buzz');
    await flush();
    expect(s.played()).toHaveLength(0);
    // the voice plays on silently, so an unmute mid-read is in step
    s.audio.readAloud('/audio/q/q1.ogg');
    await flush();
    await flush();
    const master = s.played()[0].out!.out as FakeGain; // voice gain -> voice bus
    expect(s.audio.muted).toBe(true);
    expect((master.out as FakeGain).gain.value).toBe(0);
    s.audio.muted = false;
    expect((master.out as FakeGain).gain.value).toBe(0.6);
    s.audio.sfx('buzz');
    await flush();
    expect(s.played()).toHaveLength(2);
  });
});
