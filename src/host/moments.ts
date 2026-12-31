// What the show does when the room state changes: which sound plays, which kind of
// host line is said (and with which placeholders), and the host's pose.
import type { HostLineKind } from '../shared/content';
import type { AwardId, PlayerView, RoundKind, StateMsg } from '../shared/protocol';
import type { Pose } from './character';
import type { SfxId } from './sfx';
import type { Vars } from './lines';

export interface Moment {
  sfx?: SfxId;
  line?: { kind: HostLineKind; round?: RoundKind; award?: AwardId; vars: Vars };
  pose?: Pose;
}

const nameOf = (s: StateMsg, id: string | undefined | null) => s.players.find((p) => p.id === id)?.name;

/** The clear leader: top score above zero and strictly ahead of everyone else (no tie), else none. */
export function leader(players: PlayerView[]): PlayerView | undefined {
  const [top, second] = [...players].sort((a, b) => b.score - a.score);
  return top && top.score > 0 && (!second || top.score > second.score) ? top : undefined;
}

/** Pass-the-bomb lines: at most one every this many ms, and never over a line still being said. */
export const BOMB_PASS_GAP_MS = 4000;
export function bombPassAllowed(now: number, lastPassLineAt: number | null, voiceUntil: number): boolean {
  return now >= voiceUntil && (lastPassLineAt === null || now - lastPassLineAt >= BOMB_PASS_GAP_MS);
}

/** The sting under each award card. */
const AWARD_SFX: Partial<Record<AwardId, SfxId>> = { robber: 'steal', robbed: 'steal', magnet: 'fuse', blasted: 'boom', spoon: 'scores' };

export function momentsFor(prev: StateMsg | null, next: StateMsg): Moment[] {
  const out: Moment[] = [];
  const changed = !prev || prev.phase !== next.phase;
  const lead = leader(next.players);
  const leadVars: Vars = lead ? { leader: lead.name } : {};

  if (prev) {
    const had = new Set(prev.players.map((p) => p.id));
    for (const p of next.players) if (!had.has(p.id)) out.push({ sfx: 'join' });
  }

  switch (next.phase) {
    case 'lobby':
      if (changed) out.push({ line: { kind: 'intro', vars: {} }, pose: 'intro' });
      break;
    case 'intro':
      if (changed || prev?.round?.index !== next.round?.index)
        out.push({ sfx: 'fanfare', line: { kind: 'round-intro', round: next.round?.kind, vars: leadVars }, pose: 'intro' });
      break;
    case 'question': {
      if (changed || prev?.question?.id !== next.question?.id) {
        out.push({ sfx: next.round?.kind === 'bomb' ? 'fuse' : 'question', pose: 'idle' });
        // the bomb was just passed (same bomb, new holder): a hot-potato line about the new holder
        const holder = next.bomb?.holderId;
        if (prev?.phase === 'pass' && holder && prev.bomb?.bombNumber === next.bomb?.bombNumber && prev.bomb?.holderId !== holder) {
          const n = nameOf(next, holder);
          out.push({ line: { kind: 'bomb-pass', vars: n ? { name: n } : {} }, pose: 'bomb' });
        }
      } else {
        const had = new Set(prev?.answered ?? []);
        if ((next.answered ?? []).some((id) => !had.has(id))) out.push({ sfx: 'lock' });
      }
      break;
    }
    case 'steal':
      if (changed) {
        const n = nameOf(next, next.stealerId);
        out.push({ sfx: 'steal', line: { kind: 'steal', vars: n ? { name: n } : {} }, pose: 'correct' });
      }
      break;
    case 'pass':
      if (changed) out.push({ sfx: 'tick', pose: 'bomb' });
      break;
    case 'reveal': {
      if (!changed) break;
      const r = next.results;
      const right = (r?.perPlayer ?? []).filter((p) => p.correct).sort((a, b) => b.delta - a.delta);
      const final = next.round?.kind === 'final';
      const anyRight = right.length > 0 || (r?.pot?.winners.length ?? 0) > 0;
      const allRight = next.players.length >= 2 && right.length === next.players.length;
      const bestId = right[0]?.playerId ?? r?.pot?.winners[0];
      const best = nameOf(next, bestId);
      const vars: Vars = { ...leadVars };
      if (best) vars.name = best;
      else if (!final && !anyRight) {
        // nobody right: name the first player who answered (wrongly), for the personal wrong lines
        const firstWrong = (r?.perPlayer ?? []).filter((p) => p.choice !== null).sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity))[0];
        const n = nameOf(next, firstWrong?.playerId);
        if (n) vars.name = n;
      }
      const q = next.question;
      if (q && q.answer !== undefined) vars.answer = q.choices[q.answer];
      if (right[0]) vars.points = right[0].delta;
      else if (r?.pot) vars.points = r.pot.share;
      if (r?.steal?.targetId) out.push({ sfx: 'steal' });
      out.push({
        sfx: anyRight ? 'correct' : 'wrong',
        line: { kind: final ? 'final' : anyRight ? 'correct' : 'wrong', vars },
        // everyone right (a room of two or more): the big pose
        pose: final ? 'final' : allRight ? 'cheer' : anyRight ? 'correct' : 'wrong',
      });
      break;
    }
    case 'explode':
      if (changed) {
        const n = nameOf(next, next.results?.explosion?.playerId);
        out.push({ sfx: 'boom', line: { kind: 'bomb', vars: n ? { name: n } : {} }, pose: 'shock' });
      }
      break;
    case 'scores':
      if (changed) out.push({ sfx: 'scores', line: { kind: 'slag', vars: leadVars }, pose: 'idle' });
      break;
    case 'awards': {
      // each award card: its sting, and Timmy hands it out (the award's own lines, {name} = who won it)
      if (!changed && prev?.award === next.award) break;
      const a = next.results?.awards?.[next.award ?? 0];
      if (!a) break;
      const n = nameOf(next, a.playerId);
      out.push({ sfx: AWARD_SFX[a.id] ?? 'correct', line: { kind: 'award', award: a.id, vars: n ? { name: n } : {} }, pose: a.id === 'blasted' ? 'shock' : 'cheer' });
      break;
    }
    case 'over':
      if (changed) out.push({ sfx: 'winner', line: { kind: 'outro', vars: lead ? { ...leadVars, name: lead.name } : {} }, pose: 'outro' });
      break;
  }
  return out;
}
