// Map outlines for the picture questions, drawn from Natural Earth (public domain,
// https://www.naturalearthdata.com/about/terms-of-use/): country outlines from the 1:50m
// admin-0 countries and Irish county outlines from the 1:10m admin-1 states and provinces.
// The GeoJSON is downloaded once into .cache/pictures/ne/ (scripts/pictures/build.mjs --fetch).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const NE_DIR = join('.cache', 'pictures', 'ne');
export const NE_FILES = {
  countries: { file: 'ne_50m_admin_0_countries.geojson', url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson' },
  admin1: { file: 'ne_10m_admin_1.geojson', url: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson' },
};

const W = 1600, H = 900;
const SEA = '<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f7fc1"/><stop offset="1" stop-color="#1c5a96"/></linearGradient></defs><rect width="1600" height="900" fill="url(#s)"/>';

let cache = {};
function load(which) {
  if (!cache[which]) {
    const f = join(NE_DIR, NE_FILES[which].file);
    if (!existsSync(f)) throw new Error(`missing ${f}: run node scripts/pictures/build.mjs --fetch`);
    cache[which] = JSON.parse(readFileSync(f, 'utf8')).features;
  }
  return cache[which];
}

/** The polygons (arrays of rings of [lon, lat]) of a geometry. */
const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(a / 2);
}

// Douglas-Peucker on projected points
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (d > max) (max = d), (idx = i);
    }
    if (max > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Fit a set of polygons into the frame (equirectangular, x scaled by cos of the middle latitude). */
function fitter(allPolys, pad = 70) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of allPolys) for (const [lon, lat] of p[0]) {
    minX = Math.min(minX, lon), maxX = Math.max(maxX, lon), minY = Math.min(minY, lat), maxY = Math.max(maxY, lat);
  }
  const k = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  const w = (maxX - minX) * k, h = maxY - minY;
  const s = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
  const ox = (W - w * s) / 2, oy = (H - h * s) / 2;
  return ([lon, lat]) => [ox + (lon - minX) * k * s, oy + (maxY - lat) * s];
}

function pathOf(ps, proj, tol = 0.8) {
  let d = '';
  for (const p of ps)
    for (const ring of p) {
      // a closed ring starts and ends on the same point: simplify it as two open halves, split at the point farthest from the start
      const all = ring.map(proj).slice(0, -1);
      if (all.length < 3) continue;
      let far = 1;
      for (let i = 1; i < all.length; i++) if (Math.hypot(all[i][0] - all[0][0], all[i][1] - all[0][1]) > Math.hypot(all[far][0] - all[0][0], all[far][1] - all[0][1])) far = i;
      const pts = [...simplify(all.slice(0, far + 1), tol), ...simplify([...all.slice(far), all[0]], tol).slice(1, -1)];
      if (pts.length < 3) continue;
      d += 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + 'Z';
    }
  return d;
}

/** Keep the big polygons of a country (drop specks under `minShare` of its largest one) and anything west/east of a cut. */
function countryPolys(name, { minShare = 0.02, filter } = {}) {
  const f = load('countries').find((x) => x.properties.ADMIN === name || x.properties.NAME === name);
  if (!f) throw new Error(`no country ${name}`);
  let ps = polys(f.geometry);
  if (filter) ps = ps.filter(filter);
  const big = Math.max(...ps.map((p) => ringArea(p[0])));
  return ps.filter((p) => ringArea(p[0]) >= big * minShare);
}

/** A country's outline, filled, on a plain sea: "which country has this shape?" */
export function countryMap(name, opts = {}) {
  const ps = countryPolys(name, opts);
  const proj = fitter(ps);
  const d = pathOf(ps, proj);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${SEA}<path d="${d}" fill="#f4e7b8" stroke="#3a2a10" stroke-width="5" stroke-linejoin="round"/></svg>`;
}

const IE_PARTS = {
  Dublin: ['Dublin', 'Dún Laoghaire–Rathdown', 'Fingal', 'South Dublin'],
  Cork: ['Cork'],
  Galway: ['Galway'],
  Limerick: ['Limerick'],
  Waterford: ['Waterford'],
  Tipperary: ['North Tipperary', 'South Tipperary'],
  Laois: ['Laoighis'],
};

function islandUnits() {
  return load('admin1').filter((f) => f.properties.admin === 'Ireland' || f.properties.geonunit === 'Northern Ireland');
}
function countyUnits(county) {
  const names = IE_PARTS[county] ?? [county];
  const us = load('admin1').filter((f) => f.properties.admin === 'Ireland' && names.includes(f.properties.name));
  if (!us.length) throw new Error(`no county ${county}`);
  return us;
}

/**
 * Polygons drawn as one shape: a fat outline stroke under every part, then the fills on top with no
 * stroke, so the borders between the parts (Cork county and city, the four Dublin councils) vanish.
 */
function merged(ps, proj, fill, stroke, sw, tol) {
  const d = pathOf(ps, proj, tol);
  return `<path d="${d}" fill="${stroke}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/><path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="1.5" stroke-linejoin="round"/>`;
}

/** A county's outline on its own: "which county has this shape?" */
export function countyShape(county) {
  const ps = countyUnits(county).flatMap((f) => polys(f.geometry));
  const big = Math.max(...ps.map((p) => ringArea(p[0])));
  const keep = ps.filter((p) => ringArea(p[0]) >= big * 0.01);
  const proj = fitter(keep, 80);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${SEA}${merged(keep, proj, '#7ed07a', '#123d12', 10, 0.8)}</svg>`;
}

/** The island of Ireland with one county picked out: "which county is highlighted?" */
export function countyOnIsland(county) {
  const all = islandUnits().flatMap((f) => polys(f.geometry));
  const big = Math.max(...all.map((p) => ringArea(p[0])));
  const island = all.filter((p) => ringArea(p[0]) >= big * 0.0005);
  const proj = fitter(island, 40);
  const mine = countyUnits(county).flatMap((f) => polys(f.geometry));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${SEA}${merged(island, proj, '#cfe8c8', '#35603a', 6, 1.4)}${merged(mine, proj, '#ff883e', '#7a2e00', 6, 1.2)}</svg>`;
}
