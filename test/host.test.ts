// Ticket A: host and watch screens. Render tests of every phase from fixed state
// messages, plus the pure helpers (lines, moments, settings, keys, scaling, QR).
import { describe, expect, it } from 'vitest';
import type { StateMsg, PlayerView } from '../src/shared/protocol';
import { AVATARS, ROUND_NAMES, ROUND_ORDER } from '../src/shared/protocol';
import { renderScreen, type RenderCtx } from '../src/host/render';
import { LinePicker, normaliseScript, fillText, roundSlug } from '../src/host/lines';
import { momentsFor } from '../src/host/moments';
import { parseSettings, DEFAULT_SETTINGS } from '../src/host/settings';
import { keyAction } from '../src/host/keys';
import { stageScale } from '../src/host/stage';
import { qrSvg, qrMatrix } from '../src/host/qr';
import { avatarSvg } from '../src/host/avatars';
import { hostSvg, POSES } from '../src/host/character';
import { ANSWER_COLOURS } from '../src/host/theme';
import { SFX } from '../src/host/sfx';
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
    expect(html).toContain('Paudie');
    expect(html).toContain('class="bubble"');
    expect(html).toContain('Fáilte, {name}!');
  });

  it('settings panel shows the current settings', () => {
    const html = renderScreen(base({}), ctx({ settingsOpen: true, settings: { ...DEFAULT_SETTINGS, pubMode: true, rounds: 3 } }));
    expect(html).toContain('class="settings"');
    expect(html).toMatch(/name="pubMode"[^>]*checked/);
    expect(html).toMatch(/name="rounds"[^>]*value="3"/);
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
    host: { name: 'Paudie Prendergast' },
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
});

describe('settings, keys, scaling', () => {
  it('parses stored settings with defaults and clamps', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('garbage')).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ pubMode: true, volume: 7, rounds: 9 }))).toEqual({ ...DEFAULT_SETTINGS, pubMode: true, volume: 1, rounds: 5 });
    expect(DEFAULT_SETTINGS).toMatchObject({ pubMode: false, voice: true, rounds: 5 });
  });
  it('host keyboard shortcuts', () => {
    expect(keyAction(' ', 'lobby')).toBe('start');
    expect(keyAction('Enter', 'reveal')).toBe('next');
    expect(keyAction('ArrowRight', 'scores')).toBe('next');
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
      for (const kind of ['intro', 'correct', 'wrong', 'steal', 'bomb', 'final', 'outro', 'idle', 'slag'] as const)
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
