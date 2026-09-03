import type { DeckKey, TaskCard, ThemeId } from './types';
import { builtinCards, isBuiltinDeck, BUILTIN_DECK_META } from '../data/builtinDecks';
import { loadCustomDecks, saveCustomDeck, newDeckKey } from '../repositories/decksRepo';
import { checkDeckHealth } from './health';
import { SLOTS } from './themes.config';

export interface DeckSummary {
  key: DeckKey;
  title: string;
  editable: boolean;
  cardCount: number;
  playable: boolean;
}

export function getDeckCards(key: DeckKey): TaskCard[] {
  if (isBuiltinDeck(key)) return builtinCards(key);
  return loadCustomDecks()[key]?.cards || [];
}

export function getDeckTitle(key: DeckKey): string {
  if (isBuiltinDeck(key)) return BUILTIN_DECK_META[key].title;
  return loadCustomDecks()[key]?.title || key;
}

export function getThemeNamesForDeck(key: DeckKey): Record<ThemeId, { name: string; short: string }> {
  if (isBuiltinDeck(key)) {
    const out = {} as Record<ThemeId, { name: string; short: string }>;
    SLOTS.forEach((s) => (out[s.id] = { name: key === 'B' ? s.b : s.a, short: s.short }));
    return out;
  }
  const deck = loadCustomDecks()[key];
  if (deck) return deck.themes;
  const out = {} as Record<ThemeId, { name: string; short: string }>;
  SLOTS.forEach((s) => (out[s.id] = { name: s.a, short: s.short }));
  return out;
}

/** 將任一卷（含內建卷）整卷複製為新的自訂卷，供教師「複製後修改」。 */
export function duplicateDeckAsCustom(sourceKey: DeckKey, title: string) {
  const cards = getDeckCards(sourceKey);
  const themeNames = getThemeNamesForDeck(sourceKey);
  const deckKey = newDeckKey(title);
  const now = new Date().toISOString();
  const deck = {
    deckKey,
    title: title.trim() || `${sourceKey}（複製）`,
    schemaVersion: 2,
    themes: themeNames,
    cards: cards.map((c) => ({ ...c, id: `${deckKey}-${c.id}`, deck: deckKey })),
    createdAt: now,
    updatedAt: now,
  };
  saveCustomDeck(deck);
  return deck;
}

export function listAllDecks(): DeckSummary[] {
  const builtin: DeckSummary[] = (['A', 'B'] as const).map((k) => {
    const cards = builtinCards(k);
    return {
      key: k,
      title: BUILTIN_DECK_META[k].title,
      editable: false,
      cardCount: cards.length,
      playable: checkDeckHealth(k, cards).playable,
    };
  });
  const customs = loadCustomDecks();
  const custom: DeckSummary[] = Object.values(customs).map((d) => ({
    key: d.deckKey,
    title: d.title,
    editable: true,
    cardCount: d.cards.length,
    playable: checkDeckHealth(d.deckKey, d.cards).playable,
  }));
  return [...builtin, ...custom];
}
