import type { CustomDeck, ImportIssue, ImportReport, TaskCard, ThemeId, CardType } from './types';
import { THEME_IDS } from './themes.config';

const ALLOWED_TYPES: CardType[] = ['open', 'choice', 'truefalse', 'picture', 'perform'];
const SCHEMA_VERSION_SUPPORTED = 2;

function issue(level: 'error' | 'warning', code: string, message: string, extra: Partial<ImportIssue> = {}): ImportIssue {
  return { code, level, message, ...extra };
}

/** 編輯器單卡即時驗證（§10 任務卡欄位規格），回傳欄位 → 錯誤訊息。 */
export function validateCardFields(card: Partial<TaskCard>): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!card.themeId || !THEME_IDS.includes(card.themeId)) errs.themeId = '請選擇學習主題。';
  if (!card.type || !ALLOWED_TYPES.includes(card.type)) errs.type = '請選擇題型。';
  if (!card.scenario || !card.scenario.trim()) errs.scenario = '情境需為 1～120 字。';
  else if (card.scenario.length > 120) errs.scenario = '情境需為 1～120 字。';
  if (!card.answerMode || !card.answerMode.trim()) errs.answerMode = '請填寫作答方式。';
  if (card.type && ['choice', 'truefalse', 'picture'].includes(card.type)) {
    if (!card.options || card.options.length < 2) errs.options = '此題型至少需要 2 個選項。';
  }
  if (card.options && card.options.length > 4) errs.options = '選項最多 4 個。';
  if (!card.correctCriteria || !card.correctCriteria.trim()) errs.correctCriteria = '請填寫正確條件。';
  else if (card.correctCriteria.length > 60) errs.correctCriteria = '正確條件需為 1～60 字。';
  if (!card.completionCriteria || !card.completionCriteria.trim()) errs.completionCriteria = '請填寫任務完成條件。';
  else if (card.completionCriteria.length > 60) errs.completionCriteria = '完成條件需為 1～60 字。';
  if (card.title && card.title.length > 16) errs.title = '任務名稱最多 16 字。';
  return errs;
}

/** 逐條驗證卷層級與每一張卡片，收集所有錯誤與警告，不在第一個錯誤就停止（§10 匯入流程）。 */
export function validateDeck(raw: unknown): ImportReport {
  const issues: ImportIssue[] = [];

  if (!raw || typeof raw !== 'object') {
    issues.push(issue('error', 'E00', '檔案無法解析為 JSON，請確認是由本系統匯出的檔案。'));
    return { ok: false, deck: null, accepted: 0, rejected: 0, issues };
  }
  const obj = raw as Record<string, unknown>;

  const deckKey = obj.deckKey;
  if (typeof deckKey !== 'string' || !/^custom:[A-Za-z0-9_\-.]+$/.test(deckKey)) {
    issues.push(issue('error', 'E01', '題庫代號格式錯誤（需為 custom:{slug}）。'));
  } else if (deckKey === 'A' || deckKey === 'B') {
    issues.push(issue('error', 'E02', '不可覆寫內建卷，請改為新增為新卷。'));
  }

  const schemaVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;
  if (schemaVersion > SCHEMA_VERSION_SUPPORTED) {
    issues.push(issue('error', 'E03', '此檔案由較新版本產生，請先更新系統。'));
  }

  const themes = (obj.themes || {}) as Record<string, { name?: string; short?: string }>;
  THEME_IDS.forEach((id) => {
    const t = themes[id];
    if (!t || typeof t.name !== 'string') {
      issues.push(issue('error', 'E04', `缺少主題 ${id} 的名稱設定。`, { field: 'themes' }));
    } else if (t.name.trim().length === 0 || t.name.length > 12) {
      issues.push(issue('error', 'E05', `主題 ${id} 的名稱需為 1～12 字。`, { field: 'themes' }));
    }
  });

  const cardsRaw = obj.cards;
  if (!Array.isArray(cardsRaw) || cardsRaw.length === 0) {
    issues.push(issue('error', 'E06', '題庫中沒有任何任務卡。'));
  }

  const cards: TaskCard[] = [];
  const seenIds = new Set<string>();
  const countsByTheme: Record<ThemeId, number> = { S1: 0, S2: 0, S3: 0, S4: 0, S5: 0 };
  const cardsArr = Array.isArray(cardsRaw) ? (cardsRaw as Record<string, unknown>[]) : [];

  cardsArr.forEach((c, idx) => {
    const n = idx + 1;
    const id = typeof c.id === 'string' && c.id ? c.id : `${deckKey}-C${n}`;
    if (seenIds.has(id)) {
      issues.push(issue('error', 'E07', `第 ${n} 張：編號 ${id} 重複。`, { cardIndex: idx, cardId: id }));
    }
    seenIds.add(id);

    const themeId = c.themeId as ThemeId;
    if (!THEME_IDS.includes(themeId)) {
      issues.push(issue('error', 'E08', `第 ${n} 張：主題 ${String(c.themeId)} 不存在。`, { cardIndex: idx, cardId: id, field: 'themeId' }));
    }

    const type = c.type as CardType;
    if (!ALLOWED_TYPES.includes(type)) {
      issues.push(issue('error', 'E09', `第 ${n} 張：題型 ${String(c.type)} 不支援。`, { cardIndex: idx, cardId: id, field: 'type' }));
    }

    const scenario = typeof c.scenario === 'string' ? c.scenario : '';
    if (!scenario.trim() || scenario.length > 120) {
      issues.push(issue('error', 'E10', `第 ${n} 張：情境需為 1～120 字。`, { cardIndex: idx, cardId: id, field: 'scenario' }));
    } else if (scenario.length > 60) {
      issues.push(issue('warning', 'W02', `第 ${n} 張：情境較長，投影時字級會自動縮小。`, { cardIndex: idx, cardId: id, field: 'scenario' }));
    }

    const options = Array.isArray(c.options) ? (c.options as string[]) : undefined;
    if (['choice', 'truefalse', 'picture'].includes(type) && (!options || options.length < 2)) {
      issues.push(issue('error', 'E11', `第 ${n} 張：此題型至少需要 2 個選項。`, { cardIndex: idx, cardId: id, field: 'options' }));
    }
    if (options && options.length > 4) {
      issues.push(issue('warning', 'W04', `第 ${n} 張：選項超過 4 個，卡片版面會較擁擠。`, { cardIndex: idx, cardId: id, field: 'options' }));
    }

    const correctCriteria = typeof c.correctCriteria === 'string' ? c.correctCriteria : '';
    const completionCriteria = typeof c.completionCriteria === 'string' ? c.completionCriteria : '';
    if (!correctCriteria.trim() || !completionCriteria.trim()) {
      issues.push(issue('error', 'E12', `第 ${n} 張：缺少正確條件或完成條件。`, { cardIndex: idx, cardId: id }));
    }

    const scaffolds = Array.isArray(c.scaffolds) ? (c.scaffolds as { level?: number; text?: string }[]) : [];
    const levels = scaffolds.map((s) => s.level);
    if (levels.some((l) => ![1, 2, 3].includes(l as number)) || new Set(levels).size !== levels.length) {
      issues.push(issue('error', 'E13', `第 ${n} 張：鷹架層級設定錯誤。`, { cardIndex: idx, cardId: id, field: 'scaffolds' }));
    }
    if (!scaffolds.some((s) => s.text && s.text.trim())) {
      issues.push(issue('warning', 'W03', `第 ${n} 張：沒有鷹架提示，答錯時無提示可用。`, { cardIndex: idx, cardId: id }));
    }

    const images = Array.isArray(c.images) ? (c.images as string[]) : undefined;
    if (type === 'picture' && options && images && images.length !== options.length) {
      issues.push(issue('error', 'E14', `第 ${n} 張：圖片數量與選項數量不一致。`, { cardIndex: idx, cardId: id, field: 'images' }));
    }
    (images || []).forEach((img) => {
      if (typeof img === 'string' && img.startsWith('data:') && img.length > 200 * 1024 * 1.37) {
        issues.push(issue('error', 'E15', `第 ${n} 張：圖片過大或格式不支援。`, { cardIndex: idx, cardId: id, field: 'images' }));
      }
    });

    const optionCount = options?.length || (type === 'truefalse' ? 2 : 0);
    const rawCheck = c.check as { mode?: unknown; accept?: unknown; why?: unknown } | undefined;
    let check: TaskCard['check'];
    if (rawCheck !== undefined) {
      const accept = Array.isArray(rawCheck?.accept) ? rawCheck.accept : [];
      const valid = rawCheck?.mode === 'auto' && accept.length > 0 && accept.length < optionCount
        && accept.every((i) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < optionCount)
        && new Set(accept).size === accept.length;
      if (!valid) {
        issues.push(issue('warning', 'W05', `第 ${n} 張：自動判定的正解設定不完整，自主練習時改走引導流程。`, { cardIndex: idx, cardId: id, field: 'check' }));
      } else {
        const rawWrong = (rawCheck as { wrong?: unknown }).wrong;
        const wrong = rawWrong && typeof rawWrong === 'object' && !Array.isArray(rawWrong)
          ? Object.fromEntries(Object.entries(rawWrong as Record<string, unknown>)
            .filter(([k, v]) => /^\d$/.test(k) && Number(k) < optionCount && typeof v === 'string')
            .map(([k, v]) => [k, (v as string).slice(0, 120)]))
          : undefined;
        check = { mode: 'auto', accept: accept as number[], why: typeof rawCheck.why === 'string' ? rawCheck.why.slice(0, 120) : '', ...(wrong ? { wrong } : {}) };
      }
    }

    const hasBlockingError = issues.some((i) => i.level === 'error' && i.cardIndex === idx);
    if (!hasBlockingError && THEME_IDS.includes(themeId)) {
      countsByTheme[themeId]++;
      cards.push({
        id,
        deck: deckKey as `custom:${string}`,
        themeId,
        title: typeof c.title === 'string' ? c.title : undefined,
        scenario,
        type,
        answerMode: typeof c.answerMode === 'string' ? c.answerMode : '',
        options,
        images,
        correctCriteria,
        completionCriteria,
        scaffolds: scaffolds
          .filter((s) => s.level && s.text)
          .map((s) => ({ level: s.level as 1 | 2 | 3, text: s.text!, reduceOptionsTo: (s as { reduceOptionsTo?: number }).reduceOptionsTo })),
        check,
        image: typeof c.image === 'string' && /^(\/scenes\/[\w.-]+\.(?:webp|png|jpe?g)|https:\/\/[^\s"'<>]+)$/.test(c.image) && c.image.length <= 300 ? c.image : undefined,
        note: typeof c.note === 'string' ? c.note : undefined,
      });
    }
  });

  THEME_IDS.forEach((id) => {
    if (countsByTheme[id] > 0 && countsByTheme[id] < 5) {
      issues.push(issue('warning', 'W01', `主題 ${id} 只有 ${countsByTheme[id]} 張，遊戲中必定重複。`, { field: 'themes' }));
    }
  });

  const hasError = issues.some((i) => i.level === 'error');
  const rejectedIds = new Set(issues.filter((i) => i.level === 'error' && i.cardIndex != null).map((i) => i.cardIndex));

  const deck: CustomDeck | null =
    typeof deckKey === 'string' && deckKey.startsWith('custom:')
      ? {
          deckKey: deckKey as `custom:${string}`,
          title: typeof obj.title === 'string' ? obj.title : deckKey,
          author: typeof obj.author === 'string' ? obj.author : undefined,
          schemaVersion: SCHEMA_VERSION_SUPPORTED,
          themes: THEME_IDS.reduce((acc, id) => {
            const t = themes[id];
            acc[id] = { name: t?.name || id, short: t?.short || t?.name || id };
            return acc;
          }, {} as CustomDeck['themes']),
          cards,
          createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }
      : null;

  return {
    ok: !hasError,
    deck,
    accepted: cards.length,
    rejected: rejectedIds.size,
    issues,
  };
}
