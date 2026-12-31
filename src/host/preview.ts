// Fixed sample states for every screen: /host/?preview=<name> shows one without a room
// (for design work, screenshots and checking a TV). Names: see PREVIEWS.
import { ROUND_NAMES, ROUND_ORDER, type Award, type PlayerView, type RoundKind, type StateMsg } from '../shared/protocol';

const P: PlayerView[] = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 2350, connected: true, character: 'granny' },
  { id: 'p2', name: 'Ciarán', avatar: 'fox', score: 1900, connected: true, character: 'gull' },
  { id: 'p3', name: 'Siobhán', avatar: 'puffin', score: 1400, connected: true, character: 'cow' },
  { id: 'p4', name: 'Pádraig', avatar: 'sheep', score: 800, connected: false, character: 'sheep' },
  { id: 'p5', name: 'Gráinne', avatar: 'teapot', score: 650, connected: true, character: 'robot' },
  { id: 'p6', name: 'Oisín', avatar: 'spud', score: 200, connected: true, character: 'dog' },
];
const Q = {
  id: 'prev1', category: 'places', difficulty: 2 as const,
  question: 'Which river flows through the centre of Limerick city?',
  choices: ['The Liffey', 'The Shannon', 'The Lee', 'The Boyne'] as [string, string, string, string],
};
const R = (kind: RoundKind, questionNumber = 3) => ({ index: ROUND_ORDER.indexOf(kind), kind, name: ROUND_NAMES[kind], total: ROUND_ORDER.length, questionNumber, questionCount: 6 });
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
      phase: 'question', round: R('fastest'), settings: { pubMode: false, voice: true, level: 'child', pace: 'relaxed' }, deadline: now + 3_000 + 30_000, readUntil: now + 3_000,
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
  // the breather between questions (pace): the next one's number and category
  ready: (now) => st({ phase: 'ready', round: R('fastest', 4), upNext: { category: 'history' }, deadline: now + 3_000 }),
  explode: () => st({ phase: 'explode', round: R('bomb'), results: { perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } }),
  scores: () => st({ phase: 'scores', round: R('countdown'), results: { perPlayer: [], standings } }),
  over: () => st({ phase: 'over', round: R('final'), results: { perPlayer: [], standings } }),
};

// a few more screens for the comic graphics
const CHILD = { pubMode: false, voice: true, level: 'child' as const, pace: 'relaxed' as const };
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
// pause, and the bomb round's answers (a wrong answer's flash, a blast mid-question)
PREVIEWS.paused = (now) => st({ phase: 'question', round: R('fastest'), question: Q, deadline: now + 9_000, answered: ['p1'], paused: { since: now } });
PREVIEWS['reveal-bomb'] = (now) =>
  st({ phase: 'reveal', round: R('bomb', 1), question: { ...Q, answer: 1 }, deadline: now + 3_000, bomb: { holderId: 'p2', bombNumber: 2 }, results: { questionId: Q.id, answer: 1, perPlayer: [{ playerId: 'p2', choice: 3, correct: false, delta: 0, ms: 4200 }] } });
PREVIEWS['explode-answer'] = () => st({ phase: 'explode', round: R('bomb'), question: { ...Q, answer: 1 }, results: { questionId: Q.id, answer: 1, perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } });
PREVIEWS['scores-child'] = () => st({ phase: 'scores', round: R('steal'), settings: CHILD, results: { perPlayer: [], standings } });

/** Running stats (stats.ts) a real game would have built up by then: streak flames, most robbed, last scoreboard for the race. */
export const PREVIEW_STATS: Record<string, { streaks?: Record<string, number>; robbed?: Record<string, number>; racePrev?: Record<string, number> }> = {
  reveal: { streaks: { p1: 4, p3: 1, p6: 2 } },
  scores: { streaks: { p3: 3 }, robbed: { p1: 2, p2: 1 }, racePrev: { p1: 1500, p2: 1700, p3: 600, p4: 900, p5: 300, p6: 350 } },
  'scores-child': { racePrev: { p1: 1500, p2: 1700, p3: 600, p4: 900, p5: 300, p6: 350 } },
  bomb: { streaks: { p2: 3 } },
};

// set-pieces (setpieces.ts): the opening titles, and changes that need the state before them
PREVIEWS.opening = () => st({ players: P.map((p) => ({ ...p, score: 0 })) });
PREVIEWS['bomb-pass'] = (now) => st({ phase: 'question', round: R('bomb', 1), question: { ...Q, id: 'prev2' }, deadline: now + 9_000, bomb: { holderId: 'p5', bombNumber: 2 } });
PREVIEWS.lockin = (now) => st({ phase: 'question', round: R('fastest'), question: Q, deadline: now + 12_000, answered: ['p1', 'p3', 'p5'] });
/** The state each of these previews starts from: the app shows it, then the preview state a moment later. */
export const PREVIEW_FROM: Record<string, (now: number) => StateMsg> = {
  'bomb-pass': (now) => st({ phase: 'pass', round: R('bomb', 1), question: { ...Q, answer: 1 }, deadline: now + 4_000, bomb: { holderId: 'p2', bombNumber: 2 } }),
  lockin: (now) => st({ phase: 'question', round: R('fastest'), question: Q, deadline: now + 12_000, answered: [] }),
};

// the cast (src/shared/cast): a full lobby of eight characters (the frame-rate check), and the reveal's reactions
const P8: PlayerView[] = [
  ...P.map((p) => ({ ...p, score: 0, connected: true })),
  { id: 'p7', name: 'Cormac', avatar: 'seal', score: 0, connected: true, character: 'auntie' },
  { id: 'p8', name: 'Éabha', avatar: 'harp', score: 0, connected: true, character: 'tourist' },
];
PREVIEWS.lobby8 = () => st({ players: P8 });
PREVIEWS['reveal8'] = () =>
  st({ phase: 'reveal', round: R('fastest'), players: P8.map((p, i) => ({ ...p, score: 300 * (8 - i) })), question: { ...Q, answer: 1 }, results: { questionId: Q.id, answer: 1, perPlayer: P8.map((p, i) => ({ playerId: p.id, choice: ([1, 0, 1, 2, 1, 3, null, 1] as const)[i], correct: [0, 2, 4, 7].includes(i), delta: [0, 2, 4, 7].includes(i) ? 900 - i * 80 : 0, ms: i === 6 ? null : 1500 + i * 600 })) } });
PREVIEWS['over8'] = () => {
  const players = P8.map((p, i) => ({ ...p, score: 4000 - i * 450 }));
  return st({ phase: 'over', round: R('final'), players, results: { perPlayer: [], standings: players.map((p, i) => ({ playerId: p.id, score: p.score, rank: i + 1 })) } });
};

// the end-of-game awards (awards.ts): one preview per award, the card second of three (award-<id>, award-<id>-child)
const AWARD_SAMPLES: Award[] = [
  { id: 'fastest', playerId: 'p2', value: 1240 },
  { id: 'robber', playerId: 'p3', value: 900, detail: 3 },
  { id: 'robbed', playerId: 'p1', value: 600, detail: 2 },
  { id: 'magnet', playerId: 'p5', value: 4, detail: 1 },
  { id: 'blasted', playerId: 'p6', value: 2, detail: 1000 },
  { id: 'lucky', playerId: 'p4', value: 2 },
  { id: 'comeback', playerId: 'p2', value: 3, detail: 5 },
  { id: 'streak', playerId: 'p1', value: 7 },
  { id: 'pot', playerId: 'p3', value: 2250 },
  { id: 'brainbox', playerId: 'p1', value: 19 },
  { id: 'speedy', playerId: 'p2', value: 2340 },
  { id: 'brave', playerId: 'p6', value: 6 },
  { id: 'thinker', playerId: 'p5', value: 8100 },
  { id: 'spoon', playerId: 'p6', value: 0 },
];
export const AWARD_PREVIEWS = AWARD_SAMPLES.map((a) => `award-${a.id}`);
for (const a of AWARD_SAMPLES) {
  const make = (settings?: typeof CHILD) => () =>
    st({ phase: 'awards', round: R('final', 6), ...(settings ? { settings } : {}), award: 1, results: { perPlayer: [], standings, awards: [AWARD_SAMPLES[13], a, AWARD_SAMPLES[0]] } });
  PREVIEWS[`award-${a.id}`] = make();
  PREVIEWS[`award-${a.id}-child`] = make(CHILD);
}
PREVIEWS.awards = PREVIEWS['award-fastest'];

// the picture round (pictures.ts): its title card, a flag zooming out, a landmark being read out, an
// emoji puzzle, county colours, the reveal with the chart, and a child's picture question. The files
// are real pictures from public/images/q/ (test/pictures.test.ts checks they exist).
export const PREVIEW_PICTURES = { canada: 'ac9f015bc885.svg', eiffel: '05b63f34800b.svg', kerry: '501297a8c1bf.svg', newgrange: '38dee29db09a.svg', star: '9ac9c1a52aee.svg' };
const PQ = (o: Partial<NonNullable<StateMsg['question']>>) => ({ id: 'prevpic', category: 'flags', difficulty: 2 as const, question: "Which country's flag is this?", choices: ['Lebanon', 'Canada', 'Switzerland', 'Peru'] as [string, string, string, string], ...o });
PREVIEWS['intro-picture'] = () => st({ phase: 'intro', round: R('picture', 0) });
PREVIEWS.picture = (now) =>
  st({ phase: 'question', round: R('picture', 2), deadline: now + 12_000, answered: ['p3'],
    question: PQ({ image: { src: PREVIEW_PICTURES.canada, alt: 'A national flag', focus: [0.5, 0.45], zoom: { from: now - 6_000, to: now + 12_000 } } }) });
PREVIEWS['picture-read'] = (now) =>
  st({ phase: 'question', round: R('picture', 3), deadline: now + 2_500 + 18_000, readUntil: now + 2_500, answered: [],
    question: PQ({ id: 'prevpic2', category: 'landmarks', question: 'Which famous landmark is this?', choices: ['Big Ben', 'The Eiffel Tower', 'The Leaning Tower of Pisa', 'The Statue of Liberty'], readMs: 2_500, image: { src: PREVIEW_PICTURES.eiffel, alt: 'A drawing of a famous place', focus: [0.5, 0.2], zoom: { from: now + 2_500, to: now + 20_500 } } }) });
PREVIEWS['picture-emoji'] = (now) =>
  st({ phase: 'question', round: R('picture', 4), deadline: now + 14_000, answered: ['p1', 'p5'],
    question: PQ({ id: 'prevpic3', category: 'emoji', question: 'Which film is this?', choices: ['Jaws', 'Titanic', 'Finding Nemo', 'The Abyss'], image: { emoji: '🚢🧊💔', alt: 'Emoji clues' } }) });
PREVIEWS['picture-county'] = (now) =>
  st({ phase: 'question', round: R('picture', 5), deadline: now + 10_000, answered: [],
    question: PQ({ id: 'prevpic4', category: 'county-colours', question: "Which county's GAA colours are these?", choices: ['Cork', 'Kerry', 'Dublin', 'Kilkenny'], image: { src: PREVIEW_PICTURES.kerry, alt: 'A plain jersey in county colours' } }) });
PREVIEWS['picture-reveal'] = () =>
  st({ phase: 'reveal', round: R('picture', 2), question: PQ({ answer: 1, image: { src: PREVIEW_PICTURES.canada, alt: 'A national flag', focus: [0.5, 0.45] } }), results: { questionId: 'prevpic', answer: 1, perPlayer: [
    { playerId: 'p1', choice: 1, correct: true, delta: 910, ms: 1600 }, { playerId: 'p2', choice: 0, correct: false, delta: 0, ms: 3300 },
    { playerId: 'p3', choice: 1, correct: true, delta: 700, ms: 5200 }, { playerId: 'p4', choice: null, correct: false, delta: 0, ms: null },
    { playerId: 'p5', choice: 3, correct: false, delta: 0, ms: 7000 }, { playerId: 'p6', choice: 1, correct: true, delta: 560, ms: 8800 } ] } });
PREVIEWS['picture-child'] = (now) =>
  st({ phase: 'question', round: R('picture', 1), settings: CHILD, deadline: now + 30_000, answered: [],
    question: PQ({ id: 'prevpic5', category: 'shapes', difficulty: 1, question: 'What shape is this?', choices: ['A heart', 'A star', 'A circle', 'A moon'], image: { src: PREVIEW_PICTURES.star, alt: 'A shape' } }) });
