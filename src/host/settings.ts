// Host settings, kept in localStorage on the host machine.
// pubMode and voice go to the room (SettingsMsg); volume is local; rounds is sent as an
// extra field on the settings message (ignored by the server until it supports it).
export interface HostSettings {
  pubMode: boolean;
  voice: boolean;
  /** 0..1, applies to voice and sound effects. */
  volume: number;
  /** Rounds to play, 1..5 (taken from the start of ROUND_ORDER, the final always last). */
  rounds: number;
  /** Sound effects on/off (the mute key). */
  sfx: boolean;
}

export const DEFAULT_SETTINGS: HostSettings = { pubMode: false, voice: true, volume: 0.8, rounds: 5, sfx: true };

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
    pubMode: typeof o.pubMode === 'boolean' ? o.pubMode : d.pubMode,
    voice: typeof o.voice === 'boolean' ? o.voice : d.voice,
    volume: typeof o.volume === 'number' && Number.isFinite(o.volume) ? clamp(o.volume, 0, 1) : d.volume,
    rounds: typeof o.rounds === 'number' && Number.isFinite(o.rounds) ? clamp(Math.round(o.rounds), 1, 5) : d.rounds,
    sfx: typeof o.sfx === 'boolean' ? o.sfx : d.sfx,
  };
}
