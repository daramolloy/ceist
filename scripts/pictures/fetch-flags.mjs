// Downloads the national flag SVGs for the picture questions from Wikimedia Commons, once, into
// .cache/pictures/flags/ (gitignored), with each file's licence from the Commons API. Only files the
// API marks public domain (or CC0) are kept. scripts/pictures/build.mjs then minifies them into
// public/images/q/ and records the licence in public/images/q/CREDITS.md.
//   node scripts/pictures/fetch-flags.mjs          fetch what is missing
//   node scripts/pictures/fetch-flags.mjs --force  fetch everything again
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** key -> Commons file title (without "File:"). */
export const FLAGS = {
  ireland: 'Flag of Ireland.svg',
  'ivory-coast': "Flag of Côte d'Ivoire.svg",
  france: 'Flag of France.svg',
  italy: 'Flag of Italy.svg',
  germany: 'Flag of Germany.svg',
  // the civil flag (no coat of arms): the full state flag's SVG is over the 100 KB limit
  spain: 'Flag of Spain (Civil).svg',
  uk: 'Flag of the United Kingdom.svg',
  usa: 'Flag of the United States.svg',
  japan: 'Flag of Japan.svg',
  canada: 'Flag of Canada.svg',
  brazil: 'Flag of Brazil.svg',
  australia: 'Flag of Australia.svg',
  'new-zealand': 'Flag of New Zealand.svg',
  china: "Flag of the People's Republic of China.svg",
  india: 'Flag of India.svg',
  'south-korea': 'Flag of South Korea.svg',
  greece: 'Flag of Greece.svg',
  sweden: 'Flag of Sweden.svg',
  norway: 'Flag of Norway.svg',
  denmark: 'Flag of Denmark.svg',
  finland: 'Flag of Finland.svg',
  iceland: 'Flag of Iceland.svg',
  switzerland: 'Flag of Switzerland.svg',
  netherlands: 'Flag of the Netherlands.svg',
  belgium: 'Flag of Belgium.svg',
  poland: 'Flag of Poland.svg',
  portugal: 'Flag of Portugal.svg',
  mexico: 'Flag of Mexico.svg',
  argentina: 'Flag of Argentina.svg',
  jamaica: 'Flag of Jamaica.svg',
  'south-africa': 'Flag of South Africa.svg',
  nigeria: 'Flag of Nigeria.svg',
  kenya: 'Flag of Kenya.svg',
  egypt: 'Flag of Egypt.svg',
  turkey: 'Flag of Turkey.svg',
  ukraine: 'Flag of Ukraine.svg',
  austria: 'Flag of Austria.svg',
  czechia: 'Flag of the Czech Republic.svg',
  scotland: 'Flag of Scotland.svg',
  wales: 'Flag of Wales.svg',
  cuba: 'Flag of Cuba.svg',
  chile: 'Flag of Chile.svg',
  colombia: 'Flag of Colombia.svg',
  vietnam: 'Flag of Vietnam.svg',
  bangladesh: 'Flag of Bangladesh.svg',
  pakistan: 'Flag of Pakistan.svg',
  nepal: 'Flag of Nepal.svg',
  lebanon: 'Flag of Lebanon.svg',
  cyprus: 'Flag of Cyprus.svg',
  israel: 'Flag of Israel.svg',
  hungary: 'Flag of Hungary.svg',
  croatia: 'Flag of Croatia.svg',
  romania: 'Flag of Romania.svg',
  ghana: 'Flag of Ghana.svg',
  morocco: 'Flag of Morocco.svg',
  peru: 'Flag of Peru.svg',
  uruguay: 'Flag of Uruguay.svg',
  thailand: 'Flag of Thailand.svg',
  indonesia: 'Flag of Indonesia.svg',
  monaco: 'Flag of Monaco.svg',
  'saudi-arabia': 'Flag of Saudi Arabia.svg',
  bhutan: 'Flag of Bhutan.svg',
  'sri-lanka': 'Flag of Sri Lanka.svg',
  estonia: 'Flag of Estonia.svg',
  bulgaria: 'Flag of Bulgaria.svg',
  senegal: 'Flag of Senegal.svg',
  'trinidad-and-tobago': 'Flag of Trinidad and Tobago.svg',
  malta: 'Flag of Malta.svg',
  kazakhstan: 'Flag of Kazakhstan.svg',
};

export const FLAG_CACHE = join('.cache', 'pictures', 'flags');
const UA = 'ceist-quiz-asset-fetch/1.0 (picture questions; one-off download)';
const OK_LICENCE = /^(public domain|cc0)/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** GET with retries and a growing pause when Commons asks us to slow down. */
async function get(url) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: { 'user-agent': UA } });
    const body = await r.text();
    if (r.ok && !/^You are making too many requests/.test(body)) return body;
    await sleep(8000 * (i + 1));
  }
  throw new Error(`failed ${url}`);
}

async function fetchOne(key, title) {
  const api = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|size|extmetadata&titles=${encodeURIComponent('File:' + title)}`;
  const j = JSON.parse(await get(api));
  const page = Object.values(j.query.pages)[0];
  const info = page.imageinfo?.[0];
  if (!info) throw new Error(`${key}: no such file ${title}`);
  const m = info.extmetadata ?? {};
  const licence = m.LicenseShortName?.value ?? '';
  const strip = (v) => String(v ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const rec = {
    key,
    title,
    pageid: page.pageid,
    page: `https://commons.wikimedia.org/?curid=${page.pageid}`,
    licence: strip(licence),
    usage: strip(m.UsageTerms?.value),
    artist: strip(m.Artist?.value).slice(0, 200),
    bytes: info.size,
  };
  if (!OK_LICENCE.test(rec.licence)) {
    console.warn(`skip ${key}: licence "${rec.licence}"`);
    return null;
  }
  await sleep(1500);
  const svg = await get(info.url.split('?')[0]);
  if (!/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(svg) || /<html/i.test(svg)) throw new Error(`${key}: not an SVG`);
  writeFileSync(join(FLAG_CACHE, `${key}.svg`), svg);
  return rec;
}

if (process.argv[1]?.endsWith('fetch-flags.mjs')) {
  const force = process.argv.includes('--force');
  mkdirSync(FLAG_CACHE, { recursive: true });
  const metaFile = join(FLAG_CACHE, 'licences.json');
  const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};
  for (const [key, title] of Object.entries(FLAGS)) {
    if (!force && meta[key]?.title === title && existsSync(join(FLAG_CACHE, `${key}.svg`))) continue;
    try {
      const rec = await fetchOne(key, title);
      if (rec) meta[key] = rec;
      else delete meta[key];
      console.log(`${key}: ${rec ? rec.licence : 'skipped'}`);
    } catch (e) {
      console.warn(String(e));
    }
    await sleep(2500);
  }
  writeFileSync(metaFile, JSON.stringify(meta, null, 1) + '\n');
}
