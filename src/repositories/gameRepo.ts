import type { GameState } from '../domain/types';
import { LS_KEYS, safeRead, safeWrite, safeRemove } from './keys';

export function loadSession(): GameState | null {
  const s = safeRead<GameState>(LS_KEYS.session);
  return s && s.schemaVersion === 2 && s.phase !== 'GAME_OVER' ? s : null;
}

export function saveSession(state: GameState): boolean {
  return safeWrite(LS_KEYS.session, state);
}

export function clearSession() {
  safeRemove(LS_KEYS.session);
}
