import type { Player } from './types';
import { stampCount, doneCount } from './passport';

/** 排名優先序：印章數 → 分數 → 完成題數 → 最後得分時間較早 → 加入順序 */
export function ranked(players: Player[]): Player[] {
  return [...players].sort(
    (a, b) =>
      stampCount(b) - stampCount(a) ||
      b.score - a.score ||
      doneCount(b) - doneCount(a) ||
      (a.lastScoreAt || 0) - (b.lastScoreAt || 0) ||
      a.order - b.order,
  );
}
