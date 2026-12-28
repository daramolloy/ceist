// The host (/host) and spectator (/watch) screens in the browser: connect to the
// room through the protocol, render each state, run the timers, the host's lines,
// the sounds and the keyboard shortcuts.
import { wsPath, type CreateRoomResponse, type ServerMessage, type StateMsg } from '../shared/protocol';
import { ShowAudio } from './audio';
import type { Pose } from './character';
import { keyAction, type KeyAction } from './keys';
import { LinePicker, normaliseScript, type PickedLine } from './lines';
import { momentsFor } from './moments';
import { renderScreen, type RenderCtx } from './render';
import { DEFAULT_SETTINGS, parseSettings, SETTINGS_KEY, type HostSettings } from './settings';
import { stageScale, STAGE_H, STAGE_W } from './stage';
import './show.css';

type Role = 'host' | 'watch';
const ROOM_KEY = 'ceist.host.room';

export function startShow(role: Role, root: HTMLElement) {
  const stage = document.createElement('div');
  stage.className = 'stage';
  root.replaceChildren(stage);
  const fit = () => {
    const s = stageScale(innerWidth, innerHeight);
    stage.style.transform = `translate(${(innerWidth - STAGE_W * s) / 2}px, ${(innerHeight - STAGE_H * s) / 2}px) scale(${s})`;
  };
  addEventListener('resize', fit);
  fit();

  const settings: HostSettings = role === 'host' ? parseSettings(localStorage.getItem(SETTINGS_KEY)) : { ...DEFAULT_SETTINGS };
  const audio = new ShowAudio();
  const applyAudio = () => Object.assign(audio, { volume: settings.volume, sfxOn: settings.sfx, voiceOn: settings.voice });
  applyAudio();

  // Ticket D's manifest, bundled at build time; with no script yet the host just poses.
  const scripts = import.meta.glob('../../content/host/script.json', { eager: true, import: 'default' });
  const picker = new LinePicker(normaliseScript(Object.values(scripts)[0] ?? null));

  let state: StateMsg | null = null;
  let offset = 0; // server clock - local clock
  let line: { text: string; pose: Pose } | null = null;
  let pose: Pose = 'intro';
  let lineTimer = 0;
  let idleTimer = 0;
  let buzzing: string[] = [];
  let settingsOpen = false;
  let offline = true;
  let lastKey = '';
  let lastTickSec = -1;
  let ws: WebSocket | null = null;
  let room: CreateRoomResponse | null = null;
  const serverNow = () => Date.now() + offset;

  const draw = () => {
    const s = state ?? ({ type: 'state', phase: 'lobby', round: null, players: [], code: room?.code } as StateMsg);
    const ctx: RenderCtx = {
      role, now: serverNow(), line, pose, buzzing, settings, settingsOpen, offline: offline && !!state,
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
    line = { text: l.text, pose: p };
    if (settings.voice) audio.say(l.audio);
    clearTimeout(lineTimer);
    lineTimer = window.setTimeout(() => {
      line = null;
      draw();
    }, Math.max(2500, l.durationMs + 1500));
  };

  const armIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (state?.phase === 'lobby' && !line) {
        speak(picker.pick('idle', { pubMode: settings.pubMode, vars: {} }), 'idle');
        draw();
      }
      armIdle();
    }, 30_000);
  };

  const onState = (next: StateMsg) => {
    if (next.now) offset = next.now - Date.now();
    if (next.phase === 'lobby' && state && state.phase === 'over') picker.reset();
    for (const m of momentsFor(state, next)) {
      if (m.sfx) audio.sfx(m.sfx);
      if (m.line) speak(picker.pick(m.line.kind, { pubMode: settings.pubMode, round: m.line.round, vars: m.line.vars }), m.pose ?? 'idle');
      else if (m.pose) {
        pose = m.pose;
        if (line) line.pose = m.pose;
      }
    }
    if (next.code && room && next.code !== room.code) room = { ...room, code: next.code };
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
    for (const el of stage.querySelectorAll<HTMLElement>('.timer[data-deadline]')) {
      const left = Math.max(0, Number(el.dataset.deadline) - now);
      const sec = Math.ceil(left / 1000);
      el.textContent = String(sec);
      el.classList.toggle('hurry', sec <= 5);
      if (el === stage.querySelector('.timer') && sec !== lastTickSec && state?.phase === 'question') {
        if (lastTickSec !== -1 && (sec <= 5 || state.round?.kind === 'bomb')) audio.sfx(sec === 0 ? 'timeup' : 'tick');
        lastTickSec = sec;
      }
    }
    for (const el of stage.querySelectorAll<SVGCircleElement>('.ring-fg[data-deadline]')) {
      const f = Math.max(0, Math.min(1, (Number(el.dataset.deadline) - now) / Number(el.dataset.total)));
      el.style.strokeDashoffset = String(327 * (1 - f));
    }
    for (const el of stage.querySelectorAll<HTMLElement>('.value[data-max]')) {
      const { max, min, start, deadline } = el.dataset;
      const f = Math.min(1, Math.max(0, (now - Number(start)) / Math.max(1, Number(deadline) - Number(start))));
      el.textContent = String(Math.round(Number(max) - (Number(max) - Number(min)) * f));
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
  const sendSettings = () => send({ type: 'settings', pubMode: settings.pubMode, voice: settings.voice, rounds: settings.rounds });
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
        settings.sfx = !settings.sfx;
        return saveSettings();
      case 'pub':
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
      if (t.name === 'volume') settings.volume = Number(t.value);
      if (t.name === 'rounds') settings.rounds = Number(t.value);
      saveSettings();
    });
  }
  const preview = new URLSearchParams(location.search).get('preview');
  if (preview !== null) {
    // design preview: a fixed state, no room (see preview.ts)
    import('./preview').then(({ PREVIEWS }) => {
      const make = PREVIEWS[preview] ?? PREVIEWS.lobby;
      offline = false;
      room = { code: 'BHKQ', hostToken: '' };
      onState(make(Date.now()));
      if (new URLSearchParams(location.search).has('bubble')) {
        line = { text: 'Ceist! Ceist! Ceist! Good evening, and welcome to the only quiz in the country with a host this handsome.', pose };
        draw();
      }
    });
    return;
  }
  armIdle();
  draw();
  connect();
}
