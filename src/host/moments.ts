// What the show does when the room state changes: which sound plays, which kind of
// host line is said (and with which placeholders), and the host's pose.
import type { HostLineKind } from '../shared/content';
import type { PlayerView, RoundKind, StateMsg } from '../shared/protocol';
import type { Pose } from './character';
import type { SfxId } from './sfx';
import type { Vars } from './lines';

export interface Moment {
  sfx?: SfxId;
  line?: { kind: HostLineKind; round?: RoundKind; vars: Vars };
  pose?: Pose;
}

const nameOf = (s: StateMsg, id: string | undefined | null) => s.players.find((p) => p.id === id)?.name;
const leader = (players: PlayerView[]) => [...players].sort((a, b) => b.score - a.score)[0];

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
      const bestId = right[0]?.playerId ?? r?.pot?.winners[0];
      const best = nameOf(next, bestId);
      const vars: Vars = { ...leadVars };
      if (best) vars.name = best;
      const q = next.question;
      if (q && q.answer !== undefined) vars.answer = q.choices[q.answer];
      if (right[0]) vars.points = right[0].delta;
      else if (r?.pot) vars.points = r.pot.share;
      if (r?.steal?.targetId) out.push({ sfx: 'steal' });
      out.push({
        sfx: anyRight ? 'correct' : 'wrong',
        line: { kind: final ? 'final' : anyRight ? 'correct' : 'wrong', vars },
        pose: final ? 'final' : anyRight ? 'correct' : 'wrong',
      });
      break;
    }
    case 'explode':
      if (changed) {
        const n = nameOf(next, next.results?.explosion?.playerId);
        out.push({ sfx: 'boom', line: { kind: 'bomb', vars: n ? { name: n } : {} }, pose: 'bomb' });
      }
      break;
    case 'scores':
      if (changed) out.push({ sfx: 'scores', line: { kind: 'slag', vars: leadVars }, pose: 'idle' });
      break;
    case 'over':
      if (changed) out.push({ sfx: 'winner', line: { kind: 'outro', vars: lead ? { ...leadVars, name: lead.name } : {} }, pose: 'outro' });
      break;
  }
  return out;
}
