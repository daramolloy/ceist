// Host and watch screens: one pure function from a room state message to HTML, so
// every phase is testable without a browser. main.ts puts it on the page and keeps
// the timers moving between states.
import { DEFAULT_PACE, LEVELS, PACES, ROUND_ORDER, type Level, type Pace, type PlayerResult, type PlayerView, type Standing, type StateMsg } from '../shared/protocol';
import { categoryName } from '../shared/content';
import { avatarSvg } from './avatars';
import { awardsScreen } from './awards';
import { playerBadge, playerCast, podiumCast } from './castview';
import { hostSvg, HOST_NAME_HTML, type Pose } from './character';
import {
  boltSvg, burst, chartTags, cloudSvg, coinFlight, coneSvg, crownSvg, flameSvg, podiumX, potSvg, shamrockSvg, sootSvg, splitPunch, spoonSvg, starSvg, tumbleweedSvg,
} from './fx';
import { KEY_HELP, KEY_HINT, type KeyAction } from './keys';
import { PICTURE_BLURB, PICTURE_ICON, pictureDeco, pictureDemo, pictureFrame } from './pictures';
import { qrSvg } from './qr';
import { LEVEL_LABELS, PACE_LABELS, pubModeFor, type HostSettings } from './settings';
import type { ShowStatsView } from './stats';
import { ANSWER_COLOURS } from './theme';

export interface RenderCtx {
  role: 'host' | 'watch';
  /** Link the phones open (in the QR code). */
  joinUrl: string;
  /** Current server time (epoch ms). */
  now: number;
  /** What the host is saying, if anything; `since` (same clock as `now`) keeps the bubble's timing across redraws. */
  line: { text: string; pose: Pose; since?: number } | null;
  /** Streaks, steals and the previous scoreboard (stats.ts), for the podium flames, callouts and the score race. */
  stats?: Partial<ShowStatsView>;
  /** Players whose buzzer just went (podium flash). */
  buzzing: string[];
  settings: HostSettings;
  settingsOpen?: boolean;
  offline?: boolean;
  /** Host pose when he is not talking. */
  pose?: Pose;
  /** Player id -> server time their character arrived (a join or a pick): the cheeky entrance (castview.ts). */
  arrivals?: Record<string, number>;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const fmt = (n: number) => (n < 0 ? '-' : '') + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n);
const secsLeft = (deadline: number | undefined, now: number) => (deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0);

// Round icons as SVG (emoji fonts are missing on many TV browsers).
const ICON = (body: string) => `<svg class="ri-svg" viewBox="0 0 100 100" aria-hidden="true">${body}</svg>`;
const ROUND_ICON: Record<string, string> = {
  fastest: ICON('<path d="M58 4L18 58h26l-8 38 46-58H54z" fill="#FFC21A" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>'),
  steal: ICON('<path d="M38 22h24l-6 10q30 14 26 44-2 18-32 18T18 76q-4-30 26-44z" fill="#C9A2FF" stroke="#fff" stroke-width="4"/><path d="M34 14q16 10 32 0" stroke="#fff" stroke-width="5" fill="none"/><text x="50" y="80" font-size="34" text-anchor="middle" font-weight="900" fill="#14082e">€</text>'),
  bomb: '',
  picture: PICTURE_ICON,
  countdown: ICON('<path d="M24 8h52M24 92h52M30 8q0 30 20 42Q30 62 30 92M70 8q0 30-20 42 20 12 20 42" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M36 22h28q-4 14-14 22-10-8-14-22zM50 66q-12 6-14 20h28q-2-14-14-20z" fill="#14C76A"/>'),
  final: ICON('<path d="M28 10h44v26q0 24-22 28-22-4-22-28z" fill="#FFC83D" stroke="#fff" stroke-width="4"/><path d="M28 18H12q0 22 18 22M72 18h16q0 22-18 22" stroke="#FFC83D" stroke-width="6" fill="none"/><path d="M44 64h12v14H44zM30 80h40v12H30z" fill="#FFC83D" stroke="#fff" stroke-width="3"/>'),
};
const ROUND_BLURB: Record<string, string> = {
  fastest: 'Right answers score. The faster you are, the more you get.',
  steal: 'Fastest right answer robs points off a rival of their choosing.',
  bomb: 'Only the holder can answer. Get it right and pass the bomb on. Do not be holding it when it goes off.',
  countdown: 'Points drain away while you think. Wrong answers cost you.',
  picture: PICTURE_BLURB,
  final: 'Everyone plays for the pot. Right answers share it; nobody right, it rolls over.',
};

function podium(p: PlayerView, s: StateMsg, ctx: RenderCtx, res: PlayerResult | undefined, index: number): string {
  const cls = [`av-${esc(p.avatar)}`];
  if (!p.connected) cls.push('offline');
  if (s.phase === 'question' && s.answered?.includes(p.id)) cls.push('locked');
  if (ctx.buzzing.includes(p.id)) cls.push('buzz');
  const holds = s.bomb?.holderId === p.id && (s.phase === 'question' || s.phase === 'pass' || (s.phase === 'reveal' && s.round?.kind === 'bomb'));
  if (holds) cls.push('has-bomb');
  if (s.stealerId === p.id) cls.push('stealer');
  if (s.captainId === p.id) cls.push('captain');
  if (s.phase === 'explode' && s.results?.explosion?.playerId === p.id) cls.push('exploded');
  if (res) cls.push(res.correct ? 'correct' : res.choice === null ? 'noanswer' : 'incorrect');
  const steal = s.phase === 'reveal' ? s.results?.steal : undefined;
  if (steal?.targetId === p.id) cls.push('robbed');
  if (steal?.targetId && steal.stealerId === p.id) cls.push('robber');
  if (s.phase === 'reveal' && s.results?.pot?.winners.includes(p.id)) cls.push('pot-winner');
  // a wrong answer's penalty is written on its rain cloud
  const wrong = !!res && !res.correct && res.choice !== null;
  const delta = res && res.delta !== 0 && !wrong ? `<div class="delta ${res.delta > 0 ? 'up' : 'down'}">${signed(res.delta)}</div>` : '';
  const pick = res && res.choice !== null ? `<div class="pick a${res.choice}">${ANSWER_COLOURS[res.choice].letter}</div>` : '';
  // comic reactions: a shamrock burst for a right answer, a rain cloud for a wrong one, snoring for no answer
  const fx = !res ? '' : res.correct ? burst(levelOf(s, ctx)) : wrong ? `<div class="rain${res.delta ? ' has-n' : ''}">${cloudSvg()}${res.delta ? `<b class="delta down">${signed(res.delta)}</b>` : ''}</div>` : `<div class="zzz"><i>z</i><i>z</i><i>Z</i></div>`;
  const streak = ctx.stats?.streaks?.[p.id] ?? 0;
  const flame = streak >= 3 && LIVE.has(s.phase) ? `<div class="streak">${flameSvg()}<b>${streak}</b></div>` : '';
  return `<div class="podium ${cls.join(' ')}" data-player="${esc(p.id)}"><div class="light"></div>${delta}${pick}${flame}<div class="pod-avatar">${podiumCast(p, index, s, ctx, res)}${holds ? bombSvg('mini') : ''}${fx}</div>${s.captainId === p.id ? captainBadge() : ''}<div class="pod-name">${esc(p.name)}</div><div class="pod-score">${fmt(p.score)}</div></div>`;
}
const LIVE = new Set(['question', 'steal', 'pass', 'reveal']);

function podiums(s: StateMsg, ctx: RenderCtx): string {
  const by = new Map((s.results?.perPlayer ?? []).map((r) => [r.playerId, r]));
  const showRes = s.phase === 'reveal';
  return `<div class="podiums n${s.players.length}">${s.players.map((p, i) => podium(p, s, ctx, showRes ? by.get(p.id) : undefined, i)).join('')}${showRes ? flights(s) : ''}</div>`;
}

/** Coins flying across the podium row: from the robbed player to the robber, or from the pot to its winners. */
function flights(s: StateMsg): string {
  const n = s.players.length;
  const at = (id: string | null | undefined) => s.players.findIndex((p) => p.id === id);
  const st = s.results?.steal;
  if (st?.targetId && at(st.targetId) >= 0 && at(st.stealerId) >= 0)
    return `<div class="flights">${coinFlight(podiumX(at(st.targetId), n), -80, podiumX(at(st.stealerId), n), -80, 5, 0.6)}</div>`;
  const pot = s.results?.pot;
  if (pot?.winners.length) {
    const coins = pot.winners.length > 4 ? 2 : 3;
    return `<div class="flights">${pot.winners.map((w) => at(w)).filter((i) => i >= 0).map((i, k) => coinFlight(770, -400, podiumX(i, n), -80, coins, 1.3 + k * 0.15)).join('')}</div>`;
  }
  return '';
}

export function bombSvg(cls = ''): string {
  return `<svg class="bomb ${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="46" cy="58" r="32" fill="#1b1b2f"/><circle cx="36" cy="48" r="8" fill="#fff" opacity=".35"/><rect x="56" y="18" width="16" height="16" rx="3" transform="rotate(35 64 26)" fill="#555"/><path class="fuse-line" d="M70 20q8-14 20-10" stroke="#c9a46a" stroke-width="4" fill="none"/><g class="spark"><circle cx="90" cy="10" r="7" fill="#FFC21A"/><circle cx="90" cy="10" r="3.5" fill="#fff"/></g></svg>`;
}

/** The level in play: the room's (authoritative) when the state carries it, else the host's own choice. */
export const levelOf = (s: StateMsg, ctx: Pick<RenderCtx, 'settings'>): Level => s.settings?.level ?? ctx.settings.level;
/** The pace in play, the same way. */
export const paceOf = (s: StateMsg, ctx: Pick<RenderCtx, 'settings'>): Pace => s.settings?.pace ?? ctx.settings.pace ?? DEFAULT_PACE;

const name = (s: StateMsg, id?: string | null) => esc(s.players.find((p) => p.id === id)?.name ?? '?');

/** Reveal with results: the answers become an animated bar chart of who picked what. */
const isChart = (s: StateMsg) => s.phase === 'reveal' && s.round?.kind !== 'bomb' && s.question?.answer !== undefined && (s.results?.perPlayer.length ?? 0) > 0;

function chart(s: StateMsg, ctx: RenderCtx): string {
  const q = s.question!;
  const per = s.results!.perPlayer;
  const counts = [0, 1, 2, 3].map((i) => per.filter((r) => r.choice === i).length);
  const most = Math.max(1, ...counts);
  const tags = chartTags(counts, q.answer!, s.players.length, levelOf(s, ctx));
  const nobody = !per.some((r) => r.correct) && !(s.results?.pot?.winners.length);
  const cols = q.choices
    .map((c, i) => {
      const state = i === q.answer ? ' right' : counts[i] ? ' wrong' : ' dim';
      const who = per
        .filter((r) => r.choice === i)
        .map((r, k) => `<span class="who" style="--k:${k}">${playerBadge(s, r.playerId)}</span>`)
        .join('');
      const emoji = q.emoji?.[i] ? `<span class="emoji" aria-hidden="true">${esc(q.emoji[i])}</span>` : '';
      const tag = tags[i] ? `<div class="col-tag">${esc(tags[i])}</div>` : '<div class="col-tag empty"></div>';
      return `<div class="answer a${i}${state}" style="--i:${i}">${i === q.answer ? '<i class="spot" aria-hidden="true"></i>' : ''}${tag}<div class="col-bar"><span class="whos">${who}</span><div class="col-fill" style="--f:${(counts[i] / most).toFixed(3)}"><b class="col-count">${counts[i]}</b></div></div><div class="col-label"><span class="shape">${ANSWER_COLOURS[i].letter}</span>${emoji}<span class="text">${esc(c)}</span></div></div>`;
    })
    .join('');
  return `<div class="answers chart">${cols}${nobody ? `<div class="tumble">${tumbleweedSvg()}</div>` : ''}</div>`;
}

/** Fun stat callouts over the reveal: fastest right answer, a hot streak, or nobody at all. */
function revealStickers(s: StateMsg, ctx: RenderCtx): string {
  const per = s.results?.perPlayer ?? [];
  if (s.phase !== 'reveal' || !per.length || s.round?.kind === 'bomb') return '';
  const child = levelOf(s, ctx) === 'child';
  const out: string[] = [];
  const fastest = per.filter((r) => r.correct && r.ms !== null).sort((a, b) => a.ms! - b.ms!)[0];
  if (fastest) out.push(`<div class="sticker fast">${boltSvg()}<span>Fastest finger: <b>${name(s, fastest.playerId)}</b> ${(fastest.ms! / 1000).toFixed(1)}s</span></div>`);
  else if (per.some((r) => r.choice !== null) && !s.results?.pot?.winners.length) out.push(`<div class="sticker none"><span>${child ? 'Ooh, a tricky one!' : 'Nobody got it!'}</span></div>`);
  const hot = per
    .filter((r) => r.correct)
    .map((r) => ({ id: r.playerId, n: ctx.stats?.streaks?.[r.playerId] ?? 0 }))
    .filter((x) => x.n >= 3)
    .sort((a, b) => b.n - a.n)[0];
  if (hot) out.push(`<div class="sticker hot">${flameSvg()}<span><b>${name(s, hot.id)}</b> ${child ? 'is on a roll' : 'is on fire'}: ${hot.n} in a row!</span></div>`);
  return out.length ? `<div class="stickers">${out.join('')}</div>` : '';
}

function answers(s: StateMsg, ctx: RenderCtx): string {
  if (isChart(s)) return chart(s, ctx);
  const q = s.question!;
  const reveal = q.answer !== undefined;
  const picked = new Set((s.results?.perPlayer ?? []).map((r) => r.choice));
  // while Timmy reads, the choices pop in one by one through the read (delays from the clock, so a redraw keeps them in step)
  const read = !reveal && s.phase === 'question' && s.readUntil && q.readMs ? { start: s.readUntil - q.readMs, ms: q.readMs } : null;
  const pop = (i: number) => (read ? ` style="--pop:${Math.round(read.start + read.ms * (0.3 + 0.16 * i) - ctx.now)}ms"` : '');
  return `<div class="answers${read ? ' timed' : ''}">${q.choices
    .map((c, i) => {
      const state = !reveal ? '' : i === q.answer ? ' right' : picked.has(i as 0) ? ' wrong' : ' dim';
      const who = reveal ? (s.results?.perPlayer ?? []).filter((r) => r.choice === i).map((r) => `<span class="who">${playerBadge(s, r.playerId)}</span>`).join('') : '';
      const emoji = q.emoji?.[i] ? `<span class="emoji" aria-hidden="true">${esc(q.emoji[i])}</span>` : '';
      return `<div class="answer a${i}${state}"${pop(i)}><span class="shape">${ANSWER_COLOURS[i].letter}</span>${emoji}<span class="text">${esc(c)}</span><span class="whos">${who}</span></div>`;
    })
    .join('')}</div>`;
}

function questionHead(s: StateMsg, ctx: RenderCtx): string {
  const r = s.round!;
  const label = r.kind === 'bomb' && s.bomb ? `Bomb ${s.bomb.bombNumber} of ${r.questionCount}` : `Question ${r.questionNumber} of ${r.questionCount}`;
  let extra = '';
  if (s.phase === 'question' && s.value && s.deadline) {
    const span = Math.max(1, s.deadline - s.value.startedAt);
    const f = Math.min(1, Math.max(0, (ctx.now - s.value.startedAt) / span));
    const v = Math.round(s.value.max - (s.value.max - s.value.min) * f);
    // the points melt away like a 99 on a sunny day in Bundoran (app.ts keeps --f moving)
    extra = `<div class="value-box melt" style="--f:${(1 - f).toFixed(3)}">${coneSvg()}<span class="drain" aria-hidden="true"><i></i><i></i><i></i></span><span class="tank" aria-hidden="true"><i></i></span><span class="worth">Worth</span> <span class="value" data-max="${s.value.max}" data-min="${s.value.min}" data-start="${s.value.startedAt}" data-deadline="${s.deadline}">${v}</span></div>`;
  }
  if (s.phase === 'question' && s.pot !== undefined) extra = `<div class="pot-box">${potSvg('pot-gold mini')}Pot <span class="pot">${fmt(s.pot)}</span></div>`;
  if (s.phase === 'reveal') extra = revealStickers(s, ctx);
  // while Timmy reads the question aloud the clock has not started: it counts from readUntil
  const from = s.phase === 'question' ? (s.readUntil ?? 0) : 0;
  const timer =
    s.phase === 'question' && s.deadline
      ? `<div class="timer-wrap"><svg class="ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" data-deadline="${s.deadline}" data-from="${from}" data-total="${Math.max(1000, s.deadline - (s.value?.startedAt ?? Math.max(ctx.now, from)))}"/></svg><div class="timer" data-deadline="${s.deadline}" data-from="${from}">${secsLeft(s.deadline, Math.max(ctx.now, from))}</div></div>`
      : '';
  return `<div class="q-head"><div class="q-label">${label}</div><div class="q-cat cat-${esc(s.question?.category)}">${esc(catName(s.question?.category))}</div>${extra}${timer}</div>`;
}

const catName = categoryName;

function questionCard(s: StateMsg, ctx: RenderCtx, banner = ''): string {
  if (!s.question) return `<div class="center-msg">${banner || 'Get ready…'}</div>`;
  // read-aloud gate: "Listen…" until readUntil (app.ts hides it on time without a redraw)
  const listen =
    s.phase === 'question' && s.readUntil
      ? `<div class="listen${ctx.now >= s.readUntil ? ' done' : ''}" data-until="${s.readUntil}">Listen…</div>`
      : '';
  const card = `<div class="question-card${isChart(s) ? ' compact' : ''}"><div class="q-text">${esc(s.question.question)}</div>${listen}</div>`;
  // a picture question: the picture big on the left, the question and its choices beside it (pictures.ts)
  if (s.question.image)
    return `${questionHead(s, ctx)}<div class="pic-q${isChart(s) ? ' charted' : ''}">${pictureFrame(s.question.image, s, ctx.now)}<div class="pic-side">${card}${banner}${answers(s, ctx)}</div></div>`;
  return `${questionHead(s, ctx)}${card}${banner}${answers(s, ctx)}`;
}

function standings(s: StateMsg): { p: PlayerView; rank: number; score: number }[] {
  const st: Standing[] = s.results?.standings ?? [...s.players].sort((a, b) => b.score - a.score).map((p, i, arr) => ({ playerId: p.id, score: p.score, rank: 1 + arr.findIndex((q) => q.score === p.score) }));
  return st
    .map((x) => ({ p: s.players.find((p) => p.id === x.playerId), rank: x.rank, score: x.score }))
    .filter((x): x is { p: PlayerView; rank: number; score: number } => !!x.p);
}

/** The bomb wobbles faster as the holder's time runs out (app.ts sets .hot1/.hot2 from these). */
const fuseAttrs = (s: StateMsg) => (s.deadline ? ` data-fuse="${s.deadline}" data-from="${s.phase === 'question' ? (s.readUntil ?? 0) : 0}"` : '');
const SWAG = ROUND_ICON.steal.replace('ri-svg', 'swag');

/**
 * The score race between rounds: one lane per player, avatars run from their score at the last
 * scoreboard to the new one, lanes swap on an overtake, the leader gets a crown and last place
 * the wooden spoon (children get a "keep going" star instead).
 */
function race(s: StateMsg, ctx: RenderCtx): string {
  const rows = standings(s);
  const n = rows.length;
  const child = levelOf(s, ctx) === 'child';
  const prev = ctx.stats?.racePrev ?? {};
  const hasPrev = Object.keys(prev).length > 0;
  const top = Math.max(1, ...rows.map((x) => x.score), ...Object.values(prev));
  const prevOrder = [...rows].sort((a, b) => (prev[b.p.id] ?? 0) - (prev[a.p.id] ?? 0));
  const lh = n <= 4 ? 88 : n <= 6 ? 74 : 60;
  const RUN = 840; // px the runner can travel: the track is 952 px wide (1440 - 56 - 230 - 160 - 3 x 14 gaps)
  const x = (v: number) => Math.round((RUN * Math.max(0, Math.min(v, top))) / top);
  const lastRank = rows[n - 1]?.rank;
  const soloLast = n >= 3 && rows.filter((r) => r.rank === lastRank).length === 1 && lastRank !== 1;
  const lanes = rows
    .map((r, i) => {
      const r0 = hasPrev ? prevOrder.indexOf(r) : i;
      const lead = r.rank === 1 && r.score > 0;
      const last = soloLast && i === n - 1;
      const up = hasPrev && r0 > i;
      const prop = lead ? crownSvg() : last ? (child ? `<span class="cheer">${starSvg()}</span>` : spoonSvg()) : '';
      const side = x(r.score) > RUN * 0.55 ? ' left' : '';
      const tag = up ? `<b class="overtake${side}">Overtake!</b>` : last ? `<b class="spoon-tag${side}">${child ? 'Keep going!' : 'Wooden spoon'}</b>` : '';
      return `<div class="lane${lead ? ' lead' : ''}${last ? ' last' : ''}${up ? ' up' : ''}" style="--i:${i};--dy:${(r0 - i) * lh}px"><span class="rank">${r.rank}</span><span class="sname">${esc(r.p.name)}</span><div class="track"><div class="runner" style="--x0:${x(hasPrev ? prev[r.p.id] ?? 0 : 0)}px;--x1:${x(r.score)}px"><div class="hop">${playerBadge(s, r.p.id)}${prop}</div>${tag}</div></div><span class="sscore" style="--s0:${Math.round(hasPrev ? prev[r.p.id] ?? 0 : 0)};--s1:${Math.round(r.score)}">${fmt(r.score)}</span></div>`;
    })
    .join('');
  // the commentary line under the title, and a couple of stat callouts
  let sub = '';
  if (n >= 2) {
    const [a, b] = rows;
    const gap = a.score - b.score;
    sub = gap <= 0 ? 'Dead heat at the top!' : gap < Math.max(150, top * 0.08) ? `Neck and neck! ${esc(a.p.name)} just ahead by ${fmt(gap)}` : `${esc(a.p.name)} out in front by ${fmt(gap)}`;
    if (child) sub += gap <= 0 ? ' Brilliant!' : ', and there\'s loads of game left!';
  }
  const stickers: string[] = [];
  const robbed = Object.entries(ctx.stats?.robbed ?? {}).sort((p, q) => q[1] - p[1])[0];
  if (robbed && robbed[1] > 0 && s.players.some((p) => p.id === robbed[0])) stickers.push(`<div class="sticker robbed">${SWAG}<span>Most robbed: <b>${name(s, robbed[0])}</b> (${robbed[1]}×)</span></div>`);
  const hot = Object.entries(ctx.stats?.streaks ?? {}).sort((p, q) => q[1] - p[1])[0];
  if (hot && hot[1] >= 3 && s.players.some((p) => p.id === hot[0])) stickers.push(`<div class="sticker hot">${flameSvg()}<span><b>${name(s, hot[0])}</b>: ${hot[1]} right in a row</span></div>`);
  return `<div class="scoreboard race" style="--lh:${lh}px"><h2>Scores after round ${(s.round?.index ?? 0) + 1}</h2>${sub ? `<div class="race-sub">${sub}</div>` : ''}<div class="lanes"><div class="finish">${FLAG}</div>${lanes}</div>${stickers.length ? `<div class="stickers">${stickers.join('')}</div>` : ''}</div>`;
}
/** Finish post: a tricolour on a pole. */
const FLAG = `<svg class="flag" viewBox="0 0 60 100" aria-hidden="true"><rect x="4" y="4" width="6" height="94" rx="3" fill="#ddd"/><g class="cloth"><rect x="10" y="6" width="16" height="30" fill="#169b62"/><rect x="26" y="6" width="16" height="30" fill="#fff"/><rect x="42" y="6" width="16" height="30" fill="#ff883e"/></g></svg>`;

/** Sunburst rays behind the round icon: pre-baked SVG wedges (fading out), turned as one layer. */
const RAYS = `<svg viewBox="-100 -100 200 200" aria-hidden="true"><defs><radialGradient id="rayfade"><stop offset=".2" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><g fill="url(#rayfade)">${Array.from({ length: 12 }, (_, k) => `<path d="M0 0L${(100 * Math.cos(((k * 30 - 6) * Math.PI) / 180)).toFixed(1)} ${(100 * Math.sin(((k * 30 - 6) * Math.PI) / 180)).toFixed(1)}A100 100 0 0 1 ${(100 * Math.cos(((k * 30 + 6) * Math.PI) / 180)).toFixed(1)} ${(100 * Math.sin(((k * 30 + 6) * Math.PI) / 180)).toFixed(1)}z"/>`).join('')}</g></svg>`;

/** A little contestant for the round diagrams: a face on a podium (not anyone's avatar). */
const MINI_C = ['#ff7a8a', '#5aa0ff', '#ffd75c', '#4fe095'];
const mini = (k: number, extra = '') =>
  `<div class="mini m${k}" style="--k:${k}"><svg viewBox="0 0 60 90" aria-hidden="true"><circle cx="30" cy="22" r="18" fill="${MINI_C[k % 4]}" stroke="#fff" stroke-width="3"/><circle cx="24" cy="19" r="3" fill="#1b1b2f"/><circle cx="36" cy="19" r="3" fill="#1b1b2f"/><path d="M22 28q8 6 16 0" stroke="#1b1b2f" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="6" y="44" width="48" height="44" rx="6" fill="#3a1b8a" stroke="#fff" stroke-width="3"/><circle class="lamp" cx="30" cy="58" r="6" fill="#777"/></svg>${extra}</div>`;
const MINI_COIN = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="#FFC83D" stroke="#a07800" stroke-width="3"/><path d="M26 13a9 9 0 1 0 0 14M11 18h11M11 23h11" stroke="#a07800" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
const GRAB = '<svg viewBox="0 0 120 80" aria-hidden="true"><rect x="0" y="30" width="62" height="20" rx="8" fill="#2a2a3a"/><path d="M56 22q30-12 50 4 10 10 0 22-8 8-24 8-18 6-26-4z" fill="#fff" stroke="#1b1b2f" stroke-width="4"/></svg>';

/** The round's rules, acted out on a loop by little contestants (CSS on the --clk loop clock). */
function introDemo(kind: string): string {
  const coin = (k: number) => `<i class="d-coin" style="--k:${k}">${MINI_COIN}</i>`;
  switch (kind) {
    case 'fastest':
      return `<div class="ri-demo demo-fastest">${mini(0, '<b class="pts">+1000</b>')}${mini(1, '<b class="pts">+700</b>')}${mini(2, '<b class="pts">+400</b>')}<i class="d-bolt">${ROUND_ICON.fastest}</i></div>`;
    case 'steal':
      return `<div class="ri-demo demo-steal">${mini(0, '<b class="pts down">-300</b>')}${mini(1, '<b class="pts up">+300</b>')}<i class="d-grab"><b>${GRAB}</b></i>${[0, 1, 2].map(coin).join('')}</div>`;
    case 'bomb':
      return `<div class="ri-demo demo-bomb">${mini(0)}${mini(1)}${mini(2, '<i class="d-soot"></i>')}<i class="d-hop"><b>${bombSvg()}</b></i><b class="d-boom">BOOM!</b></div>`;
    case 'countdown':
      return `<div class="ri-demo demo-countdown"><div class="d-tank"><i class="fill"></i><b class="d-val"></b></div>${[0, 1, 2].map(coin).join('')}${mini(1)}</div>`;
    case 'picture':
      return pictureDemo(mini);
    case 'final':
      return `<div class="ri-demo demo-final">${mini(0, '<b class="pts up">+1500</b>')}<i class="d-pot">${potSvg('pot-gold')}</i>${mini(1)}${mini(2, '<b class="pts up">+1500</b>')}${[0, 1, 2, 3].map(coin).join('')}</div>`;
  }
  return '';
}

/** The title card's dressing, one per round type: speed lines, a searchlight, a burning fuse, a clock, curtains. */
function introDeco(kind: string): string {
  switch (kind) {
    case 'fastest':
      return '<div class="ri-deco deco-fastest" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>';
    case 'steal':
      return '<div class="ri-deco deco-steal" aria-hidden="true"><i class="search"></i><i class="prints"></i></div>';
    case 'bomb':
      return '<div class="ri-deco deco-bomb" aria-hidden="true"><i class="fuse"></i><i class="spark"></i></div>';
    case 'countdown':
      return '<div class="ri-deco deco-countdown" aria-hidden="true"><i class="face"></i><i class="hand"></i></div>';
    case 'picture':
      return pictureDeco();
    case 'final':
      return '<div class="ri-deco deco-final" aria-hidden="true"><i class="curtain l"></i><i class="curtain r"></i></div>';
  }
  return '';
}

function main(s: StateMsg, ctx: RenderCtx): string {
  const host = ctx.role === 'host';
  switch (s.phase) {
    case 'lobby': {
      const qr = qrSvg(ctx.joinUrl);
      const who = s.players.length ? `${s.players.length} player${s.players.length === 1 ? '' : 's'} in. ${s.players.length >= 2 ? 'Ready when you are!' : 'Need at least 2.'}` : 'Waiting for players…';
      return `<div class="lobby"><div class="join-card"><div class="join-how">Join on your phone</div><div class="join-url">${esc(ctx.joinUrl.replace(/^https?:\/\//, ''))}</div><div class="code-label">Room code</div><div class="room-code">${esc(s.code ?? '----')}</div></div><div class="qr-card">${qr}<div class="qr-cap">Scan to play</div></div></div><div class="lobby-who">${who}</div><div class="lobby-level">Level: <b>${esc(LEVEL_LABELS[levelOf(s, ctx)])}</b> · Pace: <b>${esc(PACE_LABELS[paceOf(s, ctx)])}</b></div>${host ? `<div class="host-btns">${actionBtn('start', 'Start the show', 'start', 'big-btn primary')}${actionBtn('settings', 'Settings', 'settings-open', 'big-btn alt')}${actionBtn('fullscreen', 'Full screen', 'fullscreen', 'big-btn alt')}</div>` : ''}`;
    }
    case 'intro': {
      const r = s.round!;
      const [irish, english] = r.name.split('!');
      return `<div class="round-intro round-${r.kind}">${introDeco(r.kind)}<div class="ri-num">Round ${r.index + 1} of ${r.total}</div><div class="ri-name"><span class="ri-irish">${esc(irish)}!</span><span class="ri-english">${esc((english ?? '').trim())}</span></div><div class="ri-stage"><div class="ri-icon"><div class="ri-rays">${RAYS}</div>${r.kind === 'bomb' ? bombSvg() : ROUND_ICON[r.kind]}</div>${introDemo(r.kind)}</div><div class="ri-blurb">${esc(ROUND_BLURB[r.kind])}</div></div>`;
    }
    case 'question': {
      const banner = s.round?.kind === 'bomb' && s.bomb ? `<div class="bomb-banner"${fuseAttrs(s)}>${bombSvg('pulse')}<span>${name(s, s.bomb.holderId)} has the bomb!</span></div>` : '';
      return questionCard(s, ctx, banner);
    }
    case 'steal':
      return `${questionCard(s, ctx, `<div class="steal-banner">${SWAG}<span class="big">${name(s, s.stealerId)}</span> picks a victim to rob! <span class="small">${secsLeft(s.deadline, ctx.now)}s</span></div>`)}`;
    case 'pass':
      return questionCard(s, ctx, `<div class="bomb-banner pass"${fuseAttrs(s)}>${bombSvg('pulse')}<span>${name(s, s.bomb?.holderId)}: pass the bomb! Quick!</span></div>`);
    case 'reveal': {
      const r = s.results;
      let banner = '';
      if (r?.steal) banner = r.steal.targetId ? `<div class="steal-banner done">${SWAG}<span class="big">${name(s, r.steal.stealerId)}</span> robbed <span class="big">${name(s, r.steal.targetId)}</span> for ${fmt(r.steal.amount)}!</div>` : `<div class="steal-banner done">No steal this time.</div>`;
      // drumroll: the pot rattles, then the share lands and the coins fly to the winners' podiums
      // the bomb round: a wrong answer (or none) flashes the right one before the holder's next question
      if (s.round?.kind === 'bomb' && s.bomb) {
        const missed = r?.perPlayer.find((x) => x.playerId === s.bomb!.holderId)?.choice == null;
        banner = `<div class="bomb-banner wrong">${bombSvg()}<span>${missed ? 'Too slow!' : 'Wrong!'} ${name(s, s.bomb.holderId)} still has the bomb</span></div>`;
      }
      if (r?.pot) banner = r.pot.winners.length ? `<div class="pot-banner drum">${potSvg()}<span class="pot-text">Pot of ${fmt(r.pot.amount)} shared: ${fmt(r.pot.share)} each to ${r.pot.winners.map((w) => name(s, w)).join(', ')}</span></div>` : `<div class="pot-banner drum rolls">${potSvg()}<span class="pot-text">Nobody got it! ${fmt(r.pot.rollover)} rolls over.</span></div>`;
      return questionCard(s, ctx, banner);
    }
    case 'ready': {
      // the breather between questions: what is coming up, nothing to read or answer yet
      const r = s.round!;
      const bomb = r.kind === 'bomb';
      const label = `${bomb ? 'Bomb' : 'Question'} ${r.questionNumber} of ${r.questionCount}`;
      const cat = s.upNext?.category;
      return `<div class="ready-card"><div class="ready-title">${bomb ? 'Next bomb…' : 'Next question…'}</div><div class="ready-num">${label}</div>${cat ? `<div class="q-cat cat-${esc(cat)}">${esc(catName(cat))}</div>` : ''}<div class="ready-sub">${levelOf(s, ctx) === 'child' ? 'Get ready!' : 'Catch your breath…'}</div></div>`;
    }
    case 'explode': {
      const e = s.results?.explosion;
      const victim = s.players.find((p) => p.id === e?.playerId);
      const smoke = `<div class="smoke">${Array.from({ length: 5 }, (_, k) => `<i style="--k:${k}"></i>`).join('')}</div>`;
      const sooty = victim ? `<div class="sooty">${smoke}${playerCast(s, victim.id, 'wrong', ctx.now, 'avatar')}${sootSvg()}</div>` : '';
      // it went off mid-question: that question's answer, so nobody is left wondering
      const q = s.question;
      const ans = q && q.answer !== undefined ? `<div class="boom-answer">The answer was <span class="shape a${q.answer}">${ANSWER_COLOURS[q.answer].letter}</span> <b>${esc(q.choices[q.answer])}</b></div>` : '';
      return `<div class="explode"><div class="boom-burst"></div><div class="boom-word">BOOM!</div>${sooty}<div class="boom-who">${name(s, e?.playerId)} was left holding it${e ? ` <span class="delta down">${signed(e.delta)}</span>` : ''}</div>${ans}</div>`;
    }
    case 'scores':
      return race(s, ctx);
    case 'awards':
      // the funny end-of-game awards, one card at a time (awards.ts)
      return awardsScreen(s, levelOf(s, ctx), ctx.now);
    case 'over': {
      const rows = standings(s);
      const winners = rows.filter((x) => x.rank === 1);
      return `<div class="over"><div class="over-spots" aria-hidden="true"><i></i><i></i></div><div class="confetti">${Array.from({ length: 20 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><div class="over-title">${winners.length > 1 ? 'Joint winners!' : 'And the winner is…'}</div><div class="winner">${winners.map((w) => `<div class="win-card">${crownSvg()}${playerCast(s, w.p.id, 'win', ctx.now, 'avatar')}<div class="wname">${esc(w.p.name)}</div><div class="wscore">${fmt(w.score)}</div></div>`).join('')}</div><div class="runners">${rows.filter((x) => x.rank !== 1).map((x) => `<span>${x.rank}. ${esc(x.p.name)} ${fmt(x.score)}</span>`).join('')}</div>${host ? `<div class="host-btns">${actionBtn('start', 'Play again', 'start', 'big-btn primary')}${actionBtn('settings', 'Settings', 'settings-open', 'big-btn alt')}</div>` : ''}</div>`;
    }
  }
}

function settingsPanel(st: StateMsg, ctx: RenderCtx): string {
  const s = ctx.settings;
  const level = levelOf(st, ctx);
  // the level is fixed once a game is running (the room refuses the change)
  const locked = st.phase !== 'lobby' && st.phase !== 'over';
  const chk = (n: string, v: boolean, label: string, key?: KeyAction) =>
    `<label class="opt"><input type="checkbox" name="${n}"${v ? ' checked' : ''}> ${label}${key ? ` <kbd>${esc(KEY_HINT[key])}</kbd>` : ''}</label>`;
  const picker = segmented('level', 'Level', LEVELS, LEVEL_LABELS, level, locked, 'opt levels');
  const pacePicker = segmented('pace', 'Pace', PACES, PACE_LABELS, paceOf(st, ctx), locked, 'opt levels paces');
  return `<div class="settings" role="dialog" aria-label="Settings"><h2>Settings</h2>
<div class="pickers">${picker}${pacePicker}</div>
${level === 'adult' ? chk('pubMode', s.pubMode, 'After-the-pub mode (cheekier questions and lines)', 'pub') : ''}
${chk('voice', s.voice, 'Host voice (off: speech bubbles only)', 'voice')}
${chk('sfx', s.sfx, 'Sound effects')}
<div class="opt music-opt"><label><input type="checkbox" name="music"${s.music ? ' checked' : ''}> Music</label><input type="range" name="musicVolume" min="0" max="1" step="0.05" value="${s.musicVolume}" aria-label="Music level"${s.music ? '' : ' disabled'}></div>
${chk('phoneControl', s.phoneControl, 'Phones can control the show (the captain gets Start, Next, Pause and these settings)')}
${captainPicker(st)}
<div class="opt"><span>Volume</span><button type="button" class="mini-btn" data-key="quieter" data-nav="quieter" aria-label="Quieter (key -)">−</button><input type="range" name="volume" min="0" max="1" step="0.05" value="${s.volume}" aria-label="Volume"><button type="button" class="mini-btn" data-key="louder" data-nav="louder" aria-label="Louder (key +)">+</button></div>
<label class="opt">Rounds to play <input type="range" name="rounds" min="1" max="${ROUND_ORDER.length}" step="1" value="${s.rounds}"> <output>${s.rounds}</output></label>
<div class="keys">${KEY_HELP.map(([k, d]) => `<span><kbd>${esc(k)}</kbd> ${esc(d)}</span>`).join(' ')}</div>
<div class="host-btns">${actionBtn('fullscreen', 'Full screen', 'settings-fullscreen', 'big-btn alt')}<button type="button" class="big-btn primary" data-key="settings" data-nav="settings-close">Close <kbd>S</kbd> <kbd>Back</kbd></button></div></div>`;
}

/**
 * A row of choices (level, pace...): radios styled as one segmented control. On a TV remote the
 * arrows left and right change the choice, up and down move to the next row (nav.ts, app.ts).
 */
export function segmented<T extends string>(name: string, legend: string, values: readonly T[], labels: Record<T, string>, current: T, locked: boolean, cls: string): string {
  return `<fieldset class="${cls}" data-seg="${name}"${locked ? ' disabled' : ''}><legend>${esc(legend)}${locked ? ' (set in the lobby)' : ''}</legend>${values
    .map((v) => `<label class="lvl"><input type="radio" name="${name}" value="${v}"${v === current ? ' checked' : ''}><span>${esc(labels[v])}</span></label>`)
    .join('')}</fieldset>`;
}

/** An on-screen button for a host action, its key as a small label: a TV remote has no letter keys. */
export function actionBtn(a: KeyAction, label: string, nav: string, cls = 'big-btn'): string {
  return `<button type="button" class="${cls}" data-key="${a}" data-nav="${nav}">${label} <kbd>${esc(KEY_HINT[a])}</kbd></button>`;
}

/**
 * The game is paused: a big card over the frozen show (the timers stop at state.paused.since, the
 * animations are paused by show.css), with a Resume button on the host screen.
 */
function pausedOverlay(ctx: RenderCtx): string {
  const icon = '<svg class="paused-icon" viewBox="0 0 100 100" aria-hidden="true"><rect x="22" y="14" width="20" height="72" rx="6"/><rect x="58" y="14" width="20" height="72" rx="6"/></svg>';
  const sub = ctx.role === 'host' ? 'Put the kettle on. Everything waits for you.' : 'The host has paused the game. Back in a moment!';
  const btn = ctx.role === 'host' ? `<div class="host-btns">${actionBtn('pause', 'Resume ▶', 'resume', 'big-btn primary')}</div>` : '';
  return `<div class="paused-overlay" role="dialog" aria-label="Paused"><div class="paused-card">${icon}<div class="paused-title">Paused</div><div class="paused-sub">${esc(sub)}</div>${btn}</div></div>`;
}

/** Timmy's speech bubble. `--age` keeps its pop (and a punchline's beat) in step across redraws. */
function bubble(line: NonNullable<RenderCtx['line']>, now: number): string {
  const age = line.since ? Math.max(0, Math.round(now - line.since)) : 0;
  const p = splitPunch(line.text);
  const body = p ? `<span class="setup">${esc(p.setup)}</span> <span class="punch" style="--beat:${p.beatMs}ms">${esc(p.punch)}</span>` : esc(line.text);
  // a long line (a chapter of his life story, up to ~35 words) gets a smaller font so the bubble stays clear of the top bar
  const size = line.text.length > 170 ? ' xlong' : line.text.length > 110 ? ' long' : '';
  return `<div class="bubble${p ? ' has-punch' : ''}${size}" style="--age:${age}ms${p ? `;--beat:${p.beatMs}ms` : ''}">${body}</div>`;
}

export function renderScreen(s: StateMsg, ctx: RenderCtx): string {
  const r = s.round;
  const level = levelOf(s, ctx);
  const pub = pubModeFor(level, s.settings?.pubMode ?? ctx.settings.pubMode);
  const top = `<header class="topbar"><div class="logo">Ceist<span>!</span></div><div class="round-label">${r ? `${esc(r.name)} <small>Round ${r.index + 1}/${r.total}</small>` : ''}</div><div class="code-chip">${s.phase === 'lobby' ? '' : `Join: <b>${esc(s.code ?? '')}</b>`}${level !== 'adult' ? ` <span class="level-tag">${esc(LEVEL_LABELS[level])}</span>` : ''}${pub ? ' <span class="pub-tag">After the pub</span>' : ''}</div></header>`;
  const pose: Pose = ctx.line?.pose ?? ctx.pose ?? (s.phase === 'explode' ? 'shock' : s.phase === 'over' ? 'outro' : 'idle');
  const hostZone = `<div class="host-zone${ctx.line ? ' talking' : ''}" style="--tw:-${Math.round(ctx.now % 2600)}ms"><div class="host-name">${HOST_NAME_HTML}</div>${hostSvg(pose)}${ctx.line ? bubble(ctx.line, ctx.now) : ''}</div>`;
  // a tricolour wipe on the big transitions (round intro, scoreboard, winner)
  const sting = s.phase === 'intro' || s.phase === 'scores' || s.phase === 'over' ? '<div class="sting" aria-hidden="true"><i></i><i></i><i></i></div>' : '';
  const paused = s.paused && s.phase !== 'lobby' && s.phase !== 'over';
  return `<div class="show phase-${s.phase}${r ? ' round-' + r.kind : ''} lvl-${level}${paused ? ' is-paused' : ''}" data-phase="${s.phase}" data-level="${level}" style="--clk:-${Math.round(ctx.now % 12_000)}ms"${r?.kind === 'bomb' && (s.phase === 'question' || s.phase === 'pass') ? fuseAttrs(s) : ''}>${sting}${top}<main class="center">${main(s, ctx)}</main>${hostZone}${podiums(s, ctx)}${paused ? pausedOverlay(ctx) : ''}${ctx.role === 'host' && ctx.settingsOpen ? settingsPanel(s, ctx) : ''}${ctx.offline ? '<div class="offline-banner">Reconnecting…</div>' : ''}${ctx.role === 'watch' ? '<div class="watch-tag">Spectating</div>' : ''}</div>`;
}

/**
 * The host's in-game controls (app.ts puts them in the overlay, outside the redrawn stage, so
 * the focus stays put): shown on a pointer move or any remote key, hidden again after a few seconds.
 */
export function toolbarHtml(): string {
  // the Pause button's label turns into Resume while paused (app.ts updateToolbar)
  const pause = `<button type="button" class="tb-btn" data-key="pause" data-nav="tb-pause"><span class="tb-label">Pause</span> <kbd>${esc(KEY_HINT.pause)}</kbd></button>`;
  return `<div class="toolbar" role="toolbar" aria-label="Show controls">${actionBtn('next', 'Next ▶', 'tb-next', 'tb-btn primary')}${pause}${actionBtn('settings', 'Settings', 'tb-settings', 'tb-btn')}${actionBtn('voice', 'Host voice', 'tb-voice', 'tb-btn')}${actionBtn('fullscreen', 'Full screen', 'tb-fullscreen', 'tb-btn')}</div>`;
}

/** The captain's armband on their podium (the player whose phone can run the show). */
export function captainBadge(): string {
  return `<div class="cap-badge" title="Captain: their phone can run the show"><b>C</b>Captain</div>`;
}

/** Settings: who the captain is; the TV can always pick (connected players only, the room checks). */
function captainPicker(st: StateMsg): string {
  const here = st.players.filter((p) => p.connected);
  if (!here.length) return '';
  return `<fieldset class="opt levels captains" data-seg="captain"><legend>Captain (their phone can run the show)</legend>${here
    .map((p) => `<label class="lvl"><input type="radio" name="captain" value="${esc(p.id)}"${p.id === st.captainId ? ' checked' : ''}><span>${esc(p.name)}</span></label>`)
    .join('')}</fieldset>`;
}
