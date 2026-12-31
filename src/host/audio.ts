// Sound effects and the host's voice, mixed with the Web Audio API.
//
// Browsers only allow sound after a user gesture (Chrome/Edge autoplay policy, Safari,
// iOS, most TV browsers). Until then the AudioContext is "suspended": sounds are
// dropped (a stale buzz is worse than none), a question being read waits and joins
// at the right point, and a "sound is off" button shows. The first click, tap or key
// press anywhere on the page unlocks it.
//
// Why not one <audio> element per sound (the first version): every play made a new
// element that re-fetched the file (the files are served with max-age=0, so each
// play waited for a revalidation round trip: late buzzes), iOS blocks each new
// element that was not started inside a gesture, and nothing could duck or fade.
// Here the sound effects are fetched and decoded once at start, and voice clips are
// decoded on demand (a few kept), so they start at once and seek exactly.
import { SFX, type SfxId } from './sfx';

/** Under this much into the read, play the clip from the top (normal delivery latency, clock skew). */
const RESUME_AFTER_MS = 500;
/** When resuming, skip the clip if less than this much reading is left: it would only run over the clock. */
const MIN_RESUME_LEFT_MS = 1000;
/** A host line that could not start within this long of being said (sound locked, slow fetch) is dropped: it is stale. */
const LINE_STALE_MS = 1500;
/** Sound effects play at this gain while Timmy talks, so the words stay clear. */
export const DUCK = 0.45;
/** Fade when a voice clip is cut off by the next one (no click, no half-word). */
const FADE_S = 0.12;
/**
 * Decoded voice clips kept (a 5 s clip is about 1 MB decoded): the one playing, the next question's
 * read (prefetched), the likely next host lines (prefetched) and a few recent ones.
 */
export const VOICE_CACHE = 8;
/** Cast clips kept decoded (castsound.ts): the room's buzz sounds and a few catchphrases, all under a second or two. */
export const CLIP_CACHE = 24;

/**
 * Per-effect level in dB, so the effects sit about 3 dB under the voice (-16 LUFS)
 * instead of up to 10 dB over it (buzz and wrong were measured at about -7 LUFS,
 * the host lines at -16.5 LUFS; short clicks by their peak). The big moments stay a
 * little louder.
 */
export const SFX_DB: Record<SfxId, number> = {
  buzz: -10,
  join: -9,
  lock: -8,
  question: -6,
  tick: -6,
  correct: -7,
  wrong: -12,
  steal: -9,
  fuse: -10,
  boom: -4,
  fanfare: -6,
  scores: -4,
  winner: -4,
  timeup: -8,
};
export const dbToGain = (db: number) => Math.pow(10, db / 20);

/**
 * Where to start a question clip, given the server time: ms into the clip, or null to not play it.
 * The clip runs from readUntil - readMs to readUntil.
 */
export function readAloudFrom(now: number, readUntil: number, readMs: number): number | null {
  const left = readUntil - now;
  if (left <= 0) return null;
  const elapsed = readMs - left;
  if (elapsed < RESUME_AFTER_MS) return 0;
  return left < MIN_RESUME_LEFT_MS ? null : elapsed;
}

/**
 * Ms from `now` until a question clip should start (0 = now, or already going). The read runs
 * readUntil - readMs .. readUntil; after a bomb pass the room holds a moment before it, so the
 * pass quip gets heard first.
 */
export const readStartsIn = (now: number, readUntil: number, readMs: number) => Math.max(0, readUntil - readMs - now);

/**
 * Where to start a voice clip that was asked for `lateMs` ago and could only start now.
 * Question clips (synced) follow the room clock: they join where the read is, or not at
 * all when under a second is left. Host lines play from the top if still fresh, else never.
 */
export function voiceStartAt(synced: boolean, fromMs: number, lateMs: number, clipMs: number): number | null {
  if (!synced) return lateMs <= LINE_STALE_MS ? 0 : null;
  return readAloudFrom(lateMs, clipMs - fromMs, clipMs);
}

/**
 * Picks a line that fits in `maxMs` (the time left in the phase), trying a few; else the
 * shortest one tried if it runs over by under `slackMs`, else nothing (a host that reloads
 * with a second of the phase left stays quiet). A line longer than its phase is cut off
 * mid-sentence by the next phase's line or the question read, so the slack stays within the
 * 300 ms the caller leaves before the phase ends. With the voice on, the talked-over phases
 * are sized so most lines fit (worker/engine.ts VOICE_TIMING, docs/host.md "Timing").
 */
export function pickToFit<L extends { durationMs: number }>(pick: () => L | null, maxMs: number, tries = 4, slackMs = 300): L | null {
  let best: L | null = null;
  for (let i = 0; i < tries; i++) {
    const l = pick();
    if (!l) break;
    if (l.durationMs <= maxMs) return l;
    if (!best || l.durationMs < best.durationMs) best = l;
  }
  return best && best.durationMs <= maxMs + slackMs ? best : null;
}

/**
 * The audio files are Ogg (Opus voice, Vorbis effects), each with an .mp3 sibling made by
 * scripts/make-mp3.mjs for browsers without Ogg: Safari (macOS, iPhone, iPad) before 18.4.
 */
export type AudioFormat = 'ogg' | 'mp3';

/** Ogg when the browser says it can play both Ogg Opus and Ogg Vorbis, else MP3. No answer at all (tests, no DOM): Ogg. */
export function chooseFormat(canPlayType: ((type: string) => string) | null | undefined): AudioFormat {
  if (!canPlayType) return 'ogg';
  const yes = (t: string) => {
    try {
      return /^(probably|maybe)$/.test(canPlayType(t));
    } catch {
      return false;
    }
  };
  return yes('audio/ogg; codecs="opus"') && yes('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
}

/** The file to fetch for `src` in that format: the .mp3 sibling of an .ogg (same path). */
export const formatSrc = (src: string, format: AudioFormat) => (format === 'mp3' ? src.replace(/\.ogg(?=$|[?#])/i, '.mp3') : src);

function browserFormat(): AudioFormat {
  if (typeof document === 'undefined') return 'ogg';
  try {
    const a = document.createElement('audio');
    return chooseFormat(typeof a.canPlayType === 'function' ? (t) => a.canPlayType(t) : null);
  } catch {
    return 'ogg';
  }
}

class DecodeError extends Error {}

// The parts of the Web Audio API used here (a fake one stands in for it in the tests).
export interface Param {
  value: number;
  setTargetAtTime(v: number, t: number, c: number): unknown;
  cancelScheduledValues(t: number): unknown;
}
export interface Gain {
  gain: Param;
  connect(n: unknown): unknown;
}
export interface Source {
  buffer: unknown;
  playbackRate: Param;
  onended: (() => void) | null;
  connect(n: unknown): unknown;
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}
export interface Buf {
  duration: number;
}
export interface Ctx {
  state: string;
  currentTime: number;
  destination: unknown;
  onstatechange: (() => void) | null;
  resume(): Promise<void>;
  /** Pauses the whole context (the game's pause): playing sources stop where they are. */
  suspend?(): Promise<void>;
  createGain(): Gain;
  createBufferSource(): Source;
  createBuffer(ch: number, len: number, rate: number): Buf;
  /** Promise form; Safari before 14.1 only has the callbacks (and returns nothing). */
  decodeAudioData(data: ArrayBuffer, ok?: (b: Buf) => void, fail?: (e: unknown) => void): Promise<Buf> | void;
}
export interface AudioDeps {
  ctx?: Ctx | null;
  fetch?: (src: string) => Promise<ArrayBuffer>;
  now?: () => number;
  /** Listen for gestures and show the "sound is off" button (the browser); false in tests. */
  dom?: boolean;
  /** Which files to fetch (default: what the browser says it plays, see chooseFormat). */
  format?: AudioFormat;
}

interface Voice {
  src: string;
  fromMs: number;
  at: number;
  synced: boolean;
  token: number;
}

export class ShowAudio {
  private sfxOnV = true;
  private voiceOnV = true;
  private volumeV = 0.8;
  private ctx: Ctx | null;
  private master: Gain | null = null;
  private sfxBus: Gain | null = null;
  private voiceBus: Gain | null = null;
  private sfxBufs = new Map<string, Promise<Buf | null>>();
  private voiceBufs = new Map<string, Promise<Buf | null>>();
  /** The cast's clips (castsound.ts): buzz sounds and catchphrases, decoded on first use, the last CLIP_CACHE kept. */
  private clipBufs = new Map<string, Promise<Buf | null>>();
  /** Catchphrases playing: Timmy's next line cuts them off. */
  private speechClips = new Set<{ src: Source; gain: Gain }>();
  private voice: { src: Source; gain: Gain; path: string } | null = null;
  private wanted: Voice | null = null;
  private token = 0;
  private fetchData: (src: string) => Promise<ArrayBuffer>;
  private now: () => number;
  private prompt: HTMLButtonElement | null = null;
  private failed = new Set<string>();
  private mutedV = false;
  private formatV: AudioFormat;
  /** The game is paused (this.now() when it was): the context is suspended and stays so until resume(). */
  private pausedAt: number | null = null;

  constructor(deps: AudioDeps = {}) {
    this.now = deps.now ?? (() => performance.now());
    this.formatV = deps.format ?? browserFormat();
    this.fetchData =
      deps.fetch ??
      (async (src) => {
        const r = await fetch(src);
        if (!r.ok) throw new Error(`${src}: ${r.status}`);
        return r.arrayBuffer();
      });
    this.ctx = deps.ctx !== undefined ? deps.ctx : makeContext();
    const c = this.ctx;
    if (c) {
      this.master = c.createGain();
      this.master.gain.value = this.volumeV;
      this.master.connect(c.destination);
      this.sfxBus = c.createGain();
      this.sfxBus.connect(this.master);
      this.voiceBus = c.createGain();
      this.voiceBus.connect(this.master);
      c.onstatechange = () => this.onStateChange();
      for (const src of Object.values(SFX)) this.sfxBufs.set(src, this.decode(src));
    }
    if (deps.dom ?? typeof document !== 'undefined') this.attachDom();
  }

  get volume() {
    return this.volumeV;
  }
  set volume(v: number) {
    this.volumeV = v;
    this.setMaster();
    this.updatePrompt();
  }
  /**
   * Mutes everything on this screen (the mute button). Voice clips go on playing silently
   * underneath, so unmuting in the middle of a question read picks it up in step.
   */
  get muted() {
    return this.mutedV;
  }
  set muted(v: boolean) {
    this.mutedV = v;
    this.setMaster();
    this.updatePrompt();
  }
  /** 'mp3' once the browser turned out not to play Ogg. */
  get format() {
    return this.formatV;
  }
  private setMaster() {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.mutedV ? 0 : this.volumeV, this.ctx.currentTime, 0.02);
  }
  get sfxOn() {
    return this.sfxOnV;
  }
  set sfxOn(v: boolean) {
    this.sfxOnV = v;
    this.updatePrompt();
  }
  get voiceOn() {
    return this.voiceOnV;
  }
  set voiceOn(v: boolean) {
    this.voiceOnV = v;
    if (!v) {
      this.hush();
      this.stopSpeechClips();
    }
    this.updatePrompt();
  }

  /** The game's pause is on (see pause()). */
  get paused() {
    return this.pausedAt !== null;
  }

  /**
   * The game is paused: suspend the context, so Timmy stops mid-word and the clip (and any sound
   * effect still ringing) carries on from exactly there on resume(); new sounds are dropped meanwhile.
   * A clip still waiting to start keeps its place in the room's clock (resume() moves it on).
   */
  pause() {
    if (this.pausedAt !== null) return;
    this.pausedAt = this.now();
    this.ctx?.suspend?.().catch(() => {});
    this.updatePrompt();
  }

  resume() {
    if (this.pausedAt === null) return;
    const by = this.now() - this.pausedAt;
    this.pausedAt = null;
    if (this.wanted) this.wanted.at += by;
    this.ctx?.resume().catch(() => {});
    this.updatePrompt();
  }

  /**
   * Fetch and decode a voice clip ahead of time (the next question's read, a likely host line), in the
   * format this browser plays, so it starts at once when asked for. Never pushes out the clip that is
   * playing or about to play.
   */
  prefetch(src: string) {
    if (!this.ctx || !src || this.failed.has(src)) return;
    if (this.voiceBufs.has(src)) return this.touch(src);
    this.cacheVoice(src);
  }

  /** Clips decoded or on their way (oldest first), for tests. */
  get cachedVoice(): string[] {
    return [...this.voiceBufs.keys()];
  }

  /** For the ?debug=1 overlay (debug.ts): the AudioContext and how many clips are decoded or on their way. */
  get debug(): { ctx: unknown; voice: number; sfx: number; clips: number } {
    return { ctx: this.ctx, voice: this.voiceBufs.size, sfx: this.sfxBufs.size, clips: this.clipBufs.size };
  }

  /** True once the browser lets the page make sound. */
  get unlocked() {
    return this.ctx?.state === 'running';
  }

  /** Call from inside a user gesture (click, tap, key): starts the sound. */
  unlock() {
    const c = this.ctx;
    // a key press while the game is paused must not start the sound again
    if (!c || c.state === 'running' || this.pausedAt !== null) return;
    // iOS: plays through the ring/silent switch like a video would (Safari 17+), not as a muted "ambient" sound
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { audioSession?: { type: string } }) : null;
    if (nav?.audioSession) {
      try {
        nav.audioSession.type = 'playback';
      } catch {
        /* older Safari */
      }
    }
    c.resume().catch(() => {});
    // older iOS only unlocks once a sound is started inside the gesture: a silent one
    try {
      const s = c.createBufferSource();
      s.buffer = c.createBuffer(1, 1, 22050);
      s.connect(c.destination);
      s.start(0);
    } catch {
      /* ignore */
    }
  }

  /** An effect, `db` above or below its own level (SFX_DB). */
  sfx(id: SfxId, rate = 1, db = 0) {
    const c = this.ctx;
    if (!c || !this.sfxOn || this.mutedV || this.volumeV <= 0 || c.state !== 'running' || this.pausedAt !== null) return;
    // the music is playing its own version of this one (a round sting for the fanfare, a jingle): music.ts
    if (this.sfxCover?.(id)) return;
    const p = this.sfxBufs.get(SFX[id]);
    if (!p) return;
    const asked = this.now();
    p.then((buf) => {
      // still decoding at start (a sound in the first second): play it only if it is not late
      if (!buf || !this.sfxOn || this.mutedV || c.state !== 'running' || this.now() - asked > 250) return;
      const s = c.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = rate;
      const g = c.createGain();
      g.gain.value = dbToGain(SFX_DB[id] + db);
      s.connect(g);
      g.connect(this.sfxBus!);
      s.start();
    });
  }

  /** Timmy is talking, or a line of his is waiting to start (castsound.ts never starts a catchphrase over him). */
  get talking(): boolean {
    return !!this.voice || !!this.wanted;
  }

  /**
   * A cast clip at `db` (castsound.ts): a character's buzz sound on the effects bus (ducked under Timmy like any
   * effect), or with `speech` a catchphrase on the voice bus, which needs the voice on and which Timmy's next line
   * cuts off. Dropped like an effect while the sound is off, locked or paused, or if it could not start at once.
   */
  clip(src: string, db: number, opts: { speech?: boolean } = {}) {
    const c = this.ctx;
    const speech = !!opts.speech;
    const on = () => (speech ? this.voiceOnV : this.sfxOn) && !this.mutedV && this.volumeV > 0 && c?.state === 'running' && this.pausedAt === null;
    if (!c || !src || this.failed.has(src) || !on()) return;
    let p = this.clipBufs.get(src);
    if (p) this.clipBufs.delete(src);
    else p = this.decode(src);
    this.clipBufs.set(src, p);
    for (const k of this.clipBufs.keys()) if (this.clipBufs.size > CLIP_CACHE && k !== src) this.clipBufs.delete(k);
    const asked = this.now();
    p.then((buf) => {
      if (!buf || !on() || this.now() - asked > (speech ? LINE_STALE_MS : 250) || (speech && this.talking)) return;
      const s = c.createBufferSource();
      s.buffer = buf;
      const g = c.createGain();
      g.gain.value = dbToGain(db);
      s.connect(g);
      g.connect((speech ? this.voiceBus : this.sfxBus)!);
      if (speech) {
        const h = { src: s, gain: g };
        this.speechClips.add(h);
        s.onended = () => this.speechClips.delete(h);
      }
      s.start();
    });
  }

  private stopSpeechClips() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const h of this.speechClips) {
      h.gain.gain.setTargetAtTime(0, t, FADE_S / 4);
      try {
        h.src.stop(t + FADE_S);
      } catch {
        /* already stopped */
      }
    }
    this.speechClips.clear();
  }

  /** Timmy says a host line (cuts off, with a short fade, whatever he was saying). */
  say(src: string) {
    this.request(src, 0, false);
  }

  /**
   * Timmy reads a question aloud (public/audio/q/<id>.ogg), from `fromMs` into the clip
   * (a host that reloads mid-read picks up where the room is). Cuts off any host line still talking.
   * If the sound is still locked, the read starts when it is unlocked, at the point the room has reached.
   */
  readAloud(src: string, fromMs = 0) {
    this.request(src, fromMs, true);
  }

  hush() {
    this.token++;
    this.wanted = null;
    this.stopVoice();
  }

  private request(src: string, fromMs: number, synced: boolean) {
    this.hush();
    if (!this.ctx || !this.voiceOnV || !src || this.volumeV <= 0) return;
    this.wanted = { src, fromMs, at: this.now(), synced, token: this.token };
    if (!this.voiceBufs.has(src)) this.cacheVoice(src);
    if (this.unlocked) void this.startWanted();
  }

  private cacheVoice(src: string) {
    this.voiceBufs.set(src, this.decode(src));
    // drop the least recently used, but never the clip playing or the one waiting to start
    const keep = new Set([this.voice?.path, this.wanted?.src, src]);
    for (const k of [...this.voiceBufs.keys()]) {
      if (this.voiceBufs.size <= VOICE_CACHE) break;
      if (!keep.has(k)) this.voiceBufs.delete(k);
    }
  }

  /** Marks a cached clip as just used (it goes to the back of the eviction queue). */
  private touch(src: string) {
    const p = this.voiceBufs.get(src);
    if (!p) return;
    this.voiceBufs.delete(src);
    this.voiceBufs.set(src, p);
  }

  private async startWanted() {
    const w = this.wanted;
    const c = this.ctx;
    if (!w || !c) return;
    if (!this.voiceBufs.has(w.src)) this.cacheVoice(w.src);
    else this.touch(w.src);
    const buf = await this.voiceBufs.get(w.src)!;
    // superseded, hushed, or locked again while it decoded
    if (w.token !== this.token || this.wanted !== w || !buf || c.state !== 'running') return;
    const clipMs = buf.duration * 1000;
    const from = voiceStartAt(w.synced, w.fromMs, this.now() - w.at, clipMs);
    this.wanted = null;
    if (from === null) return;
    const s = c.createBufferSource();
    s.buffer = buf;
    const g = c.createGain();
    s.connect(g);
    g.connect(this.voiceBus!);
    const v = { src: s, gain: g, path: w.src };
    s.onended = () => {
      if (this.voice === v) {
        this.voice = null;
        this.duck(false);
      }
    };
    s.start(0, from / 1000);
    this.voice = v;
    this.stopSpeechClips(); // Timmy first: a character's catchphrase gives way
    this.duck(true);
  }

  private stopVoice() {
    const v = this.voice;
    this.voice = null;
    if (!v || !this.ctx) return;
    const t = this.ctx.currentTime;
    v.gain.gain.setTargetAtTime(0, t, FADE_S / 4);
    try {
      v.src.stop(t + FADE_S);
    } catch {
      /* already stopped */
    }
    this.duck(false);
  }

  private duck(on: boolean) {
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.cancelScheduledValues(this.ctx.currentTime);
      this.sfxBus.gain.setTargetAtTime(on ? DUCK : 1, this.ctx.currentTime, on ? 0.03 : 0.25);
    }
    for (const f of this.duckers) f(on);
  }

  // ---------------------------------------------------------------- the music's hook (music.ts)
  private duckers: Array<(on: boolean) => void> = [];
  /** An effect the music is playing its own version of right now (music.ts): sfx() skips it. */
  sfxCover: ((id: SfxId) => boolean) | null = null;

  /**
   * A bus for the music (music.ts), under the master: the volume, the mute and the game's pause apply to
   * it. `onDuck` hears when Timmy starts (true) and stops (false) talking. Null without Web Audio.
   */
  musicBus(onDuck: (on: boolean) => void): { ctx: Ctx; bus: Gain } | null {
    if (!this.ctx || !this.master) return null;
    const bus = this.ctx.createGain();
    bus.connect(this.master);
    this.duckers.push(onDuck);
    return { ctx: this.ctx, bus };
  }

  /** Fetches and decodes a file in this browser's format (the MP3 sibling where Ogg won't play); null if it can't be played. */
  loadBuffer(src: string): Promise<Buf | null> {
    return this.decode(src);
  }

  private decode(src: string): Promise<Buf | null> {
    const c = this.ctx;
    if (!c) return Promise.resolve(null);
    const fmt = this.formatV;
    return this.load(c, formatSrc(src, fmt))
      .catch((err) => {
        // the browser said it plays Ogg but cannot decode it (some Safari builds): MP3 from now on
        if (fmt === 'ogg' && err instanceof DecodeError && formatSrc(src, 'mp3') !== src) {
          if (this.formatV === 'ogg') console.warn('sound: this browser cannot decode Ogg, using MP3');
          this.formatV = 'mp3';
          return this.load(c, formatSrc(src, 'mp3'));
        }
        throw err;
      })
      .catch((err) => {
        // a missing clip (404) or a format the browser cannot decode (Ogg on an old Safari): say so once
        if (!this.failed.has(src)) console.warn('sound: cannot play', src, err);
        this.failed.add(src);
        this.voiceBufs.delete(src);
        return null;
      });
  }

  private async load(c: Ctx, url: string): Promise<Buf> {
    const data = await this.fetchData(url);
    try {
      return await new Promise<Buf>((ok, fail) => {
        const p = c.decodeAudioData(data, ok, fail);
        if (p && typeof p.then === 'function') p.then(ok, fail);
      });
    } catch (err) {
      throw new DecodeError(`${url}: ${String(err)}`);
    }
  }

  private onStateChange() {
    if (this.unlocked && this.wanted) void this.startWanted();
    this.updatePrompt();
  }

  private attachDom() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const go = () => this.unlock();
    // the events browsers count as a user activation
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) window.addEventListener(ev, go, { capture: true, passive: true });
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sound-prompt';
    b.textContent = 'Sound is off: click, tap or press any key to turn it on';
    b.setAttribute(
      'style',
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:1000;padding:14px 26px;border:0;border-radius:999px;' +
        'background:#ffd23f;color:#1a1033;font:700 20px/1.2 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);cursor:pointer',
    );
    b.hidden = true;
    b.addEventListener('click', go);
    const mount = () => document.body.appendChild(b);
    if (document.body) mount();
    else addEventListener('DOMContentLoaded', mount, { once: true });
    this.prompt = b;
    // give an engaged site a moment to start without a gesture before asking
    setTimeout(() => this.updatePrompt(), 600);
  }

  private updatePrompt() {
    if (!this.prompt || !this.ctx) return;
    const wantsSound = (this.sfxOn || this.voiceOnV) && this.volumeV > 0 && !this.mutedV;
    // suspended for the game's pause is not "locked": no prompt
    this.prompt.hidden = this.unlocked || !wantsSound || this.pausedAt !== null;
  }
}

/**
 * The output buffer the context asks for, in seconds. The browser default ('interactive',
 * about 10 ms) is made for games and synths: on a TV's weak CPU, with the show's animations
 * busy, the audio thread misses some of those 10 ms deadlines and the voice judders (a click
 * or gap every second or two). 100 ms is a show, not an instrument: buzzes land a tenth of a
 * second later (TVs add more than that themselves) and the voice plays clean under load.
 * Measured in headless Chromium with the CPU overloaded: 27 underruns in 50 s at the default,
 * none at 0.1 (docs/host-screen.md "Sound and animation on a TV").
 */
export const LATENCY_S = 0.1;

/** ?latency=interactive|balanced|playback|<seconds> overrides LATENCY_S (trying things on a TV). */
export function latencyHint(search: string): number | 'interactive' | 'balanced' | 'playback' {
  const v = new URLSearchParams(search).get('latency');
  if (v === 'interactive' || v === 'balanced' || v === 'playback') return v;
  const s = Number(v);
  return v && Number.isFinite(s) && s > 0 && s <= 1 ? s : LATENCY_S;
}

function makeContext(): Ctx | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: new (o?: object) => Ctx; webkitAudioContext?: new () => Ctx };
  const C = w.AudioContext ?? w.webkitAudioContext;
  if (!C) return null;
  // the device's own sample rate (no sampleRate option): a forced rate is resampled live on every
  // buffer; decodeAudioData already converts the 48 kHz Opus to the device rate once, off the main thread
  try {
    return new C({ latencyHint: latencyHint(location.search) });
  } catch {
    try {
      return new C();
    } catch {
      return null;
    }
  }
}
