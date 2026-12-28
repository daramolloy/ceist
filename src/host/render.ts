// Host and watch screens: one pure function from a room state message to HTML, so
// every phase is testable without a browser. main.ts puts it on the page and keeps
// the timers moving between states.
import type { PlayerResult, PlayerView, Standing, StateMsg } from '../shared/protocol';
import { avatarSvg } from './avatars';
import { hostSvg, HOST_NAME, type Pose } from './character';
import { KEY_HELP } from './keys';
import { qrSvg } from './qr';
import type { HostSettings } from './settings';
import { ANSWER_COLOURS } from './theme';

export interface RenderCtx {
  role: 'host' | 'watch';
  /** Link the phones open (in the QR code). */
  joinUrl: string;
  /** Current server time (epoch ms). */
  now: number;
  /** What the host is saying, if anything. */
  line: { text: string; pose: Pose } | null;
  /** Players whose buzzer just went (podium flash). */
  buzzing: string[];
  settings: HostSettings;
  settingsOpen?: boolean;
  offline?: boolean;
  /** Host pose when he is not talking. */
  pose?: Pose;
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
  countdown: ICON('<path d="M24 8h52M24 92h52M30 8q0 30 20 42Q30 62 30 92M70 8q0 30-20 42 20 12 20 42" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M36 22h28q-4 14-14 22-10-8-14-22zM50 66q-12 6-14 20h28q-2-14-14-20z" fill="#14C76A"/>'),
  final: ICON('<path d="M28 10h44v26q0 24-22 28-22-4-22-28z" fill="#FFC83D" stroke="#fff" stroke-width="4"/><path d="M28 18H12q0 22 18 22M72 18h16q0 22-18 22" stroke="#FFC83D" stroke-width="6" fill="none"/><path d="M44 64h12v14H44zM30 80h40v12H30z" fill="#FFC83D" stroke="#fff" stroke-width="3"/>'),
};
const ROUND_BLURB: Record<string, string> = {
  fastest: 'Right answers score. The faster you are, the more you get.',
  steal: 'Fastest right answer robs points off a rival of their choosing.',
  bomb: 'Only the holder can answer. Get it right and pass the bomb on. Do not be holding it when it goes off.',
  countdown: 'Points drain away while you think. Wrong answers cost you.',
  final: 'Everyone plays for the pot. Right answers share it; nobody right, it rolls over.',
};

function podium(p: PlayerView, s: StateMsg, ctx: RenderCtx, res?: PlayerResult): string {
  const cls = [`av-${esc(p.avatar)}`];
  if (!p.connected) cls.push('offline');
  if (s.phase === 'question' && s.answered?.includes(p.id)) cls.push('locked');
  if (ctx.buzzing.includes(p.id)) cls.push('buzz');
  if (s.bomb?.holderId === p.id && (s.phase === 'question' || s.phase === 'pass')) cls.push('has-bomb');
  if (s.stealerId === p.id) cls.push('stealer');
  if (s.phase === 'explode' && s.results?.explosion?.playerId === p.id) cls.push('exploded');
  if (res) cls.push(res.correct ? 'correct' : res.choice === null ? 'noanswer' : 'incorrect');
  const delta = res && res.delta !== 0 ? `<div class="delta ${res.delta > 0 ? 'up' : 'down'}">${signed(res.delta)}</div>` : '';
  const pick = res && res.choice !== null ? `<div class="pick a${res.choice}">${ANSWER_COLOURS[res.choice].letter}</div>` : '';
  return `<div class="podium ${cls.join(' ')}" data-player="${esc(p.id)}"><div class="light"></div>${delta}${pick}<div class="pod-avatar">${avatarSvg(p.avatar)}${s.bomb?.holderId === p.id && (s.phase === 'question' || s.phase === 'pass') ? bombSvg('mini') : ''}</div><div class="pod-name">${esc(p.name)}</div><div class="pod-score">${fmt(p.score)}</div></div>`;
}

function podiums(s: StateMsg, ctx: RenderCtx): string {
  const by = new Map((s.results?.perPlayer ?? []).map((r) => [r.playerId, r]));
  const showRes = s.phase === 'reveal';
  return `<div class="podiums n${s.players.length}">${s.players.map((p) => podium(p, s, ctx, showRes ? by.get(p.id) : undefined)).join('')}</div>`;
}

export function bombSvg(cls = ''): string {
  return `<svg class="bomb ${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="46" cy="58" r="32" fill="#1b1b2f"/><circle cx="36" cy="48" r="8" fill="#fff" opacity=".35"/><rect x="56" y="18" width="16" height="16" rx="3" transform="rotate(35 64 26)" fill="#555"/><path class="fuse-line" d="M70 20q8-14 20-10" stroke="#c9a46a" stroke-width="4" fill="none"/><g class="spark"><circle cx="90" cy="10" r="7" fill="#FFC21A"/><circle cx="90" cy="10" r="3.5" fill="#fff"/></g></svg>`;
}

const name = (s: StateMsg, id?: string | null) => esc(s.players.find((p) => p.id === id)?.name ?? '?');

function answers(s: StateMsg): string {
  const q = s.question!;
  const reveal = q.answer !== undefined;
  const picked = new Set((s.results?.perPlayer ?? []).map((r) => r.choice));
  return `<div class="answers">${q.choices
    .map((c, i) => {
      const state = !reveal ? '' : i === q.answer ? ' right' : picked.has(i as 0) ? ' wrong' : ' dim';
      const who = reveal ? (s.results?.perPlayer ?? []).filter((r) => r.choice === i).map((r) => `<span class="who">${avatarSvg(s.players.find((p) => p.id === r.playerId)?.avatar ?? '')}</span>`).join('') : '';
      return `<div class="answer a${i}${state}"><span class="shape">${ANSWER_COLOURS[i].letter}</span><span class="text">${esc(c)}</span><span class="whos">${who}</span></div>`;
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
    extra = `<div class="value-box">Worth <span class="value" data-max="${s.value.max}" data-min="${s.value.min}" data-start="${s.value.startedAt}" data-deadline="${s.deadline}">${v}</span></div>`;
  }
  if (s.phase === 'question' && s.pot !== undefined) extra = `<div class="pot-box">Pot <span class="pot">${fmt(s.pot)}</span></div>`;
  const timer =
    s.phase === 'question' && s.deadline
      ? `<div class="timer-wrap"><svg class="ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" data-deadline="${s.deadline}" data-total="${Math.max(1000, s.deadline - (s.value?.startedAt ?? ctx.now))}"/></svg><div class="timer" data-deadline="${s.deadline}">${secsLeft(s.deadline, ctx.now)}</div></div>`
      : '';
  return `<div class="q-head"><div class="q-label">${label}</div><div class="q-cat cat-${esc(s.question?.category)}">${esc(catName(s.question?.category))}</div>${extra}${timer}</div>`;
}

const CAT_NAMES: Record<string, string> = {
  sport: 'Sport', history: 'History', places: 'Places', 'tv-film-music': 'TV, Film & Music', 'food-drink': 'Food & Drink',
  'cupla-focal': 'Cúpla Focal', 'slang-sayings': 'Slang & Sayings', 'irish-abroad': 'The Irish Abroad', general: 'General Knowledge',
};
const catName = (c?: string) => (c ? CAT_NAMES[c] ?? c : '');

function questionCard(s: StateMsg, ctx: RenderCtx, banner = ''): string {
  if (!s.question) return `<div class="center-msg">${banner || 'Get ready…'}</div>`;
  return `${questionHead(s, ctx)}<div class="question-card"><div class="q-text">${esc(s.question.question)}</div></div>${banner}${answers(s)}`;
}

function standings(s: StateMsg): { p: PlayerView; rank: number; score: number }[] {
  const st: Standing[] = s.results?.standings ?? [...s.players].sort((a, b) => b.score - a.score).map((p, i, arr) => ({ playerId: p.id, score: p.score, rank: 1 + arr.findIndex((q) => q.score === p.score) }));
  return st
    .map((x) => ({ p: s.players.find((p) => p.id === x.playerId), rank: x.rank, score: x.score }))
    .filter((x): x is { p: PlayerView; rank: number; score: number } => !!x.p);
}

function main(s: StateMsg, ctx: RenderCtx): string {
  const host = ctx.role === 'host';
  switch (s.phase) {
    case 'lobby': {
      const qr = qrSvg(ctx.joinUrl);
      const who = s.players.length ? `${s.players.length} player${s.players.length === 1 ? '' : 's'} in. ${s.players.length >= 2 ? 'Ready when you are!' : 'Need at least 2.'}` : 'Waiting for players…';
      return `<div class="lobby"><div class="join-card"><div class="join-how">Join on your phone</div><div class="join-url">${esc(ctx.joinUrl.replace(/^https?:\/\//, ''))}</div><div class="code-label">Room code</div><div class="room-code">${esc(s.code ?? '----')}</div></div><div class="qr-card">${qr}<div class="qr-cap">Scan to play</div></div></div><div class="lobby-who">${who}</div>${host ? `<button class="big-btn" data-key="start">Start the show <kbd>Space</kbd></button>` : ''}`;
    }
    case 'intro': {
      const r = s.round!;
      const [irish, english] = r.name.split('!');
      return `<div class="round-intro round-${r.kind}"><div class="ri-num">Round ${r.index + 1} of ${r.total}</div><div class="ri-name"><span class="ri-irish">${esc(irish)}!</span><span class="ri-english">${esc((english ?? '').trim())}</span></div><div class="ri-icon">${r.kind === 'bomb' ? bombSvg() : ROUND_ICON[r.kind]}</div><div class="ri-blurb">${esc(ROUND_BLURB[r.kind])}</div></div>`;
    }
    case 'question': {
      const banner = s.round?.kind === 'bomb' && s.bomb ? `<div class="bomb-banner">${bombSvg('pulse')}<span>${name(s, s.bomb.holderId)} has the bomb!</span></div>` : '';
      return questionCard(s, ctx, banner);
    }
    case 'steal':
      return `${questionCard(s, ctx, `<div class="steal-banner"><span class="big">${name(s, s.stealerId)}</span> picks a victim to rob! <span class="small">${secsLeft(s.deadline, ctx.now)}s</span></div>`)}`;
    case 'pass':
      return questionCard(s, ctx, `<div class="bomb-banner pass">${bombSvg('pulse')}<span>${name(s, s.bomb?.holderId)}: pass the bomb! Quick!</span></div>`);
    case 'reveal': {
      const r = s.results;
      let banner = '';
      if (r?.steal) banner = r.steal.targetId ? `<div class="steal-banner done"><span class="big">${name(s, r.steal.stealerId)}</span> robbed <span class="big">${name(s, r.steal.targetId)}</span> for ${fmt(r.steal.amount)}!</div>` : `<div class="steal-banner done">No steal this time.</div>`;
      if (r?.pot) banner = r.pot.winners.length ? `<div class="pot-banner">Pot of ${fmt(r.pot.amount)} shared: ${fmt(r.pot.share)} each to ${r.pot.winners.map((w) => name(s, w)).join(', ')}</div>` : `<div class="pot-banner">Nobody got it! ${fmt(r.pot.rollover)} rolls over.</div>`;
      return questionCard(s, ctx, banner);
    }
    case 'explode': {
      const e = s.results?.explosion;
      return `<div class="explode"><div class="boom-burst"></div><div class="boom-word">BOOM!</div><div class="boom-who">${name(s, e?.playerId)} was left holding it${e ? ` <span class="delta down">${signed(e.delta)}</span>` : ''}</div></div>`;
    }
    case 'scores': {
      const rows = standings(s);
      const top = Math.max(1, ...rows.map((x) => x.score));
      return `<div class="scoreboard"><h2>Scores after round ${(s.round?.index ?? 0) + 1}</h2>${rows.map((x, i) => `<div class="score-row" style="--i:${i}"><span class="rank">${x.rank}</span>${avatarSvg(x.p.avatar)}<span class="sname">${esc(x.p.name)}</span><span class="bar" style="--w:${Math.max(4, (100 * Math.max(0, x.score)) / top).toFixed(1)}%"></span><span class="sscore">${fmt(x.score)}</span></div>`).join('')}</div>`;
    }
    case 'over': {
      const rows = standings(s);
      const winners = rows.filter((x) => x.rank === 1);
      return `<div class="over"><div class="confetti">${Array.from({ length: 40 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><div class="over-title">${winners.length > 1 ? 'Joint winners!' : 'And the winner is…'}</div><div class="winner">${winners.map((w) => `<div class="win-card">${avatarSvg(w.p.avatar)}<div class="wname">${esc(w.p.name)}</div><div class="wscore">${fmt(w.score)}</div></div>`).join('')}</div><div class="runners">${rows.filter((x) => x.rank !== 1).map((x) => `<span>${x.rank}. ${esc(x.p.name)} ${fmt(x.score)}</span>`).join('')}</div>${host ? `<button class="big-btn" data-key="start">Play again <kbd>Space</kbd></button>` : ''}</div>`;
    }
  }
}

function settingsPanel(ctx: RenderCtx): string {
  const s = ctx.settings;
  const chk = (n: string, v: boolean, label: string) => `<label class="opt"><input type="checkbox" name="${n}"${v ? ' checked' : ''}> ${label}</label>`;
  return `<div class="settings" role="dialog" aria-label="Settings"><h2>Settings</h2>
${chk('pubMode', s.pubMode, 'After-the-pub mode (cheekier questions and lines)')}
${chk('voice', s.voice, 'Host voice (off: speech bubbles only)')}
${chk('sfx', s.sfx, 'Sound effects')}
<label class="opt">Volume <input type="range" name="volume" min="0" max="1" step="0.05" value="${s.volume}"></label>
<label class="opt">Rounds to play <input type="range" name="rounds" min="1" max="5" step="1" value="${s.rounds}"> <output>${s.rounds}</output></label>
<table class="keys">${KEY_HELP.map(([k, d]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`).join('')}</table>
<button class="big-btn" data-key="settings">Close <kbd>S</kbd></button></div>`;
}

export function renderScreen(s: StateMsg, ctx: RenderCtx): string {
  const r = s.round;
  const top = `<header class="topbar"><div class="logo">Ceist<span>!</span></div><div class="round-label">${r ? `${esc(r.name)} <small>Round ${r.index + 1}/${r.total}</small>` : ''}</div><div class="code-chip">${s.phase === 'lobby' ? '' : `Join: <b>${esc(s.code ?? '')}</b>`}${ctx.settings.pubMode ? ' <span class="pub-tag">After the pub</span>' : ''}</div></header>`;
  const pose: Pose = ctx.line?.pose ?? ctx.pose ?? (s.phase === 'explode' ? 'bomb' : s.phase === 'over' ? 'outro' : 'idle');
  const hostZone = `<div class="host-zone${ctx.line ? ' talking' : ''}"><div class="host-name">${HOST_NAME}</div>${hostSvg(pose)}${ctx.line ? `<div class="bubble">${esc(ctx.line.text)}</div>` : ''}</div>`;
  return `<div class="show phase-${s.phase}${r ? ' round-' + r.kind : ''}" data-phase="${s.phase}">${top}<main class="center">${main(s, ctx)}</main>${hostZone}${podiums(s, ctx)}${ctx.role === 'host' && ctx.settingsOpen ? settingsPanel(ctx) : ''}${ctx.offline ? '<div class="offline-banner">Reconnecting…</div>' : ''}${ctx.role === 'watch' ? '<div class="watch-tag">Spectating</div>' : ''}</div>`;
}
