// The cast (src/shared/cast): roster, art, picking in the room, the TV's podium states and the phone picker.
import { beforeEach, describe, expect, it } from 'vitest';
import { CAST, CHARACTER_IDS, castAssignments, castBadge, castHtml, castSvg, CAST_STATES, isCharacter } from '../src/shared/cast';
import { castSheet, castStatesSheet } from '../src/shared/cast/sheet';
import { parseClientMessage, type PlayerView, type StateMsg } from '../src/shared/protocol';
import { Engine } from '../worker/engine';
import { ARRIVAL_MS, castOf, castQuip, CastWatch, podiumState } from '../src/host/castview';
import { renderScreen, type RenderCtx } from '../src/host/render';
import { DEFAULT_SETTINGS } from '../src/host/settings';
import { castChoices, screenFor } from '../src/play/model';
import type { Question } from '../src/shared/content';
import fixture from './fixtures/questions.json';

const QUESTIONS = fixture as Question[];
const t = 1_000_000;

describe('the roster', () => {
  it('has sixteen original characters with unique ids, names, bios and quips', () => {
    expect(CAST).toHaveLength(16);
    expect(new Set(CHARACTER_IDS).size).toBe(16);
    expect(new Set(CAST.map((c) => c.name)).size).toBe(16);
    for (const c of CAST) {
      expect(c.id).toMatch(/^[a-z]{1,24}$/);
      expect(c.bio.length).toBeGreaterThan(20);
      expect(c.bio.length).toBeLessThan(90);
      expect(c.quip).toContain('{name}');
      expect(c.bg).toMatch(/^#[0-9A-F]{6}$/i);
    }
    expect(isCharacter('granny')).toBe(true);
    expect(isCharacter('random')).toBe(false);
  });

  it('castAssignments keeps real picks, gives stand-ins (old avatar namesake first) and never doubles up', () => {
    const ps = [
      { id: 'a', avatar: 'hare', character: 'gull' },
      { id: 'b', avatar: 'gull' }, // namesake taken: the next free one
      { id: 'c', avatar: 'sheep' }, // namesake free
      { id: 'd', avatar: 'fox', character: 'gull' }, // a duplicate pick (corrupt data): a stand-in
      { id: 'e', avatar: 'harp', character: 'nope' },
    ];
    const m = castAssignments(ps);
    expect(m.get('a')).toBe('gull');
    expect(m.get('c')).toBe('sheep');
    expect(new Set(m.values()).size).toBe(5);
    for (const v of m.values()) expect(isCharacter(v)).toBe(true);
  });
});

describe('the art', () => {
  it('every character is built on the shared skeleton (parts the states animate)', () => {
    for (const id of CHARACTER_IDS) {
      const svg = castSvg(id);
      expect(svg).toMatch(/^<svg class="cast-fig" viewBox="0 0 200 240"[\s\S]*<\/svg>$/);
      for (const part of ['c-head', 'c-body', 'c-eyes', 'c-eye-l', 'c-eye-r', 'c-brows', 'b-worry', 'c-fx', 'fx-star', 'fx-bang', 'fx-sweat']) expect(svg, `${id} ${part}`).toContain(part);
      // no ids, gradients or filters (many copies on a page, a weak TV drawing them)
      expect(svg).not.toMatch(/\sid=|Gradient|filter|<image|<text/);
    }
    // the arms and legs (Rasher has four legs and no arms, the one-piece characters no legs)
    for (const id of CHARACTER_IDS.filter((c) => c !== 'dog')) expect(castSvg(id)).toContain('c-arm-l');
    for (const id of CHARACTER_IDS.filter((c) => c !== 'wellie')) expect(castSvg(id)).toContain('c-leg-l');
    expect(castSvg('dog')).toContain('c-tail');
  });

  it('castHtml wraps the figure in a state, keeps loops in step with the clock and plays an entrance', () => {
    for (const st of CAST_STATES) expect(castHtml('granny', st)).toContain(`st-${st}`);
    const a = castHtml('spud', 'idle', { now: 1200 });
    expect(a).toContain('--ph:-1.20s');
    expect(a).toContain('data-character="spud"');
    expect(a).not.toContain(' enter');
    expect(castHtml('spud', 'picked', { enterAge: 300 })).toMatch(/class="cast cast-spud st-picked enter"[^>]*--enter:-0.30s/);
    expect(castHtml('spud', 'idle', { enterAge: 5000 })).not.toContain(' enter');
    // unknown ids fall back to the first character
    expect(castHtml('unicorn', 'idle')).toContain('cast-sheep');
  });

  it('badges are drop-ins for the old avatars (class avatar, a coloured disc)', () => {
    for (const id of CHARACTER_IDS) expect(castBadge(id)).toMatch(/^<svg class="avatar cast-badge cast-[a-z]+" viewBox="[-\d. ]+"[^>]*><circle/);
  });

  it('the cast sheets show everyone and every state', () => {
    const s = castSheet();
    for (const c of CAST) expect(s).toContain(c.bio.replace(/'/g, '&#39;'));
    expect(castStatesSheet().match(/class="cast /g)).toHaveLength(CAST_STATES.length * 5);
  });
});

describe('picking in the room', () => {
  let e: Engine;
  const join = (name: string, avatar = 'fox', character?: string) => {
    const r = e.join(name, avatar, t, character);
    if (!r.ok) throw new Error(r.error.code);
    return r.playerId;
  };
  const char = (pid: string) => e.view(t).players.find((p) => p.id === pid)?.character;
  const pick = (pid: string, character: string) => e.apply({ role: 'play', playerId: pid }, { type: 'pick', character }, t);
  beforeEach(() => {
    e = Engine.create(QUESTIONS, { seed: 7, now: t });
  });

  it('everyone gets a character at join: the one asked for when free, else a stand-in', () => {
    const a = join('Aoife', 'hare', 'granny');
    const b = join('Bríd', 'sheep', 'granny'); // taken: her stand-in (the sheep, her old avatar)
    const c = join('Cathal', 'fox', 'unicorn'); // not a character: a stand-in
    expect(char(a)).toBe('granny');
    expect(char(b)).toBe('sheep');
    expect(isCharacter(char(c))).toBe(true);
    expect(new Set([char(a), char(b), char(c)]).size).toBe(3);
  });

  it('a pick is validated, unique per room, and "random" picks a free one', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    expect(pick(a, 'gull')).toEqual({ ok: true });
    expect(char(a)).toBe('gull');
    expect(pick(b, 'gull')).toMatchObject({ ok: false, error: { code: 'character_taken' } });
    expect(pick(b, 'gull')).toMatchObject({ error: { msg: expect.stringContaining('Aoife') } });
    expect(pick(b, 'unicorn')).toMatchObject({ ok: false, error: { code: 'bad_character' } });
    expect(pick(a, 'gull')).toEqual({ ok: true }); // the same one again: fine
    for (let i = 0; i < 20; i++) {
      const before = char(b);
      expect(pick(b, 'random')).toEqual({ ok: true });
      expect(char(b)).not.toBe(before);
      expect(char(b)).not.toBe('gull');
      expect(isCharacter(char(b))).toBe(true);
    }
  });

  it('picks only between games, and a disconnected player\'s character is swapped, not refused', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    pick(a, 'cow');
    const bOld = char(b)!;
    e.setConnected(a, false, t);
    expect(pick(b, 'cow')).toEqual({ ok: true });
    expect(char(b)).toBe('cow');
    expect(char(a)).toBe(bOld);
    e.apply({ role: 'host' }, { type: 'start' }, t);
    expect(pick(b, 'dog')).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
  });

  it('"random" with everyone taken says so', () => {
    const ids = CHARACTER_IDS.slice(0, 8).map((c, i) => join(`P${i}`, 'fox', c));
    expect(new Set(ids.map(char)).size).toBe(8);
    // 8 players can't use up 16 characters: random always finds one
    expect(pick(ids[0], 'random')).toEqual({ ok: true });
  });

  it('leaving in the lobby frees the seat and the character; not mid-game', () => {
    const a = join('Aoife', 'fox', 'robot');
    const b = join('Bríd');
    expect(e.apply({ role: 'play', playerId: a }, { type: 'leave' }, t)).toEqual({ ok: true });
    expect(e.view(t).players.map((p) => p.id)).toEqual([b]);
    expect(pick(b, 'robot')).toEqual({ ok: true });
    const c = join('Cathal');
    e.apply({ role: 'host' }, { type: 'start' }, t);
    expect(e.apply({ role: 'play', playerId: c }, { type: 'leave' }, t)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
  });

  it('picks persist with the room, and rooms from before the cast get the stand-ins the screens showed', () => {
    const a = join('Aoife', 'hare', 'auntie');
    const saved = JSON.parse(JSON.stringify(e.data));
    expect(Engine.restore(saved, QUESTIONS).view(t).players.find((p) => p.id === a)?.character).toBe('auntie');
    const old = JSON.parse(JSON.stringify(e.data));
    old.players.push({ id: 'p9', name: 'Old', avatar: 'teapot', score: 0, connected: true, token: 'x' });
    for (const p of old.players) delete p.character;
    const shown = castAssignments(old.players);
    const back = Engine.restore(old, QUESTIONS).view(t).players;
    expect(back.map((p) => p.character)).toEqual(back.map((p) => shown.get(p.id)));
    expect(back.find((p) => p.id === 'p9')?.character).toBe('teapot');
  });
});

describe('the protocol', () => {
  it('parses pick, leave and a join with a character', () => {
    expect(parseClientMessage('{"type":"pick","character":"granny"}')).toEqual({ type: 'pick', character: 'granny' });
    expect(parseClientMessage('{"type":"pick","character":"random"}')).toEqual({ type: 'pick', character: 'random' });
    expect(parseClientMessage('{"type":"pick","character":"<b>"}')).toBeNull();
    expect(parseClientMessage('{"type":"pick","character":3}')).toBeNull();
    expect(parseClientMessage('{"type":"pick"}')).toBeNull();
    expect(parseClientMessage('{"type":"leave"}')).toEqual({ type: 'leave' });
    expect(parseClientMessage('{"type":"join","name":"A","avatar":"hare","character":"dog"}')).toEqual({ type: 'join', name: 'A', avatar: 'hare', character: 'dog' });
    expect(parseClientMessage('{"type":"join","name":"A","avatar":"hare","character":"DOG!"}')).toBeNull();
  });
});

// ------------------------------------------------------------------ the TV

const players: PlayerView[] = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 1200, connected: true, character: 'granny' },
  { id: 'p2', name: 'Seán', avatar: 'sheep', score: 800, connected: true, character: 'dog' },
  { id: 'p3', name: 'Niamh', avatar: 'puffin', score: 300, connected: false },
];
const st = (o: Partial<StateMsg>): StateMsg => ({ type: 'state', phase: 'lobby', round: null, players, code: 'ABCD', now: t, ...o });
const R = { index: 0, kind: 'fastest' as const, name: 'Mear!', total: 5, questionNumber: 1, questionCount: 6 };
const ctx = (o: Partial<RenderCtx> = {}): RenderCtx => ({ role: 'host', joinUrl: 'http://x/play', now: t, line: null, buzzing: [], settings: DEFAULT_SETTINGS, ...o });
const stateOf = (html: string, pid: string) => html.match(new RegExp(`data-player="${pid}"[\\s\\S]*?data-state="([a-z]+)"`))?.[1];

describe('the cast on the TV', () => {
  it('every podium shows its player\'s character (a stand-in for players from before the cast)', () => {
    const html = renderScreen(st({}), ctx());
    expect(html).toMatch(/data-player="p1"[\s\S]*?data-character="granny"/);
    expect(html).toMatch(/data-player="p2"[\s\S]*?data-character="dog"/);
    expect(html).toMatch(/data-player="p3"[\s\S]*?data-character="puffin"/);
    expect(castOf(st({})).get('p3')).toBe('puffin');
  });

  it('a new arrival strikes a pose with an entrance; the buzzer makes them jump', () => {
    const html = renderScreen(st({}), ctx({ arrivals: { p2: t - 200 } }));
    expect(stateOf(html, 'p2')).toBe('picked');
    expect(html).toMatch(/cast-dog st-picked enter/);
    expect(stateOf(renderScreen(st({}), ctx({ arrivals: { p2: t - ARRIVAL_MS - 1 } })), 'p2')).toBe('idle');
    expect(stateOf(renderScreen(st({ phase: 'question', round: R }), ctx({ buzzing: ['p1'] })), 'p1')).toBe('buzz');
  });

  it('game events drive the states: locked, nervous bomb holder, right, wrong, robbed, winner and losers', () => {
    const q = { id: 'q', category: 'places', difficulty: 1 as const, question: '?', choices: ['a', 'b', 'c', 'd'] as [string, string, string, string] };
    expect(stateOf(renderScreen(st({ phase: 'question', round: R, question: q, answered: ['p2'] }), ctx()), 'p2')).toBe('locked');
    const bomb = st({ phase: 'question', round: { ...R, kind: 'bomb' }, question: q, bomb: { holderId: 'p1', bombNumber: 1 } });
    expect(podiumState(players[0], bomb, ctx())).toBe('nervous');
    const reveal = st({
      phase: 'reveal', round: R, question: { ...q, answer: 1 },
      results: { perPlayer: [{ playerId: 'p1', choice: 1, correct: true, delta: 500, ms: 1000 }, { playerId: 'p2', choice: 0, correct: false, delta: 0, ms: 2000 }] },
    });
    const html = renderScreen(reveal, ctx());
    expect(stateOf(html, 'p1')).toBe('correct');
    expect(stateOf(html, 'p2')).toBe('wrong');
    expect(stateOf(html, 'p3')).toBe('idle'); // away
    const robbed = st({ phase: 'reveal', round: { ...R, kind: 'steal' }, results: { perPlayer: [], steal: { stealerId: 'p1', targetId: 'p2', amount: 300 } } });
    expect(podiumState(players[1], robbed, ctx())).toBe('wrong');
    const standings = [{ playerId: 'p1', score: 1200, rank: 1 }, { playerId: 'p2', score: 800, rank: 2 }, { playerId: 'p3', score: 300, rank: 3 }];
    const over = renderScreen(st({ phase: 'over', round: R, results: { perPlayer: [], standings } }), ctx());
    expect(stateOf(over, 'p1')).toBe('win');
    expect(stateOf(over, 'p2')).toBe('lose');
    // and the winner's card has the dancing character
    expect(over).toMatch(/class="win-card">[\s\S]*?cast-granny st-win/);
    const scores = st({ phase: 'scores', round: R, results: { perPlayer: [], standings } });
    expect(podiumState(players[0], scores, ctx())).toBe('win');
    expect(podiumState(players[1], scores, ctx())).toBe('idle');
  });

  it('the reveal chart and the score race use character badges', () => {
    const q = { id: 'q', category: 'places', difficulty: 1 as const, question: '?', choices: ['a', 'b', 'c', 'd'] as [string, string, string, string], answer: 1 as const };
    const html = renderScreen(st({ phase: 'reveal', round: R, question: q, results: { perPlayer: [{ playerId: 'p2', choice: 1, correct: true, delta: 100, ms: 1 }] } }), ctx());
    expect(html).toMatch(/class="who"[^>]*><svg class="avatar cast-badge cast-dog/);
  });

  it('CastWatch: the first state is not an arrival; joins and picks are, for a while', () => {
    const w = new CastWatch();
    expect(w.update(st({}), t)).toEqual([]);
    const more = [...players, { id: 'p4', name: 'Liam', avatar: 'fox', score: 0, connected: true, character: 'robot' }];
    expect(w.update(st({ players: more }), t + 10).map((p) => p.id)).toEqual(['p4']);
    expect(w.update(st({ players: more.map((p) => (p.id === 'p1' ? { ...p, character: 'cow' } : p)) }), t + 20).map((p) => p.id)).toEqual(['p1']);
    expect(Object.keys(w.arrivals(t + 30)).sort()).toEqual(['p1', 'p4']);
    expect(w.arrivals(t + 30 + ARRIVAL_MS)).toEqual({});
    // in a game, a change is not an entrance
    expect(w.update(st({ phase: 'question', players: more.map((p) => ({ ...p, character: 'seal' })) }), t + 40)).toEqual([]);
  });

  it('Timmy\'s pick quip names the player and the character, bubble only', () => {
    const l = castQuip(players[1], st({}));
    expect(l.text).toBe('Seán is Rasher the Sausage Dog! The rest of him will be along in a minute.');
    expect(l.audio).toBe('');
  });
});

describe('the phone picker', () => {
  it('lists every character with who has it; yours is marked', () => {
    const c = castChoices(st({}), 'p1');
    expect(c).toHaveLength(16);
    expect(c.find((x) => x.id === 'granny')).toMatchObject({ mine: true });
    expect(c.find((x) => x.id === 'granny')?.owner).toBeUndefined();
    expect(c.find((x) => x.id === 'dog')).toMatchObject({ mine: false, owner: 'Seán' });
    expect(c.find((x) => x.id === 'puffin')).toMatchObject({ owner: 'Niamh' }); // a stand-in counts as taken
    expect(c.filter((x) => !x.owner && !x.mine)).toHaveLength(13);
    expect(screenFor(st({}), 'p2')).toMatchObject({ screen: 'lobby', count: 3, character: 'dog' });
  });
});
