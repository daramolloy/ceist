// Host settings, kept in localStorage on the host machine.
// pubMode and voice go to the room (SettingsMsg); volume is local; the TV-local show settings
// (protocol SHOW_SETTINGS scope 'tv': rounds, sfx) and phoneControl are reported on tvSettings; rounds is also sent
// on the settings message, and the room plays that many rounds next game (protocol roundsFor).
import { DEFAULT_LEVEL, DEFAULT_PACE, isLevel, isPace, isSettingValue, ROUND_ORDER, SHOW_SETTINGS, showSetting, type Level, type Pace, type SettingsPatch, type SettingValue } from '../shared/protocol';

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
  /** Rounds to play, 1..ROUND_ORDER.length (taken from the start of ROUND_ORDER, the final always last). */
  rounds: number;
  /** Sound effects on/off (the mute key). */
  sfx: boolean;
  /** "Phones can control the show": the captain's phone gets host controls (docs/host-screen.md). On by default. */
  phoneControl: boolean;
  /** The music (music.ts) on or off; on by default. */
  music: boolean;
  /** The music's own level, 0..1, under the volume (default a bit under the voice). */
  musicVolume: number;
}

export const DEFAULT_SETTINGS: HostSettings = { level: DEFAULT_LEVEL, pace: DEFAULT_PACE, pubMode: false, voice: true, volume: 0.8, rounds: ROUND_ORDER.length, sfx: true, phoneControl: true, music: true, musicVolume: 0.7 };

export const LEVEL_LABELS: Record<Level, string> = { child: 'Child 5+', teen: 'Teen', adult: 'Adult' };

export const PACE_LABELS: Record<Pace, string> = { relaxed: 'Relaxed', normal: 'Normal', snappy: 'Snappy' };

/** Pub mode only exists at the adult level: child and teen games use family-tone questions and host lines only. */
export const pubModeFor = (level: Level, pubMode: boolean): boolean => level === 'adult' && pubMode;

export const SETTINGS_KEY = 'ceist.host.settings';

/**
 * Saved with the settings. Before the picture round there were 5 rounds and the slider (which the server ignored)
 * defaulted to its maximum, 5; a TV saved before this version with 5 gets every round instead of losing the new one.
 */
export const SETTINGS_VERSION = 2;

export const serializeSettings = (s: HostSettings): string => JSON.stringify({ ...s, v: SETTINGS_VERSION });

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
  if (o.v !== SETTINGS_VERSION && o.rounds === 5) o.rounds = ROUND_ORDER.length;
  return {
    level: isLevel(o.level) ? o.level : d.level,
    pace: isPace(o.pace) ? o.pace : d.pace,
    pubMode: typeof o.pubMode === 'boolean' ? o.pubMode : d.pubMode,
    voice: typeof o.voice === 'boolean' ? o.voice : d.voice,
    volume: typeof o.volume === 'number' && Number.isFinite(o.volume) ? clamp(o.volume, 0, 1) : d.volume,
    rounds: typeof o.rounds === 'number' && Number.isFinite(o.rounds) ? clamp(Math.round(o.rounds), 1, ROUND_ORDER.length) : d.rounds,
    sfx: typeof o.sfx === 'boolean' ? o.sfx : d.sfx,
    phoneControl: typeof o.phoneControl === 'boolean' ? o.phoneControl : d.phoneControl,
    music: typeof o.music === 'boolean' ? o.music : d.music,
    musicVolume: typeof o.musicVolume === 'number' && Number.isFinite(o.musicVolume) ? clamp(o.musicVolume, 0, 1) : d.musicVolume,
  };
}

/** The TV-local show settings (protocol SHOW_SETTINGS, scope 'tv') as the TV reports them to the room (tvSettings). */
export function tvValues(s: HostSettings): SettingsPatch {
  const out: SettingsPatch = {};
  const all = s as unknown as Record<string, unknown>;
  for (const def of SHOW_SETTINGS) if (def.scope === 'tv' && isSettingValue(def, all[def.key])) out[def.key] = all[def.key] as SettingValue;
  return out;
}

/**
 * The captain's patch (a RemoteMsg the room already checked) applied to the TV's own settings, with
 * the TV's own rules again: only keys this TV has, valid values, the between-games ones only in the
 * lobby or at game over. Returns the keys it changed.
 */
export function applyRemotePatch(s: HostSettings, patch: SettingsPatch, betweenGames: boolean): string[] {
  const all = s as unknown as Record<string, unknown>;
  const changed: string[] = [];
  for (const [k, v] of Object.entries(patch)) {
    const def = showSetting(k);
    if (!def || !(k in all) || !isSettingValue(def, v) || (def.between && !betweenGames)) continue;
    if (all[k] !== v) changed.push(k);
    all[k] = v;
  }
  return changed;
}
