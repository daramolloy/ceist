// The cast on the host and watch screens: which character each player plays, and what it is
// doing (cast.css states) for a given state message. Pure, so render.ts stays testable.
import { castAssignments, castBadge, castHtml, castMember, type CastState } from '../shared/cast';
import type { PlayerResult, PlayerView, StateMsg } from '../shared/protocol';
import type { PickedLine } from './lines';

/** How long a new arrival (a join or a new pick) strikes its "picked" pose on the TV. */
export const ARRIVAL_MS = 1600;

const memo = new WeakMap<readonly PlayerView[], Map<string, string>>();
/** Player id -> character id for this state (their pick, or a stand-in for rooms from before the cast). */
export function castOf(s: Pick<StateMsg, 'players'>): Map<string, string> {
  let m = memo.get(s.players);
  if (!m) memo.set(s.players, (m = castAssignments(s.players)));
  return m;
}

/** A player's head-and-shoulders badge (chart chips, the score race): drop-in for the old avatar art. */
export const playerBadge = (s: Pick<StateMsg, 'players'>, playerId: string | undefined): string => castBadge(castOf(s).get(playerId ?? '') ?? '');

export interface CastCtx {
  now: number;
  buzzing: string[];
  /** Player id -> server time their character arrived (app.ts CastWatch). */
  arrivals?: Record<string, number>;
}

/** What a player's character is doing on their podium. */
export function podiumState(p: PlayerView, s: StateMsg, ctx: CastCtx, res?: PlayerResult): CastState {
  if (!p.connected) return 'idle';
  if (ctx.buzzing.includes(p.id)) return 'buzz';
  const holds = s.bomb?.holderId === p.id;
  switch (s.phase) {
    case 'lobby': {
      const at = ctx.arrivals?.[p.id];
      return at != null && ctx.now - at >= 0 && ctx.now - at < ARRIVAL_MS ? 'picked' : 'idle';
    }
    case 'question':
      if (holds && s.round?.kind === 'bomb') return 'nervous';
      return s.answered?.includes(p.id) ? 'locked' : 'idle';
    case 'pass':
      return holds ? 'nervous' : 'idle';
    case 'steal':
      return s.stealerId === p.id ? 'locked' : 'idle';
    case 'reveal': {
      const st = s.results?.steal;
      if (st?.targetId === p.id && st.amount) return 'wrong';
      if (s.results?.pot?.winners.includes(p.id)) return 'correct';
      if (!res) return 'idle';
      if (res.correct) return 'correct';
      return res.choice === null ? 'idle' : 'wrong';
    }
    case 'explode':
      return s.results?.explosion?.playerId === p.id ? 'wrong' : 'idle';
    case 'awards':
      // the award card's winner celebrates on their podium too
      return s.results?.awards?.[s.award ?? 0]?.playerId === p.id ? 'correct' : 'idle';
    case 'scores':
    case 'over': {
      const rank = s.results?.standings?.find((x) => x.playerId === p.id)?.rank ?? rankOf(s, p);
      if (rank === 1 && p.score > 0) return 'win';
      if (s.phase === 'over') return 'lose';
      return rank === s.players.length && s.players.length > 1 ? 'lose' : 'idle';
    }
    default:
      return 'idle';
  }
}

const rankOf = (s: StateMsg, p: PlayerView) => 1 + s.players.filter((o) => o.score > p.score).length;

/** A player's character for their podium. */
export function podiumCast(p: PlayerView, index: number, s: StateMsg, ctx: CastCtx, res?: PlayerResult): string {
  const id = castOf(s).get(p.id) ?? '';
  const at = ctx.arrivals?.[p.id];
  const enterAge = s.phase === 'lobby' && at != null ? ctx.now - at : undefined;
  return castHtml(id, podiumState(p, s, ctx, res), { now: ctx.now, offsetMs: index * 700, enterAge });
}

/** A player's whole character in a fixed state (the winner's card, the sooty bomb victim). */
export function playerCast(s: StateMsg, playerId: string, state: CastState, now: number, cls = ''): string {
  return castHtml(castOf(s).get(playerId) ?? '', state, { now, cls });
}

/**
 * Timmy's word on a pick (roster.ts quips): a bubble-only line (no audio clip), in the shape
 * speak() takes. The name is the player's, as typed.
 */
export function castQuip(p: PlayerView, s: Pick<StateMsg, 'players'>): PickedLine {
  const c = castMember(castOf(s).get(p.id));
  const text = (c?.quip ?? '{name} is in!').replace('{name}', p.name);
  return { id: `cast-${c?.id ?? 'in'}`, kind: 'idle', tone: 'family', text, audio: '', durationMs: 2800 };
}

/**
 * Remembers when each player's character arrived (their join, or a new pick), so the TV can make
 * a cheeky entrance and Timmy can say something. update() returns the players whose character changed.
 */
export class CastWatch {
  private seen = new Map<string, string>();
  private at: Record<string, number> = {};
  private first = true;

  update(s: StateMsg, now: number): PlayerView[] {
    const cast = castOf(s);
    const changed: PlayerView[] = [];
    const ids = new Set<string>();
    for (const p of s.players) {
      ids.add(p.id);
      const c = cast.get(p.id) ?? '';
      const before = this.seen.get(p.id);
      if (before !== c) {
        this.seen.set(p.id, c);
        // the first state after the TV loads is not an arrival (everyone was already there)
        if (!this.first && s.phase === 'lobby') {
          this.at[p.id] = now;
          changed.push(p);
        }
      }
    }
    for (const id of [...this.seen.keys()]) if (!ids.has(id)) this.seen.delete(id);
    this.first = false;
    return changed;
  }

  /** Arrival times still worth drawing. */
  arrivals(now: number): Record<string, number> {
    for (const [id, t] of Object.entries(this.at)) if (now - t > ARRIVAL_MS) delete this.at[id];
    return { ...this.at };
  }
}
