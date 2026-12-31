// End-of-game awards (docs/host-screen.md "Awards"): the funny trophies handed out before the
// winner is crowned. The engine keeps PlayerStats for every player through the game
// (worker/engine.ts), picks the awards with pickAwards() when the last scoreboard ends, and
// sends them in the state (results.awards; state.award = the card on screen in the `awards`
// phase). The TV (src/host/awards.ts) and the phones (src/play) word them with awardInfo().
// Pure and deterministic: the same game always gives the same awards.
import type { CastState } from './cast/art';
import type { Award, AwardId, Level, Standing } from './protocol';

/** What the engine counts for each player during a game. All plain numbers (saved with the room). */
export interface PlayerStats {
  /** Questions this player answered (locked in a choice). */
  answered: number;
  correct: number;
  /** Locked in a wrong answer. */
  wrong: number;
  /** Fastest right answer (ms from the clock starting), null before the first. */
  fastestMs: number | null;
  /** Sum of the ms of every right answer (for the average). */
  correctMs: number;
  /** Sum of the ms of every answer, right or wrong. */
  answerMs: number;
  /** Right answers in a row now, and the longest run. */
  streak: number;
  bestStreak: number;
  /** Right answers locked in during the last second of the clock. */
  lucky: number;
  /** Points this player stole from others, and how many robberies. */
  stole: number;
  robberies: number;
  /** Points stolen from this player, and how many times. */
  lost: number;
  robbed: number;
  /** Times the bomb landed on this player (a new bomb, a pass, a pass timeout). */
  bombHeld: number;
  /** Times it went off in their hands, and the points it cost. */
  explosions: number;
  bombLost: number;
  /** Points won from the final's pot. */
  potWon: number;
  /** The worst rank this player had on a scoreboard before the last one (0 = no scoreboard yet). */
  worstRank: number;
}

export const emptyStats = (): PlayerStats => ({
  answered: 0, correct: 0, wrong: 0, fastestMs: null, correctMs: 0, answerMs: 0, streak: 0, bestStreak: 0, lucky: 0,
  stole: 0, robberies: 0, lost: 0, robbed: 0, bombHeld: 0, explosions: 0, bombLost: 0, potWon: 0, worstRank: 0,
});

/** A right answer locked in with at most this much of the clock left (ms, times the room's timing scale) is a lucky one. */
export const LUCKY_MS = 1000;
/** Cards shown: at least MIN (when there are enough awards to give), at most MAX. */
export const AWARDS_MIN = 3;
export const AWARDS_MAX = 5;

/**
 * The awards in priority order (earlier ones are handed out first). `value` is the stat (null = not
 * eligible); `low` = the smallest value wins; `min` = the least a winner needs.
 */
interface Def {
  id: AwardId;
  value: (s: PlayerStats, rank: number) => number | null;
  low?: boolean;
  min?: number;
  detail?: (s: PlayerStats, rank: number) => number;
}
const avg = (sum: number, n: number) => Math.round(sum / Math.max(1, n));
export const AWARD_DEFS: readonly Def[] = [
  { id: 'fastest', value: (s) => s.fastestMs, low: true },
  { id: 'robber', value: (s) => s.stole, min: 1, detail: (s) => s.robberies },
  { id: 'robbed', value: (s) => s.lost, min: 1, detail: (s) => s.robbed },
  { id: 'magnet', value: (s) => s.bombHeld, min: 2, detail: (s) => s.explosions },
  { id: 'blasted', value: (s) => s.explosions, min: 1, detail: (s) => s.bombLost },
  { id: 'lucky', value: (s) => s.lucky, min: 1 },
  // the climb from their worst scoreboard to the final one (detail: that worst rank)
  { id: 'comeback', value: (s, rank) => (s.worstRank > 0 ? s.worstRank - rank : null), min: 1, detail: (s) => s.worstRank },
  { id: 'streak', value: (s) => s.bestStreak, min: 3 },
  { id: 'pot', value: (s) => s.potWon, min: 1 },
  { id: 'brainbox', value: (s) => s.correct, min: 3 },
  { id: 'speedy', value: (s) => (s.correct >= 3 ? avg(s.correctMs, s.correct) : null), low: true },
  { id: 'brave', value: (s) => s.wrong, min: 2 },
  { id: 'thinker', value: (s) => (s.answered >= 3 ? avg(s.answerMs, s.answered) : null), min: 1 },
];

/**
 * Picks 3 to 5 awards so that as many different players as possible get one:
 * 1. In priority order, each award goes to the player with the best stat, if they qualify and have
 *    no award yet (first for everyone but the winners, then the winners too: the winner already
 *    gets the fanfare). An award whose best player already has one is skipped, never handed to
 *    the runner-up (the "Fastest Finger" is always the fastest).
 * 2. Last place (on their own, with two or more players) gets the consolation `spoon` if they
 *    have nothing yet, in place of the last award picked when that would make more than five.
 * 3. Too few cards (a small room): the unused awards go to their best players anyway, until there
 *    are three or nothing is left.
 * Ties on a stat go to someone with fewer awards, then the lower-placed player, then join order.
 * The cards are shown worst final place first (the build-up to the winner), the spoon first of all.
 */
export function pickAwards(players: readonly { id: string }[], stats: Record<string, PlayerStats | undefined>, standings: readonly Standing[]): Award[] {
  const ids = players.map((p) => p.id);
  if (!ids.length) return [];
  const rankOf = new Map(standings.map((s) => [s.playerId, s.rank]));
  const rank = (id: string) => rankOf.get(id) ?? ids.length;
  const stat = (id: string) => stats[id] ?? emptyStats();
  const count = new Map<string, number>();
  const out: Award[] = [];
  const used = new Set<AwardId>();
  const give = (d: Def, id: string) => {
    const s = stat(id);
    const a: Award = { id: d.id, playerId: id, value: d.value(s, rank(id)) ?? 0 };
    if (d.detail) a.detail = d.detail(s, rank(id));
    out.push(a);
    used.add(d.id);
    count.set(id, (count.get(id) ?? 0) + 1);
  };
  /** The players tied on the best qualifying value for an award, best-placed for a tie-break last. */
  const best = (d: Def, among: string[]): string[] => {
    const vals = among.map((id) => ({ id, v: d.value(stat(id), rank(id)) })).filter((x): x is { id: string; v: number } => x.v != null && x.v >= (d.min ?? 0));
    if (!vals.length) return [];
    const top = d.low ? Math.min(...vals.map((x) => x.v)) : Math.max(...vals.map((x) => x.v));
    return vals.filter((x) => x.v === top).map((x) => x.id);
  };
  const order = (cands: string[]) =>
    [...cands].sort((a, b) => (count.get(a) ?? 0) - (count.get(b) ?? 0) || rank(b) - rank(a) || ids.indexOf(a) - ids.indexOf(b));
  const winners = ids.filter((id) => rank(id) === 1);
  // 1. one each: non-winners first, then the winners
  for (const pass of [false, true]) {
    for (const d of AWARD_DEFS) {
      if (out.length >= AWARDS_MAX || used.has(d.id)) continue;
      // the best of everyone: an award is never handed to a runner-up
      const top = best(d, ids).filter((id) => !count.has(id) && (pass || !winners.includes(id)));
      if (top.length) give(d, order(top)[0]);
    }
  }
  // 2. the consolation prize for last place on their own
  const sorted = [...ids].sort((a, b) => rank(b) - rank(a));
  const last = sorted[0];
  const soloLast = ids.length >= 2 && rank(last) > 1 && ids.filter((id) => rank(id) === rank(last)).length === 1;
  if (soloLast && !count.has(last)) {
    if (out.length >= AWARDS_MAX) {
      const drop = out.pop()!;
      used.delete(drop.id);
      count.set(drop.playerId, (count.get(drop.playerId) ?? 1) - 1);
      if (!count.get(drop.playerId)) count.delete(drop.playerId);
    }
    out.push({ id: 'spoon', playerId: last, value: 0 });
    count.set(last, 1);
  }
  // 3. a small room: top up to three with the awards still unused
  for (const d of AWARD_DEFS) {
    if (out.length >= AWARDS_MIN) break;
    if (used.has(d.id)) continue;
    const top = best(d, ids);
    if (top.length) give(d, order(top)[0]);
  }
  // the build-up: the spoon first, then worst final place first, priority order within a player
  const prio = (a: Award) => (a.id === 'spoon' ? -1 : AWARD_DEFS.findIndex((d) => d.id === a.id));
  return out
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (x.a.id === 'spoon' ? -1 : 0) - (y.a.id === 'spoon' ? -1 : 0) || rank(y.a.playerId) - rank(x.a.playerId) || prio(x.a) - prio(y.a) || x.i - y.i)
    .map((x) => x.a);
}

// ---------------------------------------------------------------- wording (TV and phones)

export interface AwardInfo {
  /** The trophy's name, e.g. "Fastest Finger". */
  title: string;
  /** The stat line under the name, e.g. "Right in 1.2 seconds". */
  stat: string;
  /** What the winner's character does on the card. */
  pose: CastState;
  /** The prize: a gold cup, a rosette, or a wooden spoon. */
  prize: 'cup' | 'rosette' | 'spoon';
  /** How the crowd reacts. */
  crowd: 'cheer' | 'gasp' | 'ovation';
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} seconds`;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const pts = (n: number) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} points`;
const ORD = ['th', 'st', 'nd', 'rd'];
export const ordinal = (n: number) => {
  const v = n % 100;
  return n + (ORD[(v - 20) % 10] || ORD[v] || ORD[0]);
};

/** The award's name, stat line, pose and prize; child games get gentler names. */
export function awardInfo(a: Award, level: Level): AwardInfo {
  const child = level === 'child';
  const v = a.value;
  const d = a.detail ?? 0;
  switch (a.id) {
    case 'fastest':
      return { title: 'Fastest Finger', stat: `A right answer in ${secs(v)}`, pose: 'buzz', prize: 'cup', crowd: 'cheer' };
    case 'robber':
      return { title: child ? 'Cheeky Magpie' : 'Master Thief', stat: `Swiped ${pts(v)}${d > 1 ? ` in ${plural(d, 'steal')}` : ''}`, pose: 'picked', prize: 'rosette', crowd: 'gasp' };
    case 'robbed':
      return { title: child ? 'Most Generous' : 'Most Robbed', stat: child ? `Shared ${pts(v)} with the others` : `Lost ${pts(v)} to robbers${d > 1 ? `, ${times(d)}` : ''}`, pose: child ? 'picked' : 'wrong', prize: 'rosette', crowd: child ? 'cheer' : 'gasp' };
    case 'magnet':
      return { title: child ? 'Hot Potato' : 'Bomb Magnet', stat: `Held the bomb ${times(v)}${d ? `, and it went off ${times(d)}` : ', and it never went off!'}`, pose: 'nervous', prize: 'rosette', crowd: 'gasp' };
    case 'blasted':
      return { title: child ? 'Pop Star' : 'Sooty Face', stat: child ? `Went POP ${times(v)}, and smiled every time` : `Blown up ${times(v)}${d ? ` (${pts(d)} up in smoke)` : ''}`, pose: child ? 'correct' : 'wrong', prize: 'rosette', crowd: child ? 'cheer' : 'gasp' };
    case 'lucky':
      return { title: child ? 'Just in Time' : 'Lucky Guesser', stat: `${plural(v, 'right answer')} in the very last second`, pose: 'picked', prize: 'rosette', crowd: 'cheer' };
    case 'comeback':
      return { title: 'Comeback Kid', stat: `From ${ordinal(d)} place up to ${ordinal(Math.max(1, d - v))}`, pose: 'win', prize: 'cup', crowd: 'ovation' };
    case 'streak':
      return { title: child ? 'On a Roll' : 'Hot Streak', stat: `${v} right answers in a row`, pose: 'correct', prize: 'cup', crowd: 'cheer' };
    case 'pot':
      return { title: 'Pot of Gold', stat: `Took ${pts(v)} from the pot`, pose: 'win', prize: 'cup', crowd: 'cheer' };
    case 'brainbox':
      return { title: child ? 'Clever Clogs' : 'Brainbox', stat: `${v} right answers`, pose: 'correct', prize: 'cup', crowd: 'cheer' };
    case 'speedy':
      return { title: 'Turbo Thumbs', stat: `Right answers in ${secs(v)}, on average`, pose: 'buzz', prize: 'rosette', crowd: 'cheer' };
    case 'brave':
      return { title: 'Have-a-Go Hero', stat: child ? `Had a go every time. Brilliant!` : `${plural(v, 'brave guess', 'brave guesses')} that didn't land. Fair play!`, pose: 'picked', prize: 'rosette', crowd: 'cheer' };
    case 'thinker':
      return { title: child ? 'Careful Thinker' : 'Deep Thinker', stat: `Took ${secs(v)} an answer. Worth the wait!`, pose: 'locked', prize: 'rosette', crowd: 'cheer' };
    case 'spoon':
      return child
        ? { title: 'Super Trier', stat: 'Kept smiling and kept trying, all game long', pose: 'picked', prize: 'rosette', crowd: 'ovation' }
        : { title: 'The Wooden Spoon', stat: 'For the best sport in the room', pose: 'picked', prize: 'spoon', crowd: 'ovation' };
  }
}
