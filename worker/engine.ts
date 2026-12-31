// Ceist! authoritative game engine. Pure: no I/O, the clock is passed in, all state
// lives in `data` (plain JSON) so the Room Durable Object can persist and restore it.
import type { Question } from '../src/shared/content';
import { CHARACTER_IDS, castAssignments, castMember, isCharacter, RANDOM_PICK } from '../src/shared/cast/roster';
import { emptyStats, LUCKY_MS, pickAwards, type PlayerStats } from '../src/shared/awards';
import {
  AVATARS,
  MAX_PLAYERS,
  NAME_MAX_LENGTH,
  ROUND_NAMES,
  ROUND_ORDER,
  roundsFor,
  DEFAULT_LEVEL,
  LEVEL_TIME_SCALE,
  DEFAULT_PACE,
  PACE_TIME_SCALE,
  type Pace,
  type Award,
  type BuzzEventMsg,
  type ChoiceIndex,
  type ClientMessage,
  type ErrorCode,
  type Phase,
  type PlayerResult,
  type Results,
  type RoundKind,
  type Settings,
  type Standing,
  type StateMsg,
} from '../src/shared/protocol';

// ------------------------------------------------------------------ rules

/** Milliseconds for each timed phase (multiplied by `timingScale`). */
export const DEFAULT_TIMING = {
  intro: 5000,
  reveal: 5000,
  scores: 7000,
  explode: 4000,
  fastest: 15000,
  steal: 12000,
  /** The picture round: a little longer than fastest finger, for looking (and the zoom pulling out). */
  picture: 18000,
  stealPick: 10000,
  bomb: 10000,
  pass: 8000,
  fuseMin: 25000,
  fuseMax: 45000,
  countdown: 20000,
  final: 15000,
};
export type Timing = typeof DEFAULT_TIMING;

/**
 * With the voice on, the phases Timmy talks over run this long instead (times `timingScale`), so most of
 * his recorded lines fit before the next phase cuts in (the host screen only picks a line that fits the
 * time left: src/host/audio.ts pickToFit). Measured from content/host/script.json (docs/host.md,
 * "Timing"). Voice off keeps DEFAULT_TIMING. A phase given in CreateOptions.timing is not stretched.
 */
export const VOICE_TIMING: Pick<Timing, VoicePhase> = {
  intro: 8000,
  reveal: 5500,
  scores: 10000,
  explode: 4500,
};
export type VoicePhase = 'intro' | 'reveal' | 'scores' | 'explode';

/**
 * What the pace setting adds on top of the timing above (ms, times `timingScale`; docs/levels.md "Pace").
 * `ready`: the breather between questions (after a reveal, or a bomb going off, before the next one
 * opens; 0 = straight on). `reveal`/`scores`: added to those phases (negative = shorter; never below
 * MIN_DWELL_MS, and the host screen only picks a line that fits the time left). The answering phases,
 * the bomb fuse and the countdown drain are multiplied by PACE_TIME_SCALE (src/shared/protocol.ts).
 */
export const PACE_TIMING: Record<Pace, { ready: number; reveal: number; scores: number }> = {
  relaxed: { ready: 3000, reveal: 2500, scores: 3000 },
  normal: { ready: 1500, reveal: 0, scores: 0 },
  snappy: { ready: 0, reveal: -500, scores: -2000 },
};
/** A reveal or scoreboard is never shorter than this (times `timingScale`), whatever the pace. */
export const MIN_DWELL_MS = 3500;

export const SCORING = {
  /** Right answer: base + bonus * (time left / time allowed). */
  fastest: { base: 500, bonus: 500 },
  /** Picture round: like fastest finger, base + bonus * (time left / time allowed): answer while it is still zoomed in for more. */
  picture: { base: 500, bonus: 500 },
  /** Right answer scores `correct`; the fastest right player robs up to `amount` from a target. */
  steal: { correct: 500, amount: 300 },
  /** Holder's right answer scores `correct`; holding it when it goes off costs `explode`. */
  bomb: { correct: 100, explode: 500 },
  /** Value drains linearly from max to min over the question; wrong costs `wrong`. */
  countdown: { max: 1000, min: 100, wrong: 250 },
  /** Pot per question = potPerPlayer * players, shared by the right answerers; unwon pots roll over. */
  final: { potPerPlayer: 500 },
};
export type Scoring = typeof SCORING;

/** Questions per round (bomb: number of bombs). A default game runs about 19 / 15 / 13 minutes of game clock at relaxed / normal / snappy pace (docs/levels.md, "Pace"). */
export const DEFAULT_QUESTIONS_PER_ROUND: Record<RoundKind, number> = {
  fastest: 8,
  steal: 6,
  bomb: 3,
  picture: 6,
  countdown: 8,
  final: 6,
};

/**
 * After a bomb pass (by the holder or on the pass timeout), with the voice on, the next question's
 * read-aloud starts this long after it appears (times `timingScale`), so Timmy's pass quip is heard
 * before the read. readUntil, the answer gate, the deadline and the fuse all move back by the hold.
 */
export const BOMB_PASS_HOLD_MS = 3200;

/**
 * After a wrong (or no) answer in the bomb round the room shows the right answer this long (times
 * `timingScale`; a `reveal` phase with the holder's result) before the retry question opens. The
 * fuse does not burn meanwhile. Long enough with the voice on for a short "wrong" line (docs/levels.md,
 * "Bomb round: the right answer").
 */
export const BOMB_WRONG_MS = { voice: 3000, plain: 2500 };

/**
 * Each end-of-game award card is on screen this long (times `timingScale`; voice off: 1 s less), so
 * Timmy's award line fits (docs/host-screen.md "Awards"). The host's Next skips to the next card.
 */
export const AWARD_MS: Record<Pace, number> = { relaxed: 7000, normal: 6000, snappy: 5000 };

/** Question ids the room remembers having asked (across "Play again" and the TV's own list), oldest first. */
export const HISTORY_MAX = 800;
/** When every question fitting a round has been seen, pick among this many of the longest-unseen ones. */
const STALE_PICK = 8;

/** Preferred difficulties per round; widened when the pool runs dry. */
const DIFFICULTY: Record<RoundKind, number[]> = {
  fastest: [1, 2],
  steal: [2, 3],
  bomb: [1, 2],
  picture: [1, 2, 3],
  countdown: [2, 3],
  final: [3, 4],
};

export interface GameConfig {
  rounds: RoundKind[];
  questionsPerRound: Record<RoundKind, number>;
  timing: Timing;
  scoring: Scoring;
  /** Fixed fuse length for every bomb (tests); otherwise random in [fuseMin, fuseMax]. */
  fuseMs: number | null;
  seed: number;
  /** `timingScale` applied to each question's read-aloud time (tests/e2e speed rooms up). Missing in older rooms = 1. */
  readScale?: number;
  /** VOICE_TIMING, scaled: the talked-over phases with the voice on. Missing in older rooms = `timing`. */
  voiceTiming?: Pick<Timing, VoicePhase>;
  /** The end-of-game awards before the winner (default on; tests of other rules turn them off). Missing in older rooms = on. */
  awards?: boolean;
}

export interface CreateOptions {
  rounds?: RoundKind[];
  questionsPerRound?: Partial<Record<RoundKind, number>>;
  timing?: Partial<Timing>;
  timingScale?: number;
  scoring?: { [K in keyof Scoring]?: Partial<Scoring[K]> };
  fuseMs?: number;
  seed?: number;
  now?: number;
  settings?: Partial<Settings>;
  /** false: straight from the last scoreboard to the end screen, no awards. */
  awards?: boolean;
}

// ------------------------------------------------------------------ state

interface PlayerData {
  id: string;
  name: string;
  avatar: string;
  score: number;
  connected: boolean;
  token: string;
  /** Cast member (roster.ts), unique in the room. Missing in rooms from before the cast (filled on restore). */
  character?: string;
}

interface Live {
  questionId: string;
  /** When the clock starts: the end of the read-aloud time (readUntil). Timers, drains and speed bonuses run from here. */
  startedAt: number;
  /** Read-aloud time in ms, ending at startedAt (0 or absent = not read aloud). After a bomb pass a hold comes before it. */
  readMs?: number;
  limit: number;
  answers: Record<string, { choice: ChoiceIndex; at: number }>;
}

export interface EngineData {
  v: 1;
  config: GameConfig;
  rng: number;
  settings: Settings;
  phase: Phase;
  roundIndex: number;
  questionNumber: number;
  players: PlayerData[];
  nextPlayer: number;
  used: string[];
  live: Live | null;
  deadline: number | null;
  results: Results | null;
  stealerId: string | null;
  bomb: { holderId: string; bombNumber: number; fuseAt: number } | null;
  rollover: number;
  /**
   * The question already picked to come next (from the round intro, a reveal, a breather, or a bomb
   * question for its retry or pass), so the host can fetch its read-aloud clip early. Missing in older rooms.
   */
  upcoming?: string | null;
  /** Paused since this time (every clock stops; see pause()). Missing = not paused. */
  paused?: { at: number } | null;
  /**
   * Questions asked in this room, plus the host TV's own seen list, oldest first (at most HISTORY_MAX):
   * new games avoid them until the pool runs dry. Missing in older rooms.
   */
  history?: string[];
  /** Per player, what the awards are made of (src/shared/awards.ts), this game. Missing in older rooms. */
  stats?: Record<string, PlayerStats>;
  /** The awards picked at the end of this game (shown in the awards phase, kept for the end screen). */
  awards?: Award[] | null;
  /** Awards phase: the card on screen. */
  awardIndex?: number;
}

export type Actor = { role: 'host' } | { role: 'play'; playerId: string } | { role: 'watch' };

export type ApplyResult = { ok: true; events?: BuzzEventMsg[] } | { ok: false; error: { code: ErrorCode; msg: string } };
export type JoinResult = { ok: true; playerId: string; token: string } | { ok: false; error: { code: ErrorCode; msg: string } };

const fail = (code: ErrorCode, msg: string) => ({ ok: false as const, error: { code, msg } });

// mulberry32: small seeded PRNG so a game is reproducible from its seed.
function nextRandom(d: { rng: number }): number {
  let x = (d.rng = (d.rng + 0x6d2b79f5) | 0);
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

function randomToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function cleanName(raw: string): string {
  // drop control and zero-width characters, collapse spaces
  const s = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, NAME_MAX_LENGTH).join('').trim();
}

// ------------------------------------------------------------------ engine

export class Engine {
  private qById: Map<string, Question>;

  private constructor(
    public data: EngineData,
    private questions: Question[],
  ) {
    this.qById = new Map(questions.map((q) => [q.id, q]));
  }

  static create(questions: Question[], o: CreateOptions = {}): Engine {
    const scale = o.timingScale ?? 1;
    const timing = { ...DEFAULT_TIMING, ...o.timing };
    for (const k of Object.keys(timing) as (keyof Timing)[]) timing[k] = Math.max(1, Math.round(timing[k] * scale));
    const voiceTiming = { ...VOICE_TIMING };
    for (const k of Object.keys(voiceTiming) as VoicePhase[])
      voiceTiming[k] = o.timing?.[k] != null ? timing[k] : Math.max(timing[k], Math.max(1, Math.round(VOICE_TIMING[k] * scale)));
    const scoring = structuredClone(SCORING);
    for (const k of Object.keys(o.scoring ?? {}) as (keyof Scoring)[]) Object.assign(scoring[k], o.scoring![k]);
    const config: GameConfig = {
      rounds: o.rounds ?? [...ROUND_ORDER],
      questionsPerRound: { ...DEFAULT_QUESTIONS_PER_ROUND, ...o.questionsPerRound },
      timing,
      scoring,
      fuseMs: o.fuseMs != null ? Math.round(o.fuseMs * scale) : null,
      seed: o.seed ?? Math.floor(Math.random() * 2 ** 31),
      readScale: scale,
      voiceTiming,
      awards: o.awards ?? true,
    };
    return new Engine(
      {
        v: 1,
        config,
        rng: config.seed,
        settings: { pubMode: false, voice: true, level: DEFAULT_LEVEL, pace: DEFAULT_PACE, ...o.settings },
        phase: 'lobby',
        roundIndex: -1,
        questionNumber: 0,
        players: [],
        nextPlayer: 1,
        used: [],
        live: null,
        deadline: null,
        results: null,
        stealerId: null,
        bomb: null,
        rollover: 0,
      },
      questions,
    );
  }

  static restore(data: EngineData, questions: Question[]): Engine {
    data.settings.level ??= DEFAULT_LEVEL;
    // rooms saved before the pace setting keep the timing they were started with
    data.settings.pace ??= 'normal';
    // rooms saved before the cast: everyone gets the stand-in the screens were already showing
    if (data.players.some((p) => !isCharacter(p.character))) {
      const cast = castAssignments(data.players);
      for (const p of data.players) p.character = cast.get(p.id);
    }
    return new Engine(data, questions);
  }

  private get t() {
    return this.data.config.timing;
  }
  /** A talked-over phase's length: longer with the voice on (VOICE_TIMING). */
  private talk(k: VoicePhase): number {
    return (this.data.settings.voice && this.data.config.voiceTiming?.[k]) || this.t[k];
  }
  private get s() {
    return this.data.config.scoring;
  }
  private get level() {
    return this.data.settings.level ?? DEFAULT_LEVEL;
  }
  private get pace(): Pace {
    return this.data.settings.pace ?? 'normal';
  }
  /** The answer-time factor: level (child x2, teen x1.25) times pace (relaxed x1.3, snappy x0.85). */
  private get ansScale(): number {
    return LEVEL_TIME_SCALE[this.level] * PACE_TIME_SCALE[this.pace];
  }
  /** An answering-phase time, stretched for the level and the pace. */
  private ans(k: 'fastest' | 'steal' | 'stealPick' | 'bomb' | 'pass' | 'picture' | 'countdown' | 'final'): number {
    // a room saved before the picture round has no picture timing (it never plays one, but be safe)
    const t = this.t[k] ?? Math.round(DEFAULT_TIMING[k] * (this.data.config.readScale ?? 1));
    return Math.max(1, Math.round(t * this.ansScale));
  }
  /** A pace length (PACE_TIMING) in this room's time scale. */
  private paceMs(k: 'ready' | 'reveal' | 'scores'): number {
    return Math.round(PACE_TIMING[this.pace][k] * (this.data.config.readScale ?? 1));
  }
  /** Reveal and scoreboard: the talked-over length plus the pace's extra dwell. */
  private dwell(k: 'reveal' | 'scores'): number {
    const base = this.talk(k);
    const extra = this.paceMs(k);
    if (extra >= 0) return base + extra;
    // shorter at a snappy pace, but never below the floor (nor longer than it would have been)
    return Math.min(base, Math.max(base + extra, Math.round(MIN_DWELL_MS * (this.data.config.readScale ?? 1))));
  }
  private get kind(): RoundKind | null {
    return this.data.roundIndex >= 0 ? this.data.config.rounds[this.data.roundIndex] : null;
  }
  private player(id: string) {
    return this.data.players.find((p) => p.id === id);
  }
  private addScore(p: PlayerData, delta: number): number {
    const before = p.score;
    p.score = Math.max(0, p.score + delta);
    return p.score - before;
  }
  /** A player's running stats for the awards (made on first use). */
  private st(id: string): PlayerStats {
    const all = (this.data.stats ??= {});
    return (all[id] ??= emptyStats());
  }
  /** The bomb landed on a player (a new bomb, a pass, a pass timeout). */
  private holdBomb(id: string) {
    this.st(id).bombHeld++;
  }

  // -------------------------------------------------------------- players

  join(rawName: string, avatar: string, _now: number, character?: string): JoinResult {
    const d = this.data;
    if (d.players.length >= MAX_PLAYERS) return fail('room_full', `The room is full (${MAX_PLAYERS} players).`);
    let name = cleanName(rawName);
    if (!name) return fail('bad_name', 'Pick a name.');
    if (!(AVATARS as readonly string[]).includes(avatar)) return fail('bad_avatar', 'Pick an avatar from the list.');
    const taken = (n: string) => d.players.some((p) => p.name.toLocaleLowerCase() === n.toLocaleLowerCase());
    if (taken(name)) {
      const base = Array.from(name).slice(0, NAME_MAX_LENGTH - 2).join('');
      let i = 2;
      while (taken(`${base} ${i}`)) i++;
      name = `${base} ${i}`;
    }
    const p: PlayerData = { id: `p${d.nextPlayer++}`, name, avatar, score: 0, connected: true, token: randomToken() };
    d.players.push(p);
    // the character they asked for (their last pick) when it is free, else a stand-in they can change in the lobby
    const free = this.freeCharacters();
    p.character = character && free.includes(character) ? character : castAssignments(d.players).get(p.id);
    return { ok: true, playerId: p.id, token: p.token };
  }

  /** Characters nobody in the room plays. */
  private freeCharacters(except?: PlayerData): string[] {
    const used = new Set(this.data.players.filter((p) => p !== except && p.character).map((p) => p.character));
    return CHARACTER_IDS.filter((c) => !used.has(c));
  }

  /**
   * A phone picks its character (lobby or game over). 'random' = any free one but their own. A
   * character a connected player has is refused; a disconnected player's is swapped for the picker's.
   */
  private pick(p: PlayerData, want: string): ApplyResult {
    const d = this.data;
    if (d.phase !== 'lobby' && d.phase !== 'over') return fail('wrong_phase', 'Pick your character before the game starts.');
    if (want === RANDOM_PICK) {
      const free = this.freeCharacters().filter((c) => c !== p.character);
      if (!free.length) return fail('character_taken', 'Everyone is taken! Keep the one you have.');
      p.character = free[Math.floor(Math.random() * free.length)];
      return { ok: true };
    }
    if (!isCharacter(want)) return fail('bad_character', 'Pick a character from the list.');
    if (p.character === want) return { ok: true };
    const holder = d.players.find((o) => o !== p && o.character === want);
    if (holder?.connected) return fail('character_taken', `${holder.name} is ${castMember(want)?.name ?? 'that one'}. Pick another!`);
    if (holder) holder.character = p.character;
    p.character = want;
    return { ok: true };
  }

  /** A phone leaves for good (lobby only): the seat and the character are free again. */
  private leave(p: PlayerData): ApplyResult {
    const d = this.data;
    if (d.phase !== 'lobby') return fail('wrong_phase', 'You can only leave in the lobby.');
    d.players = d.players.filter((o) => o !== p);
    return { ok: true };
  }

  rejoin(playerId: string, token: string, now: number): JoinResult {
    const p = this.player(playerId);
    if (!p || p.token !== token) return fail('bad_token', 'That seat is not yours; join again.');
    this.setConnected(playerId, true, now);
    return { ok: true, playerId: p.id, token: p.token };
  }

  setConnected(playerId: string, connected: boolean, now: number) {
    const p = this.player(playerId);
    if (!p) return;
    p.connected = connected;
    // a player dropping out may mean everyone left has answered (while paused: checked on resume)
    if (!connected && !this.data.paused && this.data.phase === 'question' && this.allAnswered()) this.closeQuestion(now);
  }

  // -------------------------------------------------------------- messages

  apply(actor: Actor, msg: ClientMessage, now: number): ApplyResult {
    const d = this.data;
    if (msg.type === 'start' || msg.type === 'next' || msg.type === 'settings' || msg.type === 'pause') {
      if (actor.role !== 'host') return fail('not_host', 'Only the host screen can do that.');
      if (msg.type === 'pause') return this.pause(msg.on, now);
      if (msg.type === 'settings') {
        // the level and pace can only change between games (lobby, or the end screen before "play again")
        const between = d.phase === 'lobby' || d.phase === 'over';
        const level = msg.level && between ? msg.level : this.level;
        const pace = msg.pace && between ? msg.pace : this.pace;
        d.settings = { pubMode: msg.pubMode, voice: msg.voice, level, pace };
        // the TV's "Rounds to play": the start of ROUND_ORDER with the final last, for the next game
        if (msg.rounds !== undefined && between) d.config.rounds = roundsFor(msg.rounds);
        return { ok: true };
      }
      if (msg.type === 'start') {
        if (d.phase !== 'lobby' && d.phase !== 'over') return fail('wrong_phase', 'The game is already running.');
        if (d.players.length === 0) return fail('not_enough_players', 'Wait for someone to join.');
        if (msg.seen) this.rememberSeen(msg.seen);
        this.newGame(now);
        return { ok: true };
      }
      if (d.paused) return fail('paused', 'The game is paused.');
      return this.next(now);
    }
    if (actor.role !== 'play') return fail('not_joined', 'Join the game first.');
    const p = this.player(actor.playerId);
    if (!p) return fail('not_joined', 'Join the game first.');
    if (d.paused && msg.type !== 'join' && msg.type !== 'rejoin') return fail('paused', 'The game is paused. Hang on!');
    switch (msg.type) {
      case 'buzz':
        if (d.phase === 'question' && d.live && now < d.live.startedAt) return fail('too_early', 'Listen to the question first!');
        return { ok: true, events: [{ type: 'buzz', playerId: p.id }] };
      case 'answer':
        return this.answer(p, msg.questionId, msg.choice, now);
      case 'steal':
        return this.steal(p, msg.targetId, now);
      case 'pass':
        return this.pass(p, msg.targetId, now);
      case 'pick':
        return this.pick(p, msg.character);
      case 'leave':
        return this.leave(p);
      case 'join':
      case 'rejoin':
        return fail('already_joined', 'You are already in.');
    }
    return fail('bad_message', 'Unknown message.');
  }

  private next(now: number): ApplyResult {
    const d = this.data;
    switch (d.phase) {
      case 'lobby':
      case 'over':
        return fail('wrong_phase', 'Nothing to skip.');
      case 'question':
        // a skip: in the bomb round straight to the retry, without the right-answer flash
        this.closeQuestion(now, true);
        break;
      default:
        // a skip from a reveal or a blast goes straight to the next question: no breather
        this.onDeadline(now, true);
    }
    return { ok: true };
  }

  /**
   * Pause or resume (host). Paused, nothing fires (nextWake is null) and players can do nothing; on
   * resume every clock moves on by the paused time: the deadline, the read-aloud gate and the
   * question's start (so speed bonuses and the countdown drain are as if no time passed), each locked
   * answer's time, and the bomb fuse.
   */
  private pause(on: boolean, now: number): ApplyResult {
    const d = this.data;
    if (on) {
      if (d.phase === 'lobby' || d.phase === 'over') return fail('wrong_phase', 'Nothing to pause.');
      if (!d.paused) d.paused = { at: now };
      return { ok: true };
    }
    if (!d.paused) return { ok: true };
    const by = Math.max(0, now - d.paused.at);
    d.paused = null;
    if (d.deadline != null) d.deadline += by;
    if (d.live) {
      d.live.startedAt += by;
      for (const a of Object.values(d.live.answers)) a.at += by;
    }
    if (d.bomb) d.bomb.fuseAt += by;
    // someone who dropped out while paused may have been the last one still to answer
    if (d.phase === 'question' && this.allAnswered()) this.closeQuestion(now);
    return { ok: true };
  }

  /** Adds the host TV's seen list (oldest first) to the room's history, under what the room asked itself. */
  private rememberSeen(ids: string[]) {
    const d = this.data;
    const known = ids.filter((id) => this.qById.has(id));
    const merged = [...known, ...(d.history ?? [])];
    // keep each id at its latest place
    const last = new Map(merged.map((id, i) => [id, i]));
    d.history = merged.filter((id, i) => last.get(id) === i).slice(-HISTORY_MAX);
  }

  /** A question was asked: it moves to the newest end of the history. */
  private remember(id: string) {
    const d = this.data;
    const h = (d.history ??= []);
    const i = h.indexOf(id);
    if (i >= 0) h.splice(i, 1);
    h.push(id);
    if (h.length > HISTORY_MAX) h.splice(0, h.length - HISTORY_MAX);
  }

  private answer(p: PlayerData, questionId: string, choice: ChoiceIndex, now: number): ApplyResult {
    const d = this.data;
    if (d.phase !== 'question' || !d.live) return fail('wrong_phase', 'No question is open.');
    if (questionId !== d.live.questionId) return fail('stale_question', 'That question is gone.');
    if (this.kind === 'bomb' && d.bomb!.holderId !== p.id) return fail('not_your_turn', 'Only the bomb holder answers.');
    if (now < d.live.startedAt) return fail('too_early', 'Listen to the question first!');
    if (d.live.answers[p.id]) return fail('already_answered', 'Answer locked in.');
    d.live.answers[p.id] = { choice, at: Math.min(now, d.deadline ?? now) };
    if (this.allAnswered()) this.closeQuestion(now);
    return { ok: true };
  }

  private steal(p: PlayerData, targetId: string, now: number): ApplyResult {
    const d = this.data;
    if (d.phase !== 'steal') return fail('wrong_phase', 'No steal right now.');
    if (d.stealerId !== p.id) return fail('not_your_turn', 'It is not your steal.');
    const target = this.player(targetId);
    if (!target || target.id === p.id || target.score <= 0) return fail('bad_target', 'Pick someone with points.');
    this.doSteal(p, target, now);
    return { ok: true };
  }

  private pass(p: PlayerData, targetId: string, now: number): ApplyResult {
    const d = this.data;
    if (d.phase !== 'pass') return fail('wrong_phase', 'Nothing to pass.');
    if (d.bomb!.holderId !== p.id) return fail('not_your_turn', 'You do not have the bomb.');
    const target = this.player(targetId);
    if (!target || target.id === p.id) return fail('bad_target', 'Pass it to someone else.');
    d.bomb!.holderId = target.id;
    this.holdBomb(target.id);
    this.askQuestion(now, false, true);
    return { ok: true };
  }

  // -------------------------------------------------------------- time

  /** Earliest time the engine needs `tick` (includes the secret fuse). */
  nextWake(): number | null {
    const d = this.data;
    if (d.paused) return null;
    const times = [d.deadline, d.bomb && (d.phase === 'question' || d.phase === 'pass') ? d.bomb.fuseAt : null].filter(
      (x): x is number => x != null,
    );
    return times.length ? Math.min(...times) : null;
  }

  /** Fire every timer due at or before `now`, each at its own time. Returns true if anything changed. */
  tick(now: number): boolean {
    let changed = false;
    for (let guard = 0; guard < 10_000; guard++) {
      const wake = this.nextWake();
      if (wake == null || wake > now) break;
      const d = this.data;
      if (d.bomb && (d.phase === 'question' || d.phase === 'pass') && d.bomb.fuseAt <= (d.deadline ?? Infinity)) this.explode(d.bomb.fuseAt);
      else this.onDeadline(wake);
      changed = true;
    }
    return changed;
  }

  private onDeadline(now: number, skip = false) {
    const d = this.data;
    switch (d.phase) {
      case 'intro':
        this.beginRound(now);
        break;
      case 'question':
        this.closeQuestion(now);
        break;
      case 'steal':
        this.finishSteal({ stealerId: d.stealerId!, targetId: null, amount: 0 }, now);
        break;
      case 'pass': {
        const holder = d.bomb!.holderId;
        const others = d.players.filter((p) => p.id !== holder);
        const pool = others.filter((p) => p.connected).length ? others.filter((p) => p.connected) : others;
        d.bomb!.holderId = pool[Math.floor(nextRandom(d) * pool.length)].id;
        this.holdBomb(d.bomb!.holderId);
        this.askQuestion(now, false, true);
        break;
      }
      case 'reveal':
        if (this.kind === 'bomb') {
          // the right answer after a wrong one (BOMB_WRONG_MS): the same holder gets a new question.
          // The fuse was moved on by the whole flash; a skip takes back what it cut short.
          if (d.deadline != null && d.deadline > now) d.bomb!.fuseAt -= d.deadline - now;
          this.askQuestion(now);
        } else if (d.questionNumber >= this.count()) this.endRound(now);
        else if (!skip && this.paceMs('ready') > 0) this.ready(now);
        else this.askQuestion(now, true);
        break;
      case 'explode':
        if (d.bomb!.bombNumber >= this.count()) this.endRound(now);
        else if (!skip && this.paceMs('ready') > 0) this.ready(now);
        else this.newBomb(now);
        break;
      case 'ready':
        if (this.kind === 'bomb') this.newBomb(now);
        else this.askQuestion(now);
        break;
      case 'scores':
        if (d.roundIndex + 1 < d.config.rounds.length) this.intro(d.roundIndex + 1, now);
        else this.startAwards(now);
        break;
      case 'awards':
        // the next card, or (after the last) the winner
        d.awardIndex = (d.awardIndex ?? 0) + 1;
        if (d.awardIndex < (d.awards?.length ?? 0)) d.deadline = now + this.awardMs();
        else this.gameOver();
        break;
    }
  }

  // -------------------------------------------------------------- flow

  private count() {
    return this.data.config.questionsPerRound[this.kind!];
  }

  private newGame(now: number) {
    const d = this.data;
    for (const p of d.players) p.score = 0;
    d.used = [];
    d.rollover = 0;
    d.paused = null;
    d.stats = {};
    d.awards = null;
    d.awardIndex = 0;
    this.intro(0, now);
  }

  private intro(index: number, now: number) {
    const d = this.data;
    Object.assign(d, { phase: 'intro', roundIndex: index, questionNumber: 0, live: null, results: null, stealerId: null, bomb: null, rollover: 0, upcoming: null });
    d.deadline = now + this.talk('intro');
    // the round's first question, picked now so the host can load its read-aloud during the intro
    d.upcoming = this.pickQuestion(this.kind!).id;
  }

  private beginRound(now: number) {
    if (this.kind === 'bomb') this.newBomb(now);
    else this.askQuestion(now, true);
  }

  /**
   * The breather before the next question (or the next bomb): its number and category are shown, the
   * question itself is picked now and opens at the deadline (or on the host's Next).
   */
  private ready(now: number) {
    const d = this.data;
    d.upcoming = this.upcomingQuestion().id;
    d.questionNumber = this.kind === 'bomb' ? d.bomb!.bombNumber + 1 : d.questionNumber + 1;
    d.phase = 'ready';
    d.live = null;
    d.results = null;
    d.stealerId = null;
    d.deadline = now + this.paceMs('ready');
  }

  private newBomb(now: number) {
    const d = this.data;
    const prev = d.bomb;
    const order = d.players;
    let holder: PlayerData;
    if (!prev) holder = order[Math.floor(nextRandom(d) * order.length)];
    else {
      // the player after the one it blew up on
      const i = order.findIndex((p) => p.id === prev.holderId);
      holder = order[(i + 1) % order.length];
    }
    // the fuse stretches with the level and pace like the answer timers; reading time never burns it (see askQuestion)
    const fuse = Math.round((d.config.fuseMs ?? this.t.fuseMin + nextRandom(d) * (this.t.fuseMax - this.t.fuseMin)) * this.ansScale);
    d.bomb = { holderId: holder.id, bombNumber: (prev?.bombNumber ?? 0) + 1, fuseAt: now + fuse };
    this.holdBomb(holder.id);
    d.questionNumber = d.bomb.bombNumber;
    d.results = null;
    this.askQuestion(now);
  }

  /**
   * Open a new question. `count` = it is the next numbered question of the round (not a bomb retry).
   * `passed` = the bomb was just passed: hold the read for BOMB_PASS_HOLD_MS so the pass quip is heard.
   */
  private askQuestion(now: number, count = false, passed = false) {
    const d = this.data;
    const kind = this.kind!;
    // usually picked ahead (intro, reveal, breather, the bomb question before); a breather also counted it
    const q = this.upcomingQuestion();
    d.upcoming = null;
    d.used.push(q.id);
    this.remember(q.id);
    // the bomb round can need another question any moment (a retry or a pass): have it ready
    if (kind === 'bomb') d.upcoming = this.pickQuestion(kind).id;
    if (count) d.questionNumber++;
    const limit = this.ans(kind);
    // read aloud: Timmy reads first; answers open, and every clock starts, at readUntil
    const scale = d.config.readScale ?? 1;
    const readMs = d.settings.voice && q.readMs && q.readMs > 0 ? Math.max(1, Math.round(q.readMs * scale)) : 0;
    // the hold only matters when there is a read to cut the quip off (readMs > 0 implies voice on)
    const holdMs = passed && readMs > 0 ? Math.max(1, Math.round(BOMB_PASS_HOLD_MS * scale)) : 0;
    // live.readMs stays the read itself: the host starts the clip at readUntil - readMs
    const startedAt = now + holdMs + readMs;
    d.phase = 'question';
    d.live = { questionId: q.id, startedAt, readMs, limit, answers: {} };
    d.deadline = startedAt + limit;
    // neither the hold nor the read burns the fuse (closeQuestion takes back whatever a skip cuts short)
    if (kind === 'bomb' && d.bomb) d.bomb.fuseAt += holdMs + readMs;
    d.stealerId = null;
    if (kind !== 'bomb') d.results = null;
  }

  /** The question picked ahead, if it is still fine to ask (pub mode may have been turned off since), else a new pick. */
  private upcomingQuestion(): Question {
    const d = this.data;
    const up = d.upcoming ? this.qById.get(d.upcoming) : undefined;
    if (up && this.roundPool(this.kind!).includes(up) && !d.used.includes(up.id)) return up;
    return this.pickQuestion(this.kind!);
  }

  /**
   * The questions a round of `kind` draws from: the picture round asks picture questions only, every
   * other round none (so the picture bank lasts); a level with no picture questions plays its usual ones.
   */
  private roundPool(kind: RoundKind): Question[] {
    const toned = this.tonedPool();
    const pics = toned.filter((q) => (kind === 'picture') === !!q.image);
    return pics.length ? pics : toned;
  }

  /** The questions this game draws from: its level, and its tones (pub mode only exists at the adult level). */
  private tonedPool(): Question[] {
    const d = this.data;
    const level = this.level;
    // child and teen games are family tone from their own bank
    const tones = level === 'adult' && d.settings.pubMode ? ['family', 'pub'] : ['family'];
    const toned = this.questions.filter((q) => tones.includes(q.tone) && (q.level ?? 'adult') === level);
    // no questions at this level yet (bank not written): play the adult family bank rather than nothing
    return toned.length ? toned : this.questions.filter((q) => q.tone === 'family' && (q.level ?? 'adult') === 'adult');
  }

  /**
   * A question for a round of `kind`: never one already asked this game, and not one this room or TV
   * has asked before (`history`) while any unseen one is left. Order of preference: unseen at the round's
   * difficulties, unseen one difficulty either side, any unseen; then (all seen) the longest-unseen at the
   * round's difficulties, the longest-unseen of any difficulty; only when the whole pool was asked this
   * game does a question come back within the game.
   * Picking does not mark it used: askQuestion does, when it is actually asked.
   */
  private pickQuestion(kind: RoundKind): Question {
    const d = this.data;
    const used = new Set(d.used);
    const toned = this.roundPool(kind);
    const age = new Map((d.history ?? []).map((id, i) => [id, i]));
    const want = DIFFICULTY[kind];
    const fits = (q: Question) => want.includes(q.difficulty);
    const near = (q: Question) => want.some((w) => Math.abs(w - q.difficulty) <= 1);
    const open = toned.filter((q) => !used.has(q.id));
    const fresh = open.filter((q) => !age.has(q.id));
    const stale = open.filter((q) => age.has(q.id)).sort((a, b) => age.get(a.id)! - age.get(b.id)!);
    const oldest = (qs: Question[]) => qs.slice(0, Math.min(STALE_PICK, Math.max(1, Math.ceil(qs.length / 4))));
    const pools = [fresh.filter(fits), fresh.filter(near), fresh, oldest(stale.filter(fits)), oldest(stale)];
    let pool = pools.find((p) => p.length);
    if (!pool) {
      // the whole pool asked this game: start reusing, but not the question just asked
      d.used = d.used.slice(-1);
      pool = toned.filter((q) => !d.used.includes(q.id));
      if (!pool.length) pool = toned.length ? toned : this.questions;
    }
    return pool[Math.floor(nextRandom(d) * pool.length)];
  }

  private allAnswered(): boolean {
    const d = this.data;
    if (!d.live) return false;
    if (this.kind === 'bomb') return !!d.live.answers[d.bomb!.holderId];
    const live = d.players.filter((p) => p.connected);
    return live.length > 0 && live.every((p) => d.live!.answers[p.id]);
  }

  /** `skip` = the host's Next: in the bomb round a miss goes straight to the retry, with no right-answer flash. */
  private closeQuestion(now: number, skip = false) {
    const d = this.data;
    const live = d.live!;
    const q = this.qById.get(live.questionId)!;
    const kind = this.kind!;
    const msLeft = (at: number) => Math.max(0, live.startedAt + live.limit - at);
    const results: PlayerResult[] = [];
    const who = kind === 'bomb' ? d.players.filter((p) => p.id === d.bomb!.holderId) : d.players;
    for (const p of who) {
      const a = live.answers[p.id];
      const correct = !!a && a.choice === q.answer;
      let delta = 0;
      if (kind === 'fastest' && correct) delta = this.s.fastest.base + Math.round((this.s.fastest.bonus * msLeft(a.at)) / live.limit);
      else if (kind === 'picture' && correct) {
        const sc = this.s.picture ?? SCORING.picture;
        delta = sc.base + Math.round((sc.bonus * msLeft(a.at)) / live.limit);
      }
      else if (kind === 'steal' && correct) delta = this.s.steal.correct;
      else if (kind === 'bomb' && correct) delta = this.s.bomb.correct;
      else if (kind === 'countdown' && a) {
        const { max, min, wrong } = this.s.countdown;
        delta = correct ? Math.round(min + ((max - min) * msLeft(a.at)) / live.limit) : -wrong;
      }
      if (kind !== 'final') delta = this.addScore(p, delta);
      results.push({ playerId: p.id, choice: a ? a.choice : null, correct, delta, ms: a ? a.at - live.startedAt : null });
      this.tally(p.id, a ? { ms: a.at - live.startedAt, left: msLeft(a.at) } : null, correct);
    }
    const res: Results = { questionId: q.id, answer: q.answer, perPlayer: results };
    if (kind === 'final') {
      const amount = this.pot();
      const winners = results.filter((r) => r.correct).map((r) => r.playerId);
      const share = winners.length ? Math.floor(amount / winners.length) : 0;
      for (const r of results) if (r.correct) {
        r.delta = this.addScore(this.player(r.playerId)!, share);
        this.st(r.playerId).potWon += r.delta;
      }
      d.rollover = winners.length ? 0 : amount;
      res.pot = { amount, share, winners, rollover: d.rollover };
    }
    d.results = res;
    d.live = null;
    // closed before Timmy finished reading (a host skip): the fuse only keeps credit for reading actually spent
    if (kind === 'bomb' && d.bomb) d.bomb.fuseAt -= Math.max(0, live.startedAt - now);

    if (kind === 'bomb') {
      const holder = d.bomb!.holderId;
      const right = results[0]?.correct;
      if (right && d.players.length > 1) {
        d.phase = 'pass';
        d.deadline = now + this.ans('pass');
        d.live = { questionId: q.id, startedAt: now, readMs: 0, limit: this.ans('pass'), answers: {} };
      } else if (!right && !skip) {
        // wrong, or no answer: show the right one for a moment (a reveal with the holder's result),
        // then the same holder gets a new question (onDeadline). The fuse does not burn meanwhile.
        const ms = this.bombWrongMs();
        d.phase = 'reveal';
        d.deadline = now + ms;
        d.bomb!.fuseAt += ms;
      } else {
        d.bomb!.holderId = holder;
        this.askQuestion(now);
        d.results = res;
      }
      return;
    }
    // more to come in this round: pick the next question now, so the host can load its read-aloud
    if (d.questionNumber < this.count()) d.upcoming = this.upcomingQuestion().id;
    if (kind === 'steal') {
      const fastest = results
        .filter((r) => r.correct)
        .sort((a, b) => a.ms! - b.ms!)
        .map((r) => this.player(r.playerId)!)
        .find((p) => d.players.some((o) => o.id !== p.id && o.score > 0));
      if (fastest) {
        d.phase = 'steal';
        d.stealerId = fastest.id;
        d.deadline = now + this.ans('stealPick');
        return;
      }
    }
    d.phase = 'reveal';
    d.deadline = now + this.dwell('reveal');
  }

  private doSteal(stealer: PlayerData, target: PlayerData, now: number) {
    const amount = -this.addScore(target, -this.s.steal.amount);
    this.addScore(stealer, amount);
    if (amount > 0) {
      const a = this.st(stealer.id), b = this.st(target.id);
      a.stole += amount;
      a.robberies++;
      b.lost += amount;
      b.robbed++;
    }
    this.finishSteal({ stealerId: stealer.id, targetId: target.id, amount }, now);
  }

  private finishSteal(steal: NonNullable<Results['steal']>, now: number) {
    const d = this.data;
    d.results = { ...d.results!, steal };
    d.stealerId = null;
    d.phase = 'reveal';
    d.deadline = now + this.dwell('reveal');
  }

  /** The right-answer flash after a wrong bomb answer, in this room's time scale. */
  private bombWrongMs(): number {
    const ms = this.data.settings.voice ? BOMB_WRONG_MS.voice : BOMB_WRONG_MS.plain;
    return Math.max(1, Math.round(ms * (this.data.config.readScale ?? 1)));
  }

  private explode(at: number) {
    const d = this.data;
    const p = this.player(d.bomb!.holderId)!;
    const delta = this.addScore(p, -this.s.bomb.explode);
    const ps = this.st(p.id);
    ps.explosions++;
    ps.bombLost -= delta;
    ps.streak = 0;
    d.results = { perPlayer: [], explosion: { playerId: p.id, delta } };
    // it went off mid-question: the blast screen shows that question's answer (after a right answer,
    // in the pass phase, there is nothing left to tell)
    const q = d.phase === 'question' && d.live ? this.qById.get(d.live.questionId) : undefined;
    if (q) Object.assign(d.results, { questionId: q.id, answer: q.answer });
    d.live = null;
    d.phase = 'explode';
    d.deadline = at + this.talk('explode');
    // the next bomb's first question stays picked (unless this was the last bomb)
    if (d.bomb!.bombNumber >= this.count()) d.upcoming = null;
  }

  private endRound(now: number) {
    const d = this.data;
    d.upcoming = null;
    d.phase = 'scores';
    d.results = { perPlayer: [], standings: this.standings() };
    d.live = null;
    d.deadline = now + this.dwell('scores');
    // the comeback award: the worst place each player was in on a scoreboard before the last one
    if (d.roundIndex + 1 < d.config.rounds.length)
      for (const x of d.results.standings!) {
        const s = this.st(x.playerId);
        s.worstRank = Math.max(s.worstRank, x.rank);
      }
  }

  /**
   * After the last scoreboard: the end-of-game awards, one card at a time (src/shared/awards.ts), then
   * the winner. No awards to give (or awards off): straight to the end.
   */
  private startAwards(now: number) {
    const d = this.data;
    const standings = this.standings();
    d.awards = d.config.awards === false ? [] : pickAwards(d.players, d.stats ?? {}, standings);
    d.awardIndex = 0;
    if (!d.awards.length) return this.gameOver();
    d.phase = 'awards';
    d.upcoming = null;
    d.live = null;
    d.results = { perPlayer: [], standings, awards: structuredClone(d.awards) };
    d.deadline = now + this.awardMs();
  }

  /** How long one award card stays up, in this room's time scale. */
  private awardMs(): number {
    const ms = AWARD_MS[this.pace] - (this.data.settings.voice ? 0 : 1000);
    return Math.max(1, Math.round(ms * (this.data.config.readScale ?? 1)));
  }

  /** One question's result for a player's award stats: `a` = their answer (null = none in time). */
  private tally(id: string, a: { ms: number; left: number } | null, correct: boolean) {
    const s = this.st(id);
    if (a) {
      s.answered++;
      s.answerMs += a.ms;
    }
    if (a && correct) {
      s.correct++;
      s.correctMs += a.ms;
      s.fastestMs = s.fastestMs == null ? a.ms : Math.min(s.fastestMs, a.ms);
      s.streak++;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      if (a.left <= Math.round(LUCKY_MS * (this.data.config.readScale ?? 1))) s.lucky++;
      return;
    }
    if (a) s.wrong++;
    s.streak = 0;
  }

  private gameOver() {
    const d = this.data;
    d.phase = 'over';
    d.results = { perPlayer: [], standings: this.standings() };
    if (d.awards?.length) d.results.awards = structuredClone(d.awards);
    d.deadline = null;
    d.bomb = null;
  }

  private pot() {
    return this.s.final.potPerPlayer * this.data.players.length + this.data.rollover;
  }

  standings(): Standing[] {
    const sorted = [...this.data.players].sort((a, b) => b.score - a.score);
    return sorted.map((p) => ({ playerId: p.id, score: p.score, rank: 1 + sorted.filter((o) => o.score > p.score).length }));
  }

  // -------------------------------------------------------------- view

  /** The state frame for one connection (pass the player id for a phone; `forHost` for the host screen). */
  view(now: number, forPlayerId?: string, forHost = false): StateMsg {
    const d = this.data;
    const kind = this.kind;
    const msg: StateMsg = {
      type: 'state',
      phase: d.phase,
      round: kind
        ? {
            index: d.roundIndex,
            kind,
            name: ROUND_NAMES[kind],
            total: d.config.rounds.length,
            questionNumber: d.questionNumber,
            questionCount: this.count(),
          }
        : null,
      players: d.players.map(({ id, name, avatar, score, connected, character }) => ({ id, name, avatar, score, connected, ...(character ? { character } : {}) })),
      now,
      settings: { ...d.settings },
    };
    // a blast shows the question it interrupted, with its answer (explode() only keeps one then)
    const qid = d.live?.questionId ?? d.results?.questionId;
    const shown = d.phase === 'question' || d.phase === 'steal' || d.phase === 'pass' || d.phase === 'reveal' || d.phase === 'explode';
    const q = qid && shown ? this.qById.get(qid) : undefined;
    if (q) {
      msg.question = { id: q.id, category: q.category, difficulty: q.difficulty, question: q.question, choices: [...q.choices] };
      if (q.emoji) msg.question.emoji = [...q.emoji];
      if (q.image) {
        const im = q.image;
        // a zoomed picture stays off the phones until it is answered: the whole picture would give the zoom away
        const hide = !!im.zoom && d.phase === 'question' && !!forPlayerId;
        if (!hide) {
          msg.question.image = { alt: im.alt, ...(im.src ? { src: im.src } : {}), ...(im.emoji ? { emoji: im.emoji } : {}) };
          if (im.zoom) {
            msg.question.image.focus = [...(im.focus ?? [0.5, 0.5])] as [number, number];
            if (d.phase === 'question' && d.live && d.deadline != null) msg.question.image.zoom = { from: d.live.startedAt, to: d.deadline };
          }
        }
      }
      if (d.phase !== 'question') msg.question.answer = q.answer;
      else if (d.live?.readMs) {
        msg.question.readMs = d.live.readMs;
        msg.readUntil = d.live.startedAt;
      }
    }
    if (d.deadline != null) msg.deadline = d.deadline;
    if (d.results) msg.results = structuredClone(d.results);
    if (d.phase === 'question' && d.live) msg.answered = Object.keys(d.live.answers);
    if (forPlayerId && this.player(forPlayerId)) {
      const a = d.phase === 'question' ? d.live?.answers[forPlayerId] : undefined;
      msg.you = { id: forPlayerId, choice: a ? a.choice : null };
    }
    if (d.bomb && kind === 'bomb') msg.bomb = { holderId: d.bomb.holderId, bombNumber: d.bomb.bombNumber };
    if (d.phase === 'steal' && d.stealerId) msg.stealerId = d.stealerId;
    if (d.phase === 'question' && d.live && kind === 'countdown')
      msg.value = { max: this.s.countdown.max, min: this.s.countdown.min, startedAt: d.live.startedAt };
    if (d.phase === 'question' && kind === 'final') msg.pot = this.pot();
    if (d.phase === 'ready') {
      const up = d.upcoming ? this.qById.get(d.upcoming) : undefined;
      msg.upNext = { category: up?.category ?? '' };
    }
    if (d.paused) msg.paused = { since: d.paused.at };
    if (d.phase === 'awards') msg.award = d.awardIndex ?? 0;
    // the host screen alone hears which question comes next, and only when it will be read aloud
    if (forHost && d.upcoming && d.settings.voice) {
      const up = this.qById.get(d.upcoming);
      if (up?.readMs && up.readMs > 0) msg.nextQuestionId = up.id;
    }
    // and its picture, to load during the breather (voice or not): only the file name, which says nothing
    if (forHost && d.upcoming) {
      const src = this.qById.get(d.upcoming)?.image?.src;
      if (src) msg.nextImage = src;
    }
    return msg;
  }
}
