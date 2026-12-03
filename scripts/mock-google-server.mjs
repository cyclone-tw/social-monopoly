// 本機端對端測試用：把 server/google.mock.mjs 的模擬 Google 包成 HTTP 服務。
// 用法：node scripts/mock-google-server.mjs <port> [client-id] [host]（host 預設 127.0.0.1，遠端預覽可用 Tailscale 位址）
// 平台以 `wrangler dev --var DEV_GOOGLE_ORIGIN:http://127.0.0.1:<port>` 指過來；正式環境不設定。
// 檢查用：GET /_state 看各試算表內容；POST /_fail（JSON）注入一次失敗；POST /_revoke?token=… 撤銷授權。
import { createServer } from 'node:http';
import { createMockGoogle } from '../server/google.mock.mjs';

const port = Number(process.argv[2] || 8799);
const host = process.argv[4] || '127.0.0.1';
const google = createMockGoogle({ clientId: process.argv[3] || 'local-client', issuer: `http://${host}:${port}` });

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  const url = new URL(req.url, `http://${host}:${port}`);
  if (url.pathname === '/_state') {
    const sheets = Object.fromEntries([...google.state.sheets].map(([id, s]) => [id, { owner: s.owner, title: s.title, tabs: Object.fromEntries([...s.tabs].map(([k, t]) => [k, t]) ) }]));
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ sheets, revoked: [...google.state.revoked], calls: google.state.calls.slice(-50) }));
    return;
  }
  // 模擬老師在試算表填資料：{ "tab": 102, "rows": [["小樹"], ["星星"]] }，寫進最新建立的試算表。
  if (url.pathname === '/_rows') {
    const { tab, rows } = JSON.parse(body);
    const sheet = [...google.state.sheets.values()].at(-1);
    sheet.tabs.get(tab).rows.push(...rows);
    res.end('ok');
    return;
  }
  if (url.pathname === '/_fail') { google.state.fail.push(JSON.parse(body)); res.end('ok'); return; }
  if (url.pathname === '/_revoke') { google.state.revoked.add(url.searchParams.get('token')); res.end('ok'); return; }
  if (url.pathname === '/_unrevoke') { google.state.revoked.delete(url.searchParams.get('token')); res.end('ok'); return; }
  try {
    const response = await google.fetcher(url.toString(), { method: req.method, headers: { Authorization: req.headers.authorization || '' }, body: body || undefined });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    // 模擬「寫入了但逾時」：不回應，讓平台端逾時。
    if (error?.name === 'TimeoutError') return;
    res.socket.destroy();
  }
}).listen(port, host, () => console.log('mock google on', host, port));
