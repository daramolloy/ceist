// Ceist! WebSocket protocol (owned by ticket B; host, watch and play pages import it).
//
// Every frame is one JSON object with a `type` field. The server is authoritative
// for timing and scoring: clients only send intents and render `state`.
//
// The spec contract (docs/spec.md) is implemented exactly:
//   client -> server: join, rejoin, answer, buzz, start, next, settings
//   server -> client: state, tick, error
// Additions (needed by the round rules; additive, nothing in the contract changed):
//   client -> server: steal {targetId}, pass {targetId}
//   server -> client: welcome {playerId, token, code, role}, buzz {playerId}
//   state carries optional extra fields (code, settings, answered, you, bomb, ...).
//
// Connecting: POST /api/rooms -> CreateRoomResponse; then open a WebSocket on
//   /api/rooms/<CODE>/ws?role=host&hostToken=<hostToken>   (the TV screen)
//   /api/rooms/<CODE>/ws?role=play                           (a phone; then send join or rejoin)
//   /api/rooms/<CODE>/ws?role=watch                          (spectator, read-only)
// Times: `deadline` and `now` are server epoch milliseconds; use `deadline - now`
// (or the `tick` messages) rather than the local clock.

export const PROTOCOL_VERSION = 1;

export const MAX_PLAYERS = 8;
export const NAME_MAX_LENGTH = 16;
export const ROOM_CODE_LENGTH = 4;
/** Room code alphabet: no I or O (look like 1 and 0). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Avatar ids a player can pick; the pages decide how to draw them. */
export const AVATARS = [
  'sheep',
  'hare',
  'fox',
  'salmon',
  'badger',
  'puffin',
  'heron',
  'seal',
  'harp',
  'spud',
  'currach',
  'teapot',
] as const;
export type Avatar = (typeof AVATARS)[number];

export type Role = 'host' | 'play' | 'watch';

/** Age level of a game (docs/levels.md): one per game, picked in the lobby. */
export const LEVELS = ['child', 'teen', 'adult'] as const;
export type Level = (typeof LEVELS)[number];
export const DEFAULT_LEVEL: Level = 'adult';
export const isLevel = (v: unknown): v is Level => typeof v === 'string' && (LEVELS as readonly string[]).includes(v);
/** Multiplier on the answering-phase timers (fastest, steal, stealPick, bomb, pass, countdown, final). */
export const LEVEL_TIME_SCALE: Record<Level, number> = { child: 2, teen: 1.25, adult: 1 };

export type RoundKind = 'fastest' | 'steal' | 'bomb' | 'countdown' | 'final';

/** Round order of a standard game. */
export const ROUND_ORDER: readonly RoundKind[] = ['fastest', 'steal', 'bomb', 'countdown', 'final'];

/** Display names (Irish flavour, original). */
export const ROUND_NAMES: Record<RoundKind, string> = {
  fastest: 'Mear! Fastest Finger',
  steal: 'Robáil! Point Steal',
  bomb: 'An Buama! Pass the Bomb',
  countdown: 'Tic Toc! Countdown',
  final: 'An Pota! The Final',
};

/**
 * lobby    waiting for players; host sends start
 * intro    round introduction (deadline = auto-advance)
 * question a question is live (deadline = answer cut-off)
 * steal    point steal: `stealerId` picks a target to rob (deadline = pick cut-off)
 * pass     pass the bomb: the holder picks who gets it next
 * reveal   answer shown with per-player results
 * explode  the bomb went off (results.explosion)
 * scores   end-of-round scoreboard
 * over     game finished (results.standings)
 */
export type Phase = 'lobby' | 'intro' | 'question' | 'steal' | 'pass' | 'reveal' | 'explode' | 'scores' | 'over';

export type ChoiceIndex = 0 | 1 | 2 | 3;

export interface PlayerView {
  id: string;
  name: string;
  avatar: string;
  score: number;
  connected: boolean;
}

export interface RoundView {
  /** 0-based index into the game's round list. */
  index: number;
  kind: RoundKind;
  name: string;
  /** Number of rounds in this game. */
  total: number;
  /** 1-based number of the current question in this round (0 before the first). */
  questionNumber: number;
  /** Questions in this round (bomb round: number of bombs). */
  questionCount: number;
}

export interface QuestionView {
  id: string;
  category: string;
  difficulty: 1 | 2 | 3 | 4;
  question: string;
  choices: [string, string, string, string];
  /** Child level: one emoji per choice, in choice order. */
  emoji?: [string, string, string, string];
  /** Length of the read-aloud audio in ms (only while the question is live; absent when not read aloud). */
  readMs?: number;
  /** Only present once the answer is revealed (steal, pass, reveal phases). */
  answer?: ChoiceIndex;
}

export interface PlayerResult {
  playerId: string;
  /** null = did not answer in time. */
  choice: ChoiceIndex | null;
  correct: boolean;
  /** Points won (+) or lost (-) on this question. */
  delta: number;
  /** Milliseconds from question start to answer. */
  ms: number | null;
}

export interface StealResult {
  stealerId: string;
  targetId: string | null;
  amount: number;
}

export interface ExplosionResult {
  playerId: string;
  delta: number;
}

export interface Standing {
  playerId: string;
  score: number;
  rank: number;
}

export interface Results {
  questionId?: string;
  answer?: ChoiceIndex;
  perPlayer: PlayerResult[];
  steal?: StealResult;
  explosion?: ExplosionResult;
  /** Final round: pot on this question and how it was shared. */
  pot?: { amount: number; share: number; winners: string[]; rollover: number };
  /** End of a round or the game. */
  standings?: Standing[];
}

export interface Settings {
  /** Cheeky pub-tone questions and lines. Only applies at the adult level. */
  pubMode: boolean;
  voice: boolean;
  level: Level;
}

// ---------------------------------------------------------------- client -> server

export interface JoinMsg { type: 'join'; name: string; avatar: string }
export interface RejoinMsg { type: 'rejoin'; playerId: string; token: string }
export interface AnswerMsg { type: 'answer'; questionId: string; choice: ChoiceIndex }
export interface BuzzMsg { type: 'buzz' }
export interface StartMsg { type: 'start' }
export interface NextMsg { type: 'next' }
/** `level` is optional (omitted = keep the current one); it only takes effect in the lobby. */
export interface SettingsMsg { type: 'settings'; pubMode: boolean; voice: boolean; level?: Level }
/** Addition: point steal, the stealer names the target. */
export interface StealMsg { type: 'steal'; targetId: string }
/** Addition: pass the bomb, the holder names the next holder. */
export interface PassMsg { type: 'pass'; targetId: string }

export type ClientMessage =
  | JoinMsg
  | RejoinMsg
  | AnswerMsg
  | BuzzMsg
  | StartMsg
  | NextMsg
  | SettingsMsg
  | StealMsg
  | PassMsg;

/** Messages only the host connection may send. */
export const HOST_ONLY: readonly ClientMessage['type'][] = ['start', 'next', 'settings'];

// ---------------------------------------------------------------- server -> client

export interface StateMsg {
  type: 'state';
  phase: Phase;
  /** null in the lobby. */
  round: RoundView | null;
  players: PlayerView[];
  question?: QuestionView;
  deadline?: number;
  results?: Results;
  /**
   * Read-aloud gate (question phase, only when the question is read aloud): server time until which
   * Timmy is reading. Answers and buzzes are refused before it; every timer and points drain starts here.
   */
  readUntil?: number;
  // ---- optional extras (additions)
  /** Server clock when this state was sent (epoch ms). */
  now?: number;
  code?: string;
  settings?: Settings;
  /** Ids of players who have locked in an answer to the live question. */
  answered?: string[];
  /** Per-connection: who this socket is (phones only). */
  you?: { id: string; choice: ChoiceIndex | null };
  /** Pass the bomb: who holds it. The fuse is secret. */
  bomb?: { holderId: string; bombNumber: number };
  /** Point steal: who is choosing a target. */
  stealerId?: string;
  /** Countdown: points on offer drain linearly from `max` at `startedAt` to `min` at `deadline`. */
  value?: { max: number; min: number; startedAt: number };
  /** Final round: pot on the live question. */
  pot?: number;
}

export interface TickMsg { type: 'tick'; msLeft: number }

export type ErrorCode =
  | 'bad_message'
  | 'not_host'
  | 'not_joined'
  | 'already_joined'
  | 'room_full'
  | 'bad_name'
  | 'bad_avatar'
  | 'bad_token'
  | 'wrong_phase'
  | 'stale_question'
  | 'too_early'
  | 'already_answered'
  | 'not_your_turn'
  | 'bad_target'
  | 'not_enough_players'
  | 'rate_limited'
  | 'no_room';

export interface ErrorMsg { type: 'error'; code: ErrorCode; msg: string }

/** Addition: sent to a phone after join/rejoin succeeds; keep playerId+token to rejoin. */
export interface WelcomeMsg { type: 'welcome'; playerId: string; token: string; code: string; role: Role }

/** Addition: a player pressed buzz (for sounds and podium flashes on the TV). */
export interface BuzzEventMsg { type: 'buzz'; playerId: string }

export type ServerMessage = StateMsg | TickMsg | ErrorMsg | WelcomeMsg | BuzzEventMsg;

// ---------------------------------------------------------------- HTTP

export interface CreateRoomResponse { code: string; hostToken: string }

export function wsPath(code: string, role: Role, hostToken?: string): string {
  const q = new URLSearchParams({ role });
  if (hostToken) q.set('hostToken', hostToken);
  return `/api/rooms/${encodeURIComponent(code)}/ws?${q.toString()}`;
}

// ---------------------------------------------------------------- validation

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length <= max;
const isChoice = (v: unknown): v is ChoiceIndex => v === 0 || v === 1 || v === 2 || v === 3;

/** Parse and validate one client frame. Returns null when it is not a valid ClientMessage. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > 2048) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(v) || typeof v.type !== 'string') return null;
  switch (v.type) {
    case 'join':
      return isStr(v.name, 64) && isStr(v.avatar, 32) ? { type: 'join', name: v.name, avatar: v.avatar } : null;
    case 'rejoin':
      return isStr(v.playerId, 32) && isStr(v.token, 128) ? { type: 'rejoin', playerId: v.playerId, token: v.token } : null;
    case 'answer':
      return isStr(v.questionId, 64) && isChoice(v.choice) ? { type: 'answer', questionId: v.questionId, choice: v.choice } : null;
    case 'buzz':
    case 'start':
    case 'next':
      return { type: v.type };
    case 'settings':
      if (typeof v.pubMode !== 'boolean' || typeof v.voice !== 'boolean') return null;
      if (v.level === undefined) return { type: 'settings', pubMode: v.pubMode, voice: v.voice };
      return isLevel(v.level) ? { type: 'settings', pubMode: v.pubMode, voice: v.voice, level: v.level } : null;
    case 'steal':
    case 'pass':
      return isStr(v.targetId, 32) ? { type: v.type, targetId: v.targetId } : null;
    default:
      return null;
  }
}
