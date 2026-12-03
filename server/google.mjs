// 老師用 Google 登入，平台直接寫進老師自己的試算表（Google Sheets API），不需要 GAS。
// 權限只要 openid（認得是同一位老師）與 drive.file（只能碰平台自己建立的檔案）。
// 這裡放純函式與 Google API 呼叫；何時呼叫由 Teacher（server/teacher.mjs）與 worker 決定。
import { EVENT_FIELDS } from './events.mjs';

export const SCOPE = 'openid https://www.googleapis.com/auth/drive.file';
const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';
export const ROSTER_LIMIT = 50;

// 試算表的三張工作表以固定編號建立，老師改了工作表名稱也找得到。
export const TABS = { records: { id: 101, title: '學習紀錄' }, roster: { id: 102, title: '學生名單' }, summary: { id: 103, title: '學生摘要' } };
// 欄位順序與 server/events.mjs 的 EVENT_FIELDS 相同，最後加上寫入時間。
export const HEADERS = ['事件編號', '事件時間', '場次', '卷別', '模式', '學生代號', '回合', '題卡', '主題', '題型',
  '第幾次作答', '選項', '選項內容', '提示層級', '結果', '判定來源', '得分', '新印章', '寫入時間'];

export class GoogleError extends Error {
  constructor(code, { sent = false } = {}) { super(code); this.code = code; this.sent = sent; }
}

/**
 * Google 的服務位址。測試時可用 DEV_GOOGLE_ORIGIN 指到模擬服務；只接受本機或 Tailscale（100.64.0.0/10）位址，
 * 讓遠端預覽也能走完登入。正式環境不設定。
 */
const DEV_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}):\d+$/;
export function endpoints(devOrigin) {
  if (typeof devOrigin === 'string' && DEV_ORIGIN.test(devOrigin)) {
    return { auth: devOrigin + '/o/oauth2/v2/auth', token: devOrigin + '/token', revoke: devOrigin + '/revoke', sheets: devOrigin + '/v4/spreadsheets', issuer: devOrigin };
  }
  return {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    revoke: 'https://oauth2.googleapis.com/revoke', sheets: 'https://sheets.googleapis.com/v4/spreadsheets', issuer: 'https://accounts.google.com',
  };
}

const enc = new TextEncoder();
const dec = new TextDecoder();
export const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)), (c) => c.charCodeAt(0));
const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** PKCE：verifier 留在伺服器（簽章 cookie），challenge 交給 Google。 */
export async function pkce() {
  const verifier = random(48);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
  return { verifier, challenge, state: random(24) };
}

export function authUrl(ep, { clientId, redirectUri, state, challenge, consent }) {
  const url = new URL(ep.auth);
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE, state,
    code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline',
    prompt: consent ? 'consent select_account' : 'select_account',
  }).toString();
  return url.toString();
}

async function call(fetcher, url, init, timeout) {
  try {
    return await fetcher(url, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    // 逾時表示請求可能已經送到 Google：寫入要當成「不確定」處理。
    throw new GoogleError(error?.name === 'TimeoutError' ? 'google_timeout' : 'google_unreachable', { sent: error?.name === 'TimeoutError' });
  }
}

/** 用授權碼換 token。id_token 直接從 Google 的 token 端點以 TLS 取得，依 OpenID Connect 規範可不另驗簽，只核對發行者與對象。 */
export async function exchangeCode(ep, { clientId, clientSecret, code, verifier, redirectUri }, { fetcher = fetch } = {}) {
  const response = await call(fetcher, ep.token, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }),
  }, 15_000);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.access_token || !data.id_token) throw new GoogleError('google_login_failed');
  const claims = JSON.parse(dec.decode(fromB64url(data.id_token.split('.')[1] || '')));
  const issuers = [ep.issuer, ep.issuer.replace('https://', '')];
  if (!issuers.includes(claims.iss) || claims.aud !== clientId || typeof claims.sub !== 'string' || !claims.sub) throw new GoogleError('google_login_failed');
  // 老師可以在同意畫面取消勾選雲端硬碟權限；沒有它就無法建立和寫入試算表。
  if (!String(data.scope || '').split(' ').includes(DRIVE_FILE)) throw new GoogleError('drive_scope_missing');
  return { sub: claims.sub, accessToken: data.access_token, expiresIn: Number(data.expires_in) || 3600, refreshToken: data.refresh_token || null };
}

export async function refreshAccess(ep, { clientId, clientSecret, refreshToken }, { fetcher = fetch } = {}) {
  const response = await call(fetcher, ep.token, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }),
  }, 15_000);
  const data = await response.json().catch(() => null);
  // invalid_grant：老師在 Google 帳戶移除了平台的存取權，或授權過期，要重新登入。
  if (response.status === 400 && data?.error === 'invalid_grant') throw new GoogleError('google_revoked');
  if (!response.ok || !data?.access_token) throw new GoogleError('google_token_failed');
  return { accessToken: data.access_token, expiresIn: Number(data.expires_in) || 3600 };
}

export async function revokeToken(ep, token, { fetcher = fetch } = {}) {
  try { await call(fetcher, ep.revoke, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) }, 10_000); }
  catch { /* 撤銷失敗不影響登出；老師也可在 Google 帳戶自行移除。 */ }
}

/** 呼叫 Sheets API，把錯誤分成老師看得懂的類別。 */
async function sheets(ep, accessToken, path, { method = 'GET', body, fetcher = fetch, timeout = 20_000 } = {}) {
  const response = await call(fetcher, ep.sheets + path, {
    method, headers: { Authorization: 'Bearer ' + accessToken, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }, timeout);
  if (response.ok) return response.json();
  const code = { 401: 'google_unauthorized', 403: 'sheet_forbidden', 404: 'sheet_missing', 429: 'sheet_rate_limited' }[response.status]
    || (response.status === 400 ? 'sheet_bad_request' : 'sheet_http_' + response.status);
  // 5xx 時寫入可能已完成，重送前要先核對。
  throw new GoogleError(code, { sent: response.status >= 500 });
}

const text = (value) => ({ userEnteredValue: { stringValue: value } });
const bold = (value) => ({ ...text(value), userEnteredFormat: { textFormat: { bold: true } } });
const formula = (value) => ({ userEnteredValue: { formulaValue: value } });
const row = (values) => ({ values });

/** 在老師的雲端硬碟建立紀錄試算表：學習紀錄、學生名單、學生摘要。 */
export async function createSpreadsheet(ep, accessToken, title, options) {
  const R = "'" + TABS.records.title + "'";
  const result = await sheets(ep, accessToken, '', {
    ...options, method: 'POST', body: {
      properties: { title, locale: 'zh_TW', timeZone: 'Asia/Taipei' },
      sheets: [
        { properties: { sheetId: TABS.records.id, title: TABS.records.title, index: 0, gridProperties: { frozenRowCount: 1, columnCount: HEADERS.length } },
          data: [{ startRow: 0, startColumn: 0, rowData: [row(HEADERS.map(bold))] }] },
        { properties: { sheetId: TABS.roster.id, title: TABS.roster.title, index: 1, gridProperties: { frozenRowCount: 1, columnCount: 2 } },
          data: [{ startRow: 0, startColumn: 0, rowData: [row([bold('學生代號'), bold('說明')]), row([text(''), text('一列一個代號，1～8 字，最多 50 位。請用代號，不要填真實姓名。開房時平台會讀這份名單。')])] }] },
        { properties: { sheetId: TABS.summary.id, title: TABS.summary.title, index: 2, gridProperties: { frozenRowCount: 1 } },
          data: [{ startRow: 0, startColumn: 0, rowData: [
            row([formula(`=QUERY(${R}!A:S, "select C, F, count(A), sum(Q) where A is not null and O <> 'incorrect' and P <> 'teacher_observation' group by C, F label C '場次', F '學生代號', count(A) '完成題數', sum(Q) '得分'", 1)`),
              text(''), text(''), text(''), text(''), bold('答對（自動判定）'), bold('看答案（答錯到底）'), bold('自評練習'), bold('教師觀察')]),
            row([text(''), text(''), text(''), text(''), text(''),
              formula(`=COUNTIFS(${R}!O:O, "correct")`), formula(`=COUNTIFS(${R}!O:O, "revealed")`),
              formula(`=COUNTIFS(${R}!O:O, "practice_done")`), formula(`=COUNTIFS(${R}!P:P, "teacher_observation")`)]),
          ] }] },
      ],
    },
  });
  if (typeof result?.spreadsheetId !== 'string') throw new GoogleError('sheet_create_failed');
  return { spreadsheetId: result.spreadsheetId, title: result.properties?.title || title };
}

/** 讀試算表名稱與工作表名稱（依建立時的固定編號對應，老師改名也找得到）。 */
export async function sheetInfo(ep, accessToken, spreadsheetId, options) {
  const data = await sheets(ep, accessToken, '/' + encodeURIComponent(spreadsheetId) + '?fields=properties.title,sheets.properties(sheetId,title)', options);
  const byId = Object.fromEntries((data.sheets || []).map((s) => [s.properties?.sheetId, s.properties?.title]));
  const tabs = {};
  for (const [key, tab] of Object.entries(TABS)) tabs[key] = byId[tab.id] || null;
  return { title: data.properties?.title || '', tabs };
}

const range = (tab, cells) => encodeURIComponent("'" + tab.replace(/'/g, "''") + "'!" + cells);

/** 名單只收 1～8 字、無控制字元的代號，去重、最多 50 位；其餘略過並回報筆數。 */
export function normalizeRoster(list) {
  const roster = [];
  let skipped = 0;
  for (const raw of Array.isArray(list) ? list : []) {
    const name = typeof raw === 'string' ? raw.trim().normalize('NFC') : typeof raw === 'number' ? String(raw) : '';
    if (!name) continue;
    if (Array.from(name).length > 8 || /[\p{Cc}\p{Cf}]/u.test(name) || roster.includes(name) || roster.length >= ROSTER_LIMIT) { skipped++; continue; }
    roster.push(name);
  }
  return { roster, skipped };
}

export async function readRoster(ep, accessToken, spreadsheetId, tab, options) {
  const data = await sheets(ep, accessToken, '/' + encodeURIComponent(spreadsheetId) + '/values/' + range(tab, 'A2:A200') + '?majorDimension=COLUMNS', options);
  return normalizeRoster(data.values?.[0] || []);
}

/** 已寫入的事件編號：寫入結果不確定（逾時、Google 5xx）後，重送前先核對，避免重複一列。 */
export async function readEventIds(ep, accessToken, spreadsheetId, tab, options) {
  const data = await sheets(ep, accessToken, '/' + encodeURIComponent(spreadsheetId) + '/values/' + range(tab, 'A2:A') + '?majorDimension=COLUMNS', options);
  return new Set(data.values?.[0] || []);
}

const taipei = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const localTime = (value) => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : taipei.format(d); };

/** 事件轉成一列。以 RAW 寫入，文字不會被當成公式。 */
export function eventRow(event, now = new Date()) {
  return EVENT_FIELDS.map((key) => key === 'eventAt' ? localTime(event.eventAt) : event[key] ?? '').concat([localTime(now)]);
}

export async function appendEvents(ep, accessToken, spreadsheetId, tab, events, options) {
  if (!events.length) return;
  const now = new Date();
  await sheets(ep, accessToken, '/' + encodeURIComponent(spreadsheetId) + '/values/' + range(tab, 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', {
    ...options, method: 'POST', body: { majorDimension: 'ROWS', values: events.map((event) => eventRow(event, now)) },
  });
}

// ── 簽章 cookie 與 token 加密 ──────────────────────────────────────────

const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/** 簽章的短資料（登入狀態、OAuth 流程），帶到期時間。 */
export async function sign(secret, payload, ttlSeconds) {
  const body = b64url(enc.encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })));
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return body + '.' + b64url(mac);
}

export async function verify(secret, token) {
  if (typeof token !== 'string' || !secret) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  try {
    if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(mac), enc.encode(body)))) return null;
    const payload = JSON.parse(dec.decode(fromB64url(body)));
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch { return null; }
}

const aesKey = (secret) => crypto.subtle.digest('SHA-256', enc.encode(secret)).then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']));

/** refresh token 存放前加密（金鑰在 Worker secret TOKEN_KEY），儲存空間外洩也拿不到可用的 token。 */
export async function seal(secret, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), enc.encode(value));
  return b64url(iv) + '.' + b64url(data);
}

export async function unseal(secret, sealed) {
  const [iv, data] = String(sealed).split('.');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(secret), fromB64url(data)));
}

export function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

export function cookie(name, value, { maxAge, path = '/', secure }) {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
