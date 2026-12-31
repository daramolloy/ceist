// The cast's own sounds on the TV (docs/host-screen.md, "The cast": sounds). Every character has a buzz-in sound
// (synthesised, scripts/cast_buzz.py) and a few voiced catchphrases in its own designed voice (right, wrong, win;
// scripts/build_cast.py, content/cast/lines.src.txt), listed in content/cast/cast.json.
//
// - A buzz (the lobby BUZZ! button) or an answer locked in plays that player's character sound, with the generic
//   buzzer quietly under it (on the effects bus, so it ducks under Timmy like every effect).
// - Now and then a catchphrase: the best right answer (or the first wrong one) at the reveal, the bomb's victim,
//   the winner at game over. Timmy always comes first: a catchphrase only starts after his line has finished, only
//   if it ends before the phase does, at most one every CATCH_GAP_MS (and only CATCH_CHANCE of the reveals), and
//   his next line cuts it off (audio.ts). The winner's line is not left to chance.
import type { StateMsg } from '../shared/protocol';
import { leader } from './moments';

export type CatchKind = 'right' | 'wrong' | 'win';
export interface CastLine {
  id: string;
  kind: CatchKind;
  text: string;
  audio: string;
  durationMs: number;
}
export interface CastSounds {
  name?: string;
  buzz?: { audio: string; durationMs: number };
  lines: CastLine[];
}
export interface CastManifest {
  characters: Record<string, CastSounds>;
}

const found = import.meta.glob('../../content/cast/cast.json', { eager: true, import: 'default' }) as Record<string, CastManifest>;
/** The built manifest (empty before scripts/build_cast.py has run: then every buzz is the generic one). */
export const CAST_SOUNDS: CastManifest = Object.values(found)[0] ?? { characters: {} };

/** A character's buzz sound plays at this level (the files are at -16 LUFS, like the voice; the effects sit ~1-3 dB under it). */
export const CAST_BUZZ_DB = -2;
/** The generic buzzer under a character's buzz, relative to its own SFX_DB level. */
export const BUZZ_UNDER_DB = -9;
/** Catchphrases play a little under Timmy's level (both are -16 LUFS files). */
export const CATCH_DB = -2;
/** Character buzzes closer together than this (a room locking in at once) play only the first. */
export const BUZZ_GAP_MS = 140;
/** At most one catchphrase this often (the winner's excepted)... */
export const CATCH_GAP_MS = 25_000;
/** ...and only at this share of the moments that could have one. */
export const CATCH_CHANCE = 0.35;
/** Silence after Timmy stops before a character pipes up, and the margin before the phase ends. */
export const AFTER_TIMMY_MS = 250;
export const PHASE_MARGIN_MS = 300;

/** Who might say what, for a state change: the character, the kind of line, and the moment it belongs to. */
export interface CatchCue {
  playerId: string;
  kind: CatchKind;
  /** The moment (phase plus question/round), so a cue that waited and is no longer current is dropped. */
  key: string;
}

const momentKey = (s: StateMsg) => `${s.phase}:${s.round?.index ?? ''}:${s.question?.id ?? ''}`;

/** The players whose answer just locked in (in the order they answered). */
export function newLocks(prev: StateMsg | null, next: StateMsg): string[] {
  if (next.phase !== 'question' || !prev || prev.phase !== 'question' || prev.question?.id !== next.question?.id) return [];
  const had = new Set(prev.answered ?? []);
  return (next.answered ?? []).filter((id) => !had.has(id));
}

/** The catchphrase a state change could call for, if any. */
export function catchCue(prev: StateMsg | null, next: StateMsg): CatchCue | null {
  if (!prev || prev.phase === next.phase) return null;
  const key = momentKey(next);
  switch (next.phase) {
    case 'reveal': {
      const per = next.results?.perPlayer ?? [];
      const right = per.filter((p) => p.correct).sort((a, b) => b.delta - a.delta);
      if (right[0]) return { playerId: right[0].playerId, kind: 'right', key };
      const pot = next.results?.pot?.winners[0];
      if (pot) return { playerId: pot, kind: 'right', key };
      const wrong = per.filter((p) => p.choice !== null && !p.correct).sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
      return wrong[0] ? { playerId: wrong[0].playerId, kind: 'wrong', key } : null;
    }
    case 'explode': {
      const id = next.results?.explosion?.playerId;
      return id ? { playerId: id, kind: 'wrong', key } : null;
    }
    case 'over': {
      const w = leader(next.players);
      return w ? { playerId: w.id, kind: 'win', key } : null;
    }
    default:
      return null;
  }
}

/** When a line of `durationMs` can start: after Timmy (voiceUntil) and a breath, ending before `limit`; else null. */
export function catchSlot(now: number, voiceUntil: number, limit: number, durationMs: number): number | null {
  const at = Math.max(now, voiceUntil + AFTER_TIMMY_MS);
  return at + durationMs <= limit ? at : null;
}

/** A line of that kind that fits in maxMs, not the one this character said last; null if none. */
export function pickLine(lines: readonly CastLine[], kind: CatchKind, maxMs: number, lastId: string | undefined, rnd: () => number): CastLine | null {
  const fit = lines.filter((l) => l.kind === kind && l.durationMs <= maxMs);
  const fresh = fit.length > 1 ? fit.filter((l) => l.id !== lastId) : fit;
  return fresh.length ? fresh[Math.floor(rnd() * fresh.length) % fresh.length] : null;
}

/** Rate limit: one catchphrase per CATCH_GAP_MS, a CATCH_CHANCE coin toss for right and wrong; the winner always. */
export class CatchGate {
  private last = -Infinity;
  constructor(
    private gapMs = CATCH_GAP_MS,
    private chance = CATCH_CHANCE,
  ) {}
  allow(now: number, kind: CatchKind, rnd: () => number): boolean {
    if (kind === 'win') return true;
    return now - this.last >= this.gapMs && rnd() < this.chance;
  }
  used(now: number) {
    this.last = now;
  }
}

/** What castsound needs from the mixer (src/host/audio.ts ShowAudio). */
export interface CastAudio {
  clip(src: string, db: number, opts?: { speech?: boolean }): void;
  sfx(id: 'buzz', rate?: number, db?: number): void;
  readonly talking: boolean;
}
export interface CastSoundDeps {
  audio: CastAudio;
  manifest?: CastManifest;
  rnd?: () => number;
  /** Local clock (ms), for the buzz gap. */
  clock?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (t: unknown) => void;
}

export class CastSound {
  private audio: CastAudio;
  private manifest: CastManifest;
  private rnd: () => number;
  private clock: () => number;
  private setT: (fn: () => void, ms: number) => unknown;
  private clearT: (t: unknown) => void;
  private gate = new CatchGate();
  private lastBuzz = -Infinity;
  private lastLine = new Map<string, string>();
  private timer: unknown = null;
  private pendingKey: string | null = null;
  /** Server time a scheduled or playing catchphrase ends (0: none), so Timmy's next optional line can wait for it. */
  busyUntil = 0;

  constructor(d: CastSoundDeps) {
    this.audio = d.audio;
    this.manifest = d.manifest ?? CAST_SOUNDS;
    this.rnd = d.rnd ?? Math.random;
    this.clock = d.clock ?? (() => performance.now());
    this.setT = d.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearT = d.clearTimeout ?? ((t) => clearTimeout(t as number));
  }

  /** A player's buzz (or lock-in): their character's sound with the buzzer under it, or the buzzer alone. */
  buzz(character: string | undefined, rate = 1) {
    const now = this.clock();
    const src = character ? this.manifest.characters[character]?.buzz?.audio : undefined;
    if (!src) return this.audio.sfx('buzz', rate);
    if (now - this.lastBuzz < BUZZ_GAP_MS) return;
    this.lastBuzz = now;
    this.audio.clip(src, CAST_BUZZ_DB);
    this.audio.sfx('buzz', rate, BUZZ_UNDER_DB);
  }

  /** Answers just locked in: the first new one's character sound (the lock click itself is a moment, moments.ts). */
  locks(prev: StateMsg | null, next: StateMsg, castOf: (playerId: string) => string | undefined) {
    const id = newLocks(prev, next)[0];
    const c = id ? castOf(id) : undefined;
    if (c && this.manifest.characters[c]?.buzz) this.buzz(c);
  }

  /**
   * After a state change (and after Timmy's line for it was picked: voiceUntil is when he stops), maybe schedule a
   * catchphrase. `now` and `voiceUntil` are server time; `deadline` is when the phase ends (none: open-ended).
   */
  onState(prev: StateMsg | null, next: StateMsg, castOf: (playerId: string) => string | undefined, t: { now: number; voiceUntil: number; deadline?: number }) {
    // a new moment drops a catchphrase still waiting for the last one
    if (this.pendingKey && this.pendingKey !== momentKey(next)) this.cancel();
    const cue = catchCue(prev, next);
    if (!cue || next.paused) return;
    const lines = this.manifest.characters[castOf(cue.playerId) ?? '']?.lines;
    if (!lines?.length || !this.gate.allow(t.now, cue.kind, this.rnd)) return;
    const character = castOf(cue.playerId)!;
    const limit = t.deadline ? t.deadline - PHASE_MARGIN_MS : Infinity;
    const earliest = Math.max(t.now, t.voiceUntil + AFTER_TIMMY_MS);
    const line = pickLine(lines, cue.kind, limit - earliest, this.lastLine.get(character), this.rnd);
    const at = line ? catchSlot(t.now, t.voiceUntil, limit, line.durationMs) : null;
    if (!line || at === null) return;
    this.gate.used(t.now);
    this.lastLine.set(character, line.id);
    this.cancel();
    this.pendingKey = cue.key;
    this.busyUntil = at + line.durationMs;
    this.timer = this.setT(() => {
      this.timer = null;
      this.pendingKey = null;
      // Timmy started talking again meanwhile: he comes first
      if (!this.audio.talking) this.audio.clip(line.audio, CATCH_DB, { speech: true });
    }, at - t.now);
  }

  /** Drop a catchphrase still waiting to start (the game moved on, paused, or the room was left). */
  cancel() {
    if (this.timer !== null) this.clearT(this.timer);
    this.timer = null;
    this.pendingKey = null;
    this.busyUntil = 0;
  }
}
