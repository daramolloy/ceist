// Timmy "Twinkle" Tierney, the host (character sheet: docs/host.md from ticket D).
// Original SVG art: silver quiff, powder-blue three-piece with emerald lapels,
// shamrock pin, orange-and-green paisley tie, white loafers, gold microphone,
// and the gold tooth that twinkles (hence the name).
export const HOST_NAME = 'Timmy "Twinkle" Tierney';
/** HOST_NAME safe inside HTML text and attributes. */
export const HOST_NAME_HTML = HOST_NAME.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** The sparkle on the gold tooth (a four-pointed star; animated in show.css, still under reduced motion). */
const twinkle = `<g class="twinkle" transform="translate(167 130)"><path d="M0-11L2.2-2.2L11 0L2.2 2.2L0 11L-2.2 2.2L-11 0L-2.2-2.2Z" fill="#fff"/><circle r="2.4" fill="#fff8d0"/></g>`;

/** 'cheer' (both arms up, a jump: everyone right, the opening, the winner) and 'shock' (hair on end, jaw on the floor: the blast) are the big-moment poses. */
export const POSES = ['intro', 'correct', 'wrong', 'bomb', 'final', 'outro', 'idle', 'cheer', 'shock'] as const;
export type Pose = (typeof POSES)[number];

const C = { blue: '#8EC5FF', blueDark: '#5E9BE0', emerald: '#00A35C', tangerine: '#FF8A00', gold: '#FFC83D', silver: '#E6E9EF', tan: '#E9A877', tanDark: '#C9855A' };

const mic = (x: number, y: number, rot: number) =>
  `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-6" y="0" width="12" height="40" rx="5" fill="${C.gold}" stroke="#a07800" stroke-width="2"/><ellipse cx="0" cy="-6" rx="12" ry="14" fill="#c9c9c9" stroke="#888" stroke-width="2"/><path d="M-8 -10h16M-9 -4h18" stroke="#888" stroke-width="1.5"/></g>`;
const hand = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="13" fill="${C.tan}" stroke="${C.tanDark}" stroke-width="2"/>`;
const arm = (d: string) => `<path d="${d}" stroke="${C.blue}" stroke-width="26" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${C.blueDark}" stroke-width="2" fill="none" opacity=".35"/>`;

/** Arms (and props) per pose; shoulders at (105,190) and (195,190). */
const ARMS: Record<Pose, string> = {
  intro: arm('M105 190L60 150L30 110') + hand(30, 108) + arm('M195 190L240 150L270 110') + hand(270, 108) + mic(270, 96, 20),
  correct: arm('M105 190L80 250L120 262') + hand(122, 262) + mic(122, 250, -10) + arm('M195 190L250 175L290 168') + hand(292, 168) + `<path d="M300 168h14" stroke="${C.tan}" stroke-width="9" stroke-linecap="round"/>`,
  wrong: arm('M105 190L95 150L130 112') + hand(140, 108) + arm('M195 190L215 250L190 275') + hand(188, 276) + mic(188, 262, 10),
  bomb: arm('M105 190L70 210L78 160') + hand(80, 150) + arm('M195 190L230 210L222 160') + hand(220, 150) + mic(220, 138, 15),
  final: arm('M105 190L70 140L84 92') + hand(86, 92) + arm('M195 190L230 140L216 92') + hand(214, 92) + `<g class="envelope"><rect x="76" y="40" width="148" height="70" rx="6" fill="${C.gold}" stroke="#a07800" stroke-width="3"/><path d="M76 40l74 40 74-40" fill="none" stroke="#a07800" stroke-width="3"/><circle cx="150" cy="80" r="10" fill="#c0262d"/></g>`,
  outro: arm('M105 190L70 240L100 270') + hand(102, 270) + mic(102, 258, -15) + `<g class="wave">${arm('M195 190L240 140L250 90')}${hand(250, 86)}</g>`,
  cheer: arm('M105 190L64 130L52 70') + hand(52, 66) + arm('M195 190L236 130L248 70') + hand(248, 66) + mic(248, 54, 12),
  shock: arm('M105 190L54 170L40 120') + hand(40, 116) + arm('M195 190L246 170L260 120') + hand(260, 116) + mic(40, 104, -25),
  idle: arm('M105 190L80 250L110 280') + hand(112, 280) + mic(112, 268, -5) + arm('M195 190L235 200L190 210') + hand(186, 210) + `<rect x="196" y="203" width="16" height="12" rx="3" fill="${C.gold}"/>`,
};

const paisley = `<g fill="${C.emerald}"><path d="M146 224q8-6 6 4-4 6-6-4z"/><path d="M152 258q8-6 6 4-4 6-6-4z"/><path d="M144 290q8-6 6 4-4 6-6-4z"/></g>`;

export function hostSvg(pose: Pose): string {
  const face =
    pose === 'wrong'
      ? `<path d="M130 112q20-10 40 0" stroke="#5a3a20" stroke-width="5" fill="none" stroke-linecap="round"/><g class="mouth"><path d="M134 140q16-8 32 0" stroke="#7a2a20" stroke-width="5" fill="none" stroke-linecap="round"/></g>`
      : pose === 'bomb' || pose === 'shock'
        ? `<g class="mouth"><ellipse cx="150" cy="140" rx="12" ry="${pose === 'shock' ? 22 : 14}" fill="#7a2a20"/></g><circle cx="135" cy="114" r="7" fill="#fff"/><circle cx="165" cy="114" r="7" fill="#fff"/><circle cx="135" cy="114" r="3" fill="#1b1b2f"/><circle cx="165" cy="114" r="3" fill="#1b1b2f"/>`
        : `<circle cx="136" cy="114" r="5" fill="#1b1b2f"/><circle cx="164" cy="114" r="5" fill="#1b1b2f"/><g class="mouth"><path d="M124 132q26 26 52 0z" fill="#7a2a20"/><path d="M127 133q23 8 46 0v6q-23 7-46 0z" fill="#fff"/><rect x="156" y="133" width="7" height="6" fill="${C.gold}" class="glint"/></g>${twinkle}`;
  const brows = pose === 'wrong' ? '' : `<path class="brows" d="M126 100q10-8 20-2M154 98q10-6 20 2" stroke="#9aa0ab" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  return `<svg class="host-char pose-${pose}" viewBox="0 0 320 440" role="img" aria-label="${HOST_NAME_HTML}, your host">
<g class="body">
<path d="M118 380l-6 36h34l2-36zM176 380l2 36h34l-6-36z" fill="${C.blue}" stroke="${C.blueDark}" stroke-width="2"/>
<ellipse cx="126" cy="420" rx="26" ry="10" fill="#fff" stroke="#bbb" stroke-width="2"/><ellipse cx="196" cy="420" rx="26" ry="10" fill="#fff" stroke="#bbb" stroke-width="2"/>
<path d="M100 186q50-20 120 0l12 200H88z" fill="${C.blue}" stroke="${C.blueDark}" stroke-width="3"/>
<path d="M132 182l18 120 18-120z" fill="#fff"/>
<path d="M132 182l18 60-30 60-14-104zM168 182l-18 60 30 60 14-104z" fill="${C.emerald}"/>
<path d="M144 194h12l6 104-12 14-12-14z" fill="${C.tangerine}"/>${paisley}
<g transform="translate(184 214)" fill="${C.emerald}"><circle cx="0" cy="-5" r="5"/><circle cx="-5" cy="2" r="5"/><circle cx="5" cy="2" r="5"/><path d="M0 4v10" stroke="${C.emerald}" stroke-width="2"/></g>
<circle cx="150" cy="320" r="3" fill="${C.gold}"/><circle cx="150" cy="340" r="3" fill="${C.gold}"/>
</g>
<g class="arms">${ARMS[pose]}</g>
<g class="head">
<rect x="138" y="156" width="24" height="26" fill="${C.tan}"/>
<ellipse cx="150" cy="122" rx="40" ry="46" fill="${C.tan}" stroke="${C.tanDark}" stroke-width="2"/>
<ellipse cx="110" cy="124" rx="7" ry="11" fill="${C.tanDark}"/><ellipse cx="190" cy="124" rx="7" ry="11" fill="${C.tanDark}"/>
<path class="quiff" d="M108 106q-6-44 34-52q50-14 70 22q-16-8-30-4q8 10 4 26q-14-22-44-20q-24 2-34 28z" fill="${C.silver}" stroke="#b9bfcc" stroke-width="2"/>
<path class="curl" d="M148 84q-10 10 0 18q8 4 4-4" stroke="#b9bfcc" stroke-width="4" fill="none" stroke-linecap="round"/>
${brows}${face}
<ellipse cx="150" cy="126" rx="6" ry="8" fill="${C.tanDark}" opacity=".6"/>
</g>
</svg>`;
}
