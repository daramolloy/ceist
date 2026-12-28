import { describe, expect, it } from 'vitest';
import { TokenBucket, KeyedLimiter } from '../worker/rate';

describe('TokenBucket', () => {
  it('allows a burst then refills over time', () => {
    const b = new TokenBucket(3, 2, 0); // 3 burst, 2 per second
    expect([b.take(0), b.take(0), b.take(0), b.take(0)]).toEqual([true, true, true, false]);
    expect(b.take(400)).toBe(false);
    expect(b.take(500)).toBe(true); // 0.5 s -> 1 token
    expect(b.take(10_000) && b.take(10_000) && b.take(10_000)).toBe(true);
    expect(b.take(10_000)).toBe(false); // never above capacity
  });
});

describe('KeyedLimiter', () => {
  it('limits each key separately and forgets idle keys', () => {
    const l = new KeyedLimiter(2, 1 / 60, 100);
    expect([l.take('a', 0), l.take('a', 0), l.take('a', 0)]).toEqual([true, true, false]);
    expect(l.take('b', 0)).toBe(true);
    for (let i = 0; i < 200; i++) l.take('k' + i, 1);
    expect(l.size).toBeLessThanOrEqual(100);
  });
});
