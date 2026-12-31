// End-to-end over real WebSockets: wrangler dev (local workerd + Durable Objects) on port 5311,
// timers scaled down 50x, rooms expire after 10 s idle, a host screen, a spectator and 3 simulated phones play a full game.
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Question } from '../src/shared/content';
import { wsPath, type ClientMessage, type CreateRoomResponse, type ServerMessage, type StateMsg } from '../src/shared/protocol';

const PORT = 5311;
const BASE = `http://127.0.0.1:${PORT}`;
const WS_BASE = `ws://127.0.0.1:${PORT}`;
let wrangler: ChildProcess;
let answers: Map<string, number>;

class Client {
  ws: WebSocket;
  msgs: ServerMessage[] = [];
  state: StateMsg | null = null;
  playerId: string | null = null;
  token: string | null = null;
  closed: { code: number } | null = null;
  private waiters: (() => void)[] = [];
  onState?: (s: StateMsg, c: Client) => void;

  constructor(path: string) {
    this.ws = new WebSocket(WS_BASE + path);
    this.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data)) as ServerMessage;
      this.msgs.push(m);
      if (m.type === 'state') {
        this.state = m;
        this.onState?.(m, this);
      }
      if (m.type === 'welcome') {
        this.playerId = m.playerId;
        this.token = m.token;
      }
      this.waiters.forEach((w) => w());
    });
    this.ws.addEventListener('close', (ev) => {
      this.closed = { code: ev.code };
      this.waiters.forEach((w) => w());
    });
    this.ws.addEventListener('error', () => {
      this.closed ??= { code: -1 };
      this.waiters.forEach((w) => w());
    });
  }

  open() {
    return new Promise<void>((res, rej) => {
      if (this.ws.readyState === WebSocket.OPEN) return res();
      this.ws.addEventListener('open', () => res(), { once: true });
      this.ws.addEventListener('error', () => rej(new Error('ws error')), { once: true });
    });
  }

  send(m: ClientMessage) {
    this.ws.send(JSON.stringify(m));
  }

  waitFor(pred: () => boolean, ms = 20_000, what = 'condition') {
    return new Promise<void>((res, rej) => {
      if (pred()) return res();
      const timer = setTimeout(() => rej(new Error(`timed out waiting for ${what}; last state ${JSON.stringify(this.state)?.slice(0, 300)}`)), ms);
      const w = () => {
        if (pred()) {
          clearTimeout(timer);
          this.waiters = this.waiters.filter((x) => x !== w);
          res();
        }
      };
      this.waiters.push(w);
    });
  }

  close() {
    this.ws.close();
  }
}

async function createRoom(): Promise<CreateRoomResponse> {
  const r = await fetch(`${BASE}/api/rooms`, { method: 'POST' });
  expect(r.status).toBe(200);
  return (await r.json()) as CreateRoomResponse;
}

/** A phone bot: `skill` 'right' always answers correctly, 'wrong' always wrong, 'idle' never answers. */
function bot(c: Client, skill: 'right' | 'wrong' | 'idle') {
  let lastQ = '';
  let lastSteal = '';
  c.onState = (s) => {
    const me = c.playerId;
    if (!me) return;
    if (s.phase === 'question' && s.question && s.you?.choice == null && skill !== 'idle') {
      const mine = s.round?.kind !== 'bomb' || s.bomb?.holderId === me;
      const key = s.question.id + ':' + (s.bomb?.holderId ?? '');
      if (mine && key !== lastQ) {
        lastQ = key;
        const right = answers.get(s.question.id)!;
        c.send({ type: 'answer', questionId: s.question.id, choice: (skill === 'right' ? right : (right + 1) % 4) as 0 | 1 | 2 | 3 });
      }
    }
    if (s.phase === 'steal' && s.stealerId === me && lastSteal !== s.results?.questionId) {
      lastSteal = s.results?.questionId ?? '';
      const target = s.players.filter((p) => p.id !== me && p.score > 0).sort((a, b) => b.score - a.score)[0];
      if (target) c.send({ type: 'steal', targetId: target.id });
    }
    if (s.phase === 'pass' && s.bomb?.holderId === me) {
      const target = s.players.find((p) => p.id !== me)!;
      c.send({ type: 'pass', targetId: target.id });
    }
  };
}

beforeAll(async () => {
  execFileSync('node', ['scripts/build-questions.mjs']);
  answers = new Map((JSON.parse(readFileSync('worker/generated/questions.json', 'utf8')) as Question[]).map((q) => [q.id, q.answer]));
  mkdirSync('dist', { recursive: true });
  wrangler = spawn(
    'npx',
    ['wrangler', 'dev', '--local', '--port', String(PORT), '--ip', '127.0.0.1', '--var', 'TIMING_SCALE:0.02', '--var', 'ROOM_IDLE_MS:10000', '--persist-to', '.wrangler/test-state', '--show-interactive-dev-session=false'],
    { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  let log = '';
  await new Promise<void>((res, rej) => {
    const timer = setTimeout(() => rej(new Error('wrangler dev did not start:\n' + log)), 80_000);
    const onData = (b: Buffer) => {
      log += b.toString();
      if (/Ready on/i.test(log)) {
        clearTimeout(timer);
        res();
      }
    };
    wrangler.stdout!.on('data', onData);
    wrangler.stderr!.on('data', onData);
    wrangler.on('exit', (code) => rej(new Error(`wrangler exited ${code}:\n${log}`)));
  });
  // wait until the API answers
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/api/nope`);
      if (r.status === 404) break;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
});

afterAll(() => {
  if (wrangler?.pid) {
    try {
      process.kill(-wrangler.pid, 'SIGTERM'); // the whole process group (npx -> wrangler -> workerd)
    } catch {
      wrangler.kill('SIGTERM');
    }
  }
});

describe('rooms over WebSockets (wrangler dev)', () => {
  it('rejects unknown rooms and a wrong host token', async () => {
    const ghost = new Client(wsPath('ZZZZ', 'play'));
    await ghost.waitFor(() => !!ghost.closed, 10_000, 'ghost close');
    const { code } = await createRoom();
    const fake = new Client(wsPath(code, 'host', 'not-the-token'));
    await fake.waitFor(() => !!fake.closed, 10_000, 'fake host close');
    const phone = new Client(wsPath(code, 'play'));
    await phone.open();
    phone.send({ type: 'start' });
    await phone.waitFor(() => phone.msgs.some((m) => m.type === 'error' && m.code === 'not_host'), 5000, 'not_host');
    phone.close();
  });

  it('three phones play a full six-round game, with a drop-out and rejoin', async () => {
    const { code, hostToken } = await createRoom();
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const host = new Client(wsPath(code, 'host', hostToken));
    const watch = new Client(wsPath(code, 'watch'));
    await Promise.all([host.open(), watch.open()]);
    await host.waitFor(() => host.state?.phase === 'lobby', 5000, 'lobby');
    expect(host.state!.code).toBe(code);

    const phones = ['Aoife', 'Bríd', 'Cathal'].map(() => new Client(wsPath(code, 'play')));
    await Promise.all(phones.map((p) => p.open()));
    phones.forEach((p, i) => p.send({ type: 'join', name: ['Aoife', 'Bríd', 'Cathal'][i], avatar: ['hare', 'fox', 'seal'][i] }));
    await Promise.all(phones.map((p) => p.waitFor(() => !!p.playerId, 5000, 'welcome')));
    await host.waitFor(() => host.state?.players.length === 3, 5000, '3 players');
    expect(host.state!.players.map((p) => p.name).sort()).toEqual(['Aoife', 'Bríd', 'Cathal']);
    const [aoife, brid, cathal] = phones;
    bot(aoife, 'right');
    bot(brid, 'wrong');
    bot(cathal, 'right');

    // buzz reaches every screen
    aoife.send({ type: 'buzz' });
    await host.waitFor(() => host.msgs.some((m) => m.type === 'buzz' && m.playerId === aoife.playerId), 5000, 'buzz');

    const kinds = new Set<string>();
    host.onState = (s) => s.round && kinds.add(s.round.kind);
    host.send({ type: 'start' });
    await host.waitFor(() => host.state?.phase === 'question', 10_000, 'first question');
    // while a question is live no phone is told the answer
    const live = () => aoife.msgs.filter((m): m is StateMsg => m.type === 'state' && m.phase === 'question');
    await aoife.waitFor(() => live().length > 0, 5000, 'phone question');
    expect(live().every((m) => m.question && m.question.answer === undefined)).toBe(true);

    // Cathal's phone drops out during round 1 and comes back with the token.
    const { playerId: cid, token: ctok } = cathal;
    cathal.onState = undefined;
    cathal.close();
    await host.waitFor(() => host.state!.players.find((p) => p.id === cid)?.connected === false, 10_000, 'disconnected');
    const back = new Client(wsPath(code, 'play'));
    await back.open();
    back.send({ type: 'rejoin', playerId: cid!, token: ctok! });
    await back.waitFor(() => back.playerId === cid, 5000, 'rejoin welcome');
    bot(back, 'right');
    await host.waitFor(() => host.state!.players.find((p) => p.id === cid)?.connected === true, 5000, 'reconnected');

    await host.waitFor(() => host.state?.phase === 'over', 90_000, 'game over');
    expect([...kinds]).toEqual(['fastest', 'steal', 'bomb', 'countdown', 'picture', 'final']);

    const final = host.state!;
    const standings = final.results!.standings!;
    expect(standings).toHaveLength(3);
    const scoreOf = (id: string) => final.players.find((p) => p.id === id)!.score;
    // the always-wrong player cannot beat either always-right player
    expect(scoreOf(brid.playerId!)).toBeLessThan(Math.max(scoreOf(aoife.playerId!), scoreOf(cid!)));
    expect(scoreOf(aoife.playerId!)).toBeGreaterThan(0);
    // every screen agrees on the result
    await watch.waitFor(() => watch.state?.phase === 'over', 5000, 'watch over');
    await aoife.waitFor(() => aoife.state?.phase === 'over', 5000, 'phone over');
    expect(watch.state!.players).toEqual(final.players);
    expect(aoife.state!.players).toEqual(final.players);
    expect(host.msgs.some((m) => m.type === 'error')).toBe(false);
    [host, watch, aoife, brid, back].forEach((c) => c.close());
  }, 120_000);

  it('the captain: first to join, runs the show from the phone, settings relayed to the TV, others refused', async () => {
    const { code, hostToken } = await createRoom();
    const host = new Client(wsPath(code, 'host', hostToken));
    await host.open();
    // the TV reports its own settings, as the host screen does on connect
    host.send({ type: 'tvSettings', values: { rounds: 5, sfx: true }, phoneControl: true });
    const [cap, other] = [new Client(wsPath(code, 'play')), new Client(wsPath(code, 'play'))];
    await Promise.all([cap.open(), other.open()]);
    cap.send({ type: 'join', name: 'Aoife', avatar: 'hare' });
    await cap.waitFor(() => !!cap.playerId, 5000, 'welcome');
    other.send({ type: 'join', name: 'Bríd', avatar: 'fox' });
    await other.waitFor(() => !!other.playerId, 5000, 'welcome');
    await other.waitFor(() => other.state?.captainId === cap.playerId, 5000, 'captain id');
    expect(host.state?.captainId).toBe(cap.playerId);
    // only the captain's phone gets the controls (the TV's local values, and that the TV is there)
    await cap.waitFor(() => !!cap.state?.controls, 5000, 'controls');
    expect(cap.state!.controls).toEqual({ tv: { rounds: 5, sfx: true }, tvOnline: true });
    expect(other.state!.controls).toBeUndefined();
    expect(host.state!.controls).toBeUndefined();

    // a non-captain is refused
    other.send({ type: 'start' });
    other.send({ type: 'showSettings', patch: { level: 'child' } });
    await other.waitFor(() => other.msgs.filter((m) => m.type === 'error' && m.code === 'not_captain').length === 2, 5000, 'not_captain');

    // settings: the room applies the level; the TV is sent the patch and reports its rounds back
    cap.send({ type: 'showSettings', patch: { level: 'teen', rounds: 3 } });
    await host.waitFor(() => host.msgs.some((m) => m.type === 'remote' && m.action === 'settings'), 5000, 'remote settings');
    const rs = host.msgs.find((m) => m.type === 'remote' && m.action === 'settings');
    expect(rs).toEqual({ type: 'remote', by: cap.playerId, action: 'settings', patch: { level: 'teen', rounds: 3 } });
    await host.waitFor(() => host.state?.settings?.level === 'teen', 5000, 'level teen');
    host.send({ type: 'tvSettings', values: { rounds: 3, sfx: true }, phoneControl: true });
    await cap.waitFor(() => cap.state?.controls?.tv?.rounds === 3, 5000, 'rounds reported');
    // no phone ever hears the relay
    expect([...cap.msgs, ...other.msgs].some((m) => m.type === 'remote')).toBe(false);

    // start: the TV is asked (it runs its titles), then starts the room as usual
    cap.send({ type: 'start' });
    await host.waitFor(() => host.msgs.some((m) => m.type === 'remote' && m.action === 'start'), 5000, 'remote start');
    host.send({ type: 'start' });
    await cap.waitFor(() => cap.state?.phase === 'intro' || cap.state?.phase === 'question', 5000, 'started');
    // pause and resume from the phone; Next is refused while paused
    cap.send({ type: 'pause', on: true });
    await host.waitFor(() => !!host.state?.paused, 5000, 'paused');
    cap.send({ type: 'next' });
    await cap.waitFor(() => cap.msgs.some((m) => m.type === 'error' && m.code === 'paused'), 5000, 'next refused while paused');
    cap.send({ type: 'pause', on: false });
    await host.waitFor(() => !host.state?.paused, 5000, 'resumed');
    const before = `${host.state!.phase}|${host.state!.round?.questionNumber}`;
    cap.send({ type: 'next' });
    await host.waitFor(() => `${host.state!.phase}|${host.state!.round?.questionNumber}` !== before, 5000, 'skipped');
    // the captain's phone never had a live question's answer
    expect(cap.msgs.filter((m): m is StateMsg => m.type === 'state' && m.phase === 'question').every((m) => m.question?.answer === undefined && !m.nextQuestionId)).toBe(true);

    // hand over, then the TV takes it back and turns phone control off
    cap.send({ type: 'captain', playerId: other.playerId! });
    await host.waitFor(() => host.state?.captainId === other.playerId, 5000, 'handed over');
    host.send({ type: 'captain', playerId: cap.playerId! });
    await host.waitFor(() => host.state?.captainId === cap.playerId, 5000, 'TV override');
    host.send({ type: 'tvSettings', values: { rounds: 3, sfx: true }, phoneControl: false });
    await cap.waitFor(() => cap.state?.phoneControl === false, 5000, 'phone control off');
    cap.send({ type: 'pause', on: true });
    await cap.waitFor(() => cap.msgs.some((m) => m.type === 'error' && m.code === 'controls_off'), 5000, 'controls_off');
    // only the host screen may send its settings report
    other.send({ type: 'tvSettings', values: {}, phoneControl: true });
    await other.waitFor(() => other.msgs.some((m) => m.type === 'error' && m.code === 'not_host'), 5000, 'tvSettings not_host');
    // the TV going away: the captain's sheet hears it
    host.close();
    await cap.waitFor(() => cap.state?.controls?.tvOnline === false, 5000, 'tv offline');
    [cap, other].forEach((c) => c.close());
  }, 60_000);

  it('rate-limits a phone that floods the room', async () => {
    const { code } = await createRoom();
    const p = new Client(wsPath(code, 'play'));
    await p.open();
    p.send({ type: 'join', name: 'Spammer', avatar: 'spud' });
    await p.waitFor(() => !!p.playerId, 5000, 'welcome');
    for (let i = 0; i < 60; i++) p.send({ type: 'buzz' });
    await p.waitFor(() => p.msgs.some((m) => m.type === 'error' && m.code === 'rate_limited'), 5000, 'rate_limited');
    p.close();
  });

  it('expires an idle room: sockets closed, storage gone', async () => {
    const { code } = await createRoom();
    const p = new Client(wsPath(code, 'play'));
    await p.open();
    p.send({ type: 'join', name: 'Dozy', avatar: 'teapot' });
    await p.waitFor(() => !!p.playerId, 5000, 'welcome');
    expect((await fetch(`${BASE}/api/rooms/${code}`)).status).toBe(200);
    await p.waitFor(() => !!p.closed, 20_000, 'expiry close');
    expect(p.closed!.code).toBe(4000);
    expect((await fetch(`${BASE}/api/rooms/${code}`)).status).toBe(404);
    const again = new Client(wsPath(code, 'play'));
    await again.waitFor(() => !!again.closed, 10_000, 'refused');
    expect(again.playerId).toBeNull();
  }, 40_000);
});
