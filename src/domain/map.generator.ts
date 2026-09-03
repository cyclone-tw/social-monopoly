import type { ThemeId } from './types';
import { SLOTS } from './themes.config';
import { TILE_COUNT, isCornerTile } from './board.geometry';
import { shuffle } from './deck';

/**
 * 每局隨機地圖：24 格主題格分給 5 個主題，四個主題各 5 格、一個主題 4 格；
 * 「哪一個主題只有 4 格」每局隨機決定。四個角落固定（起點 + 3 個自主挑戰格）。
 */
export function generateMap(): (ThemeId | null)[] {
  const short = SLOTS[Math.floor(Math.random() * SLOTS.length)].id;
  const bag: ThemeId[] = [];
  SLOTS.forEach((s) => {
    for (let n = 0; n < (s.id === short ? 4 : 5); n++) bag.push(s.id);
  });
  const shuffled = shuffle(bag);
  return Array.from({ length: TILE_COUNT }, (_, i) =>
    isCornerTile(i) ? null : shuffled.pop()!,
  );
}
