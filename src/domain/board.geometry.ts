import type { ThemeId, Tile } from './types';

export const TILE_COUNT = 28;
export const START_TILE = 0;
export const CHOICE_TILES = [7, 14, 21];
export const CORNER_TILES = [START_TILE, ...CHOICE_TILES];

export const isChoiceTile = (i: number) => CHOICE_TILES.includes(i);
export const isCornerTile = (i: number) => CORNER_TILES.includes(i);

// 8×8 CSS Grid 座標，index 0 起（右下角）順時針
export const GRID: [number, number][] = [
  [8, 8], [8, 7], [8, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1],
  [7, 1], [6, 1], [5, 1], [4, 1], [3, 1], [2, 1],
  [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7], [1, 8],
  [2, 8], [3, 8], [4, 8], [5, 8], [6, 8], [7, 8],
];

export function boardOf(layout: (ThemeId | null)[]): Tile[] {
  return layout.map((themeId, i) => ({
    index: i,
    kind: i === START_TILE ? 'start' : themeId === null ? 'choice' : 'theme',
    themeId: themeId ?? undefined,
    isStart: i === START_TILE,
    grid: { row: GRID[i][0], col: GRID[i][1] },
  }));
}
