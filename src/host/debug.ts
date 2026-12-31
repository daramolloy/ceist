// ?debug=1 on /host and /watch: a small corner panel for checking a TV (docs/host-screen.md
// "Debug overlay"): frame rate (median and 1% low over the last 5 s), long frames, the audio
// context (state, latencies, sample rate, underruns, the latency hint asked for), low power, the
// decoded clip cache, the phase, the WebSocket round trip and reconnects, the browser and screen.
// "Copy report" copies the same text the panel shows, so it can also be read out.
// Cheap: frames only push a timestamp; the panel is one <pre> whose text is replaced twice a
// second (no layout reads), and it lives outside the scaled stage.
import { latencyHint } from './audio';

export const debugWanted = (search: string) => {
  const v = new URLSearchParams(search).get('debug');
  return v !== null && !/^(0|off|false|no)$/i.test(v);
};

/** Frames are judged over this window (ms); a gap this long or longer is a long frame. */
export const FRAME_WINDOW_MS = 5000;
export const LONG_FRAME_MS = 50;
/** Gaps over this are the tab hidden or the machine asleep, not a slow page. */
const IGNORE_GAP_MS = 1000;

/** Frame timestamps over the last few seconds: fps median, 1% low and long frames. */
export class FrameMeter {
  private t: number[] = [];
  longTotal = 0;
  private last = 0;

  frame(now: number) {
    const gap = this.last ? now - this.last : 0;
    this.last = now;
    if (gap >= LONG_FRAME_MS && gap < IGNORE_GAP_MS) this.longTotal++;
    this.t.push(now);
    // drop what fell out of the window (amortised: a few at a time)
    let i = 0;
    while (i < this.t.length && now - this.t[i] > FRAME_WINDOW_MS) i++;
    if (i) this.t.splice(0, i);
  }

  summary(): { fps: number; low1: number; long: number; frames: number } {
    const gaps: number[] = [];
    for (let i = 1; i < this.t.length; i++) {
      const g = this.t[i] - this.t[i - 1];
      if (g > 0 && g < IGNORE_GAP_MS) gaps.push(g);
    }
    if (!gaps.length) return { fps: 0, low1: 0, long: 0, frames: this.t.length };
    const sorted = [...gaps].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    // the 1% low: the frame rate of the slowest 1% of frames (the 99th percentile gap)
    const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
    return { fps: 1000 / median, low1: 1000 / p99, long: gaps.filter((g) => g >= LONG_FRAME_MS).length, frames: this.t.length };
  }
}

export interface DebugInfo {
  role: string;
  fps: number;
  low1: number;
  long5s: number;
  longTotal: number;
  audio: {
    state: string;
    baseLatency?: number;
    outputLatency?: number;
    sampleRate?: number;
    /** AudioContext.playbackStats (Chromium): null where the browser lacks it. */
    underruns: { events: number; ms: number } | null;
    hint: string;
    clips: { voice: number; sfx: number; other: number };
  } | null;
  lowpower: boolean;
  phase: string;
  rttMs: number | null;
  reconnects: number;
  online: boolean;
  ua: string;
  screen: string;
}

const ms = (s?: number) => (s == null || !Number.isFinite(s) ? 'n/a' : `${Math.round(s * 1000)} ms`);

/** The report: short lines, the same on the panel and in the clipboard. */
export function formatReport(d: DebugInfo): string {
  const a = d.audio;
  const lines = [
    `Ceist! debug (${d.role})`,
    `fps ${d.fps.toFixed(0)} median, ${d.low1.toFixed(0)} 1% low (5 s)`,
    `long frames >${LONG_FRAME_MS} ms: ${d.long5s} in 5 s, ${d.longTotal} total`,
    a
      ? `audio ${a.state}, ${a.sampleRate ? `${a.sampleRate} Hz` : 'n/a'}, hint ${a.hint}`
      : 'audio: no AudioContext',
    a ? `latency base ${ms(a.baseLatency)}, output ${ms(a.outputLatency)}` : '',
    a ? `underruns ${a.underruns ? `${a.underruns.events} (${Math.round(a.underruns.ms)} ms)` : 'n/a'}` : '',
    a ? `clips decoded: voice ${a.clips.voice}, sfx ${a.clips.sfx}, other ${a.clips.other}` : '',
    `lowpower ${d.lowpower ? 'on' : 'off'}, phase ${d.phase}`,
    `ws ${d.online ? 'open' : 'closed'}, rtt ${d.rttMs == null ? 'n/a' : `${Math.round(d.rttMs)} ms`}, reconnects ${d.reconnects}`,
    `screen ${d.screen}`,
    d.ua,
  ];
  return lines.filter(Boolean).join('\n');
}

interface StatsLike {
  underrunEvents?: number;
  underrunDuration?: number;
}
interface CtxLike {
  state?: string;
  baseLatency?: number;
  outputLatency?: number;
  sampleRate?: number;
  playbackStats?: StatsLike;
}

/** The audio part of the report, from a ShowAudio's `debug` getter. */
export function audioInfo(a: { ctx: unknown; voice: number; sfx: number; clips: number } | null, search: string): DebugInfo['audio'] {
  const c = a?.ctx as CtxLike | null | undefined;
  if (!a || !c) return null;
  let underruns: { events: number; ms: number } | null = null;
  try {
    const st = c.playbackStats;
    // underrunDuration is in seconds
    if (st && typeof st.underrunEvents === 'number') underruns = { events: st.underrunEvents, ms: (st.underrunDuration ?? 0) * 1000 };
  } catch {
    underruns = null;
  }
  const h = latencyHint(search);
  return {
    state: c.state ?? '?',
    baseLatency: c.baseLatency,
    outputLatency: c.outputLatency,
    sampleRate: c.sampleRate,
    underruns,
    hint: typeof h === 'number' ? `${Math.round(h * 1000)} ms` : h,
    clips: { voice: a.voice, sfx: a.sfx, other: a.clips },
  };
}

export interface DebugDeps {
  role: string;
  audio: () => { ctx: unknown; voice: number; sfx: number; clips: number } | null;
  phase: () => string;
  lowpower: () => boolean;
  /** Sends a frame on the room socket; false when it is not open. */
  send: (m: object) => unknown;
  online: () => boolean;
}

/** The overlay. app.ts calls frame() every animation frame, pong() on a pong, reconnected() on each reopen. */
export class DebugOverlay {
  readonly el: HTMLElement;
  private pre: HTMLElement;
  private meter = new FrameMeter();
  private rtt: number | null = null;
  private opens = 0;
  private text = '';
  private timers: number[] = [];

  constructor(private deps: DebugDeps) {
    const el = document.createElement('div');
    el.className = 'debug-panel';
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:fixed;right:8px;top:8px;z-index:99999;max-width:46vw;background:rgba(0,0,0,.78);color:#9f9;font:12px/1.35 ui-monospace,monospace;padding:8px 10px;border-radius:8px;pointer-events:auto;contain:content';
    const pre = document.createElement('pre');
    pre.style.cssText = 'margin:0 0 6px;white-space:pre-wrap;word-break:break-word';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Copy report';
    btn.dataset.nav = 'debug-copy';
    btn.style.cssText = 'font:inherit;padding:4px 10px;border-radius:6px;border:0;background:#9f9;color:#000;cursor:pointer';
    btn.addEventListener('click', () => this.copy(btn));
    el.append(pre, btn);
    this.el = el;
    this.pre = pre;
    // the panel twice a second, a ping every 2 s
    // (the first ping goes when the socket opens: opened())
    this.timers.push(window.setInterval(() => this.update(), 500), window.setInterval(() => this.ping(), 2000));
  }

  frame(t: number) {
    this.meter.frame(t);
  }

  /** The socket opened: the first open is the connection, every later one a reconnect. */
  opened() {
    this.opens++;
    this.ping();
  }

  pong(m: { t: number }) {
    const r = performance.now() - m.t;
    if (r >= 0 && r < 60_000) this.rtt = r;
  }

  info(): DebugInfo {
    const f = this.meter.summary();
    const s = typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : '?';
    return {
      role: this.deps.role,
      fps: f.fps,
      low1: f.low1,
      long5s: f.long,
      longTotal: this.meter.longTotal,
      audio: audioInfo(this.deps.audio(), location.search),
      lowpower: this.deps.lowpower(),
      phase: this.deps.phase(),
      rttMs: this.rtt,
      reconnects: Math.max(0, this.opens - 1),
      online: this.deps.online(),
      ua: navigator.userAgent,
      screen: `${s} window ${innerWidth}x${innerHeight} dpr ${devicePixelRatio}`,
    };
  }

  report(): string {
    return formatReport(this.info());
  }

  private update() {
    const t = this.report();
    if (t !== this.text) this.pre.textContent = this.text = t;
  }

  private ping() {
    this.deps.send({ type: 'ping', t: Math.round(performance.now() * 10) / 10 });
  }

  private copy(btn: HTMLButtonElement) {
    const t = this.report();
    const done = (ok: boolean) => {
      btn.textContent = ok ? 'Copied!' : 'Copy failed: read it out';
      window.setTimeout(() => (btn.textContent = 'Copy report'), 2000);
    };
    const fallback = () => {
      // older WebViews: a hidden textarea and execCommand
      const ta = document.createElement('textarea');
      ta.value = t;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
      done(ok);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(() => done(true), fallback);
    else fallback();
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.el.remove();
  }
}
