// Ceist! Worker: /api/* goes to the Room Durable Objects, everything else is a static asset.
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type CreateRoomResponse } from '../src/shared/protocol';
import { KeyedLimiter } from './rate';
export { Room } from './room';

// Best effort (per isolate): 10 new rooms per client IP, refilling one every 30 s.
const roomCreation = new KeyedLimiter(10, 1 / 30);

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace;
  TIMING_SCALE?: string;
  /** Override the 2 h idle expiry (tests only). */
  ROOM_IDLE_MS?: string;
}

export function randomRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(bytes, (b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join('');
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const ip = request.headers.get('cf-connecting-ip') ?? 'local';
      if (!roomCreation.take(ip, Date.now())) return json({ error: 'rate_limited' }, 429);
      for (let i = 0; i < 8; i++) {
        const code = randomRoomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.fetch(`https://room/${code}/init`, { method: 'POST' });
        if (res.status === 200) {
          const { hostToken } = (await res.json()) as { hostToken: string };
          return json({ code, hostToken } satisfies CreateRoomResponse);
        }
      }
      return json({ error: 'no free room code' }, 503);
    }
    const info = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})$/);
    if (info && request.method === 'GET') {
      const c = info[1].toUpperCase();
      return env.ROOMS.get(env.ROOMS.idFromName(c)).fetch(`https://room/${c}/exists`);
    }
    const m = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})\/ws$/);
    if (m) {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1].toUpperCase()));
      return stub.fetch(request);
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not found' }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
