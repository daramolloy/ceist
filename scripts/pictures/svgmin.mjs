// A small SVG minifier for the picture questions (no dependencies).
// Strips what a quiz picture must not carry (titles, descriptions, metadata, comments, editor
// attributes: they can name the answer) and what it does not need (whitespace, long decimals),
// and renames every id to a short meaningless one so no id gives the answer away either.
import { createHash } from 'node:crypto';

const EDITOR_NS = /\s(?:xmlns:)?(?:inkscape|sodipodi|sketch|dc|cc|rdf|serif|figma|xml:space)(?::[\w-]+)?="[^"]*"/g;

/** Round long decimals (more than `digits` places) in path data and attributes. */
function roundNumbers(s, digits) {
  const re = digits < 3 ? /-?\d*\.\d{2,}(?:e-?\d+)?/gi : /-?\d*\.\d{4,}(?:e-?\d+)?/gi;
  return s.replace(re, (m, at, all) => {
    const n = Number(m);
    if (!Number.isFinite(n)) return m;
    let out = n.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
    if (out === '-0') out = '0';
    // "0.04.5" must not become "0.5": a number that lost its point needs a separator before a ".5" that follows
    if (!out.includes('.') && all[at + m.length] === '.') out += ' ';
    return out;
  });
}

export function minifySvg(src, { digits = 3 } = {}) {
  let s = src.replace(/^\uFEFF/, '');
  s = s.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(metadata|title|desc|sodipodi:namedview|inkscape:[\w-]+)\b[\s\S]*?<\/\1>/g, '');
  s = s.replace(/<(metadata|title|desc|sodipodi:namedview|inkscape:[\w-]+)\b[^>]*\/>/g, '');
  s = s.replace(EDITOR_NS, '');
  s = s.replace(/\s(?:aria-label|aria-labelledby|data-name)="[^"]*"/g, '');
  // classes only matter to a <style> block
  if (!/<style/.test(s)) s = s.replace(/\sclass="[^"]*"/g, '');
  // ids: short and meaningless, references updated (url(#x), href="#x", xlink:href="#x", begin="x.end" is not used in flags)
  const ids = [...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const map = new Map();
  ids.forEach((id, i) => map.set(id, `i${i.toString(36)}`));
  if (map.size) {
    s = s.replace(/\sid="([^"]+)"/g, (_, id) => ` id="${map.get(id)}"`);
    s = s.replace(/(url\(\s*['"]?#)([^'")\s]+)(['"]?\s*\))/g, (m, a, id, b) => (map.has(id) ? a + map.get(id) + b : m));
    s = s.replace(/((?:xlink:)?href=")#([^"]+)"/g, (m, a, id) => (map.has(id) ? `${a}#${map.get(id)}"` : m));
  }
  // drop references to ids that no longer exist? (none are removed) -- keep as is
  s = roundNumbers(s, digits);
  s = s.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').replace(/\s*(\/?>)/g, '$1').trim();
  return s;
}

/** The opaque file name of a picture: a hash of its bytes, so the name says nothing about the answer. */
export function hashName(content, ext = 'svg') {
  return createHash('sha1').update(content).digest('hex').slice(0, 12) + '.' + ext;
}
