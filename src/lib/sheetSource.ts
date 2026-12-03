// 讀老師自己的 Google 試算表題庫：瀏覽器直接連 Google，不經過平台的伺服器，也不用登入。
// 實測（2026-12-04）：設成「知道連結的任何人可檢視」的試算表，docs.google.com/…/export?format=csv 可以跨網站讀取；
// 不用 gviz（它會依多數值猜欄位型別，同一欄數字和文字混寫時會把少數的那種變成空白）。
// 也接受舊的 GAS 殼網址（2026-12-03 實測：轉址到 script.googleusercontent.com 後可跨網站讀取）。
import { readSheetBook, sheetLink, sheetUrlProblem } from '../domain/sheetDeck';
import type { SheetBook } from '../domain/sheetDeck';
import { readCsv } from './csv';

const URL_KEY = 'social-monopoly.sheet-url.v1';

/** Cyclone 放的公開範本試算表（A 卷 40 題，知道連結的任何人可檢視）；老師按「建立副本」複製到自己的雲端硬碟。 */
export const TEMPLATE_SHEET_ID = '1dFLzvwz4ivhD_kB_GFYKedgrU0DLX8JgONlp8nGku-k';
export const templateCopyUrl = () => TEMPLATE_SHEET_ID ? `https://docs.google.com/spreadsheets/d/${TEMPLATE_SHEET_ID}/copy` : '';
const MAX_CSV_ROWS = 1000;

export class SheetError extends Error {}

export function savedSheetUrl(): string {
  try { return localStorage.getItem(URL_KEY) || ''; } catch { return ''; }
}

export function saveSheetUrl(url: string) {
  try {
    if (url) localStorage.setItem(URL_KEY, url);
    else localStorage.removeItem(URL_KEY);
  } catch { /* 存不下就下次再貼一次 */ }
}

const NOT_SHARED = '讀不到這個試算表。請在試算表按「共用」，把「一般存取權」改成「知道連結的任何人」（檢視者），再按一次讀取。';

/** 抓一次，20 秒逾時（涵蓋讀完內容）。自己計時，不用 AbortSignal.timeout：Safari 16 以前沒有它。 */
async function fetchText(url: string, unreachable: string, badRequest = unreachable): Promise<{ type: string; body: string }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 20_000);
  try {
    let response: Response;
    try {
      // 不帶 Google 的登入資料：題庫要能讓任何人讀，跟這台裝置有沒有登入 Google 無關。
      response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal: controller.signal });
    } catch {
      throw new SheetError(timedOut ? 'Google 太久沒回應，請稍後再試一次。' : unreachable);
    }
    if (!response.ok) throw new SheetError(response.status === 404 ? '找不到這個試算表，請確認網址有沒有貼完整。' : response.status === 400 ? badRequest : unreachable);
    try {
      return { type: response.headers.get('content-type') || '', body: await response.text() };
    } catch {
      throw new SheetError(timedOut ? 'Google 太久沒回應，請稍後再試一次。' : unreachable);
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSheetBook(url: string): Promise<SheetBook> {
  const problem = sheetUrlProblem(url);
  if (problem) throw new SheetError(problem);
  const link = sheetLink(url);
  if (link) {
    // 有 gid 才帶；指定的分頁不存在時 Google 回 400（2026-12-04 實測）
    const { type, body } = await fetchText(
      `https://docs.google.com/spreadsheets/d/${link.id}/export?format=csv${link.gid ? `&gid=${link.gid}` : ''}`,
      NOT_SHARED,
      link.gid ? '找不到網址裡指定的分頁，可能已經刪掉了。請重新複製瀏覽器網址列的網址再貼一次。' : NOT_SHARED,
    );
    // 沒開分享時 Google 可能回登入頁（HTML）而不是 CSV
    if (!/text\/csv|text\/plain/.test(type) || /^\s*<(!doctype|html)/i.test(body)) throw new SheetError(NOT_SHARED);
    const [headers = [], ...rows] = readCsv(body);
    const droppedRows = Math.max(0, rows.length - MAX_CSV_ROWS);
    return { title: '', sets: [{ name: '我的題庫', headers, rows: rows.slice(0, MAX_CSV_ROWS), ...(droppedRows ? { droppedRows, droppedFromRow: MAX_CSV_ROWS + 2 } : {}) }] };
  }
  const { body } = await fetchText(url.trim(), '讀不到這個 GAS 網址。請確認部署時「誰可以存取」選的是「所有人」，而且網路是通的。');
  let raw: unknown;
  try { raw = JSON.parse(body); } catch {
    throw new SheetError('讀到的不是題庫資料。請確認貼的是部署後的網址，而且 GAS 程式是照說明頁貼上的版本。');
  }
  const book = readSheetBook(raw);
  if (!book) throw new SheetError('讀到的資料不是本遊戲的題庫格式。請照說明頁重新貼上 GAS 程式並部署新版本。');
  if (!book.sets.length) throw new SheetError('試算表裡沒有可用的分頁。名稱是「說明」或以 # 開頭的分頁不算。');
  return book;
}
