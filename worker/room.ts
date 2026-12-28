// Room Durable Object: one per room code. (Scaffold stub; the engine lands next.)
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './index';

export class Room extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/init')) {
      if (await this.ctx.storage.get('hostToken')) return new Response('taken', { status: 409 });
      const hostToken = crypto.randomUUID();
      await this.ctx.storage.put('hostToken', hostToken);
      return Response.json({ hostToken });
    }
    if (request.headers.get('upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
}
