// Low-power mode (src/host/lowpower.ts) and the audio output buffer (latencyHint in audio.ts):
// the fixes for a host screen on a weak TV browser that judders.
import { describe, expect, it } from 'vitest';
import { framesTooSlow, LOW_TICK_MS, LowPower, lowPowerMode } from '../src/host/lowpower';
import { LATENCY_S, latencyHint } from '../src/host/audio';

describe('lowPowerMode', () => {
  it('reads ?lowpower from the URL: off unless asked for (full animations by default)', () => {
    expect(lowPowerMode('')).toBe('off');
    expect(lowPowerMode('?preview=over')).toBe('off');
    expect(lowPowerMode('?lowpower=auto')).toBe('auto');
    expect(lowPowerMode('?lowpower=1')).toBe('on');
    expect(lowPowerMode('?lowpower')).toBe('on');
    expect(lowPowerMode('?lowpower=on')).toBe('on');
    expect(lowPowerMode('?lowpower=0')).toBe('off');
    expect(lowPowerMode('?lowpower=off')).toBe('off');
  });
});

describe('framesTooSlow', () => {
  const many = (ms: number, n = 120) => Array<number>(n).fill(ms);
  it('is fine at 60 and 30 fps, slow at 15 fps', () => {
    expect(framesTooSlow(many(16.7))).toBe(false);
    expect(framesTooSlow(many(33.3))).toBe(false);
    expect(framesTooSlow(many(66))).toBe(true);
  });
  it('counts frequent dropped frames even with a fast median', () => {
    expect(framesTooSlow([...many(16.7, 80), ...many(80, 40)])).toBe(true);
    expect(framesTooSlow([...many(16.7, 110), ...many(80, 10)])).toBe(false); // a hiccup or two
  });
  it('ignores a hidden tab (huge gaps) and too few frames', () => {
    expect(framesTooSlow([...many(16.7, 100), ...many(5000, 20)])).toBe(false);
    expect(framesTooSlow(many(100, 5))).toBe(false);
  });
});

describe('LowPower', () => {
  const run = (mode: 'on' | 'off' | 'auto', gapMs: number, ms: number) => {
    const applied: boolean[] = [];
    const lp = new LowPower(mode, (on) => applied.push(on));
    for (let t = 1; t < ms; t += gapMs) lp.frame(t);
    return { lp, applied };
  };
  it('switches on after a slow stretch, past the warm-up', () => {
    const slow = run('auto', 70, 4000);
    expect(slow.lp.on).toBe(false); // still warming up
    const longer = run('auto', 70, 15_000);
    expect(longer.lp.on).toBe(true);
    expect(longer.applied).toEqual([false, true]);
  });
  it('never switches itself on by default, however slow the screen', () => {
    const lp = new LowPower(lowPowerMode(''), () => {});
    for (let t = 1; t < 20_000; t += 100) lp.frame(t);
    expect(lp.on).toBe(false);
    expect(lp.tick(5)).toBe(true);
  });
  it('stays off on a smooth screen, and when forced off', () => {
    expect(run('auto', 16.7, 20_000).lp.on).toBe(false);
    expect(run('off', 100, 20_000).lp.on).toBe(false);
  });
  it('forced on from the start; then the timers update about 15 times a second', () => {
    const { lp, applied } = run('on', 16, 0);
    expect(applied).toEqual([true]);
    let ticks = 0;
    for (let t = 0; t < 1000; t += 16) if (lp.tick(t)) ticks++;
    expect(ticks).toBeGreaterThanOrEqual(Math.floor(1000 / (LOW_TICK_MS + 16)));
    expect(ticks).toBeLessThanOrEqual(Math.ceil(1000 / LOW_TICK_MS));
    expect(run('off', 16, 0).lp.tick(5)).toBe(true);
  });
});

describe('latencyHint', () => {
  it('asks for a 100 ms output buffer by default, overridable from the URL', () => {
    expect(latencyHint('')).toBe(LATENCY_S);
    expect(LATENCY_S).toBeGreaterThanOrEqual(0.05);
    expect(latencyHint('?latency=interactive')).toBe('interactive');
    expect(latencyHint('?latency=playback')).toBe('playback');
    expect(latencyHint('?latency=0.15')).toBe(0.15);
    expect(latencyHint('?latency=banana')).toBe(LATENCY_S);
    expect(latencyHint('?latency=0')).toBe(LATENCY_S);
  });
});
