// What the phone should show for a given state: pure, so it is unit-tested.
import type { ChoiceIndex, PlayerView, StateMsg } from '../shared/protocol';

export type Screen =
  | { screen: 'lobby'; count: number }
  | { screen: 'intro'; title: string; number: number; total: number }
  | {
      screen: 'answer';
      question: string;
      choices: string[];
      questionId: string;
      bomb: boolean;
      /** Child games: a picture of each choice, shown big above the word. */
      emoji?: string[];
      /** Child games: larger text. */
      big: boolean;
      /** Timmy is still reading the question: buttons stay disabled and say "Listen…" until readUntil. */
      listening: boolean;
      /** Server time the read-aloud ends (when listening). */
      readUntil?: number;
    }
  | { screen: 'locked'; choice: ChoiceIndex }
  | { screen: 'wait'; text: string }
  | { screen: 'pick'; action: 'steal' | 'pass'; targets: PlayerView[] }
  | { screen: 'result'; correct: boolean; delta: number; answerText: string; robbedBy?: string; stole?: number }
  | { screen: 'boom'; mine: boolean; name: string; delta: number }
  | { screen: 'scores'; rank: number; score: number; over: boolean };

/** `now` is the server-corrected time (the phone passes it); it only matters while a question is being read aloud. */
export function screenFor(s: StateMsg, me: string, now: number = s.now ?? Date.now()): Screen {
  const name = (id?: string | null) => s.players.find((p) => p.id === id)?.name ?? 'Someone';
  const others = s.players.filter((p) => p.id !== me);
  const kind = s.round?.kind;
  switch (s.phase) {
    case 'lobby':
      return { screen: 'lobby', count: s.players.length };
    case 'intro':
      return { screen: 'intro', title: s.round!.name, number: s.round!.index + 1, total: s.round!.total };
    case 'question': {
      if (!s.question) return { screen: 'wait', text: 'Get ready…' };
      if (kind === 'bomb' && s.bomb?.holderId !== me) return { screen: 'wait', text: `${name(s.bomb?.holderId)} has the bomb!` };
      if (s.you?.choice != null) return { screen: 'locked', choice: s.you.choice };
      const listening = s.readUntil != null && now < s.readUntil;
      return {
        screen: 'answer',
        question: s.question.question,
        choices: s.question.choices,
        questionId: s.question.id,
        bomb: kind === 'bomb',
        ...(s.question.emoji ? { emoji: s.question.emoji } : {}),
        big: s.settings?.level === 'child',
        listening,
        ...(listening ? { readUntil: s.readUntil } : {}),
      };
    }
    case 'steal':
      if (s.stealerId === me) return { screen: 'pick', action: 'steal', targets: others.filter((p) => p.score > 0) };
      return { screen: 'wait', text: `${name(s.stealerId)} is picking someone to rob…` };
    case 'pass':
      if (s.bomb?.holderId === me) return { screen: 'pick', action: 'pass', targets: others };
      return { screen: 'wait', text: `${name(s.bomb?.holderId)} is passing the bomb…` };
    case 'reveal': {
      const r = s.results?.perPlayer.find((p) => p.playerId === me);
      const steal = s.results?.steal;
      const answerText = s.question && s.question.answer != null ? s.question.choices[s.question.answer] : '';
      const out: Screen = { screen: 'result', correct: !!r?.correct, delta: r?.delta ?? 0, answerText };
      if (steal?.targetId === me && steal.amount) out.robbedBy = name(steal.stealerId);
      if (steal?.stealerId === me && steal.amount) out.stole = steal.amount;
      return out;
    }
    case 'explode': {
      const x = s.results?.explosion;
      return { screen: 'boom', mine: x?.playerId === me, name: name(x?.playerId), delta: x?.delta ?? 0 };
    }
    case 'scores':
    case 'over': {
      const mine = s.results?.standings?.find((x) => x.playerId === me);
      const score = mine?.score ?? s.players.find((p) => p.id === me)?.score ?? 0;
      return { screen: 'scores', rank: mine?.rank ?? 0, score, over: s.phase === 'over' };
    }
  }
}
