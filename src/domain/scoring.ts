import type { ScoringWeights } from './types';

export const DEFAULT_SCORING: ScoringWeights = {
  done: 10,
  hinted: 5,
  hintedByLevel: [8, 6, 4],
  useHintedByLevel: false,
  retry: 2,
  stamp: 5,
  passStart: 5,
};

/** 完成/提示後完成/再試一次 的基礎分數（不含印章獎勵）。level 為判定「提示後完成」時已使用到的鷹架層級。 */
export function baseScore(
  result: 'done' | 'hinted' | 'retry',
  weights: ScoringWeights,
  scaffoldLevelUsed: 0 | 1 | 2 | 3,
): number {
  if (result === 'done') return weights.done;
  if (result === 'retry') return weights.retry;
  // hinted
  if (weights.useHintedByLevel && weights.hintedByLevel && scaffoldLevelUsed >= 1) {
    return weights.hintedByLevel[Math.min(scaffoldLevelUsed, 3) - 1];
  }
  return weights.hinted;
}
