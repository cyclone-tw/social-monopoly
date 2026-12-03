import test from 'node:test';
import assert from 'node:assert/strict';
import { authUrl, endpoints, exchangeCode, normalizeRoster, pkce, refreshAccess, seal, sign, unseal, verify } from './google.mjs';
import { createMockGoogle, memoryStorage } from './google.mock.mjs';
import { Teacher } from './teacher.mjs';
import { createRoom, joinRoom, setRoster, openSeats, publicRoom } from './room.mjs';

const ep = endpoints();
const env = { GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', SESSION_KEY: 's'.repeat(32), TOKEN_KEY: 't'.repeat(32) };

test('登入網址只要 openid 與 drive.file，並帶 PKCE 與離線授權', async () => {
  const { challenge, state, verifier } = await pkce();
  assert.ok(verifier.length >= 43);
  const url = new URL(authUrl(ep, { clientId: 'c', redirectUri: 'https://x.test/api/auth/google/callback', state, challenge }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('scope'), 'openid https://www.googleapis.com/auth/drive.file');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('prompt'), 'select_account');
  assert.match(authUrl(ep, { clientId: 'c', redirectUri: 'r', state, challenge, consent: true }), /prompt=consent/);
  // 模擬服務只接受本機位址。
  assert.equal(endpoints('http://127.0.0.1:9000').token, 'http://127.0.0.1:9000/token');
  assert.equal(endpoints('http://100.74.126.52:9000').token, 'http://100.74.126.52:9000/token');
  for (const origin of ['http://10.0.0.1:9000', 'http://100.200.0.1:9000', 'https://evil.test', 'http://127.0.0.1.evil.test:1']) {
    assert.equal(endpoints(origin).token, 'https://oauth2.googleapis.com/token', origin);
  }
});

test('授權碼換 token：核對對象、要有雲端硬碟權限；撤銷後要重新登入', async () => {
  const google = createMockGoogle();
  const options = { fetcher: google.fetcher };
  const base = { clientId: 'test-client', clientSecret: 'x', verifier: 'v', redirectUri: 'r' };
  const login = await exchangeCode(ep, { ...base, code: 'code-t1' }, options);
  assert.equal(login.sub, 't1');
  assert.equal(login.refreshToken, 'rt-t1');
  await assert.rejects(exchangeCode(ep, { ...base, clientId: 'other', code: 'code-t1' }, options), { code: 'google_login_failed' });
  await assert.rejects(exchangeCode(ep, { ...base, code: 'code-t1.noscope' }, options), { code: 'drive_scope_missing' });
  google.state.revoked.add('rt-t1');
  await assert.rejects(refreshAccess(ep, { clientId: 'test-client', clientSecret: 'x', refreshToken: 'rt-t1' }, options), { code: 'google_revoked' });
});

test('登入狀態簽章：改過或過期就無效；refresh token 加密保存', async () => {
  const token = await sign('key-1', { sub: 't1' }, 60);
  assert.equal((await verify('key-1', token)).sub, 't1');
  assert.equal(await verify('key-2', token), null);
  const [body, mac] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'evil', exp: 9e9 })).toString('base64url');
  assert.equal(await verify('key-1', forged + '.' + mac), null);
  assert.equal(await verify('key-1', await sign('key-1', { sub: 't1' }, -1)), null);
  assert.ok(body);
  const sealed = await seal('k'.repeat(32), 'rt-secret');
  assert.ok(!sealed.includes('rt-secret'));
  assert.equal(await unseal('k'.repeat(32), sealed), 'rt-secret');
  await assert.rejects(unseal('j'.repeat(32), sealed));
});

test('名單整理：去空白、去重、略過過長與控制字元、最多 50 位', () => {
  const { roster, skipped } = normalizeRoster([' 小樹 ', '', '小樹', '九個字的代號太長了', 'a​b', '星星', 12]);
  assert.deepEqual(roster, ['小樹', '星星', '12']);
  assert.equal(skipped, 3);
  assert.equal(normalizeRoster(Array.from({ length: 60 }, (_, i) => 'S' + i)).roster.length, 50);
});

test('設定名單後只能用名單上的代號加入，加入頁只列還沒人用的', () => {
  let room = createRoom({ hostId: 'host' });
  assert.equal(openSeats(room), null);
  room = setRoster(room, 'host', ['小樹', '星星', '月亮']);
  assert.throws(() => joinRoom(room, { playerId: 'p0', name: '路人' }), { code: 'not_in_roster' });
  room = joinRoom(room, { playerId: 'p1', name: '星星' });
  assert.deepEqual(openSeats(room), ['小樹', '月亮']);
  assert.throws(() => joinRoom(room, { playerId: 'p2', name: '星星' }), { code: 'duplicate_name' });
  assert.deepEqual(publicRoom(room).roster, ['小樹', '星星', '月亮']);
  assert.throws(() => setRoster(room, 'p1', null), { code: 'host_only' });
  room = setRoster(room, 'host', null);
  assert.ok(joinRoom(room, { playerId: 'p3', name: '路人' }));
});

function teacher(google, storage = memoryStorage()) {
  return { storage, t: new Teacher({ storage }, env, { fetcher: google.fetcher }) };
}
const event = (n, session = 'ROOM-1') => ({ eventId: `${session}-${String(n).padStart(4, '0')}`, eventAt: '2026-12-03T07:00:00Z', sessionId: session, student: '小樹', result: 'correct', source: 'auto', points: 1, stamp: false });
async function signIn(google, t, sub = 't1') {
  return t.login(await exchangeCode(ep, { clientId: 'test-client', clientSecret: 'x', code: 'code-' + sub, verifier: 'v', redirectUri: 'r' }, { fetcher: google.fetcher }));
}

test('第一次登入在老師的雲端硬碟建立試算表；授權加密保存；讀得到名單', async () => {
  const google = createMockGoogle();
  const { t, storage } = teacher(google);
  const status = await signIn(google, t);
  assert.equal(status.loggedIn, true);
  assert.equal(status.title, '社交心任務學習紀錄');
  const sheet = google.state.sheets.get(status.spreadsheetId);
  assert.deepEqual([...sheet.tabs.values()].map((tab) => tab.title), ['學習紀錄', '學生名單', '學生摘要']);
  assert.ok(!JSON.stringify([...storage.map]).includes('rt-t1'), 'refresh token 不能明文保存');
  // 老師在試算表填名單，也改了工作表名稱。
  const tab = sheet.tabs.get(102);
  tab.title = '我的學生';
  tab.rows.push(['小樹'], ['星星'], ['小樹'], ['九個字的代號太長了']);
  const roster = await t.roster();
  assert.deepEqual(roster.roster, ['小樹', '星星']);
  assert.equal(roster.skipped, 2);
  // 再登入一次（沒有新的 refresh token）不會再建一份。
  await t.login({ sub: 't1', accessToken: 'at-x', expiresIn: 1, refreshToken: null });
  assert.equal(google.state.sheets.size, 1);
});

test('紀錄寫進試算表：累積後一次寫入，寫入結果不確定時重送不會多一列', async () => {
  const google = createMockGoogle();
  const { t, storage } = teacher(google);
  const { spreadsheetId } = await signIn(google, t);
  const rows = () => google.state.sheets.get(spreadsheetId).tabs.get(101).rows.slice(1);
  await t.add([event(1), event(2), { eventId: 'bad id' }]);
  assert.ok(await storage.getAlarm(), '要排定寫入');
  // 第一次：寫進去了但回應逾時。
  google.state.fail.push({ when: ':append', kind: 'timeout-after-write' });
  await t.alarm();
  assert.equal(rows().length, 2);
  assert.equal((await t.queue('ROOM-1')).lastError.code, 'google_timeout');
  // 重送前核對，已寫入的不再寫。
  await t.add([event(3)]);
  await t.alarm();
  assert.deepEqual(rows().map((r) => r[0]), ['ROOM-1-0001', 'ROOM-1-0002', 'ROOM-1-0003']);
  const queue = await t.queue('ROOM-1');
  assert.equal(queue.pending, 0);
  assert.equal(queue.lastError, null);
  // 連不上時保留，之後補送。
  await t.add([event(4)]);
  google.state.fail.push({ when: ':append', kind: 'unreachable' });
  await t.alarm();
  assert.equal((await t.queue('ROOM-1')).pending, 1);
  await t.alarm();
  assert.equal(rows().length, 4);
  // 文字不會被當成公式：以 RAW 寫入，欄位原樣保存。
  assert.equal(rows()[0][5], '小樹');
});

test('老師在 Google 帳戶移除授權：暫停寫入、保留紀錄，重新登入後補送', async () => {
  const google = createMockGoogle();
  const { t } = teacher(google);
  const { spreadsheetId } = await signIn(google, t);
  // 不清快取：平台手上的短期 token 也會被拒，要能自己發現並暫停。
  google.state.revoked.add('rt-t1');
  await t.add([event(1)]);
  await t.alarm();
  const status = await t.status();
  assert.equal(status.error, 'google_revoked');
  assert.equal(status.pending, 1);
  google.state.revoked.delete('rt-t1');
  await signIn(google, t);
  await t.alarm();
  assert.equal(google.state.sheets.get(spreadsheetId).tabs.get(101).rows.length, 2);
  assert.equal((await t.status()).error, null);
});

test('試算表被刪：回報原因，可另建一份；解除連結會撤銷授權並刪掉平台資料', async () => {
  const google = createMockGoogle();
  const { t, storage } = teacher(google);
  const first = await signIn(google, t);
  google.state.sheets.delete(first.spreadsheetId);
  assert.equal((await t.status(true)).error, 'sheet_missing', '入口頁打開時就要發現');
  await assert.rejects(t.roster(), { code: 'sheet_missing' });
  assert.equal((await t.status()).error, 'sheet_missing');
  const next = await t.newSheet();
  assert.notEqual(next.spreadsheetId, first.spreadsheetId);
  assert.equal(next.error, null);
  const result = await t.logout();
  assert.equal(result.loggedIn, false);
  assert.ok(google.state.revoked.has('rt-t1'));
  assert.equal(storage.map.size, 0);
  assert.equal((await t.status()).loggedIn, false);
});

test('從來沒拿到長期授權時，要求重新顯示同意畫面', async () => {
  const google = createMockGoogle();
  const { t } = teacher(google);
  assert.deepEqual(await t.login({ sub: 't9', accessToken: 'at', expiresIn: 3600, refreshToken: null }), { needConsent: true });
});

test('解除連結後：不再收紀錄；等 Google 回應期間被解除也不會把帳號寫回來', async () => {
  const google = createMockGoogle();
  const { t, storage } = teacher(google);
  await signIn(google, t);
  const stale = await t.account();
  // 另一個請求正在等 Google 時，老師解除了連結（平台資料已刪）。
  await storage.deleteAll();
  await assert.rejects(t.info(stale), { code: 'not_logged_in' });
  assert.equal(await storage.get('account'), undefined, '不能把刪掉的帳號寫回來');
  assert.deepEqual(await t.add([event(1)]), { queued: 0, gone: true });
  assert.equal(storage.map.size, 0, '學生紀錄不能留在已解除的老師底下');
});

test('TOKEN_KEY 換過：視同授權失效請老師重新登入，也仍能解除連結', async () => {
  const google = createMockGoogle();
  const storage = memoryStorage();
  await signIn(google, new Teacher({ storage }, env, { fetcher: google.fetcher }));
  const rotated = new Teacher({ storage }, { ...env, TOKEN_KEY: 'r'.repeat(32) }, { fetcher: google.fetcher });
  await rotated.add([event(1)]);
  await rotated.alarm();
  assert.equal((await rotated.status()).error, 'google_revoked');
  assert.equal((await rotated.queue('ROOM-1')).paused, 'google_revoked');
  assert.equal((await rotated.logout()).loggedIn, false);
  assert.equal(storage.map.size, 0);
});

test('紀錄欄位以字計算長度，不會把表情符號切成半個', async () => {
  const { normalizeEvent } = await import('./events.mjs');
  const name = '🐱小樹🌳星星月亮好';
  assert.equal(normalizeEvent({ ...event(1), student: name }).student, Array.from(name).slice(0, 8).join(''));
});
