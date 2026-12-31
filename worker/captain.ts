// The captain: phone host controls (docs/host-screen.md, "Phone host controls"). Pure, like the
// engine: the clock is passed in and all lasting state is `data` (plain JSON, saved by the Room next
// to the engine). The first player to join is the captain; they can hand it on; a captain gone for
// more than CAPTAIN_GRACE_MS passes it to the next connected player; the TV can pick the captain and
// can turn phone control off. Every captain action is checked here (only the captain, phone control
// on, rate-limited) and then runs through the engine as the host's own action, so the phase rules are
// the TV's. Nothing here ever puts question text or answers in front of the captain: their state is
// an ordinary phone's view, and what goes to the TV (RemoteMsg) never comes back to a phone.
import {
  CAPTAIN_GRACE_MS,
  showSetting,
  type ClientMessage,
  type ErrorCode,
  type RemoteMsg,
  type SettingsMsg,
  type SettingsPatch,
} from '../src/shared/protocol';
import type { Engine } from './engine';
import { TokenBucket } from './rate';

export interface CaptainData {
  /** The captain's player id (null: nobody yet). */
  id: string | null;
  /** When the captain's phone dropped out (null while connected). */
  lostAt: number | null;
  /** "Phones can control the show" on the TV (on by default; the TV reports it). */
  phoneControl: boolean;
  /** The TV's last reported TV-local settings (null before it reports). */
  tv: SettingsPatch | null;
}

/** Captain actions: bursts of 10, 3 a second sustained (on top of the per-socket limit). */
export const CAPTAIN_RATE = { burst: 10, perSecond: 3 };

/** The captain may send these (the host-control messages a phone can send). */
export const CAPTAIN_ACTIONS = ['start', 'next', 'pause', 'showSettings', 'captain'] as const;
export type CaptainAction = (typeof CAPTAIN_ACTIONS)[number];
export const isCaptainAction = (m: ClientMessage): m is Extract<ClientMessage, { type: CaptainAction }> =>
  (CAPTAIN_ACTIONS as readonly string[]).includes(m.type);

export type CaptainResult =
  | { ok: true; /** To send to the host screen(s). */ relay?: RemoteMsg }
  | { ok: false; error: { code: ErrorCode; msg: string } };

const fail = (code: ErrorCode, msg: string) => ({ ok: false as const, error: { code, msg } });

interface Seat { id: string; connected: boolean }

export class Captaincy {
  /** Per captain id; not saved (a restart gives a fresh bucket). */
  private buckets = new Map<string, TokenBucket>();

  constructor(public data: CaptainData) {}

  static fresh(): CaptainData {
    return { id: null, lostAt: null, phoneControl: true, tv: null };
  }

  static restore(data: CaptainData | undefined | null): Captaincy {
    return new Captaincy({ ...Captaincy.fresh(), ...(data ?? {}) });
  }

  is(playerId: string | undefined): boolean {
    return !!playerId && this.data.id === playerId;
  }

  /**
   * When a dropped captain's grace runs out (null: nothing to wait for, or it already ran out with
   * nobody connected to take over: the next join or reconnect passes it on).
   */
  nextWake(now: number): number | null {
    const at = this.data.lostAt != null ? this.data.lostAt + CAPTAIN_GRACE_MS : null;
    return at != null && at > now ? at : null;
  }

  /**
   * Keep the captaincy right after anything changed (join, leave, a drop-out, a timer): nobody or a
   * player who left -> the first connected player (join order); the captain dropped out -> start the
   * grace clock; back in time -> stop it; out longer than the grace -> the next connected player after
   * them (wrapping round). With nobody connected the captaincy waits. Returns true when it changed.
   */
  sync(players: readonly Seat[], now: number): boolean {
    const d = this.data;
    const before = `${d.id}|${d.lostAt}`;
    const cap = players.find((p) => p.id === d.id);
    if (!cap) {
      d.id = players.find((p) => p.connected)?.id ?? null;
      d.lostAt = null;
    } else if (cap.connected) {
      d.lostAt = null;
    } else if (d.lostAt == null) {
      d.lostAt = now;
    } else if (now - d.lostAt >= CAPTAIN_GRACE_MS) {
      const i = players.indexOf(cap);
      const next = [...players.slice(i + 1), ...players.slice(0, i)].find((p) => p.connected);
      if (next) {
        d.id = next.id;
        d.lostAt = null;
      }
    }
    return `${d.id}|${d.lostAt}` !== before;
  }

  /** The TV picks the captain (an override: always allowed, phone control on or off). */
  hostPick(players: readonly Seat[], playerId: string): CaptainResult {
    const p = players.find((x) => x.id === playerId);
    if (!p || !p.connected) return fail('bad_target', 'Pick someone who is here.');
    this.data.id = p.id;
    this.data.lostAt = null;
    return { ok: true };
  }

  /** The TV's report of its own settings and the phone-control switch. */
  tvReport(values: SettingsPatch, phoneControl: boolean) {
    this.data.tv = { ...values };
    this.data.phoneControl = phoneControl;
  }

  /** Token bucket per captain: false when they are tapping too fast. */
  private allow(playerId: string, now: number): boolean {
    let b = this.buckets.get(playerId);
    if (!b) this.buckets.set(playerId, (b = new TokenBucket(CAPTAIN_RATE.burst, CAPTAIN_RATE.perSecond, now)));
    return b.take(now);
  }

  /**
   * A host-control message from a phone. Checks it is the captain's, phone control is on and they
   * are not flooding, then: start goes to the TV (its opening titles and seen list) or, with no TV,
   * straight to the engine; next and pause run in the engine as the host's own; showSettings applies
   * the room-scope keys in the engine and relays the patch to the TV; captain hands it on.
   */
  act(engine: Engine, playerId: string, msg: Extract<ClientMessage, { type: CaptainAction }>, now: number, tvOnline: boolean): CaptainResult {
    const d = engine.data;
    if (!this.is(playerId)) return fail('not_captain', 'Only the captain can do that.');
    if (!this.data.phoneControl) return fail('controls_off', 'The TV has phone control turned off.');
    if (!this.allow(playerId, now)) return fail('rate_limited', 'Easy there, captain! One at a time.');
    switch (msg.type) {
      case 'captain': {
        const to = d.players.find((p) => p.id === msg.playerId);
        if (!to || to.id === playerId || !to.connected) return fail('bad_target', 'Pick someone who is here.');
        this.data.id = to.id;
        this.data.lostAt = null;
        return { ok: true };
      }
      case 'start': {
        // the same checks as the engine's start, before asking the TV to run its titles
        if (d.phase !== 'lobby' && d.phase !== 'over') return fail('wrong_phase', 'The game is already running.');
        if (d.players.length === 0) return fail('not_enough_players', 'Wait for someone to join.');
        if (tvOnline) return { ok: true, relay: { type: 'remote', by: playerId, action: 'start' } };
        return engine.apply({ role: 'host' }, { type: 'start' }, now);
      }
      case 'next':
        return engine.apply({ role: 'host' }, { type: 'next' }, now);
      case 'pause':
        return engine.apply({ role: 'host' }, { type: 'pause', on: msg.on }, now);
      case 'showSettings':
        return this.settings(engine, playerId, msg.patch, now, tvOnline);
    }
  }

  private settings(engine: Engine, playerId: string, patch: SettingsPatch, now: number, tvOnline: boolean): CaptainResult {
    const d = engine.data;
    const between = d.phase === 'lobby' || d.phase === 'over';
    const keys = Object.keys(patch);
    const defs = keys.map((k) => showSetting(k)!);
    if (defs.some((def) => def.between) && !between) return fail('wrong_phase', 'That one is set between games.');
    if (defs.some((def) => def.scope === 'tv') && !tvOnline) return fail('tv_offline', 'The TV is not connected.');
    const level = typeof patch.level === 'string' ? patch.level : d.settings.level;
    if (defs.some((def) => def.adultOnly) && level !== 'adult') return fail('bad_message', 'Pub mode is only for the adult level.');
    const room = defs.filter((def) => def.scope === 'room');
    if (room.length) {
      const next = { ...d.settings } as unknown as Record<string, unknown>;
      for (const def of room) next[def.key] = patch[def.key];
      const s = next as unknown as SettingsMsg;
      const r = engine.apply({ role: 'host' }, { type: 'settings', pubMode: s.pubMode, voice: s.voice, level: s.level, pace: s.pace }, now);
      if (!r.ok) return r;
    }
    return { ok: true, ...(tvOnline ? { relay: { type: 'remote', by: playerId, action: 'settings', patch: { ...patch } } as RemoteMsg } : {}) };
  }
}
