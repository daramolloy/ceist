// The captain (phone host controls): assignment, hand-off, the 20 s grace, the TV's override and
// switch, every action checked (only the captain, phase rules, rate limit), the settings relay, and
// the captain's controls sheet (pure model) and badge (TV render).
import { beforeEach, describe, expect, it } from 'vitest';
import { Captaincy, CAPTAIN_RATE } from '../worker/captain';
import { Engine } from '../worker/engine';
import type { Question } from '../src/shared/content';
import { CAPTAIN_GRACE_MS, parseClientMessage, SHOW_SETTINGS, type ClientMessage, type SettingsPatch, type StateMsg } from '../src/shared/protocol';
import { applyRemotePatch, DEFAULT_SETTINGS, parseSettings, tvValues } from '../src/host/settings';
import { controlsFor, isCaptain } from '../src/play/model';
import { renderScreen, type RenderCtx } from '../src/host/render';
import fixture from './fixtures/questions.json';

const QUESTIONS = fixture as Question[];
let t = 1_000_000;
let e: Engine;
let cap: Captaincy;

function join(name: string) {
  const r = e.join(name, 'fox', t);
  if (!r.ok) throw new Error(r.error.code);
  cap.sync(e.data.players, t);
  return r.playerId;
}
const sync = () => cap.sync(e.data.players, t);
const drop = (id: string) => (e.setConnected(id, false, t), sync());
const back = (id: string) => (e.setConnected(id, true, t), sync());
type CapMsg = Extract<ClientMessage, { type: 'start' | 'next' | 'pause' | 'showSettings' | 'captain' }>;
const act = (id: string, m: CapMsg, tv = true) => {
  t += 1000; // a second apart: well inside the rate limit
  const r = cap.act(e, id, m, t, tv);
  sync();
  return r;
};

beforeEach(() => {
  t = 1_000_000;
  e = Engine.create(QUESTIONS, { seed: 7, now: t, settings: { pace: 'normal' } });
  cap = Captaincy.restore(null);
});

describe('who is captain', () => {
  it('the first player to join, and nobody before that', () => {
    expect(cap.data.id).toBeNull();
    const a = join('Aoife');
    const b = join('Bríd');
    expect(cap.data.id).toBe(a);
    expect(cap.is(a)).toBe(true);
    expect(cap.is(b)).toBe(false);
  });

  it('the captain hands it to another player who is here (not to themselves or someone away)', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    const c = join('Cathal');
    drop(c);
    expect(act(a, { type: 'captain', playerId: a })).toMatchObject({ ok: false, error: { code: 'bad_target' } });
    expect(act(a, { type: 'captain', playerId: c })).toMatchObject({ ok: false, error: { code: 'bad_target' } });
    expect(act(a, { type: 'captain', playerId: 'p99' })).toMatchObject({ ok: false, error: { code: 'bad_target' } });
    expect(act(a, { type: 'captain', playerId: b }).ok).toBe(true);
    expect(cap.data.id).toBe(b);
    // and the old captain can't take it back
    expect(act(a, { type: 'captain', playerId: a })).toMatchObject({ ok: false, error: { code: 'not_captain' } });
  });

  it('a captain who leaves the lobby passes it to the first player still here', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    expect(e.apply({ role: 'play', playerId: a }, { type: 'leave' }, t).ok).toBe(true);
    sync();
    expect(cap.data.id).toBe(b);
  });

  it('a dropped captain keeps it for 20 s, then it passes to the next connected player', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    const c = join('Cathal');
    drop(a);
    expect(cap.data.id).toBe(a);
    expect(cap.data.lostAt).toBe(t);
    expect(cap.nextWake(t)).toBe(t + CAPTAIN_GRACE_MS);
    // back in time: still captain, the clock stops
    t += CAPTAIN_GRACE_MS - 1;
    back(a);
    expect(cap.data.id).toBe(a);
    expect(cap.data.lostAt).toBeNull();
    expect(cap.nextWake(t)).toBeNull();
    // gone for good: the next one after them who is here (Bríd is away too, so Cathal)
    drop(b);
    drop(a);
    t += CAPTAIN_GRACE_MS - 1;
    expect(sync()).toBe(false);
    expect(cap.data.id).toBe(a);
    t += 1;
    expect(sync()).toBe(true);
    expect(cap.data.id).toBe(c);
    // coming back later does not take it back
    back(a);
    expect(cap.data.id).toBe(c);
  });

  it('the hand-on wraps round the seats', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    expect(act(a, { type: 'captain', playerId: b }).ok).toBe(true);
    drop(b);
    t += CAPTAIN_GRACE_MS;
    sync();
    expect(cap.data.id).toBe(a);
  });

  it('with nobody else here the captaincy waits (no alarm loop), then passes on the next sync with someone back', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    drop(b);
    drop(a);
    t += CAPTAIN_GRACE_MS + 5000;
    expect(sync()).toBe(false);
    expect(cap.data.id).toBe(a);
    expect(cap.nextWake(t)).toBeNull();
    back(b);
    expect(cap.data.id).toBe(b);
  });

  it('the TV can always pick the captain (a player who is here), even with phone control off', () => {
    const a = join('Aoife');
    const b = join('Bríd');
    cap.tvReport({}, false);
    expect(cap.hostPick(e.data.players, b).ok).toBe(true);
    expect(cap.data.id).toBe(b);
    drop(a);
    expect(cap.hostPick(e.data.players, a)).toMatchObject({ ok: false, error: { code: 'bad_target' } });
    expect(cap.hostPick(e.data.players, 'p99')).toMatchObject({ ok: false, error: { code: 'bad_target' } });
  });

  it('survives a save and restore (plain JSON)', () => {
    const a = join('Aoife');
    cap.tvReport({ rounds: 3, sfx: false }, true);
    const again = Captaincy.restore(JSON.parse(JSON.stringify(cap.data)));
    expect(again.data).toEqual({ id: a, lostAt: null, phoneControl: true, tv: { rounds: 3, sfx: false } });
    expect(Captaincy.restore(undefined).data).toEqual(Captaincy.fresh());
  });
});

describe('captain actions', () => {
  it('only the captain: a non-captain is refused and nothing changes', () => {
    join('Aoife');
    const b = join('Bríd');
    for (const m of [{ type: 'start' }, { type: 'next' }, { type: 'pause', on: true }, { type: 'showSettings', patch: { level: 'child' } }] as CapMsg[]) {
      expect(act(b, m)).toMatchObject({ ok: false, error: { code: 'not_captain' } });
    }
    expect(e.data.phase).toBe('lobby');
    expect(e.data.settings.level).toBe('adult');
  });

  it('phone control off (the TV switch): the captain is refused', () => {
    const a = join('Aoife');
    cap.tvReport({}, false);
    expect(act(a, { type: 'start' }, false)).toMatchObject({ ok: false, error: { code: 'controls_off' } });
    cap.tvReport({}, true);
    expect(act(a, { type: 'start' }, false).ok).toBe(true);
  });

  it('start: relayed to the TV when it is there (its titles and seen list); straight to the room without it', () => {
    const a = join('Aoife');
    expect(act(a, { type: 'start' }, true)).toEqual({ ok: true, relay: { type: 'remote', by: a, action: 'start' } });
    expect(e.data.phase).toBe('lobby');
    expect(act(a, { type: 'start' }, false)).toEqual({ ok: true });
    expect(e.data.phase).toBe('intro');
    // same rules as the TV: not while a game is running
    expect(act(a, { type: 'start' }, true)).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
  });

  it('start -> pause -> resume -> next, with the TV host rules (no pause in the lobby, no skip while paused)', () => {
    const a = join('Aoife');
    expect(act(a, { type: 'pause', on: true })).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    expect(act(a, { type: 'next' })).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    expect(act(a, { type: 'start' }, false).ok).toBe(true);
    expect(act(a, { type: 'pause', on: true }).ok).toBe(true);
    expect(e.data.paused).toBeTruthy();
    expect(act(a, { type: 'next' })).toMatchObject({ ok: false, error: { code: 'paused' } });
    expect(act(a, { type: 'pause', on: false }).ok).toBe(true);
    expect(e.data.paused).toBeFalsy();
    expect(act(a, { type: 'next' }).ok).toBe(true);
    expect(e.data.phase).not.toBe('intro');
  });

  it('never shows the captain the answer early: their view is an ordinary phone view', () => {
    const a = join('Aoife');
    join('Bríd');
    act(a, { type: 'start' }, false);
    // past the intro to the first question
    while (e.data.phase !== 'question') {
      t = e.data.deadline!;
      e.tick(t);
    }
    act(a, { type: 'pause', on: true });
    act(a, { type: 'pause', on: false });
    const v = e.view(t, a);
    expect(v.phase).toBe('question');
    expect(v.question?.answer).toBeUndefined();
    expect(v.nextQuestionId).toBeUndefined();
  });

  it('is rate-limited (a burst, then a few a second)', () => {
    const a = join('Aoife');
    const results = Array.from({ length: CAPTAIN_RATE.burst + 3 }, () => cap.act(e, a, { type: 'pause', on: false }, t, true));
    expect(results.slice(0, CAPTAIN_RATE.burst).every((r) => r.ok || r.error.code !== 'rate_limited')).toBe(true);
    expect(results.slice(CAPTAIN_RATE.burst).every((r) => !r.ok && r.error.code === 'rate_limited')).toBe(true);
    t += Math.ceil(1000 / CAPTAIN_RATE.perSecond);
    expect(cap.act(e, a, { type: 'pause', on: false }, t, true).ok).toBe(true);
  });
});

describe('settings from the captain', () => {
  it('room settings apply in the room and the patch is relayed to the TV', () => {
    const a = join('Aoife');
    const r = act(a, { type: 'showSettings', patch: { level: 'teen', voice: false } });
    expect(r).toEqual({ ok: true, relay: { type: 'remote', by: a, action: 'settings', patch: { level: 'teen', voice: false } } });
    expect(e.data.settings).toMatchObject({ level: 'teen', voice: false, pace: 'normal' });
  });

  it('TV-local settings are only relayed (the room keeps nothing of them) and need the TV', () => {
    const a = join('Aoife');
    expect(act(a, { type: 'showSettings', patch: { rounds: 3 } }, true)).toEqual({ ok: true, relay: { type: 'remote', by: a, action: 'settings', patch: { rounds: 3 } } });
    expect(act(a, { type: 'showSettings', patch: { sfx: false } }, false)).toMatchObject({ ok: false, error: { code: 'tv_offline' } });
    // room ones still work without a TV (no relay)
    expect(act(a, { type: 'showSettings', patch: { pace: 'snappy' } }, false)).toEqual({ ok: true });
    expect(e.data.settings.pace).toBe('snappy');
  });

  it('the level, pace and rounds only change between games; pub mode only at the adult level', () => {
    const a = join('Aoife');
    expect(act(a, { type: 'showSettings', patch: { level: 'child' } }).ok).toBe(true);
    expect(act(a, { type: 'showSettings', patch: { pubMode: true } })).toMatchObject({ ok: false, error: { code: 'bad_message' } });
    expect(act(a, { type: 'showSettings', patch: { level: 'adult', pubMode: true } }).ok).toBe(true);
    expect(e.data.settings).toMatchObject({ level: 'adult', pubMode: true });
    act(a, { type: 'start' }, false);
    for (const patch of [{ level: 'teen' }, { pace: 'relaxed' }, { rounds: 2 }] as SettingsPatch[])
      expect(act(a, { type: 'showSettings', patch })).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
    expect(e.data.settings.level).toBe('adult');
    // the voice can change mid-game, as on the TV
    expect(act(a, { type: 'showSettings', patch: { voice: false } }).ok).toBe(true);
  });
});

describe('messages', () => {
  it('parse and validate the captain messages', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'captain', playerId: 'p2' }))).toEqual({ type: 'captain', playerId: 'p2' });
    expect(parseClientMessage(JSON.stringify({ type: 'captain' }))).toBeNull();
    expect(parseClientMessage(JSON.stringify({ type: 'showSettings', patch: { level: 'teen', rounds: 3 } }))).toEqual({ type: 'showSettings', patch: { level: 'teen', rounds: 3 } });
    for (const patch of [{}, { level: 'toddler' }, { rounds: 9 }, { rounds: 2.5 }, { sfx: 'yes' }, { volume: 1 }, { __proto__: 1 }, null, [1]])
      expect(parseClientMessage(JSON.stringify({ type: 'showSettings', patch }))).toBeNull();
    // a TV report keeps only valid TV-local values (a newer TV's extra keys are dropped)
    expect(parseClientMessage(JSON.stringify({ type: 'tvSettings', values: { rounds: 4, sfx: true, music: false, level: 'teen', musicVolume: 0.5, sfxx: 1 }, phoneControl: true }))).toEqual({
      type: 'tvSettings',
      values: { rounds: 4, sfx: true, music: false },
      phoneControl: true,
    });
    expect(parseClientMessage(JSON.stringify({ type: 'tvSettings', values: {} }))).toBeNull();
  });

  it('every show setting has a valid scope, kind and choices', () => {
    for (const d of SHOW_SETTINGS) {
      expect(['room', 'tv']).toContain(d.scope);
      if (d.kind === 'choice') expect(d.choices?.length).toBeGreaterThan(1);
      if (d.kind === 'range') expect(d.max!).toBeGreaterThan(d.min!);
      // the TV has every one under the same key
      expect(Object.keys(DEFAULT_SETTINGS)).toContain(d.key);
    }
  });
});

describe('the TV side of the relay', () => {
  it('reports its TV-local values, and phone control is on by default', () => {
    expect(tvValues(DEFAULT_SETTINGS)).toEqual({ rounds: 6, sfx: true, music: true });
    expect(DEFAULT_SETTINGS.phoneControl).toBe(true);
    expect(parseSettings(JSON.stringify({ phoneControl: false })).phoneControl).toBe(false);
    expect(parseSettings('{"phoneControl":"no"}').phoneControl).toBe(true);
  });

  it('applies a relayed patch with its own rules again', () => {
    const s = { ...DEFAULT_SETTINGS };
    expect(applyRemotePatch(s, { rounds: 3, sfx: false, music: false, level: 'teen' }, true).sort()).toEqual(['level', 'music', 'rounds', 'sfx']);
    expect(s).toMatchObject({ rounds: 3, sfx: false, music: false, level: 'teen' });
    // mid-game: the between-games ones are ignored; bad values and unknown keys too
    expect(applyRemotePatch(s, { rounds: 1, level: 'child', voice: false }, false)).toEqual(['voice']);
    expect(applyRemotePatch(s, { rounds: 99, nope: true, volume: 0 } as never, true)).toEqual([]);
    expect(s).toMatchObject({ rounds: 3, level: 'teen', voice: false, volume: DEFAULT_SETTINGS.volume });
  });
});

// ------------------------------------------------------------------ the phone sheet and the TV badge

const base = (over: Partial<StateMsg> = {}): StateMsg => ({
  type: 'state',
  phase: 'lobby',
  round: null,
  players: [
    { id: 'p1', name: 'Aoife', avatar: 'fox', score: 0, connected: true },
    { id: 'p2', name: 'Bríd', avatar: 'hare', score: 0, connected: true },
    { id: 'p3', name: 'Cathal', avatar: 'seal', score: 0, connected: false },
  ],
  settings: { pubMode: false, voice: true, level: 'adult', pace: 'relaxed' },
  captainId: 'p1',
  phoneControl: true,
  controls: { tv: { rounds: 4, sfx: true, music: true }, tvOnline: true },
  ...over,
});

describe("the captain's controls sheet (phone model)", () => {
  it('only for the captain, and not with phone control off', () => {
    expect(isCaptain(base(), 'p1')).toBe(true);
    expect(controlsFor(base(), 'p2')).toBeNull();
    expect(controlsFor(base({ phoneControl: false }), 'p1')).toBeNull();
    expect(controlsFor(base(), 'p1')).not.toBeNull();
  });

  it('lobby: start and every setting with its value; hand over to the others who are here', () => {
    const c = controlsFor(base(), 'p1')!;
    expect(c.mode).toBe('lobby');
    expect(c.settings.map((s) => [s.key, s.value])).toEqual([
      ['level', 'adult'],
      ['pace', 'relaxed'],
      ['rounds', 4],
      ['pubMode', false],
      ['voice', true],
      ['sfx', true],
      ['music', true],
    ]);
    expect(c.settings.find((s) => s.key === 'level')!.choices!.map((o) => o.label)).toEqual(['Child 5+', 'Teen', 'Adult']);
    expect(c.handTo).toEqual([{ id: 'p2', name: 'Bríd' }]);
  });

  it('no pub mode below adult; TV settings greyed out with no TV', () => {
    const c = controlsFor(base({ settings: { pubMode: false, voice: true, level: 'teen', pace: 'normal' }, controls: { tv: null, tvOnline: false } }), 'p1')!;
    expect(c.settings.some((s) => s.key === 'pubMode')).toBe(false);
    expect(c.settings.filter((s) => s.disabled).map((s) => s.key)).toEqual(['rounds', 'sfx', 'music']);
    expect(c.tvOnline).toBe(false);
  });

  it('in a game: Next and Pause/Resume, no settings; over: play again with settings', () => {
    const g = controlsFor(base({ phase: 'question', paused: { since: 1 } }), 'p1')!;
    expect(g).toMatchObject({ mode: 'game', paused: true, settings: [] });
    expect(controlsFor(base({ phase: 'over' }), 'p1')!.mode).toBe('over');
    expect(controlsFor(base({ phase: 'over' }), 'p1')!.settings.length).toBeGreaterThan(0);
  });
});

describe('the TV: captain badge and settings', () => {
  const ctx = (o: Partial<RenderCtx> = {}): RenderCtx => ({ role: 'host', joinUrl: 'http://x/play', now: t, line: null, buzzing: [], settings: DEFAULT_SETTINGS, ...o });
  it('puts the badge on the captain podium only', () => {
    const html = renderScreen(base(), ctx());
    expect(html.match(/cap-badge/g)).toHaveLength(1);
    expect(html).toMatch(/class="podium [^"]*captain[^"]*" data-player="p1"/);
    expect(renderScreen(base({ captainId: undefined }), ctx())).not.toContain('cap-badge');
  });

  it('settings: the phone-control switch (on by default) and a captain picker of the players here', () => {
    const html = renderScreen(base(), ctx({ settingsOpen: true }));
    expect(html).toMatch(/<input type="checkbox" name="phoneControl" checked>/);
    expect(html).toContain('name="captain" value="p1" checked');
    expect(html).toContain('name="captain" value="p2"');
    expect(html).not.toContain('value="p3"');
    const off = renderScreen(base(), ctx({ settingsOpen: true, settings: { ...DEFAULT_SETTINGS, phoneControl: false } }));
    expect(off).toMatch(/<input type="checkbox" name="phoneControl">/);
  });
});
