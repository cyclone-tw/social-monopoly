// 前端（同一台裝置遊玩）直接使用這份房間規則；型別只描述前端用到的部分。
export type RoomPlayer = { id: string; name: string; pet?: string };
export type RoomState = {
  hostId: string; playerLimit: number; players: RoomPlayer[]; status: 'waiting' | 'playing'; revision: number; createdAt: number;
  roster?: string[] | null;
};
export class RoomError extends Error { code: string; constructor(code: string); }
export const DEFAULT_PLAYER_LIMIT: number;
export function createRoom(options: { hostId: string; playerLimit?: number; now?: number }): RoomState;
export const PETS: string[];
export function joinRoom(room: RoomState, player: { playerId: string; name: string; pet?: string | null }): RoomState;
export function takenPets(room: RoomState): string[];
export function startRoom(room: RoomState, actorId: string): RoomState;
export function publicRoom(room: RoomState): { playerLimit: number; players: { name: string; pet?: string }[]; status: string; revision: number; roster: string[] | null };
