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

export type HostLineKind =
  | 'intro'
  | 'round-intro'
  | 'correct'
  | 'wrong'
  | 'steal'
  | 'bomb'
  | 'final'
  | 'outro'
  | 'idle'
  | 'slag';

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
  return errs;
}
