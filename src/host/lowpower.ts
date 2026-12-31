// Low-power mode for weak TV browsers, now opt-in only. The full show (studio set, crowd,
// set-pieces) is built to run on a TV stick: everything animates transform/opacity on small
// layers with pre-baked shadows (show.css, docs/host-screen.md "Animation budget"), so the
// screen keeps every animation by default. ?lowpower=1 gives <html> the class "lowpower":
// show.css stops the decorative loops (studio lights, crowd idle, drips, twinkles; the moments,
// set-pieces, the timer and Timmy's mouth stay) and the per-frame timer updates in app.ts run
// at about 15 a second. ?lowpower=auto brings back the old automatic switch on a screen that
// keeps missing frames; with no flag (or ?lowpower=0) it never switches itself on.

/** A frame this long or longer is a dropped frame (under 20 fps). */
const SLOW_FRAME_MS = 50;
/** Frames are judged in stretches of this long (at least MIN_FRAMES of them). */
const WINDOW_MS = 3000;
const MIN_FRAMES = 10;
/** Frame gaps over this are the tab being hidden or the machine sleeping, not the page being slow. */
const IGNORE_OVER_MS = 1000;
/** No judging in the first seconds: loading, decoding sounds, fonts. */
const WARMUP_MS = 5000;
/** Timer updates in low-power mode: one every this many ms. */
export const LOW_TICK_MS = 66;

export type LowPowerMode = 'on' | 'off' | 'auto';

/** ?lowpower=1 (or on/true/yes, or bare ?lowpower) forces it on; ?lowpower=auto switches it on when the frames drop; else off (the default: full animations). */
export function lowPowerMode(search: string): LowPowerMode {
  const v = new URLSearchParams(search).get('lowpower');
  if (v === null || /^(0|off|false|no)$/i.test(v)) return 'off';
  return /^auto$/i.test(v) ? 'auto' : 'on';
}

/**
 * True when a window of frame gaps (ms) shows a screen that cannot keep up: the median
 * frame is slower than 25 fps, or over a quarter of the frames are dropped (under 20 fps).
 */
export function framesTooSlow(gaps: number[]): boolean {
  const g = gaps.filter((x) => x > 0 && x < IGNORE_OVER_MS);
  if (g.length < MIN_FRAMES) return false;
  const sorted = [...g].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const slow = g.filter((x) => x >= SLOW_FRAME_MS).length;
  return median > 40 || slow / g.length > 0.25;
}

/** Watches the frame rate and switches the page to low power once it is clearly too slow. */
export class LowPower {
  private onV: boolean;
  private gaps: number[] = [];
  private windowMs = 0;
  private last = 0;
  private started = 0;
  private lastTick = -Infinity;

  constructor(
    private mode: LowPowerMode,
    private apply: (on: boolean) => void,
  ) {
    this.onV = mode === 'on';
    apply(this.onV);
  }

  get on() {
    return this.onV;
  }

  /** Call once per animation frame with its timestamp. */
  frame(now: number, visible = true) {
    if (this.mode !== 'auto' || this.onV) return;
    if (!this.started) this.started = now;
    const gap = this.last ? now - this.last : 0;
    this.last = now;
    if (!visible || now - this.started < WARMUP_MS) return;
    this.gaps.push(gap);
    this.windowMs += gap;
    if (this.windowMs < WINDOW_MS || this.gaps.length < MIN_FRAMES) return;
    if (framesTooSlow(this.gaps)) {
      this.onV = true;
      this.apply(true);
      console.info('ceist: this screen is struggling to keep up, switching to low-power animations (?lowpower=auto)');
    }
    this.gaps = [];
    this.windowMs = 0;
  }

  /** True when the per-frame timer work should run on this frame (always, unless in low power). */
  tick(now: number): boolean {
    if (!this.onV) return true;
    if (now - this.lastTick < LOW_TICK_MS) return false;
    this.lastTick = now;
    return true;
  }
}

/** The browser's: the class on <html>, the mode from the URL. */
export function browserLowPower(): LowPower {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  const search = typeof location !== 'undefined' ? location.search : '';
  return new LowPower(lowPowerMode(search), (on) => root?.classList.toggle('lowpower', on));
}
