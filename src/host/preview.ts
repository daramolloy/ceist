// Fixed sample states for every screen: /host/?preview=<name> shows one without a room
// (for design work, screenshots and checking a TV). Names: see PREVIEWS.
import { ROUND_NAMES, type PlayerView, type RoundKind, type StateMsg } from '../shared/protocol';

const P: PlayerView[] = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 2350, connected: true },
  { id: 'p2', name: 'Ciarán', avatar: 'fox', score: 1900, connected: true },
  { id: 'p3', name: 'Siobhán', avatar: 'puffin', score: 1400, connected: true },
  { id: 'p4', name: 'Pádraig', avatar: 'sheep', score: 800, connected: false },
  { id: 'p5', name: 'Gráinne', avatar: 'teapot', score: 650, connected: true },
  { id: 'p6', name: 'Oisín', avatar: 'spud', score: 200, connected: true },
];
const Q = {
  id: 'prev1', category: 'places', difficulty: 2 as const,
  question: 'Which river flows through the centre of Limerick city?',
  choices: ['The Liffey', 'The Shannon', 'The Lee', 'The Boyne'] as [string, string, string, string],
};
const R = (kind: RoundKind, questionNumber = 3) => ({ index: ['fastest', 'steal', 'bomb', 'countdown', 'final'].indexOf(kind), kind, name: ROUND_NAMES[kind], total: 5, questionNumber, questionCount: 6 });
const st = (o: Partial<StateMsg>): StateMsg => ({ type: 'state', phase: 'lobby', round: null, players: P, code: 'BHKQ', ...o });
const standings = [...P].sort((a, b) => b.score - a.score).map((p, i) => ({ playerId: p.id, score: p.score, rank: i + 1 }));

/** Built on demand so deadlines are relative to now. */
export const PREVIEWS: Record<string, (now: number) => StateMsg> = {
  lobby: () => st({ players: P.map((p) => ({ ...p, score: 0 })) }),
  'intro-fastest': () => st({ phase: 'intro', round: R('fastest', 0) }),
  'intro-steal': () => st({ phase: 'intro', round: R('steal', 0) }),
  'intro-bomb': () => st({ phase: 'intro', round: R('bomb', 0) }),
  'intro-countdown': () => st({ phase: 'intro', round: R('countdown', 0) }),
  'intro-final': () => st({ phase: 'intro', round: R('final', 0) }),
  question: (now) => st({ phase: 'question', round: R('fastest'), question: Q, deadline: now + 12_000, answered: ['p1', 'p3'] }),
  // child level: emoji on the choices, Timmy still reading (the clock starts at readUntil)
  'question-child': (now) =>
    st({
      phase: 'question', round: R('fastest'), settings: { pubMode: false, voice: true, level: 'child' }, deadline: now + 3_000 + 30_000, readUntil: now + 3_000,
      question: { id: 'prevc1', category: 'animals', difficulty: 1, question: 'Which animal says moo?', choices: ['Cow', 'Dog', 'Duck', 'Sheep'], emoji: ['🐄', '🐕', '🦆', '🐑'], readMs: 3_000 },
      answered: [],
    }),
  countdown: (now) => st({ phase: 'question', round: R('countdown'), question: Q, deadline: now + 9_000, value: { max: 1000, min: 100, startedAt: now - 3_000 } }),
  bomb: (now) => st({ phase: 'question', round: R('bomb', 1), question: Q, deadline: now + 8_000, bomb: { holderId: 'p2', bombNumber: 2 } }),
  pass: (now) => st({ phase: 'pass', round: R('bomb', 1), question: { ...Q, answer: 1 }, deadline: now + 4_000, bomb: { holderId: 'p2', bombNumber: 2 } }),
  final: (now) => st({ phase: 'question', round: R('final'), question: Q, deadline: now + 15_000, pot: 4500 }),
  steal: (now) => st({ phase: 'steal', round: R('steal'), question: { ...Q, answer: 1 }, stealerId: 'p3', deadline: now + 6_000 }),
  reveal: () =>
    st({ phase: 'reveal', round: R('fastest'), question: { ...Q, answer: 1 }, results: { questionId: Q.id, answer: 1, perPlayer: [
      { playerId: 'p1', choice: 1, correct: true, delta: 820, ms: 2100 }, { playerId: 'p2', choice: 0, correct: false, delta: 0, ms: 3300 },
      { playerId: 'p3', choice: 1, correct: true, delta: 640, ms: 5200 }, { playerId: 'p4', choice: null, correct: false, delta: 0, ms: null },
      { playerId: 'p5', choice: 2, correct: false, delta: 0, ms: 7000 }, { playerId: 'p6', choice: 1, correct: true, delta: 510, ms: 8800 } ] } }),
  'reveal-steal': () => st({ phase: 'reveal', round: R('steal'), question: { ...Q, answer: 1 }, results: { perPlayer: [], steal: { stealerId: 'p3', targetId: 'p1', amount: 400 } } }),
  'reveal-final': () => st({ phase: 'reveal', round: R('final'), question: { ...Q, answer: 1 }, results: { perPlayer: [], pot: { amount: 4500, share: 1500, winners: ['p1', 'p2', 'p6'], rollover: 0 } } }),
  explode: () => st({ phase: 'explode', round: R('bomb'), results: { perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } }),
  scores: () => st({ phase: 'scores', round: R('countdown'), results: { perPlayer: [], standings } }),
  over: () => st({ phase: 'over', round: R('final'), results: { perPlayer: [], standings } }),
};

// a few more screens for the comic graphics
const CHILD = { pubMode: false, voice: true, level: 'child' as const };
const QC = { id: 'prevc1', category: 'animals', difficulty: 1 as const, question: 'Which animal says moo?', choices: ['Cow', 'Dog', 'Duck', 'Sheep'] as [string, string, string, string], emoji: ['🐄', '🐕', '🦆', '🐑'] as [string, string, string, string] };
PREVIEWS['reveal-nobody'] = () =>
  st({ phase: 'reveal', round: R('countdown'), question: { ...Q, answer: 1 }, results: { questionId: Q.id, answer: 1, perPlayer: [
    { playerId: 'p1', choice: 0, correct: false, delta: -200, ms: 4100 }, { playerId: 'p2', choice: 0, correct: false, delta: -200, ms: 3300 },
    { playerId: 'p3', choice: 0, correct: false, delta: -200, ms: 5200 }, { playerId: 'p4', choice: null, correct: false, delta: 0, ms: null },
    { playerId: 'p5', choice: 3, correct: false, delta: -200, ms: 7000 }, { playerId: 'p6', choice: null, correct: false, delta: 0, ms: null } ] } });
PREVIEWS['reveal-child'] = () =>
  st({ phase: 'reveal', round: R('fastest'), settings: CHILD, question: { ...QC, answer: 0 }, results: { questionId: QC.id, answer: 0, perPlayer: [
    { playerId: 'p1', choice: 0, correct: true, delta: 900, ms: 1800 }, { playerId: 'p2', choice: 0, correct: true, delta: 700, ms: 3300 },
    { playerId: 'p3', choice: 3, correct: false, delta: 0, ms: 5200 }, { playerId: 'p4', choice: 0, correct: true, delta: 500, ms: 6000 },
    { playerId: 'p5', choice: 0, correct: true, delta: 400, ms: 7000 }, { playerId: 'p6', choice: 1, correct: false, delta: 0, ms: 8800 } ] } });
PREVIEWS['scores-child'] = () => st({ phase: 'scores', round: R('steal'), settings: CHILD, results: { perPlayer: [], standings } });

/** Running stats (stats.ts) a real game would have built up by then: streak flames, most robbed, last scoreboard for the race. */
export const PREVIEW_STATS: Record<string, { streaks?: Record<string, number>; robbed?: Record<string, number>; racePrev?: Record<string, number> }> = {
  reveal: { streaks: { p1: 4, p3: 1, p6: 2 } },
  scores: { streaks: { p3: 3 }, robbed: { p1: 2, p2: 1 }, racePrev: { p1: 1500, p2: 1700, p3: 600, p4: 900, p5: 300, p6: 350 } },
  'scores-child': { racePrev: { p1: 1500, p2: 1700, p3: 600, p4: 900, p5: 300, p6: 350 } },
  bomb: { streaks: { p2: 3 } },
};
