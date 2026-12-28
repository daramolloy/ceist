// Validates the question bank in content/questions/*.json against the spec
// (docs/spec.md, "content/questions/*.json (ticket C)").
import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  loadQuestions,
  normalise,
  validateQuestion,
  type Question,
} from '../scripts/questions.ts';

const { files, questions } = loadQuestions();

const MIN_TOTAL = 1400;
const MAX_TOTAL = 1650;
const MIN_PER_CATEGORY = 140;
// Each difficulty 1-4 holds between 18 % and 32 % of a category (25 % is perfect balance).
const MIN_DIFF_SHARE = 0.18;
const MAX_DIFF_SHARE = 0.32;
// About 15 % pub tone overall.
const MIN_PUB_SHARE = 0.1;
const MAX_PUB_SHARE = 0.2;

describe('question bank files', () => {
  it('has one file per spec category and nothing else', () => {
    expect(Object.keys(files).sort()).toEqual([...CATEGORIES].sort());
  });

  it('puts each question in the file of its own category', () => {
    for (const [cat, qs] of Object.entries(files)) {
      for (const q of qs as Question[]) expect(q.category, q.id).toBe(cat);
    }
  });
});

describe('question schema', () => {
  it('every question passes the schema check', () => {
    const problems = questions.flatMap((q) => validateQuestion(q).map((p) => `${q.id ?? '?'}: ${p}`));
    expect(problems).toEqual([]);
  });

  it('every question is checked and has an http(s) source', () => {
    const bad = questions.filter((q) => q.checked !== true || !/^https?:\/\/\S+$/.test(q.source ?? ''));
    expect(bad.map((q) => q.id)).toEqual([]);
  });

  it('answer index is valid', () => {
    const bad = questions.filter((q) => !Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3);
    expect(bad.map((q) => q.id)).toEqual([]);
  });
});

describe('uniqueness', () => {
  it('ids are unique', () => {
    const seen = new Set<string>();
    const dups = questions.filter((q) => (seen.has(q.id) ? true : (seen.add(q.id), false)));
    expect(dups.map((q) => q.id)).toEqual([]);
  });

  it('no duplicate questions (normalised text)', () => {
    const seen = new Map<string, string>();
    const dups: string[] = [];
    for (const q of questions) {
      const k = normalise(q.question);
      if (seen.has(k)) dups.push(`${seen.get(k)} = ${q.id}`);
      else seen.set(k, q.id);
    }
    expect(dups).toEqual([]);
  });

  it('the four choices of a question are distinct (normalised)', () => {
    const bad = questions.filter((q) => new Set(q.choices.map(normalise)).size !== 4);
    expect(bad.map((q) => q.id)).toEqual([]);
  });
});

describe('counts', () => {
  it(`about 1,500 questions in total (${MIN_TOTAL}-${MAX_TOTAL})`, () => {
    expect(questions.length).toBeGreaterThanOrEqual(MIN_TOTAL);
    expect(questions.length).toBeLessThanOrEqual(MAX_TOTAL);
  });

  it.each(CATEGORIES)('category %s has enough questions and balanced difficulty', (cat) => {
    const qs = questions.filter((q) => q.category === cat);
    expect(qs.length).toBeGreaterThanOrEqual(MIN_PER_CATEGORY);
    for (const d of [1, 2, 3, 4]) {
      const share = qs.filter((q) => q.difficulty === d).length / qs.length;
      expect(share, `${cat} difficulty ${d}`).toBeGreaterThanOrEqual(MIN_DIFF_SHARE);
      expect(share, `${cat} difficulty ${d}`).toBeLessThanOrEqual(MAX_DIFF_SHARE);
    }
  });

  it('about 15 % of questions are pub tone', () => {
    const share = questions.filter((q) => q.tone === 'pub').length / questions.length;
    expect(share).toBeGreaterThanOrEqual(MIN_PUB_SHARE);
    expect(share).toBeLessThanOrEqual(MAX_PUB_SHARE);
  });
});
