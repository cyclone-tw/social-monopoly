import { TILE_COUNT, START_TILE } from './board.geometry';

export interface MoveResult {
  to: number;
  path: number[];
  passedStart: boolean;
  lapGain: number;
}

export function move(from: number, steps: number): MoveResult {
  const path: number[] = [];
  for (let i = 1; i <= steps; i++) path.push((from + i) % TILE_COUNT);
  const to = path[path.length - 1];
  return {
    to,
    path,
    passedStart: path.includes(START_TILE),
    lapGain: from + steps >= TILE_COUNT ? 1 : 0,
  };
}
