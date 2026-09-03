import type { CustomDeck, DeckKey } from '../domain/types';
import { LS_KEYS, safeRead, safeWrite } from './keys';

export function loadCustomDecks(): Record<string, CustomDeck> {
  return safeRead<Record<string, CustomDeck>>(LS_KEYS.decks) || {};
}

export function saveCustomDecks(decks: Record<string, CustomDeck>): boolean {
  return safeWrite(LS_KEYS.decks, decks);
}

export function saveCustomDeck(deck: CustomDeck): boolean {
  const all = loadCustomDecks();
  all[deck.deckKey] = deck;
  return saveCustomDecks(all);
}

export function deleteCustomDeck(deckKey: DeckKey): boolean {
  const all = loadCustomDecks();
  delete all[deckKey];
  return saveCustomDecks(all);
}

export function createEmptyDeck(title: string): CustomDeck {
  const now = new Date().toISOString();
  const deckKey = newDeckKey(title);
  const deck: CustomDeck = {
    deckKey,
    title: title.trim() || '未命名卷',
    schemaVersion: 2,
    themes: {
      S1: { name: '自我認識與自我表達', short: '自我認識' },
      S2: { name: '界線與自我保護', short: '界線保護' },
      S3: { name: '人際互動', short: '人際互動' },
      S4: { name: '規則與情境判斷', short: '情境判斷' },
      S5: { name: '合作與團隊技巧', short: '團隊合作' },
    },
    cards: [],
    createdAt: now,
    updatedAt: now,
  };
  saveCustomDeck(deck);
  return deck;
}

export function newDeckKey(slug: string): `custom:${string}` {
  const clean = slug.trim().replace(/\s+/g, '-').slice(0, 40) || Date.now().toString(36);
  let key = `custom:${clean}`;
  const existing = loadCustomDecks();
  let n = 2;
  while (existing[key]) {
    key = `custom:${clean}-${n}`;
    n++;
  }
  return key as `custom:${string}`;
}
