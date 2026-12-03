// 每位老師一個 Teacher（以 Google 帳號的 sub 命名）：保存加密的授權、老師試算表的編號，
// 以及要寫進試算表的學習紀錄佇列。房間到期後，尚未寫入的紀錄仍在這裡繼續補送。
// 送不出去就保留，以遞增間隔重送；寫入結果不確定時，重送前先讀試算表核對事件編號，不會重複一列。
import { normalizeEvent } from './events.mjs';
import {
  GoogleError, appendEvents, createSpreadsheet, endpoints, readEventIds, readRoster, refreshAccess, revokeToken, seal, sheetInfo, unseal,
} from './google.mjs';

const BATCH = 200;
// Sheets API 每個專案每分鐘 300 次寫入，所有老師共用：同一位老師的紀錄累積一陣子再一次寫入。
const GATHER_MS = 15_000;
const MAX_BACKOFF = 30 * 60 * 1000;
export const SHEET_TITLE = '社交心任務學習紀錄';

export class Teacher {
  constructor(ctx, env, { fetcher } = {}) {
    this.ctx = ctx;
    this.env = env;
    this.ep = endpoints(env.DEV_GOOGLE_ORIGIN);
    this.fetcher = fetcher ?? ((...args) => fetch(...args));
    this.access = null;
  }

  get client() {
    return { clientId: this.env.GOOGLE_CLIENT_ID, clientSecret: this.env.GOOGLE_CLIENT_SECRET };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    try {
      switch (url.pathname) {
        case '/login': return Response.json(await this.login(body));
        case '/status': return Response.json(await this.status(url.searchParams.get('check') === '1'));
        case '/roster': return Response.json(await this.roster());
        case '/new-sheet': return Response.json(await this.newSheet());
        case '/logout': return Response.json(await this.logout());
        case '/add': return Response.json(await this.add(body.events));
        case '/queue': return Response.json(await this.queue(url.searchParams.get('session') || ''));
        case '/flush': await this.alarm(); return Response.json({ ok: true });
        default: return new Response('not found', { status: 404 });
      }
    } catch (error) {
      if (error instanceof GoogleError) return Response.json({ error: error.code }, { status: 502 });
      console.error('teacher_operation_failed', url.pathname);
      return Response.json({ error: 'internal_error' }, { status: 500 });
    }
  }

  async account() {
    return (await this.ctx.storage.get('account')) || null;
  }

  /** 等 Google 回應期間老師可能已解除連結：只更新還存在的帳號，不把刪掉的資料寫回來。 */
  async patchAccount(patch) {
    const current = await this.account();
    if (!current) return null;
    const next = { ...current, ...patch };
    await this.ctx.storage.put('account', next);
    return next;
  }

  /** 解開 refresh token；TOKEN_KEY 換過時解不開，視同授權失效，請老師重新登入。 */
  async refreshToken(account) {
    try { return await unseal(this.env.TOKEN_KEY, account.refresh); } catch {
      throw new GoogleError('google_revoked');
    }
  }

  /** 登入完成：保存授權，第一次登入時在老師的雲端硬碟建立紀錄試算表。 */
  async login({ sub, accessToken, expiresIn, refreshToken }) {
    let account = await this.account();
    if (!refreshToken && !account?.refresh) return { needConsent: true };
    account = { ...(account || {}), sub, ...(refreshToken ? { refresh: await seal(this.env.TOKEN_KEY, refreshToken) } : {}), loginAt: new Date().toISOString() };
    await this.ctx.storage.put('account', account);
    this.access = { token: accessToken, exp: Date.now() + expiresIn * 1000 };
    // 重新登入時把之前因授權失效而暫停的紀錄補送。
    if (account.paused) {
      delete account.paused;
      await this.ctx.storage.put('account', account);
      if ((await this.ctx.storage.list({ prefix: 'p:', limit: 1 })).size) await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
    if (!account.spreadsheetId) await this.newSheet();
    return this.status();
  }

  async token() {
    if (this.access && this.access.exp - 60_000 > Date.now()) return this.access.token;
    const account = await this.account();
    if (!account?.refresh) throw new GoogleError('not_logged_in');
    try {
      const fresh = await refreshAccess(this.ep, { ...this.client, refreshToken: await this.refreshToken(account) }, { fetcher: this.fetcher });
      this.access = { token: fresh.accessToken, exp: Date.now() + fresh.expiresIn * 1000 };
      return this.access.token;
    } catch (error) {
      if (error?.code === 'google_revoked') await this.patchAccount({ paused: 'google_revoked' });
      throw error;
    }
  }

  /** 呼叫 Google；短期 token 被拒（例如老師剛撤銷授權）時丟掉快取、重新換一次，換不到就回報要重新登入。 */
  async google(task) {
    try { return await task(await this.token()); } catch (error) {
      if (error?.code !== 'google_unauthorized') throw error;
      this.access = null;
      return task(await this.token());
    }
  }

  /** 老師刪了試算表或想重新開始時，建立一份新的。舊的仍留在老師的雲端硬碟。 */
  async newSheet() {
    const account = await this.account();
    if (!account) throw new GoogleError('not_logged_in');
    const created = await this.google((token) => createSpreadsheet(this.ep, token, SHEET_TITLE, { fetcher: this.fetcher }));
    if (!(await this.patchAccount({ spreadsheetId: created.spreadsheetId, title: created.title, tabs: null, sheetError: null }))) throw new GoogleError('not_logged_in');
    return this.status();
  }

  /** 讀試算表名稱與工作表對應；試算表被刪或沒權限時記下原因給老師看。 */
  async info(account) {
    try {
      const info = await this.google((token) => sheetInfo(this.ep, token, account.spreadsheetId, { fetcher: this.fetcher }));
      const next = await this.patchAccount({ title: info.title, tabs: info.tabs, sheetError: null });
      if (!next) throw new GoogleError('not_logged_in');
      return next;
    } catch (error) {
      if (['sheet_missing', 'sheet_forbidden'].includes(error?.code)) await this.patchAccount({ sheetError: error.code });
      throw error;
    }
  }

  /** check：順便向 Google 確認試算表還在、授權有效（入口頁打開時用），結果記在 error。 */
  async status(check = false) {
    let account = await this.account();
    if (!account) return { loggedIn: false };
    if (check && account.spreadsheetId && !account.paused) {
      try { await this.info(account); } catch { /* 原因已記在 account（sheetError／paused）；連不上 Google 時照舊顯示 */ }
      account = await this.account();
    }
    return {
      loggedIn: true, spreadsheetId: account.spreadsheetId || null, title: account.title || '',
      error: account.paused || account.sheetError || null,
      pending: (await this.ctx.storage.list({ prefix: 'p:' })).size,
    };
  }

  async roster() {
    const account = await this.info(await this.account());
    if (!account.tabs.roster) return { roster: [], skipped: 0, title: account.title, error: 'roster_tab_missing' };
    const { roster, skipped } = await this.google((token) => readRoster(this.ep, token, account.spreadsheetId, account.tabs.roster, { fetcher: this.fetcher }));
    return { roster, skipped, title: account.title };
  }

  /** 解除連結：先試著把佇列送完，再撤銷授權、刪除平台保存的資料。試算表留在老師的雲端硬碟。 */
  async logout() {
    const account = await this.account();
    if (!account) return { loggedIn: false };
    try { await this.alarm(); } catch { /* 送不出去也照常登出 */ }
    const left = (await this.ctx.storage.list({ prefix: 'p:' })).size;
    // 撤銷失敗（金鑰換過、Google 暫時連不上）也照常刪除平台資料；老師可到 Google 帳戶自行移除授權。
    if (account.refresh) {
      try { await revokeToken(this.ep, await this.refreshToken(account), { fetcher: this.fetcher }); } catch { /* 仍刪除下方資料 */ }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.access = null;
    return { loggedIn: false, dropped: left };
  }

  async add(events) {
    // 老師已解除連結：不再收這位老師的紀錄，房間改為只保存在房間裡。
    if (!(await this.account())) return { queued: 0, gone: true };
    const valid = (Array.isArray(events) ? events : []).map(normalizeEvent).filter(Boolean);
    if (valid.length) {
      await this.ctx.storage.put(Object.fromEntries(valid.map((event) => ['p:' + event.eventId, event])));
      if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + GATHER_MS);
    }
    return { queued: valid.length };
  }

  async queue(session) {
    const pending = session ? (await this.ctx.storage.list({ prefix: 'p:' + session + '-' })).size : 0;
    const sent = (await this.ctx.storage.get('sent:' + session)) || 0;
    const account = await this.account();
    const lastError = (await this.ctx.storage.get('lastError')) || null;
    return { sent, pending, lastError, paused: account?.paused || null, title: account?.title || '' };
  }

  async alarm() {
    const account = await this.account();
    if (!account?.spreadsheetId || account.paused) return;
    const pending = await this.ctx.storage.list({ prefix: 'p:', limit: BATCH });
    if (!pending.size) return;
    let events = [...pending.values()];
    try {
      const current = account.tabs?.records ? account : await this.info(account);
      const tab = current.tabs.records;
      if (!tab) throw new GoogleError('records_tab_missing');
      // 上次寫入結果不確定：先核對已寫入的編號，避免同一筆出現兩列。
      if (await this.ctx.storage.get('uncertain')) {
        const written = await this.google((token) => readEventIds(this.ep, token, current.spreadsheetId, tab, { fetcher: this.fetcher }));
        const already = events.filter((event) => written.has(event.eventId));
        if (already.length) await this.ctx.storage.delete(already.map((event) => 'p:' + event.eventId));
        events = events.filter((event) => !written.has(event.eventId));
        await this.ctx.storage.delete('uncertain');
      }
      await this.google((token) => appendEvents(this.ep, token, current.spreadsheetId, tab, events, { fetcher: this.fetcher, timeout: 25_000 }));
      if (events.length) await this.ctx.storage.delete(events.map((event) => 'p:' + event.eventId));
      const perSession = {};
      for (const event of events) perSession[event.sessionId] = (perSession[event.sessionId] || 0) + 1;
      for (const [session, count] of Object.entries(perSession)) {
        await this.ctx.storage.put('sent:' + session, ((await this.ctx.storage.get('sent:' + session)) || 0) + count);
      }
      await this.ctx.storage.delete(['backoff', 'lastError']);
      if ((await this.ctx.storage.list({ prefix: 'p:', limit: 1 })).size) await this.ctx.storage.setAlarm(Date.now() + 1000);
    } catch (error) {
      if (error?.sent) await this.ctx.storage.put('uncertain', true);
      const code = String(error?.code || error?.message || error).slice(0, 80);
      // 工作表名稱快取可能過期（老師改名或刪除），下次重讀。
      if (['sheet_bad_request', 'records_tab_missing'].includes(code)) await this.patchAccount({ tabs: null });
      await this.ctx.storage.put('lastError', { at: new Date().toISOString(), code });
      // 授權失效：等老師重新登入再送，不再一直重試。
      if (code === 'google_revoked' || code === 'not_logged_in') return;
      const backoff = Math.min(MAX_BACKOFF, ((await this.ctx.storage.get('backoff')) || 30_000) * 2);
      await this.ctx.storage.put('backoff', backoff);
      await this.ctx.storage.setAlarm(Date.now() + backoff);
    }
  }
}
