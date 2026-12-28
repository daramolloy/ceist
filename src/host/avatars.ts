// Original avatar art for the player ids in protocol.ts AVATARS. Simple bold SVG
// badges, readable from the sofa. viewBox 0 0 100 100.
const eye = (x: number, y: number, r = 4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1b1b2f"/><circle cx="${x + 1.3}" cy="${y - 1.3}" r="${r / 3}" fill="#fff"/>`;

const ART: Record<string, { bg: string; body: string }> = {
  sheep: {
    bg: '#7ED957',
    body: `<g fill="#fff">${[[30, 40], [50, 32], [70, 40], [26, 58], [74, 58], [38, 72], [62, 72], [50, 50]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15"/>`).join('')}</g>
<ellipse cx="50" cy="58" rx="15" ry="18" fill="#2a2a3a"/>${eye(44, 54, 3.5)}${eye(56, 54, 3.5)}<path d="M45 66q5 4 10 0" stroke="#fff" stroke-width="2" fill="none"/>`,
  },
  hare: {
    bg: '#FFB347',
    body: `<ellipse cx="38" cy="26" rx="8" ry="24" fill="#b07a4a"/><ellipse cx="62" cy="26" rx="8" ry="24" fill="#b07a4a"/><ellipse cx="38" cy="28" rx="4" ry="17" fill="#f4b6c2"/><ellipse cx="62" cy="28" rx="4" ry="17" fill="#f4b6c2"/>
<circle cx="50" cy="62" r="24" fill="#c48a56"/>${eye(41, 58)}${eye(59, 58)}<path d="M47 68h6l-3 4z" fill="#e8607a"/><path d="M50 72v4M50 76q-5 3-8 0M50 76q5 3 8 0" stroke="#5a3a20" stroke-width="2" fill="none"/>`,
  },
  fox: {
    bg: '#2EC4B6',
    body: `<path d="M22 22l18 22h20l18-22-6 42-22 22-22-22z" fill="#ff7a1a"/><path d="M30 60l20 26 20-26-20 6z" fill="#fff"/><path d="M27 29l10 13M73 29l-10 13" stroke="#3a1a0a" stroke-width="4"/>${eye(40, 56)}${eye(60, 56)}<circle cx="50" cy="80" r="4" fill="#1b1b2f"/>`,
  },
  salmon: {
    bg: '#3D7BFF',
    body: `<path d="M14 50q30-30 62 0q-32 30-62 0z" fill="#ff8c7a"/><path d="M74 50l16-14v28z" fill="#ff6a55"/><path d="M30 44q12-6 24 0" stroke="#ffd1c7" stroke-width="3" fill="none"/>${eye(28, 48)}<path d="M18 54q4 2 6 0" stroke="#7a2a20" stroke-width="2" fill="none"/>`,
  },
  badger: {
    bg: '#B388FF',
    body: `<ellipse cx="50" cy="56" rx="30" ry="28" fill="#eee"/><path d="M28 36q6 22 14 44M72 36q-6 22-14 44" stroke="#222" stroke-width="12" fill="none" stroke-linecap="round"/><circle cx="26" cy="34" r="7" fill="#222"/><circle cx="74" cy="34" r="7" fill="#222"/>${eye(40, 56, 3.5)}${eye(60, 56, 3.5)}<ellipse cx="50" cy="74" rx="6" ry="4" fill="#222"/>`,
  },
  puffin: {
    bg: '#5BC0EB',
    body: `<ellipse cx="50" cy="56" rx="28" ry="32" fill="#1b1b2f"/><ellipse cx="50" cy="48" rx="20" ry="18" fill="#fff"/>${eye(42, 44)}<path d="M54 42l22 6-22 10z" fill="#ff6a00"/><path d="M54 48l18 2" stroke="#ffc21a" stroke-width="3"/><ellipse cx="50" cy="76" rx="16" ry="10" fill="#fff"/>`,
  },
  heron: {
    bg: '#9BE15D',
    body: `<path d="M44 92V60q-12-10 2-26" stroke="#9aa5b8" stroke-width="10" fill="none" stroke-linecap="round"/><circle cx="50" cy="28" r="12" fill="#c9d1de"/><path d="M60 26l30 4-30 4z" fill="#f2b705"/><path d="M42 20q-14-4-20 4" stroke="#1b1b2f" stroke-width="3" fill="none"/>${eye(52, 26, 3)}`,
  },
  seal: {
    bg: '#00B4D8',
    body: `<ellipse cx="50" cy="60" rx="30" ry="26" fill="#7d8597"/>${eye(40, 54, 5)}${eye(60, 54, 5)}<ellipse cx="50" cy="66" rx="7" ry="5" fill="#1b1b2f"/><path d="M36 68h-14M36 72l-12 4M64 68h14M64 72l12 4" stroke="#1b1b2f" stroke-width="1.6"/>`,
  },
  harp: {
    bg: '#FFD23F',
    body: `<path d="M26 86L30 20q30-8 44 22L34 86z" fill="none" stroke="#8a5a00" stroke-width="8" stroke-linejoin="round"/>${[38, 46, 54, 62].map((x, i) => `<path d="M${x} ${28 + i * 3}L${x - 4} ${82 - i * 7}" stroke="#fff6cc" stroke-width="2"/>`).join('')}<circle cx="30" cy="20" r="5" fill="#00A35C"/>`,
  },
  spud: {
    bg: '#F25F5C',
    body: `<path d="M22 54q-2-30 30-32 28 0 28 28 0 30-30 32-26 0-28-28z" fill="#c69c6d"/><circle cx="34" cy="40" r="2" fill="#8a6a40"/><circle cx="66" cy="70" r="2.5" fill="#8a6a40"/><circle cx="60" cy="34" r="1.8" fill="#8a6a40"/>${eye(42, 52)}${eye(60, 52)}<path d="M42 64q9 8 18 0" stroke="#5a3a20" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  },
  currach: {
    bg: '#4ECDC4',
    body: `<path d="M8 66h84" stroke="#1e5fa8" stroke-width="6"/><path d="M14 56q36 22 72 0l-6 10H20z" fill="#2b2b2b"/><path d="M50 56V18" stroke="#6b4a2a" stroke-width="4"/><path d="M52 20l26 30H52z" fill="#fff"/><path d="M10 76q10-6 20 0t20 0 20 0 20 0" stroke="#fff" stroke-width="3" fill="none"/>`,
  },
  teapot: {
    bg: '#FF70A6',
    body: `<ellipse cx="48" cy="60" rx="28" ry="22" fill="#fff"/><path d="M76 56q16-4 10 14-4 8-12 6" stroke="#fff" stroke-width="7" fill="none"/><path d="M22 56l-14-12 4 18z" fill="#fff"/><rect x="38" y="32" width="20" height="8" rx="3" fill="#fff"/><circle cx="48" cy="30" r="4" fill="#00A35C"/><path d="M28 60h40" stroke="#00A35C" stroke-width="4"/>${eye(40, 52, 3)}${eye(56, 52, 3)}`,
  },
};

export function avatarSvg(id: string): string {
  const a = ART[id];
  if (!a) return `<svg class="avatar" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="#ccc"/><text x="50" y="66" font-size="48" text-anchor="middle" font-weight="900" fill="#333">?</text></svg>`;
  return `<svg class="avatar avatar-${id}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="${a.bg}" stroke="#fff" stroke-width="4"/><g>${a.body}</g></svg>`;
}
