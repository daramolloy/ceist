// End-to-end check that the answer a game reveals is the bank's choices[answer], for every question of every
// bank (adult, child, teen), cycling through all five round kinds: the engine's state message, the host's
// reveal (list or bar chart, its "right" column, letter and child emoji) and the phone's "Answer:" line.
import { describe, expect, it } from 'vitest';
import { Engine } from '../worker/engine';
import { loadLevelQuestions, loadQuestions } from '../scripts/questions.ts';
import type { Question } from '../src/shared/content';
import { ROUND_ORDER, type ChoiceIndex, type RoundKind, type StateMsg } from '../src/shared/protocol';
import { esc, renderScreen, type RenderCtx } from '../src/host/render';
import { DEFAULT_SETTINGS } from '../src/host/settings';
import { ANSWER_COLOURS } from '../src/host/theme';
import { screenFor } from '../src/play/model';

const bank = [
  ...loadQuestions().questions,
  ...(loadLevelQuestions('child')?.questions ?? []),
  ...(loadLevelQuestions('teen')?.questions ?? []),
] as Question[];

const REVEALING = new Set(['reveal', 'steal', 'pass']);

/** Play one question of `kind` through the engine; return the first state that shows the answer, host and phone. */
function playTo(q: Question, kind: RoundKind, pick: (q: Question) => ChoiceIndex) {
  let t = 1_000_000;
  const e = Engine.create([q], {
    seed: 3,
    now: t,
    rounds: [kind],
    settings: { level: q.level ?? 'adult', pubMode: q.tone === 'pub', voice: false },
  } as Parameters<typeof Engine.create>[1]);
  const ids = ['Aoife', 'Seán', 'Niamh'].map((n) => {
    const r = e.join(n, 'fox', t);
    if (!r.ok) throw new Error(r.error.code);
    return r.playerId;
  });
  expect(e.apply({ role: 'host' }, { type: 'start' }, t).ok).toBe(true);
  for (let i = 0; i < 400; i++) {
    const v = e.view(t);
    if (v.phase === 'question' && v.question && t >= (v.readUntil ?? 0)) {
      for (const id of ids) e.apply({ role: 'play', playerId: id }, { type: 'answer', questionId: v.question.id, choice: pick(q) }, t);
    }
    if (REVEALING.has(v.phase) && v.question?.answer !== undefined) return { host: v, phones: ids.map((id) => ({ id, s: e.view(t, id) })) };
    t += 250;
    e.tick(t);
  }
  throw new Error(`${q.id}: no reveal in ${kind}`);
}

const ctx: RenderCtx = { role: 'host', joinUrl: 'http://x/play', now: 0, line: null, buzzing: [], settings: DEFAULT_SETTINGS };

function checkHost(q: Question, s: StateMsg) {
  const html = renderScreen({ ...s, phase: 'reveal' }, { ...ctx, now: s.now ?? 0 });
  const right = [...html.matchAll(/class="answer a(\d) right"[^]*?<span class="text">([^<]*)<\/span>/g)];
  expect(right.length, `${q.id}: exactly one right column`).toBe(1);
  const [, idx] = right[0];
  expect(Number(idx), `${q.id}: right column index`).toBe(q.answer);
  expect(right[0][2], `${q.id}: right column text`).toBe(esc(q.choices[q.answer]));
  expect(right[0][0]).toContain(`<span class="shape">${ANSWER_COLOURS[q.answer].letter}</span>`);
  if (q.emoji) expect(right[0][0], `${q.id}: emoji under the right answer`).toContain(esc(q.emoji[q.answer]));
}

describe('revealed answer is the bank answer', () => {
  it('has a bank to check', () => expect(bank.length).toBeGreaterThan(1000));

  it('every question, every round kind in turn: state, host reveal and phone result agree with choices[answer]', () => {
    bank.forEach((q, i) => {
      const kind = ROUND_ORDER[i % ROUND_ORDER.length];
      // alternate everybody right / everybody wrong so both reveal variants (and the steal / pass phases) are hit
      // (the bomb shows its answer in the pass phase after a right answer, and in a short reveal after a wrong one)
      const pick = (x: Question) => (i % 2 ? x.answer : (((x.answer + 1) % 4) as ChoiceIndex));
      const { host, phones } = playTo(q, kind, pick);
      expect(host.question!.choices, q.id).toEqual(q.choices);
      expect(host.question!.answer, q.id).toBe(q.answer);
      expect(host.results?.questionId, q.id).toBe(q.id);
      expect(host.results?.answer, q.id).toBe(q.answer);
      if (q.emoji) expect(host.question!.emoji, q.id).toEqual(q.emoji);
      checkHost(q, host);
      for (const { id, s } of phones) {
        const scr = screenFor({ ...s, phase: 'reveal' }, id);
        // the bomb's wrong-answer flash: the holder sees their result, everyone else a line with the answer
        if (kind === 'bomb' && s.phase === 'reveal' && s.bomb?.holderId !== id) {
          expect(scr).toMatchObject({ screen: 'wait', text: expect.stringContaining(`It was ${q.choices[q.answer]}`) });
          continue;
        }
        if (kind === 'bomb' && s.phase === 'pass' && s.bomb?.holderId !== id) continue;
        expect(scr.screen).toBe('result');
        if (scr.screen === 'result') expect(scr.answerText, q.id).toBe(q.choices[q.answer]);
      }
    });
  });
});
