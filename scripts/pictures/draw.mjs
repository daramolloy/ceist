// Ceist!'s own drawings for the picture questions (original art, drawn here in code; no photos,
// no traced images, no logos or crests): landmark silhouettes, GAA county colours on a plain
// jersey, and shapes and colours for the child level. Every picture is 1600x900 (16:9, the TV's
// picture frame). scripts/pictures/build.mjs minifies them into public/images/q/.
const W = 1600, H = 900;
const svg = (body, defs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;
const n = (v) => +v.toFixed(1);

/** A vertical sky gradient (id "sky") and the rect that uses it. */
const sky = (top, bottom) => [`<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`, `<rect width="${W}" height="${H}" fill="url(#sky)"/>`];
const ground = (y, fill) => `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="${fill}"/>`;
const sun = (x, y, r, fill = '#ffe9a8', o = 0.9) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${o}"/>`;
const water = (y, top, bottom) => `<linearGradient id="wat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;
/** A few soft clouds. */
const clouds = (list, fill = '#fff', o = 0.75) => list.map(([x, y, s]) => `<g opacity="${o}" fill="${fill}"><ellipse cx="${x}" cy="${y}" rx="${70 * s}" ry="${26 * s}"/><ellipse cx="${x + 50 * s}" cy="${y - 14 * s}" rx="${50 * s}" ry="${28 * s}"/><ellipse cx="${x - 46 * s}" cy="${y - 6 * s}" rx="${40 * s}" ry="${20 * s}"/></g>`).join('');
/** A low city skyline (boxes and pitched roofs) along y, from x0 to x1. */
function skyline(x0, x1, y, fill, seed = 1, hMin = 60, hMax = 170) {
  let d = '';
  for (let x = x0, k = seed; x < x1; k++) {
    const w = 50 + ((k * 37) % 60);
    const h = hMin + ((k * 53) % (hMax - hMin));
    const roof = k % 3 === 0 ? `l${w / 2} -${24 + (k % 2) * 10}l${w / 2} ${24 + (k % 2) * 10}` : `h${w}`;
    d += `M${x} ${y}v-${h}${roof}v${h}z`;
    x += w + 2;
  }
  return `<path d="${d}" fill="${fill}"/>`;
}

// ---------------------------------------------------------------- landmarks

const LANDMARKS = {
  eiffel() {
    const [g, bg] = sky('#ffb37a', '#ffe7c7');
    const c = '#2b2140';
    // legs with the arch between them, first platform, middle section, second platform, top, antenna
    const tower = `<path fill="${c}" fill-rule="evenodd" d="M530 830Q650 700 690 600H910Q950 700 1070 830H990Q950 720 800 700Q650 720 610 830Z"/>
<rect x="668" y="578" width="264" height="26" fill="${c}"/><path fill="${c}" d="M705 580Q735 480 760 405H840Q865 480 895 580Z"/>
<rect x="744" y="392" width="112" height="18" fill="${c}"/><path fill="${c}" d="M765 395Q785 260 793 150H807Q815 260 835 395Z"/>
<rect x="786" y="128" width="28" height="26" rx="3" fill="${c}"/><rect x="797" y="62" width="6" height="70" fill="${c}"/>`;
    // the lattice: light criss-cross lines over the iron
    const lat = [];
    for (let k = 0; k < 6; k++) lat.push(`M${640 + k * 16} ${790 - k * 36}L${960 - k * 16} ${790 - k * 36}`);
    for (let k = 0; k < 5; k++) lat.push(`M${722 + k * 8} ${560 - k * 34}L${878 - k * 8} ${560 - k * 34}`);
    for (let k = 0; k < 7; k++) lat.push(`M${772 + k * 3} ${380 - k * 33}L${828 - k * 3} ${380 - k * 33}`);
    return svg(`${bg}${sun(1180, 300, 120)}${clouds([[300, 200, 1.2], [1300, 140, 0.9]])}${ground(820, '#5b3d55')}${tower}<path d="${lat.join('')}" stroke="#ffcfa0" stroke-width="3" opacity=".35"/>${skyline(0, 520, 830, '#4a3150', 3, 30, 80)}${skyline(1080, 1600, 830, '#4a3150', 5, 30, 80)}`, g);
  },

  bigben() {
    const [g, bg] = sky('#6d8fd6', '#d8e4ff');
    const c = '#3b3350', st = '#5a4f73';
    // the palace's long gothic front, its pinnacles
    let pin = '';
    for (let x = 900; x < 1560; x += 60) pin += `M${x} 640l10 -40l10 40z`;
    const palace = `<rect x="880" y="640" width="720" height="190" fill="${st}"/><path d="${pin}" fill="${st}"/>${Array.from({ length: 11 }, (_, k) => `<rect x="${905 + k * 60}" y="680" width="22" height="60" rx="11" fill="#2a2440"/>`).join('')}`;
    const tower = `<rect x="735" y="360" width="130" height="470" fill="${c}"/>
<rect x="712" y="215" width="176" height="160" fill="${c}"/>
<circle cx="800" cy="295" r="64" fill="#f6e7a8" stroke="#2a2440" stroke-width="8"/>
<path d="M800 295V250M800 295L832 310" stroke="#2a2440" stroke-width="7" stroke-linecap="round"/>
<rect x="722" y="160" width="156" height="60" fill="${c}"/>${[0, 1, 2, 3].map((k) => `<rect x="${736 + k * 36}" y="172" width="20" height="40" rx="10" fill="#f6e7a8" opacity=".7"/>`).join('')}
<path d="M712 165L800 40L888 165Z" fill="${c}"/><path d="M706 170v-40l8 -16l8 16v40zM878 170v-40l8 -16l8 16v40z" fill="${c}"/><rect x="797" y="16" width="6" height="30" fill="${c}"/>
${Array.from({ length: 6 }, (_, k) => `<rect x="${752 + (k % 3) * 34}" y="${430 + Math.floor(k / 3) * 150}" width="18" height="90" rx="9" fill="#2a2440"/>`).join('')}`;
    return svg(`${bg}${clouds([[260, 180, 1.1], [1300, 220, 1.3], [520, 330, 0.7]])}${ground(820, '#4f6e45')}${palace}${tower}<rect x="0" y="830" width="1600" height="70" fill="#5f7fb8"/>`, g);
  },

  liberty() {
    const [g, bg] = sky('#ffa86b', '#ffe0b0');
    const c = '#3f7f74';
    const ped = '#6b5a50';
    const pedestal = `<path fill="${ped}" d="M640 840L670 720H930L960 840ZM690 720L705 600H895L910 720Z"/><rect x="680" y="590" width="240" height="20" fill="${ped}"/><path d="M560 840h480v20H560z" fill="#5a4a42"/>`;
    // robe, shoulders, head with the crown of rays, the raised torch arm and the tablet
    const rays = Array.from({ length: 7 }, (_, k) => {
      const a = ((-150 + k * 20) * Math.PI) / 180;
      return `M${n(800 + 22 * Math.cos(a))} ${n(250 + 22 * Math.sin(a))}L${n(800 + 62 * Math.cos(a))} ${n(250 + 62 * Math.sin(a))}`;
    }).join('');
    const figure = `<path fill="${c}" d="M735 595Q745 470 752 360Q760 318 800 312Q842 318 850 360Q858 470 868 595Z"/>
<circle cx="800" cy="268" r="30" fill="${c}"/><path d="${rays}" stroke="${c}" stroke-width="10" stroke-linecap="round"/>
<path d="M838 330Q868 250 880 150" stroke="${c}" stroke-width="30" stroke-linecap="round" fill="none"/>
<path fill="${c}" d="M860 152h44l-8 -24h-28z"/><path fill="#ffcf4a" d="M882 128q-22 -30 0 -70q22 40 0 70z"/>
<path fill="${c}" d="M720 470l60 -24l20 90l-60 24z"/>`;
    const sea = `<rect x="0" y="830" width="1600" height="70" fill="#3d6f9a"/>`;
    return svg(`${bg}${sun(400, 330, 110)}${clouds([[1250, 200, 1.2]])}${sea}${pedestal}${figure}`, g);
  },

  pisa() {
    const [g, bg] = sky('#7fb6ff', '#e6f1ff');
    const m = '#f2ece0', sh = '#c9c0ac';
    const tiers = [];
    const x0 = 690, w = 220;
    for (let k = 0; k < 7; k++) {
      const y = 780 - k * 82;
      tiers.push(`<rect x="${x0}" y="${y - 82}" width="${w}" height="82" fill="${m}"/><rect x="${x0}" y="${y - 10}" width="${w}" height="10" fill="${sh}"/>`);
      for (let a = 0; a < 5; a++) tiers.push(`<rect x="${x0 + 14 + a * 42}" y="${y - 68}" width="24" height="50" rx="12" fill="${sh}"/>`);
    }
    const bell = `<rect x="${x0 + 30}" y="146" width="${w - 60}" height="70" fill="${m}"/>${[0, 1, 2].map((a) => `<rect x="${x0 + 50 + a * 44}" y="160" width="22" height="44" rx="11" fill="${sh}"/>`).join('')}<rect x="${x0 + 24}" y="138" width="${w - 48}" height="12" fill="${sh}"/>`;
    const tower = `<g transform="rotate(5 ${x0 + w} 800)"><rect x="${x0 - 8}" y="770" width="${w + 16}" height="30" fill="${sh}"/>${tiers.join('')}${bell}<rect x="${x0 + w - 36}" y="226" width="36" height="560" fill="#000" opacity=".08"/></g>`;
    return svg(`${bg}${clouds([[300, 200, 1.3], [1250, 260, 1]])}${ground(790, '#6fae4f')}${tower}<rect x="0" y="840" width="1600" height="60" fill="#5d9a42"/>`, g);
  },

  pyramids() {
    const [g, bg] = sky('#ffcf73', '#fff2cc');
    return svg(`${bg}${sun(1280, 220, 110, '#fff6d8')}${ground(760, '#e7b766')}
<path d="M260 780L620 300L980 780Z" fill="#d79e4a"/><path d="M620 300L980 780H700Z" fill="#b97f35"/>
<path d="M820 780L1080 420L1340 780Z" fill="#d79e4a"/><path d="M1080 420L1340 780H1130Z" fill="#b97f35"/>
<path d="M60 790L230 560L400 790Z" fill="#d79e4a"/><path d="M230 560L400 790H262Z" fill="#b97f35"/>
<path d="M0 800Q400 760 800 800T1600 790V900H0Z" fill="#e2ac58"/>`, g);
  },

  opera() {
    const [g, bg] = sky('#5aa2e8', '#cfe6ff');
    const shell = (x, y, w, h, lean = 1) => `<path d="M${x} ${y}Q${x + w * 0.1 * lean} ${y - h * 0.9} ${x + w * lean} ${y - h}Q${x + w * 0.75 * lean} ${y - h * 0.4} ${x + w * 0.95 * lean} ${y}Z" fill="#f8f6f0" stroke="#c9c4b6" stroke-width="4"/><path d="M${x + w * 0.25 * lean} ${y}Q${x + w * 0.35 * lean} ${y - h * 0.6} ${x + w * 0.85 * lean} ${y - h * 0.92}" stroke="#d9d4c6" stroke-width="3" fill="none"/>`;
    const shells = [shell(430, 640, 260, 330), shell(560, 640, 230, 260), shell(680, 640, 190, 190), shell(1240, 640, -240, 300), shell(1120, 640, -200, 230), shell(1010, 640, -160, 160)].join('');
    return svg(`${bg}${clouds([[300, 160, 1], [1200, 120, 1.1]])}<rect x="0" y="690" width="1600" height="210" fill="#2f6fa8"/><path d="M300 640h1000l40 60H260z" fill="#c9a77d"/><path d="M330 700h940v20H330z" fill="#a8865d"/>${shells}`, g);
  },

  taj() {
    const [g, bg] = sky('#f7a6b8', '#ffe8d6');
    const wht = '#fbf7f2', sh = '#e3d9ce';
    const minaret = (x, h) => `<rect x="${x - 14}" y="${740 - h}" width="28" height="${h}" fill="${wht}" stroke="${sh}" stroke-width="3"/><rect x="${x - 22}" y="${740 - h * 0.66}" width="44" height="8" fill="${sh}"/><rect x="${x - 22}" y="${740 - h * 0.33}" width="44" height="8" fill="${sh}"/><path d="M${x - 24} ${742 - h}h48l-6 -16h-36z" fill="${wht}"/><path d="M${x - 18} ${728 - h}q18 -40 36 0z" fill="${wht}"/><rect x="${x - 2}" y="${678 - h}" width="4" height="22" fill="${sh}"/>`;
    const body = `<rect x="600" y="480" width="400" height="260" fill="${wht}" stroke="${sh}" stroke-width="3"/>
<path d="M730 740V560Q800 470 870 560V740Z" fill="${sh}"/><path d="M630 740V640Q660 600 690 640V740ZM910 740V640Q940 600 970 640V740Z" fill="${sh}"/>
<path d="M630 590V530Q660 500 690 530V590ZM910 590V530Q940 500 970 530V590Z" fill="${sh}"/>
<rect x="720" y="430" width="160" height="60" fill="${wht}"/>
<path d="M705 440Q690 330 800 270Q910 330 895 440Z" fill="${wht}" stroke="${sh}" stroke-width="3"/><rect x="796" y="215" width="8" height="60" fill="#d8b766"/><circle cx="800" cy="220" r="9" fill="#d8b766"/>
<path d="M630 485Q625 440 660 425Q695 440 690 485ZM910 485Q905 440 940 425Q975 440 970 485Z" fill="${wht}" stroke="${sh}" stroke-width="3"/>`;
    return svg(`${bg}${sun(1260, 260, 90, '#fff0d0')}${ground(740, '#7aa36a')}<rect x="520" y="730" width="560" height="20" fill="${sh}"/>${minaret(470, 330)}${minaret(1130, 330)}${body}<rect x="740" y="760" width="120" height="140" fill="#8fc3e6"/><path d="M0 760h740v140H0zM860 760h740v140H860z" fill="#6f9a5f"/>`, g);
  },

  colosseum() {
    const [g, bg] = sky('#76b3f0', '#e2efff');
    const st = '#d8b88a', dk = '#9c7a52';
    const arches = (y, h, n0, x0, w) => Array.from({ length: n0 }, (_, k) => `<rect x="${x0 + k * w + w * 0.2}" y="${y + h * 0.18}" width="${w * 0.6}" height="${h * 0.78}" rx="${w * 0.3}" fill="${dk}"/>`).join('');
    // the outer wall, four storeys high on the left, broken lower on the right
    const wall = `<path fill="${st}" d="M220 800V330Q800 240 1100 300V420L1180 430V520L1280 540V620L1380 640V800Z"/>
${arches(560, 200, 16, 240, 70)}${arches(420, 140, 12, 240, 72)}${arches(330, 90, 12, 240, 72).replace(/rx="[\d.]+"/g, 'rx="6"')}
<path d="M220 560H1300M220 420H1180M220 330Q800 240 1100 300" stroke="${dk}" stroke-width="8" fill="none"/>
<path fill="#b8966a" d="M1100 300L1180 430H1100ZM1180 430L1280 540H1180ZM1280 540L1380 640H1280Z"/>`;
    return svg(`${bg}${clouds([[300, 150, 1], [1300, 180, 1.2]])}${ground(790, '#a9a07a')}${wall}`, g);
  },

  goldengate() {
    const [g, bg] = sky('#9cc7ef', '#f2f7ff');
    const r = '#c0392b';
    const tower = (x) => `<rect x="${x - 34}" y="180" width="22" height="620" fill="${r}"/><rect x="${x + 12}" y="180" width="22" height="620" fill="${r}"/>${[240, 340, 450, 560].map((y) => `<rect x="${x - 34}" y="${y}" width="68" height="18" fill="${r}"/>`).join('')}`;
    const cable = `<path d="M0 560Q250 600 470 190Q800 660 1130 190Q1350 600 1600 560" stroke="${r}" stroke-width="9" fill="none"/>`;
    let hang = '';
    for (let x = 500; x < 1110; x += 30) {
      const t = (x - 470) / 660;
      const y = 190 + 4 * (470) * t * (1 - t) * 0.9 + 0;
      hang += `M${x} ${n(Math.min(600, y))}V640`;
    }
    return svg(`${bg}<path d="M0 520Q200 430 420 560L520 640H0Z" fill="#6e8a5a"/><path d="M1600 500Q1400 420 1180 560L1080 640H1600Z" fill="#7b9663"/><rect x="0" y="640" width="1600" height="260" fill="#3f78a8"/>${cable}<path d="${hang}" stroke="${r}" stroke-width="3"/><rect x="0" y="630" width="1600" height="22" fill="${r}"/>${tower(470)}${tower(1130)}`, g);
  },

  hapenny() {
    const [g, bg] = sky('#26305f', '#7b6aa8');
    const w = '#f4f4f0';
    // the shallow cast-iron arch, its railings and the three lamp arches
    let rail = '';
    for (let x = 330; x <= 1270; x += 26) {
      const t = (x - 300) / 1000;
      const y = 600 - 140 * 4 * t * (1 - t);
      rail += `M${x} ${n(y)}v-46`;
    }
    const arch = `<path d="M300 610Q800 330 1300 610" stroke="${w}" stroke-width="26" fill="none"/><path d="M300 640Q800 400 1300 640" stroke="${w}" stroke-width="12" fill="none"/>
<path d="M300 556Q800 276 1300 556" stroke="${w}" stroke-width="8" fill="none"/><path d="${rail}" stroke="${w}" stroke-width="5"/>
${[[560, 506], [800, 448], [1040, 506]].map(([x, y]) => `<path d="M${x - 40} ${y}Q${x} ${y - 90} ${x + 40} ${y}" stroke="${w}" stroke-width="8" fill="none"/><rect x="${x - 3}" y="${y - 120}" width="6" height="66" fill="${w}"/><circle cx="${x}" cy="${y - 128}" r="16" fill="#ffe28a"/><circle cx="${x}" cy="${y - 128}" r="40" fill="#ffe28a" opacity=".25"/>`).join('')}
<rect x="220" y="600" width="90" height="70" fill="#5a5470"/><rect x="1290" y="600" width="90" height="70" fill="#5a5470"/>`;
    const quays = `${skyline(0, 1600, 600, '#3b2f63', 2, 120, 260)}<g fill="#ffd98a" opacity=".7">${Array.from({ length: 30 }, (_, k) => `<rect x="${30 + k * 52}" y="${470 + ((k * 37) % 90)}" width="14" height="20"/>`).join('')}</g>`;
    return svg(`${bg}${sun(1320, 160, 50, '#fff8dc', 0.9)}${quays}<rect x="0" y="640" width="1600" height="260" fill="#1f2a4f"/><path d="M0 700h1600M0 760h1600M0 830h1600" stroke="#ffe28a" stroke-width="4" opacity=".15"/>${arch}`, g);
  },

  towerbridge() {
    const [g, bg] = sky('#8ab4e8', '#eef4ff');
    const st = '#b9b09a', bl = '#2f5f8a';
    const tower = (x) => `<rect x="${x - 70}" y="300" width="140" height="420" fill="${st}"/><path d="M${x - 70} 300L${x} 200L${x + 70} 300Z" fill="#6f7f8f"/>${[-70, 70].map((d) => `<rect x="${x + d - 14}" y="250" width="28" height="80" fill="${st}"/><path d="M${x + d - 16} 252L${x + d} 210L${x + d + 16} 252Z" fill="#6f7f8f"/>`).join('')}${[0, 1].map((k) => `<rect x="${x - 40 + k * 56}" y="${380}" width="24" height="70" rx="12" fill="#5a6070"/><rect x="${x - 40 + k * 56}" y="${510}" width="24" height="70" rx="12" fill="#5a6070"/>`).join('')}`;
    const walk = `<rect x="610" y="330" width="380" height="40" fill="${bl}"/><rect x="610" y="390" width="380" height="20" fill="${bl}"/>`;
    const deck = `<path d="M610 640L800 620L990 640V660H610Z" fill="${bl}"/>`;
    const chains = `<path d="M0 640Q300 640 470 330" stroke="${bl}" stroke-width="22" fill="none"/><path d="M1600 640Q1300 640 1130 330" stroke="${bl}" stroke-width="22" fill="none"/>`;
    return svg(`${bg}${clouds([[260, 160, 1.1], [1350, 140, 0.9]])}${chains}<rect x="0" y="640" width="1600" height="20" fill="${bl}"/>${walk}${deck}${tower(540)}${tower(1060)}<rect x="0" y="700" width="1600" height="200" fill="#5d7d8f"/><rect x="455" y="700" width="170" height="40" fill="${st}"/><rect x="975" y="700" width="170" height="40" fill="${st}"/>`, g);
  },

  stonehenge() {
    const [g, bg] = sky('#ff9e6b', '#ffd9a8');
    const c = '#6c6a73', d = '#55535c';
    const tri = (x, y, h, w) => `<rect x="${x}" y="${y}" width="${w * 0.36}" height="${h}" fill="${c}"/><rect x="${x + w * 0.64}" y="${y}" width="${w * 0.36}" height="${h}" fill="${c}"/><rect x="${x - 10}" y="${y - 40}" width="${w + 20}" height="44" fill="${d}"/>`;
    return svg(`${bg}${sun(800, 470, 130, '#fff0c8')}${ground(700, '#6f8a4a')}${tri(240, 460, 260, 200)}${tri(560, 420, 300, 220)}${tri(880, 430, 290, 210)}${tri(1190, 470, 250, 190)}<rect x="470" y="560" width="60" height="160" fill="${d}"/><rect x="1120" y="590" width="50" height="130" fill="${d}" transform="rotate(-12 1145 720)"/><path d="M0 730Q800 690 1600 730V900H0Z" fill="#5f7a3e"/>`, g);
  },

  causeway() {
    const [g, bg] = sky('#7a9cc6', '#d7e3f2');
    // hexagonal basalt columns stepping down to the sea: a top (flattened hexagon) and a front for each
    const cols = [];
    const hex = (cx, cy, r) => {
      const p = [];
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        p.push(`${n(cx + r * Math.cos(a))} ${n(cy + r * 0.45 * Math.sin(a))}`);
      }
      return p.join('L');
    };
    const rows = [
      { y: 420, n: 7, x0: 150, h: 380 },
      { y: 500, n: 8, x0: 90, h: 300 },
      { y: 580, n: 9, x0: 40, h: 240 },
      { y: 660, n: 10, x0: 0, h: 180 },
    ];
    for (const [ri, r] of rows.entries()) {
      for (let k = 0; k < r.n; k++) {
        const r0 = 62;
        const cx = r.x0 + k * 118 + (ri % 2) * 50;
        const cy = r.y - ((k * 31 + ri * 17) % 60);
        const h = H - cy;
        cols.push(`<path d="M${cx - r0} ${cy}V${cy + h}H${cx + r0}V${cy}Z" fill="${k % 2 ? '#2f2f36' : '#38383f'}"/><path d="M${cx - r0 / 2} ${n(cy + r0 * 0.39)}V${cy + h}" stroke="#25252b" stroke-width="5"/><path d="M${cx + r0 / 2} ${n(cy + r0 * 0.39)}V${cy + h}" stroke="#25252b" stroke-width="5"/><path d="M${hex(cx, cy, r0)}Z" fill="#55555e" stroke="#25252b" stroke-width="5"/>`);
      }
    }
    return svg(`${bg}<path d="M900 420Q1100 300 1600 330V900H900Z" fill="#3e6b8f"/><path d="M1000 260Q1300 160 1600 210V360Q1300 330 1000 380Z" fill="#5d7a55"/>${cols.join('')}<path d="M1100 760q60 -20 120 0t120 0t120 0t140 0V900H1100Z" fill="#cfe2f0" opacity=".6"/>`, g);
  },

  spire() {
    const [g, bg] = sky('#3a6fb8', '#cfe0f6');
    const steel = `<linearGradient id="st" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9aa3ad"/><stop offset=".45" stop-color="#f4f7fa"/><stop offset="1" stop-color="#7c858f"/></linearGradient>`;
    // the needle, and O'Connell Street's buildings and the GPO's portico at its foot
    const needle = `<path d="M782 840L798 30H802L818 840Z" fill="url(#st)"/><path d="M797 30h6v90h-6z" fill="#fff" opacity=".9"/>`;
    const portico = `<rect x="960" y="640" width="420" height="200" fill="#d9d2c2"/><path d="M950 640L1170 560L1390 640Z" fill="#d9d2c2"/>${Array.from({ length: 6 }, (_, k) => `<rect x="${985 + k * 68}" y="655" width="22" height="175" fill="#bfb7a5"/>`).join('')}<rect x="950" y="630" width="440" height="14" fill="#bfb7a5"/>`;
    return svg(`${bg}${clouds([[300, 200, 1.2], [1240, 160, 1]])}${skyline(0, 760, 840, '#4c5a73', 4, 120, 240)}${skyline(840, 1600, 840, '#4c5a73', 9, 120, 240)}${portico}${needle}<rect x="0" y="840" width="1600" height="60" fill="#4a4a52"/>`, g + steel);
  },

  poolbeg() {
    const [g, bg] = sky('#ff9f7a', '#ffe1c4');
    const chimney = (x, top) => {
      const h = 820 - top;
      const bands = [];
      for (let k = 0; k < 8; k++) {
        const y0 = top + (k * h) / 8;
        const t0 = (y0 - top) / h, t1 = (y0 + h / 8 - top) / h;
        const w0 = 28 + 18 * t0, w1 = 28 + 18 * t1;
        bands.push(`<path d="M${n(x - w0)} ${n(y0)}L${n(x + w0)} ${n(y0)}L${n(x + w1)} ${n(y0 + h / 8)}L${n(x - w1)} ${n(y0 + h / 8)}Z" fill="${k % 2 ? '#f5f1ea' : '#d6403a'}"/>`);
      }
      return bands.join('') + `<rect x="${x - 32}" y="${top - 8}" width="64" height="14" fill="#555"/>`;
    };
    const plant = `<path d="M560 820V720H700V690H860V720H1080V820Z" fill="#5c5560"/><rect x="980" y="740" width="60" height="80" fill="#4a444e"/>`;
    return svg(`${bg}${sun(1260, 360, 90, '#fff2d6')}${clouds([[300, 200, 1]])}<rect x="0" y="820" width="1600" height="80" fill="#3d6f9a"/><path d="M0 820Q300 790 560 820Z" fill="#6a7a52"/>${plant}${chimney(680, 150)}${chimney(900, 130)}<path d="M0 850q100 -12 200 0t200 0t200 0t200 0t200 0t200 0t200 0t200 0" stroke="#fff" stroke-width="3" opacity=".3" fill="none"/>`, g);
  },

  newgrange() {
    const [g, bg] = sky('#8fbbe8', '#e7f2ff');
    // the mound, the white quartz wall with its dark cobbles, the entrance and the roof-box,
    // and the entrance stone in front with its carved spirals
    let cobbles = '';
    for (let k = 0; k < 70; k++) {
      const x = 170 + ((k * 191) % 1260);
      const y = 540 + ((k * 67) % 150);
      if (x > 700 && x < 900) continue;
      cobbles += `<ellipse cx="${x}" cy="${y}" rx="${10 + (k % 3) * 4}" ry="${7 + (k % 2) * 3}"/>`;
    }
    const spiral = (cx, cy, s) => {
      let d = `M${cx} ${cy}`;
      for (let t = 0; t < Math.PI * 6; t += 0.25) {
        const r = s * t;
        d += `L${n(cx + r * Math.cos(t))} ${n(cy + r * Math.sin(t))}`;
      }
      return d;
    };
    const mound = `<path d="M60 560Q800 230 1540 560Z" fill="#5f9a46"/><path d="M120 545Q800 270 1480 545" stroke="#6fae55" stroke-width="18" fill="none"/>`;
    const wall = `<path d="M140 545Q800 500 1460 545V720Q800 690 140 720Z" fill="#f2f0ea"/><g fill="#5a5a62">${cobbles}</g>
<path d="M760 720V560H840V720Z" fill="#2a2420"/><rect x="752" y="540" width="96" height="16" fill="#8a8274"/><rect x="770" y="510" width="60" height="26" fill="#2a2420"/><rect x="762" y="500" width="76" height="12" fill="#8a8274"/>`;
    const stone = `<path d="M600 860Q590 740 640 720Q800 700 960 720Q1010 740 1000 860Z" fill="#8c8478"/><path d="${spiral(700, 790, 2.6)}${spiral(790, 785, 2.6)}${spiral(745, 745, 2.2)}${spiral(890, 790, 2.6)}" stroke="#4f4a42" stroke-width="5" fill="none"/>`;
    return svg(`${bg}${clouds([[260, 150, 1], [1300, 130, 1.2]])}${ground(700, '#79b85c')}${mound}${wall}${stone}`, g);
  },

  roundtower() {
    const [g, bg] = sky('#a9c7e6', '#eef3f7');
    const c = '#8d8a80', d = '#6f6c63';
    const tower = `<path d="M720 840L742 230H858L880 840Z" fill="${c}"/><path d="M736 236L800 90L864 236Z" fill="${d}"/>
<path d="M786 560v-60q14 -16 28 0v60z" fill="#2b2925"/><rect x="792" y="400" width="16" height="34" fill="#2b2925"/><rect x="792" y="300" width="16" height="30" fill="#2b2925"/>${[0, 1, 2, 3].map((k) => `<rect x="${756 + k * 24}" y="250" width="12" height="26" fill="#2b2925"/>`).join('')}
<path d="M858 230L880 840H840L830 230Z" fill="#000" opacity=".12"/>`;
    // a small ruined church gable and a high cross beside it
    const church = `<path d="M1000 840V650L1100 560L1200 650V840Z" fill="${c}"/><path d="M1080 840V740q20 -26 40 0V840Z" fill="#2b2925"/>`;
    const cross = `<g fill="${d}"><rect x="476" y="600" width="28" height="240"/><rect x="430" y="640" width="120" height="28"/><circle cx="490" cy="654" r="42" fill="none" stroke="${d}" stroke-width="14"/></g>`;
    return svg(`${bg}${clouds([[300, 180, 1.1], [1260, 230, 1]])}<path d="M0 620Q400 470 800 620T1600 580V900H0Z" fill="#7d9a68"/>${ground(830, '#5f8a4a')}${tower}${church}${cross}`, g);
  },

  dolmen() {
    const [g, bg] = sky('#9fb7cf', '#e6edf3');
    // the portal tomb: two tall portal stones, a lower back stone and the great sloping capstone, on limestone pavement
    let pave = '';
    for (let k = 0; k < 16; k++) pave += `M${k * 110} ${720 + (k % 3) * 8}l${60 + (k % 4) * 10} ${150}`;
    const tomb = `<path d="M600 740V500L660 480L690 740Z" fill="#7b7870"/><path d="M900 740V520L950 500L980 740Z" fill="#7b7870"/><path d="M760 740V560L830 550L850 740Z" fill="#6c6961"/>
<path d="M520 500L1080 430L1100 470L560 560Z" fill="#8d8a82"/><path d="M560 560L1100 470L1100 490L570 580Z" fill="#6c6961"/>`;
    return svg(`${bg}${clouds([[320, 180, 1], [1250, 150, 1.2]])}<path d="M0 640Q400 560 800 620T1600 600V900H0Z" fill="#a6a69a"/>${ground(720, '#b9b7aa')}<path d="${pave}" stroke="#8f8d82" stroke-width="6"/>${tomb}`, g);
  },

  beckett() {
    const [g, bg] = sky('#2b3f7a', '#8aa2d6');
    const w = '#f6f6f2';
    // the curved, leaning pylon and its fan of cables, like the strings of a harp
    let strings = '';
    for (let k = 0; k < 16; k++) {
      const t = k / 15;
      const x = 640 + 260 * t, y = 160 + 420 * t * t;
      strings += `M${n(x + 30 * (1 - t))} ${n(y)}L${n(1000 + k * 34)} 640`;
    }
    for (let k = 0; k < 6; k++) strings += `M${n(670 - k * 6)} ${n(220 + k * 70)}L${n(560 - k * 50)} 640`;
    const pylon = `<path d="M660 650Q560 400 640 150Q700 110 700 160Q640 400 720 650Z" fill="${w}"/>`;
    return svg(`${bg}${skyline(0, 1600, 640, '#22306a', 7, 80, 230)}<rect x="0" y="640" width="1600" height="260" fill="#1c2a5c"/><path d="M0 640H1600V660H0Z" fill="${w}"/><path d="${strings}" stroke="${w}" stroke-width="4"/>${pylon}<path d="M0 720h1600M0 800h1600" stroke="#fff" stroke-width="3" opacity=".15"/>`, g);
  },

  arc() {
    const [g, bg] = sky('#ffb07a', '#ffe6c8');
    const c = '#c8b08a', d = '#a48c66';
    const arch = `<path fill="${c}" fill-rule="evenodd" d="M500 830V240H1100V830H930V560Q800 420 670 560V830Z"/><rect x="480" y="220" width="640" height="40" fill="${d}"/><rect x="490" y="170" width="620" height="50" fill="${c}"/><rect x="480" y="160" width="640" height="14" fill="${d}"/><path d="M500 330H1100M500 370H1100" stroke="${d}" stroke-width="6"/><rect x="540" y="400" width="80" height="140" fill="${d}" opacity=".6"/><rect x="980" y="400" width="80" height="140" fill="${d}" opacity=".6"/>`;
    return svg(`${bg}${sun(260, 260, 100)}${ground(820, '#8a7a6a')}${skyline(0, 470, 830, '#7a6a6a', 2, 40, 110)}${skyline(1130, 1600, 830, '#7a6a6a', 6, 40, 110)}${arch}`, g);
  },

  brandenburg() {
    const [g, bg] = sky('#8db8e6', '#eef5ff');
    const c = '#d9ccad', d = '#b5a682';
    const cols = Array.from({ length: 6 }, (_, k) => `<rect x="${430 + k * 140}" y="420" width="44" height="400" fill="${c}"/>`).join('');
    const top = `<rect x="400" y="380" width="800" height="44" fill="${d}"/><rect x="400" y="320" width="800" height="62" fill="${c}"/><path d="M640 320L800 250L960 320Z" fill="${c}"/>`;
    const quadriga = `<g fill="#3f6b52"><path d="M730 250q10 -40 40 -46l6 -20l10 18q30 4 36 40z"/><path d="M790 200l6 -70l10 0l4 70z"/><circle cx="800" cy="126" r="12"/></g>`;
    return svg(`${bg}${clouds([[260, 170, 1], [1300, 140, 1.1]])}${ground(820, '#9a9488')}${cols}${top}${quadriga}<rect x="380" y="810" width="840" height="20" fill="${d}"/>`, g);
  },

  parthenon() {
    const [g, bg] = sky('#6fb0f0', '#e6f2ff');
    const c = '#efe4cc', d = '#cdbf9f';
    const cols = Array.from({ length: 8 }, (_, k) => (k === 6 ? '' : `<rect x="${380 + k * 120}" y="420" width="60" height="320" fill="${c}"/><path d="M${395 + k * 120} 430v300M${410 + k * 120} 430v300M${425 + k * 120} 430v300" stroke="${d}" stroke-width="3"/>`)).join('');
    const top = `<rect x="350" y="370" width="900" height="54" fill="${c}"/><path d="M350 370L560 300H1000L1100 340L1250 370Z" fill="${c}"/><rect x="330" y="740" width="940" height="26" fill="${d}"/><rect x="310" y="766" width="980" height="26" fill="${c}"/>`;
    return svg(`${bg}${sun(1300, 200, 80, '#fffbe8')}<path d="M0 820Q400 760 800 790T1600 770V900H0Z" fill="#b9a27a"/>${cols}${top}<rect x="1100" y="560" width="60" height="180" fill="${c}"/>`, g);
  },

  moai() {
    const [g, bg] = sky('#ff9966', '#ffd6a5');
    const head = (x, s) => `<g transform="translate(${x} 820) scale(${s})"><path d="M-60 0V-300Q-70 -380 -40 -420Q0 -440 40 -420Q70 -380 60 -300V0Z" fill="#4a4038"/><path d="M-62 -330h124v24h-124z" fill="#3a312b"/><path d="M8 -300q22 40 0 80h-16z" fill="#3a312b"/><path d="M-30 -200h60v12h-60z" fill="#3a312b"/></g>`;
    return svg(`${bg}${sun(1280, 300, 120, '#ffe6b0')}<rect x="0" y="760" width="1600" height="140" fill="#3a6f96"/><path d="M0 820Q500 760 1100 800T1600 790V900H0Z" fill="#6e8a4e"/>${head(420, 1)}${head(620, 1.15)}${head(830, 1.05)}${head(1030, 1.2)}`, g);
  },

  fuji() {
    const [g, bg] = sky('#ffb1c1', '#fff1e6');
    return svg(`${bg}${sun(1150, 260, 110, '#ff6f6f')}<path d="M180 820L650 300Q800 230 950 300L1420 820Z" fill="#5f6fa8"/><path d="M650 300Q800 230 950 300L1030 390Q980 370 940 410Q900 370 860 420Q820 380 780 420Q740 375 700 410Q660 370 600 395Z" fill="#fff"/><rect x="0" y="790" width="1600" height="110" fill="#6d8e64"/><path d="M0 820Q400 780 800 810T1600 800V900H0Z" fill="#5d7e54"/>`, g);
  },

  greatwall() {
    const [g, bg] = sky('#a3c4e8', '#eef4fb');
    const path = 'M0 700Q200 560 400 620T760 460T1100 520T1600 380';
    const tower = (x, y) => `<rect x="${x - 40}" y="${y - 90}" width="80" height="90" fill="#a08a6a"/><path d="M${x - 46} ${y - 90}h92v-14h-14v8h-16v-8h-16v8h-16v-8h-16v8h-14z" fill="#a08a6a"/><rect x="${x - 10}" y="${y - 60}" width="20" height="30" fill="#5a4a38"/>`;
    return svg(`${bg}<path d="M0 640Q300 420 600 540T1200 400T1600 340V900H0Z" fill="#6f8f5a"/><path d="M0 760Q400 600 800 700T1600 600V900H0Z" fill="#5c7d48"/><path d="${path}" stroke="#a08a6a" stroke-width="40" fill="none"/><path d="${path}" stroke="#8a7456" stroke-width="40" stroke-dasharray="10 16" fill="none" transform="translate(0 -24)"/>${tower(400, 640)}${tower(760, 480)}${tower(1300, 470)}`, g);
  },

  empire() {
    const [g, bg] = sky('#1d2452', '#5b5fa3');
    const c = '#2a2a3c';
    const bld = `<path fill="${c}" d="M620 860V420H660V340H700V300H730V260H870V300H900V340H940V420H980V860Z"/><path fill="${c}" d="M760 260V200H840V260ZM780 200V150H820V200ZM790 150L800 40L810 150Z"/>`;
    let win = '';
    for (let y = 440; y < 840; y += 30) for (let x = 640; x < 960; x += 26) if ((x * 7 + y * 3) % 5 < 3) win += `<rect x="${x}" y="${y}" width="10" height="14"/>`;
    return svg(`${bg}<circle cx="1260" cy="200" r="60" fill="#fdf6d0"/>${skyline(0, 600, 860, '#232338', 3, 150, 330)}${skyline(1000, 1600, 860, '#232338', 8, 150, 330)}${bld}<g fill="#ffe08a" opacity=".8">${win}</g>`, g);
  },

  cliffs() {
    const [g, bg] = sky('#8db7e0', '#e8f1fa');
    // the cliff faces in layers, the sea, and a little round tower with battlements on top
    const faces = `<path d="M0 360L420 330L520 900H0Z" fill="#5a4e44"/><path d="M420 330L700 380L780 900H520Z" fill="#4a4038"/><path d="M700 380L1000 430L1050 900H780Z" fill="#5a4e44"/><path d="M1000 430L1280 480L1300 900H1050Z" fill="#4a4038"/>
<path d="M0 360L420 330L700 380L1000 430L1280 480V470L1000 418L700 368L420 318L0 348Z" fill="#6fae4f"/>
${Array.from({ length: 9 }, (_, k) => `<path d="M${k * 140} ${420 + k * 14}h120" stroke="#3a322c" stroke-width="5"/>`).join('')}`;
    const tower = `<rect x="300" y="258" width="60" height="80" fill="#8a8478"/><path d="M296 258h68v-12h-10v6h-12v-6h-12v6h-12v-6h-12v6h-10z" fill="#8a8478"/><rect x="322" y="290" width="14" height="22" fill="#3a352e"/>`;
    return svg(`${bg}${clouds([[900, 150, 1.2], [1350, 220, 0.9]])}<rect x="0" y="560" width="1600" height="340" fill="#2f6896"/>${faces}${tower}<path d="M520 880q80 -20 160 0t160 0t160 0t160 0t160 0t160 0" stroke="#fff" stroke-width="5" opacity=".5" fill="none"/>`, g);
  },

  skellig() {
    const [g, bg] = sky('#93a9c4', '#e2e8ef');
    return svg(`${bg}${clouds([[300, 160, 1], [1300, 200, 1.1]])}<rect x="0" y="640" width="1600" height="260" fill="#3d6a8f"/><path d="M380 700L560 380L660 470L760 230L880 420L1000 520L1180 700Z" fill="#4f5148"/><path d="M560 380L660 470L640 520L540 430ZM760 230L880 420L850 460L740 300Z" fill="#6a7d55"/><path d="M1240 700L1320 560L1380 610L1430 520L1520 700Z" fill="#55574e"/><path d="M380 700q100 -18 200 0t200 0t200 0t200 0" stroke="#fff" stroke-width="5" opacity=".6" fill="none"/>`, g);
  },

  hook() {
    const [g, bg] = sky('#7fb0e0', '#e9f2fb');
    // a squat medieval lighthouse: white tower with two black bands, the lantern on top, on a rocky headland
    const t = `<path d="M690 760L705 300H895L910 760Z" fill="#f4f2ec"/><path d="M698 520L702 440H898L902 520Z" fill="#1d1d22"/><path d="M693 680L696 600H904L907 680Z" fill="#1d1d22"/><rect x="740" y="230" width="120" height="74" fill="#1d1d22"/><rect x="755" y="240" width="90" height="50" fill="#ffe28a"/><path d="M730 232L800 180L870 232Z" fill="#1d1d22"/><rect x="690" y="296" width="220" height="14" fill="#1d1d22"/>
<rect x="780" y="360" width="40" height="50" rx="20" fill="#3a3a40"/>`;
    return svg(`${bg}<rect x="0" y="700" width="1600" height="200" fill="#2f6896"/><path d="M380 760Q600 700 1000 720Q1200 740 1300 800V900H340Z" fill="#6c6a60"/>${ground(800, '#5f8a48')}${t}<path d="M300 840q120 -24 240 0t240 0t240 0t240 0" stroke="#fff" stroke-width="5" opacity=".5" fill="none"/>`, g);
  },

  // ---- child-friendly pictures: things, not places
  castle() {
    const [g, bg] = sky('#8ec5ff', '#e6f3ff');
    const c = '#b8b2c8', d = '#8f88a6';
    const merlons = (x, y, w) => Array.from({ length: Math.floor(w / 40) }, (_, k) => (k % 2 ? '' : `<rect x="${x + k * 40}" y="${y - 30}" width="40" height="30" fill="${c}"/>`)).join('');
    return svg(`${bg}${sun(1320, 180, 80)}${clouds([[300, 170, 1.1]])}${ground(800, '#69b04f')}<rect x="520" y="420" width="560" height="380" fill="${c}"/>${merlons(520, 420, 600)}<rect x="400" y="300" width="160" height="500" fill="${c}"/>${merlons(400, 300, 200)}<rect x="1040" y="300" width="160" height="500" fill="${c}"/>${merlons(1040, 300, 200)}<path d="M720 800V620Q800 540 880 620V800Z" fill="#5a3a22"/><rect x="460" y="400" width="40" height="70" rx="20" fill="${d}"/><rect x="1100" y="400" width="40" height="70" rx="20" fill="${d}"/><rect x="640" y="500" width="40" height="70" rx="20" fill="${d}"/><rect x="920" y="500" width="40" height="70" rx="20" fill="${d}"/><rect x="476" y="180" width="8" height="100" fill="#555"/><path d="M484 182h70l-14 22l14 22h-70z" fill="#ff5a5a"/>`, g);
  },

  lighthouse() {
    const [g, bg] = sky('#7fc0ff', '#e3f3ff');
    const t = `<path d="M720 800L745 300H855L880 800Z" fill="#fff"/>${[0, 1, 2].map((k) => `<path d="M${727 + k * 5} ${680 - k * 150}L${731 + k * 5} ${620 - k * 150}H${869 - k * 5}L${873 - k * 5} ${680 - k * 150}Z" fill="#e8413a"/>`).join('')}<rect x="735" y="230" width="130" height="70" fill="#333"/><rect x="750" y="240" width="100" height="50" fill="#ffe066"/><path d="M725 232L800 170L875 232Z" fill="#e8413a"/><rect x="720" y="294" width="160" height="12" fill="#333"/><path d="M800 265L1400 160V370Z" fill="#fff6a8" opacity=".45"/>`;
    return svg(`${bg}<rect x="0" y="700" width="1600" height="200" fill="#2e7cc2"/><path d="M560 820Q620 720 800 720Q980 720 1040 820V900H560Z" fill="#7c6a5a"/>${t}<path d="M0 760q100 -20 200 0t200 0t200 0M1040 780q100 -20 200 0t200 0t200 0" stroke="#fff" stroke-width="6" opacity=".6" fill="none"/>`, g);
  },

  windmill() {
    const [g, bg] = sky('#8fd0ff', '#eaf7ff');
    const blade = (a) => `<g transform="rotate(${a} 800 330)"><rect x="790" y="40" width="20" height="290" fill="#6b4a2a"/><rect x="810" y="60" width="70" height="240" fill="#f6efe2" stroke="#6b4a2a" stroke-width="6"/></g>`;
    return svg(`${bg}${clouds([[300, 160, 1.2], [1300, 200, 1]])}${ground(760, '#6cc04a')}<path d="M690 800L730 380H870L910 800Z" fill="#c9553f"/><path d="M710 390L800 290L890 390Z" fill="#7a3a2a"/><path d="M770 800V700Q800 670 830 700V800Z" fill="#5a3a22"/><rect x="780" y="520" width="40" height="50" fill="#ffe9a0"/>${[20, 110, 200, 290].map(blade).join('')}<circle cx="800" cy="330" r="24" fill="#5a3a22"/>${Array.from({ length: 12 }, (_, k) => `<circle cx="${120 + k * 120}" cy="${830 + (k % 2) * 20}" r="14" fill="${['#ff5a8a', '#ffd84a', '#ff8a3a'][k % 3]}"/>`).join('')}`, g);
  },

  igloo() {
    const [g, bg] = sky('#9ad0ff', '#f0f8ff');
    let bricks = '';
    for (let r = 0; r < 5; r++) bricks += `M${520 + r * 30} ${780 - r * 70}H${1080 - r * 30}`;
    return svg(`${bg}${sun(1300, 180, 70, '#fff9d8')}${ground(760, '#f4f9ff')}<path d="M480 780Q480 400 800 400Q1120 400 1120 780Z" fill="#fff" stroke="#b9d6ee" stroke-width="8"/><path d="${bricks}" stroke="#b9d6ee" stroke-width="6"/><path d="M700 780V680Q800 600 900 680V780Z" fill="#7aa9d6"/><path d="M0 780h1600" stroke="#cfe3f3" stroke-width="10"/>`, g);
  },

  rainbow() {
    const [g, bg] = sky('#7fc4ff', '#dff1ff');
    const cols = ['#e8413a', '#ff8a2a', '#ffd84a', '#4cc04a', '#3a8aff', '#5a4ad0', '#9a4ac0'];
    const arcs = cols.map((c, k) => `<path d="M${260 + k * 40} 800A${540 - k * 40} ${540 - k * 40} 0 0 1 ${1340 - k * 40} 800" stroke="${c}" stroke-width="42" fill="none"/>`).join('');
    return svg(`${bg}${arcs}${clouds([[300, 780, 2.2], [1300, 780, 2.2]], '#fff', 1)}`, g);
  },

  volcano() {
    const [g, bg] = sky('#ffb27a', '#ffe7c8');
    return svg(`${bg}<path d="M240 820L680 330H920L1360 820Z" fill="#7a5a48"/><path d="M680 330H920L880 380Q800 420 720 380Z" fill="#e8413a"/><path d="M760 360Q700 520 740 600Q780 500 800 380Q840 520 880 560Q900 460 840 360Z" fill="#ff6a2a"/><g fill="#8a8a92" opacity=".8"><circle cx="800" cy="240" r="70"/><circle cx="880" cy="170" r="60"/><circle cx="960" cy="110" r="50"/></g>${ground(800, '#6a8a48')}`, g);
  },

  rocket() {
    const [g, bg] = sky('#101442', '#3a3f8a');
    let stars = '';
    for (let k = 0; k < 40; k++) stars += `<circle cx="${(k * 397) % 1600}" cy="${(k * 211) % 900}" r="${2 + (k % 3)}" fill="#fff"/>`;
    return svg(`${bg}${stars}<g transform="rotate(30 800 450)"><path d="M800 120Q900 240 900 520H700Q700 240 800 120Z" fill="#f2f2f6"/><path d="M800 120Q850 180 872 260H728Q750 180 800 120Z" fill="#e8413a"/><circle cx="800" cy="360" r="46" fill="#5ab4ff" stroke="#8a8aa0" stroke-width="12"/><path d="M700 440L620 600H700ZM900 440L980 600H900Z" fill="#e8413a"/><path d="M730 520h140l-20 40h-100z" fill="#8a8aa0"/><path d="M740 560Q800 760 860 560Z" fill="#ffb02a"/><path d="M770 560Q800 680 830 560Z" fill="#ffe66a"/></g>`, g);
  },
};

// ---------------------------------------------------------------- GAA colours on a plain jersey

/**
 * A plain short-sleeved jersey (no crest, no maker's mark, no real kit design) in a county's colours.
 * pattern: 'band' (a chest hoop), 'hoops', 'stripes', 'halves', 'yoke' (shoulders), 'sash', 'trim' (collar and cuffs only), 'tri' (three hoops).
 */
export function jersey({ body, second, third, pattern = 'band' }) {
  const shape = 'M560 230L700 180Q800 230 900 180L1040 230L1220 360L1130 480L1040 430V820H560V430L470 480L380 360Z';
  let pat = '';
  switch (pattern) {
    case 'band':
      pat = `<rect x="300" y="470" width="1000" height="120" fill="${second}"/>`;
      break;
    case 'hoops':
      pat = Array.from({ length: 6 }, (_, k) => (k % 2 ? `<rect x="300" y="${180 + k * 110}" width="1000" height="110" fill="${second}"/>` : '')).join('');
      break;
    case 'stripes':
      pat = Array.from({ length: 9 }, (_, k) => (k % 2 ? `<rect x="${360 + k * 100}" y="150" width="100" height="700" fill="${second}"/>` : '')).join('');
      break;
    case 'halves':
      pat = `<rect x="800" y="150" width="500" height="700" fill="${second}"/>`;
      break;
    case 'yoke':
      pat = `<path d="M300 150H1300V400Q800 470 300 400Z" fill="${second}"/>`;
      break;
    case 'sash':
      pat = `<path d="M600 160L760 160L1100 760V860H940L560 280Z" fill="${second}"/>`;
      break;
    case 'tri':
      pat = `<rect x="300" y="430" width="1000" height="110" fill="${second}"/><rect x="300" y="540" width="1000" height="110" fill="${third ?? second}"/>`;
      break;
    case 'trim':
      pat = '';
      break;
  }
  const trimC = pattern === 'trim' || pattern === 'stripes' || pattern === 'hoops' ? second : third ?? second;
  const defs = `<radialGradient id="fl" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="#3a4a7a"/><stop offset="1" stop-color="#121833"/></radialGradient><clipPath id="j"><path d="${shape}"/></clipPath><linearGradient id="sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".18"/><stop offset=".3" stop-color="#fff" stop-opacity=".08"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>`;
  const cuffs = `<path d="M380 360L470 480L494 467L404 347Z" fill="${trimC}"/><path d="M1220 360L1130 480L1106 467L1196 347Z" fill="${trimC}"/>`;
  const collar = `<path d="M700 180Q800 230 900 180L880 168Q800 205 720 168Z" fill="${trimC}"/><path d="M712 186Q800 300 888 186Q800 246 712 186Z" fill="${trimC}"/>`;
  return svg(`<rect width="${W}" height="${H}" fill="url(#fl)"/><ellipse cx="800" cy="870" rx="520" ry="40" fill="#000" opacity=".35"/><g clip-path="url(#j)"><rect x="300" y="150" width="1000" height="700" fill="${body}"/>${pat}<rect x="300" y="150" width="1000" height="700" fill="url(#sh)"/></g>${cuffs}${collar}<path d="${shape}" fill="none" stroke="#0b0d1a" stroke-width="8" stroke-linejoin="round"/><path d="M560 430V820M1040 430V820" stroke="#000" stroke-opacity=".12" stroke-width="6"/>`, defs);
}

// ---------------------------------------------------------------- child: shapes, colours, counting

const PAPER = '<rect width="1600" height="900" fill="#fff8e8"/>';
const SHAPES = {
  circle: (f) => `<circle cx="800" cy="450" r="300" fill="${f}"/>`,
  square: (f) => `<rect x="500" y="150" width="600" height="600" rx="12" fill="${f}"/>`,
  triangle: (f) => `<path d="M800 120L1160 780H440Z" fill="${f}" stroke="${f}" stroke-width="24" stroke-linejoin="round"/>`,
  star: (f) => {
    const p = [];
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? 150 : 360, a = -Math.PI / 2 + (k * Math.PI) / 5;
      p.push(`${n(800 + r * Math.cos(a))} ${n(470 + r * Math.sin(a))}`);
    }
    return `<path d="M${p.join('L')}Z" fill="${f}" stroke="${f}" stroke-width="20" stroke-linejoin="round"/>`;
  },
  heart: (f) => `<path d="M800 790C520 600 420 470 450 330C480 190 680 160 800 320C920 160 1120 190 1150 330C1180 470 1080 600 800 790Z" fill="${f}"/>`,
  rectangle: (f) => `<rect x="300" y="260" width="1000" height="380" rx="12" fill="${f}"/>`,
  diamond: (f) => `<path d="M800 110L1100 450L800 790L500 450Z" fill="${f}"/>`,
  moon: (f) => `<path d="M900 140A330 330 0 1 0 900 760A260 260 0 1 1 900 140Z" fill="${f}"/>`,
};
export function shape(name, fill) {
  return svg(`${PAPER}<ellipse cx="800" cy="830" rx="380" ry="30" fill="#000" opacity=".08"/>${SHAPES[name](fill)}`);
}

/** A balloon of one colour: "what colour is this balloon?" */
export function balloon(fill) {
  return svg(`<rect width="1600" height="900" fill="#cfeaff"/>${clouds([[300, 200, 1.2], [1300, 250, 1]], '#fff', 0.9)}<path d="M800 640Q780 720 820 790T800 880" stroke="#555" stroke-width="5" fill="none"/><path d="M800 640L780 670H820Z" fill="${fill}"/><ellipse cx="800" cy="390" rx="200" ry="250" fill="${fill}"/><ellipse cx="730" cy="300" rx="40" ry="70" fill="#fff" opacity=".35" transform="rotate(20 730 300)"/>`);
}

/** `count` of one thing in a tidy grid: "how many stars?" */
export function countOf(thing, count, fill) {
  const per = count <= 5 ? count : Math.ceil(count / 2);
  const rows = Math.ceil(count / per);
  const items = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / per), c = i % per;
    const inRow = Math.min(per, count - r * per);
    const x = 800 + (c - (inRow - 1) / 2) * 260;
    const y = 450 + (r - (rows - 1) / 2) * 300;
    items.push(`<g transform="translate(${n(x)} ${n(y)}) scale(.34) translate(-800 -450)">${SHAPES[thing](fill)}</g>`);
  }
  return svg(`${PAPER}${items.join('')}`);
}

export { LANDMARKS };
