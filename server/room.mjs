// 純房間狀態機；傳輸與永久儲存由服務層負責。
export const DEFAULT_PLAYER_LIMIT = 10;
const MAX_CONFIGURABLE_PLAYERS = 50;

export class RoomError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export function createRoom({ hostId, playerLimit = DEFAULT_PLAYER_LIMIT, now = Date.now() }) {
  if (typeof hostId !== 'string' || !hostId) throw new RoomError('invalid_host');
  if (!Number.isInteger(playerLimit) || playerLimit < 1 || playerLimit > MAX_CONFIGURABLE_PLAYERS) throw new RoomError('invalid_limit');
  return { hostId, playerLimit, players: [], status: 'waiting', revision: 0, createdAt: now };
}

export function joinRoom(room, { playerId, name }) {
  if (typeof playerId !== 'string' || !playerId) throw new RoomError('invalid_player');
  const existing = room.players.find((player) => player.id === playerId);
  if (existing) return room;
  if (room.status !== 'waiting') throw new RoomError('game_started');
  const trimmed = typeof name === 'string' ? name.trim().normalize('NFC') : '';
  if (!trimmed || Array.from(trimmed).length > 8 || /[\p{Cc}\p{Cf}]/u.test(trimmed)) throw new RoomError('invalid_name');
  if (room.roster && !room.roster.includes(trimmed)) throw new RoomError('not_in_roster');
  if (room.players.length >= room.playerLimit) throw new RoomError('room_full');
  if (room.players.some((player) => player.name === trimmed)) throw new RoomError('duplicate_name');
  return { ...room, revision: room.revision + 1, players: [...room.players, { id: playerId, name: trimmed }] };
}

export function startRoom(room, actorId) {
  if (actorId !== room.hostId) throw new RoomError('host_only');
  if (room.status !== 'waiting') throw new RoomError('game_started');
  if (!room.players.length) throw new RoomError('empty_room');
  return { ...room, revision: room.revision + 1, status: 'playing' };
}

export function removePlayer(room, token, index) {
  if (room.hostId !== token) throw new RoomError('host_only');
  if (room.status !== 'waiting') throw new RoomError('game_started');
  if (!Number.isInteger(index) || !room.players[index]) throw new RoomError('invalid_player');
  return { ...room, revision: room.revision + 1, players: room.players.filter((_, i) => index !== i) };
}

/** 教師試算表的學生名單；設定後只能用名單上的代號加入。null 表示自由填寫代號。 */
export function setRoster(room, actorId, roster) {
  if (actorId !== room.hostId) throw new RoomError('host_only');
  if (room.status !== 'waiting') throw new RoomError('game_started');
  if (roster !== null && (!Array.isArray(roster) || !roster.length)) throw new RoomError('invalid_roster');
  return { ...room, revision: room.revision + 1, roster };
}

/** 加入頁可點選的代號：名單中還沒有人用的。 */
export function openSeats(room) {
  if (!room.roster) return null;
  const taken = new Set(room.players.map((player) => player.name));
  return room.roster.filter((name) => !taken.has(name));
}

export function publicRoom(room) {
  return {
    playerLimit: room.playerLimit, players: room.players.map(({ name }) => ({ name })), status: room.status, revision: room.revision,
    roster: room.roster ?? null,
  };
}
