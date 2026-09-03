import type { DeckHealth, DeckKey, ImportIssue, TaskCard, ThemeId } from './types';
import { THEME_IDS } from './themes.config';

/** 題庫健康度檢查：於總覽頁與儲存卷別時執行（§10）。 */
export function checkDeckHealth(deckKey: DeckKey, cards: TaskCard[]): DeckHealth {
  const issues: ImportIssue[] = [];
  const countsByTheme = THEME_IDS.reduce((acc, id) => {
    acc[id] = cards.filter((c) => c.themeId === id).length;
    return acc;
  }, {} as Record<ThemeId, number>);

  THEME_IDS.forEach((id) => {
    const n = countsByTheme[id];
    if (n < 5) {
      issues.push({ level: 'error', code: 'H-COUNT', field: 'themes', message: `${id} 只有 ${n} 張，該主題最多會出現 5 格，遊戲中必定重複。` });
    } else if (n <= 7) {
      issues.push({ level: 'warning', code: 'H-COUNT', field: 'themes', message: `${id} 有 ${n} 張，建議補到 8 張以上以降低重複率。` });
    }
  });

  const counts = THEME_IDS.map((id) => countsByTheme[id]);
  if (Math.max(...counts) - Math.min(...counts) > 5) {
    issues.push({ level: 'warning', code: 'H-DIST', message: '各主題題數相差較多，建議補齊。' });
  }

  const noScaffold = cards.filter((c) => !c.scaffolds || c.scaffolds.every((s) => !s.text)).length;
  if (cards.length > 0 && noScaffold / cards.length > 0.2) {
    issues.push({ level: 'warning', code: 'H-SCAF', message: `有 ${noScaffold} 張卡片沒有鷹架提示，答錯時將無提示可用。` });
  }

  cards.forEach((c) => {
    if (c.scenario && c.scenario.length > 60) {
      issues.push({ level: 'warning', code: 'H-LEN', cardId: c.id, message: `「${c.id}」情境較長，投影時字級會自動縮小。` });
    }
    if (c.options && c.options.length > 4) {
      issues.push({ level: 'warning', code: 'H-OPT', cardId: c.id, message: `「${c.id}」選項超過 4 個，卡片版面會較擁擠。` });
    }
  });

  const totalImageBytes = cards.reduce(
    (sum, c) => sum + (c.images || []).reduce((s, i) => s + i.length, 0),
    0,
  );
  if (totalImageBytes > 2 * 1024 * 1024) {
    issues.push({ level: 'warning', code: 'H-IMG', message: `圖片已佔用約 ${(totalImageBytes / 1024 / 1024).toFixed(1)} MB，接近瀏覽器儲存上限。` });
  }

  const seenScenarios = new Map<string, number>();
  cards.forEach((c) => seenScenarios.set(c.scenario, (seenScenarios.get(c.scenario) || 0) + 1));
  const dupCount = [...seenScenarios.values()].filter((n) => n > 1).length;
  if (dupCount > 0) {
    issues.push({ level: 'warning', code: 'H-DUP', message: `有 ${dupCount} 組卡片情境完全相同。` });
  }

  return {
    deckKey,
    countsByTheme,
    playable: THEME_IDS.every((id) => countsByTheme[id] >= 5),
    issues,
  };
}
