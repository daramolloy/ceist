// The show's music (public/audio/music/, made by scripts/make-music.py; docs/host-screen.md "Music").
//
// A bed plays under each part of the show (the lobby theme, the thinking bed under the questions,
// the bomb's tension bed, the scoreboard jig, the game-over loop) and one-shot stings mark the big
// moments (the opening titles, each round's intro, the blast, the winner, a right or wrong answer).
// Which bed and which sting come from the room state, the same way setpieces.ts picks its
// animations from the change of state (app.ts calls onState with the old and the new one).
//
// It plays on its own bus under ShowAudio's master (audio.ts musicBus), so the volume, the mute
// button and the game's pause (the context is suspended) apply to it too. The beds duck deeper
// than the effects while Timmy talks, crossfade into each other, and stop while the music is off
// or the screen is muted (they start again with the part of the show that is on). The files are
// fetched and decoded once and the buffers reused; the ones the next part of the show needs are
// fetched ahead, and the decoded ones nobody will need soon are dropped past a budget (a TV stick).
import { ROUND_ORDER, type Pace, type RoundKind, type StateMsg, LEVEL_TIME_SCALE, PACE_TIME_SCALE } from '../shared/protocol';
import { dbToGain, type Buf, type Ctx, type Gain, type Source } from './audio';
import type { SfxId } from './sfx';

export const MUSIC_CUES = [
  'lobby', 'opening', 'think', 'bomb0', 'bomb1', 'bomb2', 'scores', 'over',
  'sting-fastest', 'sting-steal', 'sting-bomb', 'sting-picture', 'sting-countdown', 'sting-final',
  'boom', 'correct', 'wrong', 'winner',
] as const;
export type CueId = (typeof MUSIC_CUES)[number];

export const cueSrc = (id: CueId) => `/audio/music/${id}.ogg`;

/**
 * The loops' loop points (s into the file) and the one-shots' lengths, from public/audio/music/cues.json
 * (written by scripts/make-music.py; test/music.test.ts checks they match). A loop's file carries a
 * quarter second of run-on either side of the loop, so the loop points sit on continuous audio.
 */
export const CUE_INFO: Record<CueId, { seconds: number; loop?: [number, number] }> = {
  lobby: { seconds: 30.96775, loop: [0.25, 31.21775] },
  opening: { seconds: 15.853354 },
  think: { seconds: 20, loop: [0.25, 20.25] },
  bomb0: { seconds: 6.857146, loop: [0.25, 7.107146] },
  bomb1: { seconds: 6.857146, loop: [0.25, 7.107146] },
  bomb2: { seconds: 6.857146, loop: [0.25, 7.107146] },
  scores: { seconds: 16.551729, loop: [0.25, 16.801729] },
  over: { seconds: 17.777771, loop: [0.25, 18.027771] },
  'sting-fastest': { seconds: 5.01 },
  'sting-steal': { seconds: 4.790729 },
  'sting-bomb': { seconds: 5.568375 },
  'sting-picture': { seconds: 5.702292 },
  'sting-countdown': { seconds: 6.01 },
  'sting-final': { seconds: 6.052396 },
  boom: { seconds: 4.766479 },
  correct: { seconds: 3.21 },
  wrong: { seconds: 2.247604 },
  winner: { seconds: 9.61 },
};

/**
 * Each cue's level in dB, before the music level (default 0.7, about -3 dB) and VOICE_ON_DB. The files are
 * all at -16 LUFS, the voice's level: with the defaults the lobby theme plays about 8 dB under the voice,
 * the thinking bed about 14 dB under (subtle), the bomb and the scoreboard 9 to 11 dB under, the stings
 * about 6 dB under; and the beds duck another 11 dB while Timmy talks.
 */
export const MUSIC_DB: Record<CueId, number> = {
  lobby: -2, opening: 0, think: -8, bomb0: -5, bomb1: -4, bomb2: -3, scores: -4, over: -3,
  'sting-fastest': 0, 'sting-steal': 0, 'sting-bomb': 0, 'sting-picture': 0, 'sting-countdown': 0, 'sting-final': 0,
  boom: -1, correct: -3, wrong: -4, winner: 0,
};
/** With the host voice on the whole music sits this much lower (he talks over most of it). */
export const VOICE_ON_DB = -3;
/** The beds' gain while Timmy talks (the effects duck to audio.ts DUCK, 0.45): about -11 dB. */
export const DUCK_BED = 0.28;
/** The stings' gain while Timmy talks: they are the moment, so only a little. */
export const DUCK_STING = 0.6;
/** Under a right/wrong jingle the bed dips to this. */
export const JINGLE_DIP = 0.5;
/** Crossfade between beds (s), by pace: the snappier the game, the quicker the changes. */
export const XFADE_S: Record<Pace, number> = { relaxed: 1.0, normal: 0.7, snappy: 0.45 };
/** Beds fade out this fast when a sting cuts in (a hit wants silence under it). */
export const CUT_S = 0.15;
/** The game-over loop comes in this long after the winner's fanfare starts (over its ringing end). */
export const OVER_AFTER_WINNER_S = 7.4;
/** Decoded music kept (s of audio; a second of 48 kHz stereo is about 384 KB): about 35 MB. */
export const MUSIC_BUDGET_S = 90;
/** A sting whose file is not decoded within this long of its moment is dropped (late is worse than none). */
const STING_LATE_MS = 300;
/** The bomb bed's three intensity layers: playback rate per level (it speeds up and rises a little). */
export const BOMB_RATE = [1, 1.03, 1.06] as const;

export type BedId = 'lobby' | 'opening' | 'think' | 'bomb' | 'scores' | 'over';
export const BED_CUES: Record<BedId, readonly CueId[]> = {
  lobby: ['lobby'], opening: ['opening'], think: ['think'], bomb: ['bomb0', 'bomb1', 'bomb2'], scores: ['scores'], over: ['over'],
};

/** The bed for a state (opening: the titles are on). Null: no bed (the intro's sting, the blast). */
export function bedFor(s: StateMsg | null, opening = false): BedId | null {
  if (opening) return 'opening';
  if (!s) return null;
  const bomb = s.round?.kind === 'bomb';
  switch (s.phase) {
    case 'lobby':
      return 'lobby';
    case 'intro':
    case 'explode':
      return null;
    case 'question':
    case 'pass':
    case 'reveal':
      return bomb ? 'bomb' : 'think';
    case 'steal':
    case 'ready':
      return 'think';
    case 'scores':
    case 'awards': // the end-of-game award cards: the scoreboard's jig carries on
      return 'scores';
    case 'over':
      return 'over';
  }
  return null;
}

/** Each round's intro sting (a round kind added later gets the Fastest Finger one until it has its own). */
const STINGS: Partial<Record<string, CueId>> = {
  fastest: 'sting-fastest', steal: 'sting-steal', bomb: 'sting-bomb', picture: 'sting-picture', countdown: 'sting-countdown', final: 'sting-final',
};
export const stingFor = (kind: RoundKind): CueId => STINGS[kind] ?? 'sting-fastest';

const anyRight = (s: StateMsg) => (s.results?.perPlayer ?? []).some((p) => p.correct) || (s.results?.pot?.winners.length ?? 0) > 0;

/** The stings a change of state calls for (none on a reload: prev null). */
export function stingsFor(prev: StateMsg | null, next: StateMsg): CueId[] {
  if (!prev) return [];
  const changed = prev.phase !== next.phase;
  switch (next.phase) {
    case 'intro':
      return (changed || prev.round?.index !== next.round?.index) && next.round ? [stingFor(next.round.kind)] : [];
    case 'explode':
      return changed ? ['boom'] : [];
    case 'over':
      return changed ? ['winner'] : [];
    case 'reveal':
      return changed ? [anyRight(next) ? 'correct' : 'wrong'] : [];
  }
  return [];
}

/** The effect (audio.ts) a cue stands in for: while it plays, that effect is skipped. */
export const COVERS: Partial<Record<CueId, SfxId>> = {
  opening: 'fanfare', 'sting-fastest': 'fanfare', 'sting-steal': 'fanfare', 'sting-bomb': 'fanfare', 'sting-picture': 'fanfare', 'sting-countdown': 'fanfare', 'sting-final': 'fanfare',
  correct: 'correct', wrong: 'wrong', winner: 'winner',
};

/** The round after this one (rounds come from the start of ROUND_ORDER, the final always last), or null at the end. */
export function nextRoundKind(s: StateMsg): RoundKind | null {
  const r = s.round;
  if (!r) return ROUND_ORDER[0];
  if (r.index + 1 >= r.total) return null;
  return r.index + 1 === r.total - 1 ? 'final' : ROUND_ORDER[r.index + 1];
}

const roundCues = (k: RoundKind | null | undefined): CueId[] => (k === 'bomb' ? ['bomb0', 'bomb1', 'bomb2', 'boom', 'think'] : ['think', 'correct', 'wrong']);

/** The cues this state plays or will soon (fetched ahead; the rest may be dropped). */
export function wantedCues(s: StateMsg | null, opening = false): CueId[] {
  const out = new Set<CueId>();
  const add = (...c: CueId[]) => c.forEach((x) => out.add(x));
  if (opening) add('opening');
  if (!s || s.phase === 'lobby') {
    add('lobby', 'opening', stingFor(ROUND_ORDER[0]), ...roundCues(ROUND_ORDER[0]));
    return [...out];
  }
  const kind = s.round?.kind;
  switch (s.phase) {
    case 'intro':
      if (kind) add(stingFor(kind));
      add(...roundCues(kind), 'scores');
      break;
    case 'scores': {
      const n = nextRoundKind(s);
      add('scores');
      if (n) add(stingFor(n), ...roundCues(n));
      else add('winner', 'over');
      break;
    }
    case 'awards':
      add('scores', 'winner', 'over');
      break;
    case 'over':
      add('winner', 'over', 'lobby');
      break;
    default:
      add(...roundCues(kind), 'scores');
      if (!nextRoundKind(s)) add('winner');
  }
  return [...out];
}

/**
 * How tense the bomb bed is: 0, 1 or 2. Up as the holder's answer clock runs down (the bomb's wobble
 * on screen uses the same 6 s and 3 s), and up as the bomb gets old: the fuse is secret, but no fuse is
 * shorter than DEFAULT_TIMING.fuseMin (25 s, scaled by level and pace: worker/engine.ts), so past that
 * it could go any moment. `bombAge` is how long this bomb has been live (ms), null if unknown.
 */
export const FUSE_MIN_MS = 25_000;
export function bombIntensity(s: StateMsg, now: number, bombAge: number | null): 0 | 1 | 2 {
  if (s.round?.kind !== 'bomb' || (s.phase !== 'question' && s.phase !== 'pass')) return 0;
  let lvl = s.phase === 'pass' ? 1 : 0;
  if (s.deadline) {
    const left = s.deadline - Math.max(now, s.phase === 'question' ? (s.readUntil ?? 0) : 0);
    if (left <= 3000) lvl = 2;
    else if (left <= 6000) lvl = Math.max(lvl, 1);
  }
  if (bombAge !== null) {
    const level = s.settings?.level ?? 'adult';
    const pace = s.settings?.pace ?? 'normal';
    const min = FUSE_MIN_MS * (LEVEL_TIME_SCALE[level] ?? 1) * (PACE_TIME_SCALE[pace] ?? 1);
    if (bombAge >= min) lvl = 2;
    else if (bombAge >= min * 0.6) lvl = Math.max(lvl, 1);
  }
  return lvl as 0 | 1 | 2;
}

/** What ShowAudio offers the music (audio.ts; a fake in the tests). */
export interface MusicHost {
  musicBus(onDuck: (on: boolean) => void): { ctx: Ctx; bus: Gain } | null;
  loadBuffer(src: string): Promise<Buf | null>;
  readonly muted: boolean;
  readonly volume: number;
  readonly unlocked: boolean;
  readonly paused: boolean;
  sfxCover: ((id: SfxId) => boolean) | null;
}

type LoopSource = Source & { loop: boolean; loopStart: number; loopEnd: number };
interface Voice { cue: CueId; src: LoopSource; gain: Gain }
interface Bed { id: BedId; token: number; voices: Voice[] }

const T = (s: number) => s / 3; // setTargetAtTime's time constant for a fade of about s seconds

export class ShowMusic {
  private onV = true;
  private levelV = 0.7;
  private voiceOnV = true;
  private io: { ctx: Ctx; bus: Gain; beds: Gain; dip: Gain; stings: Gain } | null = null;
  private bufs = new Map<CueId, Promise<Buf | null>>();
  private ready = new Map<CueId, Buf>();
  private state: StateMsg | null = null;
  private openingOn = false;
  /** The titles ran and Start was sent: their music rings on (no lobby theme again) until the game starts. */
  private openingRanAt: number | null = null;
  private bed: Bed | null = null;
  private token = 0;
  private stings = new Set<Voice>();
  private covered = new Set<SfxId>();
  private intensity: 0 | 1 | 2 = 0;
  private bomb: { n: number; since: number } | null = null;
  /** When the over loop may come in (ctx time), after the winner's fanfare. */
  private overAt = 0;
  private wasSilent = true;
  private wasStartable = false;
  private now: () => number;

  constructor(private audio: MusicHost, deps: { now?: () => number } = {}) {
    this.now = deps.now ?? (() => Date.now());
    const io = audio.musicBus((on) => this.duck(on));
    if (io) {
      const { ctx, bus } = io;
      const beds = ctx.createGain();
      const dip = ctx.createGain();
      const stings = ctx.createGain();
      beds.connect(dip);
      dip.connect(bus);
      stings.connect(bus);
      this.io = { ctx, bus, beds, dip, stings };
      this.setLevel();
      audio.sfxCover = (id) => this.covered.has(id);
    }
  }

  /** Music on or off (settings). */
  get on() {
    return this.onV;
  }
  set on(v: boolean) {
    this.onV = v;
    this.refresh();
  }
  /** The music's own level, 0..1 (settings), under the screen's volume. */
  get level() {
    return this.levelV;
  }
  set level(v: number) {
    this.levelV = Math.min(1, Math.max(0, v));
    this.setLevel();
    this.refresh();
  }
  /** The host voice is on: the music sits lower (VOICE_ON_DB). */
  get voiceOn() {
    return this.voiceOnV;
  }
  set voiceOn(v: boolean) {
    this.voiceOnV = v;
    this.setLevel();
  }

  /** For tests and the debug overlay: the bed playing, its intensity, the cues decoded. */
  get debug() {
    return { bed: this.bed?.id ?? null, intensity: this.intensity, decoded: [...this.ready.keys()], fetching: [...this.bufs.keys()] };
  }

  /** The effects the music is standing in for at this moment (audio.ts skips them). */
  covers(id: SfxId) {
    return this.covered.has(id);
  }

  /** A new room state (before app.ts keeps it as the current one): the bed for it and the stings the change calls for. */
  onState(prev: StateMsg | null, next: StateMsg) {
    this.covered.clear();
    const now = this.now();
    // the bomb's age: from when this bomb (number) first showed, not counting a pause
    if (next.round?.kind === 'bomb' && next.bomb && (next.phase === 'question' || next.phase === 'pass')) {
      if (!this.bomb || this.bomb.n !== next.bomb.bombNumber) this.bomb = { n: next.bomb.bombNumber, since: prev ? now : Number.NaN };
    } else if (next.phase !== 'reveal') this.bomb = null;
    if (prev?.paused && !next.paused && this.bomb) this.bomb.since += now - prev.paused.since;
    if (next.phase !== 'lobby') this.openingRanAt = null;
    this.state = next;
    this.prefetch();
    const stings = this.startable() ? stingsFor(prev, next) : [];
    if (stings.length) {
      const bed = bedFor(next);
      // a hit wants the floor: the old bed gets out of the way fast (the blast cuts it dead)
      if (this.bed && this.bed.id !== bed) this.stopBed(next.phase === 'explode' ? 0.05 : CUT_S);
      for (const c of stings) this.sting(c);
    }
    this.refresh();
  }

  /** The opening titles start (true) or end (false: Start was pressed, or they were cut short). */
  opening(on: boolean) {
    if (on === this.openingOn) return;
    this.openingOn = on;
    this.covered.clear();
    if (on) {
      this.openingRanAt = this.now();
      this.prefetch();
      // the titles' music is the opening's fanfare
      if (this.startable() && this.ready.has('opening')) this.covered.add('fanfare');
    }
    this.refresh();
  }

  /** Every frame or so (app.ts): the bomb's tension, and picking up after a mute, an unlock or a settings change. */
  tick(gameNow: number) {
    const silent = this.silent();
    const startable = this.startable();
    if (silent !== this.wasSilent || startable !== this.wasStartable) this.refresh();
    const s = this.state;
    const b = this.bed;
    // (a wrong answer's flash of the right one keeps the tension where it was)
    if (!s || !b || b.id !== 'bomb' || !b.voices.length || this.audio.paused || s.phase === 'reveal') return;
    const age = this.bomb && Number.isFinite(this.bomb.since) ? this.now() - this.bomb.since : null;
    const lvl = bombIntensity(s, gameNow, age);
    if (lvl !== this.intensity) this.setIntensity(lvl);
  }

  // ---------------------------------------------------------------- internals

  private silent() {
    return !this.io || !this.onV || this.levelV <= 0 || this.audio.muted || this.audio.volume <= 0;
  }
  private startable() {
    return !this.silent() && this.audio.unlocked && !this.audio.paused;
  }

  private setLevel() {
    if (!this.io) return;
    const g = this.levelV * (this.voiceOnV ? dbToGain(VOICE_ON_DB) : 1);
    this.io.bus.gain.setTargetAtTime(g, this.io.ctx.currentTime, 0.05);
  }

  private duck(on: boolean) {
    if (!this.io) return;
    const t = this.io.ctx.currentTime;
    for (const [g, low] of [[this.io.beds, DUCK_BED], [this.io.stings, DUCK_STING]] as const) {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(on ? low : 1, t, on ? 0.05 : 0.3);
    }
  }

  private pace(): Pace {
    return this.state?.settings?.pace ?? 'relaxed';
  }

  /** Brings the bed in line with the show: stops it while silent, starts the one this part of the show wants. */
  private refresh() {
    const silent = this.silent();
    const startable = this.startable();
    this.wasSilent = silent;
    this.wasStartable = startable;
    if (silent) {
      this.stopBed(0.2);
      for (const v of [...this.stings]) this.stopVoice(v, 0.2);
      this.stings.clear();
      return;
    }
    if (!startable) return; // locked or paused: the bed starts (or carries on) once it can
    const ringing = this.openingRanAt !== null && this.now() - this.openingRanAt < 30_000;
    const titles = (this.openingOn || ringing) && (!this.state || this.state.phase === 'lobby');
    const want = bedFor(this.state, titles);
    if (this.bed?.id === want) return;
    // the titles' roll wants the lobby theme out of the way quickly
    if (this.bed) this.stopBed(want === 'opening' ? 0.3 : XFADE_S[this.pace()]);
    if (want) this.startBed(want);
  }

  private load(c: CueId): Promise<Buf | null> {
    let p = this.bufs.get(c);
    if (p) {
      // most recently used goes to the back (dropped last)
      this.bufs.delete(c);
      this.bufs.set(c, p);
      return p;
    }
    p = this.audio.loadBuffer(cueSrc(c)).then((b) => {
      if (b && this.bufs.get(c) === p) this.ready.set(c, b);
      return b;
    });
    this.bufs.set(c, p);
    return p;
  }

  /** Fetches what this part of the show will want, and drops decoded music past the budget that it won't. */
  private prefetch() {
    if (!this.io) return;
    const want = new Set(wantedCues(this.state, this.openingOn));
    for (const c of want) this.load(c);
    const playing = new Set<CueId>([...(this.bed?.voices ?? []).map((v) => v.cue), ...[...this.stings].map((v) => v.cue), ...(this.bed ? BED_CUES[this.bed.id] : [])]);
    let total = 0;
    for (const b of this.ready.values()) total += b.duration;
    for (const c of [...this.bufs.keys()]) {
      if (total <= MUSIC_BUDGET_S) break;
      if (want.has(c) || playing.has(c)) continue;
      total -= this.ready.get(c)?.duration ?? 0;
      this.bufs.delete(c);
      this.ready.delete(c);
    }
  }

  private startBed(id: BedId) {
    const io = this.io!;
    const token = ++this.token;
    const bed: Bed = { id, token, voices: [] };
    this.bed = bed;
    if (id === 'bomb') this.intensity = 0;
    const cues = BED_CUES[id];
    void Promise.all(cues.map((c) => this.load(c))).then((bufs) => {
      if (this.bed !== bed || this.token !== token) return;
      // muted, locked or paused meanwhile: start it again when it can; a missing file: no bed (until the next part of the show)
      if (!this.startable() || bufs.some((b) => !b)) {
        this.bed = null;
        return;
      }
      const { ctx } = io;
      let when = ctx.currentTime + 0.03;
      if (id === 'over') when = Math.max(when, this.overAt);
      const fadeIn = id === 'lobby' || id === 'over' ? 1.2 : id === 'opening' ? 0.02 : 0.35;
      const lvl = 0; // the bomb bed comes in calm; tick() raises it
      cues.forEach((c, k) => {
        const src = ctx.createBufferSource() as LoopSource;
        src.buffer = bufs[k];
        const info = CUE_INFO[c];
        if (info.loop) {
          src.loop = true;
          src.loopStart = info.loop[0];
          src.loopEnd = info.loop[1];
        }
        if (id === 'bomb') src.playbackRate.value = BOMB_RATE[lvl];
        const g = ctx.createGain();
        g.gain.value = 0;
        const target = dbToGain(MUSIC_DB[c]) * (id === 'bomb' ? (k === lvl ? 1 : 0) : 1);
        g.gain.setTargetAtTime(target, when, T(fadeIn));
        src.connect(g);
        g.connect(io.beds);
        src.start(when, info.loop ? info.loop[0] : 0);
        bed.voices.push({ cue: c, src, gain: g });
      });
    });
  }

  private stopBed(fadeS: number) {
    const b = this.bed;
    this.bed = null;
    this.token++;
    if (!b) return;
    for (const v of b.voices) this.stopVoice(v, fadeS);
  }

  private stopVoice(v: Voice, fadeS: number) {
    if (!this.io) return;
    const t = this.io.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, T(fadeS));
    try {
      v.src.stop(t + fadeS + 0.05);
    } catch {
      /* not started yet, or already stopped */
    }
  }

  /** The bomb bed's layers crossfade (in step: they all started together) and the tempo eases up. */
  private setIntensity(lvl: 0 | 1 | 2) {
    this.intensity = lvl;
    const b = this.bed;
    if (!b || !this.io) return;
    const t = this.io.ctx.currentTime;
    b.voices.forEach((v, k) => {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(k === lvl ? dbToGain(MUSIC_DB[v.cue]) : 0, t, T(0.4));
      v.src.playbackRate.cancelScheduledValues(t);
      v.src.playbackRate.setTargetAtTime(BOMB_RATE[lvl], t, T(0.6));
    });
  }

  /** A one-shot: now if its file is decoded (it then stands in for its effect), else when it is, if not late. */
  private sting(c: CueId) {
    const io = this.io;
    if (!io) return;
    const cover = COVERS[c];
    const go = (buf: Buf) => {
      const { ctx } = io;
      // a new sting cuts the last one (and a jingle the other jingle)
      for (const v of [...this.stings]) {
        this.stopVoice(v, 0.12);
        this.stings.delete(v);
      }
      const src = ctx.createBufferSource() as LoopSource;
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = dbToGain(MUSIC_DB[c]);
      src.connect(g);
      g.connect(io.stings);
      const v: Voice = { cue: c, src, gain: g };
      src.onended = () => this.stings.delete(v);
      const when = ctx.currentTime;
      src.start(when);
      this.stings.add(v);
      if (c === 'winner') this.overAt = when + OVER_AFTER_WINNER_S;
      if (c === 'correct' || c === 'wrong') {
        // the bed steps back under the jingle
        io.dip.gain.cancelScheduledValues(when);
        io.dip.gain.setTargetAtTime(JINGLE_DIP, when, 0.03);
        io.dip.gain.setTargetAtTime(1, when + 1.4, 0.4);
      }
    };
    const ready = this.ready.get(c);
    if (ready) {
      if (cover) this.covered.add(cover);
      return go(ready);
    }
    if (c === 'winner') this.overAt = io.ctx.currentTime + OVER_AFTER_WINNER_S;
    const asked = this.now();
    void this.load(c).then((buf) => {
      if (buf && this.startable() && this.now() - asked <= STING_LATE_MS) go(buf);
    });
  }
}
