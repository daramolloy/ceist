// Running numbers the screen remembers across states for its graphics: answer streaks
// (podium flames), who has been robbed most (steal round) and the scores at the last
// scoreboard (so the score race can animate overtakes). app.ts feeds it every state.
import type { StateMsg } from '../shared/protocol';

export interface ShowStatsView {
  /** Correct answers in a row, per player id. */
  streaks: Record<string, number>;
  /** Times each player was robbed this game. */
  robbed: Record<string, number>;
  /** Scores at the previous scoreboard (empty before the first: everyone starts from 0). */
  racePrev: Record<string, number>;
}

export class ShowStats {
  streaks: Record<string, number> = {};
  robbed: Record<string, number> = {};
  racePrev: Record<string, number> = {};
  private lastBoard: Record<string, number> = {};

  observe(prev: StateMsg | null, next: StateMsg) {
    const entered = !prev || prev.phase !== next.phase;
    if (!entered) return;
    if (next.phase === 'lobby') {
      this.streaks = {};
      this.robbed = {};
      this.racePrev = {};
      this.lastBoard = {};
      return;
    }
    if (next.phase === 'reveal') {
      const per = next.results?.perPlayer ?? [];
      for (const r of per) this.streaks[r.playerId] = r.correct ? (this.streaks[r.playerId] ?? 0) + 1 : 0;
      const t = next.results?.steal?.targetId;
      if (t) this.robbed[t] = (this.robbed[t] ?? 0) + 1;
    }
    if (next.phase === 'explode') {
      const id = next.results?.explosion?.playerId;
      if (id) this.streaks[id] = 0;
    }
    if (next.phase === 'scores' || next.phase === 'over') {
      this.racePrev = this.lastBoard;
      this.lastBoard = Object.fromEntries((next.results?.standings ?? next.players.map((p) => ({ playerId: p.id, score: p.score }))).map((x) => [x.playerId, x.score]));
    }
  }

  view(): ShowStatsView {
    return { streaks: this.streaks, robbed: this.robbed, racePrev: this.racePrev };
  }
}
