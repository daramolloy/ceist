// TV remote navigation for the host and watch screens. A TV has arrows, OK and Back (or a
// pointer, like LG's Magic Remote), rarely letter keys: every control is a real <button> or
// <input>, the arrows move the focus to the nearest control in that direction, OK presses it,
// Back closes the settings panel or the in-game toolbar. Pure parts (key names, the spatial
// pick, focus ids) are tested in test/host.test.ts; the DOM parts run in the browser only.

export type Dir = 'up' | 'down' | 'left' | 'right';
export type RemoteKey = Dir | 'ok' | 'back';

/** Back on a TV remote: LG webOS sends keyCode 461, Samsung Tizen 10009; some browsers name it. */
const BACK_KEYS = new Set(['Escape', 'Esc', 'GoBack', 'BrowserBack', 'Back']);
const BACK_CODES = new Set([27, 461, 10009]);
const DIR_KEYS: Record<string, Dir> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  // older TV browsers (and old Edge) use the short names
  Up: 'up', Down: 'down', Left: 'left', Right: 'right',
};
const DIR_CODES: Record<number, Dir> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };

/** What a key does on a remote: an arrow, OK or Back; null for everything else (letters, Space...). */
export function remoteKey(e: { key?: string; keyCode?: number }): RemoteKey | null {
  const k = e.key ?? '';
  if (DIR_KEYS[k]) return DIR_KEYS[k];
  if (BACK_KEYS.has(k)) return 'back';
  if (k === 'Enter' || k === 'Accept' || k === 'Select') return 'ok';
  // some TVs report key "Unidentified" (or nothing) and only a keyCode
  if (!k || k === 'Unidentified') {
    const c = e.keyCode ?? 0;
    if (DIR_CODES[c]) return DIR_CODES[c];
    if (BACK_CODES.has(c)) return 'back';
    if (c === 13) return 'ok';
  }
  return null;
}

/**
 * A remote's media keys: play/pause toggles, play only resumes, pause only pauses. Key names first
 * (Chrome, Android TV and Google TV report MediaPlayPause); keyCodes for TV browsers that send none:
 * 179 MediaPlayPause (Windows, Android), 10252 Samsung Tizen play/pause, 415 play (LG webOS, Tizen),
 * 19 pause (webOS, Tizen, and the Pause key).
 */
export type MediaKey = 'toggle' | 'play' | 'pause';
const MEDIA_KEYS: Record<string, MediaKey> = { MediaPlayPause: 'toggle', MediaPlay: 'play', MediaPause: 'pause', Pause: 'pause' };
const MEDIA_CODES: Record<number, MediaKey> = { 179: 'toggle', 10252: 'toggle', 415: 'play', 19: 'pause' };
export function mediaKey(e: { key?: string; keyCode?: number }): MediaKey | null {
  const k = e.key ?? '';
  if (MEDIA_KEYS[k]) return MEDIA_KEYS[k];
  if (!k || k === 'Unidentified') return MEDIA_CODES[e.keyCode ?? 0] ?? null;
  return null;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The nearest box in a direction from `from` (index into `boxes`, or -1): boxes must lie past
 * `from`'s centre that way; the score is the gap along the direction plus twice the sideways
 * offset (zero when the two overlap sideways), so a control straight ahead beats a closer one
 * off to the side.
 */
export function nearestInDirection(from: Box, boxes: Box[], dir: Dir): number {
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    const horiz = dir === 'left' || dir === 'right';
    const ahead = dir === 'right' ? bx - cx : dir === 'left' ? cx - bx : dir === 'down' ? by - cy : cy - by;
    if (ahead <= 1) return;
    const gap = dir === 'right' ? b.x - (from.x + from.w) : dir === 'left' ? from.x - (b.x + b.w) : dir === 'down' ? b.y - (from.y + from.h) : from.y - (b.y + b.h);
    const side = horiz
      ? Math.max(0, Math.max(b.y, from.y) - Math.min(b.y + b.h, from.y + from.h))
      : Math.max(0, Math.max(b.x, from.x) - Math.min(b.x + b.w, from.x + from.w));
    const score = Math.max(0, gap) + 2 * side + (side > 0 ? 0.001 * Math.abs(horiz ? by - cy : bx - cx) : 0);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** The next value in a row of choices (a segmented level or pace picker), clamped at the ends. */
export function stepChoice<T>(values: readonly T[], current: T, dir: 'left' | 'right'): T {
  const i = values.indexOf(current);
  if (i < 0) return values[0];
  return values[Math.max(0, Math.min(values.length - 1, i + (dir === 'right' ? 1 : -1)))];
}

/** Attributes the focus id is made from (an element, or a stand-in in tests). */
export interface NavLike {
  dataset?: { nav?: string; key?: string };
  tagName?: string;
  type?: string;
  name?: string;
}

/**
 * A stable id for a control, so the focus can come back to "the same" control after the stage
 * is redrawn (render.ts rebuilds its HTML on every state): data-nav, else a radio group (the
 * checked one is focused again), else an input's name, else its data-key.
 */
export function navIdOf(el: NavLike | null | undefined): string | null {
  if (!el) return null;
  if (el.dataset?.nav) return 'nav:' + el.dataset.nav;
  if (el.tagName === 'INPUT' && el.name) return (el.type === 'radio' ? 'radio:' : 'input:') + el.name;
  if (el.dataset?.key) return 'key:' + el.dataset.key;
  return null;
}

// ---------------------------------------------------------------- browser only

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

export function isTextField(el: Element | null): boolean {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable) return true;
  if (el.tagName !== 'INPUT') return false;
  const t = (el as HTMLInputElement).type;
  return !['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color'].includes(t);
}

function visible(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled || el.hidden || el.closest('[hidden], fieldset[disabled]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}

/** The box a control shows on screen: a visually hidden radio uses its label's. */
function boxOf(el: HTMLElement): Box {
  const shown = el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'radio' ? (el.closest('label') ?? el) : el;
  const r = shown.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

function radioVisible(el: HTMLInputElement): boolean {
  if (el.disabled || el.closest('fieldset[disabled]')) return false;
  const lab = el.closest('label');
  return lab ? visible(lab as HTMLElement) : visible(el);
}

/** The controls the arrows can reach in `scope`: one per radio group (its checked one). */
export function focusables(scope: ParentNode): HTMLElement[] {
  const seen = new Set<string>();
  const out: HTMLElement[] = [];
  for (const el of scope.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'radio') {
      const r = el as HTMLInputElement;
      if (seen.has(r.name) || !radioVisible(r)) continue;
      const group = [...scope.querySelectorAll<HTMLInputElement>(`input[type=radio][name="${r.name}"]`)];
      seen.add(r.name);
      out.push(group.find((g) => g.checked) ?? group[0]);
      continue;
    }
    if (visible(el)) out.push(el);
  }
  return out;
}

/** Moves the focus to the nearest control in `dir` within `scope`; false when there is none. */
export function moveFocus(dir: Dir, scope: ParentNode, from: HTMLElement): boolean {
  const all = focusables(scope).filter((el) => el !== from && !(from.tagName === 'INPUT' && (el as HTMLInputElement).name === (from as HTMLInputElement).name && (from as HTMLInputElement).type === 'radio'));
  const i = nearestInDirection(boxOf(from), all.map(boxOf), dir);
  if (i < 0) return false;
  all[i].focus({ preventScroll: true });
  return true;
}

export function findByNavId(scope: ParentNode, id: string): HTMLElement | null {
  const [kind, v] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  const q = (sel: string) => scope.querySelector<HTMLElement>(sel);
  const esc = (s: string) => s.replace(/["\\]/g, '\\$&');
  if (kind === 'nav') return q(`[data-nav="${esc(v)}"]`);
  if (kind === 'radio') return q(`input[type=radio][name="${esc(v)}"]:checked`) ?? q(`input[type=radio][name="${esc(v)}"]`);
  if (kind === 'input') return q(`input[name="${esc(v)}"]`);
  if (kind === 'key') return q(`[data-key="${esc(v)}"]`);
  return null;
}

/** Shows the focus ring only while the remote or keyboard is in use (`html.kbd-nav`); on by default for a TV. */
export function trackInputMode(root: HTMLElement = document.documentElement) {
  root.classList.add('kbd-nav');
  addEventListener('keydown', () => root.classList.add('kbd-nav'), true);
  addEventListener('pointerdown', () => root.classList.remove('kbd-nav'), true);
}

/**
 * Whether the page can go full screen: the Fullscreen API (or its webkit form) is there and enabled.
 * Android WebViews (TV Bro on a Google TV stick) often report it disabled or have no method; then
 * app.ts hides the Full screen buttons rather than show a dead one (and also if a request is refused).
 */
export function canFullscreen(doc: {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  documentElement?: { requestFullscreen?: unknown; webkitRequestFullscreen?: unknown } | null;
}): boolean {
  const el = doc.documentElement;
  const method = !!el && (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function');
  return method && (doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? false) === true;
}
