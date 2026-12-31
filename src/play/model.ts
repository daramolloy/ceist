// What the phone should show for a given state: pure, so it is unit-tested.
import { categoryName } from '../shared/content';
import type { ChoiceIndex, PlayerView, StateMsg } from '../shared/protocol';
import { CAST, castAssignments } from '../shared/cast/roster';

export type Screen =
  /** In the lobby: who you play (cast id) and every character, with who has the others. */
  | { screen: 'lobby'; count: number; character: string; choices: CastChoice[] }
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
  /** The breather between questions: nothing to press, just what is coming up. */
  | { screen: 'ready'; label: string; category?: string }
  | { screen: 'pick'; action: 'steal' | 'pass'; targets: PlayerView[] }
  | { screen: 'result'; correct: boolean; delta: number; answerText: string; robbedBy?: string; stole?: number }
  /** `answerText`: the answer to the question it went off on (absent when it went off in a pass). */
  | { screen: 'boom'; mine: boolean; name: string; delta: number; answerText?: string }
  /** The host paused the game: nothing to press until it carries on. */
  | { screen: 'paused' }
  | { screen: 'scores'; rank: number; score: number; over: boolean };

/** `now` is the server-corrected time (the phone passes it); it only matters while a question is being read aloud. */
export function screenFor(s: StateMsg, me: string, now: number = s.now ?? Date.now()): Screen {
  const name = (id?: string | null) => s.players.find((p) => p.id === id)?.name ?? 'Someone';
  const others = s.players.filter((p) => p.id !== me);
  const kind = s.round?.kind;
  if (s.paused && s.phase !== 'lobby' && s.phase !== 'over') return { screen: 'paused' };
  const answerOf = () => (s.question && s.question.answer != null ? s.question.choices[s.question.answer] : '');
  switch (s.phase) {
    case 'lobby':
      return { screen: 'lobby', count: s.players.length, character: castOf(s).get(me) ?? '', choices: castChoices(s, me) };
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
      // the bomb round's right-answer flash after a wrong answer: the holder sees their result, the rest a word
      if (kind === 'bomb' && s.bomb && s.bomb.holderId !== me) {
        const missed = s.results?.perPlayer.find((p) => p.playerId === s.bomb!.holderId)?.choice == null;
        return { screen: 'wait', text: `${missed ? 'Too slow' : 'Wrong'}, ${name(s.bomb.holderId)}! It was ${answerOf()}` };
      }
      const r = s.results?.perPlayer.find((p) => p.playerId === me);
      const steal = s.results?.steal;
      const answerText = s.question && s.question.answer != null ? s.question.choices[s.question.answer] : '';
      const out: Screen = { screen: 'result', correct: !!r?.correct, delta: r?.delta ?? 0, answerText };
      if (steal?.targetId === me && steal.amount) out.robbedBy = name(steal.stealerId);
      if (steal?.stealerId === me && steal.amount) out.stole = steal.amount;
      return out;
    }
    case 'ready': {
      const r = s.round;
      const label = r ? `${kind === 'bomb' ? 'Bomb' : 'Question'} ${r.questionNumber} of ${r.questionCount}` : '';
      return { screen: 'ready', label, ...(s.upNext?.category ? { category: categoryName(s.upNext.category) } : {}) };
    }
    case 'explode': {
      const x = s.results?.explosion;
      const answerText = answerOf();
      return { screen: 'boom', mine: x?.playerId === me, name: name(x?.playerId), delta: x?.delta ?? 0, ...(answerText ? { answerText } : {}) };
    }
    case 'scores':
    case 'over': {
      const mine = s.results?.standings?.find((x) => x.playerId === me);
      const score = mine?.score ?? s.players.find((p) => p.id === me)?.score ?? 0;
      return { screen: 'scores', rank: mine?.rank ?? 0, score, over: s.phase === 'over' };
    }
  }
}

/** One character on the phone's picker: `owner` is the name of whoever else plays it. */
export interface CastChoice { id: string; name: string; bio: string; owner?: string; mine: boolean }

/** Player id -> character id (each player's pick, or the stand-in the TV shows for rooms from before the cast). */
export const castOf = (s: Pick<StateMsg, 'players'>) => castAssignments(s.players);

/** Every character for the picker, in roster order, with who has the taken ones. */
export function castChoices(s: Pick<StateMsg, 'players'>, me: string): CastChoice[] {
  const owner = new Map([...castOf(s)].map(([pid, c]) => [c, pid]));
  return CAST.map((c) => {
    const pid = owner.get(c.id);
    const o = pid && pid !== me ? s.players.find((p) => p.id === pid) : undefined;
    return { id: c.id, name: c.name, bio: c.bio, mine: pid === me, ...(o ? { owner: o.name } : {}) };
  });
}
