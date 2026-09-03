import type { TaskCard, DeckKey } from '../domain/types';
import deckAJson from './deckA.json';
import deckBJson from './deckB.json';

export const BUILTIN_DECK_A = deckAJson as unknown as TaskCard[];
export const BUILTIN_DECK_B = deckBJson as unknown as TaskCard[];

export function builtinCards(deck: 'A' | 'B'): TaskCard[] {
  return deck === 'A' ? BUILTIN_DECK_A : BUILTIN_DECK_B;
}

export function isBuiltinDeck(key: DeckKey): key is 'A' | 'B' {
  return key === 'A' || key === 'B';
}

export const BUILTIN_DECK_META: Record<'A' | 'B', { title: string; author: string }> = {
  A: { title: 'A 卷 · 認知輕微缺損適用', author: '南投縣115年度特教教材教具比賽' },
  B: { title: 'B 卷 · 認知無缺損適用', author: '南投縣115年度特教教材教具比賽' },
};
