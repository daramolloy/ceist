// The ?debug=1 overlay (src/host/debug.ts): frame statistics, the audio part, the report text,
// and the room's ping (protocol parsePing).
import { describe, expect, it } from 'vitest';
import { audioInfo, debugWanted, formatReport, FrameMeter, type DebugInfo } from '../src/host/debug';
import { parsePing, parseClientMessage } from '../src/shared/protocol';

describe('debug overlay', () => {
  it('is on with ?debug=1 (or bare ?debug), off otherwise', () => {
    expect(debugWanted('?debug=1')).toBe(true);
    expect(debugWanted('?debug')).toBe(true);
    expect(debugWanted('?preview=lobby&debug=on')).toBe(true);
    expect(debugWanted('')).toBe(false);
    expect(debugWanted('?debug=0')).toBe(false);
  });

  it('frame meter: median fps, 1% low and long frames over the last 5 s', () => {
    const m = new FrameMeter();
    let t = 1000;
    // 4 s of 60 fps, then ten 80 ms frames
    for (let i = 0; i < 240; i++) m.frame((t += 1000 / 60));
    for (let i = 0; i < 10; i++) m.frame((t += 80));
    const s = m.summary();
    expect(Math.round(s.fps)).toBe(60);
    expect(Math.round(s.low1)).toBe(13); // 1000 / 80
    expect(s.long).toBe(10);
    expect(m.longTotal).toBe(10);
    // 6 s later at 30 fps: the old frames have dropped out of the window
    for (let i = 0; i < 180; i++) m.frame((t += 1000 / 30));
    const s2 = m.summary();
    expect(Math.round(s2.fps)).toBe(30);
    expect(s2.long).toBe(0);
    expect(m.longTotal).toBe(10);
    // a hidden tab's huge gap is not a long frame
    m.frame((t += 5000));
    expect(m.longTotal).toBe(10);
  });

  it('reads the audio context, with n/a where the browser has no playbackStats', () => {
    expect(audioInfo(null, '')).toBeNull();
    expect(audioInfo({ ctx: null, voice: 0, sfx: 0, clips: 0 }, '')).toBeNull();
    const plain = audioInfo({ ctx: { state: 'running', baseLatency: 0.01, outputLatency: 0.04, sampleRate: 48000 }, voice: 3, sfx: 14, clips: 2 }, '')!;
    expect(plain).toMatchObject({ state: 'running', sampleRate: 48000, underruns: null, hint: '100 ms', clips: { voice: 3, sfx: 14, other: 2 } });
    const chrome = audioInfo({ ctx: { state: 'suspended', playbackStats: { underrunEvents: 4, underrunDuration: 0.12 } }, voice: 0, sfx: 0, clips: 0 }, '?latency=playback')!;
    expect(chrome.underruns).toEqual({ events: 4, ms: 120 });
    expect(chrome.hint).toBe('playback');
  });

  it('the report: every field on a short line, the same text the panel shows', () => {
    const d: DebugInfo = {
      role: 'host', fps: 58.6, low1: 21.2, long5s: 3, longTotal: 17,
      audio: { state: 'running', baseLatency: 0.0107, outputLatency: 0.042, sampleRate: 48000, underruns: null, hint: '100 ms', clips: { voice: 4, sfx: 14, other: 0 } },
      lowpower: false, phase: 'question', rttMs: 41.6, reconnects: 1, online: true, ua: 'Mozilla/5.0 (Linux; Android 12; TV Bro)', screen: '1920x1080 window 1920x1080 dpr 1',
    };
    const r = formatReport(d);
    expect(r).toContain('fps 59 median, 21 1% low (5 s)');
    expect(r).toContain('long frames >50 ms: 3 in 5 s, 17 total');
    expect(r).toContain('audio running, 48000 Hz, hint 100 ms');
    expect(r).toContain('latency base 11 ms, output 42 ms');
    expect(r).toContain('underruns n/a');
    expect(r).toContain('clips decoded: voice 4, sfx 14, other 0');
    expect(r).toContain('lowpower off, phase question');
    expect(r).toContain('ws open, rtt 42 ms, reconnects 1');
    expect(r).toContain('screen 1920x1080 window 1920x1080 dpr 1');
    expect(r).toContain('TV Bro');
    expect(r.split('\n').every((l) => l.length <= 120)).toBe(true);
    expect(formatReport({ ...d, audio: null, rttMs: null })).toContain('audio: no AudioContext');
    expect(formatReport({ ...d, audio: null, rttMs: null })).toContain('rtt n/a');
  });

  it('the room answers a ping outside the game messages', () => {
    expect(parsePing('{"type":"ping","t":123.4}')).toEqual({ type: 'ping', t: 123.4 });
    expect(parsePing('{"type":"ping","t":"x"}')).toBeNull();
    expect(parsePing('{"type":"next"}')).toBeNull();
    expect(parsePing('{"type":"ping","t":1,' + '"x":"'.padEnd(80, 'y') + '"}')).toBeNull();
    // and the game itself never sees one
    expect(parseClientMessage('{"type":"ping","t":1}')).toBeNull();
  });
});
