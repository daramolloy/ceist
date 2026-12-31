import { describe, expect, it } from 'vitest';
import { screenFor } from '../src/play/model';
import type { StateMsg } from '../src/shared/protocol';

const players = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 900, connected: true },
  { id: 'p2', name: 'Bríd', avatar: 'fox', score: 0, connected: true },
  { id: 'p3', name: 'Cathal', avatar: 'seal', score: 400, connected: false },
];
const q = { id: 'q1', category: 'places', difficulty: 1 as const, question: 'Q?', choices: ['a', 'b', 'c', 'd'] as [string, string, string, string] };
const round = (kind: 'fastest' | 'steal' | 'bomb' | 'countdown' | 'final') => ({ index: 0, kind, name: kind, total: 5, questionNumber: 1, questionCount: 5 });
const st = (o: Partial<StateMsg>): StateMsg => ({ type: 'state', phase: 'lobby', round: null, players, ...o });

describe('phone screen model', () => {
  it('lobby, intro and scores', () => {
    expect(screenFor(st({}), 'p1')).toMatchObject({ screen: 'lobby' });
    expect(screenFor(st({ phase: 'intro', round: round('steal') }), 'p1')).toMatchObject({ screen: 'intro', title: 'steal' });
    expect(screenFor(st({ phase: 'scores', results: { perPlayer: [], standings: [{ playerId: 'p3', score: 400, rank: 2 }] } }), 'p3')).toMatchObject({
      screen: 'scores',
      rank: 2,
      score: 400,
    });
  });

  it('the breather between questions: "Get ready" with what is next and nothing to press', () => {
    const s = st({ phase: 'ready', round: { ...round('fastest'), questionNumber: 3, questionCount: 8 }, upNext: { category: 'cupla-focal' }, you: { id: 'p1', choice: null } });
    expect(screenFor(s, 'p1')).toEqual({ screen: 'ready', label: 'Question 3 of 8', category: 'Cúpla Focal' });
    expect(screenFor({ ...s, round: { ...round('bomb'), questionNumber: 2, questionCount: 3 }, upNext: undefined }, 'p2')).toEqual({ screen: 'ready', label: 'Bomb 2 of 3' });
  });

  it('answer buttons until locked in', () => {
    const s = st({ phase: 'question', round: round('fastest'), question: q, you: { id: 'p1', choice: null } });
    expect(screenFor(s, 'p1')).toMatchObject({ screen: 'answer', choices: ['a', 'b', 'c', 'd'] });
    expect(screenFor({ ...s, you: { id: 'p1', choice: 2 } }, 'p1')).toMatchObject({ screen: 'locked', choice: 2 });
  });

  it('"Listen…" with the buttons off until readUntil', () => {
    const s = st({ phase: 'question', round: round('fastest'), question: q, readUntil: 5_000, you: { id: 'p1', choice: null } });
    expect(screenFor(s, 'p1', 4_999)).toMatchObject({ screen: 'answer', listening: true, readUntil: 5_000 });
    expect(screenFor(s, 'p1', 5_000)).toMatchObject({ screen: 'answer', listening: false });
    expect(screenFor({ ...s, readUntil: undefined }, 'p1', 0)).toMatchObject({ screen: 'answer', listening: false });
  });

  it('child games: big text and an emoji per choice', () => {
    const emoji: [string, string, string, string] = ['🐄', '🐕', '🦆', '🐑'];
    const s = st({ phase: 'question', round: round('fastest'), question: { ...q, emoji }, settings: { pubMode: false, voice: true, level: 'child', pace: 'relaxed' }, you: { id: 'p1', choice: null } });
    expect(screenFor(s, 'p1')).toMatchObject({ screen: 'answer', big: true, emoji });
    const adult = st({ phase: 'question', round: round('fastest'), question: q, settings: { pubMode: false, voice: true, level: 'adult', pace: 'relaxed' } });
    const sc = screenFor(adult, 'p1');
    expect(sc).toMatchObject({ screen: 'answer', big: false });
    expect(sc).not.toHaveProperty('emoji');
  });

  it('bomb: only the holder gets buttons; the holder picks who to pass to', () => {
    const s = st({ phase: 'question', round: round('bomb'), question: q, bomb: { holderId: 'p2', bombNumber: 1 }, you: { id: 'p1', choice: null } });
    expect(screenFor(s, 'p1')).toMatchObject({ screen: 'wait', text: expect.stringContaining('Bríd') });
    expect(screenFor({ ...s, you: { id: 'p2', choice: null } }, 'p2')).toMatchObject({ screen: 'answer', bomb: true });
    const pass = st({ phase: 'pass', round: round('bomb'), bomb: { holderId: 'p2', bombNumber: 1 } });
    expect(screenFor(pass, 'p2')).toMatchObject({ screen: 'pick', action: 'pass', targets: [{ id: 'p1' }, { id: 'p3' }] });
    expect(screenFor(pass, 'p1')).toMatchObject({ screen: 'wait' });
  });

  it('steal: the stealer picks from players with points', () => {
    const s = st({ phase: 'steal', round: round('steal'), stealerId: 'p2' });
    expect(screenFor(s, 'p2')).toMatchObject({ screen: 'pick', action: 'steal', targets: [{ id: 'p1' }, { id: 'p3' }] });
    expect(screenFor({ ...s, stealerId: 'p1' }, 'p1')).toMatchObject({ targets: [{ id: 'p3' }] });
  });

  it('reveal shows my result', () => {
    const s = st({
      phase: 'reveal',
      round: round('fastest'),
      question: { ...q, answer: 1 },
      results: { perPlayer: [{ playerId: 'p1', choice: 1, correct: true, delta: 750, ms: 3000 }], steal: { stealerId: 'p3', targetId: 'p1', amount: 300 } },
    });
    expect(screenFor(s, 'p1')).toMatchObject({ screen: 'result', correct: true, delta: 750, robbedBy: 'Cathal', answerText: 'b' });
    expect(screenFor(s, 'p2')).toMatchObject({ screen: 'result', correct: false, delta: 0 });
  });

  it('explosion', () => {
    const s = st({ phase: 'explode', round: round('bomb'), results: { perPlayer: [], explosion: { playerId: 'p1', delta: -500 } } });
    expect(screenFor(s, 'p1')).toMatchObject({ screen: 'boom', mine: true, delta: -500 });
    expect(screenFor(s, 'p2')).toMatchObject({ screen: 'boom', mine: false, name: 'Aoife' });
  });
});
