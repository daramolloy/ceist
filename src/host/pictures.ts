// Picture questions on the TV (docs/levels.md "Picture questions"): the picture frame next to the
// question and its choices, the slow zoom-out, the whole picture at the reveal, and the picture
// round's title card (its icon, rules diagram and dressing). render.ts calls these; pictures.css
// styles them. Everything moves with transform and opacity only (the TV is a weak stick).
import type { QuestionImageView, StateMsg } from '../shared/protocol';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Where the pictures are served from (public/images/q/). */
export const PICTURE_BASE = '/images/q/';
export const pictureUrl = (src: string) => PICTURE_BASE + encodeURIComponent(src);

/** Pictures already asked for, kept referenced so the browser keeps them decoded (a few at most). */
const preloaded = new Map<string, HTMLImageElement>();
const PRELOAD_KEEP = 4;
/**
 * Load and decode the next picture question's picture ahead of time (the state's host-only `nextImage`,
 * during the breather), so it is on screen the moment the question opens. Lazy: one request per picture.
 */
export function preloadPicture(src: string): void {
  if (preloaded.has(src) || typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.src = pictureUrl(src);
  img.decode?.().catch(() => {});
  preloaded.set(src, img);
  while (preloaded.size > PRELOAD_KEEP) preloaded.delete(preloaded.keys().next().value!);
}
/** Test hook: what has been preloaded. */
export const preloadedPictures = () => [...preloaded.keys()];

/** How far in a zoomed picture starts (it pulls out to 1 at ZOOM_END of the answer time). */
export const ZOOM_FROM = 4;
/** The zoom has pulled all the way out by this share of the answer time, so the last moments show it whole. */
export const ZOOM_END = 0.8;

/** Emoji in a puzzle (grapheme clusters, so a family or a flag counts once). */
export function emojiCount(s: string): number {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  if (Seg) return [...new Seg(undefined, { granularity: 'grapheme' }).segment(s)].length;
  return Array.from(s.replace(/\u200d.|\ufe0f/gu, '')).length;
}

/**
 * The picture frame. While the question is live a zoomed picture is drawn close in on its focus and
 * pulls out over the clock (a CSS animation whose delay comes from the server clock, so a redraw keeps
 * it in step); before the clock starts (Timmy reading) it holds fully zoomed. Afterwards it shows whole.
 */
export function pictureFrame(im: QuestionImageView, s: StateMsg, now: number): string {
  const live = s.phase === 'question';
  const z = live && im.zoom ? im.zoom : null;
  const cls = ['pic-frame'];
  let style = '';
  if (im.focus) style += `--fx:${(im.focus[0] * 100).toFixed(1)}%;--fy:${(im.focus[1] * 100).toFixed(1)}%;`;
  if (z) {
    cls.push('zoom');
    const span = Math.max(1000, (z.to - z.from) * ZOOM_END);
    style += `--z0:${ZOOM_FROM};--zt:${Math.round(span)}ms;--zd:${Math.round(z.from - now)}ms;`;
  } else if (!live) cls.push('whole');
  const art = im.src
    ? `<img class="pic-art" src="${esc(pictureUrl(im.src))}" alt="${esc(im.alt)}" decoding="async" draggable="false">`
    : `<div class="pic-art pic-emoji" role="img" aria-label="${esc(im.alt)}" style="--n:${emojiCount(im.emoji ?? '')}">${esc(im.emoji)}</div>`;
  const badge = z ? '<b class="pic-badge" aria-hidden="true">Zooming out…</b>' : '';
  return `<div class="${cls.join(' ')}"${style ? ` style="${style}"` : ''}><div class="pic-clip">${art}</div>${badge}<i class="pic-shine" aria-hidden="true"></i></div>`;
}

// ---------------------------------------------------------------- the picture round's title card

const ICON = (body: string) => `<svg class="ri-svg" viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;
/** A framed picture (hills and the sun) with a magnifying glass. */
export const PICTURE_ICON = ICON(
  '<rect x="8" y="14" width="74" height="60" rx="6" fill="#fff8e8" stroke="#fff" stroke-width="5"/><rect x="14" y="20" width="62" height="48" fill="#7cc4ff"/><circle cx="62" cy="32" r="7" fill="#ffd84a"/><path d="M14 68l20-22 14 14 10-8 18 16z" fill="#3fbf4a"/><circle cx="66" cy="66" r="17" fill="rgba(255,255,255,.35)" stroke="#ffc83d" stroke-width="7"/><path d="M78 78l14 14" stroke="#ffc83d" stroke-width="10" stroke-linecap="round"/>',
);
export const PICTURE_BLURB = 'Say what is in the picture. Some start zoomed right in: the sooner you get it, the more you score.';

const MAG = '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="rgba(255,255,255,.3)" stroke="#ffc83d" stroke-width="6"/><path d="M37 37l16 16" stroke="#ffc83d" stroke-width="9" stroke-linecap="round"/></svg>';
/** A tiny landscape for the rules diagram (original art), zoomed in and pulled out on a loop. */
const SCENE = '<svg viewBox="0 0 160 100" aria-hidden="true"><rect width="160" height="100" fill="#7cc4ff"/><circle cx="122" cy="26" r="12" fill="#ffd84a"/><path d="M0 100V70l40-30 30 24 24-16 66 52z" fill="#3fbf4a"/><path d="M58 100V64h26v36z" fill="#fff"/><path d="M54 66l17-16 17 16z" fill="#e8413a"/><rect x="66" y="80" width="10" height="20" fill="#7a4a2a"/></svg>';

/** The rules diagram: a picture pulls out from close up while the contestants guess, the early one scores most. */
export function pictureDemo(mini: (k: number, extra?: string) => string): string {
  return `<div class="ri-demo demo-picture"><div class="d-frame"><div class="d-scene">${SCENE}</div></div><i class="d-mag">${MAG}</i><b class="d-q">?</b>${mini(0, '<b class="pts">+950</b>')}${mini(1, '<b class="pts">+600</b>')}</div>`;
}

/** The title card dressing: camera flashes popping around the studio and a film strip along the bottom. */
export function pictureDeco(): string {
  const flashes = Array.from({ length: 6 }, (_, k) => `<i class="flash" style="--k:${k}"></i>`).join('');
  return `<div class="ri-deco deco-picture" aria-hidden="true">${flashes}<i class="strip"></i></div>`;
}
