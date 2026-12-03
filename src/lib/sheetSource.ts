// 向老師自己的 GAS 殼拿題庫：瀏覽器直接連 Google，不經過平台的伺服器。
// 實測（2026-12-03）：GAS 網頁應用程式回傳的 JSON 會轉址到 script.googleusercontent.com，可以跨網站讀取。
import { readSheetBook, sheetUrlProblem } from '../domain/sheetDeck';
import type { SheetBook } from '../domain/sheetDeck';

const URL_KEY = 'social-monopoly.sheet-url.v1';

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

export async function fetchSheetBook(url: string): Promise<SheetBook> {
  const problem = sheetUrlProblem(url);
  if (problem) throw new SheetError(problem);
  let response: Response;
  // 自己計時，不用 AbortSignal.timeout：Safari 16 以前沒有它（本站支援到 Safari 14）
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 20_000);
  let raw: unknown;
  try {
    try {
      // 不帶 Google 的登入資料：題庫要能讓任何人讀，跟學生的裝置有沒有登入無關。
      response = await fetch(url.trim(), { credentials: 'omit', cache: 'no-store', signal: controller.signal });
    } catch {
      if (timedOut) throw new SheetError('Google 太久沒回應，請稍後再試一次。');
      throw new SheetError('讀不到這個試算表。請確認部署時「誰可以存取」選的是「所有人」，而且網路是通的。');
    }
    if (!response.ok) throw new SheetError(`Google 回應錯誤（${response.status}），請稍後再試，或重新部署一次。`);
    // 計時涵蓋讀完內容：回應卡在一半也會在 20 秒後結束
    try { raw = await response.json(); } catch {
      if (timedOut) throw new SheetError('Google 太久沒回應，請稍後再試一次。');
      throw new SheetError('讀到的不是題庫資料。請確認貼的是部署後的網址，而且 GAS 程式是照說明頁貼上的版本。');
    }
  } finally {
    clearTimeout(timer);
  }
  const book = readSheetBook(raw);
  if (!book) throw new SheetError('讀到的資料不是本遊戲的題庫格式。請照說明頁重新貼上 GAS 程式並部署新版本。');
  if (!book.sets.length) throw new SheetError('試算表裡沒有可用的分頁。一個分頁是一個套組；名稱是「說明」或以 # 開頭的分頁不算。');
  return book;
}
