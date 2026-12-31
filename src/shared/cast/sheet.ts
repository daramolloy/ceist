// The cast sheet: /host/?preview=cast shows every character with their bio (add &state=win
// for one state on them all), and /host/?preview=cast-states every state on a few of them.
import { CAST } from './roster';
import { CAST_STATES, castHtml, type CastState } from './art';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const css = `<style>
.cast-sheet { position: absolute; inset: 0; padding: 30px 40px; box-sizing: border-box; background: linear-gradient(160deg, #2b0a6e, #14082e 55%, #3a0b4f); font-family: 'Arial Black', system-ui, sans-serif; color: #fff; }
.cast-sheet h1 { margin: 0 0 14px 360px; font-size: 44px; } .cast-sheet h1 span { color: #ffc83d; }
.cast-grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 14px; }
.cast-card { background: rgba(255,255,255,.08); border-radius: 22px; padding: 10px 10px 14px; text-align: center; }
.cast-card .cast { --cw: 190px; margin: 0 auto; }
.cast-card b { display: block; font-size: 21px; margin-top: 4px; color: #ffc83d; }
.cast-card p { margin: 4px 0 0; font: 700 15px/1.25 system-ui, sans-serif; }
.cast-states .cast-grid { grid-template-columns: 150px repeat(9, 1fr); align-items: center; }
.cast-states .cast { --cw: 128px; margin: 0 auto; }
.cast-states .lbl { font-size: 20px; text-align: center; color: #ffc83d; }
</style>`;

export function castSheet(state: CastState = 'idle', now = 0): string {
  const cards = CAST.map((c, i) => `<div class="cast-card">${castHtml(c.id, state, { now, offsetMs: i * 700 })}<b>${esc(c.name)}</b><p>${esc(c.bio)}</p></div>`).join('');
  return `${css}<div class="cast-sheet"><h1>Ceist<span>!</span> The cast</h1><div class="cast-grid">${cards}</div></div>`;
}

export function castStatesSheet(ids = ['granny', 'gull', 'spud', 'dog', 'robot'], now = 0): string {
  const head = `<div></div>${CAST_STATES.map((s) => `<div class="lbl">${s}</div>`).join('')}`;
  const rows = ids.map((id) => `<div class="lbl">${esc(CAST.find((c) => c.id === id)?.name ?? id)}</div>${CAST_STATES.map((s) => castHtml(id, s, { now })).join('')}`).join('');
  return `${css}<div class="cast-sheet cast-states"><h1>Ceist<span>!</span> Cast states</h1><div class="cast-grid">${head}${rows}</div></div>`;
}
