import { createRoom, joinRoom, removePlayer, startRoom, publicRoom, RoomError } from './room.mjs';
import { createGame, gameCommand, publicGame } from './game.mjs';
import deckA from '../src/data/deckA.json';
import deckB from '../src/data/deckB.json';

const protocol = 'social-room.v1';
const lifetime = 24 * 60 * 60 * 1000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const reply = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
const failure = (error, status) => reply({ error }, status);
const token = () => crypto.randomUUID();
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (n) => alphabet[n % 32]).join('');

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method === 'GET' && url.pathname === '/api/health') return reply({ ok: true, version: 1 });
    if (request.headers.has('Origin') && request.headers.get('Origin') !== url.origin) {
      return failure('invalid_origin', 403);
    }
    const create = request.method === 'POST' && url.pathname === '/api/rooms';
    const match = url.pathname.match(/^\/api\/rooms\/([A-HJ-NP-Z2-9]{9})\/(join|start|remove|command|state|live|stats)$/);
    if (!create && !match) return failure('not_found', 404);
    const action = create ? 'create' : match[2];
    const read = action === 'live' || action === 'stats';
    if (request.method !== (read ? 'GET' : 'POST')) return failure('method', 405);
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    if (!(await env.ROOM_RATE.limit({ key: ip })).success) return failure('rate_limited', 429);
    if (!read && Number(request.headers.get('Content-Length')) > 2048) return failure('request_too_large', 413);

    for (let attempt = 0; attempt < (create ? 3 : 1); attempt++) {
      const roomCode = create ? code() : match[1];
      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomCode));
      const response = await stub.fetch(new Request(`https://room/${action}`, request));
      if (!create || !response.ok && response.status !== 409) return response;
      if (response.ok) return reply({ ...(await response.json()), roomCode }, 201);
    }
    return failure('internal_error', 500);
  },
};

const roleOf = ({ room }, key) => {
  if (!key || typeof key !== 'string') return null;
  if (key === room.hostId) return { isHost: true, playerIndex: -1 };
  const playerIndex = room.players.findIndex((p) => p.id === key);
  return playerIndex < 0 ? null : { isHost: false, playerIndex };
};

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return {};
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2048) {
      await reader.cancel();
      throw new RoomError('request_too_large');
    }
    text += decoder.decode(value, { stream: true });
  }
  const body = JSON.parse(text + decoder.decode());
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new RoomError('invalid_json');
  return body;
}

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  sockets() {
    return this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  snapshot(saved, role, sockets = this.sockets()) {
    const { room, game } = saved;
    const connected = new Set(sockets.map((ws) => ws.deserializeAttachment()));
    const visible = publicRoom(room);
    visible.players = visible.players.map((player, i) => ({ ...player, online: connected.has(room.players[i].id) }));
    return {
      room: visible,
      game: game && publicGame(game, role.isHost),
      hostOnline: connected.has(room.hostId),
      ...role,
    };
  }

  broadcast(saved, sockets = this.sockets()) {
    for (const ws of sockets) {
      const role = roleOf(saved, ws.deserializeAttachment());
      try {
        if (!role) ws.close(4003, 'seat-removed');
        else ws.send(JSON.stringify(this.snapshot(saved, role, sockets)));
      } catch {
        // A connection can close while sending a room update.
      }
    }
  }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    let body = {};
    if (request.method === 'POST') {
      try { body = await readBody(request); } catch (error) {
        return error.code === 'request_too_large' ? failure(error.code, 413) : failure('invalid_json', 400);
      }
    }
    return this.ctx.blockConcurrencyWhile(async () => {
      try { return await this.handle(request, action, body); } catch (error) {
        if (error instanceof RoomError) {
          const status = { already_exists: 409, stale_revision: 409, host_only: 403, not_your_turn: 403 };
          return failure(error.code, status[error.code] || 400);
        }
        console.error('room_operation_failed', action);
        return failure('internal_error', 500);
      }
    });
  }

  async handle(request, action, body) {
    let saved = await this.ctx.storage.get('room');
    if (action === 'create') {
      if (saved) throw new RoomError('already_exists');
      const hostToken = token();
      const room = createRoom({ hostId: hostToken, playerLimit: Number(this.env.PLAYER_LIMIT ?? 10) });
      saved = { room, game: null };
      await this.ctx.storage.put('room', saved);
      await this.ctx.storage.setAlarm(Date.now() + lifetime);
      return reply({ token: hostToken });
    }
    if (!saved) return failure('room_not_found', 404);

    if (action === 'join') {
      const playerToken = token();
      saved.room = joinRoom(saved.room, { playerId: playerToken, name: body.name });
      await this.ctx.storage.put('room', saved);
      this.broadcast(saved);
      return reply({ token: playerToken }, 201);
    }
    if (action === 'live') return this.connect(request, saved);
    const key = action === 'stats' ? request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1] : body.token;
    const role = roleOf(saved, key);
    if (!role) return failure('unauthorized', 401);
    if (action === 'state') return reply(this.snapshot(saved, role));
    if (action === 'stats') {
      if (!role.isHost) return failure('host_only', 403);
      return reply({ seats: saved.room.players.length, online: this.snapshot(saved, role).room.players.filter((p) => p.online).length, turn: saved.game?.turn ?? 0 });
    }
    if (action === 'start') {
      if (body.deck !== 'A' && body.deck !== 'B') return failure('invalid_deck', 400);
      saved.room = startRoom(saved.room, key);
      saved.game = createGame(saved.room, body.deck === 'B' ? deckB : deckA);
      saved.game.deck = body.deck;
    } else if (action === 'remove') {
      if (body.revision !== saved.room.revision) throw new RoomError('stale_revision');
      saved.room = removePlayer(saved.room, key, body.index);
    } else if (action === 'command') {
      if (!saved.game) throw new RoomError('room_not_started');
      const { type, result, theme, option, revision: expectedRevision } = body;
      saved.game = gameCommand(saved.game, { actorId: key, hostId: saved.room.hostId, expectedRevision, type, result, theme, option });
    } else return failure('not_found', 404);
    await this.ctx.storage.put('room', saved);
    this.broadcast(saved);
    return reply(this.snapshot(saved, role));
  }

  connect(request, saved) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return failure('upgrade_required', 426);
    const offered = request.headers.get('Sec-WebSocket-Protocol')?.split(',').map((part) => part.trim()) || [];
    const key = offered.find((part) => part.startsWith('seat.'))?.slice(5);
    if (!offered.includes(protocol) || !roleOf(saved, key)) return failure('unauthorized', 401);
    const [client, server] = Object.values(new WebSocketPair());
    for (const ws of this.sockets()) {
      if (ws.deserializeAttachment() === key) ws.close(4001, 'seat-reconnected');
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(key);
    this.broadcast(saved);
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': protocol } });
  }

  webSocketMessage(ws) { ws.close(1008, 'read-only-stream'); }

  async webSocketClose(ws, closeCode) {
    try {
      if ([1005, 1006, 1015].includes(closeCode)) ws.close();
      else ws.close(closeCode);
    } finally {
      await this.broadcastPresence(ws);
    }
  }

  async webSocketError(ws) { await this.broadcastPresence(ws); }

  async broadcastPresence(ws) {
    await this.ctx.blockConcurrencyWhile(async () => {
      const saved = await this.ctx.storage.get('room');
      if (saved) this.broadcast(saved, this.sockets().filter((socket) => socket !== ws));
    });
  }

  async alarm() {
    for (const ws of this.sockets()) ws.close(4004, 'room-expired');
    await this.ctx.storage.deleteAll();
  }
}
