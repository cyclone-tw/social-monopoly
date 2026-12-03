import type { DeckKey, TaskCard, ThemeId } from './types';
import { builtinCards, BUILTIN_DECK_META } from '../data/builtinDecks';
import { checkDeckHealth } from './health';
import { SLOTS } from './themes.config';

// 同一台輪流玩只用內建示範卷，全部跟著網頁下載，不呼叫伺服器。
// 老師自己的題庫（GAS）與平台題庫之後另外接，規劃見 docs/plans/2026-12-03-question-bank.md。
export type BuiltinDeck = 'A' | 'B';

export interface DeckSummary {
  key: BuiltinDeck;
  title: string;
  playable: boolean;
}

export function getDeckCards(key: BuiltinDeck): TaskCard[] {
  return builtinCards(key);
}

export function getDeckTitle(key: BuiltinDeck): string {
  return BUILTIN_DECK_META[key].title;
}

export function getThemeNamesForDeck(key: BuiltinDeck): Record<ThemeId, { name: string; short: string }> {
  const out = {} as Record<ThemeId, { name: string; short: string }>;
  SLOTS.forEach((s) => (out[s.id] = { name: key === 'B' ? s.b : s.a, short: s.short }));
  return out;
}

export function listAllDecks(): DeckSummary[] {
  return (['A', 'B'] as const).map((k) => ({
    key: k,
    title: BUILTIN_DECK_META[k].title,
    playable: checkDeckHealth(k as DeckKey, builtinCards(k)).playable,
  }));
}
