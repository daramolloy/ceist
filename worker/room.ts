// Room Durable Object: one per room code. Holds the authoritative Engine, persists it to
// the object's SQLite-backed storage after every change (a pause too, so it survives a restart:
// a paused engine has no wake time, so only the idle-expiry alarm is set), drives timers with an alarm,
// and expires the room (wipes all storage) after 2 hours without client activity.
import { DurableObject } from 'cloudflare:workers';
import type { Question } from '../src/shared/content';
import { parseClientMessage, parsePing, type ErrorCode, type Role, type ServerMessage } from '../src/shared/protocol';
import { Engine, type EngineData } from './engine';
import { Captaincy, isCaptainAction, type CaptainData } from './captain';
import type { Env } from './index';
import { TokenBucket } from './rate';
import questionsJson from './generated/questions.json';

const QUESTIONS = questionsJson as Question[];

export const IDLE_MS = 2 * 60 * 60 * 1000;

const MAX_SOCKETS = 40;
/** Per socket: bursts of 15 frames, 8 a second sustained. */
const RATE = { burst: 15, perSecond: 8 };
/** Close a socket after this many rate-limited frames. */
const MAX_DROPPED = 200;

interface Meta {
  hostToken: string;
  createdAt: number;
  lastActive: number;
  code: string;
}

interface Attachment {
  role: Role;
  playerId?: string;
}

export class Room extends DurableObject<Env> {
  private meta: Meta | null = null;
  private engine: Engine | null = null;
  /** The captain (phone host controls, worker/captain.ts), saved as 'captain' next to the engine. */
  private captain = Captaincy.restore(null);
  /** A host socket being closed (not counted as a connected TV). */
  private closing: WebSocket | null = null;
  private buckets = new WeakMap<WebSocket, { bucket: TokenBucket; dropped: number; warnedAt: number }>();
  private ticker: ReturnType<typeof setInterval> | null = null;

  /** 2 h, or ROOM_IDLE_MS (tests). */
  private get idleMs() {
    const v = Number(this.env.ROOM_IDLE_MS);
    return Number.isFinite(v) && v > 0 ? v : IDLE_MS;
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.meta = (await ctx.storage.get<Meta>('meta')) ?? null;
      const data = await ctx.storage.get<EngineData>('engine');
      if (data) this.engine = Engine.restore(data, QUESTIONS);
      this.captain = Captaincy.restore(await ctx.storage.get<CaptainData>('captain'));
    });
  }

  // ------------------------------------------------------------------ HTTP

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();
    if (url.pathname.endsWith('/init') && request.method === 'POST') {
      if (this.meta && now - this.meta.lastActive < this.idleMs) return new Response('taken', { status: 409 });
      const code = url.pathname.split('/')[1] ?? '';
      await this.ctx.storage.deleteAll();
      this.meta = { hostToken: crypto.randomUUID().replace(/-/g, ''), createdAt: now, lastActive: now, code };
      const scale = Number(this.env.TIMING_SCALE ?? '1');
      this.engine = Engine.create(QUESTIONS, { now, timingScale: Number.isFinite(scale) && scale > 0 ? scale : 1 });
      this.captain = Captaincy.restore(null);
      await this.save();
      await this.schedule();
      return Response.json({ hostToken: this.meta.hostToken });
    }

    if (url.pathname.endsWith('/exists')) {
      const live = !!this.meta && now - this.meta.lastActive < this.idleMs;
      return Response.json({ exists: live }, { status: live ? 200 : 404, headers: { 'cache-control': 'no-store' } });
    }

    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
    if (!this.meta || !this.engine || now - this.meta.lastActive >= this.idleMs) return Response.json({ error: 'no_room' }, { status: 404 });
    const role = url.searchParams.get('role') as Role | null;
    if (role !== 'host' && role !== 'play' && role !== 'watch') return Response.json({ error: 'bad role' }, { status: 400 });
    if (role === 'host' && url.searchParams.get('hostToken') !== this.meta.hostToken)
      return Response.json({ error: 'not_host' }, { status: 403 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return Response.json({ error: 'room busy' }, { status: 429 });

    const pair = new WebSocketPair();
    const ws = pair[1];
    this.ctx.acceptWebSocket(ws, [role]);
    ws.serializeAttachment({ role } satisfies Attachment);
    this.meta.lastActive = now;
    await this.ctx.storage.put('meta', this.meta);
    await this.schedule();
    this.sendState(ws, now);
    this.ensureTicker();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // ------------------------------------------------------------------ sockets

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const now = Date.now();
    if (!this.engine || !this.meta) return ws.close(4004, 'room expired');
    if (!this.allow(ws, now)) return;
    // the debug overlay's round-trip probe: answered at once, the game never sees it
    const ping = typeof raw === 'string' ? parsePing(raw) : null;
    if (ping) return this.send(ws, { type: 'pong', t: ping.t, now });
    const msg = typeof raw === 'string' ? parseClientMessage(raw) : null;
    if (!msg) return this.err(ws, 'bad_message', 'Could not read that message.');
    const att = ws.deserializeAttachment() as Attachment;
    this.meta.lastActive = now;
    // fire any timer that is due before acting on the message (alarms can run a little late)
    const ticked = this.engine.tick(now);

    if (msg.type === 'join' || msg.type === 'rejoin') {
      if (att.role !== 'play') return this.err(ws, 'bad_message', 'Only phones join.');
      if (att.playerId) return this.err(ws, 'already_joined', 'You are already in.');
      const r = msg.type === 'join' ? this.engine.join(msg.name, msg.avatar, now, msg.character) : this.engine.rejoin(msg.playerId, msg.token, now);
      if (!r.ok) {
        this.err(ws, r.error.code, r.error.msg);
        if (ticked) await this.changed(now);
        return;
      }
      // a rejoin replaces any older socket for the same seat
      for (const other of this.ctx.getWebSockets('play')) {
        if (other !== ws && (other.deserializeAttachment() as Attachment).playerId === r.playerId) {
          other.serializeAttachment({ role: 'play' } satisfies Attachment);
          other.close(4001, 'replaced by a newer connection');
        }
      }
      ws.serializeAttachment({ role: 'play', playerId: r.playerId } satisfies Attachment);
      this.send(ws, { type: 'welcome', playerId: r.playerId, token: r.token, code: this.meta.code, role: 'play' });
      return this.changed(now);
    }

    // the captain (worker/captain.ts): the TV's own captain pick and settings report, and a joined
    // phone's host controls (a phone that has not joined still gets not_host from the engine)
    if (msg.type === 'tvSettings' || (msg.type === 'captain' && att.role === 'host')) {
      if (att.role !== 'host') return this.err(ws, 'not_host', 'Only the host screen can do that.');
      if (msg.type === 'tvSettings') this.captain.tvReport(msg.values, msg.phoneControl);
      else {
        const r = this.captain.hostPick(this.engine.data.players, msg.playerId);
        if (!r.ok) return this.err(ws, r.error.code, r.error.msg);
      }
      return this.changed(now);
    }
    if (att.role === 'play' && att.playerId && isCaptainAction(msg)) {
      const r = this.captain.act(this.engine, att.playerId, msg, now, this.tvOnline());
      if (!r.ok) {
        this.err(ws, r.error.code, r.error.msg);
        if (ticked) await this.changed(now);
        return;
      }
      if (r.relay) for (const tv of this.ctx.getWebSockets('host')) this.send(tv, r.relay);
      return this.changed(now);
    }
    if (msg.type === 'captain' || msg.type === 'showSettings') return this.err(ws, 'not_joined', 'Join the game first.');

    const actor =
      att.role === 'host'
        ? ({ role: 'host' } as const)
        : att.role === 'play' && att.playerId
          ? ({ role: 'play', playerId: att.playerId } as const)
          : ({ role: 'watch' } as const);
    const r = this.engine.apply(actor, msg, now);
    if (!r.ok) this.err(ws, r.error.code, r.error.msg);
    else for (const ev of r.events ?? []) this.broadcastRaw(ev);
    // a phone that left is a spectator now (it can join again)
    if (r.ok && msg.type === 'leave') ws.serializeAttachment({ role: 'play' } satisfies Attachment);
    // buzzes and refused messages change nothing worth saving (unless a timer just fired)
    if (r.ok && msg.type !== 'buzz') await this.changed(now);
    else if (ticked) await this.changed(now);
  }

  async webSocketClose(ws: WebSocket) {
    await this.dropped(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.dropped(ws);
  }

  private async dropped(ws: WebSocket) {
    const att = ws.deserializeAttachment() as Attachment | null;
    // the TV going away: the captain's sheet says so (its TV settings and start wait for it)
    if (this.engine && att?.role === 'host') {
      this.closing = ws;
      for (const o of this.ctx.getWebSockets('play')) if (this.captain.is((o.deserializeAttachment() as Attachment).playerId)) this.sendState(o, Date.now());
      this.closing = null;
      return;
    }
    if (!this.engine || !att?.playerId) return;
    const still = this.ctx
      .getWebSockets('play')
      .some((o) => o !== ws && o.readyState === WebSocket.OPEN && (o.deserializeAttachment() as Attachment).playerId === att.playerId);
    if (still) return;
    const now = Date.now();
    this.engine.setConnected(att.playerId, false, now);
    await this.changed(now);
  }

  // ------------------------------------------------------------------ time

  async alarm() {
    const now = Date.now();
    if (!this.meta) return;
    if (now - this.meta.lastActive >= this.idleMs) return this.expire();
    const ticked = !!this.engine?.tick(now);
    // a dropped captain's grace running out passes the captaincy on
    const passed = !!this.engine && this.captain.sync(this.engine.data.players, now);
    if (ticked || passed) await this.changed(now);
    else await this.schedule();
  }

  private async expire() {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(4000, 'room expired');
      } catch {
        /* already closed */
      }
    }
    this.stopTicker();
    this.meta = null;
    this.engine = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private async schedule() {
    if (!this.meta) return;
    const wake = Math.min(this.engine?.nextWake() ?? Infinity, this.captain.nextWake(Date.now()) ?? Infinity);
    const expiry = this.meta.lastActive + this.idleMs;
    await this.ctx.storage.setAlarm(Math.min(wake, expiry));
  }

  /** The clock to tick down to: none while paused (the screens freeze theirs at state.paused.since). */
  private tickDeadline(): number | null {
    const d = this.engine?.data;
    return d && !d.paused ? d.deadline : null;
  }

  private ensureTicker() {
    const deadline = this.tickDeadline();
    if (deadline == null || this.ctx.getWebSockets().length === 0) return this.stopTicker();
    if (this.ticker) return;
    this.ticker = setInterval(() => {
      const d = this.tickDeadline();
      if (d == null || this.ctx.getWebSockets().length === 0) return this.stopTicker();
      this.broadcastRaw({ type: 'tick', msLeft: Math.max(0, d - Date.now()) });
    }, 1000);
  }

  private stopTicker() {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }

  // ------------------------------------------------------------------ helpers

  private async save() {
    await this.ctx.storage.put({ meta: this.meta, engine: this.engine!.data, captain: this.captain.data });
  }

  /** A host screen is connected (the captain's start and TV-local settings go to it). */
  private tvOnline(): boolean {
    return this.ctx.getWebSockets('host').some((w) => w !== this.closing && w.readyState === WebSocket.OPEN);
  }

  private async changed(now: number) {
    if (!this.engine || !this.meta) return;
    this.captain.sync(this.engine.data.players, now);
    await this.save();
    await this.schedule();
    for (const ws of this.ctx.getWebSockets()) this.sendState(ws, now);
    this.ensureTicker();
  }

  private sendState(ws: WebSocket, now: number) {
    if (!this.engine || !this.meta) return;
    const att = ws.deserializeAttachment() as Attachment;
    const state = this.engine.view(now, att.role === 'play' ? att.playerId : undefined, att.role === 'host');
    state.code = this.meta.code;
    const cap = this.captain.data;
    if (cap.id) state.captainId = cap.id;
    state.phoneControl = cap.phoneControl;
    // the captain's phone alone hears the TV's local settings (no question data: those stay in the engine's view)
    if (att.role === 'play' && this.captain.is(att.playerId)) state.controls = { tv: cap.tv ? { ...cap.tv } : null, tvOnline: this.tvOnline() };
    this.send(ws, state);
  }

  private broadcastRaw(msg: ServerMessage) {
    const s = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(s);
      } catch {
        /* closing */
      }
    }
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* closing */
    }
  }

  private err(ws: WebSocket, code: ErrorCode, msg: string) {
    this.send(ws, { type: 'error', code, msg });
  }

  /** Per-socket rate limit. Drops the frame (and says so at most once a second) when over. */
  private allow(ws: WebSocket, now: number): boolean {
    let s = this.buckets.get(ws);
    if (!s) this.buckets.set(ws, (s = { bucket: new TokenBucket(RATE.burst, RATE.perSecond, now), dropped: 0, warnedAt: 0 }));
    if (s.bucket.take(now)) return true;
    s.dropped++;
    if (s.dropped > MAX_DROPPED) {
      ws.close(4008, 'too many messages');
      return false;
    }
    if (now - s.warnedAt > 1000) {
      s.warnedAt = now;
      this.err(ws, 'rate_limited', 'Easy there! Too many taps.');
    }
    return false;
  }
}
