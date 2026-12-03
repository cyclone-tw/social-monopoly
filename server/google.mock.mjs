// 測試用的模擬 Google（OAuth 與 Sheets API），只實作平台會用到的部分。
// 單元測試直接拿 fetcher 用；端對端測試由 scripts/mock-google-server.mjs 包成本機 HTTP 服務。
const b64url = (text) => Buffer.from(text).toString('base64url');

export function createMockGoogle({ clientId = 'test-client', issuer = 'https://accounts.google.com' } = {}) {
  const state = { sheets: new Map(), revoked: new Set(), tokens: new Map(), fail: [], calls: [], count: 0 };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  function issue(sub) {
    const token = 'at-' + sub + '-' + (++state.count);
    state.tokens.set(token, sub);
    return token;
  }

  function token(form) {
    if (form.get('grant_type') === 'authorization_code') {
      const code = form.get('code') || '';
      const sub = code.replace(/^code-/, '').split('.')[0];
      if (!code.startsWith('code-') || !sub) return json({ error: 'invalid_grant' }, 400);
      const idToken = [b64url('{"alg":"none"}'), b64url(JSON.stringify({ iss: issuer, aud: clientId, sub })), 'sig'].join('.');
      const scope = 'openid' + (code.includes('.noscope') ? '' : ' https://www.googleapis.com/auth/drive.file');
      return json({ access_token: issue(sub), expires_in: 3599, id_token: idToken, scope, ...(code.includes('.norefresh') ? {} : { refresh_token: 'rt-' + sub }) });
    }
    const refresh = form.get('refresh_token') || '';
    if (form.get('client_id') !== clientId || state.revoked.has(refresh) || !refresh.startsWith('rt-')) return json({ error: 'invalid_grant' }, 400);
    return json({ access_token: issue(refresh.slice(3)), expires_in: 3599 });
  }

  function cells(rowData = []) {
    return rowData.map((r) => (r.values || []).map((v) => v.userEnteredValue?.stringValue ?? v.userEnteredValue?.formulaValue ?? ''));
  }

  function tabByRange(sheet, raw) {
    const match = decodeURIComponent(raw).match(/^'((?:[^']|'')+)'!/);
    const title = match?.[1].replace(/''/g, "'");
    return [...sheet.tabs.values()].find((tab) => tab.title === title);
  }

  async function fetcher(input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const path = url.pathname;
    state.calls.push((init.method || 'GET') + ' ' + path);
    const failure = state.fail[0] && path.includes(state.fail[0].when) ? state.fail.shift() : null;
    if (failure?.kind === 'unreachable') throw new TypeError('fetch failed');
    if (failure?.kind === 'status') return json({ error: { code: failure.status } }, failure.status);

    if (path.endsWith('/token')) return token(new URLSearchParams(String(init.body)));
    if (path.endsWith('/revoke')) { state.revoked.add(new URLSearchParams(String(init.body)).get('token')); return json({}); }
    if (path.endsWith('/o/oauth2/v2/auth')) {
      // 模擬老師按下同意：導回平台並附上授權碼（帳號由 login_hint 決定，預設 teacher1）。
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.searchParams.set('code', 'code-' + (url.searchParams.get('login_hint') || 'teacher1'));
      back.searchParams.set('state', url.searchParams.get('state'));
      return new Response(null, { status: 302, headers: { Location: back.toString() } });
    }

    const sub = state.tokens.get((init.headers?.Authorization || '').replace('Bearer ', ''));
    // 撤銷 refresh token 時，Google 也會讓已發出的短期 token 失效。
    if (!sub || state.revoked.has('rt-' + sub)) return json({ error: { code: 401 } }, 401);
    const parts = path.split('/v4/spreadsheets')[1].split('/').filter(Boolean);
    const body = init.body ? JSON.parse(init.body) : null;
    if (!parts.length && init.method === 'POST') {
      const id = 'sheet-' + (++state.count);
      const tabs = new Map(body.sheets.map((s) => [s.properties.sheetId, { title: s.properties.title, rows: cells(s.data?.[0]?.rowData) }]));
      state.sheets.set(id, { owner: sub, title: body.properties.title, tabs });
      return json({ spreadsheetId: id, properties: { title: body.properties.title } });
    }
    const sheet = state.sheets.get(decodeURIComponent(parts[0]));
    if (!sheet) return json({ error: { code: 404 } }, 404);
    if (sheet.owner !== sub) return json({ error: { code: 403 } }, 403);
    if (parts.length === 1) {
      return json({ properties: { title: sheet.title }, sheets: [...sheet.tabs].map(([sheetId, tab]) => ({ properties: { sheetId, title: tab.title } })) });
    }
    const [rangeRaw, verb] = parts[2].split(':');
    const tab = tabByRange(sheet, rangeRaw);
    if (!tab) return json({ error: { code: 400, message: 'Unable to parse range' } }, 400);
    if (verb === 'append') {
      tab.rows.push(...body.values);
      if (failure?.kind === 'timeout-after-write') throw new DOMException('timed out', 'TimeoutError');
      if (failure?.kind === 'status-after-write') return json({ error: { code: failure.status } }, failure.status);
      return json({ updates: { updatedRows: body.values.length } });
    }
    // 讀第一欄（A2 起）。
    return json({ majorDimension: 'COLUMNS', values: [tab.rows.slice(1).map((r) => r[0]).filter((v) => v !== undefined && v !== '')] });
  }

  return { fetcher, state };
}

/** 測試用的 Durable Object 儲存空間（記憶體版）。 */
export function memoryStorage() {
  const map = new Map();
  let alarm = null;
  return {
    map,
    async get(key) { return map.get(key); },
    async put(key, value) {
      if (typeof key === 'object') for (const [k, v] of Object.entries(key)) map.set(k, structuredClone(v));
      else map.set(key, structuredClone(value));
    },
    async delete(key) { for (const k of [key].flat()) map.delete(k); },
    async list({ prefix = '', limit = Infinity } = {}) {
      return new Map([...map].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, limit));
    },
    async getAlarm() { return alarm; },
    async setAlarm(at) { alarm = at; },
    async deleteAlarm() { alarm = null; },
    async deleteAll() { map.clear(); },
  };
}
