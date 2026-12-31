// The host (/host) and spectator (/watch) screens in the browser: connect to the
// room through the protocol, render each state, run the timers, the host's lines,
// the sounds and the keyboard shortcuts.
import { isLevel, isPace, wsPath, type CreateRoomResponse, type ServerMessage, type StateMsg } from '../shared/protocol';
import { pickToFit, readAloudFrom, readStartsIn, ShowAudio } from './audio';
import { ShowMusic } from './music';
import type { Pose } from './character';
import { keyAction, type KeyAction } from './keys';
import { bubbleMs, LinePicker, normaliseScript, type PickedLine } from './lines';
import { bombPassAllowed, momentsFor } from './moments';
import { browserLowPower } from './lowpower';
import { loadMuted, makeMuteButton, saveMuted } from './mute';
import { browserStore, StoryTeller } from './story';
import { canFullscreen, findByNavId, focusables, isTextField, mediaKey, moveFocus, navIdOf, remoteKey, stepChoice, trackInputMode, type Dir } from './nav';
import { loadSeen, recordSeen } from './seen';
import { bombSvg, renderScreen, toolbarHtml, type RenderCtx } from './render';
import { applyRemotePatch, DEFAULT_SETTINGS, parseSettings, pubModeFor, serializeSettings, SETTINGS_KEY, tvValues, type HostSettings } from './settings';
import { ShowStats } from './stats';
import { ARRIVAL_MS, CastWatch, castQuip } from './castview';
import { castOf } from './castview';
import { CastSound } from './castsound';
import { CAST_STATES, type CastState } from '../shared/cast';
import { castSheet, castStatesSheet } from '../shared/cast/sheet';
import { stageScale, STAGE_H, STAGE_W } from './stage';
import { openingCastTimes, openingHtml, openingMs, openingWanted, pieceHtml, PIECE_MS, setPiecesFor, studioClass, studioHtml, type Pt, type SetPiece } from './setpieces';
import './show.css';
import './setpieces.css';
import './awards.css';
import './pictures.css';
import { preloadPicture } from './pictures';
import { DebugOverlay, debugWanted } from './debug';

type Role = 'host' | 'watch';
const ROOM_KEY = 'ceist.host.room';
/** Phases that end on a timer with Timmy talking or reading straight after: their lines must fit. */
const TIMED_PHASES = new Set<string>(['intro', 'reveal', 'explode', 'scores', 'awards']);

export function startShow(role: Role, root: HTMLElement) {
  // the scaled 1920x1080 frame: the studio set (built once, so its loops never restart), the
  // redrawn screen (`stage`), and the front layer for the set-pieces and the opening (setpieces.ts)
  const frame = document.createElement('div');
  frame.className = 'stage';
  const studio = document.createElement('div');
  studio.className = studioClass(null);
  studio.innerHTML = studioHtml();
  const stage = document.createElement('div');
  stage.className = 'screen';
  const fx = document.createElement('div');
  fx.className = 'fx-front';
  frame.append(studio, stage, fx);
  // controls that must survive redraws (the mute button) sit in an overlay scaled like the stage
  const overlay = document.createElement('div');
  overlay.className = 'stage-overlay';
  root.replaceChildren(frame, overlay);
  const fit = () => {
    const s = stageScale(innerWidth, innerHeight);
    frame.style.transform = overlay.style.transform = `translate(${(innerWidth - STAGE_W * s) / 2}px, ${(innerHeight - STAGE_H * s) / 2}px) scale(${s})`;
  };
  addEventListener('resize', fit);
  fit();

  const settings: HostSettings = role === 'host' ? parseSettings(localStorage.getItem(SETTINGS_KEY)) : { ...DEFAULT_SETTINGS };
  const audio = new ShowAudio();
  // the soundtrack (music.ts): on its own bus under the same master, beds and stings from the room state
  const music = new ShowMusic(audio, { now: () => serverNow() });
  const applyAudio = () => {
    Object.assign(audio, { volume: settings.volume, sfxOn: settings.sfx, voiceOn: settings.voice });
    Object.assign(music, { on: settings.music, level: settings.musicVolume, voiceOn: settings.voice });
    // voice off (key or settings checkbox) stops whatever Timmy is saying, a question clip included
    if (!settings.voice) audio.hush();
  };
  applyAudio();

  // the mute button (and M): everything on this screen, remembered per screen
  const store = browserStore();
  audio.muted = loadMuted(store, role);
  const muteBtn = makeMuteButton(() => toggleMute());
  const toggleMute = () => {
    audio.muted = !audio.muted;
    saveMuted(store, role, audio.muted);
    muteBtn.update(audio.muted);
  };
  muteBtn.update(audio.muted);
  overlay.appendChild(muteBtn.el);
  trackInputMode();

  // the host's in-game controls (nav.ts, render.ts): in the overlay so redraws keep the focus on them
  const tbWrap = document.createElement('div');
  tbWrap.innerHTML = role === 'host' ? toolbarHtml() : '';
  const toolbar = tbWrap.firstElementChild as HTMLElement | null;
  if (toolbar) overlay.appendChild(toolbar);
  let toolbarTimer = 0;
  const TOOLBAR_MS = 5000;
  const inGame = () => !!state && state.phase !== 'lobby' && state.phase !== 'over';
  const hideToolbar = () => {
    clearTimeout(toolbarTimer);
    if (!toolbar) return;
    // an invisible button must not keep the focus: OK and Space go back to driving the game
    if (toolbar.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    toolbar.classList.remove('tb-on');
  };
  const showToolbar = () => {
    if (!toolbar || !inGame() || settingsOpen) return;
    toolbar.classList.add('tb-on');
    clearTimeout(toolbarTimer);
    toolbarTimer = window.setTimeout(hideToolbar, TOOLBAR_MS);
  };
  const updateToolbar = () => {
    if (!toolbar) return;
    if (!inGame() || settingsOpen) hideToolbar();
    toolbar.querySelector('[data-nav="tb-voice"]')?.setAttribute('aria-pressed', String(settings.voice));
    // Pause becomes Resume while the game is paused
    const pb = toolbar.querySelector<HTMLElement>('[data-nav="tb-pause"]');
    const label = pb?.querySelector('.tb-label');
    if (pb && label) {
      const paused = !!state?.paused;
      const text = paused ? 'Resume ▶' : 'Pause';
      if (label.textContent !== text) label.textContent = text;
    }
  };
  /** Where the focus goes after the next redraw (opening and closing the settings panel). */
  let focusNext: string | null = null;

  // Ticket D's manifest, bundled at build time; with no script yet the host just poses.
  const scripts = import.meta.glob('../../content/host/script.json', { eager: true, import: 'default' });
  const allLines = normaliseScript(Object.values(scripts)[0] ?? null);
  const picker = new LinePicker(allLines);
  /** His life story, a chapter at a time in order, carrying on across games and reloads (story.ts). */
  const story = new StoryTeller(allLines, store, role);
  const isPreview = new URLSearchParams(location.search).has('preview');

  let state: StateMsg | null = null;
  let offset = 0; // server clock - local clock
  let line: { text: string; pose: Pose; since?: number } | null = null;
  const stats = new ShowStats();
  const castWatch = new CastWatch();
  // the characters' buzz sounds and (now and then, never over Timmy) catchphrases: castsound.ts
  const castSound = new CastSound({ audio });
  let castTimer = 0;
  let previewExtra: Partial<RenderCtx> = {};
  let pose: Pose = 'intro';
  let lineTimer = 0;
  /** Server time when the line Timmy is saying ends, and when he last said a pass-the-bomb line. */
  let voiceUntil = 0;
  let lastPassLineAt: number | null = null;
  /** A question read waiting out the hold after a bomb pass. */
  let readTimer = 0;
  let idleTimer = 0;
  let buzzing: string[] = [];
  let settingsOpen = false;
  let offline = true;
  let lastKey = '';
  let lastTickSec = -1;
  let ws: WebSocket | null = null;
  let room: CreateRoomResponse | null = null;
  /** No Fullscreen API (or it refused): hide every Full screen button (show.css `html.no-fullscreen`). */
  const noFullscreen = () => {
    document.documentElement.classList.add('no-fullscreen');
    const a = document.activeElement as HTMLElement | null;
    if (a?.dataset?.key === 'fullscreen') a.blur();
  };
  if (!canFullscreen(document)) noFullscreen();
  const serverNow = () => Date.now() + offset;
  /** The game's clock: the server's, stopped at the pause while the game is paused (every countdown freezes). */
  const gameNow = () => (state?.paused ? Math.min(state.paused.since, serverNow()) : serverNow());
  /** The next question's read-aloud clip, already asked for (prefetch). */
  let prefetched = '';
  /** The level in play: the room's when known, else the host's own choice. */
  const level = () => state?.settings?.level ?? settings.level;
  /** Pub mode only exists at the adult level; child and teen games use family-tone host lines only. */
  const pub = () => pubModeFor(level(), settings.pubMode);

  const draw = () => {
    const s = state ?? ({ type: 'state', phase: 'lobby', round: null, players: [], code: room?.code } as StateMsg);
    const ctx: RenderCtx = {
      role, now: gameNow(), line, pose, buzzing, settings, settingsOpen, offline: offline && !!state, stats: stats.view(), arrivals: castWatch.arrivals(serverNow()), ...previewExtra,
      joinUrl: `${location.origin}/play?code=${s.code ?? room?.code ?? ''}`,
    };
    const key = `${s.phase}|${s.round?.index}|${s.question?.id}|${s.bomb?.holderId}|${s.award ?? ''}`;
    let html = renderScreen(s, ctx);
    if (key === lastKey) html = html.replace('class="show ', 'class="show still ');
    lastKey = key;
    // the redraw replaces every control on the stage: put the focus back on "the same" one (nav.ts)
    const active = document.activeElement as HTMLElement | null;
    const keep = active && stage.contains(active) ? navIdOf(active) : null;
    stage.innerHTML = html;
    // the studio follows the phase and round (its colours and light show); everything freezes on pause
    const sc = studioClass(state) + (s.paused ? ' is-paused' : '');
    if (studio.className !== sc) studio.className = sc;
    fx.classList.toggle('is-paused', !!s.paused);
    if (role === 'host') {
      updateToolbar();
      restoreFocus(keep, s.phase);
    }
    tickTimers();
  };

  function restoreFocus(keep: string | null, phase: string) {
    const want = focusNext ?? keep;
    focusNext = null;
    const panel = stage.querySelector<HTMLElement>('.settings');
    let el: HTMLElement | null = null;
    if (want === 'settings-first') el = panel ? (focusables(panel)[0] ?? null) : null;
    else if (want) el = findByNavId(root, want);
    if (el && toolbar?.contains(el)) showToolbar();
    const lost = !document.activeElement || document.activeElement === document.body;
    // nothing focused: the settings panel's first control, or the lobby's (and the end screen's) big button
    if (!el && lost && panel) el = focusables(panel)[0] ?? null;
    if (!el && lost && (phase === 'lobby' || phase === 'over')) el = stage.querySelector<HTMLElement>('[data-nav="start"]');
    if (el && el !== document.activeElement) el.focus({ preventScroll: true });
  }

  const speak = (l: PickedLine | null, p: Pose) => {
    pose = p;
    if (!l) {
      if (line) line.pose = p;
      return;
    }
    line = { text: l.text, pose: p, since: serverNow() };
    voiceUntil = serverNow() + l.durationMs;
    if (settings.voice) audio.say(l.audio);
    clearTimeout(lineTimer);
    lineTimer = window.setTimeout(() => {
      line = null;
      draw();
    }, bubbleMs(l.text, l.durationMs));
  };

  // lobby (the loading screen): every 30 s, an idle line and a chapter of his story in turn
  let idleTurn = 0;
  const armIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (state?.phase === 'lobby' && !line) {
        const idle = () => picker.pick('idle', { pubMode: pub(), vars: {} });
        const chapter = () => story.next({ pubMode: pub() });
        const l = idleTurn++ % 2 === 0 ? (idle() ?? chapter()) : (chapter() ?? idle());
        speak(l, 'idle');
        draw();
      }
      armIdle();
    }, 30_000);
  };

  // game over: after the outro, the next chapter of his story, then another every ~25 s
  let overTimer = 0;
  const armOverStory = (delayMs: number) => {
    clearTimeout(overTimer);
    if (isPreview) return;
    overTimer = window.setTimeout(() => {
      if (state?.phase !== 'over') return;
      const talking = voiceUntil - serverNow();
      if (talking > 0) return armOverStory(talking + 1500);
      const l = story.next({ pubMode: pub() });
      if (!l) return;
      speak(l, 'idle');
      draw();
      armOverStory(l.durationMs + 25_000);
    }, Math.max(0, delayMs));
  };

  /** The question read after a bomb pass waits out a hold: (re)arm its start (not while paused). */
  const armRead = (s: StateMsg, read: () => void) => {
    clearTimeout(readTimer);
    const { question: q, readUntil } = s;
    if (!q?.readMs || !readUntil) return;
    const holdMs = readStartsIn(serverNow(), readUntil, q.readMs);
    if (holdMs <= 0) return read();
    readTimer = window.setTimeout(() => {
      if (settings.voice && !state?.paused && state?.phase === 'question' && state.question?.id === q.id) read();
    }, holdMs);
  };
  const readClip = (id: string) => `/audio/q/${encodeURIComponent(id)}.ogg`;

  const onState = (next: StateMsg) => {
    if (next.now) offset = next.now - Date.now();
    if (next.phase === 'lobby' && state && state.phase === 'over') picker.reset();
    // pause: the sound stops where it is (and carries on from there); a read still in its hold waits
    const wasPaused = !!state?.paused;
    if (next.paused && !wasPaused) {
      audio.pause();
      clearTimeout(readTimer);
      if (role === 'host' && !settingsOpen) focusNext = 'nav:resume';
    } else if (!next.paused && wasPaused) {
      audio.resume();
      const q = next.question;
      // resumed in a bomb-pass hold: the read starts when the (moved-on) hold ends; mid-read the clip just carries on
      if (role === 'host' && settings.voice && next.phase === 'question' && q?.readMs && next.readUntil && readStartsIn(serverNow(), next.readUntil, q.readMs) > 0)
        armRead(next, () => {
          const from = readAloudFrom(serverNow(), next.readUntil!, q.readMs!);
          if (from !== null) audio.readAloud(readClip(q.id), from);
        });
    }
    // the music's bed and stings for this change (before the effects below: a sting stands in for the fanfare)
    music.onState(state, next);
    if (role === 'host') {
      // this TV has now asked this question: the next games (any room) avoid it (seen.ts)
      if (next.phase === 'question' && next.question && next.question.id !== state?.question?.id) recordSeen(store, next.settings?.level ?? settings.level, next.question.id);
      // the next question's read-aloud, fetched and decoded while this one plays out
      if (settings.voice && next.nextQuestionId && next.nextQuestionId !== prefetched) {
        prefetched = next.nextQuestionId;
        audio.prefetch(readClip(prefetched));
      }
      // the next picture question's picture, loaded and decoded during the breather (host only: phones never hear of it)
      if (next.nextImage) preloadPicture(next.nextImage);
      // and the host lines the reveal (or the blast) is likely to need
      if (settings.voice && next.phase === 'question' && next.question && next.question.id !== state?.question?.id) {
        const kind = next.round?.kind;
        const kinds = kind === 'final' ? (['final'] as const) : kind === 'bomb' ? (['wrong', 'bomb'] as const) : (['correct', 'wrong'] as const);
        for (const k of kinds) {
          const l = picker.peek(k, { pubMode: pub() });
          if (l?.audio) audio.prefetch(l.audio);
        }
      }
      // the awards: every card's line, while the first one is on
      if (settings.voice && next.phase === 'awards' && state?.phase !== 'awards')
        for (const a of next.results?.awards ?? []) {
          const l = picker.peek('award', { pubMode: pub(), award: a.id });
          if (l?.audio) audio.prefetch(l.audio);
        }
    }
    stats.observe(state, next);
    // the cast: a cheeky entrance for each new arrival (a join or a pick), and a word from Timmy when he is free
    for (const p of castWatch.update(next, serverNow())) {
      if (role === 'host' && serverNow() >= voiceUntil) speak(castQuip(p, next), pose);
      clearTimeout(castTimer);
      castTimer = window.setTimeout(draw, ARRIVAL_MS + 50);
    }
    for (const m of momentsFor(state, next)) {
      if (m.sfx) audio.sfx(m.sfx);
      // rapid passes: one line every few seconds, never over Timmy, and only in the hold before the question read
      let passFitMs = Infinity;
      if (m.line?.kind === 'bomb-pass') {
        const qr = next.question?.readMs;
        const reading = settings.voice && !!qr && (next.readUntil ?? 0) > serverNow();
        passFitMs = reading ? readStartsIn(serverNow(), next.readUntil!, qr!) - 300 : Infinity;
        if (passFitMs <= 0 || !bombPassAllowed(serverNow(), lastPassLineAt, voiceUntil)) m.line = undefined;
      }
      if (m.line) {
        const ml = m.line;
        // a line that fits before the phase ends: the next phase's line or question read would cut it mid-sentence
        const fitMs = Math.min(passFitMs, next.deadline && TIMED_PHASES.has(next.phase) ? next.deadline - serverNow() - 300 : Infinity);
        // the scoreboard between rounds: the next chapter of his story when it fits the time left, else a slag
        const chapter = ml.kind === 'slag' && next.phase === 'scores' ? story.next({ pubMode: pub(), maxMs: fitMs }) : null;
        let l = chapter ?? pickToFit(() => picker.pick(ml.kind, { pubMode: pub(), round: ml.round, award: ml.award, vars: ml.vars }), fitMs);
        if (ml.kind === 'bomb-pass') {
          if (l && l.durationMs > fitMs) l = null; // no pass line short enough for the hold: skip it, as before
          if (l) lastPassLineAt = serverNow();
        }
        speak(l, m.pose ?? 'idle');
      }
      else if (m.pose) {
        pose = m.pose;
        if (line) line.pose = m.pose;
      }
    }
    // the characters: a lock-in plays its character's sound; maybe a catchphrase once Timmy has had his say
    castSound.locks(state, next, (id) => castOf(next).get(id));
    castSound.onState(state, next, (id) => castOf(next).get(id), { now: serverNow(), voiceUntil, deadline: next.deadline && TIMED_PHASES.has(next.phase) ? next.deadline : undefined });
    if (next.phase === 'over' && state?.phase !== 'over') armOverStory(Math.max(0, Math.max(voiceUntil, castSound.busyUntil) - serverNow()) + 1500);
    else if (next.phase !== 'over') clearTimeout(overTimer);
    if (next.code && room && next.code !== room.code) room = { ...room, code: next.code };
    // read aloud: Timmy reads each new question (and, for children, its choices) while the room waits
    const q = next.question;
    if (role === 'host' && settings.voice && next.phase === 'question' && q?.readMs && next.readUntil) {
      const fresh = state?.phase !== 'question' || state.question?.id !== q.id;
      // after a reload/reconnect `state` is null: join the read where the room is, not from the top
      const { readUntil } = next;
      const { id, readMs } = q;
      // paused (a reload while paused): join at the point the room stopped; the clip waits for resume
      const read = () => {
        const from = readAloudFrom(next.paused ? next.paused.since : serverNow(), readUntil, readMs);
        if (from !== null) audio.readAloud(readClip(id), from);
      };
      // after a bomb pass the read starts after a hold (readUntil - readMs), leaving room for the pass quip
      if (fresh && !next.paused) armRead(next, read);
      else if (fresh && readStartsIn(next.paused!.since, readUntil, readMs) <= 0) read();
    }
    if (opening && next.phase !== 'lobby') endOpening(false);
    const pieces = setPiecesFor(state, next);
    state = next;
    lastTickSec = -1;
    draw();
    // the one-shot set-pieces this change calls for (after the redraw: they find the podiums on it)
    for (const p of pieces) fire(p);
  };

  // ---------------------------------------------------------------- set-pieces (setpieces.ts)
  /** Where a player's avatar is on the 1920x1080 stage (from the podium on screen). */
  const podPos = (id: string): Pt | null => {
    const el = stage.querySelector<HTMLElement>(`.podium[data-player="${CSS.escape(id)}"]`);
    if (!el) return null;
    const r = (el.querySelector<HTMLElement>('.pod-avatar') ?? el).getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    const k = f.width / STAGE_W || 1;
    return { x: Math.round((r.left + r.width / 2 - f.left) / k), y: Math.round((r.top + r.height / 2 - f.top) / k) };
  };
  let moodTimer = 0;
  let quakeTimer = 0;
  function fire(p: SetPiece) {
    if (p.kind === 'crowd') {
      // restart the crowd's reaction (one forced style pass per state change, not per frame)
      studio.removeAttribute('data-mood');
      void studio.offsetWidth;
      studio.dataset.mood = p.mood;
      clearTimeout(moodTimer);
      moodTimer = window.setTimeout(() => studio.removeAttribute('data-mood'), PIECE_MS.crowd);
      return;
    }
    const html = pieceHtml(p, podPos, level(), bombSvg);
    if (!html) return;
    const holder = document.createElement('div');
    holder.className = 'fx-piece';
    holder.innerHTML = html;
    fx.appendChild(holder);
    window.setTimeout(() => holder.remove(), PIECE_MS[p.kind]);
    if (p.kind === 'boom') {
      // camera shake: the whole screen and set jolt
      frame.classList.remove('quake');
      void frame.offsetWidth;
      frame.classList.add('quake');
      clearTimeout(quakeTimer);
      quakeTimer = window.setTimeout(() => frame.classList.remove('quake'), 900);
    }
  }

  // ---------------------------------------------------------------- the opening titles (Start in the lobby)
  let opening: { el: HTMLElement; timers: number[] } | null = null;
  const endOpening = (go: boolean) => {
    if (!opening) return;
    opening.timers.forEach(clearTimeout);
    opening.el.remove();
    opening = null;
    frame.classList.remove('opening-on');
    music.opening(false);
    if (go) send({ type: 'start', seen: loadSeen(store, level()) });
  };
  const playOpening = () => {
    const players = state?.players ?? [];
    const el = document.createElement('div');
    el.className = 'fx-piece';
    // the contestants as their podiums draw them (whatever the cast art is)
    el.innerHTML = openingHtml(players, level(), (id) => stage.querySelector(`.podium[data-player="${CSS.escape(id)}"] .pod-avatar`)?.innerHTML ?? null);
    fx.appendChild(el);
    frame.classList.add('opening-on');
    el.addEventListener('click', () => endOpening(true)); // a click or tap anywhere skips it
    const timers = [window.setTimeout(() => endOpening(true), openingMs(players.length))];
    music.opening(true); // the titles' music (it stands in for the fanfare below)
    audio.sfx('fanfare');
    for (const t of openingCastTimes(players.length)) timers.push(window.setTimeout(() => audio.sfx('join'), t));
    timers.push(window.setTimeout(() => fire({ kind: 'crowd', mood: 'cheer' }), 1200));
    opening = { el, timers };
  };

  const onMessage = (msg: ServerMessage) => {
    switch (msg.type) {
      case 'state':
        return onState(msg);
      case 'pong':
        return debug?.pong(msg);
      case 'tick':
        if (state?.deadline && !state.paused) offset = state.deadline - msg.msLeft - Date.now();
        return;
      case 'buzz': {
        const i = state?.players.findIndex((p) => p.id === msg.playerId) ?? 0;
        castSound.buzz(state ? castOf(state).get(msg.playerId) : undefined, 0.85 + 0.06 * Math.max(0, i));
        buzzing = [...buzzing, msg.playerId];
        draw();
        setTimeout(() => {
          buzzing = buzzing.filter((x) => x !== msg.playerId);
          draw();
        }, 700);
        return;
      }
      case 'remote':
        // the captain's phone (worker/captain.ts checked it): Start runs the titles as here; a settings
        // patch is saved and applied like this screen's own settings panel (and reported back)
        if (role !== 'host' || !settings.phoneControl) return;
        if (msg.action === 'start') return act('start');
        if (msg.action === 'settings') {
          const changed = applyRemotePatch(settings, msg.patch, !state || state.phase === 'lobby' || state.phase === 'over');
          if (changed.includes('voice') && !settings.voice) audio.hush();
          return saveSettings();
        }
        return;
      case 'error':
        console.warn('room error', msg.code, msg.msg);
        if (msg.code === 'no_room' || msg.code === 'bad_token') {
          sessionStorage.removeItem(ROOM_KEY);
          room = null;
        }
        return;
    }
  };

  // timers between states: countdown digits, ring, draining value, last-seconds ticks
  function tickTimers() {
    // frozen while paused: the digits, the ring, the melting value and the bomb wobble all stop
    const now = gameNow();
    music.tick(now);
    for (const el of stage.querySelectorAll<HTMLElement>('.listen[data-until]')) el.classList.toggle('done', now >= Number(el.dataset.until));
    for (const el of stage.querySelectorAll<HTMLElement>('.timer[data-deadline]')) {
      // the clock does not run while the question is being read (data-from = readUntil)
      const left = Math.max(0, Number(el.dataset.deadline) - Math.max(now, Number(el.dataset.from ?? 0)));
      const sec = Math.ceil(left / 1000);
      // only touch the DOM when the digit changes: a write every frame costs a weak TV a style pass
      if (el.textContent !== String(sec)) el.textContent = String(sec);
      el.classList.toggle('hurry', sec <= 5);
      // the last seconds: the whole screen tenses up (show.css / setpieces.css .show.hurry)
      el.closest('.show')?.classList.toggle('hurry', sec <= 5 && left > 0);
      if (el === stage.querySelector('.timer') && sec !== lastTickSec && state?.phase === 'question') {
        if (lastTickSec !== -1 && (sec <= 5 || state.round?.kind === 'bomb')) audio.sfx(sec === 0 ? 'timeup' : 'tick');
        lastTickSec = sec;
      }
    }
    for (const el of stage.querySelectorAll<SVGCircleElement>('.ring-fg[data-deadline]')) {
      const f = Math.max(0, Math.min(1, (Number(el.dataset.deadline) - Math.max(now, Number(el.dataset.from ?? 0))) / Number(el.dataset.total)));
      el.style.strokeDashoffset = String(327 * (1 - f));
    }
    for (const el of stage.querySelectorAll<HTMLElement>('.value[data-max]')) {
      const { max, min, start, deadline } = el.dataset;
      const f = Math.min(1, Math.max(0, (now - Number(start)) / Math.max(1, Number(deadline) - Number(start))));
      const value = String(Math.round(Number(max) - (Number(max) - Number(min)) * f));
      if (el.textContent !== value) el.textContent = value;
      // the 99 melts with the value (a custom property: only the cone's transforms change)
      (el.parentElement as HTMLElement | null)?.style.setProperty('--f', (1 - f).toFixed(3));
    }
    // the bomb wobbles faster as the holder's time runs out
    for (const el of stage.querySelectorAll<HTMLElement>('[data-fuse]')) {
      const left = Number(el.dataset.fuse) - Math.max(now, Number(el.dataset.from ?? 0));
      el.classList.toggle('hot1', left <= 6000 && left > 3000);
      el.classList.toggle('hot2', left <= 3000);
    }
  }
  // ?lowpower=1: fewer decorative animations and fewer timer updates (lowpower.ts; never switched on by itself)
  const lowPower = browserLowPower();
  // ?debug=1: the corner panel for checking a TV (debug.ts)
  const debug = debugWanted(location.search)
    ? new DebugOverlay({ role, audio: () => audio.debug, phase: () => (state ? `${state.phase}${state.paused ? ' (paused)' : ''}` : 'none'), lowpower: () => lowPower.on, send: (m) => send(m), online: () => !offline })
    : null;
  if (debug) document.body.appendChild(debug.el);
  const loop = (t: number) => {
    debug?.frame(t);
    lowPower.frame(t, document.visibilityState !== 'hidden');
    if (lowPower.tick(t)) tickTimers();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // ---------------------------------------------------------------- connection
  let backoff = 500;
  let failedOpens = 0; // a saved room that never opens has expired: make a new one
  async function connect() {
    try {
      if (role === 'host' && !room) {
        const saved = sessionStorage.getItem(ROOM_KEY);
        room = saved ? (JSON.parse(saved) as CreateRoomResponse) : null;
        if (!room) {
          const r = await fetch('/api/rooms', { method: 'POST' });
          if (!r.ok) throw new Error('create room ' + r.status);
          room = (await r.json()) as CreateRoomResponse;
          sessionStorage.setItem(ROOM_KEY, JSON.stringify(room));
        }
      }
      const code = role === 'host' ? room!.code : (new URLSearchParams(location.search).get('code') ?? '').toUpperCase();
      if (!code) return askCode();
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${location.host}${wsPath(code, role, role === 'host' ? room!.hostToken : undefined)}`);
      let opened = false;
      ws.onopen = () => {
        opened = true;
        failedOpens = 0;
        offline = false;
        backoff = 500;
        if (role === 'host') sendSettings();
        debug?.opened();
        draw();
      };
      ws.onmessage = (e) => {
        try {
          onMessage(JSON.parse(String(e.data)) as ServerMessage);
        } catch (err) {
          console.warn('bad frame', err);
        }
      };
      ws.onclose = (ev) => {
        offline = true;
        ws = null;
        // 4000/4004: the room expired; three failed opens in a row: the saved room is gone (404) or not ours (403)
        if (role === 'host' && (ev.code === 4000 || ev.code === 4004 || (!opened && ++failedOpens >= 3))) {
          sessionStorage.removeItem(ROOM_KEY);
          room = null;
          state = null;
          failedOpens = 0;
        }
        draw();
        setTimeout(connect, backoff);
        backoff = Math.min(5000, backoff * 2);
      };
    } catch (err) {
      console.warn(err);
      offline = true;
      setTimeout(connect, backoff);
      backoff = Math.min(5000, backoff * 2);
    }
  }

  function askCode() {
    stage.innerHTML = `<div class="show phase-lobby" data-phase="ask"><main class="center"><form class="ask-code"><label>Room code<input name="code" maxlength="4" autocomplete="off" autofocus></label><button class="big-btn">Watch</button></form></main></div>`;
    stage.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = (new FormData(e.target as HTMLFormElement).get('code') as string).trim().toUpperCase();
      if (v) location.search = '?code=' + encodeURIComponent(v);
    });
  }

  const send = (m: object) => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));
  // `rounds`: the room plays that many rounds next game (between games only; protocol roundsFor).
  // the TV-local show settings and the phone-control switch go along too, for the captain's phone (worker/captain.ts)
  const sendSettings = () => {
    send({ type: 'settings', pubMode: settings.pubMode, voice: settings.voice, level: settings.level, pace: settings.pace, rounds: settings.rounds });
    send({ type: 'tvSettings', values: tvValues(settings), phoneControl: settings.phoneControl });
  };
  const saveSettings = () => {
    localStorage.setItem(SETTINGS_KEY, serializeSettings(settings));
    applyAudio();
    sendSettings();
    draw();
  };

  function act(a: KeyAction) {
    switch (a) {
      case 'start':
        // the opening titles run first (from the lobby, with players in); Start again skips them
        if (opening) return endOpening(true);
        if (state?.phase === 'lobby' && state.players.length > 0 && openingWanted(location.search, navigator.webdriver)) return playOpening();
        if (state?.phase === 'over') picker.reset();
        // the questions this TV has asked before at this level, so the room picks others (seen.ts)
        return send({ type: 'start', seen: loadSeen(store, level()) });
      case 'next':
        if (opening) return endOpening(true);
        // paused: Space / OK carry on rather than skip
        if (state?.paused) return send({ type: 'pause', on: false });
        return send({ type: 'next' });
      case 'pause':
        if (!inGame()) return;
        return send({ type: 'pause', on: !state?.paused });
      case 'settings':
        endOpening(false); // the settings, not the titles
        settingsOpen = !settingsOpen;
        // into the panel on open; back to the button that opens it on close
        focusNext = settingsOpen ? 'settings-first' : inGame() ? 'nav:tb-settings' : 'nav:settings-open';
        if (settingsOpen) hideToolbar();
        return draw();
      case 'voice':
        settings.voice = !settings.voice;
        if (!settings.voice) audio.hush();
        return saveSettings();
      case 'mute':
        // all sound on this screen (the mute button); the sound-effects checkbox and V stay as they are
        return toggleMute();
      case 'pub':
        if (level() !== 'adult') return; // pub mode only exists at the adult level
        settings.pubMode = !settings.pubMode;
        return saveSettings();
      case 'louder':
      case 'quieter':
        settings.volume = Math.round(Math.min(1, Math.max(0, settings.volume + (a === 'louder' ? 0.1 : -0.1))) * 100) / 100;
        return saveSettings();
      case 'fullscreen': {
        const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
        const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
        if (!canFullscreen(document)) return noFullscreen();
        if (document.fullscreenElement ?? d.webkitFullscreenElement) {
          if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
          else d.webkitExitFullscreen?.();
          return;
        }
        // a WebView (TV Bro on Google TV) may refuse: then the buttons go, rather than stay dead
        try {
          const p = el.requestFullscreen ? el.requestFullscreen() : (el.webkitRequestFullscreen?.(), undefined);
          p?.catch(() => noFullscreen());
        } catch {
          noFullscreen();
        }
        return;
      }
    }
  }

  /** An arrow key: change a choice (left/right on a level or pace) or move to the nearest control that way. */
  function navigate(e: KeyboardEvent, dir: Dir, focused: HTMLElement | null) {
    const panel = settingsOpen ? stage.querySelector<HTMLElement>('.settings') : null;
    const inp = focused as HTMLInputElement | null;
    const sideways = dir === 'left' || dir === 'right';
    // a slider takes left/right itself (volume, rounds): the browser moves it and fires `change`
    if (inp?.tagName === 'INPUT' && inp.type === 'range' && sideways) return;
    e.preventDefault();
    if (!focused || (panel && !panel.contains(focused))) {
      // the first press lands on the obvious control: the panel's first, the toolbar's Next, the lobby's Start
      const first = panel
        ? focusables(panel)[0]
        : (inGame() ? toolbar?.querySelector<HTMLElement>('[data-nav="tb-next"]') : stage.querySelector<HTMLElement>('[data-nav="start"]')) ?? focusables(document.body)[0];
      first?.focus({ preventScroll: true });
      return;
    }
    if (inp?.tagName === 'INPUT' && inp.type === 'radio' && sideways) {
      const group = [...(panel ?? stage).querySelectorAll<HTMLInputElement>(`input[type=radio][name="${inp.name}"]`)];
      const cur = group.find((g) => g.checked) ?? inp;
      const next = stepChoice(group, cur, dir);
      if (next !== cur && !next.disabled) {
        next.checked = true;
        next.focus({ preventScroll: true });
        next.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    moveFocus(dir, panel ?? document.body, focused);
  }

  if (role === 'host') {
    // Keys: a TV remote's arrows move the focus between the on-screen buttons, OK presses the
    // focused one, Back closes the settings panel (or the toolbar); letters stay shortcuts, and
    // Space/Enter with nothing focused start the game or skip ahead, as before.
    addEventListener('keydown', (e) => {
      const a0 = document.activeElement as HTMLElement | null;
      const focused = a0 && a0 !== document.body ? a0 : null;
      const rk = remoteKey(e);
      if (isTextField(focused) && rk !== 'back') return;
      // the remote's play/pause keys: pause and resume the game (play only resumes, pause only pauses)
      const mk = mediaKey(e);
      if (mk) {
        e.preventDefault();
        if (inGame() && (mk === 'toggle' || (mk === 'pause') !== !!state?.paused)) send({ type: 'pause', on: !state?.paused });
        return;
      }
      if (rk === 'back') {
        if (settingsOpen) {
          e.preventDefault();
          return act('settings');
        }
        if (toolbar?.classList.contains('tb-on')) {
          e.preventDefault();
          hideToolbar();
        }
        return;
      }
      showToolbar(); // any other key brings the in-game controls back for a few seconds
      if (rk && rk !== 'ok') return navigate(e, rk, focused);
      if (focused && (rk === 'ok' || e.key === ' ')) {
        // the focused control takes OK: a button clicks itself; a checkbox or a choice needs a hand with Enter
        const inp = focused as HTMLInputElement;
        if (rk === 'ok' && inp.tagName === 'INPUT' && (inp.type === 'checkbox' || inp.type === 'radio')) {
          e.preventDefault();
          inp.click();
        }
        return;
      }
      const a = keyAction(rk === 'ok' ? 'Enter' : e.key, state?.phase ?? 'lobby');
      if (a) {
        e.preventDefault();
        act(a);
      }
    });
    addEventListener('mousemove', showToolbar, { passive: true });
    const onButton = (e: Event) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-key]');
      if (b) act(b.dataset.key as KeyAction);
    };
    stage.addEventListener('click', onButton);
    toolbar?.addEventListener('click', (e) => {
      onButton(e);
      showToolbar(); // keep it up while it is being used
    });
    stage.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (!t.name) return;
      if (t.name === 'pubMode' || t.name === 'voice' || t.name === 'sfx' || t.name === 'phoneControl' || t.name === 'music') settings[t.name] = t.checked;
      // the TV picks the captain (an override; the room checks they are here)
      if (t.name === 'captain') return void send({ type: 'captain', playerId: t.value });
      if (t.name === 'level' && isLevel(t.value)) {
        if (state && state.phase !== 'lobby' && state.phase !== 'over') return draw(); // fixed during a game
        settings.level = t.value;
      }
      if (t.name === 'pace' && isPace(t.value)) {
        if (state && state.phase !== 'lobby' && state.phase !== 'over') return draw(); // fixed during a game, like the level
        settings.pace = t.value;
      }
      if (t.name === 'volume') settings.volume = Number(t.value);
      if (t.name === 'musicVolume') settings.musicVolume = Number(t.value);
      if (t.name === 'rounds') settings.rounds = Number(t.value);
      saveSettings();
    });
  } else {
    // the spectator screen has one key, M mutes it; on a TV remote the arrows reach the mute
    // button (and the sound prompt) and OK presses it
    addEventListener('keydown', (e) => {
      if (isTextField(document.activeElement)) return;
      const rk = remoteKey(e);
      if (rk && rk !== 'ok' && rk !== 'back') {
        e.preventDefault();
        const a0 = document.activeElement as HTMLElement | null;
        if (a0 && a0 !== document.body) moveFocus(rk, document.body, a0);
        else muteBtn.el.focus({ preventScroll: true });
        return;
      }
      if (keyAction(e.key, state?.phase ?? 'lobby') === 'mute') {
        e.preventDefault();
        toggleMute();
      }
    });
  }
  const preview = new URLSearchParams(location.search).get('preview');
  if (preview === 'cast' || preview === 'cast-states') {
    // the cast sheet (src/shared/cast/sheet.ts): every character, or every state; &state=win for one state on all
    const st = new URLSearchParams(location.search).get('state') as CastState | null;
    // on a stage of its own (the show's redraws keep the real stage)
    const sheet = stage.cloneNode(false) as HTMLElement;
    sheet.innerHTML = preview === 'cast' ? castSheet(st && CAST_STATES.includes(st) ? st : 'idle') : castStatesSheet();
    stage.after(sheet);
    stage.style.visibility = 'hidden';
    return;
  } else if (preview !== null) {
    // design preview: a fixed state, no room (see preview.ts)
    import('./preview').then(({ PREVIEWS, PREVIEW_STATS, PREVIEW_FROM }) => {
      const make = PREVIEWS[preview] ?? PREVIEWS.lobby;
      if (PREVIEW_STATS[preview]) previewExtra = { stats: PREVIEW_STATS[preview] };
      offline = false;
      room = { code: 'BHKQ', hostToken: '' };
      // a set-piece preview (a bomb pass, a lock-in): the state before, then the change a moment later
      const from = PREVIEW_FROM[preview];
      if (from) {
        onState(from(Date.now()));
        window.setTimeout(() => onState(make(Date.now())), 900);
      } else onState(make(Date.now()));
      // the opening titles, as Start in the lobby plays them
      if (preview === 'opening') playOpening();
      const bubbleParam = new URLSearchParams(location.search).get('bubble');
      if (bubbleParam !== null) {
        // ?bubble=story: a long line, the size of a chapter of his life story (about 35 words)
        const text =
          bubbleParam === 'story'
            ? 'When I was nine I trained every evening for the under-tens hurling. Sixty lads tried out. Fifty-nine made the team. They gave me the job of minding the jackets, and I was brilliant at it.'
            : 'Ceist! Ceist! Ceist! Good evening, and welcome to the only quiz in the country with a host this handsome.';
        line = { text, pose };
        draw();
      }
    });
    return;
  }
  armIdle();
  draw();
  connect();
}
