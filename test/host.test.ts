// Ticket A: host and watch screens. Render tests of every phase from fixed state
// messages, plus the pure helpers (lines, moments, settings, keys, scaling, QR).
import { describe, expect, it } from 'vitest';
import type { StateMsg, PlayerView } from '../src/shared/protocol';
import { AVATARS, ROUND_NAMES, ROUND_ORDER } from '../src/shared/protocol';
import { renderScreen, toolbarHtml, type RenderCtx } from '../src/host/render';
import { LinePicker, normaliseScript, fillText, roundSlug } from '../src/host/lines';
import { BOMB_PASS_GAP_MS, bombPassAllowed, leader, momentsFor } from '../src/host/moments';
import { parseSettings, pubModeFor, DEFAULT_SETTINGS, serializeSettings } from '../src/host/settings';
import { keyAction, KEY_HINT } from '../src/host/keys';
import { navIdOf, nearestInDirection, remoteKey, stepChoice } from '../src/host/nav';
import { stageScale } from '../src/host/stage';
import { qrSvg, qrMatrix } from '../src/host/qr';
import { avatarSvg } from '../src/host/avatars';
import { hostSvg, HOST_NAME, POSES } from '../src/host/character';
import { ANSWER_COLOURS } from '../src/host/theme';
import { SFX } from '../src/host/sfx';
import { readAloudFrom, readStartsIn } from '../src/host/audio';
import { chartTags, podiumX, splitPunch } from '../src/host/fx';
import { ShowStats } from '../src/host/stats';
import { existsSync, readFileSync } from 'node:fs';

const NOW = 1_800_000_000_000;
const players: PlayerView[] = [
  { id: 'p1', name: 'Aoife', avatar: 'hare', score: 1200, connected: true },
  { id: 'p2', name: 'Seán <b>', avatar: 'sheep', score: 800, connected: true },
  { id: 'p3', name: 'Niamh', avatar: 'puffin', score: 300, connected: false },
];
const question = {
  id: 'q1',
  category: 'places',
  difficulty: 2 as const,
  question: 'Which county is known as the Banner County?',
  choices: ['Clare', 'Kerry', 'Mayo', 'Cork'] as [string, string, string, string],
};
const round = (kind: (typeof ROUND_ORDER)[number], index = ROUND_ORDER.indexOf(kind)) => ({
  index, kind, name: ROUND_NAMES[kind], total: 5, questionNumber: 1, questionCount: 6,
});
const ctx = (over: Partial<RenderCtx> = {}): RenderCtx => ({
  role: 'host', joinUrl: 'http://localhost:5300/play?code=BHKQ', now: NOW, line: null, buzzing: [], settings: DEFAULT_SETTINGS, ...over,
});
const base = (over: Partial<StateMsg>): StateMsg => ({ type: 'state', phase: 'lobby', round: null, players, code: 'BHKQ', now: NOW, ...over });

describe('render: every phase', () => {
  it('lobby: big room code, QR, join url, podiums', () => {
    const html = renderScreen(base({}), ctx());
    expect(html).toContain('data-phase="lobby"');
    expect(html).toMatch(/class="room-code"[^>]*>BHKQ</);
    expect(html).toContain('<svg class="qr"');
    expect(html).toContain('localhost:5300/play?code=BHKQ');
    expect(html.match(/class="podium /g)?.length).toBe(3);
    expect(html).toContain('Aoife');
    expect(html).toContain('data-key="start"');
  });

  it('escapes player names', () => {
    const html = renderScreen(base({}), ctx());
    expect(html).toContain('Seán &lt;b&gt;');
    expect(html).not.toContain('Seán <b>');
  });

  it('marks disconnected players', () => {
    const html = renderScreen(base({}), ctx());
    expect(html).toMatch(/class="podium [^"]*offline[^"]*"[^>]*data-player="p3"/);
  });

  it('lobby with nobody yet invites players', () => {
    expect(renderScreen(base({ players: [] }), ctx())).toContain('Waiting for players');
  });

  it('watch role shows no host controls', () => {
    const html = renderScreen(base({}), ctx({ role: 'watch' }));
    expect(html).not.toContain('data-key="start"');
    expect(html).toContain('BHKQ');
  });

  for (const kind of ROUND_ORDER) {
    it(`intro of ${kind}: round card with number and name`, () => {
      const html = renderScreen(base({ phase: 'intro', round: { ...round(kind), questionNumber: 0 }, deadline: NOW + 4000 }), ctx());
      expect(html).toContain('data-phase="intro"');
      expect(html).toContain(`round-${kind}`);
      expect(html).toContain(`Round ${ROUND_ORDER.indexOf(kind) + 1} of 5`);
      expect(html).toContain(ROUND_NAMES[kind].split('!')[0]);
    });
  }

  it('question: text, four coloured answers, timer, answered lights', () => {
    const html = renderScreen(
      base({ phase: 'question', round: round('fastest'), question, deadline: NOW + 15000, answered: ['p1'] }),
      ctx(),
    );
    expect(html).toContain('Banner County');
    for (const [i, c] of question.choices.entries()) expect(html).toContain(`class="answer a${i}"`), expect(html).toContain(c);
    expect(html).toContain('data-deadline="' + (NOW + 15000) + '"');
    expect(html).toMatch(/class="timer"[^>]*>15</);
    expect(html).toMatch(/class="podium [^"]*locked[^"]*"[^>]*data-player="p1"/);
    expect(html).not.toMatch(/class="podium [^"]*locked[^"]*"[^>]*data-player="p2"/);
    expect(html).toContain('Question 1 of 6');
  });

  it('question buzz lights a podium', () => {
    const html = renderScreen(base({ phase: 'question', round: round('fastest'), question, deadline: NOW + 5000 }), ctx({ buzzing: ['p2'] }));
    expect(html).toMatch(/class="podium [^"]*buzz[^"]*"[^>]*data-player="p2"/);
  });

  it('countdown question shows the draining value', () => {
    const html = renderScreen(
      base({ phase: 'question', round: round('countdown'), question, deadline: NOW + 5000, value: { max: 1000, min: 100, startedAt: NOW - 5000 } }),
      ctx(),
    );
    expect(html).toMatch(/class="value"[^>]*>550</);
  });

  it('final question shows the pot', () => {
    const html = renderScreen(base({ phase: 'question', round: round('final'), question, deadline: NOW + 5000, pot: 3000 }), ctx());
    expect(html).toMatch(/class="pot"[^>]*>3,000</);
  });

  it('bomb question shows the bomb on the holder', () => {
    const html = renderScreen(
      base({ phase: 'question', round: round('bomb'), question, deadline: NOW + 8000, bomb: { holderId: 'p2', bombNumber: 1 } }),
      ctx(),
    );
    expect(html).toMatch(/class="podium [^"]*has-bomb[^"]*"[^>]*data-player="p2"/);
    expect(html).toContain('class="bomb');
  });

  it('steal: shows who is robbing', () => {
    const html = renderScreen(base({ phase: 'steal', round: round('steal'), question: { ...question, answer: 0 }, stealerId: 'p1', deadline: NOW + 8000 }), ctx());
    expect(html).toContain('data-phase="steal"');
    expect(html).toContain('Aoife');
    expect(html).toMatch(/pick(s)? a victim|who to rob/i);
  });

  it('pass: shows the holder must pass', () => {
    const html = renderScreen(base({ phase: 'pass', round: round('bomb'), question: { ...question, answer: 0 }, bomb: { holderId: 'p2', bombNumber: 1 }, deadline: NOW + 5000 }), ctx());
    expect(html).toContain('data-phase="pass"');
    expect(html).toMatch(/pass the bomb/i);
  });

  it('reveal: right answer highlighted, deltas shown', () => {
    const html = renderScreen(
      base({
        phase: 'reveal', round: round('fastest'), question: { ...question, answer: 0 },
        results: { questionId: 'q1', answer: 0, perPlayer: [
          { playerId: 'p1', choice: 0, correct: true, delta: 750, ms: 2100 },
          { playerId: 'p2', choice: 2, correct: false, delta: 0, ms: 4000 },
          { playerId: 'p3', choice: null, correct: false, delta: 0, ms: null },
        ] },
      }),
      ctx(),
    );
    expect(html).toContain('class="answer a0 right"');
    expect(html).toContain('class="answer a2 wrong"');
    expect(html).toContain('+750');
    expect(html).toMatch(/class="podium [^"]*correct[^"]*"[^>]*data-player="p1"/);
  });

  it('reveal with a steal result', () => {
    const html = renderScreen(base({ phase: 'reveal', round: round('steal'), question: { ...question, answer: 0 },
      results: { perPlayer: [], steal: { stealerId: 'p1', targetId: 'p2', amount: 300 } } }), ctx());
    expect(html).toMatch(/Aoife[\s\S]*robbed[\s\S]*Seán &lt;b&gt;[\s\S]*300/);
  });

  it('reveal in the final shows how the pot was shared', () => {
    const html = renderScreen(base({ phase: 'reveal', round: round('final'), question: { ...question, answer: 0 },
      results: { perPlayer: [], pot: { amount: 3000, share: 1500, winners: ['p1', 'p2'], rollover: 0 } } }), ctx());
    expect(html).toContain('1,500');
  });

  it('explode: boom on the holder with the penalty', () => {
    const html = renderScreen(base({ phase: 'explode', round: round('bomb'), results: { perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } }), ctx());
    expect(html).toContain('data-phase="explode"');
    expect(html).toContain('BOOM');
    expect(html).toContain('-500');
  });

  it('scores: ranked scoreboard', () => {
    const html = renderScreen(base({ phase: 'scores', round: round('steal'), results: { perPlayer: [], standings: [
      { playerId: 'p1', score: 1200, rank: 1 }, { playerId: 'p2', score: 800, rank: 2 }, { playerId: 'p3', score: 300, rank: 3 }] } }), ctx());
    expect(html).toContain('data-phase="scores"');
    const i1 = html.indexOf('Aoife'), i2 = html.indexOf('Seán'), i3 = html.indexOf('Niamh');
    expect(i1).toBeLessThan(i2);
    expect(i2).toBeLessThan(i3);
    expect(html).toContain('1,200');
  });

  it('scores without standings falls back to sorting players', () => {
    const html = renderScreen(base({ phase: 'scores', round: round('steal'), players: [...players].reverse() }), ctx());
    expect(html.indexOf('Aoife')).toBeLessThan(html.indexOf('Niamh'));
  });

  it('over: winner screen with ties', () => {
    const html = renderScreen(base({ phase: 'over', round: round('final'), results: { perPlayer: [], standings: [
      { playerId: 'p1', score: 1200, rank: 1 }, { playerId: 'p2', score: 1200, rank: 1 }, { playerId: 'p3', score: 300, rank: 3 }] } }), ctx());
    expect(html).toContain('data-phase="over"');
    expect(html).toMatch(/winner/i);
    expect(html).toMatch(/class="winner[\s\S]*Aoife[\s\S]*Seán/);
  });

  it('host character and speech bubble on screen', () => {
    const html = renderScreen(base({}), ctx({ line: { text: 'Fáilte, {name}!', pose: 'intro' } }));
    expect(html).toContain('class="host-char');
    expect(html).toContain('Timmy &quot;Twinkle&quot; Tierney');
    expect(html).toContain('class="bubble"');
    expect(html).toContain('Fáilte, {name}!');
  });

  it('settings panel shows the current settings', () => {
    const html = renderScreen(base({}), ctx({ settingsOpen: true, settings: { ...DEFAULT_SETTINGS, pubMode: true, rounds: 3 } }));
    expect(html).toContain('class="settings"');
    expect(html).toMatch(/name="pubMode"[^>]*checked/);
    expect(html).toMatch(/name="rounds"[^>]*value="3"/);
  });

  it('settings panel: level picker, pub mode only at adult, level locked during a game', () => {
    const open = (level: 'child' | 'teen' | 'adult', over: Partial<StateMsg> = {}) =>
      renderScreen(base({ settings: { pubMode: true, voice: true, level, pace: 'relaxed' }, ...over }), ctx({ settingsOpen: true, settings: { ...DEFAULT_SETTINGS, pubMode: true, level } }));
    const adult = open('adult');
    for (const [l, label] of [['child', 'Child 5+'], ['teen', 'Teen'], ['adult', 'Adult']]) {
      expect(adult).toMatch(new RegExp(`name="level" value="${l}"`));
      expect(adult).toContain(label);
    }
    expect(adult).toMatch(/name="level" value="adult" checked/);
    expect(adult).toContain('name="pubMode"');
    expect(adult).not.toMatch(/fieldset[^>]*levels[^>]*disabled/);
    const child = open('child');
    expect(child).toMatch(/name="level" value="child" checked/);
    expect(child).not.toContain('name="pubMode"');
    expect(child).not.toContain('After the pub');
    expect(open('teen')).not.toContain('name="pubMode"');
    // mid-game the picker is disabled
    expect(open('teen', { phase: 'question', round: round('fastest'), question, deadline: NOW + 5000 })).toMatch(/fieldset[^>]*levels[^>]*disabled/);
  });

  it('settings panel: pace picker next to the level, the room pace checked, locked during a game', () => {
    const open = (pace: 'relaxed' | 'normal' | 'snappy', over: Partial<StateMsg> = {}) =>
      renderScreen(base({ settings: { pubMode: false, voice: true, level: 'adult', pace }, ...over }), ctx({ settingsOpen: true }));
    const html = open('snappy');
    for (const [p, label] of [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['snappy', 'Snappy']]) {
      expect(html).toMatch(new RegExp(`name="pace" value="${p}"`));
      expect(html).toContain(label);
    }
    expect(html).toMatch(/name="pace" value="snappy" checked/);
    // next to the level: both pickers side by side, level first
    expect(html).toMatch(/class="pickers">.*name="level".*name="pace"/s);
    expect(open('relaxed', { phase: 'reveal', round: round('fastest'), question: { ...question, answer: 1 } })).toMatch(/fieldset[^>]*paces[^>]*disabled/);
    // the host's own choice before the room has one
    expect(renderScreen(base({}), ctx({ settingsOpen: true }))).toMatch(/name="pace" value="relaxed" checked/);
    expect(renderScreen(base({ settings: { pubMode: false, voice: true, level: 'adult', pace: 'normal' } }), ctx())).toContain('Pace: <b>Normal</b>');
  });

  it('the breather between questions: next number and category, no question or answers yet', () => {
    const html = renderScreen(base({ phase: 'ready', round: { ...round('fastest'), questionNumber: 3 }, upNext: { category: 'cupla-focal' }, deadline: NOW + 3000 }), ctx());
    expect(html).toContain('data-phase="ready"');
    expect(html).toContain('Next question…');
    expect(html).toContain('Question 3 of');
    expect(html).toContain('Cúpla Focal');
    expect(html).not.toContain('class="answers');
    expect(html).not.toContain('class="timer');
    const bomb = renderScreen(base({ phase: 'ready', round: { ...round('bomb'), questionNumber: 2 }, upNext: { category: 'sport' }, bomb: { holderId: 'p1', bombNumber: 1 } }), ctx());
    expect(bomb).toContain('Next bomb…');
    expect(bomb).toContain('Bomb 2 of');
    expect(bomb).not.toContain('has-bomb');
  });

  it('the level shows in the lobby and on the top bar for child and teen games', () => {
    const lobby = renderScreen(base({ settings: { pubMode: false, voice: true, level: 'child', pace: 'relaxed' } }), ctx());
    expect(lobby).toContain('Child 5+');
    expect(lobby).toContain('data-level="child"');
    const q = renderScreen(base({ phase: 'question', round: round('fastest'), question, deadline: NOW + 5000, settings: { pubMode: true, voice: true, level: 'teen', pace: 'relaxed' } }), ctx());
    expect(q).toContain('class="level-tag">Teen<');
    expect(q).not.toContain('After the pub');
  });

  it('child questions show an emoji with each choice; adult ones do not', () => {
    const emoji: [string, string, string, string] = ['🐄', '🐕', '🦆', '🐑'];
    const child = renderScreen(
      base({ phase: 'question', round: round('fastest'), question: { ...question, choices: ['Cow', 'Dog', 'Duck', 'Sheep'], emoji }, deadline: NOW + 5000, settings: { pubMode: false, voice: true, level: 'child', pace: 'relaxed' } }),
      ctx(),
    );
    for (const [i, em] of emoji.entries()) expect(child).toMatch(new RegExp(`class="answer a${i}"><span class="shape">.</span><span class="emoji"[^>]*>${em}</span><span class="text">`, 'u'));
    expect(child).toContain('lvl-child');
    expect(renderScreen(base({ phase: 'question', round: round('fastest'), question, deadline: NOW + 5000 }), ctx())).not.toContain('class="emoji"');
  });

  it('"Listen…" while the question is read; the clock holds until readUntil', () => {
    const s = base({ phase: 'question', round: round('fastest'), question: { ...question, readMs: 3000 }, readUntil: NOW + 3000, deadline: NOW + 3000 + 15000 });
    const reading = renderScreen(s, ctx());
    expect(reading).toMatch(/class="listen" data-until="\d+">Listen…</);
    expect(reading).toMatch(/class="timer"[^>]*>15</);
    expect(reading).toContain(`data-from="${NOW + 3000}"`);
    const after = renderScreen(s, ctx({ now: NOW + 4000 }));
    expect(after).toContain('class="listen done"');
    expect(after).toMatch(/class="timer"[^>]*>14</);
    expect(renderScreen(base({ phase: 'question', round: round('fastest'), question, deadline: NOW + 5000 }), ctx())).not.toContain('class="listen');
  });

  it('a host joining mid-read picks the clip up where the room is', () => {
    const until = NOW + 3000; // a 3 s read that started at NOW
    expect(readAloudFrom(NOW, until, 3000)).toBe(0);
    expect(readAloudFrom(NOW + 200, until, 3000)).toBe(0); // delivery latency: still from the top
    expect(readAloudFrom(NOW + 1200, until, 3000)).toBe(1200); // reload: seek to the elapsed offset
    expect(readAloudFrom(NOW + 2200, until, 3000)).toBeNull(); // under 1 s left: don't talk over the clock
    expect(readAloudFrom(until, until, 3000)).toBeNull();
    expect(readAloudFrom(NOW, NOW + 600, 600)).toBe(0); // a short clip still plays from the top
  });

  it('after a bomb pass the question clip waits out the hold before it starts', () => {
    // engine: readUntil = pass + hold (1500) + readMs (3000)
    const until = NOW + 4500;
    expect(readStartsIn(NOW, until, 3000)).toBe(1500); // the room for the pass quip
    expect(readStartsIn(NOW + 1500, until, 3000)).toBe(0);
    expect(readStartsIn(NOW + 2000, until, 3000)).toBe(0); // mid-read: start now (readAloudFrom seeks)
    expect(readStartsIn(NOW, NOW + 3000, 3000)).toBe(0); // no hold: read at once, as before
    // during the hold readAloudFrom alone would start the clip from the top straight away
    expect(readAloudFrom(NOW, until, 3000)).toBe(0);
  });

  it('a disconnected screen says so', () => {
    expect(renderScreen(base({}), ctx({ offline: true }))).toMatch(/reconnecting/i);
  });
});

describe('answer colours', () => {
  it('four distinct colours, same order as the phone buttons', () => {
    expect(ANSWER_COLOURS).toHaveLength(4);
    expect(new Set(ANSWER_COLOURS.map((c) => c.hex)).size).toBe(4);
  });
});

describe('art', () => {
  it('every avatar id has original SVG art, unknown ids get a fallback', () => {
    for (const a of AVATARS) expect(avatarSvg(a)).toMatch(/^<svg[\s\S]*<\/svg>$/);
    expect(avatarSvg('nope')).toMatch(/^<svg/);
  });
  it('the host has every pose', () => {
    for (const p of POSES) expect(hostSvg(p)).toContain(`pose-${p}`);
  });
});

describe('host lines', () => {
  const raw = {
    host: { name: 'Timmy "Twinkle" Tierney' },
    lines: [
      { id: 'i1', kind: 'intro', tone: 'family', text: 'Hello!', audio: '/audio/host/i1.ogg', durationMs: 1000 },
      { id: 'i2', kind: 'intro', tone: 'family', text: 'Welcome {name}!', audio: '/audio/host/i2.ogg', durationMs: 1000 },
      { id: 'i3', kind: 'intro', tone: 'pub', text: 'Sláinte!', audio: '/audio/host/i3.ogg', durationMs: 1000 },
      { id: 'r1', kind: 'round-intro', tone: 'family', round: 'pass-the-bomb', text: 'Bomb!', audio: '/audio/host/r1.ogg', durationMs: 900 },
      { id: 'r2', kind: 'round-intro', tone: 'family', round: 'countdown', text: 'Tick!', audio: 'r2.ogg', durationMs: 900 },
    ],
  };
  it('accepts both the wrapped manifest and a bare array (contract shape)', () => {
    expect(normaliseScript(raw)).toHaveLength(5);
    expect(normaliseScript([{ id: 'x', kind: 'idle', tone: 'family', text: 't', audio: 'x.mp3', duration: 5 }])[0]).toMatchObject({ durationMs: 5, audio: '/audio/host/x.mp3' });
    expect(normaliseScript(null)).toEqual([]);
  });
  it('picks by kind and tone, never repeats in a game', () => {
    const p = new LinePicker(normaliseScript(raw), () => 0);
    const a = p.pick('intro', { pubMode: false, vars: { name: 'Aoife' } });
    const b = p.pick('intro', { pubMode: false, vars: { name: 'Aoife' } });
    expect(new Set([a?.id, b?.id])).toEqual(new Set(['i1', 'i2']));
    expect(p.pick('intro', { pubMode: false, vars: { name: 'Aoife' } })).toBeNull();
  });
  it('pub mode draws from pub and family lines; family mode never pub', () => {
    const fam = new LinePicker(normaliseScript(raw), Math.random);
    for (let i = 0; i < 3; i++) expect(fam.pick('intro', { pubMode: false, vars: {} })?.tone ?? 'family').toBe('family');
    const pub = new LinePicker(normaliseScript(raw), Math.random);
    const ids = [0, 1, 2].map(() => pub.pick('intro', { pubMode: true, vars: { name: 'x' } })?.id);
    expect(ids).toContain('i3');
  });
  it('skips lines whose placeholders cannot be filled', () => {
    const p = new LinePicker(normaliseScript(raw), () => 0.99);
    expect(p.pick('intro', { pubMode: false, vars: {} })?.id).toBe('i1');
    expect(p.pick('intro', { pubMode: false, vars: {} })).toBeNull();
  });
  it('round-intro lines match the round', () => {
    const p = new LinePicker(normaliseScript(raw), () => 0);
    expect(p.pick('round-intro', { pubMode: false, round: 'bomb', vars: {} })?.id).toBe('r1');
    expect(p.pick('round-intro', { pubMode: false, round: 'countdown', vars: {} })?.id).toBe('r2');
    expect(p.pick('round-intro', { pubMode: false, round: 'fastest', vars: {} })).toBeNull();
  });
  it('fills placeholders and maps round slugs', () => {
    expect(fillText('{name} gets {points}!', { name: 'Aoife', points: 500 })).toBe('Aoife gets 500!');
    expect(roundSlug('fastest')).toBe('fastest-finger');
    expect(roundSlug('steal')).toBe('point-steal');
    expect(roundSlug('bomb')).toBe('pass-the-bomb');
  });
});

describe('moments (what the show does on each state change)', () => {
  const lobby = base({});
  it('first lobby state: intro line', () => {
    expect(momentsFor(null, lobby).map((m) => m.line?.kind)).toContain('intro');
  });
  it('a player joining: join sound', () => {
    const m = momentsFor(base({ players: players.slice(0, 2) }), lobby);
    expect(m.map((x) => x.sfx)).toContain('join');
  });
  it('round intro: fanfare and round-intro line for that round', () => {
    const m = momentsFor(lobby, base({ phase: 'intro', round: round('bomb') }));
    expect(m.map((x) => x.sfx)).toContain('fanfare');
    expect(m.find((x) => x.line)?.line).toMatchObject({ kind: 'round-intro', round: 'bomb' });
  });
  it('new question: question sting; same state again: nothing', () => {
    const q = base({ phase: 'question', round: round('fastest'), question, deadline: NOW + 9000 });
    expect(momentsFor(base({ phase: 'intro', round: round('fastest') }), q).map((x) => x.sfx)).toContain('question');
    expect(momentsFor(q, { ...q, answered: ['p1'] }).filter((x) => x.sfx !== 'lock')).toEqual([]);
    expect(momentsFor(q, { ...q, answered: ['p1'] }).map((x) => x.sfx)).toContain('lock');
  });
  it('reveal: correct line naming the best scorer, or wrong line', () => {
    const q = base({ phase: 'question', round: round('fastest'), question });
    const good = momentsFor(q, base({ phase: 'reveal', round: round('fastest'), question: { ...question, answer: 0 },
      results: { perPlayer: [{ playerId: 'p2', choice: 0, correct: true, delta: 500, ms: 1 }, { playerId: 'p1', choice: 0, correct: true, delta: 700, ms: 1 }] } }));
    expect(good.map((x) => x.sfx)).toContain('correct');
    expect(good.find((x) => x.line)?.line).toMatchObject({ kind: 'correct', vars: { name: 'Aoife', points: 700 } });
    const bad = momentsFor(q, base({ phase: 'reveal', round: round('fastest'), question: { ...question, answer: 0 },
      results: { perPlayer: [{ playerId: 'p1', choice: 1, correct: false, delta: 0, ms: 1 }] } }));
    expect(bad.map((x) => x.sfx)).toContain('wrong');
    expect(bad.find((x) => x.line)?.line?.kind).toBe('wrong');
  });
  it('steal, explode, scores, over', () => {
    expect(momentsFor(lobby, base({ phase: 'steal', round: round('steal'), stealerId: 'p1' })).find((x) => x.line)?.line?.kind).toBe('steal');
    const boom = momentsFor(lobby, base({ phase: 'explode', round: round('bomb'), results: { perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } }));
    expect(boom.map((x) => x.sfx)).toContain('boom');
    expect(boom.find((x) => x.line)?.line?.kind).toBe('bomb');
    expect(momentsFor(lobby, base({ phase: 'scores', round: round('steal') })).find((x) => x.line)?.line).toMatchObject({ kind: 'slag', vars: { leader: 'Aoife' } });
    const over = momentsFor(lobby, base({ phase: 'over', round: round('final') }));
    expect(over.map((x) => x.sfx)).toContain('winner');
    expect(over.find((x) => x.line)?.line?.kind).toBe('outro');
  });
  it('final round reveal uses final lines', () => {
    const m = momentsFor(base({ phase: 'question', round: round('final'), question }), base({ phase: 'reveal', round: round('final'), question: { ...question, answer: 0 },
      results: { perPlayer: [], pot: { amount: 1000, share: 1000, winners: ['p1'], rollover: 0 } } }));
    expect(m.find((x) => x.line)?.line?.kind).toBe('final');
  });
  it('wrong reveal names the first player who answered, and nobody when no one answered', () => {
    const q = base({ phase: 'question', round: round('fastest'), question });
    const reveal = (perPlayer: import('../src/shared/protocol').PlayerResult[], kind: 'fastest' | 'final' = 'fastest') =>
      momentsFor(q, base({ phase: 'reveal', round: round(kind), question: { ...question, answer: 0 }, results: { perPlayer } })).find((x) => x.line)?.line;
    const wrong = reveal([
      { playerId: 'p1', choice: 2, correct: false, delta: 0, ms: 3000 },
      { playerId: 'p3', choice: null, correct: false, delta: 0, ms: null },
      { playerId: 'p2', choice: 1, correct: false, delta: 0, ms: 1200 },
    ]);
    expect(wrong).toMatchObject({ kind: 'wrong', vars: { name: 'Seán <b>', answer: 'Clare' } });
    const silent = reveal([{ playerId: 'p1', choice: null, correct: false, delta: 0, ms: null }]);
    expect(silent?.kind).toBe('wrong');
    expect(silent?.vars.name).toBeUndefined();
    // the final's {name} means "won from the pot", so a wrong final never names anyone
    expect(reveal([{ playerId: 'p1', choice: 2, correct: false, delta: 0, ms: 900 }], 'final')?.vars.name).toBeUndefined();
    // a name lets the personal wrong lines in; without one, only name-less lines are said
    const picker = new LinePicker([
      { id: 'w1', kind: 'wrong', tone: 'family', text: 'Ah, {name}, so close!', audio: '', durationMs: 1 },
      { id: 'w2', kind: 'wrong', tone: 'family', text: 'Ah no.', audio: '', durationMs: 1 },
    ], () => 0);
    expect(picker.pick('wrong', { pubMode: false, vars: silent!.vars })?.id).toBe('w2');
    expect(picker.pick('wrong', { pubMode: false, vars: wrong!.vars })?.text).toBe('Ah, Seán <b>, so close!');
  });
  it('bomb passed: a bomb-pass line about the new holder; not for a wrong answer or a new bomb', () => {
    const bq = (holderId: string, bombNumber = 1, phase: StateMsg['phase'] = 'question', qid = 'q2') =>
      base({ phase, round: round('bomb'), question: { ...question, id: qid }, bomb: { holderId, bombNumber } });
    const passed = momentsFor(bq('p1', 1, 'pass', 'q1'), bq('p2'));
    expect(passed.map((x) => x.sfx)).toContain('fuse');
    expect(passed.find((x) => x.line)?.line).toMatchObject({ kind: 'bomb-pass', vars: { name: 'Seán <b>' } });
    // wrong answer: same holder gets a new question, straight from question to question
    expect(momentsFor(bq('p1', 1, 'question', 'q1'), bq('p1')).some((x) => x.line)).toBe(false);
    // after an explosion a new bomb starts with a fresh holder: no pass line
    expect(momentsFor(base({ phase: 'explode', round: round('bomb'), bomb: { holderId: 'p1', bombNumber: 1 } }), bq('p3', 2)).some((x) => x.line)).toBe(false);
  });
  it('bomb-pass lines are rate-limited and never talk over a line', () => {
    expect(bombPassAllowed(NOW, null, 0)).toBe(true);
    expect(bombPassAllowed(NOW, null, NOW + 1)).toBe(false); // still talking
    expect(bombPassAllowed(NOW, NOW - BOMB_PASS_GAP_MS + 1, 0)).toBe(false); // passed again too soon
    expect(bombPassAllowed(NOW, NOW - BOMB_PASS_GAP_MS, NOW)).toBe(true);
    expect(BOMB_PASS_GAP_MS).toBeGreaterThanOrEqual(3000);
  });
  it('leader: only a score above zero that is strictly ahead', () => {
    const ps = (...scores: number[]) => scores.map((score, i) => ({ ...players[i % 3], id: `p${i}`, name: `P${i}`, score }));
    expect(leader(ps(1200, 800))?.name).toBe('P0');
    expect(leader(ps(300, 900, 900))).toBeUndefined();
    expect(leader(ps(0, 0, 0))).toBeUndefined();
    expect(leader(ps(0, -100))).toBeUndefined();
    expect(leader(ps(50))?.name).toBe('P0');
    expect(leader([])).toBeUndefined();
    const tied = base({ phase: 'scores', round: round('steal'), players: ps(500, 500) });
    expect(momentsFor(null, tied).find((x) => x.line)?.line?.vars.leader).toBeUndefined();
    expect(momentsFor(null, base({ phase: 'intro', round: round('fastest'), players: ps(0, 0) })).find((x) => x.line)?.line?.vars.leader).toBeUndefined();
    const over = momentsFor(null, base({ phase: 'over', round: round('final'), players: ps(700, 700) })).find((x) => x.line)?.line;
    expect(over?.kind).toBe('outro');
    expect(over?.vars).toEqual({});
  });
});

describe('settings, keys, scaling', () => {
  it('parses stored settings with defaults and clamps', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('garbage')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ pubMode: true, volume: 7, rounds: 9 }))).toEqual({ ...DEFAULT_SETTINGS, pubMode: true, volume: 1, rounds: 6 });
    expect(DEFAULT_SETTINGS).toMatchObject({ pubMode: false, voice: true, rounds: 6, level: 'adult' });
    // a TV saved before the picture round with the old maximum (5) gets every round; a current save keeps its 5
    expect(parseSettings(JSON.stringify({ rounds: 5 })).rounds).toBe(6);
    expect(parseSettings(serializeSettings({ ...DEFAULT_SETTINGS, rounds: 5 })).rounds).toBe(5);
    expect(parseSettings(JSON.stringify({ rounds: 3 })).rounds).toBe(3);
    expect(parseSettings(JSON.stringify({ level: 'teen' })).level).toBe('teen');
    expect(parseSettings(JSON.stringify({ level: 'toddler' })).level).toBe('adult');
    // pace: relaxed by default, also for settings saved before it existed
    expect(DEFAULT_SETTINGS.pace).toBe('relaxed');
    expect(parseSettings(JSON.stringify({ level: 'teen', pubMode: true })).pace).toBe('relaxed');
    expect(parseSettings(JSON.stringify({ pace: 'snappy' })).pace).toBe('snappy');
    expect(parseSettings(JSON.stringify({ pace: 'warp' })).pace).toBe('relaxed');
  });
  it('host lines: pub tone only at the adult level', () => {
    expect(pubModeFor('adult', true)).toBe(true);
    expect(pubModeFor('adult', false)).toBe(false);
    expect(pubModeFor('teen', true)).toBe(false);
    expect(pubModeFor('child', true)).toBe(false);
  });
  it('host keyboard shortcuts', () => {
    expect(keyAction(' ', 'lobby')).toBe('start');
    expect(keyAction('Enter', 'reveal')).toBe('next');
    expect(keyAction('PageDown', 'scores')).toBe('next');
    // the arrows belong to the TV remote's focus navigation (nav.ts), not to the game
    for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) expect(keyAction(k, 'scores')).toBeNull();
    expect(keyAction('Enter', 'over')).toBe('start');
    expect(keyAction('s', 'question')).toBe('settings');
    expect(keyAction('v', 'question')).toBe('voice');
    expect(keyAction('m', 'question')).toBe('mute');
    expect(keyAction('f', 'question')).toBe('fullscreen');
    expect(keyAction('p', 'lobby')).toBe('pub');
    expect(keyAction('+', 'lobby')).toBe('louder');
    expect(keyAction('-', 'lobby')).toBe('quieter');
    expect(keyAction('x', 'lobby')).toBeNull();
  });
  it('scales the 1920x1080 stage to laptop, 1080p and 4K', () => {
    expect(stageScale(1920, 1080)).toBe(1);
    expect(stageScale(3840, 2160)).toBe(2);
    expect(stageScale(1366, 768)).toBeCloseTo(768 / 1080);
    expect(stageScale(1280, 1024)).toBeCloseTo(1280 / 1920);
  });
});

describe('TV remote: on-screen buttons and arrow navigation (nav.ts)', () => {
  it('reads a remote: arrows, OK and Back (LG webOS 461, Samsung Tizen 10009, named keys)', () => {
    expect(remoteKey({ key: 'ArrowLeft' })).toBe('left');
    expect(remoteKey({ key: 'Down' })).toBe('down');
    expect(remoteKey({ key: 'Unidentified', keyCode: 39 })).toBe('right');
    expect(remoteKey({ key: 'Enter' })).toBe('ok');
    expect(remoteKey({ key: 'Unidentified', keyCode: 13 })).toBe('ok');
    for (const key of ['Escape', 'GoBack', 'BrowserBack']) expect(remoteKey({ key })).toBe('back');
    expect(remoteKey({ key: 'Unidentified', keyCode: 461 })).toBe('back');
    expect(remoteKey({ keyCode: 10009 })).toBe('back');
    expect(remoteKey({ key: 's' })).toBeNull();
    expect(remoteKey({ key: ' ' })).toBeNull();
  });

  it('moves to the nearest control in a direction, straight ahead before off to the side', () => {
    const mute = { x: 292, y: 10, w: 76, h: 76 };
    const start = { x: 400, y: 900, w: 500, h: 90 };
    const settings = { x: 940, y: 905, w: 300, h: 80 };
    const full = { x: 1270, y: 905, w: 340, h: 80 };
    const boxes = [mute, start, settings, full];
    expect(nearestInDirection(start, boxes, 'right')).toBe(2);
    expect(nearestInDirection(settings, boxes, 'right')).toBe(3);
    expect(nearestInDirection(full, boxes, 'left')).toBe(2);
    expect(nearestInDirection(settings, boxes, 'up')).toBe(0);
    expect(nearestInDirection(full, boxes, 'right')).toBe(-1);
    expect(nearestInDirection(start, boxes, 'down')).toBe(-1);
    // a far control in line beats a nearer one well off to the side
    const row = [{ x: 600, y: 0, w: 100, h: 50 }, { x: 250, y: 300, w: 100, h: 50 }];
    expect(nearestInDirection({ x: 0, y: 0, w: 100, h: 50 }, row, 'right')).toBe(0);
  });

  it('steps a segmented choice left and right, stopping at the ends', () => {
    const paces = ['relaxed', 'normal', 'snappy'] as const;
    expect(stepChoice(paces, 'relaxed', 'right')).toBe('normal');
    expect(stepChoice(paces, 'snappy', 'right')).toBe('snappy');
    expect(stepChoice(paces, 'relaxed', 'left')).toBe('relaxed');
  });

  it('gives every control a focus id that survives the redraw', () => {
    expect(navIdOf({ dataset: { nav: 'start', key: 'start' }, tagName: 'BUTTON' })).toBe('nav:start');
    expect(navIdOf({ dataset: {}, tagName: 'INPUT', type: 'radio', name: 'level' })).toBe('radio:level');
    expect(navIdOf({ dataset: {}, tagName: 'INPUT', type: 'range', name: 'volume' })).toBe('input:volume');
    expect(navIdOf({ dataset: {}, tagName: 'DIV' })).toBeNull();
  });

  it('every host action has a clickable button with its key on it', () => {
    const lobby = renderScreen(base({}), ctx({}));
    for (const [key, label] of [['start', 'Start the show'], ['settings', 'Settings'], ['fullscreen', 'Full screen']])
      expect(lobby).toMatch(new RegExp(`<button type="button" class="[^"]*" data-key="${key}" data-nav="[^"]+">${label} <kbd>`));
    expect(lobby).toContain('data-nav="settings-open"');
    expect(lobby).toContain('Settings <kbd>S</kbd>');
    const panel = renderScreen(base({}), ctx({ settingsOpen: true, settings: { ...DEFAULT_SETTINGS, pubMode: true } }));
    expect(panel).toContain('data-nav="settings-close"');
    for (const k of ['louder', 'quieter', 'fullscreen']) expect(panel).toContain(`data-key="${k}"`);
    expect(panel).toMatch(/name="voice"[^>]*> Host voice[^<]*<kbd>V<\/kbd>/);
    expect(panel).toMatch(/name="pubMode"[^>]*> After-the-pub[^<]*<kbd>P<\/kbd>/);
    // the level and pace pickers: radios with a label each (segmented, changeable with left/right)
    expect(panel).toMatch(/<label class="lvl"><input type="radio" name="level" value="teen"><span>Teen<\/span><\/label>/);
    expect(panel).toMatch(/<fieldset class="opt levels paces" data-seg="pace">/);
    const bar = toolbarHtml();
    for (const [key, hint] of [['next', 'Space'], ['settings', 'S'], ['voice', 'V'], ['fullscreen', 'F']]) expect(bar).toMatch(new RegExp(`data-key="${key}"[^>]*>[^<]*<kbd>${hint}</kbd>`));
    // all of them, together with the mute button (mute.ts), cover every keyboard shortcut
    const all = lobby + panel + bar;
    // (pub is the after-the-pub checkbox, its P on the label; mute is the speaker button)
    for (const a of Object.keys(KEY_HINT).filter((a) => a !== 'mute' && a !== 'pub')) expect(all, a).toContain(`data-key="${a}"`);
    const over = renderScreen(base({ phase: 'over', round: round('final') }), ctx({}));
    expect(over).toContain('Play again <kbd>Space</kbd>');
    expect(over).toContain('data-nav="settings-open"');
    expect(renderScreen(base({}), ctx({ role: 'watch' }))).not.toContain('<button');
  });
});

describe('QR code (generated locally)', () => {
  it('encodes the join url into a square matrix with finder patterns', () => {
    const m = qrMatrix('http://localhost:5300/play?code=BHKQ');
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((r) => r.length === m.length)).toBe(true);
    for (const [r, c] of [[0, 0], [0, m.length - 7], [m.length - 7, 0]]) {
      for (let i = 0; i < 7; i++) expect(m[r][c + i] && m[r + 6][c + i] && m[r + i][c] && m[r + i][c + 6]).toBe(true);
      expect(m[r + 1][c + 1]).toBe(false);
      expect(m[r + 3][c + 3]).toBe(true);
    }
    expect(qrSvg('x')).toMatch(/^<svg class="qr"[\s\S]*<path[\s\S]*<\/svg>$/);
  });
});

describe('sound effects are present and credited', () => {
  it('every sfx file exists', () => {
    for (const [id, file] of Object.entries(SFX)) expect(existsSync('public' + file), id).toBe(true);
    const credits = readFileSync('public/audio/sfx/CREDITS.md', 'utf8');
    for (const file of Object.values(SFX)) expect(credits).toContain(file.split('/').pop()!);
  });
});

describe("ticket D's real script (content/host/script.json)", () => {
  const script = JSON.parse(readFileSync('content/host/script.json', 'utf8'));
  const lines = normaliseScript(script);
  it('every line is read, with audio that exists', () => {
    expect(lines.length).toBe(script.lines.length);
    for (const l of lines) expect(existsSync('public' + l.audio), l.audio).toBe(true);
  });
  it('every moment of a game has a line in family and in pub mode', () => {
    const vars = { name: 'Aoife', points: 500, leader: 'Aoife', answer: 'Clare' };
    for (const pubMode of [false, true]) {
      const p = new LinePicker(lines, Math.random);
      for (const kind of ['intro', 'correct', 'wrong', 'steal', 'bomb', 'bomb-pass', 'final', 'outro', 'idle', 'slag'] as const)
        expect(p.pick(kind, { pubMode, vars }), kind).not.toBeNull();
      for (const round of ROUND_ORDER) expect(p.pick('round-intro', { pubMode, round, vars }), round).not.toBeNull();
    }
  });
  it('a whole game of picks never repeats and never leaves a placeholder unfilled', () => {
    const p = new LinePicker(lines, Math.random);
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++)
      for (const kind of ['correct', 'wrong'] as const) {
        const l = p.pick(kind, { pubMode: true, vars: { name: 'Aoife', points: 500, leader: 'Ciarán', answer: 'Clare' } });
        if (!l) continue;
        expect(seen.has(l.id)).toBe(false);
        seen.add(l.id);
        expect(l.text).not.toMatch(/\{\w+\}/);
      }
  });
  it('reveal moments pass the right answer for {answer}', () => {
    const m = momentsFor(base({ phase: 'question', round: round('fastest'), question }), base({ phase: 'reveal', round: round('fastest'), question: { ...question, answer: 0 },
      results: { perPlayer: [{ playerId: 'p1', choice: 1, correct: false, delta: 0, ms: 1 }] } }));
    expect(m.find((x) => x.line)?.line?.vars.answer).toBe('Clare');
  });
});

describe('comic graphics (fx.ts, stats.ts)', () => {
  const reveal = (perPlayer: import('../src/shared/protocol').PlayerResult[], over: Partial<StateMsg> = {}) =>
    base({ phase: 'reveal', round: round('fastest'), question: { ...question, answer: 0 }, results: { questionId: 'q1', answer: 0, perPlayer }, ...over });

  it('reveal: the answers become a bar chart with counts, avatars, cheeky labels and a fastest-finger sticker', () => {
    const html = renderScreen(reveal([
      { playerId: 'p1', choice: 0, correct: true, delta: 750, ms: 2100 },
      { playerId: 'p2', choice: 2, correct: false, delta: 0, ms: 4000 },
      { playerId: 'p3', choice: null, correct: false, delta: 0, ms: null },
    ]), ctx());
    expect(html).toContain('class="answers chart"');
    expect(html).toContain('class="question-card compact"');
    expect(html).toContain('class="answer a0 right"');
    expect(html).toContain('class="answer a2 wrong"');
    expect(html).toContain('class="answer a1 dim"');
    expect(html.match(/class="col-count">(\d)</g)).toEqual(['class="col-count">1<', 'class="col-count">0<', 'class="col-count">1<', 'class="col-count">0<']);
    expect(html).toMatch(/class="col-tag">The lone genius</);
    expect(html).toMatch(/class="col-tag">The brave one</);
    expect(html).toMatch(/Fastest finger: <b>Aoife<\/b> 2\.1s/);
    // podium reactions: shamrocks for the right answer, a rain cloud for the wrong one, snoring for no answer
    expect(html).toMatch(/data-player="p1"[\s\S]*?class="burst"/);
    expect(html).toMatch(/data-player="p2"[\s\S]*?class="rain"/);
    expect(html).toMatch(/data-player="p3"[\s\S]*?class="zzz"/);
    expect(html).not.toContain('class="tumble"');
  });

  it('nobody right: tumbleweed, a "nobody" sticker, and the penalty is written on the rain cloud', () => {
    const html = renderScreen(reveal([
      { playerId: 'p1', choice: 1, correct: false, delta: -200, ms: 2100 },
      { playerId: 'p2', choice: 1, correct: false, delta: -200, ms: 4000 },
      { playerId: 'p3', choice: 3, correct: false, delta: -200, ms: 5000 },
    ], { round: round('countdown') }), ctx());
    expect(html).toContain('class="tumble"');
    expect(html).toMatch(/Nobody got it!/);
    expect(html).toMatch(/class="col-tag">The popular choice</);
    expect(html).toMatch(/class="col-tag">Nobody! Not one of ye!</);
    expect(html).toMatch(/class="rain has-n">[\s\S]*?<b class="delta down">-200<\/b>/);
    expect(html).not.toMatch(/<div class="delta down">-200/);
  });

  it('chart labels: never the same joke twice, and kind words for children', () => {
    const t = chartTags([1, 0, 1, 1], 1, 3, 'adult');
    expect(new Set(t).size).toBe(4);
    expect(t[1]).toMatch(/Nobody/);
    const kid = chartTags([3, 1, 0, 0], 0, 4, 'child');
    expect(kid).toEqual(['Well done!', 'Good try!', '', '']);
    expect(chartTags([2, 2, 0, 0], 0, 4, 'child')[0]).toBe('Well done!');
    expect(chartTags([3, 0, 0, 0], 0, 3, 'adult')[0]).toMatch(/Too easy/);
  });

  it('the score race: lanes in rank order, crown for the leader, wooden spoon last, overtakes from the last scoreboard', () => {
    const s = base({ phase: 'scores', round: round('steal'), results: { perPlayer: [], standings: [
      { playerId: 'p1', score: 1200, rank: 1 }, { playerId: 'p2', score: 800, rank: 2 }, { playerId: 'p3', score: 300, rank: 3 }] } });
    const html = renderScreen(s, ctx({ stats: { racePrev: { p1: 200, p2: 600, p3: 100 }, robbed: { p2: 2 }, streaks: { p1: 4 } } }));
    expect(html).toContain('class="scoreboard race"');
    expect(html.indexOf('Aoife')).toBeLessThan(html.indexOf('Seán'));
    expect(html).toMatch(/class="lane lead up"[\s\S]*?--dy:88px[\s\S]*?class="crown"[\s\S]*?Overtake!/);
    expect(html).toMatch(/class="lane last"[\s\S]*?class="spoon"[\s\S]*?Wooden spoon/);
    expect(html).toMatch(/--x0:140px;--x1:840px/); // Aoife ran from 200 to 1200 of 1200
    expect(html).toMatch(/Aoife out in front by 400/);
    expect(html).toMatch(/Most robbed: <b>Seán &lt;b&gt;<\/b> \(2×\)/);
    expect(html).toMatch(/Aoife<\/b>: 4 right in a row/);
    // first scoreboard of the game: everyone starts at the line, nobody overtakes
    const first = renderScreen(s, ctx());
    expect(first).not.toContain('Overtake!');
    expect(first).toMatch(/--x0:0px;--x1:840px/);
    // children: no wooden spoon, a "keep going" star instead
    const kid = renderScreen({ ...s, settings: { pubMode: false, voice: true, level: 'child', pace: 'relaxed' } }, ctx());
    expect(kid).not.toContain('Wooden spoon');
    expect(kid).toContain('Keep going!');
  });

  it('streak flames on the podium and an "on fire" sticker', () => {
    const html = renderScreen(reveal([{ playerId: 'p1', choice: 0, correct: true, delta: 750, ms: 2100 }]), ctx({ stats: { streaks: { p1: 3, p2: 2 } } }));
    expect(html).toMatch(/data-player="p1"[^>]*>[\s\S]*?class="streak"[\s\S]*?<b>3<\/b>/);
    expect(html).not.toMatch(/data-player="p2"[^>]*><div class="light"><\/div><div class="streak"/);
    expect(html).toMatch(/Aoife<\/b> is on fire: 3 in a row!/);
  });

  it('steal and pot reveals fly coins across the podiums', () => {
    const steal = renderScreen(base({ phase: 'reveal', round: round('steal'), question: { ...question, answer: 0 },
      results: { perPlayer: [], steal: { stealerId: 'p1', targetId: 'p3', amount: 300 } } }), ctx());
    expect(steal).toMatch(/class="podium [^"]*robber[^"]*" data-player="p1"/);
    expect(steal).toMatch(/class="podium [^"]*robbed[^"]*" data-player="p3"/);
    expect(steal.match(/class="fly"/g)).toHaveLength(5);
    expect(steal).toContain(`--x0:${podiumX(2, 3)}px;--x1:${podiumX(0, 3)}px`);
    const pot = renderScreen(base({ phase: 'reveal', round: round('final'), question: { ...question, answer: 0 },
      results: { perPlayer: [], pot: { amount: 3000, share: 1500, winners: ['p1', 'p2'], rollover: 0 } } }), ctx());
    expect(pot).toContain('class="pot-banner drum"');
    expect(pot).toContain('class="pot-gold"');
    expect(pot.match(/class="fly"/g)).toHaveLength(6);
    expect(podiumX(0, 1)).toBe(770);
    expect(podiumX(0, 8)).toBeLessThan(podiumX(7, 8));
  });

  it('countdown melts a 99, the bomb banner carries its fuse time, the final shows the pot of gold', () => {
    const cd = renderScreen(base({ phase: 'question', round: round('countdown'), question, deadline: NOW + 5000, value: { max: 1000, min: 100, startedAt: NOW - 5000 } }), ctx());
    expect(cd).toMatch(/class="value-box melt" style="--f:0.500"/);
    expect(cd).toContain('class="cone99"');
    const bomb = renderScreen(base({ phase: 'question', round: round('bomb'), question, deadline: NOW + 8000, bomb: { holderId: 'p2', bombNumber: 1 } }), ctx());
    expect(bomb).toContain(`class="bomb-banner" data-fuse="${NOW + 8000}"`);
    const fin = renderScreen(base({ phase: 'question', round: round('final'), question, deadline: NOW + 5000, pot: 3000 }), ctx());
    expect(fin).toContain('class="pot-gold mini"');
  });

  it('explode: the holder comes out sooty', () => {
    const html = renderScreen(base({ phase: 'explode', round: round('bomb'), results: { perPlayer: [], explosion: { playerId: 'p2', delta: -500 } } }), ctx());
    expect(html).toMatch(/class="sooty">[\s\S]*cast-sheep st-wrong[\s\S]*class="soot"/);
  });

  it('a tricolour wipe on round intros, scoreboards and the winner, not mid-question', () => {
    for (const phase of ['intro', 'scores', 'over'] as const) expect(renderScreen(base({ phase, round: round('steal') }), ctx())).toContain('class="sting"');
    expect(renderScreen(base({ phase: 'question', round: round('fastest'), question, deadline: NOW + 5000 }), ctx())).not.toContain('class="sting"');
  });

  it('speech bubble: a pause in the line holds the punchline back for a beat, timed from when it was said', () => {
    const line = { text: 'I asked the bank for a loan… they gave me a biro.', pose: 'correct' as const, since: NOW - 400 };
    const html = renderScreen(base({}), ctx({ line }));
    expect(html).toMatch(/class="bubble has-punch" style="--age:400ms;--beat:\d+ms"/);
    expect(html).toMatch(/<span class="setup">I asked the bank for a loan…<\/span> <span class="punch"[^>]*>they gave me a biro\.<\/span>/);
    expect(splitPunch('No pause here at all.')).toBeNull();
    expect(splitPunch('Hm... ok')?.punch).toBeUndefined(); // too short a set-up to be a joke
    const p = splitPunch('Well now... that was a disaster.')!;
    expect(p.beatMs).toBeGreaterThanOrEqual(700);
    expect(p.beatMs).toBeLessThanOrEqual(2600);
  });

  it('Timmy has a mouth to flap in every pose', () => {
    for (const p of POSES) expect(hostSvg(p)).toContain('class="mouth"');
  });

  it("Timmy \"Twinkle\" Tierney: the name is escaped in the HTML and his gold tooth twinkles", () => {
    expect(HOST_NAME).toBe('Timmy "Twinkle" Tierney');
    expect(hostSvg('idle')).toContain('aria-label="Timmy &quot;Twinkle&quot; Tierney, your host"');
    expect(hostSvg('intro')).toContain('class="twinkle"');
    const html = renderScreen(base({}), ctx({}));
    expect(html).toMatch(/class="host-zone" style="--tw:-\d+ms"/);
    expect(html).not.toMatch(/Paudie|Prendergast/);
  });

  it("a long line (a chapter of his story) gets a smaller bubble font", () => {
    const long = Array.from({ length: 35 }, (_, i) => (i % 2 ? "hurling" : "never")).join(" ");
    expect(renderScreen(base({}), ctx({ line: { text: long, pose: "idle" } }))).toContain('class="bubble xlong"');
    expect(renderScreen(base({}), ctx({ line: { text: "Short.", pose: "idle" } }))).toContain('class="bubble"');
  });

  it('ShowStats keeps streaks, steals and the last scoreboard across a game', () => {
    const st = new ShowStats();
    const rev = (perPlayer: import('../src/shared/protocol').PlayerResult[], steal?: { stealerId: string; targetId: string; amount: number }) =>
      base({ phase: 'reveal', round: round('steal'), results: { perPlayer, steal } });
    const q = base({ phase: 'question', round: round('steal'), question });
    const right = (id: string) => ({ playerId: id, choice: 0 as const, correct: true, delta: 100, ms: 1000 });
    const wrongA = (id: string) => ({ playerId: id, choice: 1 as const, correct: false, delta: 0, ms: 1000 });
    st.observe(null, base({}));
    st.observe(q, rev([right('p1'), wrongA('p2')]));
    st.observe(rev([]), rev([right('p1'), wrongA('p2')])); // same phase again: not counted twice
    st.observe(q, rev([right('p1'), right('p2')], { stealerId: 'p1', targetId: 'p3', amount: 100 }));
    expect(st.view().streaks).toEqual({ p1: 2, p2: 1 });
    expect(st.view().robbed).toEqual({ p3: 1 });
    expect(st.view().racePrev).toEqual({});
    const board = (a: number) => base({ phase: 'scores', round: round('steal'), results: { perPlayer: [], standings: [{ playerId: 'p1', score: a, rank: 1 }] } });
    st.observe(q, board(500));
    expect(st.view().racePrev).toEqual({});
    st.observe(q, board(900));
    expect(st.view().racePrev).toEqual({ p1: 500 });
    st.observe(board(900), base({}));
    expect(st.view()).toEqual({ streaks: {}, robbed: {}, racePrev: {} });
  });
});
