// Emoji stand-ins for the avatar ids in protocol.ts (the host screen may draw its own art).
import type { Avatar } from './protocol';

export const AVATAR_EMOJI: Record<Avatar, string> = {
  sheep: '🐑',
  hare: '🐇',
  fox: '🦊',
  salmon: '🐟',
  badger: '🦡',
  puffin: '🐧',
  heron: '🦢',
  seal: '🦭',
  harp: '🎶',
  spud: '🥔',
  currach: '🛶',
  teapot: '🫖',
};

export const avatarEmoji = (id: string) => AVATAR_EMOJI[id as Avatar] ?? '🙂';
