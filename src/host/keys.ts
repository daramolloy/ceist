// Host keyboard shortcuts (also listed on the settings panel).
import type { Phase } from '../shared/protocol';

export type KeyAction = 'start' | 'next' | 'settings' | 'voice' | 'mute' | 'fullscreen' | 'pub' | 'louder' | 'quieter' | 'pause';

export const KEY_HELP: [string, string][] = [
  ['Space / Enter', 'start, then skip ahead (also Page Down)'],
  ['Arrows, OK, Back', 'TV remote: move, press, close'],
  ['K, Play/Pause', 'pause / resume the game'],
  ['S', 'settings'],
  ['V', 'host voice on/off'],
  ['M', 'mute all sound (the speaker, top left)'],
  ['P', 'after-the-pub mode (adult)'],
  ['+ / -', 'volume'],
  ['F', 'full screen'],
];

export function keyAction(key: string, phase: Phase): KeyAction | null {
  switch (key) {
    case ' ':
    case 'Enter':
    case 'PageDown': // presenter clickers; the arrows move between the on-screen buttons (nav.ts)
      return phase === 'lobby' || phase === 'over' ? 'start' : 'next';
    case 's':
    case 'S':
      return 'settings';
    case 'v':
    case 'V':
      return 'voice';
    case 'm':
    case 'M':
      return 'mute';
    case 'f':
    case 'F':
      return 'fullscreen';
    case 'p':
    case 'P':
      return 'pub';
    // P is taken by pub mode (it can change mid-game): K pauses, as on video players; and the remote's
    // play/pause keys (nav.ts mediaKey: MediaPlayPause, MediaPlay, MediaPause, and their keyCodes)
    case 'k':
    case 'K':
      return phase === 'lobby' || phase === 'over' ? null : 'pause';
    case '+':
    case '=':
      return 'louder';
    case '-':
    case '_':
      return 'quieter';
    default:
      return null;
  }
}

/** The key shown as a small label on each on-screen button. */
export const KEY_HINT: Record<KeyAction, string> = {
  start: 'Space', next: 'Space', settings: 'S', voice: 'V', mute: 'M', fullscreen: 'F', pub: 'P', louder: '+', quieter: '-', pause: 'K',
};
