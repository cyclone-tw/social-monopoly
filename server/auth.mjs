// 老師的 Google 登入（OAuth 授權碼流程＋PKCE）與登入狀態。
// 登入狀態是簽章的 cookie（只有 Google 帳號的 sub 與到期時間），授權本身保存在該老師的 Teacher。
import { GoogleError, authUrl, cookie, endpoints, exchangeCode, pkce, readCookie, sign, verify } from './google.mjs';

const SESSION = 'sm_teacher';
const FLOW = 'sm_oauth';
const SESSION_DAYS = 30;
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export const googleReady = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_KEY && env.TOKEN_KEY);

export async function teacherSession(request, env) {
  if (!googleReady(env)) return null;
  const session = await verify(env.SESSION_KEY, readCookie(request, SESSION));
  return session?.sub ? session : null;
}

const stub = (env, sub) => env.TEACHERS.get(env.TEACHERS.idFromName('g:' + sub));
const back = (url, result, cookies = []) => {
  const target = new URL('/', url.origin);
  target.searchParams.set('online', '1');
  if (result) target.searchParams.set('login', result);
  const headers = new Headers({ Location: target.toString(), 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
};

export async function authRoute(request, env, url) {
  const secure = url.protocol === 'https:';
  const ep = endpoints(env.DEV_GOOGLE_ORIGIN);
  const redirectUri = url.origin + '/api/auth/google/callback';
  const path = url.pathname;

  if (path === '/api/auth/google/start' && request.method === 'GET') {
    if (!googleReady(env)) return back(url, 'unavailable');
    const { verifier, challenge, state } = await pkce();
    const flow = await sign(env.SESSION_KEY, { state, verifier }, 600);
    return new Response(null, { status: 302, headers: {
      Location: authUrl(ep, { clientId: env.GOOGLE_CLIENT_ID, redirectUri, state, challenge, consent: url.searchParams.get('consent') === '1' }),
      'Set-Cookie': cookie(FLOW, flow, { maxAge: 600, path: '/api/auth/', secure }), 'Cache-Control': 'no-store',
    } });
  }

  if (path === '/api/auth/google/callback' && request.method === 'GET') {
    const clearFlow = cookie(FLOW, '', { maxAge: 0, path: '/api/auth/', secure });
    if (!googleReady(env)) return back(url, 'unavailable', [clearFlow]);
    const flow = await verify(env.SESSION_KEY, readCookie(request, FLOW));
    const state = url.searchParams.get('state');
    if (!flow || !state || flow.state !== state) return back(url, 'expired', [clearFlow]);
    if (url.searchParams.get('error')) return back(url, url.searchParams.get('error') === 'access_denied' ? 'denied' : 'failed', [clearFlow]);
    let login;
    try {
      login = await exchangeCode(ep, { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, code: url.searchParams.get('code') || '', verifier: flow.verifier, redirectUri });
    } catch (error) {
      return back(url, error instanceof GoogleError && error.code === 'drive_scope_missing' ? 'scope' : 'failed', [clearFlow]);
    }
    const response = await stub(env, login.sub).fetch('https://teacher/login', { method: 'POST', body: JSON.stringify(login) });
    const result = await response.json().catch(() => ({}));
    // 這台伺服器沒有這位老師的長期授權（例如之前解除連結），要再請 Google 顯示一次同意畫面。
    if (result.needConsent) {
      const again = new URL('/api/auth/google/start', url.origin);
      again.searchParams.set('consent', '1');
      return new Response(null, { status: 302, headers: { Location: again.toString(), 'Set-Cookie': clearFlow, 'Cache-Control': 'no-store' } });
    }
    const session = cookie(SESSION, await sign(env.SESSION_KEY, { sub: login.sub }, SESSION_DAYS * 86400), { maxAge: SESSION_DAYS * 86400, secure });
    return back(url, response.ok ? 'ok' : 'sheet_failed', [clearFlow, session]);
  }

  if (path === '/api/teacher' && request.method === 'GET') {
    const session = await teacherSession(request, env);
    if (!session) return json({ available: googleReady(env), loggedIn: false });
    const status = await (await stub(env, session.sub).fetch('https://teacher/status?check=1')).json();
    if (!status.loggedIn) return json({ available: true, loggedIn: false }, 200, { 'Set-Cookie': cookie(SESSION, '', { maxAge: 0, secure }) });
    return json({ available: true, ...status });
  }

  const session = request.method === 'POST' ? await teacherSession(request, env) : null;
  const signOut = cookie(SESSION, '', { maxAge: 0, secure });
  // 只登出這台裝置：清掉登入狀態，授權和試算表都保留，其他裝置照常。
  if (path === '/api/teacher/signout' && request.method === 'POST') return json({ loggedIn: false }, 200, { 'Set-Cookie': signOut });
  if (!session) return json({ error: 'not_logged_in' }, 401);
  if (path === '/api/teacher/unlink') {
    const result = await (await stub(env, session.sub).fetch('https://teacher/logout', { method: 'POST', body: '{}' })).json();
    return json(result, 200, { 'Set-Cookie': signOut });
  }
  if (path === '/api/teacher/new-sheet') {
    const response = await stub(env, session.sub).fetch('https://teacher/new-sheet', { method: 'POST', body: '{}' });
    return json(await response.json(), response.ok ? 200 : 502);
  }
  return json({ error: 'not_found' }, 404);
}
