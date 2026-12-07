import { createRoom, joinRoom, removePlayer, startRoom, publicRoom, setRoster, openSeats, takenPets, RoomError } from './room.mjs';
import { createGame, gameCommand, publicGame, MODES } from './game.mjs';
import { authRoute, teacherSession } from './auth.mjs';
export { Teacher } from './teacher.mjs';
import deckA from '../src/data/deckA.json';
import deckB from '../src/data/deckB.json';

const protocol = 'social-room.v1';
const lifetime = 24 * 60 * 60 * 1000;
const expiryGrace = 6 * 60 * 60 * 1000;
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
    if (url.pathname.startsWith('/api/auth/') || url.pathname.startsWith('/api/teacher')) {
      const ip = request.headers.get('CF-Connecting-IP') || 'local';
      if (!(await env.ROOM_RATE.limit({ key: ip })).success) return failure('rate_limited', 429);
      return authRoute(request, env, url);
    }
    const create = request.method === 'POST' && url.pathname === '/api/rooms';
    const match = url.pathname.match(/^\/api\/rooms\/([A-HJ-NP-Z2-9]{9})\/(join|start|remove|command|state|live|stats|records|sheet|roster)$/);
    if (!create && !match) return failure('not_found', 404);
    const action = create ? 'create' : match[2];
    const read = ['live', 'stats', 'records', 'roster'].includes(action);
    if (request.method !== (read ? 'GET' : 'POST')) return failure('method', 405);
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    if (!(await env.ROOM_RATE.limit({ key: ip })).success) return failure('rate_limited', 429);
    if (!read && Number(request.headers.get('Content-Length')) > 2048) return failure('request_too_large', 413);

    // 已用 Google 登入的老師開房：房間記下是哪位老師，紀錄寫進他的試算表。只由伺服器帶入，用戶端無法指定。
    const teacher = create ? (await teacherSession(request, env))?.sub : null;
    for (let attempt = 0; attempt < (create ? 3 : 1); attempt++) {
      const roomCode = create ? code() : match[1];
      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomCode));
      const internal = new URL(`https://room/${action}`);
      internal.searchParams.set('code', roomCode);
      if (teacher) internal.searchParams.set('teacher', teacher);
      const response = await stub.fetch(new Request(internal, request));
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
      // 只給教師：試算表連線狀態（不含網址與金鑰）。
      ...(role.isHost ? { sheet: saved.sheetStatus ?? null, linked: Boolean(saved.teacher) } : {}),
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
    const url = new URL(request.url);
    const action = url.pathname.slice(1);
    this.code = url.searchParams.get('code') || this.code;
    let body = {};
    if (request.method === 'POST') {
      try { body = await readBody(request); } catch (error) {
        return error.code === 'request_too_large' ? failure(error.code, 413) : failure('invalid_json', 400);
      }
    }
    // 讀老師的試算表可能要好幾秒，先在鎖外完成，避免整間房卡住。
    let sheetResult = null;
    if (action === 'sheet') sheetResult = await this.checkSheet(body);
    if (action === 'create') this.teacher = url.searchParams.get('teacher') || null;
    return this.ctx.blockConcurrencyWhile(async () => {
      try { return await this.handle(request, action, body, sheetResult); } catch (error) {
        if (error instanceof RoomError) {
          const status = { already_exists: 409, stale_revision: 409, pet_taken: 409, host_only: 403, not_your_turn: 403, not_in_roster: 403 };
          return failure(error.code, status[error.code] || 400);
        }
        console.error('room_operation_failed', action);
        return failure('internal_error', 500);
      }
    });
  }

  /** 驗證是教師後讀老師試算表的名單。回傳 { config }、{ clear } 或 { error }；不寫入任何狀態。 */
  async checkSheet(body) {
    const saved = await this.ctx.storage.get('room');
    if (!saved || roleOf(saved, body.token)?.isHost !== true) return { error: 'host_only' };
    if (!saved.teacher) return { error: 'not_logged_in' };
    if (body.clear === true) return { clear: true };
    try {
      const response = await this.teacherStub(saved.teacher).fetch('https://teacher/roster', { method: 'POST', body: '{}' });
      const data = await response.json();
      return response.ok ? { config: data } : { error: data.error || 'sheet_error' };
    } catch {
      return { error: 'sheet_error' };
    }
  }

  teacherStub(sub) {
    return this.env.TEACHERS.get(this.env.TEACHERS.idFromName('g:' + sub));
  }

  async handle(request, action, body, sheetResult) {
    let saved = await this.ctx.storage.get('room');
    if (action === 'create') {
      if (saved) throw new RoomError('already_exists');
      const hostToken = token();
      const room = createRoom({ hostId: hostToken, playerLimit: Number(this.env.PLAYER_LIMIT ?? 10) });
      saved = { room, game: null, code: this.code, expiresAt: Date.now() + lifetime, ...(this.teacher ? { teacher: this.teacher } : {}) };
      await this.ctx.storage.put('room', saved);
      await this.ctx.storage.setAlarm(Date.now() + lifetime);
      return reply({ token: hostToken });
    }
    if (!saved) return failure('room_not_found', 404);

    if (action === 'join') {
      const playerToken = token();
      saved.room = joinRoom(saved.room, { playerId: playerToken, name: body.name, pet: body.pet });
      await this.ctx.storage.put('room', saved);
      this.broadcast(saved);
      return reply({ token: playerToken }, 201);
    }
    if (action === 'live') return this.connect(request, saved);
    if (action === 'roster') {
      const waiting = saved.room.status === 'waiting';
      return reply({ roster: waiting ? openSeats(saved.room) : null, pets: waiting ? takenPets(saved.room) : [] });
    }
    const key = action === 'stats' || action === 'records' ? request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1] : body.token;
    const role = roleOf(saved, key);
    if (!role) return failure('unauthorized', 401);
    if (action === 'state') return reply(this.snapshot(saved, role));
    if (action === 'stats') {
      if (!role.isHost) return failure('host_only', 403);
      return reply({ seats: saved.room.players.length, online: this.snapshot(saved, role).room.players.filter((p) => p.online).length, turn: saved.game?.turn ?? 0 });
    }
    if (action === 'records') {
      if (!role.isHost) return failure('host_only', 403);
      const events = [...(await this.ctx.storage.list({ prefix: 'ev:' })).values()];
      return reply({ sessionId: saved.game?.sessionId ?? null, events, central: await this.centralStatus(saved) });
    }
    if (action === 'start') {
      if (body.deck !== 'A' && body.deck !== 'B') return failure('invalid_deck', 400);
      const mode = body.mode ?? 'self';
      if (!MODES.includes(mode)) return failure('invalid_mode', 400);
      saved.room = startRoom(saved.room, key);
      const now = Date.now();
      const sessionId = (saved.code || 'ROOM') + '-' + now.toString(36).toUpperCase();
      saved.game = createGame(saved.room, body.deck === 'B' ? deckB : deckA, Math.random, { mode, sessionId, deck: body.deck, now });
    } else if (action === 'sheet') {
      if (sheetResult.error === 'host_only') throw new RoomError('host_only');
      const at = new Date().toISOString();
      if (sheetResult.error) {
        // 連不上就不改目前設定，只回報原因；已連上的試算表照常寫入。
        saved.sheetStatus = { ...(saved.sheetStatus?.connected ? saved.sheetStatus : { connected: false }), error: sheetResult.error, at };
      } else if (sheetResult.clear) {
        // 這局不使用試算表：不讀名單、不寫紀錄（紀錄仍保存在房間 24 小時）。
        saved.detached = true;
        saved.sheetStatus = { connected: false, detached: true, error: null, at };
        if (saved.room.status === 'waiting' && saved.room.roster) saved.room = setRoster(saved.room, key, null);
      } else {
        const { config } = sheetResult;
        const reattach = saved.detached;
        delete saved.detached;
        const waiting = saved.room.status === 'waiting';
        if (waiting) saved.room = setRoster(saved.room, key, config.roster.length ? config.roster : null);
        saved.sheetStatus = {
          connected: true, title: config.title, rosterCount: config.roster.length, skipped: config.skipped,
          rosterApplied: waiting, error: config.error || null, at,
        };
        // 先前暫停寫入的這局紀錄，重新連上後一併補寫。
        if (reattach && saved.game) saved.outbox = [...(saved.outbox || []), ...(await this.ctx.storage.list({ prefix: 'ev:' })).values()];
      }
    } else if (action === 'remove') {
      if (body.revision !== saved.room.revision) throw new RoomError('stale_revision');
      saved.room = removePlayer(saved.room, key, body.index);
    } else if (action === 'command') {
      if (!saved.game) throw new RoomError('room_not_started');
      const { type, result, theme, option, level, revision: expectedRevision } = body;
      saved.game = gameCommand(saved.game, { actorId: key, hostId: saved.room.hostId, expectedRevision, type, result, theme, option, level });
    } else return failure('not_found', 404);
    const events = saved.game?.events ?? [];
    if (saved.game) saved.game.events = [];
    if (events.length) {
      // 房間先保存自己的副本（教師可當場查看、下載），再排入集中紀錄。
      await this.ctx.storage.put(Object.fromEntries(events.map((event) => ['ev:' + event.eventId, event])));
      if (this.destination(saved)) saved.outbox = [...(saved.outbox || []), ...events];
    }
    await this.ctx.storage.put('room', saved);
    if (saved.outbox?.length) await this.flushOutbox(saved);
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

  /** 紀錄要送去哪裡：開房的老師有用 Google 登入，就寫進他的試算表；否則只留在房間 24 小時。 */
  destination(saved) {
    return saved.teacher && !saved.detached ? { target: 'teacher' } : null;
  }

  ledger(saved) {
    return this.destination(saved) && this.teacherStub(saved.teacher);
  }

  // 交給紀錄佇列；失敗時保留在房間，稍後由鬧鐘重試，不阻擋遊戲。
  async flushOutbox(saved) {
    const batch = saved.outbox || [];
    const ledger = this.ledger(saved);
    if (!batch.length || !ledger) return;
    try {
      const response = await ledger.fetch('https://teacher/add', { method: 'POST', body: JSON.stringify({ events: batch }) });
      if (!response.ok) throw new Error('ledger_' + response.status);
      const result = await response.json().catch(() => ({}));
      saved.outbox = [];
      if (result.gone) {
        // 老師已解除與 Google 的連結：這局改為只保存在房間（24 小時），不再交給老師的佇列。
        saved.detached = true;
        saved.sheetStatus = { connected: false, detached: true, error: 'not_logged_in', at: new Date().toISOString() };
      }
      await this.ctx.storage.put('room', saved);
    } catch {
      console.error('ledger_handoff_failed', batch.length);
      // 房間到期前 30 秒後重試；已過期（寬限期內）則 5 分鐘後再試，避免鬧鐘立刻重響。
      const expiresAt = saved.expiresAt ?? Infinity;
      await this.ctx.storage.setAlarm(Date.now() < expiresAt ? Math.min(Date.now() + 30_000, expiresAt) : Date.now() + 5 * 60_000);
    }
  }

  async centralStatus(saved) {
    const dest = this.destination(saved);
    if (!dest) return { configured: false, target: null, sent: 0, pending: 0, waiting: 0 };
    const waiting = saved.outbox?.length || 0;
    try {
      const response = await this.ledger(saved).fetch('https://teacher/queue?session=' + encodeURIComponent(saved.game?.sessionId || ''));
      return { configured: true, target: dest.target, waiting, ...(await response.json()) };
    } catch {
      return { configured: true, target: dest.target, waiting, sent: null, pending: null };
    }
  }

  async alarm() {
    // 和指令處理共用同一把鎖：等老師佇列回應時，不讓這裡保存的舊狀態蓋掉同時送來的作答。
    await this.ctx.blockConcurrencyWhile(async () => {
      const saved = await this.ctx.storage.get('room');
      if (saved && Date.now() < (saved.expiresAt ?? 0)) {
        await this.flushOutbox(saved);
        if (!saved.outbox?.length) await this.ctx.storage.setAlarm(saved.expiresAt);
        return;
      }
      if (saved?.outbox?.length) {
        await this.flushOutbox(saved);
        // 到期時還交不出去：最多再保留 6 小時重試，不讓紀錄跟著房間一起刪掉。
        if (saved.outbox?.length && Date.now() < (saved.expiresAt ?? 0) + expiryGrace) {
          this.broadcast(saved);
          return;
        }
      }
      for (const ws of this.sockets()) ws.close(4004, 'room-expired');
      await this.ctx.storage.deleteAll();
    });
  }
}
