// The end-of-game awards on the TV (the `awards` phase, docs/host-screen.md "Awards"): one card at a
// time, the winner's character striking a pose, the prize dropping in, the stat line, the crowd
// reacting. Pure HTML (render.ts calls awardsScreen); awards.css animates it with transform and
// opacity only. What each award means and says: src/shared/awards.ts.
import { awardInfo, type AwardInfo } from '../shared/awards';
import type { Award, Level, StateMsg } from '../shared/protocol';
import { playerCast } from './castview';
import { shamrockSvg, starSvg } from './fx';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** The gold cup: a shamrock on the front, a shine that sweeps across it (transform only). */
const CUP = `<svg class="pz-cup" viewBox="0 0 160 180" aria-hidden="true"><path d="M40 20h80v40q0 44-40 52-40-8-40-52z" fill="#FFC83D" stroke="#a07800" stroke-width="5"/><path d="M40 32H16q0 40 32 44M120 32h24q0 40-32 44" stroke="#FFC83D" stroke-width="10" fill="none"/><path d="M40 32H16q0 40 32 44M120 32h24q0 40-32 44" stroke="#a07800" stroke-width="3" fill="none"/><rect x="70" y="110" width="20" height="26" fill="#e0a800" stroke="#a07800" stroke-width="4"/><rect x="44" y="136" width="72" height="18" rx="4" fill="#FFC83D" stroke="#a07800" stroke-width="4"/><rect x="34" y="154" width="92" height="20" rx="5" fill="#6b3d12" stroke="#3a1f06" stroke-width="4"/><g transform="translate(58 38) scale(.44)"><path d="M50 52C34 44 30 22 42 18q8-2 8 8 0-10 8-8c12 4 8 26-8 34z M48 54C40 70 18 72 16 60q0-8 9-7-9-4-5-11c6-10 26-4 28 12z M52 54c2-16 22-22 28-12q4 7-5 11 9-1 9 7c-2 12-24 10-32-6z" fill="#14C76A" stroke="#0a7a40" stroke-width="5"/></g><path d="M52 28q-4 30 10 54" stroke="#fff" stroke-width="7" opacity=".45" fill="none" stroke-linecap="round"/></svg>`;
/** A tricolour rosette with two tails (the county-show kind). */
const ROSETTE = `<svg class="pz-rosette" viewBox="0 0 160 200" aria-hidden="true"><path d="M58 100l-22 92 22-14 14 18 10-90z" fill="#169b62" stroke="#0a5a36" stroke-width="4"/><path d="M102 100l22 92-22-14-14 18-10-90z" fill="#ff883e" stroke="#a8501a" stroke-width="4"/><g class="aw-petals">${Array.from({ length: 16 }, (_, k) => `<path d="M80 80l-9-62h18z" transform="rotate(${k * 22.5} 80 80)" fill="${['#169b62', '#fff', '#ff883e'][k % 3]}" stroke="#1b1b2f" stroke-width="2"/>`).join('')}</g><circle cx="80" cy="80" r="40" fill="#FFC83D" stroke="#a07800" stroke-width="5"/><circle cx="80" cy="80" r="30" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 6"/><path d="M80 58l6 14 15 1-12 9 4 15-13-8-13 8 4-15-12-9 15-1z" fill="#fff"/></svg>`;
/** The wooden spoon, with a green bow (it is a prize, after all). */
const SPOON = `<svg class="pz-spoon" viewBox="0 0 120 200" aria-hidden="true"><rect x="52" y="70" width="16" height="124" rx="8" fill="#d69a5b" stroke="#7a4a1a" stroke-width="4"/><ellipse cx="60" cy="44" rx="34" ry="40" fill="#d69a5b" stroke="#7a4a1a" stroke-width="4"/><ellipse cx="50" cy="34" rx="8" ry="14" fill="#fff" opacity=".35"/><path d="M60 98q-30-22-34 2 4 18 34-2 30 20 34 2-4-24-34-2z" fill="#169b62" stroke="#0a5a36" stroke-width="4"/><circle cx="60" cy="98" r="8" fill="#14C76A" stroke="#0a5a36" stroke-width="4"/></svg>`;
const PRIZE: Record<AwardInfo['prize'], string> = { cup: CUP, rosette: ROSETTE, spoon: SPOON };

/** Pre-baked sunburst behind the prize (turned as one small layer, the --clk loop clock). */
const RAYS = `<svg class="aw-rays" viewBox="-100 -100 200 200" aria-hidden="true"><defs><radialGradient id="awfade"><stop offset=".15" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><g fill="url(#awfade)">${Array.from({ length: 12 }, (_, k) => {
  const a = (d: number) => ((k * 30 + d) * Math.PI) / 180;
  return `<path d="M0 0L${(100 * Math.cos(a(-7))).toFixed(1)} ${(100 * Math.sin(a(-7))).toFixed(1)}A100 100 0 0 1 ${(100 * Math.cos(a(7))).toFixed(1)} ${(100 * Math.sin(a(7))).toFixed(1)}z"/>`;
}).join('')}</g></svg>`;

/** The award on screen (awards phase), if any. */
export function currentAward(s: StateMsg): Award | undefined {
  return s.phase === 'awards' ? s.results?.awards?.[s.award ?? 0] : undefined;
}

/** One award card, ready for the stage's centre. `index`/`count` draw the progress dots. */
export function awardCard(s: StateMsg, a: Award, index: number, count: number, level: Level, now: number): string {
  const info = awardInfo(a, level);
  const p = s.players.find((x) => x.id === a.playerId);
  const sparkles = Array.from({ length: 6 }, (_, k) => `<i class="aw-spark" style="--k:${k}">${k % 2 ? shamrockSvg('aw-sh') : starSvg('aw-st')}</i>`).join('');
  const dots = Array.from({ length: count }, (_, k) => `<i class="${k < index ? 'done' : k === index ? 'on' : ''}"></i>`).join('');
  return `<div class="awards${index === 0 ? ' aw-first' : ''}" data-award="${esc(a.id)}">
<div class="aw-head"><span class="aw-irish">Na Gradaim!</span> <span class="aw-english">The Ceist! Awards</span><span class="aw-dots" aria-label="Award ${index + 1} of ${count}">${dots}</span></div>
<div class="aw-card aw-${esc(a.id)} prize-${info.prize}">
<div class="aw-hero"><div class="aw-plinth"></div>${playerCast(s, a.playerId, info.pose, now, 'aw-cast')}</div>
<div class="aw-body"><div class="aw-ribbon"><span>${esc(info.title)}</span></div><div class="aw-name">${esc(p?.name ?? '?')}</div><div class="aw-stat">${esc(info.stat)}</div></div>
<div class="aw-prize">${RAYS}<div class="aw-drop"><div class="aw-swing">${PRIZE[info.prize]}</div></div>${sparkles}</div>
</div></div>`;
}

/** The awards phase's main area. */
export function awardsScreen(s: StateMsg, level: Level, now: number): string {
  const list = s.results?.awards ?? [];
  const i = Math.min(Math.max(0, s.award ?? 0), Math.max(0, list.length - 1));
  const a = list[i];
  return a ? awardCard(s, a, i, list.length, level, now) : `<div class="center-msg">And now, the awards…</div>`;
}
