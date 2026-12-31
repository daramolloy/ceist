// Content schemas (docs/spec.md, "Repo layout and contracts").
// Questions: content/questions/*.json (ticket C). Host lines: content/host/script.json (ticket D).

export type Difficulty = 1 | 2 | 3 | 4;
export type Tone = 'family' | 'pub';

/** One entry of content/questions/*.json (each file is an array of these). */
export interface Question {
  id: string;
  category: string;
  /** 1 easy .. 4 fiendish */
  difficulty: Difficulty;
  tone: Tone;
  question: string;
  choices: [string, string, string, string];
  /** Index of the right choice, 0-3. */
  answer: 0 | 1 | 2 | 3;
  /** URL the fact was checked against. */
  source: string;
  checked: true;
  note?: string;
  /** Age level; absent = adult (the original bank). Child and teen live in content/questions/<level>/. */
  level?: 'child' | 'teen' | 'adult';
  /** Child level: one emoji per choice, in choice order (a picture of the choice, never a hint). */
  emoji?: [string, string, string, string];
  /** Read-aloud time in ms (audio length + 300), bundled from content/questions/audio.json; absent = not read aloud. */
  readMs?: number;
}

export const CATEGORIES = [
  'sport',
  'history',
  'places',
  'tv-film-music',
  'food-drink',
  'cupla-focal',
  'slang-sayings',
  'irish-abroad',
  'general',
] as const;

/** Display names of the categories (all levels), for the TV and the phones. */
export const CATEGORY_NAMES: Record<string, string> = {
  sport: 'Sport', history: 'History', places: 'Places', 'tv-film-music': 'TV, Film & Music', 'food-drink': 'Food & Drink',
  'cupla-focal': 'Cúpla Focal', 'slang-sayings': 'Slang & Sayings', 'irish-abroad': 'The Irish Abroad', general: 'General Knowledge',
  // child and teen banks (docs/levels.md)
  animals: 'Animals', 'colours-numbers': 'Colours & Numbers', food: 'Food', 'nature-space': 'Nature & Space', ireland: 'Ireland',
  'stories-rhymes': 'Stories & Rhymes', 'music-film-tv': 'Music, Film & TV', 'games-internet': 'Games & Internet',
  'science-tech': 'Science & Tech', geography: 'Geography',
};
export const categoryName = (c?: string) => (c ? CATEGORY_NAMES[c] ?? c : '');

export type HostLineKind =
  | 'intro'
  | 'round-intro'
  | 'correct'
  | 'wrong'
  | 'steal'
  | 'bomb'
  | 'bomb-pass'
  | 'final'
  | 'outro'
  | 'idle'
  | 'slag'
  /** A chapter of the host's life story, told in id order across games (src/host/story.ts). */
  | 'story';

/** One entry of content/host/script.json. */
export interface HostLine {
  id: string;
  kind: HostLineKind;
  tone: Tone;
  text: string;
  /** File under public/audio/host/ (mp3 or ogg). */
  audio: string;
  /** Audio length in milliseconds. */
  duration: number;
}

/** Shape of content/host/script.json: an array of lines (ticket D may wrap it; see its report). */
export type HostScript = HostLine[];

/** Returns a list of problems; empty when the question is valid. */
export function validateQuestion(q: unknown): string[] {
  const errs: string[] = [];
  if (typeof q !== 'object' || q === null) return ['not an object'];
  const o = q as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) errs.push('id');
  if (typeof o.category !== 'string' || !o.category) errs.push('category');
  if (![1, 2, 3, 4].includes(o.difficulty as number)) errs.push('difficulty');
  if (o.tone !== 'family' && o.tone !== 'pub') errs.push('tone');
  if (typeof o.question !== 'string' || !o.question) errs.push('question');
  if (!Array.isArray(o.choices) || o.choices.length !== 4 || !o.choices.every((c) => typeof c === 'string' && c))
    errs.push('choices');
  if (![0, 1, 2, 3].includes(o.answer as number)) errs.push('answer');
  if (typeof o.source !== 'string' || !/^https?:\/\//.test(o.source)) errs.push('source');
  if (o.checked !== true) errs.push('checked');
  if (o.level !== undefined && o.level !== 'child' && o.level !== 'teen' && o.level !== 'adult') errs.push('level');
  if (o.emoji !== undefined && (!Array.isArray(o.emoji) || o.emoji.length !== 4 || !o.emoji.every((e) => typeof e === 'string' && e)))
    errs.push('emoji');
  if (o.readMs !== undefined && (typeof o.readMs !== 'number' || !(o.readMs >= 0))) errs.push('readMs');
  return errs;
}
