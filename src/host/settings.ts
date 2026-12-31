// Host settings, kept in localStorage on the host machine.
// pubMode and voice go to the room (SettingsMsg); volume is local; rounds is sent as an
// extra field on the settings message (ignored by the server until it supports it).
import { DEFAULT_LEVEL, DEFAULT_PACE, isLevel, isPace, type Level, type Pace } from '../shared/protocol';

export interface HostSettings {
  /** Age level of the next game (child 5+, teen, adult); sent to the room, changeable in the lobby only. */
  level: Level;
  /** Pace of the next game (relaxed, normal, snappy); sent to the room, changeable between games only. */
  pace: Pace;
  /** Only used at the adult level. */
  pubMode: boolean;
  voice: boolean;
  /** 0..1, applies to voice and sound effects. */
  volume: number;
  /** Rounds to play, 1..5 (taken from the start of ROUND_ORDER, the final always last). */
  rounds: number;
  /** Sound effects on/off (the mute key). */
  sfx: boolean;
}

export const DEFAULT_SETTINGS: HostSettings = { level: DEFAULT_LEVEL, pace: DEFAULT_PACE, pubMode: false, voice: true, volume: 0.8, rounds: 5, sfx: true };

export const LEVEL_LABELS: Record<Level, string> = { child: 'Child 5+', teen: 'Teen', adult: 'Adult' };

export const PACE_LABELS: Record<Pace, string> = { relaxed: 'Relaxed', normal: 'Normal', snappy: 'Snappy' };

/** Pub mode only exists at the adult level: child and teen games use family-tone questions and host lines only. */
export const pubModeFor = (level: Level, pubMode: boolean): boolean => level === 'adult' && pubMode;

export const SETTINGS_KEY = 'ceist.host.settings';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function parseSettings(raw: string | null): HostSettings {
  let o: Record<string, unknown> = {};
  try {
    const v = raw ? JSON.parse(raw) : {};
    if (v && typeof v === 'object' && !Array.isArray(v)) o = v;
  } catch {
    /* defaults */
  }
  const d = DEFAULT_SETTINGS;
  return {
    level: isLevel(o.level) ? o.level : d.level,
    pace: isPace(o.pace) ? o.pace : d.pace,
    pubMode: typeof o.pubMode === 'boolean' ? o.pubMode : d.pubMode,
    voice: typeof o.voice === 'boolean' ? o.voice : d.voice,
    volume: typeof o.volume === 'number' && Number.isFinite(o.volume) ? clamp(o.volume, 0, 1) : d.volume,
    rounds: typeof o.rounds === 'number' && Number.isFinite(o.rounds) ? clamp(Math.round(o.rounds), 1, 5) : d.rounds,
    sfx: typeof o.sfx === 'boolean' ? o.sfx : d.sfx,
  };
}
