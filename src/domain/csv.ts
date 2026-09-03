import type { CardType, TaskCard } from './types';

const CSV_HEADERS = [
  '編號', '主題', '任務名稱', '情境', '題型', '作答方式', '選項',
  '正確條件', '完成條件', '提示L1', '提示L2', 'L2選項數', '提示L3', '備註',
];

const TYPE_LABEL: Record<CardType, string> = {
  open: '問答題', choice: '選擇題', truefalse: '是非題', picture: '圖卡選擇', perform: '實際演練',
};
const TYPE_BY_LABEL: Record<string, CardType> = Object.fromEntries(
  Object.entries(TYPE_LABEL).map(([k, v]) => [v, k as CardType]),
);

function csvCell(v: string | number): string {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 匯出 CSV：UTF-8 with BOM，確保 Excel 開啟不亂碼；多值欄位以半形分號分隔。 */
export function cardsToCsv(cards: TaskCard[]): string {
  const rows = [CSV_HEADERS.join(',')];
  cards.forEach((c) => {
    rows.push(
      [
        c.id,
        c.themeId,
        c.title || '',
        c.scenario,
        TYPE_LABEL[c.type] || c.type,
        c.answerMode,
        (c.options || []).join(';'),
        c.correctCriteria,
        c.completionCriteria,
        c.scaffolds.find((s) => s.level === 1)?.text || '',
        c.scaffolds.find((s) => s.level === 2)?.text || '',
        c.scaffolds.find((s) => s.level === 2)?.reduceOptionsTo ?? '',
        c.scaffolds.find((s) => s.level === 3)?.text || '',
        c.note || '',
      ]
        .map(csvCell)
        .join(','),
    );
  });
  return '﻿' + rows.join('\r\n');
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** 解析 CSV 文字為原始物件陣列，欄位對照見附錄 T-06。呼叫端仍需以 validateDeck 驗證。 */
export function parseCsv(text: string): Record<string, unknown>[] {
  const clean = text.replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const lines = clean.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]);
  const idx = (name: string) => header.indexOf(name);

  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    const get = (name: string) => cells[idx(name)] ?? '';
    const typeRaw = get('題型').trim();
    const type = (TYPE_BY_LABEL[typeRaw] || (typeRaw as CardType)) || 'open';
    const options = get('選項').split(';').map((s) => s.trim()).filter(Boolean);
    const l2reduce = get('L2選項數').trim();
    const scaffolds = [
      { level: 1, text: get('提示L1') },
      { level: 2, text: get('提示L2'), ...(l2reduce ? { reduceOptionsTo: Number(l2reduce) } : {}) },
      { level: 3, text: get('提示L3') },
    ].filter((s) => s.text);
    return {
      id: get('編號').trim(),
      themeId: get('主題').trim(),
      title: get('任務名稱').trim() || undefined,
      scenario: get('情境').trim(),
      type,
      answerMode: get('作答方式').trim(),
      options: options.length ? options : undefined,
      correctCriteria: get('正確條件').trim(),
      completionCriteria: get('完成條件').trim(),
      scaffolds,
      note: get('備註').trim() || undefined,
    };
  });
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
