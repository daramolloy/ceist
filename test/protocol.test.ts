import { describe, expect, it } from 'vitest';
import { parseClientMessage, wsPath } from '../src/shared/protocol';
import { validateQuestion } from '../src/shared/content';
import fixture from './fixtures/questions.json';

describe('protocol', () => {
  it('parses every contract client message', () => {
    expect(parseClientMessage('{"type":"join","name":"Aoife","avatar":"hare"}')).toEqual({ type: 'join', name: 'Aoife', avatar: 'hare' });
    expect(parseClientMessage('{"type":"rejoin","playerId":"p1","token":"t"}')).toEqual({ type: 'rejoin', playerId: 'p1', token: 't' });
    expect(parseClientMessage('{"type":"answer","questionId":"q","choice":2}')).toEqual({ type: 'answer', questionId: 'q', choice: 2 });
    for (const t of ['buzz', 'start', 'next']) expect(parseClientMessage(`{"type":"${t}"}`)).toEqual({ type: t });
    expect(parseClientMessage('{"type":"settings","pubMode":true,"voice":false}')).toEqual({ type: 'settings', pubMode: true, voice: false });
    expect(parseClientMessage('{"type":"steal","targetId":"p2"}')).toEqual({ type: 'steal', targetId: 'p2' });
    expect(parseClientMessage('{"type":"pass","targetId":"p2"}')).toEqual({ type: 'pass', targetId: 'p2' });
  });

  it('rejects malformed frames', () => {
    for (const raw of ['', 'nope', '[]', '{"type":"answer","questionId":"q","choice":4}', '{"type":"hack"}', '{"type":"settings","pubMode":1,"voice":true}', 'x'.repeat(5000)])
      expect(parseClientMessage(raw)).toBeNull();
  });

  it('settings carry an optional, validated level', () => {
    for (const level of ['child', 'teen', 'adult'])
      expect(parseClientMessage(`{"type":"settings","pubMode":false,"voice":true,"level":"${level}"}`)).toEqual({ type: 'settings', pubMode: false, voice: true, level });
    expect(parseClientMessage('{"type":"settings","pubMode":false,"voice":true,"rounds":5}')).toEqual({ type: 'settings', pubMode: false, voice: true });
    for (const level of ['"baby"', '"Child"', '1', 'null', '""'])
      expect(parseClientMessage(`{"type":"settings","pubMode":false,"voice":true,"level":${level}}`)).toBeNull();
  });

  it('the content schema accepts level, emoji and readMs', () => {
    const q = { ...fixture[0], level: 'child', emoji: ['🐄', '🐕', '🦆', '🐑'], readMs: 2300 };
    expect(validateQuestion(q)).toEqual([]);
    expect(validateQuestion({ ...q, level: 'toddler' })).toEqual(['level']);
    expect(validateQuestion({ ...q, emoji: ['🐄'] })).toEqual(['emoji']);
    expect(validateQuestion({ ...q, readMs: -1 })).toEqual(['readMs']);
  });

  it('builds socket paths', () => {
    expect(wsPath('ABCD', 'host', 'tok')).toBe('/api/rooms/ABCD/ws?role=host&hostToken=tok');
    expect(wsPath('ABCD', 'play')).toBe('/api/rooms/ABCD/ws?role=play');
  });

  it('fixture questions match the content schema', () => {
    for (const q of fixture) expect(validateQuestion(q), q.id).toEqual([]);
  });
});
