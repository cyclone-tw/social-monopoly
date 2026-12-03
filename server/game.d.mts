// 前端（同一台裝置遊玩）直接使用這份遊戲規則；內部狀態對前端是不透明的物件。
import type { RoomState } from './room.mjs';

export type GameState = {
  revision: number; phase: string; turn: number; turnLimit: number; currentPlayer: number; mode: 'teacher' | 'self';
  deck: string; sessionId: string; startedAt: number; endReason: string | null;
  players: { id: string; name: string; position: number; score: number; stamps: string[] }[];
  events: Record<string, unknown>[];
  [key: string]: unknown;
};
export type Command = {
  actorId: string; hostId: string; expectedRevision: number; type: string;
  theme?: string; result?: string; option?: number; level?: string;
};
export const MODES: string[];
export const THINK_MS: { choice: number; report: number };
export const POINTS: Record<string, number>;
export function createGame(room: RoomState, cards: unknown[], random?: () => number,
  options?: { mode?: string; sessionId?: string; deck?: string; now?: number; turns?: number }): GameState;
export function gameCommand(state: GameState, command: Command, random?: () => number, now?: number): GameState;
export function publicGame(game: GameState, isHost?: boolean, now?: number): unknown;
