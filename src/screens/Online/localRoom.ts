// 同一台裝置輪流玩：直接在瀏覽器裡跑跨裝置房間的同一套規則（server/room.mjs、server/game.mjs），
// 不連伺服器。所有玩家輪流用這台作答；教師帶領模式時，老師也在這台判定。
import { createRoom, joinRoom, startRoom } from '../../../server/room.mjs';
import { createGame, gameCommand, publicGame } from '../../../server/game.mjs';
import type { GameState } from '../../../server/game.mjs';
import type { LearningEvent, Mode, OnlineGame, Records, Snapshot } from './roomClient';
import type { DeckKey, ThemeId } from '../../domain/types';
import { petFor } from '../../domain/pets.ts';

const STORAGE_KEY = 'social-monopoly.local-game.v1';
const HOST = 'local-teacher';
// 這些指令只有老師能下；其餘由輪到的玩家下。
const HOST_COMMANDS = new Set(['judge', 'observe', 'skip', 'finish']);

export type LocalPlayer = { name: string; avatarId: string };
export type ThemeNames = Record<ThemeId, { name: string; short: string }>;
export type LocalGame = {
  v: 1;
  deckKey: DeckKey;
  deckTitle: string;
  themeNames?: ThemeNames;
  players: LocalPlayer[];
  game: GameState;
  log: LearningEvent[];
  savedAt: number;
};

export function startLocalGame({ players, deckKey, deckTitle, themeNames, mode, cards, turns, now = Date.now() }: {
  players: LocalPlayer[]; deckKey: DeckKey; deckTitle: string; themeNames?: ThemeNames; mode: Mode; cards: unknown[]; turns?: number; now?: number;
}): LocalGame {
  let room = createRoom({ hostId: HOST, playerLimit: players.length });
  players.forEach((player, i) => { room = joinRoom(room, { playerId: 'p' + i, name: player.name, pet: petFor(player.avatarId) }); });
  room = startRoom(room, HOST);
  const sessionId = 'LOCAL-' + now.toString(36).toUpperCase();
  const game = createGame(room, cards, Math.random, { mode, sessionId, deck: deckKey, now, turns });
  return { v: 1, deckKey, deckTitle, themeNames, players, game, log: [], savedAt: now };
}

/** 執行一個指令；不合規則時丟出帶 code 的錯誤（同跨裝置房間）。 */
export function localCommand(saved: LocalGame, type: string, fields: Record<string, unknown> = {}, now = Date.now()): LocalGame {
  const game = saved.game;
  const actorId = HOST_COMMANDS.has(type) ? HOST : game.players[game.currentPlayer].id;
  const next = gameCommand(game, { ...fields, type, actorId, hostId: HOST, expectedRevision: game.revision }, Math.random, now);
  const events = next.events as unknown as LearningEvent[];
  next.events = [];
  return { ...saved, game: next, log: events.length ? [...saved.log, ...events] : saved.log, savedAt: now };
}

/** 畫面用的快照。題目的參考答案不放進來：同一個螢幕學生也看得到。 */
export function localSnapshot(saved: LocalGame, now = Date.now()): Snapshot {
  const { game } = saved;
  return {
    room: { playerLimit: game.players.length, players: game.players.map(({ name }) => ({ name, online: true })), revision: 0, roster: null },
    game: publicGame(game, false, now) as OnlineGame,
    isHost: game.mode === 'teacher',
    hostOnline: true,
    playerIndex: -1,
    local: true,
  };
}

export function localRecords(saved: LocalGame): Records {
  return {
    sessionId: saved.game.sessionId,
    events: saved.log,
    central: { configured: false, target: null, sent: 0, pending: 0, waiting: 0 },
  };
}

export function loadLocalGame(): LocalGame | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as LocalGame | null;
    return value?.v === 1 && value.game?.players?.length ? value : null;
  } catch { return null; }
}

export function saveLocalGame(saved: LocalGame | null) {
  try {
    if (saved) localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    else localStorage.removeItem(STORAGE_KEY);
  } catch { /* 存不下時這局仍可繼續，只是重新整理後無法接續。 */ }
}
