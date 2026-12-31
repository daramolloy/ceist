// The show's set and its big set-pieces (docs/host-screen.md "Studio and set-pieces").
// - The studio (studioHtml): light rigs, chaser bulbs, pulsing panels, a crowd. It is built once
//   by app.ts in a layer behind the redrawn screen, so its loops never restart; app.ts only
//   changes its classes (phase, round, crowd mood).
// - Set-pieces (setPiecesFor): one-shot animations fired from the difference between the last
//   room state and the new one (a bomb hopping to the next holder, the blast, a robbery, a
//   lock-in, confetti, the winner's fanfare). app.ts measures where the podiums are and puts
//   the markup (pieceHtml) in a front layer for a few seconds.
// - The opening (openingHtml): the show's titles when Start is pressed in the lobby.
// All original art. Everything moves with transform/opacity only, on small layers with
// pre-baked gradients (no animated filters, shadows or layout), particle counts are capped.
import type { Level, PlayerView, StateMsg } from '../shared/protocol';
import { awardInfo } from '../shared/awards';
import { avatarSvg } from './avatars';
import { hostSvg, HOST_NAME_HTML } from './character';
import { shamrockSvg, starSvg } from './fx';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n: number) => String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ---------------------------------------------------------------- the studio

/** A crowd row: heads and shoulders, one SVG path per row (a few hundred bytes, drawn once). */
function crowdRow(seed: number, y: number, h: number, fill: string): string {
  let d = '';
  for (let x = -20, k = seed; x < 1960; k++) {
    const w = 52 + ((k * 37) % 26);
    const head = 15 + ((k * 13) % 7);
    const top = y + ((k * 29) % 14);
    // shoulders, then a head
    d += `M${x} ${y + h}V${top + head * 2 + 8}q${w / 2} -${16 + (k % 3) * 4} ${w} 0V${y + h}z`;
    d += `M${x + w / 2 + head} ${top + head}a${head} ${head} 0 1 0 -${head * 2} 0a${head} ${head} 0 1 0 ${head * 2} 0z`;
    x += w - 6;
  }
  return `<path d="${d}" fill="${fill}"/>`;
}
/** Raised arms (and the odd scarf and flag) for a cheer: shown only while the crowd cheers. */
function crowdArms(seed: number, y: number): string {
  let d = '';
  const flags: string[] = [];
  for (let x = 10, k = seed; x < 1940; k++, x += 70 + ((k * 23) % 50)) {
    const lean = ((k * 17) % 30) - 15;
    d += `M${x} ${y}l${lean} -64l9 2l${-lean + 6} 62z`;
    if (k % 5 === 0) flags.push(`<path d="M${x + lean} ${y - 64}h34v20h-34z" fill="${['#169b62', '#fff', '#ff883e'][k % 3]}"/>`);
  }
  return `<path d="${d}" fill="#1a0a3a"/>${flags.join('')}`;
}

/** The studio set, built once (app.ts), behind the screen. */
export function studioHtml(): string {
  const bulbs = (odd: boolean) =>
    Array.from({ length: 30 }, (_, i) => (i % 2 === (odd ? 1 : 0) ? `<circle cx="${32 + i * 64}" cy="10" r="8"/>` : '')).join('');
  const beams = [0, 1, 2, 3].map((k) => `<i class="beam b${k}"><svg viewBox="0 0 200 1000" preserveAspectRatio="none" aria-hidden="true"><path d="M90 0h20l90 1000H0z" fill="url(#beamg)"/></svg></i>`).join('');
  const panels = Array.from({ length: 6 }, (_, k) => `<i class="panel p${k}"></i>`).join('');
  return `<div class="studio-set" aria-hidden="true">
<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="beamg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs></svg>
<div class="panels">${panels}</div>
<div class="arch"></div>
<div class="rig">${beams}</div>
<div class="bulbs"><svg class="on-a" viewBox="0 0 1920 20" aria-hidden="true">${bulbs(false)}</svg><svg class="on-b" viewBox="0 0 1920 20" aria-hidden="true">${bulbs(true)}</svg></div>
<div class="floor"></div>
<div class="crowd"><svg class="arms" viewBox="0 0 1920 120" aria-hidden="true">${crowdArms(3, 112)}</svg><svg class="row back" viewBox="0 0 1920 130" aria-hidden="true">${crowdRow(1, 10, 120, '#241052')}</svg><svg class="row front" viewBox="0 0 1920 130" aria-hidden="true">${crowdRow(7, 30, 100, '#120630')}</svg></div>
</div>`;
}

/** Studio classes for a state: phase and round (the colours and the light show). */
export function studioClass(s: StateMsg | null): string {
  if (!s) return 'studio phase-lobby';
  return `studio phase-${s.phase}${s.round ? ` round-${s.round.kind}` : ''}`;
}

// ---------------------------------------------------------------- set-pieces from state changes

export type Mood = 'cheer' | 'groan' | 'gasp' | 'ovation';
export type SetPiece =
  | { kind: 'crowd'; mood: Mood }
  | { kind: 'confetti'; big: boolean }
  | { kind: 'bomb-hop'; from: string; to: string }
  | { kind: 'boom'; at: string; delta: number }
  | { kind: 'steal'; victim: string; thief: string; amount: number }
  | { kind: 'card'; text: string; style: 'steal' | 'pass' | 'ready' }
  | { kind: 'lockin'; at: string }
  | { kind: 'fanfare' };

/** How long each set-piece's markup stays in the front layer (ms), with a margin. */
export const PIECE_MS: Record<SetPiece['kind'], number> = { crowd: 2600, confetti: 4200, 'bomb-hop': 1300, boom: 3200, steal: 3400, card: 1900, lockin: 1100, fanfare: 6500 };

/** The one-shot animations a change of room state calls for (prev null: the screen just loaded). */
export function setPiecesFor(prev: StateMsg | null, next: StateMsg): SetPiece[] {
  const out: SetPiece[] = [];
  const changed = !prev || prev.phase !== next.phase;
  const has = (id?: string | null) => !!id && next.players.some((p) => p.id === id);
  // the bomb changed hands (same bomb, a new holder): it hops across the podiums
  const from = prev?.bomb?.holderId;
  const to = next.bomb?.holderId;
  if (prev && next.round?.kind === 'bomb' && from && to && from !== to && prev.bomb?.bombNumber === next.bomb?.bombNumber && has(from) && has(to))
    out.push({ kind: 'bomb-hop', from, to });
  // answers coming in on the same question: a lock-in stamp on each new one's podium
  if (prev && next.phase === 'question' && prev.phase === 'question' && prev.question?.id === next.question?.id) {
    const had = new Set(prev.answered ?? []);
    for (const id of next.answered ?? []) if (!had.has(id) && has(id)) out.push({ kind: 'lockin', at: id });
  }
  // the end-of-game awards: the title swooshes in, then each card gets its crowd reaction and confetti
  if (next.phase === 'awards' && (changed || prev?.award !== next.award)) {
    const a = next.results?.awards?.[next.award ?? 0];
    if (changed) out.push({ kind: 'card', text: next.settings?.level === 'child' ? 'Prizes!' : 'Awards!', style: 'ready' });
    if (a) {
      const mood = awardInfo(a, next.settings?.level ?? 'adult').crowd;
      out.push({ kind: 'crowd', mood });
      if (mood !== 'gasp') out.push({ kind: 'confetti', big: false });
    }
    return out;
  }
  if (!changed) return out;
  const r = next.results;
  switch (next.phase) {
    case 'intro':
      out.push({ kind: 'crowd', mood: 'cheer' });
      if (next.round?.index === 0) out.push({ kind: 'confetti', big: false });
      break;
    case 'steal':
      out.push({ kind: 'crowd', mood: 'gasp' }, { kind: 'card', text: 'Steal!', style: 'steal' });
      break;
    case 'pass':
      out.push({ kind: 'crowd', mood: 'gasp' }, { kind: 'card', text: 'Pass it!', style: 'pass' });
      break;
    case 'reveal': {
      const per = r?.perPlayer ?? [];
      const right = per.filter((p) => p.correct).length + (r?.pot?.winners.length ?? 0);
      if (r?.steal?.targetId && has(r.steal.targetId) && has(r.steal.stealerId))
        out.push({ kind: 'steal', victim: r.steal.targetId, thief: r.steal.stealerId, amount: r.steal.amount });
      out.push({ kind: 'crowd', mood: right > 0 ? 'cheer' : 'groan' });
      // everyone right, or the pot shared out: confetti
      const all = next.players.length >= 2 && per.length > 0 && per.filter((p) => p.correct).length === next.players.length;
      if (all || (r?.pot?.winners.length ?? 0) > 0) out.push({ kind: 'confetti', big: false });
      break;
    }
    case 'explode':
      if (r?.explosion && has(r.explosion.playerId)) out.push({ kind: 'boom', at: r.explosion.playerId, delta: r.explosion.delta });
      out.push({ kind: 'crowd', mood: 'gasp' });
      break;
    case 'ready':
      out.push({ kind: 'card', text: next.round?.kind === 'bomb' ? 'Next bomb!' : 'Next up!', style: 'ready' });
      break;
    case 'scores':
      out.push({ kind: 'crowd', mood: 'cheer' });
      break;
    case 'over':
      out.push({ kind: 'crowd', mood: 'ovation' }, { kind: 'fanfare' }, { kind: 'confetti', big: true });
      break;
  }
  return out;
}

/** A point on the stage (px, 1920x1080). */
export interface Pt { x: number; y: number }

const at = (p: Pt) => `--x:${Math.round(p.x)}px;--y:${Math.round(p.y)}px`;

const CONFETTI = ['#169b62', '#fff', '#ff883e', '#ffc83d', '#ff3ea5', '#1e7bff'];
function confetti(big: boolean, level: Level): string {
  const n = big ? 22 : 14;
  const side = (left: boolean) =>
    Array.from({ length: n }, (_, k) => {
      const dx = (left ? 1 : -1) * (180 + ((k * 97) % 620));
      const up = 520 + ((k * 131) % 360);
      const piece = k % 4 === 0 ? (level === 'child' && k % 8 === 0 ? starSvg('cf-svg') : shamrockSvg('cf-svg')) : `<s style="background:${CONFETTI[k % CONFETTI.length]}"></s>`;
      return `<i style="--dx:${dx}px;--up:-${up}px;--r:${(k % 2 ? 1 : -1) * (360 + k * 40)}deg;--d:${((k % 5) * 0.06 + (big && k % 2 ? 0.9 : 0)).toFixed(2)}s"><b>${piece}</b></i>`;
    }).join('');
  return `<div class="sp sp-confetti${big ? ' big' : ''}"><div class="cannon l">${side(true)}</div><div class="cannon r">${side(false)}</div></div>`;
}

const HAND = `<svg class="hand" viewBox="0 0 120 80" aria-hidden="true"><rect x="0" y="30" width="62" height="20" rx="8" fill="#2a2a3a"/><path d="M56 22q30-12 50 4 10 10 0 22-8 8-24 8-18 6-26-4z" fill="#fff" stroke="#1b1b2f" stroke-width="4"/><path d="M80 24q10-4 18 2M80 34q12-2 20 4M78 44q10 2 18 6" stroke="#1b1b2f" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
const SACK = `<svg class="sack" viewBox="0 0 80 80" aria-hidden="true"><path d="M30 14h20l-4 10q26 10 24 34-2 18-30 18T10 58q-2-24 24-34z" fill="#c9a2ff" stroke="#1b1b2f" stroke-width="4"/><path d="M28 10q12 8 24 0" stroke="#1b1b2f" stroke-width="4" fill="none"/><text x="40" y="64" font-size="28" text-anchor="middle" font-weight="900" fill="#1b1b2f">€</text></svg>`;

/** The front-layer markup for one set-piece; `pos` finds a player's avatar on the stage. */
export function pieceHtml(p: SetPiece, pos: (id: string) => Pt | null, level: Level, bomb: (cls?: string) => string): string {
  switch (p.kind) {
    case 'crowd':
      return '';
    case 'confetti':
      return confetti(p.big, level);
    case 'bomb-hop': {
      const a = pos(p.from), b = pos(p.to);
      if (!a || !b) return '';
      const peak = Math.min(a.y, b.y) - 220 - Math.min(140, Math.abs(b.x - a.x) / 6);
      return `<div class="sp sp-hop" style="--x0:${a.x}px;--x1:${b.x}px;--y0:${a.y}px;--y1:${b.y}px;--yp:${Math.round(peak)}px"><i class="arc"><b>${bomb('hopper')}</b></i><em class="whoosh" style="--x:${Math.round((a.x + b.x) / 2)}px;--y:${Math.round(peak - 40)}px">Whoosh!</em></div>`;
    }
    case 'boom': {
      const a = pos(p.at);
      if (!a) return '';
      const debris = Array.from({ length: 10 }, (_, k) => `<b style="--a:${k * 36 + (k % 2) * 12}deg;--k:${k}"></b>`).join('');
      const smoke = Array.from({ length: 6 }, (_, k) => `<s style="--k:${k}"></s>`).join('');
      const word = level === 'child' ? 'POP!' : 'KA-BOOM!';
      return `<div class="sp sp-boom"><i class="flash"></i><div class="spot" style="${at(a)}"><i class="ring"></i><i class="fireball"></i>${debris}${smoke}<em class="kaboom">${word}</em>${p.delta ? `<strong class="sp-num down">-${fmt(p.delta)}</strong>` : ''}</div></div>`;
    }
    case 'steal': {
      const v = pos(p.victim), t = pos(p.thief);
      if (!v || !t) return '';
      const peak = Math.min(v.y, t.y) - 200 - Math.min(140, Math.abs(t.x - v.x) / 6);
      return `<div class="sp sp-steal" style="--vx:${v.x}px;--vy:${v.y}px;--tx:${t.x}px;--ty:${t.y}px;--yp:${Math.round(peak)}px;--flip:${t.x > v.x ? -1 : 1}"><i class="grab"><b>${HAND}<span class="loot">${SACK}</span></b></i><div class="spot" style="${at(v)}"><strong class="stamp">Robbed!</strong><strong class="sp-num down">-${fmt(p.amount)}</strong></div><div class="spot" style="${at(t)}"><strong class="sp-num up">+${fmt(p.amount)}</strong></div></div>`;
    }
    case 'card':
      return `<div class="sp sp-card ${p.style}"><div class="band"></div><div class="card-text">${esc(p.text)}</div></div>`;
    case 'lockin': {
      const a = pos(p.at);
      if (!a) return '';
      return `<div class="sp sp-lock" style="${at(a)}"><i class="ring"></i><strong>${level === 'child' ? 'In!' : 'Locked in!'}</strong></div>`;
    }
    case 'fanfare': {
      const bursts = [
        { x: 520, y: 260, d: 0.6 }, { x: 1460, y: 220, d: 1.1 }, { x: 980, y: 160, d: 1.7 }, { x: 700, y: 330, d: 2.4 }, { x: 1280, y: 340, d: 3 },
      ];
      return `<div class="sp sp-fanfare">${bursts
        .map((b, j) => `<div class="firework" style="--x:${b.x}px;--y:${b.y}px;--d:${b.d}s;--c:${CONFETTI[j % CONFETTI.length]}">${Array.from({ length: 12 }, (_, k) => `<i style="--a:${k * 30}deg"></i>`).join('')}</div>`)
        .join('')}</div>`;
    }
  }
}

// ---------------------------------------------------------------- the opening titles

/** The opening's beats (s): lights, title, the host, then each contestant, then the wipe. */
export const OPENING = { lights: 0.2, title: 1.2, host: 3.0, cast: 4.6, each: 0.75, wipe: 1.0 } as const;
const MAX_CAST = 8;
/** How long the opening runs for this many players (ms). */
export function openingMs(players: number): number {
  const n = Math.min(MAX_CAST, Math.max(0, players));
  return Math.round((OPENING.cast + n * OPENING.each + 0.8 + OPENING.wipe) * 1000);
}
/** When each contestant is introduced (ms from the start), for their sound. */
export function openingCastTimes(players: number): number[] {
  return Array.from({ length: Math.min(MAX_CAST, players) }, (_, k) => Math.round((OPENING.cast + k * OPENING.each) * 1000));
}

/** Should Start play the opening? ?opening=0 never, ?opening=1 always; automated browsers (tests) skip it. */
export function openingWanted(search: string, webdriver: boolean): boolean {
  const v = new URLSearchParams(search).get('opening');
  if (v !== null) return !/^(0|off|false|no)$/i.test(v);
  return !webdriver;
}

/** The opening titles: studio lights up, the title slams in, Timmy's entrance, the contestants one by one. */
/** `art`: a player's character as the podiums draw it (app.ts copies it from the screen), else their avatar. */
export function openingHtml(players: PlayerView[], level: Level, art: (id: string) => string | null = () => null): string {
  const cast = players.slice(0, MAX_CAST);
  const n = cast.length;
  const total = openingMs(n) / 1000;
  const pods = cast
    .map((p, k) => `<div class="op-p" style="--k:${k};--t:${(OPENING.cast + k * OPENING.each).toFixed(2)}s"><div class="op-light"></div><div class="op-av">${art(p.id) ?? avatarSvg(p.avatar)}</div><div class="op-pod"><span>${esc(p.name)}</span></div></div>`)
    .join('');
  const sub = level === 'child' ? 'The quiz where everyone has a go!' : 'The quiz show from your own front room';
  return `<div class="opening" style="--total:${total.toFixed(2)}s;--n:${n}" role="presentation">
<div class="op-black"></div>
<div class="op-beams"><i></i><i></i><i></i><i></i></div>
<div class="op-title"><div class="op-logo">Ceist<span>!</span></div><div class="op-sub">${esc(sub)}</div></div>
<div class="op-host"><div class="op-host-tag">And here's your host… <b>${HOST_NAME_HTML}</b></div>${hostSvg('cheer')}</div>
<div class="op-intro">Tonight's contestants…</div>
<div class="op-cast n${n}">${pods}</div>
<div class="op-skip">Next <kbd>Space</kbd> to skip</div>
<div class="op-wipe"><i></i><i></i><i></i></div>
</div>`;
}
