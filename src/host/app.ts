// The host (/host) and spectator (/watch) screens in the browser: connect to the
// room through the protocol, render each state, run the timers, the host's lines,
// the sounds and the keyboard shortcuts.
import { isLevel, wsPath, type CreateRoomResponse, type ServerMessage, type StateMsg } from '../shared/protocol';
import { pickToFit, readAloudFrom, readStartsIn, ShowAudio } from './audio';
import type { Pose } from './character';
import { keyAction, type KeyAction } from './keys';
import { bubbleMs, LinePicker, normaliseScript, type PickedLine } from './lines';
import { bombPassAllowed, momentsFor } from './moments';
import { loadMuted, makeMuteButton, saveMuted } from './mute';
import { browserStore, StoryTeller } from './story';
import { renderScreen, type RenderCtx } from './render';
import { DEFAULT_SETTINGS, parseSettings, pubModeFor, SETTINGS_KEY, type HostSettings } from './settings';
import { ShowStats } from './stats';
import { stageScale, STAGE_H, STAGE_W } from './stage';
import './show.css';

type Role = 'host' | 'watch';
const ROOM_KEY = 'ceist.host.room';
/** Phases that end on a timer with Timmy talking or reading straight after: their lines must fit. */
const TIMED_PHASES = new Set<string>(['intro', 'reveal', 'explode', 'scores']);

export function startShow(role: Role, root: HTMLElement) {
  const stage = document.createElement('div');
  stage.className = 'stage';
  // controls that must survive redraws (the mute button) sit in an overlay scaled like the stage
  const overlay = document.createElement('div');
  overlay.className = 'stage-overlay';
  root.replaceChildren(stage, overlay);
  const fit = () => {
    const s = stageScale(innerWidth, innerHeight);
    stage.style.transform = overlay.style.transform = `translate(${(innerWidth - STAGE_W * s) / 2}px, ${(innerHeight - STAGE_H * s) / 2}px) scale(${s})`;
  };
  addEventListener('resize', fit);
  fit();

  const settings: HostSettings = role === 'host' ? parseSettings(localStorage.getItem(SETTINGS_KEY)) : { ...DEFAULT_SETTINGS };
  const audio = new ShowAudio();
  const applyAudio = () => {
    Object.assign(audio, { volume: settings.volume, sfxOn: settings.sfx, voiceOn: settings.voice });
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
  const serverNow = () => Date.now() + offset;
  /** The level in play: the room's when known, else the host's own choice. */
  const level = () => state?.settings?.level ?? settings.level;
  /** Pub mode only exists at the adult level; child and teen games use family-tone host lines only. */
  const pub = () => pubModeFor(level(), settings.pubMode);

  const draw = () => {
    const s = state ?? ({ type: 'state', phase: 'lobby', round: null, players: [], code: room?.code } as StateMsg);
    const ctx: RenderCtx = {
      role, now: serverNow(), line, pose, buzzing, settings, settingsOpen, offline: offline && !!state, stats: stats.view(), ...previewExtra,
      joinUrl: `${location.origin}/play?code=${s.code ?? room?.code ?? ''}`,
    };
    const key = `${s.phase}|${s.round?.index}|${s.question?.id}|${s.bomb?.holderId}`;
    let html = renderScreen(s, ctx);
    if (key === lastKey) html = html.replace('class="show ', 'class="show still ');
    lastKey = key;
    stage.innerHTML = html;
    tickTimers();
  };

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

  const onState = (next: StateMsg) => {
    if (next.now) offset = next.now - Date.now();
    if (next.phase === 'lobby' && state && state.phase === 'over') picker.reset();
    stats.observe(state, next);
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
        let l = chapter ?? pickToFit(() => picker.pick(ml.kind, { pubMode: pub(), round: ml.round, vars: ml.vars }), fitMs);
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
    if (next.phase === 'over' && state?.phase !== 'over') armOverStory(Math.max(0, voiceUntil - serverNow()) + 1500);
    else if (next.phase !== 'over') clearTimeout(overTimer);
    if (next.code && room && next.code !== room.code) room = { ...room, code: next.code };
    // read aloud: Timmy reads each new question (and, for children, its choices) while the room waits
    const q = next.question;
    if (role === 'host' && settings.voice && next.phase === 'question' && q?.readMs && next.readUntil) {
      const fresh = state?.phase !== 'question' || state.question?.id !== q.id;
      // after a reload/reconnect `state` is null: join the read where the room is, not from the top
      const { readUntil } = next;
      const { id, readMs } = q;
      const src = `/audio/q/${encodeURIComponent(id)}.ogg`;
      const read = () => {
        const from = readAloudFrom(serverNow(), readUntil, readMs);
        if (from !== null) audio.readAloud(src, from);
      };
      if (fresh) {
        clearTimeout(readTimer);
        // after a bomb pass the read starts after a hold (readUntil - readMs), leaving room for the pass quip
        const holdMs = readStartsIn(serverNow(), readUntil, readMs);
        if (holdMs > 0)
          readTimer = window.setTimeout(() => {
            if (settings.voice && state?.phase === 'question' && state.question?.id === id) read();
          }, holdMs);
        else read();
      }
    }
    state = next;
    lastTickSec = -1;
    draw();
  };

  const onMessage = (msg: ServerMessage) => {
    switch (msg.type) {
      case 'state':
        return onState(msg);
      case 'tick':
        if (state?.deadline) offset = state.deadline - msg.msLeft - Date.now();
        return;
      case 'buzz': {
        const i = state?.players.findIndex((p) => p.id === msg.playerId) ?? 0;
        audio.sfx('buzz', 0.85 + 0.06 * Math.max(0, i));
        buzzing = [...buzzing, msg.playerId];
        draw();
        setTimeout(() => {
          buzzing = buzzing.filter((x) => x !== msg.playerId);
          draw();
        }, 700);
        return;
      }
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
    const now = serverNow();
    for (const el of stage.querySelectorAll<HTMLElement>('.listen[data-until]')) el.classList.toggle('done', now >= Number(el.dataset.until));
    for (const el of stage.querySelectorAll<HTMLElement>('.timer[data-deadline]')) {
      // the clock does not run while the question is being read (data-from = readUntil)
      const left = Math.max(0, Number(el.dataset.deadline) - Math.max(now, Number(el.dataset.from ?? 0)));
      const sec = Math.ceil(left / 1000);
      el.textContent = String(sec);
      el.classList.toggle('hurry', sec <= 5);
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
      el.textContent = String(Math.round(Number(max) - (Number(max) - Number(min)) * f));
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
  const loop = () => {
    tickTimers();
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
  // `rounds` is an extra field: the server ignores it until the protocol supports it (see report.md).
  const sendSettings = () => send({ type: 'settings', pubMode: settings.pubMode, voice: settings.voice, level: settings.level, rounds: settings.rounds });
  const saveSettings = () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    applyAudio();
    sendSettings();
    draw();
  };

  function act(a: KeyAction) {
    switch (a) {
      case 'start':
        if (state?.phase === 'over') picker.reset();
        return send({ type: 'start' });
      case 'next':
        return send({ type: 'next' });
      case 'settings':
        settingsOpen = !settingsOpen;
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
      case 'fullscreen':
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen().catch(() => {});
        return;
    }
  }

  if (role === 'host') {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' && e.key !== 'Escape') return;
      if (e.key === 'Escape' && settingsOpen) return act('settings');
      const a = keyAction(e.key, state?.phase ?? 'lobby');
      if (a) {
        e.preventDefault();
        act(a);
      }
    });
    stage.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-key]');
      if (b) act(b.dataset.key as KeyAction);
    });
    stage.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (!t.name) return;
      if (t.name === 'pubMode' || t.name === 'voice' || t.name === 'sfx') settings[t.name] = t.checked;
      if (t.name === 'level' && isLevel(t.value)) {
        if (state && state.phase !== 'lobby' && state.phase !== 'over') return draw(); // fixed during a game
        settings.level = t.value;
      }
      if (t.name === 'volume') settings.volume = Number(t.value);
      if (t.name === 'rounds') settings.rounds = Number(t.value);
      saveSettings();
    });
  } else {
    // the spectator screen has one key: M mutes it
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (keyAction(e.key, state?.phase ?? 'lobby') === 'mute') {
        e.preventDefault();
        toggleMute();
      }
    });
  }
  const preview = new URLSearchParams(location.search).get('preview');
  if (preview !== null) {
    // design preview: a fixed state, no room (see preview.ts)
    import('./preview').then(({ PREVIEWS, PREVIEW_STATS }) => {
      const make = PREVIEWS[preview] ?? PREVIEWS.lobby;
      if (PREVIEW_STATS[preview]) previewExtra = { stats: PREVIEW_STATS[preview] };
      offline = false;
      room = { code: 'BHKQ', hostToken: '' };
      onState(make(Date.now()));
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
