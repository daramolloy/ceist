// Host keyboard shortcuts (also listed on the settings panel).
import type { Phase } from '../shared/protocol';

export type KeyAction = 'start' | 'next' | 'settings' | 'voice' | 'mute' | 'fullscreen' | 'pub' | 'louder' | 'quieter';

export const KEY_HELP: [string, string][] = [
  ['Space / Enter / →', 'start the game, then skip to the next step'],
  ['S', 'settings'],
  ['V', 'host voice on/off'],
  ['M', 'mute / unmute all sound (also the speaker button, top left)'],
  ['P', 'after-the-pub mode on/off (adult level only)'],
  ['+ / -', 'volume'],
  ['F', 'full screen'],
];

export function keyAction(key: string, phase: Phase): KeyAction | null {
  switch (key) {
    case ' ':
    case 'Enter':
    case 'ArrowRight':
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
