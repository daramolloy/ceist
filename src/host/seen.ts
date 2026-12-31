// Questions this TV has already asked, per level, so the next game (even in a new room, days
// later) does not repeat them: kept in localStorage (`ceist.host.seen.<level>`, oldest first, at
// most MAX_SEEN ids) and sent with the `start` message. The room merges it with what it asked
// itself (worker/engine.ts `history`) and picks unseen questions while there are any.
import { MAX_SEEN, type Level } from '../shared/protocol';
import type { StoryStore } from './story';

export const seenKey = (level: Level) => `ceist.host.seen.${level}`;

const ID = /^[a-z0-9-]{1,64}$/;

/** The seen list for a level, oldest first (a missing or broken entry is an empty list). */
export function loadSeen(store: StoryStore | null, level: Level): string[] {
  if (!store) return [];
  try {
    const v = JSON.parse(store.getItem(seenKey(level)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(-MAX_SEEN) : [];
  } catch {
    return [];
  }
}

/** A question was asked: it goes to the newest end of its level's list (the oldest drop off past MAX_SEEN). */
export function recordSeen(store: StoryStore | null, level: Level, id: string) {
  if (!store || !ID.test(id)) return;
  const list = loadSeen(store, level).filter((x) => x !== id);
  list.push(id);
  try {
    store.setItem(seenKey(level), JSON.stringify(list.slice(-MAX_SEEN)));
  } catch {
    /* storage full or refused: the room still remembers its own games */
  }
}
