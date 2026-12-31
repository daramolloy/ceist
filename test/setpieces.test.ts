// The studio set, the set-pieces fired from state changes, the opening titles (src/host/setpieces.ts),
// and the render hooks they rely on (round diagrams, timed choices, rolling scores, the loop clock).
import { describe, expect, it } from 'vitest';
import type { PlayerView, StateMsg } from '../src/shared/protocol';
import { ROUND_NAMES } from '../src/shared/protocol';
import {
  openingCastTimes, openingHtml, openingMs, openingWanted, pieceHtml, PIECE_MS, setPiecesFor, studioClass, studioHtml, type SetPiece,
} from '../src/host/setpieces';
import { bombSvg, renderScreen, type RenderCtx } from '../src/host/render';
import { DEFAULT_SETTINGS } from '../src/host/settings';
import { momentsFor } from '../src/host/moments';

const NOW = 1_700_000_000_000;
const players: PlayerView[] = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 900, connected: true },
  { id: 'p2', name: 'Seán', avatar: 'sheep', score: 400, connected: true },
  { id: 'p3', name: 'Niamh', avatar: 'fox', score: 100, connected: true },
];
const round = (kind: 'fastest' | 'steal' | 'bomb' | 'countdown' | 'final', questionNumber = 1) => ({ index: ['fastest', 'steal', 'bomb', 'countdown', 'final'].indexOf(kind), kind, name: ROUND_NAMES[kind], total: 5, questionNumber, questionCount: 6 });
const base = (o: Partial<StateMsg>): StateMsg => ({ type: 'state', phase: 'lobby', round: null, players, code: 'BHKQ', now: NOW, ...o });
const question = { id: 'q1', category: 'places', difficulty: 1 as const, question: 'Which river?', choices: ['Liffey', 'Shannon', 'Lee', 'Boyne'] as [string, string, string, string] };
const ctx = (o: Partial<RenderCtx> = {}): RenderCtx => ({ role: 'host', joinUrl: 'http://x/play', now: NOW, line: null, buzzing: [], settings: DEFAULT_SETTINGS, ...o });
const kinds = (ps: SetPiece[]) => ps.map((p) => (p.kind === 'crowd' ? `crowd:${p.mood}` : p.kind));

describe('setPiecesFor: every key event of every round has its own set-piece', () => {
  it('round intro: the crowd cheers, confetti for the first round', () => {
    expect(kinds(setPiecesFor(base({}), base({ phase: 'intro', round: round('fastest') })))).toEqual(['crowd:cheer', 'confetti']);
    expect(kinds(setPiecesFor(base({ phase: 'scores', round: round('fastest') }), base({ phase: 'intro', round: round('steal') })))).toEqual(['crowd:cheer']);
  });
  it('answers coming in: a lock-in stamp per new answer, nothing for the same state again', () => {
    const q = base({ phase: 'question', round: round('fastest'), question, answered: ['p1'] });
    expect(setPiecesFor(q, { ...q, answered: ['p1', 'p3'] })).toEqual([{ kind: 'lockin', at: 'p3' }]);
    expect(setPiecesFor(q, q)).toEqual([]);
  });
  it('reveal: cheer for a right answer, groan for nobody, confetti when everyone got it', () => {
    const q = base({ phase: 'question', round: round('fastest'), question });
    const rev = (correct: boolean[]) => base({ phase: 'reveal', round: round('fastest'), question: { ...question, answer: 1 }, results: { perPlayer: correct.map((c, i) => ({ playerId: `p${i + 1}`, choice: c ? 1 : 0, correct: c, delta: c ? 500 : 0, ms: 1000 })) } });
    expect(kinds(setPiecesFor(q, rev([true, false, false])))).toEqual(['crowd:cheer']);
    expect(kinds(setPiecesFor(q, rev([false, false, false])))).toEqual(['crowd:groan']);
    expect(kinds(setPiecesFor(q, rev([true, true, true])))).toEqual(['crowd:cheer', 'confetti']);
  });
  it('steal: the card when the thief picks, then the robbery from the victim to the thief', () => {
    const q = base({ phase: 'question', round: round('steal'), question });
    expect(kinds(setPiecesFor(q, base({ phase: 'steal', round: round('steal'), stealerId: 'p3' })))).toEqual(['crowd:gasp', 'card']);
    const robbed = setPiecesFor(base({ phase: 'steal', round: round('steal') }), base({ phase: 'reveal', round: round('steal'), question: { ...question, answer: 1 },
      results: { perPlayer: [{ playerId: 'p3', choice: 1, correct: true, delta: 500, ms: 900 }], steal: { stealerId: 'p3', targetId: 'p1', amount: 400 } } }));
    expect(robbed[0]).toEqual({ kind: 'steal', victim: 'p1', thief: 'p3', amount: 400 });
  });
  it('bomb: the pass card, the bomb hopping to the new holder, the blast at the holder', () => {
    const q = base({ phase: 'question', round: round('bomb'), question, bomb: { holderId: 'p2', bombNumber: 1 } });
    const pass = base({ phase: 'pass', round: round('bomb'), question: { ...question, answer: 1 }, bomb: { holderId: 'p2', bombNumber: 1 } });
    expect(kinds(setPiecesFor(q, pass))).toEqual(['crowd:gasp', 'card']);
    const next = base({ phase: 'question', round: round('bomb', 2), question: { ...question, id: 'q2' }, bomb: { holderId: 'p1', bombNumber: 1 } });
    expect(setPiecesFor(pass, next)).toContainEqual({ kind: 'bomb-hop', from: 'p2', to: 'p1' });
    // a new bomb (bomb number up) starts with its holder: no hop
    expect(setPiecesFor(pass, { ...next, bomb: { holderId: 'p1', bombNumber: 2 } }).some((p) => p.kind === 'bomb-hop')).toBe(false);
    const boom = setPiecesFor(q, base({ phase: 'explode', round: round('bomb'), results: { perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } }));
    expect(boom).toContainEqual({ kind: 'boom', at: 'p2', delta: -500 });
  });
  it('countdown and final: the breather card, the pot shared out with confetti', () => {
    expect(kinds(setPiecesFor(base({ phase: 'reveal', round: round('countdown') }), base({ phase: 'ready', round: round('countdown', 2) })))).toEqual(['card']);
    const pot = setPiecesFor(base({ phase: 'question', round: round('final'), question }), base({ phase: 'reveal', round: round('final'), question: { ...question, answer: 1 },
      results: { perPlayer: [], pot: { amount: 3000, share: 1500, winners: ['p1', 'p2'], rollover: 0 } } }));
    expect(kinds(pot)).toEqual(['crowd:cheer', 'confetti']);
  });
  it('scores and game over: cheers, then the ovation, the fanfare and the big confetti', () => {
    expect(kinds(setPiecesFor(base({ phase: 'reveal', round: round('fastest') }), base({ phase: 'scores', round: round('fastest') })))).toEqual(['crowd:cheer']);
    expect(kinds(setPiecesFor(base({ phase: 'scores', round: round('final') }), base({ phase: 'over', round: round('final') })))).toEqual(['crowd:ovation', 'fanfare', 'confetti']);
  });
  it('every set-piece has a lifetime', () => {
    for (const k of ['crowd', 'confetti', 'bomb-hop', 'boom', 'steal', 'card', 'lockin', 'fanfare'] as const) expect(PIECE_MS[k]).toBeGreaterThan(500);
  });
});

describe('pieceHtml', () => {
  const pos = (id: string) => (id === 'gone' ? null : { x: id === 'p1' ? 600 : 1200, y: 800 });
  it('places the bomb hop, the robbery and the blast on the podiums', () => {
    const hop = pieceHtml({ kind: 'bomb-hop', from: 'p1', to: 'p2' }, pos, 'adult', bombSvg);
    expect(hop).toContain('--x0:600px;--x1:1200px');
    expect(hop).toContain('class="bomb hopper"');
    const steal = pieceHtml({ kind: 'steal', victim: 'p1', thief: 'p2', amount: 400 }, pos, 'adult', bombSvg);
    expect(steal).toContain('Robbed!');
    expect(steal).toContain('-400');
    expect(steal).toContain('+400');
    expect(pieceHtml({ kind: 'boom', at: 'p2', delta: -500 }, pos, 'adult', bombSvg)).toContain('KA-BOOM!');
    expect(pieceHtml({ kind: 'boom', at: 'p2', delta: -500 }, pos, 'child', bombSvg)).toContain('POP!');
  });
  it('draws nothing for a podium that is not on screen', () => {
    expect(pieceHtml({ kind: 'boom', at: 'gone', delta: 0 }, pos, 'adult', bombSvg)).toBe('');
    expect(pieceHtml({ kind: 'crowd', mood: 'cheer' }, pos, 'adult', bombSvg)).toBe('');
  });
  it('confetti and fireworks are capped', () => {
    const big = pieceHtml({ kind: 'confetti', big: true }, pos, 'adult', bombSvg);
    expect(big.match(/<i style=/g)!.length).toBeLessThanOrEqual(48);
    const fw = pieceHtml({ kind: 'fanfare' }, pos, 'adult', bombSvg);
    expect(fw.match(/class="firework"/g)).toHaveLength(5);
  });
});

describe('the studio and the opening', () => {
  it('the studio has lights, bulbs, panels and a crowd, and follows the phase and round', () => {
    const html = studioHtml();
    for (const c of ['class="rig"', 'class="bulbs"', 'class="panels"', 'class="crowd"', 'class="arms"']) expect(html).toContain(c);
    expect(studioClass(base({ phase: 'question', round: round('bomb') }))).toBe('studio phase-question round-bomb');
    expect(studioClass(null)).toBe('studio phase-lobby');
  });
  it('the opening introduces every contestant (up to 8), in 8 to 13 s', () => {
    const html = openingHtml(players, 'adult');
    expect(html.match(/class="op-p"/g)).toHaveLength(3);
    expect(html).toContain('Aoife');
    expect(html).toContain('Timmy');
    expect(openingMs(3)).toBeGreaterThanOrEqual(8000);
    expect(openingMs(8)).toBeLessThanOrEqual(13000);
    expect(openingMs(20)).toBe(openingMs(8));
    expect(openingCastTimes(3)).toHaveLength(3);
    // the podium art when the screen has it
    expect(openingHtml(players, 'adult', (id) => (id === 'p1' ? '<i class="cast-art"></i>' : null))).toContain('cast-art');
  });
  it('skipped by automated browsers unless asked for; ?opening=0 turns it off', () => {
    expect(openingWanted('', false)).toBe(true);
    expect(openingWanted('', true)).toBe(false);
    expect(openingWanted('?opening=1', true)).toBe(true);
    expect(openingWanted('?opening=0', false)).toBe(false);
  });
});

describe('render hooks for the animations', () => {
  it('the show carries the loop clock, and the fuse in the bomb round', () => {
    const q = renderScreen(base({ phase: 'question', round: round('bomb'), question, deadline: NOW + 8000, bomb: { holderId: 'p2', bombNumber: 1 } }), ctx());
    expect(q).toMatch(/class="show [^"]*" data-phase="question" data-level="adult" style="--clk:-\d+ms" data-fuse="\d+"/);
  });
  it('each round type gets its own title card dressing and rules diagram', () => {
    for (const k of ['fastest', 'steal', 'bomb', 'countdown', 'final'] as const) {
      const html = renderScreen(base({ phase: 'intro', round: round(k, 0) }), ctx());
      expect(html).toContain(`ri-deco deco-${k}`);
      expect(html).toContain(`ri-demo demo-${k}`);
    }
  });
  it('the choices pop in one by one through the read-aloud, from the clock', () => {
    const html = renderScreen(base({ phase: 'question', round: round('fastest'), question: { ...question, readMs: 4000 }, readUntil: NOW + 4000, deadline: NOW + 20_000 }), ctx());
    expect(html).toContain('class="answers timed"');
    const pops = [...html.matchAll(/--pop:(-?\d+)ms/g)].map((m) => Number(m[1]));
    expect(pops).toHaveLength(4);
    expect([...pops].sort((a, b) => a - b)).toEqual(pops);
    expect(pops[3]).toBeLessThan(4000);
  });
  it('the reveal spotlights the right answer; the race rolls the scores up from the last scoreboard', () => {
    const rev = renderScreen(base({ phase: 'reveal', round: round('fastest'), question: { ...question, answer: 1 }, results: { perPlayer: [{ playerId: 'p1', choice: 1, correct: true, delta: 500, ms: 900 }] } }), ctx());
    expect(rev).toMatch(/class="answer a1 right"[^>]*><i class="spot"/);
    const sc = renderScreen(base({ phase: 'scores', round: round('fastest') }), ctx({ stats: { racePrev: { p1: 300, p2: 400, p3: 0 } } }));
    expect(sc).toContain('class="sscore" style="--s0:300;--s1:900"');
  });
  it('Timmy: the big poses on the big moments', () => {
    const q = base({ phase: 'question', round: round('fastest'), question });
    const all = momentsFor(q, base({ phase: 'reveal', round: round('fastest'), question: { ...question, answer: 1 },
      results: { perPlayer: players.map((p) => ({ playerId: p.id, choice: 1 as const, correct: true, delta: 300, ms: 800 })) } }));
    expect(all.find((m) => m.pose)?.pose).toBe('cheer');
    const boom = momentsFor(q, base({ phase: 'explode', round: round('bomb'), results: { perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } }));
    expect(boom.find((m) => m.pose)?.pose).toBe('shock');
  });
});
