import type { ThemeId, TaskCard } from './types';
import { THEME_IDS } from './themes.config';

export function shuffle<T>(a: T[]): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}

export function makePiles(cards: TaskCard[]): Record<ThemeId, string[]> {
  const d = {} as Record<ThemeId, string[]>;
  THEME_IDS.forEach((id) => {
    d[id] = shuffle(cards.filter((c) => c.themeId === id).map((c) => c.id));
  });
  return d;
}

/**
 * 從牌堆頂抽一張卡；牌堆抽盡時自動重洗，並排除最近 3 張已出現的題卡。
 * 直接改動傳入的 piles / recent（呼叫端需自行複製狀態以維持不可變性慣例）。
 */
export function drawCard(
  cards: TaskCard[],
  themeId: ThemeId,
  piles: Record<ThemeId, string[]>,
  recent: Record<ThemeId, string[]>,
): TaskCard {
  if (!piles[themeId] || !piles[themeId].length) {
    const recentIds = (recent[themeId] || []).slice(-3);
    const pool = cards.filter((c) => c.themeId === themeId).map((c) => c.id);
    piles[themeId] = shuffle(pool.filter((id) => !recentIds.includes(id))).concat(
      shuffle(pool.filter((id) => recentIds.includes(id))),
    );
  }
  const id = piles[themeId].shift()!;
  recent[themeId] = [...(recent[themeId] || []), id].slice(-3);
  return cards.find((c) => c.id === id)!;
}
