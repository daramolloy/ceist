// Comic props and the pure helpers behind the show's animated "diagrams": the answer
// breakdown chart, the score race, the steal and pot coin flights. Original SVG art,
// all animation is CSS (show.css) on transform/opacity, particle counts are capped.
import type { Level } from '../shared/protocol';

const svg = (cls: string, vb: string, body: string) => `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${body}</svg>`;

export const shamrockSvg = (cls = 'shamrock') =>
  svg(cls, '0 0 100 100', `<path d="M50 58q4 22 14 34" stroke="#0a7a40" stroke-width="7" fill="none" stroke-linecap="round"/><g fill="#14C76A" stroke="#fff" stroke-width="3"><path d="M50 52C34 44 30 22 42 18q8-2 8 8 0-10 8-8c12 4 8 26-8 34z"/><path d="M48 54C40 70 18 72 16 60q0-8 9-7-9-4-5-11c6-10 26-4 28 12z"/><path d="M52 54c2-16 22-22 28-12q4 7-5 11 9-1 9 7c-2 12-24 10-32-6z"/></g>`);
export const starSvg = (cls = 'star') =>
  svg(cls, '0 0 100 100', `<path d="M50 6l13 28 30 3-23 20 7 30-27-16-27 16 7-30-23-20 30-3z" fill="#FFC21A" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>`);
export const crownSvg = () =>
  svg('crown', '0 0 100 70', `<path d="M8 62L4 14l26 22L50 4l20 32 26-22-4 48z" fill="#FFC83D" stroke="#a07800" stroke-width="4" stroke-linejoin="round"/><circle cx="50" cy="46" r="6" fill="#ff2e4d"/><circle cx="27" cy="50" r="5" fill="#1e7bff"/><circle cx="73" cy="50" r="5" fill="#14c76a"/>`);
export const spoonSvg = () =>
  svg('spoon', '0 0 40 120', `<rect x="16" y="38" width="8" height="78" rx="4" fill="#d69a5b" stroke="#7a4a1a" stroke-width="3"/><ellipse cx="20" cy="22" rx="16" ry="20" fill="#d69a5b" stroke="#7a4a1a" stroke-width="3"/><ellipse cx="15" cy="16" rx="4" ry="7" fill="#fff" opacity=".35"/>`);
export const flameSvg = () =>
  svg('flame', '0 0 60 80', `<path d="M30 4q8 18 20 30 10 16 0 32-8 12-20 12T10 66Q0 50 10 34q4 10 10 12-2-20 10-42z" fill="#FF5A1A"/><path d="M30 30q6 12 11 20 4 10-2 17-4 5-9 5t-9-5q-6-7-2-17 2 7 6 7-2-14 5-27z" fill="#FFC21A"/>`);
export const coinSvg = () =>
  svg('coin', '0 0 40 40', `<circle cx="20" cy="20" r="17" fill="#FFC83D" stroke="#a07800" stroke-width="3"/><path d="M26 13a9 9 0 1 0 0 14M11 18h11M11 23h11" stroke="#a07800" stroke-width="3" fill="none" stroke-linecap="round"/>`);
export const cloudSvg = () =>
  svg('cloud', '0 0 120 96', `<g fill="#8a94a8" stroke="#fff" stroke-width="3"><circle cx="38" cy="40" r="22"/><circle cx="66" cy="30" r="26"/><circle cx="90" cy="44" r="18"/></g><rect x="20" y="40" width="88" height="24" rx="12" fill="#8a94a8"/><g class="face" stroke="#4a5262" stroke-width="3" fill="none" stroke-linecap="round"><path d="M48 50q6-6 12 0M70 48q6-6 12 0"/><path d="M56 60q8-5 16 0"/></g><g stroke="#5AA0FF" stroke-width="5" stroke-linecap="round"><path class="drop" style="--k:0" d="M38 70v9"/><path class="drop" style="--k:1" d="M62 72v9"/><path class="drop" style="--k:2" d="M86 70v9"/></g>`);
export const tumbleweedSvg = () =>
  svg('tumbleweed', '0 0 100 100', `<g fill="none" stroke="#b8925a" stroke-width="4" stroke-linecap="round"><circle cx="50" cy="50" r="40"/><path d="M14 40q36-20 72 10M20 72q30-40 60-52M30 16q10 40 52 64M12 58q40 12 72-34M50 10q-10 50 8 80"/></g>`);
export const potSvg = (cls = 'pot-gold') =>
  svg(cls, '0 0 140 120', `<g class="rainbow" fill="none" stroke-width="7"><path d="M8 70a62 62 0 0 1 124 0" stroke="#ff2e4d"/><path d="M16 70a54 54 0 0 1 108 0" stroke="#ffc21a"/><path d="M24 70a46 46 0 0 1 92 0" stroke="#14c76a"/><path d="M32 70a38 38 0 0 1 76 0" stroke="#1e7bff"/></g><g class="pot-coins" fill="#FFC83D" stroke="#a07800" stroke-width="2.5"><circle cx="50" cy="56" r="12"/><circle cx="72" cy="48" r="12"/><circle cx="92" cy="58" r="12"/><circle cx="62" cy="62" r="12"/><circle cx="82" cy="64" r="12"/></g><path d="M24 66h92q-6 8-2 14 6 26-16 38H42Q20 106 26 80q4-6-2-14z" fill="#1b1b2f" stroke="#000" stroke-width="2"/><rect x="18" y="60" width="104" height="14" rx="7" fill="#2f2f4a" stroke="#000" stroke-width="2"/><path d="M38 84q-2 14 6 24" stroke="#fff" stroke-width="4" opacity=".25" fill="none" stroke-linecap="round"/>`);
/** A '99' (cone, soft-serve, flake) that melts as the countdown value drains (--f, 1 to 0). */
export const coneSvg = () =>
  svg('cone99', '0 0 80 124', `<ellipse class="puddle" cx="40" cy="118" rx="30" ry="5" fill="#fff8ec"/><path d="M18 54h44L40 116z" fill="#e0a85a" stroke="#a8722e" stroke-width="3" stroke-linejoin="round"/><path d="M26 64l24 24M36 58l20 20M24 74l14 14M54 64L30 88M44 58L26 76" stroke="#a8722e" stroke-width="2"/><g class="scoop"><path d="M12 56q-4-34 28-36 32 2 28 36-5 6-9 0-4 9-9 0-5 9-10 0-5 9-9 0-4 7-10 0-4 6-9 0z" fill="#fff8ec" stroke="#e6d6bd" stroke-width="3"/><rect x="44" y="0" width="9" height="34" rx="3" transform="rotate(18 48 18)" fill="#7a4a1a"/></g><path class="drip" d="M24 60q2 8 0 13" stroke="#fff8ec" stroke-width="5" stroke-linecap="round" fill="none"/>`);
/** Soot, frazzled hair and blinking eyes over a player's avatar after the bomb goes off. */
export const sootSvg = () =>
  svg('soot', '0 0 100 100', `<path d="M14 34l-8-14 16 6-2-18 14 12 4-18 10 14 8-16 6 16 12-12-2 18 16-6-8 14" fill="none" stroke="#1b1b2f" stroke-width="5" stroke-linejoin="round"/><circle cx="50" cy="52" r="46" fill="#1b1b2f" opacity=".62"/><circle cx="30" cy="70" r="12" fill="#000" opacity=".35"/><circle cx="74" cy="34" r="10" fill="#000" opacity=".3"/><g class="soot-eyes"><circle cx="38" cy="52" r="9" fill="#fff"/><circle cx="62" cy="52" r="9" fill="#fff"/><circle cx="39" cy="53" r="3.5" fill="#000"/><circle cx="61" cy="53" r="3.5" fill="#000"/></g><path d="M40 72q10-6 20 0" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>`);
export const boltSvg = () => svg('bolt', '0 0 100 100', `<path d="M58 4L18 58h26l-8 38 46-58H54z" fill="#FFC21A" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>`);

/** Confetti-style burst over a podium: shamrocks (stars too for children). Capped at 8 pieces. */
export function burst(level: Level): string {
  const n = level === 'child' ? 8 : 6;
  return `<div class="burst">${Array.from({ length: n }, (_, k) => `<i style="--a:${Math.round((360 / n) * k + (k % 2) * 14)}deg;--k:${k}">${level === 'child' && k % 2 ? starSvg() : shamrockSvg()}</i>`).join('')}</div>`;
}

// ---------------------------------------------------------------- the answer breakdown chart

/** Cheeky label over each answer's bar, from how many players picked it. */
export function chartTags(counts: number[], answer: number, players: number, level: Level): string[] {
  const right = counts[answer] ?? 0;
  const maxWrong = Math.max(0, ...counts.filter((_, i) => i !== answer));
  // the same joke twice on one chart is not a joke: each label kind walks through its own list
  const seen: Record<string, number> = {};
  const one = (key: string, opts: string[]) => opts[(seen[key] = (seen[key] ?? -1) + 1) % opts.length];
  const teenish = level === 'teen';
  const BRAVE = teenish ? ['Bold move', 'Chaotic choice', 'Lone wolf'] : ['The brave one', 'Bold as brass', 'A wild guess'];
  const CROWD = teenish ? ['Group project', 'Herd mentality'] : ['Safety in numbers', 'Herd mentality'];
  const NONE = ['Nobody, sensibly', 'Not a sinner', 'Tumbleweed'];
  return counts.map((c, i) => {
    if (level === 'child') {
      if (i === answer) return c === 0 ? 'Tricky one!' : c >= players && players > 1 ? 'Everyone got it!' : 'Well done!';
      return c > 0 ? 'Good try!' : '';
    }
    const teen = level === 'teen';
    if (i === answer) {
      if (c === 0) return teen ? 'Nobody. Not one.' : 'Nobody! Not one of ye!';
      if (c >= players && players > 1) return 'Too easy, apparently';
      if (c === 1 && players > 2) return teen ? 'Main character' : 'The lone genius';
      return 'The smart money';
    }
    if (c === 0) return one('none', NONE);
    if (c === maxWrong && c >= 2 && c >= right && !seen.popular) return one('popular', ['The popular choice']);
    if (c >= 2) return one('crowd', CROWD);
    return one('brave', BRAVE);
  });
}

// ---------------------------------------------------------------- podium geometry

/** Podium centre x (px) inside the podium row (1540 px wide, centred flex, gap 18). */
export function podiumX(i: number, n: number): number {
  const w = n >= 7 ? 160 : 180;
  return Math.round(770 + (i - (n - 1) / 2) * (w + 18));
}

/** Coins flying in an arc from one point of the podium row to another (steal, pot share). Capped at 6. */
export function coinFlight(x0: number, y0: number, x1: number, y1: number, coins = 5, delay = 0.4): string {
  const n = Math.max(1, Math.min(6, coins));
  const peak = Math.min(y0, y1) - 160 - Math.min(140, Math.abs(x1 - x0) / 5);
  return Array.from({ length: n }, (_, k) => `<i class="fly" style="--x0:${x0}px;--x1:${x1}px;--y0:${y0}px;--y1:${y1}px;--yp:${Math.round(peak)}px;--d:${(delay + k * 0.12).toFixed(2)}s"><b>${coinSvg()}</b></i>`).join('');
}

// ---------------------------------------------------------------- speech bubble timing

/**
 * Comic timing in the speech bubble: a line with a pause ("…" or "..." mid-line) shows the
 * set-up first and drops the punchline after a beat, about as long as it takes to say the set-up.
 */
export function splitPunch(text: string): { setup: string; punch: string; beatMs: number } | null {
  const m = /^(.{8,}?(?:…|\.\.\.))\s+(\S.*)$/s.exec(text);
  if (!m) return null;
  return { setup: m[1], punch: m[2], beatMs: Math.max(700, Math.min(2600, m[1].length * 60)) };
}
