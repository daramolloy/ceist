// Ceist! phone controller (/play). Plain TS: join screen, big answer buttons, buzz,
// steal and pass pickers, reconnect banner, haptics. All rules live on the server.
import './play.css';
import { castBadge, castHtml, castMember, isCharacter, RANDOM_PICK, type CastState } from '../shared/cast';
import {
  AVATARS,
  NAME_MAX_LENGTH,
  ROOM_CODE_LENGTH,
  wsPath,
  type ChoiceIndex,
  type ClientMessage,
  type ServerMessage,
  type StateMsg,
} from '../shared/protocol';
import { castOf, controlsFor, isCaptain, screenFor, type CastChoice, type ControlSetting, type Controls, type Screen } from './model';

const SESSION_KEY = 'ceist.session';
const PROFILE_KEY = 'ceist.profile';
const COLOURS = ['red', 'blue', 'yellow', 'green'] as const;
const LETTERS = ['A', 'B', 'C', 'D'];

interface Session { code: string; playerId: string; token: string }

const app = document.getElementById('app')!;
let ws: WebSocket | null = null;
let session: Session | null = load<Session>(SESSION_KEY);
let code = '';
let state: StateMsg | null = null;
let clockOffset = 0;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let wantOpen = false;
let pendingJoin: ClientMessage | null = null;
let lastScreenKey = '';
let flash = '';
let listenTimer: ReturnType<typeof setTimeout> | undefined;
/** The captain's host-controls sheet is open (it shuts itself when there is something to answer). */
let sheetOpen = false;

interface Profile { name: string; avatar: string; character?: string }
const loadProfile = (): Profile => ({ name: '', avatar: AVATARS[0], ...load<Profile>(PROFILE_KEY) });
/** Markup from the shared art (cast SVG) as nodes. */
function frag(html: string): DocumentFragment {
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
}
/** The character this phone showed last, so a new pick strikes the "picked" pose once. */
let shownCharacter = '';

function load<T>(k: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function store(k: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}
function haptic(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = String(v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v as EventListener);
    else if (k.startsWith('aria') || k === 'role') n.setAttribute(k === 'role' ? k : 'aria-' + k.slice(4).toLowerCase(), String(v));
    else (n as unknown as Record<string, unknown>)[k] = v;
  }
  n.append(...kids);
  return n;
}

// ------------------------------------------------------------------ connection

function connect() {
  wantOpen = true;
  clearTimeout(retryTimer);
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const sock = new WebSocket(`${proto}//${location.host}${wsPath(code, 'play')}`);
  ws = sock;
  let opened = false;
  sock.onopen = () => {
    opened = true;
    retry = 0;
    banner('');
    if (session && session.code === code) send({ type: 'rejoin', playerId: session.playerId, token: session.token });
    else if (pendingJoin) send(pendingJoin);
  };
  sock.onmessage = (ev) => onMessage(JSON.parse(String(ev.data)) as ServerMessage);
  sock.onclose = (ev) => {
    if (ws !== sock) return;
    ws = null;
    if (ev.code === 4000 || ev.code === 4004) return leave('That room has closed. Ask the host for a new code.');
    if (ev.code === 4001) {
      wantOpen = false;
      return banner('You opened the game somewhere else.', true);
    }
    if (!wantOpen) return;
    if (!opened) {
      // never got in: is the room there at all?
      void fetch(`/api/rooms/${code}`).then((r) => {
        if (r.status === 404) leave('No room with that code. Check the TV and try again.');
        else retryLater();
      }, retryLater);
      return;
    }
    retryLater();
  };
}

function retryLater() {
  if (!wantOpen) return;
  banner('Reconnecting…');
  retry++;
  retryTimer = setTimeout(connect, Math.min(8000, 400 * 2 ** retry));
}

function send(m: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

function leave(msg: string) {
  wantOpen = false;
  ws?.close();
  ws = null;
  session = null;
  store(SESSION_KEY, null);
  state = null;
  pendingJoin = null;
  banner('');
  renderJoin(msg);
}

function onMessage(m: ServerMessage) {
  switch (m.type) {
    case 'welcome':
      session = { code: m.code, playerId: m.playerId, token: m.token };
      store(SESSION_KEY, session);
      pendingJoin = null;
      history.replaceState(null, '', `/play/?code=${m.code}`);
      haptic(40);
      render();
      break;
    case 'state':
      if (m.now) clockOffset = m.now - Date.now();
      state = m;
      render();
      break;
    case 'error':
      if (m.code === 'bad_token') {
        // our seat is gone (expired, or a new room got the same code): join fresh
        session = null;
        store(SESSION_KEY, null);
        state = null;
        renderJoin('Your seat was lost. Join again.');
      } else if (!session) renderJoin(m.msg);
      else showFlash(m.msg);
      break;
    default:
      break; // tick and buzz: the TV handles those
  }
}

// ------------------------------------------------------------------ join screen

function renderJoin(message = '') {
  const profile = loadProfile();
  // the old emoji avatar still goes with a join (the protocol wants one); the character is picked once in
  const avatar = (AVATARS as readonly string[]).includes(profile.avatar) ? profile.avatar : AVATARS[0];
  const codeIn = el('input', {
    id: 'code',
    value: code,
    maxLength: ROOM_CODE_LENGTH,
    autocapitalize: 'characters',
    autocomplete: 'off',
    spellcheck: false,
    placeholder: 'ABCD',
    ariaLabel: 'Room code',
  });
  const nameIn = el('input', { id: 'name', value: profile.name, maxLength: NAME_MAX_LENGTH, placeholder: 'Your name', ariaLabel: 'Your name', autocomplete: 'nickname' });
  const msg = el('p', { class: 'msg', role: 'alert' }, message);
  const form = el(
    'form',
    { class: 'join' },
    el('h1', { class: 'logo' }, 'Ceist!'),
    el('label', {}, 'Room code', codeIn),
    el('label', {}, 'Name', nameIn),
    el('p', { class: 'join-hint' }, 'Next: pick your character!'),
    msg,
    el('button', { type: 'submit', class: 'big go' }, 'Join the game'),
  );
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = (codeIn as HTMLInputElement).value.trim().toUpperCase();
    const n = (nameIn as HTMLInputElement).value.trim();
    if (c.length !== ROOM_CODE_LENGTH) return void (msg.textContent = 'The room code has 4 letters (it is on the TV).');
    if (!n) return void (msg.textContent = 'Put in your name.');
    store(PROFILE_KEY, { ...profile, name: n, avatar });
    code = c;
    session = null;
    state = null;
    // ask for the character this phone played last time (the room gives a free one if it is taken)
    pendingJoin = { type: 'join', name: n, avatar, ...(isCharacter(profile.character) ? { character: profile.character } : {}) };
    msg.textContent = 'Joining…';
    const old = ws;
    ws = null;
    old?.close();
    connect();
  });
  app.replaceChildren(form);
  lastScreenKey = '';
}

// ------------------------------------------------------------------ game screens

function banner(text: string, sticky = false) {
  let b = document.getElementById('banner');
  if (!text) return void b?.remove();
  if (!b) {
    b = el('div', { id: 'banner', role: 'status' });
    document.body.append(b);
  }
  b.textContent = text;
  b.classList.toggle('sticky', sticky);
}

function showFlash(msg: string) {
  flash = msg;
  render();
  setTimeout(() => {
    if (flash === msg) {
      flash = '';
      render();
    }
  }, 2000);
}

function header(s: StateMsg, me: string) {
  const p = s.players.find((x) => x.id === me);
  // the captain: a badge, and (phone control on) the button that opens the host controls
  const cap = isCaptain(s, me) ? el('span', { class: 'cap-chip', title: 'You are the captain' }, el('b', {}, 'C'), 'Captain') : '';
  const ctl = controlsFor(s, me)
    ? el('button', { type: 'button', class: 'ctl-btn' + (sheetOpen ? ' on' : ''), ariaExpanded: sheetOpen, ariaLabel: 'Host controls', onclick: () => ((sheetOpen = !sheetOpen), haptic(15), render()) }, 'Host ▾')
    : '';
  return el(
    'header',
    { class: 'top' },
    el('span', { class: 'me' }, frag(castBadge(castOf(s).get(me) ?? '', 'me-badge')), ` ${p?.name ?? ''}`, cap),
    el('span', { class: 'top-right' }, ctl, el('span', { class: 'score' }, String(p?.score ?? 0))),
  );
}

/** The captain's host controls: a bottom sheet over the game (Start / Next / Pause, the settings, hand it on). */
function controlsSheet(c: Controls): HTMLElement {
  const close = () => ((sheetOpen = false), render());
  const act = (m: ClientMessage) => () => (send(m), haptic(25));
  const btn = (label: string, cls: string, onclick: () => void, disabled = false) => el('button', { type: 'button', class: cls, onclick, disabled }, label);
  const actions: HTMLElement[] = [];
  if (c.mode === 'lobby') actions.push(btn('▶ Start the show', 'big go', act({ type: 'start' })));
  else if (c.mode === 'over') actions.push(btn('▶ Play again', 'big go', act({ type: 'start' })));
  else {
    actions.push(btn('Next ▶ (skip ahead)', 'big go', act({ type: 'next' }), c.paused));
    actions.push(btn(c.paused ? '▶ Resume' : '⏸ Pause', 'big alt', act({ type: 'pause', on: !c.paused })));
  }
  const setting = (cs: ControlSetting) => {
    const set = (v: string | number | boolean) => () => (send({ type: 'showSettings', patch: { [cs.key]: v } }), haptic(15));
    let ctl: HTMLElement;
    if (cs.kind === 'bool')
      ctl = el('button', { type: 'button', class: 'tog' + (cs.value ? ' on' : ''), ariaPressed: !!cs.value, ariaLabel: cs.label, disabled: cs.disabled, onclick: set(!cs.value) }, cs.value ? 'On' : 'Off');
    else if (cs.kind === 'choice')
      ctl = el('div', { class: 'seg', role: 'group', ariaLabel: cs.label }, ...(cs.choices ?? []).map((o) => el('button', { type: 'button', class: o.value === cs.value ? 'on' : '', ariaPressed: o.value === cs.value, disabled: cs.disabled, onclick: set(o.value) }, o.label)));
    else {
      const v = typeof cs.value === 'number' ? cs.value : (cs.min ?? 0);
      ctl = el(
        'div',
        { class: 'step', role: 'group', ariaLabel: cs.label },
        el('button', { type: 'button', ariaLabel: `Fewer ${cs.label.toLowerCase()}`, disabled: cs.disabled || v <= (cs.min ?? -Infinity), onclick: set(v - 1) }, '−'),
        el('output', {}, cs.value === undefined ? '–' : String(v)),
        el('button', { type: 'button', ariaLabel: `More ${cs.label.toLowerCase()}`, disabled: cs.disabled || v >= (cs.max ?? Infinity), onclick: set(v + 1) }, '+'),
      );
    }
    return el('div', { class: 'set-row' + (cs.disabled ? ' off' : '') }, el('span', { class: 'set-label' }, cs.label, cs.note ? el('small', {}, ` (${cs.note})`) : ''), ctl);
  };
  const hand = c.handTo.length
    ? el('section', { class: 'hand' }, el('h4', {}, 'Hand over the captaincy'), el('div', { class: 'hand-list' }, ...c.handTo.map((p) => btn(p.name, 'hand-to', act({ type: 'captain', playerId: p.id })))))
    : '';
  const sheet = el(
    'div',
    { class: 'sheet', role: 'dialog', ariaLabel: 'Host controls' },
    el('div', { class: 'sheet-head' }, el('h3', {}, "Captain's controls"), btn('Close', 'sheet-close', close)),
    el('div', { class: 'sheet-body' }, el('div', { class: 'sheet-actions' }, ...actions), c.settings.length ? el('section', { class: 'sets' }, el('h4', {}, 'Settings'), ...c.settings.map(setting)) : '', hand, c.tvOnline ? '' : el('p', { class: 'small' }, 'The TV is not connected: Start goes straight to the game.')),
  );
  const backdrop = el('div', { class: 'sheet-wrap' }, el('div', { class: 'sheet-back', onclick: close }), sheet);
  return backdrop;
}

function buzzButton() {
  const jump = () => {
    // your own character jumps with the buzzer (back to its pose after the jump)
    for (const c of document.querySelectorAll<HTMLElement>('.me-cast')) {
      const was = c.dataset.state ?? 'idle';
      c.classList.replace(`st-${was}`, 'st-buzz');
      setTimeout(() => c.classList.replace('st-buzz', `st-${was === 'picked' ? 'idle' : was}`), 700);
    }
  };
  return el('button', { type: 'button', class: 'buzz', onclick: () => (send({ type: 'buzz' }), haptic(30), jump()) }, 'BUZZ!');
}

function timerBar(s: StateMsg) {
  const fill = el('div', { class: 'fill' });
  const bar = el('div', { class: 'timer' }, fill);
  if (s.deadline && s.now) {
    // the clock starts at readUntil, after Timmy has read the question
    const from = Math.max(s.now, s.readUntil ?? 0);
    const total = Math.max(1, s.deadline - from);
    const step = () => {
      if (!bar.isConnected) return;
      const left = s.deadline! - Math.max(Date.now() + clockOffset, s.readUntil ?? 0);
      fill.style.transform = `scaleX(${Math.max(0, Math.min(1, left / total))})`;
      if (left > 0) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  return bar;
}

function valueLabel(s: StateMsg) {
  if (s.value && s.deadline) {
    const v = s.value;
    const span = el('div', { class: 'value' });
    const step = () => {
      if (!span.isConnected) return;
      const now = Date.now() + clockOffset;
      const frac = Math.max(0, Math.min(1, (s.deadline! - now) / Math.max(1, s.deadline! - v.startedAt)));
      span.textContent = `${Math.round(v.min + (v.max - v.min) * frac)} pts`;
      if (frac > 0) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return span;
  }
  if (s.pot) return el('div', { class: 'value' }, `Pot: ${s.pot}`);
  return '';
}

/** This phone's own character, reacting (cast.css states). */
function myCast(s: StateMsg, st: CastState): DocumentFragment {
  return frag(castHtml(castOf(s).get(session?.playerId ?? '') ?? '', st, { now: Date.now(), cls: 'me-cast' }));
}

/** The lobby: you, your character and the picker (one character per player; taken ones say who has them). */
function lobbyScreen(sc: Extract<Screen, { screen: 'lobby' }>, s: StateMsg): HTMLElement {
  const me = castMember(sc.character);
  const fresh = sc.character !== shownCharacter;
  shownCharacter = sc.character;
  const hero = el('div', { class: 'me-hero' }, myCast(s, fresh ? 'picked' : 'idle'), el('div', { class: 'me-who' }, el('h2', {}, "You're in!"), el('p', { class: 'me-name' }, `You are ${me?.name ?? '…'}`), el('p', { class: 'me-bio' }, me?.bio ?? '')));
  const pick = (character: string) => {
    send({ type: 'pick', character });
    haptic(30);
  };
  const card = (c: CastChoice) =>
    el(
      'button',
      {
        type: 'button',
        class: 'cast-pick' + (c.mine ? ' mine' : '') + (c.owner ? ' taken' : ''),
        disabled: !!c.owner,
        ariaPressed: c.mine,
        ariaLabel: c.owner ? `${c.name}, taken by ${c.owner}` : c.name,
        onclick: () => !c.mine && pick(c.id),
      },
      frag(castHtml(c.id, 'idle', { cls: 'still' })),
      el('b', {}, c.name),
      el('span', { class: 'bio' }, c.owner ? `Taken by ${c.owner}` : c.bio),
    );
  const grid = el('div', { class: 'cast-grid', role: 'group', ariaLabel: 'Pick your character' }, ...sc.choices.map(card));
  return el(
    'main',
    { class: 'lobby-pick' },
    hero,
    el('p', { class: 'small' }, `${sc.count} playing. Waiting for the host to start.`),
    el('div', { class: 'pick-head' }, el('h3', {}, 'Pick your character'), el('button', { type: 'button', class: 'surprise', onclick: () => pick(RANDOM_PICK) }, 'Surprise me')),
    grid,
    buzzButton(),
    el('button', { type: 'button', class: 'leave', onclick: () => (send({ type: 'leave' }), leave('You left the game. Join again any time!')) }, 'Leave the game'),
  );
}

function body(sc: Screen, s: StateMsg): HTMLElement {
  switch (sc.screen) {
    case 'lobby':
      return lobbyScreen(sc, s);
    case 'intro':
      return el('main', { class: 'center intro' }, el('p', { class: 'small' }, `Round ${sc.number} of ${sc.total}`), el('h2', {}, sc.title), el('p', {}, 'Eyes on the TV!'));
    case 'answer': {
      const grid = el('div', { class: 'answers' });
      sc.choices.forEach((c, i) =>
        grid.append(
          el(
            'button',
            {
              type: 'button',
              class: `answer ${COLOURS[i]}`,
              disabled: sc.listening,
              onclick: () => {
                send({ type: 'answer', questionId: sc.questionId, choice: i as ChoiceIndex });
                haptic(25);
                grid.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
              },
            },
            sc.emoji?.[i] ? el('span', { class: 'emoji', ariaHidden: true }, sc.emoji[i]) : el('span', { class: 'letter' }, LETTERS[i]),
            el('span', { class: 'text' }, c),
          ),
        ),
      );
      return el(
        'main',
        { class: 'play' + (sc.bomb ? ' bomb' : '') + (sc.big ? ' big' : '') + (sc.listening ? ' listening' : '') },
        sc.bomb ? el('p', { class: 'hot' }, '💣 You have the bomb! Get it right to pass it on.') : '',
        sc.image
          ? sc.image.src
            ? el('img', { class: 'pic', src: '/images/q/' + encodeURIComponent(sc.image.src), alt: sc.image.alt, decoding: 'async' })
            : el('p', { class: 'pic emoji-pic', role: 'img', ariaLabel: sc.image.alt }, sc.image.emoji ?? '')
          : '',
        el('p', { class: 'q' }, sc.question),
        sc.listening ? el('p', { class: 'listen', role: 'status' }, 'Listen…') : '',
        valueLabel(s),
        timerBar(s),
        grid,
      );
    }
    case 'locked':
      return el('main', { class: `center locked ${COLOURS[sc.choice]}` }, myCast(s, 'locked'), el('h2', {}, `${LETTERS[sc.choice]} locked in`), el('p', {}, 'Fingers crossed…'), timerBar(s));
    case 'wait':
      return el('main', { class: 'center' }, el('h2', {}, sc.text), timerBar(s), buzzButton());
    case 'ready':
      // the breather between questions: nothing to press, a moment to talk
      return el(
        'main',
        { class: 'center ready' },
        el('h2', {}, 'Get ready…'),
        el('p', { class: 'small' }, sc.label),
        sc.category ? el('p', { class: 'cat' }, sc.category) : '',
      );
    case 'pick': {
      const list = el('div', { class: 'targets' });
      for (const p of sc.targets)
        list.append(
          el(
            'button',
            {
              type: 'button',
              class: 'target',
              onclick: () => {
                send({ type: sc.action, targetId: p.id });
                haptic(40);
                list.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
              },
            },
            el('span', {}, frag(castBadge(castOf(s).get(p.id) ?? '', 'me-badge')), ` ${p.name}`),
            el('span', { class: 'pts' }, String(p.score)),
          ),
        );
      const title = sc.action === 'steal' ? 'Who will you rob? 💰' : 'Pass the bomb to… 💣';
      return el('main', { class: 'center pick' }, el('h2', {}, title), timerBar(s), list);
    }
    case 'result': {
      const lines: (string | Node)[] = [
        myCast(s, sc.correct || sc.stole ? 'correct' : 'wrong'),
        el('h2', {}, sc.correct ? 'Maith thú! Right!' : 'Ah no! Not that one.'),
        el('p', { class: 'delta' }, sc.delta > 0 ? `+${sc.delta}` : String(sc.delta)),
        el('p', {}, `Answer: ${sc.answerText}`),
      ];
      if (sc.stole) lines.push(el('p', {}, `You robbed ${sc.stole} points!`));
      if (sc.robbedBy) lines.push(el('p', {}, `${sc.robbedBy} robbed you!`));
      return el('main', { class: `center result ${sc.correct ? 'good' : 'bad'}` }, ...lines);
    }
    case 'boom':
      return el(
        'main',
        { class: 'center boom' + (sc.mine ? ' mine' : '') },
        el('h2', {}, '💥 BOOM!'),
        sc.mine ? myCast(s, 'wrong') : '',
        el('p', {}, sc.mine ? `It went off on you! ${sc.delta}` : `It went off on ${sc.name}!`),
        sc.answerText ? el('p', { class: 'small' }, `The answer was ${sc.answerText}`) : '',
      );
    case 'paused':
      return el('main', { class: 'center paused' }, el('h2', {}, '⏸ Paused'), el('p', {}, 'The host paused the game. Hang on!'));
    case 'scores':
      return el(
        'main',
        { class: 'center' },
        myCast(s, sc.rank === 1 && sc.score > 0 ? 'win' : sc.over ? 'lose' : 'idle'),
        el('h2', {}, sc.over ? 'Game over!' : 'Scores'),
        el('p', { class: 'rank' }, sc.rank ? `You're ${ordinal(sc.rank)}` : ''),
        el('p', { class: 'delta' }, `${sc.score} points`),
        sc.awards?.length ? el('p', { class: 'my-awards' }, `🏆 ${sc.awards.join(' · ')}`) : '',
        sc.over ? el('p', {}, 'Go raibh maith agat for playing Ceist!') : '',
      );
    case 'award':
      // the end-of-game awards: yours, big, with your character in the award's pose; else who won it
      return el(
        'main',
        { class: 'center award' + (sc.mine ? ' mine' : '') },
        el('p', { class: 'small' }, `The Ceist! Awards · ${sc.index + 1} of ${sc.count}`),
        sc.mine ? myCast(s, sc.pose) : '',
        el('h2', {}, sc.mine ? `🏆 You won ${sc.title}!` : `🏆 ${sc.title}`),
        sc.mine ? '' : el('p', { class: 'award-who' }, `goes to ${sc.name}`),
        el('p', { class: 'award-stat' }, sc.stat),
      );
  }
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function render() {
  if (!state || !session) return;
  const now = Date.now() + clockOffset;
  const sc = screenFor(state, session.playerId, now);
  // while Timmy reads the question the buttons are off; draw again the moment the read-aloud ends
  clearTimeout(listenTimer);
  if (sc.screen === 'answer' && sc.listening && sc.readUntil) listenTimer = setTimeout(render, Math.max(0, sc.readUntil - now) + 30);
  const prevScreen = lastScreenKey ? (JSON.parse(lastScreenKey)[0] as Screen).screen : null;
  // the host controls never get in the way of answering: something to press shuts the sheet
  if (sheetOpen && prevScreen !== sc.screen && (sc.screen === 'answer' || sc.screen === 'pick')) sheetOpen = false;
  const controls = controlsFor(state, session.playerId);
  if (!controls) sheetOpen = false;
  const key = JSON.stringify([sc, state.deadline, state.players, flash, state.captainId, controls, sheetOpen]);
  if (key === lastScreenKey) return;
  // haptics on the moments that matter
  const prev = lastScreenKey ? (JSON.parse(lastScreenKey)[0] as Screen) : null;
  if (prev?.screen !== sc.screen) {
    if (sc.screen === 'result') haptic(sc.correct ? [30, 40, 30] : 250);
    if (sc.screen === 'boom' && sc.mine) haptic([300, 100, 300]);
    if (sc.screen === 'answer' && sc.bomb) haptic([60, 60, 60]);
    if (sc.screen === 'pick') haptic(80);
    if (sc.screen === 'award' && sc.mine) haptic([40, 60, 40, 60, 120]);
  }
  lastScreenKey = key;
  // remember the character for next time (the join asks for it again)
  const mine = castOf(state).get(session.playerId);
  const profile = loadProfile();
  if (mine && profile.character !== mine) store(PROFILE_KEY, { ...profile, character: mine });
  // someone else picking redraws the lobby: keep the picker where it was scrolled to
  const y = prev?.screen === sc.screen ? window.scrollY : 0;
  const sheetY = document.querySelector('.sheet-body')?.scrollTop ?? 0;
  app.replaceChildren(header(state, session.playerId), body(sc, state), controls && sheetOpen ? controlsSheet(controls) : '', flash ? el('div', { class: 'flash', role: 'alert' }, flash) : '');
  if (y) window.scrollTo(0, y);
  if (sheetY) document.querySelector('.sheet-body')?.scrollTo(0, sheetY);
}

// ------------------------------------------------------------------ boot

const params = new URLSearchParams(location.search);
code = (params.get('code') || location.hash.slice(1) || '').toUpperCase().slice(0, ROOM_CODE_LENGTH);
if (session && (!code || code === session.code)) {
  code = session.code;
  app.replaceChildren(el('main', { class: 'center' }, el('h2', {}, 'Rejoining…')));
  connect();
} else {
  session = null;
  renderJoin();
}
document.addEventListener('visibilitychange', () => {
  // phones drop sockets in the background; come straight back when visible
  if (document.visibilityState === 'visible' && wantOpen && !ws) connect();
});
