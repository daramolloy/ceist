// Original inline-SVG art for the cast (roster.ts): bold flat cartoon, ink outlines, the
// show's palette. Every character is built on one skeleton so the animation states in
// cast.css apply to all of them:
//
//   svg.cast-fig (viewBox 0 0 200 240, feet on y = 230)
//     g.c-tail                      optional (Rasher wags it)
//     g.c-legs > g.c-leg-l, g.c-leg-r   pivot at the hip (inline transform-origin)
//     g.c-body                      torso and clothes
//     g.c-arm-l, g.c-arm-r          pivot at the shoulder; props ride in the hand
//     g.c-head                      pivot at the neck (or the base, for one-piece characters)
//       g.c-eyes > g.c-eye-l, g.c-eye-r   blink / wink (fill-box)
//       g.c-brows > .b-norm, .b-worry
//       g.c-mouth > .m-smile, .m-open, .m-sad   one shown at a time
//     g.c-fx > .fx-star, .fx-bang, .fx-sweat     hidden until a state shows them
//
// No ids, gradients or filters: many copies share a page and a weak TV draws them.
import { CAST, castMember } from './roster';

const O = '#14082e';
const OUT = `stroke="${O}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
const N = 'stroke="none"';

type Box = [x: number, y: number, w: number, h: number];

interface Spec {
  /** Legs (from legs()), or custom groups holding .c-leg-l / .c-leg-r. */
  legs?: string;
  tail?: string;
  body?: string;
  arms?: [string, string];
  /** Drawn first inside the head group (face, hair, hats). */
  head: string;
  /** Inside the head group, over the eyes (glasses). */
  over?: string;
  /** [left x, right x, y, radius] */
  eyes: [number, number, number, number?];
  /** [x, y, width scale]; null: no mouth (the beak does the talking). */
  mouth: [number, number, number?] | null;
  ink?: string;
  /** Head pivot. */
  neck: [number, number];
  /** One-piece characters (spud, teapot, wellie): the arms go over the head group. */
  armsFront?: boolean;
  /** Where the head is (stars, the "!", the sweat drop, and the badge crop). */
  box: Box;
}

const pivot = (x: number, y: number) => `style="transform-origin:${x}px ${y}px"`;

/** A limb: an ink outline under a coloured stroke. */
const limb = (d: string, colour: string, w: number) => `<path d="${d}" fill="none" stroke="${O}" stroke-width="${w + 7}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round"/>`;

interface ArmOpts {
  /** Hand position relative to the shoulder (default down and out). */
  dx?: number;
  dy?: number;
  w?: number;
  /** A wing or flipper instead of an arm. */
  wing?: boolean;
  /** Drawn in the hand (moves with the arm). */
  prop?: string;
  /** Drawn behind the arm (a bag handle). */
  under?: string;
}

function arm(side: 'l' | 'r', sx: number, sy: number, sleeve: string, hand: string, o: ArmOpts = {}): string {
  const k = side === 'l' ? -1 : 1;
  const dx = (o.dx ?? 12) * k;
  const dy = o.dy ?? 38;
  let shape: string;
  if (o.wing) shape = `<path d="M${sx} ${sy - 4}q${22 * k} 10 ${18 * k} 50q${-12 * k} -6 ${-20 * k} -46z" fill="${sleeve}"/>`;
  else shape = limb(`M${sx} ${sy}q${+(dx * 0.7).toFixed(1)} ${+(dy * 0.45).toFixed(1)} ${dx} ${dy}`, sleeve, o.w ?? 11) + `<circle cx="${sx + dx}" cy="${sy + dy}" r="8.5" fill="${hand}"/>`;
  return `<g class="c-arm c-arm-${side}" ${pivot(sx, sy)}>${o.under ?? ''}${shape}${o.prop ?? ''}</g>`;
}

interface LegOpts {
  w?: number;
  sock?: string;
  flare?: boolean;
  web?: boolean;
  /** Shoe colour for a little bow on top (tap shoes). */
  bow?: string;
}

function legs(x1: number, x2: number, top: number, colour: string, shoe: string, o: LegOpts = {}): string {
  const bottom = 224;
  const one = (side: 'l' | 'r', x: number) => {
    const k = side === 'l' ? -1 : 1;
    let s = '';
    if (o.flare) s += `<path d="M${x - 6} ${top}h12l${6 * k + 4} ${bottom - top - 2}h-${24}z" fill="${colour}"/>`;
    else s += limb(`M${x} ${top}L${x + 2 * k} ${bottom - 4}`, colour, o.w ?? 11);
    if (o.sock) s += limb(`M${x + 1.2 * k} ${bottom - 22}L${x + 2 * k} ${bottom - 6}`, o.sock, (o.w ?? 11) - 1);
    if (o.web) s += `<path d="M${x + 2 * k} ${bottom - 4}l${14 * k} 8l${-6 * k} 2l${-4 * k} -3l${-4 * k} 3l${-4 * k} -3z" fill="${shoe}"/>`;
    else s += `<path d="M${x - 7 + 7 * k} ${bottom + 2}q0-12 ${10 * k} -12q${12 * k} 0 ${14 * k} 12z" fill="${shoe}"/>`;
    if (o.bow) s += `<path d="M${x + 4 * k} ${bottom - 8}l-5 -4v8zM${x + 4 * k} ${bottom - 8}l5 -4v8z" fill="${o.bow}" stroke-width="2"/>`;
    return `<g class="c-leg c-leg-${side}" ${pivot(x, top)}>${s}</g>`;
  };
  return `<g class="c-legs">${one('l', x1)}${one('r', x2)}</g>`;
}

function eyes(lx: number, rx: number, y: number, r = 7, ink = O): string {
  const eye = (side: 'l' | 'r', x: number) =>
    `<g class="c-eye c-eye-${side}"><circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke-width="2.5"/><circle cx="${(x + r * 0.15).toFixed(1)}" cy="${(y + r * 0.12).toFixed(1)}" r="${(r * 0.55).toFixed(1)}" fill="${O}" ${N}/><circle cx="${(x + r * 0.38).toFixed(1)}" cy="${(y - r * 0.2).toFixed(1)}" r="${(r * 0.2).toFixed(1)}" fill="#fff" ${N}/></g>`;
  const t = y - r - 4;
  const brows = `<g class="c-brows" fill="none" stroke="${ink}" stroke-width="3"><path class="b-norm" d="M${lx - r} ${t}q${r} -5 ${2 * r} 0M${rx - r} ${t}q${r} -5 ${2 * r} 0"/><path class="b-worry" d="M${lx - r} ${t + 1}L${lx + r} ${t - 5}M${rx - r} ${t - 5}L${rx + r} ${t + 1}"/></g>`;
  return `<g class="c-eyes">${eye('l', lx)}${eye('r', rx)}</g>${brows}`;
}

function mouth(x: number, y: number, w = 1, ink = O): string {
  const f = (n: number) => +(n * w).toFixed(1);
  return `<g class="c-mouth" stroke="${ink}"><path class="m-smile" d="M${x - f(10)} ${y}q${f(10)} ${f(9)} ${f(20)} 0" fill="none" stroke-width="3.5"/><g class="m-open"><path d="M${x - f(11)} ${y - 2}q${f(11)} ${f(20)} ${f(22)} 0z" fill="#6a1a28" stroke-width="3"/><ellipse cx="${x}" cy="${y + f(5)}" rx="${f(5)}" ry="${f(2.5)}" fill="#ff7a8a" ${N}/></g><path class="m-sad" d="M${x - f(9)} ${y + f(6)}q${f(9)} ${f(-9)} ${f(18)} 0" fill="none" stroke-width="3.5"/></g>`;
}

const star = (x: number, y: number, s: number) =>
  `<g class="fx-star"><path d="M${x} ${y - s}L${x + s * 0.28} ${y - s * 0.28}L${x + s} ${y}L${x + s * 0.28} ${y + s * 0.28}L${x} ${y + s}L${x - s * 0.28} ${y + s * 0.28}L${x - s} ${y}L${x - s * 0.28} ${y - s * 0.28}Z" fill="#FFC83D" stroke-width="2"/></g>`;

function fx([x, y, w, h]: Box): string {
  const by = Math.max(14, y - 14);
  const cx = x + w / 2;
  const bang = `<g class="fx-bang"><path d="M${cx} ${by - 16}l5 9 10-4-3 10 10 4-10 4 3 10-10-4-5 9-5-9-10 4 3-10-10-4 10-4-3-10 10 4z" fill="#FFF04D" stroke-width="2.5"/><path d="M${cx} ${by - 7}v8" stroke-width="4"/><circle cx="${cx}" cy="${by + 6}" r="2" fill="${O}" ${N}/></g>`;
  const sweat = `<g class="fx-sweat"><path d="M${x + w + 2} ${y + h * 0.3}q8 11 0 17q-8-6 0-17z" fill="#8FD8FF" stroke-width="2"/></g>`;
  return `<g class="c-fx">${star(x - 8, y + 24, 10)}${star(x + w + 8, y + 34, 8)}${star(x + w - 4, y - 2, 7)}${bang}${sweat}</g>`;
}

function build(id: string, s: Spec): string {
  const [ex1, ex2, ey, er] = s.eyes;
  const ink = s.ink ?? O;
  const face = eyes(ex1, ex2, ey, er ?? 7, ink) + (s.mouth ? mouth(s.mouth[0], s.mouth[1], s.mouth[2] ?? 1, ink) : '');
  const head = `<g class="c-head" ${pivot(s.neck[0], s.neck[1])}>${s.head}${face}${s.over ?? ''}</g>`;
  const arms = s.arms ? s.arms.join('') : '';
  const body = `<g class="c-body">${s.body ?? ''}</g>`;
  const tail = s.tail ? `<g class="c-tail">${s.tail}</g>` : '';
  const inner = s.armsFront ? `${tail}${s.legs ?? ''}${body}${head}${arms}` : `${tail}${s.legs ?? ''}${body}${arms}${head}`;
  return `<g ${OUT}>${inner}${fx(s.box)}</g>`;
}

// ------------------------------------------------------------------ the cast

const SPECS: Record<string, () => Spec> = {
  sheep: () => {
    const g = '#14C76A';
    const face = '#4A4A5C';
    return {
      legs: legs(88, 112, 188, face, '#1B1B2F', { w: 9 }),
      body: `<path d="M64 126q36-14 72 0l6 64q-42 12-84 0z" fill="${g}"/><path d="M61 150h78l1.2 12H59.8zM59.4 174h81.2l1 12q-42 8-83.2 0z" fill="#fff" stroke-width="2"/><path d="M64 126q36-14 72 0l6 64q-42 12-84 0z" fill="none"/><circle cx="88" cy="123" r="8" fill="#fff"/><circle cx="100" cy="120" r="8" fill="#fff"/><circle cx="112" cy="123" r="8" fill="#fff"/>`,
      arms: [arm('l', 66, 134, g, face), arm('r', 134, 134, g, face)],
      head: `<ellipse cx="70" cy="84" rx="14" ry="6" transform="rotate(-20 70 84)" fill="${face}"/><ellipse cx="130" cy="84" rx="14" ry="6" transform="rotate(20 130 84)" fill="${face}"/>${[[76, 62], [90, 48], [110, 46], [126, 58], [132, 76], [68, 78]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="16" fill="#fff"/>`).join('')}<ellipse cx="100" cy="86" rx="24" ry="29" fill="${face}"/>${[[86, 60], [100, 55], [114, 60]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#fff"/>`).join('')}`,
      eyes: [90, 110, 82, 7.5],
      mouth: [100, 100, 0.8],
      ink: '#fff',
      neck: [100, 118],
      box: [64, 32, 72, 84],
    };
  },
  granny: () => {
    const skin = '#F6C7A5';
    const card = '#B388FF';
    const bag = `<path d="M128 176Q140 146 172 176" fill="none" stroke="#7A1A2A" stroke-width="6"/><rect x="120" y="172" width="60" height="50" rx="12" fill="#E0263A"/><path d="M124 186h52" stroke="#A3122A" stroke-width="3"/><rect x="143" y="166" width="14" height="10" rx="3" fill="#FFC83D" stroke-width="2.5"/><rect x="164" y="160" width="9" height="16" rx="3" fill="#9AA5B8" stroke-width="2.5"/>`;
    return {
      legs: legs(91, 109, 196, '#D9A88A', '#3A2A2A', { w: 12 }),
      body: `<path d="M68 166h64l9 36q-41 8-82 0z" fill="#8A7560"/><path d="M78 168l-4 32M100 168v34M122 168l4 32M64 184h72" stroke="#6A5540" stroke-width="2"/><path d="M70 124q30-12 60 0l5 50H65z" fill="${card}"/><path d="M100 120v54" stroke-width="2.5"/>${[138, 150, 162].map((y) => `<circle cx="104" cy="${y}" r="2.6" fill="#FFC83D" stroke-width="1.5"/>`).join('')}${[86, 93, 100, 107, 114].map((x, i) => `<circle cx="${x}" cy="${124 + [0, 4, 5.5, 4, 0][i]}" r="2.8" fill="#fff" stroke-width="1.5"/>`).join('')}`,
      arms: [arm('l', 72, 130, card, skin), arm('r', 128, 130, card, skin, { prop: bag })],
      head: `<circle cx="100" cy="38" r="13" fill="#EEF0F5"/><ellipse cx="100" cy="80" rx="26" ry="28" fill="${skin}"/><path d="M73 78q-6-34 27-36q33 2 27 36q-8-17-27-17t-27 17z" fill="#EEF0F5"/><circle cx="74" cy="80" r="8" fill="#EEF0F5"/><circle cx="126" cy="80" r="8" fill="#EEF0F5"/><circle cx="82" cy="94" r="5" fill="#FF9AA8" ${N}/><circle cx="118" cy="94" r="5" fill="#FF9AA8" ${N}/>`,
      over: `<g fill="#fff" fill-opacity=".2" stroke="#7A2CFF" stroke-width="3"><circle cx="90" cy="82" r="9.5"/><circle cx="110" cy="82" r="9.5"/><path d="M99.5 82h1" /></g>`,
      eyes: [90, 110, 82, 5.5],
      mouth: [100, 98, 0.8],
      neck: [100, 118],
      box: [70, 24, 60, 84],
    };
  },
  gull: () => {
    const grey = '#9AA5B8';
    const chips = `<path d="M38 172h24l-12 30z" fill="#FF2E4D"/><path d="M44 172v-12M50 172v-15M56 172v-11" stroke="#FFC83D" stroke-width="5"/><path d="M38 172h24l-12 30z" fill="none"/><path d="M44 182l12 0" stroke="#fff" stroke-width="2"/>`;
    return {
      legs: legs(92, 108, 192, '#FF9A1A', '#FF9A1A', { w: 5, web: true }),
      tail: `<path d="M68 172l-26 20 30-4z" fill="${grey}"/>`,
      body: `<ellipse cx="100" cy="160" rx="38" ry="42" fill="#fff"/>`,
      arms: [arm('l', 66, 140, grey, grey, { wing: true, prop: chips }), arm('r', 134, 140, grey, grey, { wing: true })],
      head: `<circle cx="100" cy="82" r="31" fill="#fff"/><path d="M86 96q14-8 28 0l-14 18z" fill="#FFC21A"/><circle cx="104" cy="104" r="2.6" fill="#E0263A" ${N}/>`,
      eyes: [89, 111, 78, 7],
      mouth: null,
      neck: [100, 118],
      box: [68, 50, 64, 64],
    };
  },
  tourist: () => {
    const skin = '#F2B48F';
    const ponch = '#FFD23F';
    const brolly = `<path d="M146 170L156 96" stroke-width="4"/><path d="M130 98q26 18 52 0l-8-16q-18 9-36 0z" fill="#1E7BFF"/><path d="M146 87l2 13M164 88l-4 12" stroke="#0A4BB0" stroke-width="2"/>`;
    return {
      legs: legs(91, 109, 194, skin, '#8A5A2A', { w: 10, sock: '#fff' }),
      body: `<path d="M100 112L52 196q48 12 96 0z" fill="${ponch}"/><path d="M100 120L66 190" stroke="#E0B000" stroke-width="2.5"/><path d="M82 124q18 34 36 0" fill="none" stroke-width="3"/><rect x="88" y="148" width="24" height="17" rx="4" fill="#2B2B3A"/><circle cx="100" cy="156.5" r="5" fill="#8FD8FF" stroke-width="2"/>`,
      arms: [arm('l', 78, 134, ponch, skin), arm('r', 122, 134, ponch, skin, { dx: 22, dy: 36, prop: brolly })],
      head: `<ellipse cx="100" cy="80" rx="34" ry="36" fill="${ponch}"/><ellipse cx="100" cy="85" rx="24" ry="26" fill="${skin}"/><circle cx="83" cy="95" r="5" fill="#FF8A8A" ${N}/><circle cx="117" cy="95" r="5" fill="#FF8A8A" ${N}/><path d="M86 116l-2 8M114 116l2 8" stroke-width="2.5"/><g class="drizzle"><path d="M78 16q-12 0-12 10t12 10h44q12 0 12-10t-12-10q-4-12-22-10q-18-2-22 10z" fill="#C9D1DE"/><path d="M84 42l-3 8M100 42l-3 8M116 42l-3 8" stroke="#5BC0EB" stroke-width="3"/></g>`,
      eyes: [91, 109, 82, 6.5],
      mouth: [100, 99, 0.8],
      neck: [100, 118],
      box: [66, 44, 68, 74],
    };
  },
  spud: () => {
    const tan = '#C69C6D';
    return {
      legs: legs(88, 112, 186, '#7A2CFF', '#fff', { flare: true }),
      arms: [arm('l', 66, 128, tan, tan, { w: 9 }), arm('r', 134, 128, tan, tan, { w: 9 })],
      armsFront: true,
      head: `<path d="M62 122q-6-72 40-76q42 2 40 68q2 72-42 76q-40-2-38-68z" fill="${tan}"/>${[[76, 70, 2.5], [126, 150, 3], [120, 64, 2], [80, 160, 2.2]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#8A6A40" ${N}/>`).join('')}<path d="M84 116q16 18 32 0" fill="none" stroke="#FFC83D" stroke-width="3"/><circle cx="100" cy="138" r="10" fill="#D8DDE8"/><path d="M91 134h18M91 142h18M96 129v18M104 129v18" stroke="#9AA5B8" stroke-width="1.5"/><g fill="#FF3EA5" stroke-width="2.5"><path d="M86 50l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/><path d="M114 50l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/></g>`,
      eyes: [90, 110, 84, 7],
      mouth: [100, 103, 0.9],
      neck: [100, 196],
      box: [62, 44, 76, 80],
    };
  },
  teapot: () => {
    const white = '#F4F6FB';
    return {
      legs: legs(90, 110, 182, '#DDE2EE', '#FF3EA5', { w: 9 }),
      arms: [arm('l', 62, 146, white, white, { w: 9 }), arm('r', 138, 146, white, white, { w: 9 })],
      armsFront: true,
      head: `<path d="M62 112q-28 2-24 30t26 18" fill="none" stroke="${O}" stroke-width="13"/><path d="M62 112q-28 2-24 30t26 18" fill="none" stroke="${white}" stroke-width="6"/><path d="M138 130q20-2 26-30l11 4q-4 34-36 44z" fill="${white}"/><path d="M170 92q-7-8 0-14t0-14M182 96q-6-6 0-12" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/><ellipse cx="100" cy="142" rx="44" ry="44" fill="${white}"/><ellipse cx="100" cy="100" rx="28" ry="8" fill="${white}"/><circle cx="100" cy="88" r="7" fill="#FF3EA5"/>${[[76, 162], [124, 166], [100, 178]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#FF3EA5" stroke-width="2"/><path d="M${x + 6} ${y + 2}q6 0 8-5" fill="none" stroke="#14C76A" stroke-width="3"/>`).join('')}`,
      eyes: [88, 112, 126, 7.5],
      mouth: [100, 144, 1],
      neck: [100, 186],
      box: [62, 82, 76, 70],
    };
  },
  puffin: () => {
    const black = '#1B1B2F';
    return {
      legs: legs(90, 110, 194, '#FF7A1A', '#FF7A1A', { w: 6, web: true }),
      body: `<ellipse cx="100" cy="160" rx="36" ry="40" fill="${black}" stroke="#4A4A6A"/><ellipse cx="100" cy="166" rx="24" ry="30" fill="#fff"/>`,
      arms: [arm('l', 68, 138, black, black, { wing: true }), arm('r', 132, 138, black, black, { wing: true })],
      head: `<circle cx="100" cy="84" r="31" fill="${black}" stroke="#4A4A6A"/><ellipse cx="100" cy="86" rx="23" ry="21" fill="#fff"/><path d="M86 96q14-10 28 0l-14 24z" fill="#FF6A00"/><path d="M89 100q11-7 22 0" fill="none" stroke="#FFC21A" stroke-width="3"/><path d="M86 96q14-7 28 0" fill="none" stroke="#9AA5B8" stroke-width="3"/><path d="M84 58q16-12 32 0v6H84z" fill="#fff"/><path d="M84 64h32" stroke="#1E7BFF" stroke-width="4"/>`,
      eyes: [89, 111, 82, 6.5],
      mouth: null,
      neck: [100, 120],
      box: [68, 46, 64, 70],
    };
  },
  wellie: () => {
    const g = '#00A35C';
    return {
      arms: [arm('l', 70, 132, '#007A45', '#FFC83D', { w: 8 }), arm('r', 126, 132, '#007A45', '#FFC83D', { w: 8 })],
      armsFront: true,
      head: `<path d="M100 54v-22" stroke="#14C76A" stroke-width="4"/>${[0, 60, 120, 180, 240, 300].map((a) => `<ellipse cx="100" cy="22" rx="5" ry="10" transform="rotate(${a} 100 30)" fill="#fff" stroke-width="2"/>`).join('')}<circle cx="100" cy="30" r="5" fill="#FFC21A" stroke-width="2"/><path d="M70 66h56v112h34q16 0 16 20v22H70z" fill="${g}"/><path d="M66 60h64v16H66z" fill="#007A45"/><path d="M70 214h106v8H70z" fill="#2B2B3A"/><path d="M78 200q8-6 14 2M150 192q6-6 12 2" fill="none" stroke="#7A4A20" stroke-width="4"/>`,
      eyes: [88, 110, 108, 7.5],
      mouth: [99, 130, 1],
      neck: [104, 222],
      box: [66, 76, 64, 70],
    };
  },
  badger: () => {
    const grey = '#9AA0AD';
    const mustard = '#E0A030';
    const books = `<g stroke-width="2.5"><rect x="28" y="168" width="34" height="9" rx="2" fill="#E0263A"/><rect x="30" y="159" width="30" height="9" rx="2" fill="#1E7BFF"/><rect x="27" y="150" width="34" height="9" rx="2" fill="#14C76A"/></g>`;
    return {
      legs: legs(90, 110, 194, '#2A2A33', '#FF9AD0', { w: 11 }),
      body: `<ellipse cx="100" cy="160" rx="34" ry="38" fill="${grey}"/><path d="M90 124v72q10 4 20 0v-72z" fill="#fff" stroke="none"/><path d="M68 140q2-18 22-18v74q-12 0-20-6zM132 140q-2-18-22-18v74q12 0 20-6z" fill="${mustard}"/>`,
      arms: [arm('l', 70, 134, mustard, '#2A2A33', { dx: 24, dy: 32, prop: books }), arm('r', 130, 134, mustard, '#2A2A33')],
      head: `<circle cx="74" cy="60" r="9" fill="#2A2A33"/><circle cx="126" cy="60" r="9" fill="#2A2A33"/><ellipse cx="100" cy="84" rx="31" ry="29" fill="#fff"/><path d="M86 58q-8 22 0 44M114 58q8 22 0 44" fill="none" stroke="#2A2A33" stroke-width="11"/><ellipse cx="100" cy="100" rx="7" ry="5" fill="#2A2A33"/>`,
      over: `<g fill="#fff" fill-opacity=".2" stroke="#FF3EA5" stroke-width="3"><circle cx="88" cy="83" r="11"/><circle cx="112" cy="83" r="11"/><path d="M99 82h2"/></g>`,
      eyes: [88, 112, 83, 6],
      mouth: [100, 110, 0.7],
      neck: [100, 120],
      box: [66, 50, 68, 66],
    };
  },
  hare: () => {
    const fur = '#B07A4A';
    return {
      legs: legs(88, 112, 192, fur, '#FF2E4D', { w: 11 }),
      body: `<ellipse cx="100" cy="160" rx="32" ry="38" fill="${fur}"/><path d="M76 132q24-10 48 0l4 52q-28 8-56 0z" fill="#14C76A"/><rect x="88" y="146" width="24" height="22" rx="3" fill="#fff" stroke-width="2.5"/><path d="M98 152l4-3v16" fill="none" stroke-width="3"/>`,
      arms: [arm('l', 72, 136, fur, '#D9A77A'), arm('r', 128, 136, fur, '#D9A77A')],
      head: `<ellipse cx="86" cy="34" rx="9" ry="28" transform="rotate(-10 86 34)" fill="${fur}"/><ellipse cx="86" cy="36" rx="4" ry="19" transform="rotate(-10 86 36)" fill="#F4B6C2" ${N}/><ellipse cx="114" cy="34" rx="9" ry="28" transform="rotate(10 114 34)" fill="${fur}"/><ellipse cx="114" cy="36" rx="4" ry="19" transform="rotate(10 114 36)" fill="#F4B6C2" ${N}/><ellipse cx="100" cy="86" rx="26" ry="28" fill="${fur}"/><path d="M75 70q25-10 50 0v8q-25-10-50 0z" fill="#FF2E4D"/><ellipse cx="100" cy="100" rx="14" ry="10" fill="#F3E6D8"/><path d="M96 94h8l-4 4z" fill="#E8607A" stroke-width="2"/><path d="M96 101h8v7h-8z" fill="#fff" stroke-width="2"/>`,
      eyes: [89, 111, 84, 6.5],
      mouth: null,
      neck: [100, 120],
      box: [72, 12, 56, 100],
    };
  },
  cow: () => {
    return {
      legs: legs(88, 112, 192, '#fff', '#1B1B2F', { w: 11, bow: '#FF3EA5' }),
      body: `<ellipse cx="100" cy="156" rx="34" ry="34" fill="#fff"/><path d="M76 136q10-6 14 6t-8 10q-10-4-6-16zM116 160q10-8 16 2t-6 14q-12-2-10-16z" fill="#1B1B2F" ${N}/><path d="M64 176l8-10 8 10 8-10 8 10 8-10 8 10 8-10 8 10 8-10 8 10v10H64z" fill="#FF9AD0"/>`,
      arms: [arm('l', 70, 136, '#fff', '#1B1B2F'), arm('r', 130, 136, '#fff', '#1B1B2F')],
      head: `<path d="M80 60q-8-12 2-16M120 60q8-12-2-16" fill="none" stroke="#F3E6C8" stroke-width="6"/><ellipse cx="68" cy="74" rx="12" ry="6" transform="rotate(-15 68 74)" fill="#fff"/><ellipse cx="132" cy="74" rx="12" ry="6" transform="rotate(15 132 74)" fill="#fff"/><ellipse cx="100" cy="80" rx="28" ry="27" fill="#fff"/><path d="M104 58q16-2 20 14t-12 14q-12-10-8-28z" fill="#1B1B2F" ${N}/><ellipse cx="100" cy="100" rx="19" ry="11" fill="#FFB3C6"/><ellipse cx="93" cy="99" rx="2.5" ry="3.5" fill="#B8607A" ${N}/><ellipse cx="107" cy="99" rx="2.5" ry="3.5" fill="#B8607A" ${N}/>${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="134" cy="50" rx="3.5" ry="7" transform="rotate(${a} 134 56)" fill="#fff" stroke-width="2"/>`).join('')}<circle cx="134" cy="56" r="3.5" fill="#FFC21A" stroke-width="1.5"/>`,
      eyes: [89, 111, 78, 6.5],
      mouth: [100, 105, 0.6],
      neck: [100, 118],
      box: [66, 44, 68, 70],
    };
  },
  seal: () => {
    const grey = '#7D8597';
    const dark = '#5A6273';
    const flippers = `<g class="c-legs"><g class="c-leg c-leg-l" ${pivot(88, 200)}><path d="M90 198q-10 18-30 26q10-14 14-30z" fill="${dark}"/></g><g class="c-leg c-leg-r" ${pivot(112, 200)}><path d="M110 198q10 18 30 26q-10-14-14-30z" fill="${dark}"/></g></g>`;
    return {
      legs: flippers,
      body: `<path d="M66 204q-10-62 34-82q44 20 34 82q-34 10-68 0z" fill="${grey}"/><ellipse cx="100" cy="176" rx="22" ry="22" fill="#A9B0BF" ${N}/><ellipse cx="100" cy="170" rx="44" ry="11" fill="none" stroke="${O}" stroke-width="16"/><ellipse cx="100" cy="170" rx="44" ry="11" fill="none" stroke="#FF2E4D" stroke-width="10"/><ellipse cx="100" cy="170" rx="44" ry="11" fill="none" stroke="#fff" stroke-width="10" stroke-dasharray="14 16" stroke-linecap="butt"/>`,
      arms: [arm('l', 70, 140, dark, dark, { wing: true }), arm('r', 130, 140, dark, dark, { wing: true })],
      head: `<circle cx="100" cy="86" r="31" fill="${grey}"/><circle cx="92" cy="102" r="9" fill="#A9B0BF" ${N}/><circle cx="108" cy="102" r="9" fill="#A9B0BF" ${N}/><ellipse cx="100" cy="96" rx="6" ry="4" fill="${O}"/><path d="M84 102h-14M84 106l-12 4M116 102h14M116 106l12 4" stroke-width="1.5"/><path d="M70 64h60" stroke="#1E7BFF" stroke-width="4"/><circle cx="88" cy="62" r="9" fill="#5BC0EB"/><circle cx="112" cy="62" r="9" fill="#5BC0EB"/>`,
      eyes: [88, 112, 84, 7.5],
      mouth: [100, 112, 0.6],
      neck: [100, 122],
      box: [68, 50, 64, 68],
    };
  },
  cone: () => {
    const wafer = '#E8A95A';
    return {
      legs: legs(93, 107, 196, wafer, '#FF3EA5', { w: 7 }),
      body: `<path d="M64 124h72l-36 82z" fill="${wafer}"/><path d="M76 130l30 54M92 128l22 40M108 128l14 24M124 128l-28 54M108 128l-22 40M92 128l-14 24" stroke="#B87A30" stroke-width="2"/><path d="M64 124h72l-36 82z" fill="none"/>`,
      arms: [arm('l', 70, 132, wafer, wafer, { w: 7 }), arm('r', 130, 132, wafer, wafer, { w: 7 })],
      head: `<rect x="112" y="16" width="12" height="54" rx="3" transform="rotate(20 118 43)" fill="#6B3A1A"/><path d="M114 26l8 3M112 36l8 3M110 46l8 3" stroke="#3A1A0A" stroke-width="2" transform="rotate(20 118 43)"/><path d="M58 126q-6-30 20-34q2-26 26-26q26 0 26 26q24 4 18 34z" fill="#FFF6E0"/><path d="M80 92q20 8 40 0" fill="none" stroke="#E8D8B8" stroke-width="2.5"/><path d="M88 66q10-14 4-24q16 6 10 26" fill="#FFF6E0"/><path d="M64 120q-4 10 2 16q6-4 2-16" fill="#FFF6E0"/><path d="M76 74q8 6 16-2q8 8 18 0" fill="none" stroke="#E0263A" stroke-width="3"/>`,
      eyes: [88, 112, 98, 7],
      mouth: [100, 114, 0.8],
      neck: [100, 126],
      box: [62, 40, 76, 84],
    };
  },
  robot: () => {
    const skin = '#8D5A3B';
    const card = '#C9925A';
    const foil = '#C9D1DE';
    return {
      legs: legs(90, 110, 196, '#7A2CFF', '#fff', { w: 11 }),
      body: `<rect x="64" y="122" width="72" height="74" rx="4" fill="${card}"/><path d="M64 140h72" stroke="#E0B884" stroke-width="7" stroke-linecap="butt"/><circle cx="80" cy="160" r="6" fill="#FF2E4D" stroke-width="2.5"/><circle cx="96" cy="160" r="6" fill="#14C76A" stroke-width="2.5"/><circle cx="118" cy="164" r="10" fill="#fff" stroke-width="2.5"/><path d="M118 164l5-6" stroke-width="2.5"/><rect x="74" y="176" width="30" height="10" rx="2" fill="#FFC21A" stroke-width="2.5"/>`,
      arms: [arm('l', 68, 134, foil, skin), arm('r', 132, 134, foil, skin)],
      head: `<path d="M100 40l-5-5 10-5-10-5 10-5" fill="none" stroke-width="2.5"/><circle cx="105" cy="14" r="6" fill="#FF3EA5"/><rect x="60" y="40" width="80" height="80" rx="6" fill="${card}"/><rect x="72" y="56" width="56" height="50" rx="14" fill="${skin}"/><path d="M74 66q26-16 52 0v-4q-26-12-52 0z" fill="#2A1A10" stroke="none"/>${[[66, 46], [134, 46], [66, 114], [134, 114]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5" fill="#9AA5B8" stroke-width="1.5"/>`).join('')}<g fill="#5A341F" ${N}><circle cx="83" cy="88" r="1.6"/><circle cx="87" cy="91" r="1.6"/><circle cx="117" cy="88" r="1.6"/><circle cx="113" cy="91" r="1.6"/></g>`,
      eyes: [89, 111, 78, 6.5],
      mouth: [100, 94, 0.8],
      neck: [100, 120],
      box: [62, 20, 76, 98],
    };
  },
  dog: () => {
    const brown = '#A0522D';
    const dark = '#6B3418';
    const paw = (x: number) => limb(`M${x} 196L${x} 218`, brown, 10) + `<ellipse cx="${x + 2}" cy="221" rx="9" ry="5" fill="${dark}"/>`;
    return {
      legs: `<g class="c-legs"><g class="c-leg c-leg-l" ${pivot(56, 196)}>${paw(46)}${paw(66)}</g><g class="c-leg c-leg-r" ${pivot(144, 196)}>${paw(134)}${paw(154)}</g></g>`,
      tail: `<g ${pivot(34, 178)}><path d="M36 178q-20-6-22-26" fill="none" stroke="${O}" stroke-width="13"/><path d="M36 178q-20-6-22-26" fill="none" stroke="${brown}" stroke-width="7"/></g>`,
      body: `<rect x="28" y="158" width="148" height="46" rx="23" fill="${brown}"/><path d="M66 158h72v46H66z" fill="#F3E6C8"/><path d="M80 160v42M124 160v42" stroke="#D8C8A0" stroke-width="3"/><path d="M96 162l6 8 6-8M96 176l6 8 6-8M96 190l6 8 6-8" fill="none" stroke="#D8C8A0" stroke-width="3"/><path d="M66 158h72v46H66z" fill="none"/>`,
      head: `<ellipse cx="124" cy="130" rx="9" ry="22" transform="rotate(18 124 130)" fill="${dark}"/><ellipse cx="180" cy="130" rx="9" ry="22" transform="rotate(-18 180 130)" fill="${dark}"/><ellipse cx="152" cy="122" rx="28" ry="26" fill="${brown}"/><ellipse cx="152" cy="140" rx="16" ry="11" fill="#C87A4A"/><ellipse cx="152" cy="133" rx="7" ry="5" fill="${O}"/>`,
      eyes: [141, 163, 116, 6.5],
      mouth: [152, 145, 0.6],
      neck: [150, 160],
      box: [122, 88, 60, 66],
    };
  },
  auntie: () => {
    const skin = '#6B4226';
    const dress = '#FF3EA5';
    const cup = `<path d="M128 166h24" stroke-width="3"/><path d="M132 154h16l-2 12h-12z" fill="#fff" stroke-width="2.5"/><path d="M148 157q6 0 4 6" fill="none" stroke-width="2.5"/>`;
    return {
      legs: legs(92, 108, 196, skin, '#FFC83D', { w: 9 }),
      body: `<path d="M74 124q26-10 52 0l14 72q-40 8-80 0z" fill="${dress}"/>${[[86, 146], [110, 140], [100, 166], [80, 180], [122, 176], [112, 190]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#fff" ${N}/>`).join('')}`,
      arms: [arm('l', 76, 130, skin, skin, { w: 9 }), arm('r', 124, 130, skin, skin, { w: 9, dx: 16, dy: 34, prop: cup })],
      head: `<ellipse cx="100" cy="88" rx="30" ry="26" fill="#1A1010"/><ellipse cx="100" cy="88" rx="24" ry="26" fill="${skin}"/><circle cx="76" cy="98" r="3.5" fill="#FFC83D" stroke-width="2"/><circle cx="124" cy="98" r="3.5" fill="#FFC83D" stroke-width="2"/><ellipse cx="100" cy="62" rx="62" ry="11" fill="#00A35C"/><path d="M74 62q0-30 26-32q26 2 26 32z" fill="#00A35C"/><path d="M74 56h52" stroke="#FFC83D" stroke-width="5"/><circle cx="126" cy="50" r="9" fill="#FF8A00"/><circle cx="126" cy="50" r="4" fill="#FFF04D" stroke-width="2"/><path d="M78 32q8 6 20 2" fill="#8A5A2A"/><path d="M76 30q12 10 26 0" fill="none" stroke="#8A5A2A" stroke-width="4"/><circle cx="90" cy="22" r="8" fill="#1E7BFF"/><path d="M97 21l7 2-7 3z" fill="#FFC21A" stroke-width="2"/><circle cx="92" cy="20" r="1.6" fill="${O}" ${N}/>`,
      eyes: [90, 110, 86, 6.5],
      mouth: [100, 101, 0.8],
      ink: O,
      neck: [100, 118],
      box: [66, 14, 68, 100],
    };
  },
};

const cache = new Map<string, string>();
/** The figure's inner markup (cached: the art never changes). */
function figure(id: string): string {
  let s = cache.get(id);
  if (s === undefined) {
    const spec = SPECS[id];
    s = spec ? build(id, spec()) : '';
    cache.set(id, s);
  }
  return s;
}

const known = (id: string) => (SPECS[id] ? id : CAST[0].id);

export const CAST_STATES = ['idle', 'buzz', 'locked', 'correct', 'wrong', 'win', 'lose', 'picked', 'nervous'] as const;
export type CastState = (typeof CAST_STATES)[number];

/** The bob and blink loops repeat every 4.8 s (cast.css): a delay from the clock keeps them in step across redraws. */
export const CAST_LOOP_MS = 4800;

export interface CastOpts {
  /** Server time: keeps the idle loops in step across redraws. */
  now?: number;
  /** Shifts this character's loops so a row of them doesn't bob in unison. */
  offsetMs?: number;
  /** ms since a cheeky entrance began (a join or a new pick); omitted = no entrance. */
  enterAge?: number;
  cls?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The bare figure, as an <svg> (no wrapper, no animation): the cast sheet and tests. */
export function castSvg(id: string, cls = ''): string {
  const k = known(id);
  return `<svg class="cast-fig${cls ? ' ' + cls : ''}" viewBox="0 0 200 240" aria-hidden="true">${figure(k)}</svg>`;
}

/** A character in a state, ready for the stage: .cast (state) > .cast-bob (the composited mover) > svg. */
export function castHtml(id: string, state: CastState, o: CastOpts = {}): string {
  const k = known(id);
  const ph = -(((o.now ?? 0) + (o.offsetMs ?? 0)) % CAST_LOOP_MS) / 1000;
  const enter = o.enterAge != null && o.enterAge >= 0 && o.enterAge < 1200;
  const style = `--ph:${ph.toFixed(2)}s${enter ? `;--enter:${(-o.enterAge! / 1000).toFixed(2)}s` : ''}`;
  const name = castMember(k)?.name ?? '';
  return `<div class="cast cast-${k} st-${state}${enter ? ' enter' : ''}${o.cls ? ' ' + o.cls : ''}" style="${style}" data-character="${k}" data-state="${state}" title="${esc(name)}"><div class="cast-bob">${castSvg(k)}</div></div>`;
}

/** A head-and-shoulders badge on a coloured disc, the size of the old avatars (class "avatar"). */
export function castBadge(id: string, cls = ''): string {
  const k = known(id);
  const [x, y, w, h] = SPECS[k]().box;
  const size = Math.max(w, h) + 22;
  const cx = x + w / 2;
  const cy = y + h / 2 + 6;
  const vb = `${cx - size / 2} ${cy - size / 2} ${size} ${size}`;
  const bg = castMember(k)?.bg ?? '#ccc';
  return `<svg class="avatar cast-badge cast-${k}${cls ? ' ' + cls : ''}" viewBox="${vb}" aria-hidden="true"><circle cx="${cx}" cy="${cy}" r="${size / 2 - 2}" fill="${bg}" stroke="#fff" stroke-width="${(size / 25).toFixed(1)}"/>${figure(k)}</svg>`;
}
