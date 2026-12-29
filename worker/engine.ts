// Ceist! authoritative game engine. Pure: no I/O, the clock is passed in, all state
// lives in `data` (plain JSON) so the Room Durable Object can persist and restore it.
import type { Question } from '../src/shared/content';
import {
  AVATARS,
  MAX_PLAYERS,
  NAME_MAX_LENGTH,
  ROUND_NAMES,
  ROUND_ORDER,
  DEFAULT_LEVEL,
  LEVEL_TIME_SCALE,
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

export const SCORING = {
  /** Right answer: base + bonus * (time left / time allowed). */
  fastest: { base: 500, bonus: 500 },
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

/** Questions per round (bomb: number of bombs). Default game is about 20-25 minutes with host chat. */
export const DEFAULT_QUESTIONS_PER_ROUND: Record<RoundKind, number> = {
  fastest: 8,
  steal: 6,
  bomb: 3,
  countdown: 8,
  final: 6,
};

/**
 * After a bomb pass (by the holder or on the pass timeout), with the voice on, the next question's
 * read-aloud starts this long after it appears (times `timingScale`), so Timmy's pass quip is heard
 * before the read. readUntil, the answer gate, the deadline and the fuse all move back by the hold.
 */
export const BOMB_PASS_HOLD_MS = 3200;

/** Preferred difficulties per round; widened when the pool runs dry. */
const DIFFICULTY: Record<RoundKind, number[]> = {
  fastest: [1, 2],
  steal: [2, 3],
  bomb: [1, 2],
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
}

// ------------------------------------------------------------------ state

interface PlayerData {
  id: string;
  name: string;
  avatar: string;
  score: number;
  connected: boolean;
  token: string;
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
    };
    return new Engine(
      {
        v: 1,
        config,
        rng: config.seed,
        settings: { pubMode: false, voice: true, level: DEFAULT_LEVEL, ...o.settings },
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
  /** An answering-phase time, stretched for the level (child x2, teen x1.25). */
  private ans(k: 'fastest' | 'steal' | 'stealPick' | 'bomb' | 'pass' | 'countdown' | 'final'): number {
    return Math.max(1, Math.round(this.t[k] * LEVEL_TIME_SCALE[this.level]));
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

  // -------------------------------------------------------------- players

  join(rawName: string, avatar: string, _now: number): JoinResult {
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
    return { ok: true, playerId: p.id, token: p.token };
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
    // a player dropping out may mean everyone left has answered
    if (!connected && this.data.phase === 'question' && this.allAnswered()) this.closeQuestion(now);
  }

  // -------------------------------------------------------------- messages

  apply(actor: Actor, msg: ClientMessage, now: number): ApplyResult {
    const d = this.data;
    if (msg.type === 'start' || msg.type === 'next' || msg.type === 'settings') {
      if (actor.role !== 'host') return fail('not_host', 'Only the host screen can do that.');
      if (msg.type === 'settings') {
        // the level can only change between games (lobby, or the end screen before "play again")
        const level = msg.level && (d.phase === 'lobby' || d.phase === 'over') ? msg.level : this.level;
        d.settings = { pubMode: msg.pubMode, voice: msg.voice, level };
        return { ok: true };
      }
      if (msg.type === 'start') {
        if (d.phase !== 'lobby' && d.phase !== 'over') return fail('wrong_phase', 'The game is already running.');
        if (d.players.length === 0) return fail('not_enough_players', 'Wait for someone to join.');
        this.newGame(now);
        return { ok: true };
      }
      return this.next(now);
    }
    if (actor.role !== 'play') return fail('not_joined', 'Join the game first.');
    const p = this.player(actor.playerId);
    if (!p) return fail('not_joined', 'Join the game first.');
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
        this.closeQuestion(now);
        break;
      default:
        this.onDeadline(now);
    }
    return { ok: true };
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
    this.askQuestion(now, false, true);
    return { ok: true };
  }

  // -------------------------------------------------------------- time

  /** Earliest time the engine needs `tick` (includes the secret fuse). */
  nextWake(): number | null {
    const d = this.data;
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

  private onDeadline(now: number) {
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
        this.askQuestion(now, false, true);
        break;
      }
      case 'reveal':
        if (d.questionNumber < this.count()) this.askQuestion(now, true);
        else this.endRound(now);
        break;
      case 'explode':
        if (d.bomb!.bombNumber < this.count()) this.newBomb(now);
        else this.endRound(now);
        break;
      case 'scores':
        if (d.roundIndex + 1 < d.config.rounds.length) this.intro(d.roundIndex + 1, now);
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
    this.intro(0, now);
  }

  private intro(index: number, now: number) {
    const d = this.data;
    Object.assign(d, { phase: 'intro', roundIndex: index, questionNumber: 0, live: null, results: null, stealerId: null, bomb: null, rollover: 0 });
    d.deadline = now + this.talk('intro');
  }

  private beginRound(now: number) {
    if (this.kind === 'bomb') this.newBomb(now);
    else this.askQuestion(now, true);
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
    // the fuse stretches with the level like the answer timers; reading time never burns it (see askQuestion)
    const fuse = Math.round(
      (d.config.fuseMs ?? this.t.fuseMin + nextRandom(d) * (this.t.fuseMax - this.t.fuseMin)) * LEVEL_TIME_SCALE[this.level],
    );
    d.bomb = { holderId: holder.id, bombNumber: (prev?.bombNumber ?? 0) + 1, fuseAt: now + fuse };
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
    const q = this.pickQuestion(kind);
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

  private pickQuestion(kind: RoundKind): Question {
    const d = this.data;
    const used = new Set(d.used);
    const level = this.level;
    // pub mode only exists at the adult level; child and teen games are family tone from their own bank
    const tones = level === 'adult' && d.settings.pubMode ? ['family', 'pub'] : ['family'];
    const pick = (lv: string) => this.questions.filter((q) => tones.includes(q.tone) && (q.level ?? 'adult') === lv);
    let toned = pick(level);
    // no questions at this level yet (bank not written): play the adult family bank rather than nothing
    if (!toned.length) toned = this.questions.filter((q) => q.tone === 'family' && (q.level ?? 'adult') === 'adult');
    const pools = [
      toned.filter((q) => !used.has(q.id) && DIFFICULTY[kind].includes(q.difficulty)),
      toned.filter((q) => !used.has(q.id)),
    ];
    let pool = pools.find((p) => p.length);
    if (!pool) {
      // bank exhausted: start reusing, but not the question just asked
      d.used = d.used.slice(-1);
      pool = toned.filter((q) => !d.used.includes(q.id));
      if (!pool.length) pool = toned.length ? toned : this.questions;
    }
    const q = pool[Math.floor(nextRandom(d) * pool.length)];
    d.used.push(q.id);
    return q;
  }

  private allAnswered(): boolean {
    const d = this.data;
    if (!d.live) return false;
    if (this.kind === 'bomb') return !!d.live.answers[d.bomb!.holderId];
    const live = d.players.filter((p) => p.connected);
    return live.length > 0 && live.every((p) => d.live!.answers[p.id]);
  }

  private closeQuestion(now: number) {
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
      else if (kind === 'steal' && correct) delta = this.s.steal.correct;
      else if (kind === 'bomb' && correct) delta = this.s.bomb.correct;
      else if (kind === 'countdown' && a) {
        const { max, min, wrong } = this.s.countdown;
        delta = correct ? Math.round(min + ((max - min) * msLeft(a.at)) / live.limit) : -wrong;
      }
      if (kind !== 'final') delta = this.addScore(p, delta);
      results.push({ playerId: p.id, choice: a ? a.choice : null, correct, delta, ms: a ? a.at - live.startedAt : null });
    }
    const res: Results = { questionId: q.id, answer: q.answer, perPlayer: results };
    if (kind === 'final') {
      const amount = this.pot();
      const winners = results.filter((r) => r.correct).map((r) => r.playerId);
      const share = winners.length ? Math.floor(amount / winners.length) : 0;
      for (const r of results) if (r.correct) r.delta = this.addScore(this.player(r.playerId)!, share);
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
      } else {
        d.bomb!.holderId = holder;
        this.askQuestion(now);
        d.results = res;
      }
      return;
    }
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
    d.deadline = now + this.talk('reveal');
  }

  private doSteal(stealer: PlayerData, target: PlayerData, now: number) {
    const amount = -this.addScore(target, -this.s.steal.amount);
    this.addScore(stealer, amount);
    this.finishSteal({ stealerId: stealer.id, targetId: target.id, amount }, now);
  }

  private finishSteal(steal: NonNullable<Results['steal']>, now: number) {
    const d = this.data;
    d.results = { ...d.results!, steal };
    d.stealerId = null;
    d.phase = 'reveal';
    d.deadline = now + this.talk('reveal');
  }

  private explode(at: number) {
    const d = this.data;
    const p = this.player(d.bomb!.holderId)!;
    const delta = this.addScore(p, -this.s.bomb.explode);
    d.results = { perPlayer: [], explosion: { playerId: p.id, delta } };
    d.live = null;
    d.phase = 'explode';
    d.deadline = at + this.talk('explode');
  }

  private endRound(now: number) {
    const d = this.data;
    d.phase = 'scores';
    d.results = { perPlayer: [], standings: this.standings() };
    d.live = null;
    d.deadline = now + this.talk('scores');
  }

  private gameOver() {
    const d = this.data;
    d.phase = 'over';
    d.results = { perPlayer: [], standings: this.standings() };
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

  /** The state frame for one connection (pass the player id for a phone). */
  view(now: number, forPlayerId?: string): StateMsg {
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
      players: d.players.map(({ id, name, avatar, score, connected }) => ({ id, name, avatar, score, connected })),
      now,
      settings: { ...d.settings },
    };
    const qid = d.live?.questionId ?? (d.phase !== 'explode' ? d.results?.questionId : undefined);
    const q = qid && (d.phase === 'question' || d.phase === 'steal' || d.phase === 'pass' || d.phase === 'reveal') ? this.qById.get(qid) : undefined;
    if (q) {
      msg.question = { id: q.id, category: q.category, difficulty: q.difficulty, question: q.question, choices: [...q.choices] };
      if (q.emoji) msg.question.emoji = [...q.emoji];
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
    return msg;
  }
}
