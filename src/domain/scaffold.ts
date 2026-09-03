import type { TaskCard, ScaffoldHint } from './types';
import { shuffle } from './deck';

export function hintAtLevel(card: TaskCard, level: 1 | 2 | 3): ScaffoldHint | undefined {
  return card.scaffolds.find((s) => s.level === level && s.text);
}

/** 評分為「再試一次」時，下一層鷹架層級（不超過遊戲設定的鷹架層數上限）。 */
export function nextScaffoldLevel(
  current: 0 | 1 | 2 | 3,
  maxLevels: 1 | 2 | 3,
): 0 | 1 | 2 | 3 {
  return current >= maxLevels ? current : ((current + 1) as 0 | 1 | 2 | 3);
}

/**
 * L2 縮減選項：保留指定數量的選項。由於題卡本身未標記「正確選項索引」（作答一律由教師
 * 目測評分，非系統自動判分），此處以隨機保留達成「縮減選擇難度」的教學效果。
 */
export function reduceOptions(options: string[], to: number): string[] {
  if (to >= options.length) return options;
  return shuffle(options).slice(0, Math.max(1, to));
}
