import type { GameConfig } from '../domain/types';
import { DEFAULT_SCORING } from '../domain/scoring';
import { LS_KEYS, safeRead, safeWrite } from './keys';

export function defaultGameConfig(): GameConfig {
  return {
    deck: 'A',
    playerCount: 4,
    endCondition: { type: 'allStamps', turnLimit: 16 },
    scoring: { ...DEFAULT_SCORING },
    scaffoldLevels: 3,
    soundOn: true,
    cardFontSize: 28,
    speechRate: 1.0,
    reduceMotion: 'system',
    historyKeep: 50,
  };
}

export function loadSettings(): GameConfig {
  const saved = safeRead<Partial<GameConfig>>(LS_KEYS.settings);
  return { ...defaultGameConfig(), ...(saved || {}) };
}

export function saveSettings(cfg: GameConfig): boolean {
  return safeWrite(LS_KEYS.settings, cfg);
}
