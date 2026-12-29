// The host's life story (src/host/story.ts): chapters in id order, one at a time, never
// repeating until all are told, carrying on across games and reloads; pub games interleave
// the pub and family chapters; child and teen games hear family chapters only; between
// rounds a chapter is only told when it fits. Plus the mute button's memory (mute.ts).
import { describe, expect, it } from 'vitest';
import { bubbleMs, LinePicker, type Line } from '../src/host/lines';
import { loadMuted, muteIcon, muteKey, saveMuted } from '../src/host/mute';
import { pubModeFor } from '../src/host/settings';
import { parsePlace, StoryTeller, storyKey, type StoryStore } from '../src/host/story';

const chapter = (tone: 'family' | 'pub', n: number, durationMs = 8000): Line => ({
  id: `story-${tone}-${String(n).padStart(2, '0')}`,
  kind: 'story',
  tone,
  text: `${tone} chapter ${n}`,
  audio: `/audio/host/story-${tone}-${String(n).padStart(2, '0')}.ogg`,
  durationMs,
});
// shuffled on purpose: the order comes from the id number, not the file order
const LINES: Line[] = [
  chapter('family', 3),
  chapter('pub', 2),
  chapter('family', 1),
  chapter('family', 10),
  chapter('pub', 1),
  chapter('family', 2),
  { id: 'idle-family-01', kind: 'idle', tone: 'family', text: 'Idle', audio: '', durationMs: 1000 },
];

class MemStore implements StoryStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const tell = (t: StoryTeller, n: number, pubMode = false) => Array.from({ length: n }, () => t.next({ pubMode })?.id);

describe('story', () => {
  it('tells the chapters in id order, one at a time, and only starts again once all are told', () => {
    const t = new StoryTeller(LINES, new MemStore());
    expect(tell(t, 6)).toEqual(['story-family-01', 'story-family-02', 'story-family-03', 'story-family-10', 'story-family-01', 'story-family-02']);
  });

  it('carries on across games and page reloads (localStorage, per tone set)', () => {
    const store = new MemStore();
    const before = new StoryTeller(LINES, store);
    expect(tell(before, 2)).toEqual(['story-family-01', 'story-family-02']);
    // a new game: the line picker resets, the story does not
    new LinePicker(LINES).reset();
    const reloaded = new StoryTeller(LINES, store);
    expect(reloaded.next({ pubMode: false })?.id).toBe('story-family-03');
    expect(JSON.parse(store.getItem(storyKey('host', false))!)).toMatchObject({ family: 3 });
    // the watch screen keeps its own place (same browser, both open)
    expect(new StoryTeller(LINES, store, 'watch').next({ pubMode: false })?.id).toBe('story-family-01');
  });

  it('pub games interleave the pub and family chapters, each in id order, with their own place', () => {
    const store = new MemStore();
    const t = new StoryTeller(LINES, store);
    expect(tell(t, 1)).toEqual(['story-family-01']); // a family game first
    expect(tell(t, 6, true)).toEqual(['story-pub-01', 'story-family-01', 'story-pub-02', 'story-family-02', 'story-pub-01', 'story-family-03']);
    expect(t.next({ pubMode: false })?.id).toBe('story-family-02'); // the family set's place is unchanged
  });

  it('child and teen games hear family chapters only, even with the pub pack on', () => {
    const t = new StoryTeller(LINES, new MemStore());
    for (const level of ['child', 'teen'] as const) {
      const got = tell(t, 4, pubModeFor(level, true));
      expect(got.every((id) => id?.startsWith('story-family-'))).toBe(true);
    }
  });

  it('between rounds: a chapter that does not fit the time left is kept for later, not skipped', () => {
    const lines = [chapter('family', 1, 9000), chapter('family', 2, 4000), chapter('pub', 1, 5000)];
    const t = new StoryTeller(lines, new MemStore());
    expect(t.next({ pubMode: false, maxMs: 6700 })).toBeNull();
    expect(t.next({ pubMode: false, maxMs: 9500 })?.id).toBe('story-family-01');
    expect(t.next({ pubMode: false, maxMs: 6700 })?.id).toBe('story-family-02');
    // pub: the pub chapter's turn, too long, so the family one that fits goes first
    const p = new StoryTeller([chapter('family', 1, 3000), chapter('pub', 1, 9000)], new MemStore());
    expect(p.next({ pubMode: true, maxMs: 6700 })?.id).toBe('story-family-01');
    expect(p.next({ pubMode: true })?.id).toBe('story-pub-01');
  });

  it('no story lines (not recorded yet): nothing to tell', () => {
    const t = new StoryTeller(LINES.filter((l) => l.kind !== 'story'), new MemStore());
    expect(t.next({ pubMode: true })).toBeNull();
    expect(t.count(true)).toBe(0);
  });

  it('copes with broken or missing storage', () => {
    expect(parsePlace('garbage')).toEqual({ family: 0, pub: 0, turn: 'pub' });
    expect(parsePlace('{"family":-2,"pub":1.5,"turn":"x"}')).toEqual({ family: 0, pub: 0, turn: 'pub' });
    const throwing: StoryStore = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
    };
    const t = new StoryTeller(LINES, throwing);
    expect(tell(t, 2)).toEqual(['story-family-01', 'story-family-02']); // in memory for this page
    expect(tell(new StoryTeller(LINES, null), 1)).toEqual(['story-family-01']);
  });

  it('the bubble stays up long enough to read a long chapter', () => {
    const words35 = Array.from({ length: 35 }, () => 'word').join(' ');
    expect(bubbleMs(words35, 2500)).toBeGreaterThanOrEqual(9000);
    expect(bubbleMs('Hi', 1000)).toBe(2500);
    expect(bubbleMs('Short line here', 4000)).toBe(5500);
  });
});

describe('mute button memory', () => {
  it('is kept per screen and defaults to sound on', () => {
    const store = new MemStore();
    expect(loadMuted(store, 'host')).toBe(false);
    saveMuted(store, 'watch', true);
    expect(loadMuted(store, 'watch')).toBe(true);
    expect(loadMuted(store, 'host')).toBe(false);
    expect(store.getItem(muteKey('watch'))).toBe('1');
    saveMuted(store, 'watch', false);
    expect(loadMuted(store, 'watch')).toBe(false);
    expect(loadMuted(null, 'host')).toBe(false);
  });
  it('shows a speaker with waves, or crossed out when muted', () => {
    expect(muteIcon(false)).not.toBe(muteIcon(true));
    expect(muteIcon(true)).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
});
