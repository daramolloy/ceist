// Development mock of the Ceist! room (ticket A): no Worker needed.
//   node scripts/mock-room.mjs            -> http://localhost:5300/host (Vite) with the mock API on 5301
// Env: MOCK_BOTS=3 (bot players that join and answer), MOCK_SPEED=1 (timing multiplier, 0.5 = twice as fast),
//      MOCK_WEB_PORT=5300, MOCK_API_PORT=5301, MOCK_NO_VITE=1 (API only).
// Speaks the protocol in src/shared/protocol.ts: POST /api/rooms, WebSocket /api/rooms/<CODE>/ws?role=...
// It runs a scripted game through every phase of all five rounds with questions from
// test/fixtures/questions.json; the real engine is ticket B's worker/engine.ts.
import { createServer as createHttp } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API_PORT = Number(process.env.MOCK_API_PORT ?? 5301);
const WEB_PORT = Number(process.env.MOCK_WEB_PORT ?? 5300);
const BOTS = Number(process.env.MOCK_BOTS ?? 3);
const SPEED = Number(process.env.MOCK_SPEED ?? 1);
const QUESTIONS = JSON.parse(readFileSync(new URL('../test/fixtures/questions.json', import.meta.url), 'utf8'));
const ROUND_ORDER = ['fastest', 'steal', 'bomb', 'countdown', 'final'];
const ROUND_NAMES = { fastest: 'Mear! Fastest Finger', steal: 'Robáil! Point Steal', bomb: 'An Buama! Pass the Bomb', countdown: 'Tic Toc! Countdown', final: 'An Pota! The Final' };
const BOT_PEOPLE = [['Aoife', 'hare'], ['Ciarán', 'fox'], ['Siobhán', 'puffin'], ['Pádraig', 'sheep'], ['Gráinne', 'seal'], ['Oisín', 'badger'], ['Méabh', 'heron']];
const ms = (n) => Math.round(n * SPEED);

// ---------------------------------------------------------------- minimal WebSocket (RFC 6455, text frames)
function wsAccept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const conn = { socket, onmessage: () => {}, onclose: () => {}, open: true };
  let buf = Buffer.alloc(0);
  socket.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 0x0f;
      const masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let payload = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) { const m = buf.subarray(off, off + 4); payload = Buffer.from(payload.map((b, i) => b ^ m[i % 4])); }
      buf = buf.subarray(need);
      if (op === 1) conn.onmessage(payload.toString('utf8'));
      else if (op === 8) { close(); return; }
      else if (op === 9) frame(10, payload);
    }
  });
  const frame = (op, data) => {
    if (!conn.open) return;
    const n = data.length;
    const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : (() => { const h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); return h; })();
    socket.write(Buffer.concat([head, data]));
  };
  const close = () => { if (!conn.open) return; frame(8, Buffer.alloc(0)); conn.open = false; socket.end(); conn.onclose(); };
  socket.on('close', () => { if (conn.open) { conn.open = false; conn.onclose(); } });
  socket.on('error', () => {});
  conn.send = (obj) => frame(1, Buffer.from(JSON.stringify(obj)));
  return conn;
}

// ---------------------------------------------------------------- the mock room
const rooms = new Map();
const code4 = () => Array.from(randomBytes(4), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 24]).join('');

function makeRoom() {
  let code;
  do code = code4(); while (rooms.has(code));
  const room = {
    code, hostToken: randomBytes(12).toString('hex'), conns: new Set(), players: [], settings: { pubMode: false, voice: true, level: 'adult' }, rounds: 5,
    phase: 'lobby', round: null, question: null, deadline: undefined, results: undefined, answers: new Map(), extra: {},
    steps: [], step: -1, timer: null, botTimers: [], qi: 0, botsAdded: false,
  };
  rooms.set(code, room);
  return room;
}

function view(room, forId) {
  const s = { type: 'state', phase: room.phase, round: room.round, players: room.players.map(({ id, name, avatar, score, connected }) => ({ id, name, avatar, score, connected })), now: Date.now(), code: room.code, settings: room.settings, ...room.extra };
  if (room.question) {
    const { id, category, difficulty, question, choices, answer } = room.question;
    s.question = { id, category, difficulty, question, choices };
    if (room.phase !== 'question') s.question.answer = answer;
  }
  if (room.deadline) s.deadline = room.deadline;
  if (room.results) s.results = room.results;
  if (room.phase === 'question') s.answered = [...room.answers.keys()];
  if (forId) s.you = { id: forId, choice: room.answers.get(forId)?.choice ?? null };
  if (room.pausedAt) s.paused = { since: room.pausedAt };
  return s;
}
const broadcast = (room) => { for (const c of room.conns) c.send(view(room, c.playerId)); };
const event = (room, msg) => { for (const c of room.conns) c.send(msg); };

function addBots(room) {
  if (room.botsAdded) return;
  room.botsAdded = true;
  BOT_PEOPLE.slice(0, BOTS).forEach(([name, avatar], i) =>
    setTimeout(() => { if (room.phase !== 'lobby' || room.players.length >= 8) return; room.players.push({ id: 'b' + i, name, avatar, score: 0, connected: true, bot: true }); broadcast(room); }, ms(400 + i * 500)),
  );
}

function nextQuestion(room) {
  const pool = QUESTIONS.filter((q) => room.settings.pubMode || q.tone === 'family');
  return pool[room.qi++ % pool.length];
}

function buildSteps(room) {
  const kinds = room.rounds >= 5 ? ROUND_ORDER : [...ROUND_ORDER.slice(0, Math.max(0, room.rounds - 1)), 'final'];
  const steps = [];
  kinds.forEach((kind, index) => {
    const qCount = kind === 'bomb' ? 1 : 2;
    const R = (questionNumber) => ({ index, kind, name: ROUND_NAMES[kind], total: kinds.length, questionNumber, questionCount: qCount });
    steps.push({ phase: 'intro', round: R(0), dur: 4500 });
    if (kind === 'bomb') {
      steps.push({ phase: 'question', round: R(1), dur: 9000, bomb: 0 }, { phase: 'pass', round: R(1), dur: 3500, bomb: 1 }, { phase: 'question', round: R(1), dur: 9000, bomb: 1 }, { phase: 'explode', round: R(1), dur: 4000 });
    } else {
      for (let q = 1; q <= qCount; q++) {
        steps.push({ phase: 'question', round: R(q), dur: kind === 'countdown' ? 12000 : 15000 });
        if (kind === 'steal') steps.push({ phase: 'steal', round: R(q), dur: 4000 });
        steps.push({ phase: 'reveal', round: R(q), dur: 5000 });
      }
    }
    // the last round: its scoreboard, then the end-of-game awards (three cards), then the winner
    if (kinds.length - 1 === index) {
      steps.push({ phase: 'scores', round: R(qCount), dur: 6000 });
      for (let a = 0; a < 3; a++) steps.push({ phase: 'awards', round: R(qCount), dur: 5000, award: a });
    }
    steps.push({ phase: kinds.length - 1 === index ? 'over' : 'scores', round: R(qCount), dur: kinds.length - 1 === index ? 0 : 6000 });
  });
  return steps;
}

function score(room) {
  const q = room.question;
  const r = room.round;
  const per = room.players.map((p) => {
    const a = room.answers.get(p.id);
    const correct = !!a && a.choice === q.answer;
    let delta = 0;
    const left = a ? Math.max(0, 1 - a.ms / ms(15000)) : 0;
    if (r.kind === 'fastest' && correct) delta = 500 + Math.round(500 * left);
    if (r.kind === 'steal' && correct) delta = 500;
    if (r.kind === 'countdown') delta = correct ? Math.round(100 + 900 * left) : a ? -250 : 0;
    return { playerId: p.id, choice: a ? a.choice : null, correct, delta, ms: a ? a.ms : null };
  });
  const results = { questionId: q.id, answer: q.answer, perPlayer: per };
  if (r.kind === 'final') {
    const winners = per.filter((x) => x.correct).map((x) => x.playerId);
    const amount = room.extra.pot ?? 2000;
    const share = winners.length ? Math.floor(amount / winners.length) : 0;
    results.pot = { amount, share, winners, rollover: winners.length ? 0 : amount };
    per.forEach((x) => (x.delta = x.correct ? share : 0));
  }
  if (room.stealResult) results.steal = room.stealResult;
  for (const x of per) room.players.find((p) => p.id === x.playerId).score += x.delta;
  return results;
}

function mockAwards(room) {
  const order = standings(room).map((s) => s.playerId);
  const last = order[order.length - 1];
  const [a, b] = order;
  return [{ id: 'spoon', playerId: last, value: 0 }, { id: 'robbed', playerId: b ?? a, value: 600, detail: 2 }, { id: 'fastest', playerId: a, value: 1840 }];
}

function standings(room) {
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  return sorted.map((p) => ({ playerId: p.id, score: p.score, rank: 1 + sorted.findIndex((q) => q.score === p.score) }));
}

/** Pause: the step timer and the bots stop; resume moves the deadline on by the paused time. */
function pause(room, on) {
  if (on === !!room.pausedAt || room.phase === 'lobby' || room.phase === 'over') return;
  const now = Date.now();
  if (on) {
    room.pausedAt = now;
    clearTimeout(room.timer);
    room.botTimers.forEach(clearTimeout);
    room.botTimers = [];
  } else {
    const by = now - room.pausedAt;
    room.pausedAt = 0;
    if (room.deadline) {
      room.deadline += by;
      if (room.extra.value) room.extra.value.startedAt += by;
      room.timer = setTimeout(() => enter(room, room.step + 1), Math.max(0, room.deadline - now));
    }
  }
  broadcast(room);
}

function enter(room, i) {
  room.pausedAt = 0;
  clearTimeout(room.timer);
  room.botTimers.forEach(clearTimeout);
  room.botTimers = [];
  room.step = i;
  const st = room.steps[i];
  if (!st) return;
  room.phase = st.phase;
  room.round = st.round;
  room.deadline = st.dur ? Date.now() + ms(st.dur) : undefined;
  room.extra = {};
  const people = room.players;
  switch (st.phase) {
    case 'intro':
      room.question = null; room.results = undefined; room.extra.pot = 0;
      break;
    case 'question': {
      room.question = nextQuestion(room);
      room.answers = new Map();
      room.results = undefined;
      room.stealResult = undefined;
      room.qStart = Date.now();
      if (st.round.kind === 'countdown') room.extra.value = { max: 1000, min: 100, startedAt: room.qStart };
      if (st.round.kind === 'final') room.extra.pot = 2000 + 1000 * st.round.questionNumber;
      if (st.round.kind === 'bomb') room.extra.bomb = { holderId: people[st.bomb % people.length]?.id, bombNumber: 1 };
      for (const p of people.filter((p) => p.bot)) {
        if (st.round.kind === 'bomb' && room.extra.bomb.holderId !== p.id) continue;
        room.botTimers.push(setTimeout(() => {
          if (room.phase !== 'question') return;
          event(room, { type: 'buzz', playerId: p.id });
          const right = Math.random() < 0.6;
          const choice = right ? room.question.answer : (room.question.answer + 1 + Math.floor(Math.random() * 3)) % 4;
          answer(room, p.id, choice);
        }, ms(1500 + Math.random() * 6000)));
      }
      break;
    }
    case 'steal': {
      const sorted = [...room.answers.entries()].filter(([, a]) => a.choice === room.question.answer).sort((a, b) => a[1].ms - b[1].ms);
      const stealer = sorted[0]?.[0] ?? people[0]?.id;
      room.extra.stealerId = stealer;
      const target = people.filter((p) => p.id !== stealer).sort((a, b) => b.score - a.score)[0];
      room.stealResult = { stealerId: stealer, targetId: target?.id ?? null, amount: 300 };
      break;
    }
    case 'pass':
      room.extra.bomb = { holderId: people[0]?.id, bombNumber: 1 };
      break;
    case 'reveal':
      room.results = score(room);
      if (room.stealResult?.targetId) {
        room.players.find((p) => p.id === room.stealResult.stealerId).score += 300;
        room.players.find((p) => p.id === room.stealResult.targetId).score -= 300;
      }
      break;
    case 'explode': {
      const victim = people[1 % Math.max(1, people.length)];
      if (victim) victim.score -= 500;
      room.results = { perPlayer: [], explosion: { playerId: victim?.id, delta: -500 } };
      room.question = null;
      break;
    }
    case 'scores':
    case 'over':
      room.question = null;
      room.results = { perPlayer: [], standings: standings(room) };
      if (st.phase === 'over' && room.awards) room.results.awards = room.awards;
      break;
    case 'awards':
      // a scripted set (the real engine picks them from the game: src/shared/awards.ts)
      room.question = null;
      if (st.award === 0) room.awards = mockAwards(room);
      room.results = { perPlayer: [], standings: standings(room), awards: room.awards };
      room.extra.award = st.award;
      break;
  }
  broadcast(room);
  if (room.deadline) room.timer = setTimeout(() => enter(room, room.step + 1), ms(st.dur));
}

function answer(room, playerId, choice) {
  if (room.phase !== 'question' || room.answers.has(playerId)) return;
  room.answers.set(playerId, { choice, ms: Date.now() - room.qStart });
  broadcast(room);
  const eligible = room.round.kind === 'bomb' ? 1 : room.players.filter((p) => p.connected).length;
  if (room.answers.size >= eligible) {
    clearTimeout(room.timer);
    room.timer = setTimeout(() => enter(room, room.step + 1), ms(800));
  }
}

function onClient(room, conn, raw) {
  let m;
  try { m = JSON.parse(raw); } catch { return conn.send({ type: 'error', code: 'bad_message', msg: 'not json' }); }
  const isHost = conn.role === 'host';
  if (['start', 'next', 'settings', 'pause'].includes(m.type) && !isHost) return conn.send({ type: 'error', code: 'not_host', msg: 'host only' });
  switch (m.type) {
    case 'ping':
      return conn.send({ type: 'pong', t: m.t, now: Date.now() });
    case 'settings':
      room.settings = { pubMode: !!m.pubMode, voice: !!m.voice, level: ['child', 'teen', 'adult'].includes(m.level) ? m.level : (room.settings.level ?? 'adult') };
      if (typeof m.rounds === 'number') room.rounds = Math.min(5, Math.max(1, m.rounds));
      return broadcast(room);
    case 'start':
      if (room.phase !== 'lobby' && room.phase !== 'over') return conn.send({ type: 'error', code: 'wrong_phase', msg: 'running' });
      if (room.players.length < 2) return conn.send({ type: 'error', code: 'not_enough_players', msg: 'need 2' });
      if (room.phase === 'over') room.players.forEach((p) => (p.score = 0));
      room.steps = buildSteps(room);
      return enter(room, 0);
    case 'pause':
      return pause(room, !!m.on);
    case 'next':
      if (room.phase === 'lobby' || room.phase === 'over' || room.pausedAt) return;
      return enter(room, room.step + 1);
    case 'join': {
      if (room.players.length >= 8) return conn.send({ type: 'error', code: 'room_full', msg: 'full' });
      const id = 'p' + randomBytes(3).toString('hex');
      const token = randomBytes(8).toString('hex');
      room.players.push({ id, name: String(m.name).slice(0, 16), avatar: String(m.avatar), score: 0, connected: true, token });
      conn.playerId = id;
      conn.send({ type: 'welcome', playerId: id, token, code: room.code, role: 'play' });
      return broadcast(room);
    }
    case 'rejoin': {
      const p = room.players.find((x) => x.id === m.playerId && x.token === m.token);
      if (!p) return conn.send({ type: 'error', code: 'bad_token', msg: 'unknown player' });
      p.connected = true;
      conn.playerId = p.id;
      conn.send({ type: 'welcome', playerId: p.id, token: p.token, code: room.code, role: 'play' });
      return broadcast(room);
    }
    case 'buzz':
      if (conn.playerId) event(room, { type: 'buzz', playerId: conn.playerId });
      return;
    case 'answer':
      if (room.pausedAt) return conn.send({ type: 'error', code: 'paused', msg: 'paused' });
      if (conn.playerId && room.question && m.questionId === room.question.id) answer(room, conn.playerId, m.choice);
      return;
    case 'steal':
    case 'pass':
      if (room.phase === 'steal' || room.phase === 'pass') enter(room, room.step + 1);
      return;
  }
}

const api = createHttp((req, res) => {
  if (req.method === 'POST' && req.url === '/api/rooms') {
    const room = makeRoom();
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ code: room.code, hostToken: room.hostToken }));
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end('{"error":"not found"}');
});
api.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/api\/rooms\/([A-Z]{4})\/ws$/);
  const room = m && rooms.get(m[1]);
  if (!room) { socket.end('HTTP/1.1 404 Not Found\r\n\r\n'); return; }
  const role = url.searchParams.get('role') ?? 'watch';
  if (role === 'host' && url.searchParams.get('hostToken') !== room.hostToken) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  const conn = wsAccept(req, socket);
  conn.role = role;
  room.conns.add(conn);
  conn.onmessage = (raw) => onClient(room, conn, raw);
  conn.onclose = () => {
    room.conns.delete(conn);
    const p = room.players.find((x) => x.id === conn.playerId);
    if (p) { p.connected = false; broadcast(room); }
  };
  conn.send(view(room));
  if (role === 'host') addBots(room);
});
api.listen(API_PORT, '127.0.0.1', () => console.log(`mock room API on http://127.0.0.1:${API_PORT}`));

if (!process.env.MOCK_NO_VITE) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: 'vite.config.ts',
    server: { port: WEB_PORT, strictPort: true, host: '127.0.0.1', proxy: { '/api': { target: `http://127.0.0.1:${API_PORT}`, ws: true, changeOrigin: false } } },
  });
  await vite.listen();
  console.log(`Ceist! host: http://localhost:${WEB_PORT}/host   watch: http://localhost:${WEB_PORT}/watch?code=<CODE>`);
}
