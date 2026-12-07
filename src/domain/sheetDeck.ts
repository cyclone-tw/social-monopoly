// 老師自己的 Google 試算表題庫：第一列是欄位名稱，之後一列一題；「套組」欄把題目分組（空白就整頁一組）。
// 兩種讀法都是瀏覽器直接向 Google 拿，不經過平台：
// - 試算表設成「知道連結的任何人可檢視」，讀第一個分頁的 CSV（主要做法，src/lib/sheetSource.ts）；
// - 老師自己部署的 GAS 殼（public/gas/social-monopoly-sheet.gs），每個分頁也是一組。
// 格式與欄位說明見 public/sheet-guide.html；規劃見 docs/plans/2026-12-03-question-bank.md。
import type { CardType, ScaffoldHint, TaskCard, ThemeId } from './types';
import { SLOTS } from './themes.config.ts';

export type SheetSet = {
  name: string; headers: string[]; rows: string[][];
  /** 每一列在試算表上的列號；沒有就是第 2 列起依序 */
  rowNumbers?: number[];
  /** 超過列數上限、沒讀進來的列數 */
  droppedRows?: number;
  /** 沒讀進來的列從試算表第幾列開始；沒有就是這個套組最後一列的下一列 */
  droppedFromRow?: number;
};
export type SheetBook = { title: string; sets: SheetSet[]; /** 超過套組數上限、沒讀進來的分頁數 */ droppedSets?: number };
export type SheetIssue = { row: number; message: string };
export type SheetDeck = {
  name: string;
  cards: TaskCard[];
  /** 這個套組的棋盤主題名稱：主題欄寫的若是 B 卷的名稱就用 B 卷，否則用 A 卷。 */
  themeNames: Record<ThemeId, { name: string; short: string }>;
  countsByTheme: Record<ThemeId, number>;
  /** 五個主題都至少有一題才能開局。 */
  playable: boolean;
  /** 這些列沒有收進套組，或收進了但有地方被略過。 */
  issues: SheetIssue[];
  contributors: string[];
};

export const SHEET_APP = 'social-monopoly-sheet';
const MAX_SETS = 30;
const MAX_ROWS = 300;
const THEMES: ThemeId[] = ['S1', 'S2', 'S3', 'S4', 'S5'];
const LETTERS = 'ABCDEFGHIJ';

// 欄位名稱的寫法可以有些出入；比對時去掉空白與全半形括號內的說明。
const COLUMNS: Record<string, string[]> = {
  id: ['編號', '題號'],
  theme: ['主題'],
  title: ['任務名稱', '標題'],
  scenario: ['情境', '題目', '情境題目'],
  type: ['題型'],
  options: ['選項'],
  answer: ['正解', '答案', '正確答案'],
  why: ['答對說明', '說明', '解說'],
  wrong: ['答錯提醒', '答錯說明'],
  hint1: ['提示1', '提示一', '提示L1'],
  hint2: ['提示2', '提示二', '提示L2'],
  hint3: ['提示3', '提示三', '提示L3'],
  image: ['情境圖', '圖片', '圖片網址', '情境圖網址'],
  contributor: ['貢獻者', '分享者', '作者'],
  note: ['備註'],
  set: ['套組', '套組名稱'],
};

const TYPE_WORDS: [CardType, string[]][] = [
  ['choice', ['選擇題', '選擇', '單選', '複選']],
  ['truefalse', ['是非題', '是非', '判斷題', '判斷']],
  ['open', ['問答題', '問答', '分享題', '分享', '口語表達']],
  ['perform', ['演練題', '演練', '實際演練', '動作演練']],
];

const ANSWER_MODE: Record<CardType, string> = { choice: '點選選項', truefalse: '點選選項', picture: '點選選項', open: '口語表達', perform: '動作演練' };
const CRITERIA: Record<CardType, [string, string]> = {
  choice: ['選擇符合情境的適當做法', '能選出合宜的做法並簡要說明理由'],
  truefalse: ['能正確判斷該行為是否合宜', '能正確判斷對錯並簡要說明理由'],
  picture: ['選擇符合情境的適當做法', '能選出合宜的做法並簡要說明理由'],
  open: ['回答內容切題且合乎情境', '能說出具體且合適的做法或想法'],
  perform: ['動作或語氣符合情境示範', '能實際做出或說出合宜的表達'],
};
const DEFAULT_HINTS: Record<CardType, [string, string, string]> = {
  choice: ['再讀一次題目，圈出關鍵字。', '把選項縮成兩個，哪一個比較安全／合適？', '老師先示範一次，我們再一起做一次。'],
  truefalse: ['想一想，這樣做的話會發生什麼事？', '如果是你的好朋友這樣做，你會提醒他什麼？', '老師說一次正確的做法，你跟著說一次。'],
  picture: ['再看一次圖片，找出線索。', '把選項縮成兩個，哪一個比較合適？', '老師先示範一次，我們再一起做一次。'],
  open: ['想想看，你會怎麼做？', '可以這樣開始：「我覺得……」「我可以……」', '老師先講一個做法，你再想一個不一樣的。'],
  perform: ['想想看，這個時候可以說什麼話、做什麼動作？', '照著老師給的句子說一次。', '老師示範動作與語氣，學生跟著做一次。'],
};

const norm = (s: string) => s.replace(/[\s　]+/g, '').replace(/[（(][^）)]*[）)]/g, '').toUpperCase();
const clip = (s: string, max: number) => Array.from(s.trim()).slice(0, max).join('');

/** 檢查 GAS 傳回的內容像不像本平台的題庫殼，整理成固定形狀；不像就回傳 null。 */
export function readSheetBook(raw: unknown): SheetBook | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as { app?: unknown; title?: unknown; sets?: unknown };
  if (data.app !== SHEET_APP || !Array.isArray(data.sets)) return null;
  const droppedSets = Math.max(0, data.sets.length - MAX_SETS);
  const sets = data.sets.slice(0, MAX_SETS).flatMap((set): SheetSet[] => {
    if (!set || typeof set !== 'object') return [];
    const { name, headers, rows } = set as { name?: unknown; headers?: unknown; rows?: unknown };
    if (typeof name !== 'string' || !Array.isArray(headers) || !Array.isArray(rows)) return [];
    const cells = (row: unknown) => Array.isArray(row) ? row.map((cell) => typeof cell === 'string' ? cell : cell == null ? '' : String(cell)) : [];
    const droppedRows = Math.max(0, rows.length - MAX_ROWS);
    return [{ name: clip(name, 40) || '未命名套組', headers: cells(headers), rows: rows.slice(0, MAX_ROWS).map(cells), ...(droppedRows ? { droppedRows } : {}) }];
  });
  return { title: typeof data.title === 'string' ? clip(data.title, 60) : '', sets, ...(droppedSets ? { droppedSets } : {}) };
}

/** Google 雲端硬碟的分享連結改成能直接顯示在網頁上的圖片網址（實測 lh3 可以、uc?export=view 不行）。 */
export function sceneImageUrl(value: string): string | undefined {
  const text = value.trim();
  if (!text) return undefined;
  const drive = text.match(/^https:\/\/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=|thumbnail\?(?:[^#]*&)?id=)([\w-]{20,})/);
  if (drive) return `https://lh3.googleusercontent.com/d/${drive[1]}=w1200`;
  return /^https:\/\/[^\s"'<>]+$/.test(text) && text.length <= 300 ? text : undefined;
}

function themeOf(value: string): { id: ThemeId; deckB: boolean } | null {
  const v = norm(value);
  if (/^[1-5]$/.test(v)) return { id: THEMES[Number(v) - 1], deckB: false };
  if (/^S[1-5]$/.test(v)) return { id: v as ThemeId, deckB: false };
  for (const slot of SLOTS) {
    if (v === norm(slot.a) || v === norm(slot.short)) return { id: slot.id, deckB: false };
    if (v === norm(slot.b)) return { id: slot.id, deckB: true };
  }
  return null;
}

function typeOf(value: string, hasOptions: boolean): CardType | null {
  const v = norm(value);
  if (!v) return hasOptions ? 'choice' : 'open';
  for (const [type, words] of TYPE_WORDS) if (words.some((w) => norm(w) === v)) return type;
  return null;
}

const splitList = (value: string) => value.split(/\r?\n|[；;｜|]/).map((s) => s.trim()).filter(Boolean);

/** 正解：選擇題寫 A、B 或 1、2（可以多個）；是非題寫 適合／不適合（也接受 對、錯、O、X、是、否）。 */
function answerOf(value: string, type: CardType, count: number): number[] | null {
  const v = norm(value);
  if (!v) return [];
  if (type === 'truefalse') {
    if (['適合', '對', 'O', '○', '是', 'V', '✓', 'TRUE'].includes(v)) return [0];
    if (['不適合', '錯', 'X', '×', '否', '✗', 'FALSE'].includes(v)) return [1];
    return null;
  }
  const parts = v.split(/[、,，/／和及]+/).filter(Boolean);
  const picks = parts.map((p) => /^[A-J]$/.test(p) ? LETTERS.indexOf(p) : /^\d+$/.test(p) ? Number(p) - 1 : -1);
  return picks.every((i) => i >= 0 && i < count) ? [...new Set(picks)] : null;
}

const findColumn = (headers: string[], key: keyof typeof COLUMNS) => headers.findIndex((h) => COLUMNS[key].some((n) => norm(n) === norm(h)));

/** 有「套組」欄就照它分組（依第一次出現的順序），空白的列歸到分頁本身的名稱；沒有這一欄就整頁一組。 */
export function splitSets(set: SheetSet): SheetSet[] {
  const col = findColumn(set.headers, 'set');
  if (col < 0) return [set];
  const groups = new Map<string, { rows: string[][]; rowNumbers: number[] }>();
  set.rows.forEach((row, i) => {
    if (row.every((cell) => !String(cell).trim())) return;
    const name = clip(row[col] ?? '', 40) || set.name;
    const group = groups.get(name) ?? { rows: [], rowNumbers: [] };
    group.rows.push(row);
    group.rowNumbers.push(set.rowNumbers?.[i] ?? i + 2);
    groups.set(name, group);
  });
  if (!groups.size) return [set];
  const out: SheetSet[] = [...groups].map(([name, g]) => ({ name, headers: set.headers, rows: g.rows, rowNumbers: g.rowNumbers }));
  // 截掉的是整份的後段，不屬於哪一組：掛在最後一組回報一次，列號用整份的截斷點
  if (set.droppedRows) Object.assign(out[out.length - 1], {
    droppedRows: set.droppedRows,
    droppedFromRow: set.droppedFromRow ?? (set.rowNumbers?.at(-1) ?? set.rows.length + 1) + 1,
  });
  return out;
}

/** 一個分頁整理成一個套組。看不懂的列跳過並記下原因，不讓整個套組失敗。 */
export function parseSheetSet(set: SheetSet, setIndex = 0): SheetDeck {
  const col: Partial<Record<keyof typeof COLUMNS, number>> = {};
  set.headers.forEach((header, i) => {
    const h = norm(header);
    for (const [key, names] of Object.entries(COLUMNS)) {
      if (col[key as keyof typeof COLUMNS] === undefined && names.some((n) => norm(n) === h)) col[key as keyof typeof COLUMNS] = i;
    }
  });
  const issues: SheetIssue[] = [];
  const cards: TaskCard[] = [];
  const contributors = new Set<string>();
  let deckB = 0;
  let deckA = 0;
  if (col.theme === undefined || col.scenario === undefined) {
    issues.push({ row: 1, message: '第一列要有「主題」和「情境」兩個欄位名稱。' });
  } else {
    const usedIds = new Set<string>();
    set.rows.forEach((row, i) => {
      const n = set.rowNumbers?.[i] ?? i + 2; // 試算表上的列號（第一列是欄位名稱）
      const get = (key: keyof typeof COLUMNS) => (col[key] === undefined ? '' : (row[col[key]!] ?? '').trim());
      if (row.every((cell) => !String(cell).trim())) return;
      const scenario = clip(get('scenario'), 200);
      if (!scenario) { issues.push({ row: n, message: '「情境」是空的，這列沒有收進來。' }); return; }
      const theme = themeOf(get('theme'));
      if (!theme) { issues.push({ row: n, message: `「主題」寫的是「${clip(get('theme'), 12)}」，請改成 1～5 或主題名稱。` }); return; }
      const allOptions = splitList(get('options')).map((o) => clip(o, 60));
      const options = allOptions.slice(0, 6);
      if (allOptions.length > 6) issues.push({ row: n, message: `選項最多 6 個，後面 ${allOptions.length - 6} 個沒有收進來。` });
      const type = typeOf(get('type'), options.length > 0);
      if (!type) { issues.push({ row: n, message: `「題型」寫的是「${clip(get('type'), 8)}」，請改成選擇題、是非題、問答題或演練題。` }); return; }
      if (type === 'choice' && options.length < 2) { issues.push({ row: n, message: '選擇題至少要兩個選項（一個選項一行，或用；分開）。' }); return; }
      const count = type === 'truefalse' ? 2 : options.length;
      const accept = type === 'choice' || type === 'truefalse' ? answerOf(get('answer'), type, count) : [];
      if (accept === null) issues.push({ row: n, message: `「正解」寫的是「${clip(get('answer'), 12)}」，看不懂，這題改由老師判定。` });
      if (theme.deckB) deckB += 1; else deckA += 1;
      // 編號空白或重複時用列號；列號版本加上「#」，不會和老師自己寫的編號撞在一起
      const rawId = get('id').replace(/[^\w-]/g, '').slice(0, 16);
      let id = rawId ? `G${setIndex}-${rawId}` : `G${setIndex}#${n}`;
      if (usedIds.has(id)) id = `G${setIndex}#${n}`;
      usedIds.add(id);
      const hints = DEFAULT_HINTS[type];
      const scaffolds: ScaffoldHint[] = [1, 2, 3].map((level) => {
        const text = clip(get(('hint' + level) as 'hint1'), 120) || hints[level - 1];
        return { level: level as 1 | 2 | 3, text, ...(level === 2 && type === 'choice' && options.length > 2 ? { reduceOptionsTo: 2 } : {}) };
      });
      const why = clip(get('why'), 160);
      const wrongText = clip(get('wrong'), 160);
      const image = get('image');
      const imageUrl = sceneImageUrl(image);
      if (image && !imageUrl) issues.push({ row: n, message: '「情境圖」要是 https 開頭的網址（雲端硬碟的分享連結也可以），這題先不放圖。' });
      const contributor = clip(get('contributor'), 20);
      if (contributor) contributors.add(contributor);
      const [correctCriteria, completionCriteria] = CRITERIA[type];
      cards.push({
        id, deck: 'custom:sheet', themeId: theme.id, scenario, type, answerMode: ANSWER_MODE[type],
        ...(get('title') ? { title: clip(get('title'), 30) } : {}),
        ...(type === 'choice' ? { options } : {}),
        correctCriteria, completionCriteria, scaffolds,
        ...(accept && accept.length ? {
          check: {
            mode: 'auto' as const, accept, why: why || '答對了！',
            ...(wrongText ? { wrong: Object.fromEntries(Array.from({ length: count }, (_, k) => k).filter((k) => !accept.includes(k)).map((k) => [String(k), wrongText])) } : {}),
          },
        } : {}),
        ...(imageUrl ? { image: imageUrl } : {}),
        ...(get('note') ? { note: clip(get('note'), 120) } : {}),
        ...(contributor ? { contributor } : {}),
      });
    });
  }
  if (set.droppedRows) {
    const next = set.droppedFromRow ?? (set.rowNumbers?.at(-1) ?? set.rows.length + 1) + 1;
    // 直接讀試算表時只讀一個分頁（最多 1000 列）；GAS 每個分頁各自最多 300 列。
    const where = set.droppedFromRow ? '另一份試算表' : '另一個分頁';
    issues.push({ row: next, message: `題目太多，第 ${next} 列以後的 ${set.droppedRows} 列沒有讀進來，請分到${where}。` });
  }
  const countsByTheme = Object.fromEntries(THEMES.map((t) => [t, cards.filter((c) => c.themeId === t).length])) as Record<ThemeId, number>;
  const useB = deckB > deckA;
  const themeNames = Object.fromEntries(SLOTS.map((s) => [s.id, { name: useB ? s.b : s.a, short: s.short }])) as SheetDeck['themeNames'];
  return {
    name: set.name, cards, themeNames, countsByTheme,
    playable: THEMES.every((t) => countsByTheme[t] > 0),
    issues, contributors: [...contributors],
  };
}

/** Google 試算表的網址：取出試算表 ID 與分頁編號（gid）。
 * 沒寫 gid 就是 null：匯出時不帶 gid，Google 給排在最前面的分頁（2026-12-04 實測；gid=0 是最早建的分頁，不一定排第一）。 */
export function sheetLink(url: string): { id: string; gid: string | null } | null {
  const m = url.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,})(?:[/?#][^\s]*)?$/);
  if (!m) return null;
  const gid = url.match(/[#?&]gid=(\d+)/)?.[1] ?? null;
  return { id: m[1], gid };
}

/** 老師貼的網址：Google 試算表網址（主要做法），或 Google Apps Script 網頁應用程式的 /exec 網址。 */
export function sheetUrlProblem(url: string): string | null {
  const text = url.trim();
  if (!text) return '請貼上你的 Google 試算表網址。';
  if (sheetLink(text)) return null;
  if (/^https:\/\/docs\.google\.com\/spreadsheets\/d\/e\//.test(text)) return '這是「發布到網路」的網址，請改貼試算表本身的網址（瀏覽器網址列上的那一個）。';
  if (!/^https:\/\/script\.google\.com\//.test(text)) return '請貼 Google 試算表的網址（https://docs.google.com/spreadsheets/d/……）。';
  if (/\/dev(\?|$)/.test(text)) return '這是測試用的 /dev 網址，請改貼部署後以 /exec 結尾的網址。';
  // 個人帳號是 /macros/s/…；學校或公司帳號（Google Workspace）可能是 /a/macros/<網域>/s/… 或 /a/<網域>/macros/s/…
  if (!/^https:\/\/script\.google\.com\/(?:macros|a\/[^/]+\/macros|a\/macros\/[^/]+)\/s\/[\w-]{20,}\/exec(\?.*)?$/.test(text)) {
    return '網址要是 https://script.google.com/macros/s/……/exec 這種形式（部署後「網頁應用程式」那一欄的網址）。';
  }
  return null;
}
