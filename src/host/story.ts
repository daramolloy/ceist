// The host's life story: a running serial of `story` lines (content/host/lines.src.txt,
// [story family] and [story pub]), told one chapter at a time, in id order, never
// repeating until every chapter has been told. The place in the story is kept in
// localStorage, so it carries on across games in the same room and across reloads.
//
// Each tone set has its own place: a family-only game (child, teen, or adult without
// the pub pack) tells the family chapters; a pub game interleaves the pub and family
// chapters (two cursors, taking turns), each in id order.
import type { Tone } from '../shared/content';
import type { Line, PickedLine } from './lines';

export interface StoryStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Where the story has got to for one tone set: next chapter index per tone, and whose turn it is (pub sets). */
export interface StoryPlace {
  family: number;
  pub: number;
  turn: Tone;
}

export const storyKey = (role: string, pubMode: boolean) => `ceist.${role}.story.${pubMode ? 'pub' : 'family'}`;

/** The chapter number of a line id (story-family-07 -> 7). */
const chapterNo = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? Number.MAX_SAFE_INTEGER);

export function parsePlace(raw: string | null): StoryPlace {
  const place: StoryPlace = { family: 0, pub: 0, turn: 'pub' };
  try {
    const o = raw ? JSON.parse(raw) : null;
    if (o && typeof o === 'object') {
      for (const t of ['family', 'pub'] as const) if (Number.isInteger(o[t]) && o[t] >= 0) place[t] = o[t];
      if (o.turn === 'family' || o.turn === 'pub') place.turn = o.turn;
    }
  } catch {
    /* start from the top */
  }
  return place;
}

export class StoryTeller {
  private chapters: Record<Tone, Line[]>;
  /** Kept in memory too, for when storage is unavailable (private mode) or throws. */
  private places = new Map<string, StoryPlace>();

  constructor(lines: Line[], private store: StoryStore | null, private role = 'host') {
    const of = (t: Tone) =>
      lines.filter((l) => l.kind === 'story' && l.tone === t).sort((a, b) => chapterNo(a.id) - chapterNo(b.id) || a.id.localeCompare(b.id));
    this.chapters = { family: of('family'), pub: of('pub') };
  }

  /** How many chapters the tone set has. */
  count(pubMode: boolean) {
    return this.chapters.family.length + (pubMode ? this.chapters.pub.length : 0);
  }

  private load(key: string): StoryPlace {
    let raw: string | null = null;
    try {
      raw = this.store?.getItem(key) ?? null;
    } catch {
      /* no storage */
    }
    return raw !== null ? parsePlace(raw) : (this.places.get(key) ?? parsePlace(null));
  }

  private save(key: string, place: StoryPlace) {
    this.places.set(key, place);
    try {
      this.store?.setItem(key, JSON.stringify(place));
    } catch {
      /* no storage: memory only */
    }
  }

  /**
   * The next chapter, or null when there is none (no story lines) or, with `maxMs`, when the
   * next chapter is longer than that (it is not used up: it is told next time, so the order holds).
   * In pub mode, when the chapter whose turn it is does not fit, the other tone's next one may.
   */
  next(opts: { pubMode: boolean; maxMs?: number }): PickedLine | null {
    const key = storyKey(this.role, opts.pubMode);
    const place = this.load(key);
    const order: Tone[] = opts.pubMode ? (place.turn === 'pub' ? ['pub', 'family'] : ['family', 'pub']) : ['family'];
    for (const t of order) {
      const list = this.chapters[t];
      if (!list.length) continue;
      const i = place[t] % list.length;
      const l = list[i];
      if (opts.maxMs !== undefined && l.durationMs > opts.maxMs) continue;
      // after the last chapter it starts again from the first
      place[t] = (i + 1) % list.length;
      if (opts.pubMode) place.turn = t === 'pub' ? 'family' : 'pub';
      this.save(key, place);
      return { ...l };
    }
    return null;
  }
}

/** localStorage, or null where the browser refuses it. */
export function browserStore(): StoryStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}
