import { useEffect, useState } from 'react';
import { getTeacher, loginMessages, newTeacherSheet, sheetLink, sheetMessage, signOutTeacher, unlinkTeacher } from './roomClient';
import type { TeacherAccount } from './roomClient';

/** 登入後回到這頁時，讀出並清掉網址上的登入結果，只顯示一次。 */
function takeLoginResult() {
  const url = new URL(location.href);
  const result = url.searchParams.get('login');
  if (!result) return '';
  url.searchParams.delete('login');
  history.replaceState(null, '', url);
  return result;
}

/**
 * 教師開房頁的「我的紀錄試算表」：用 Google 登入後，平台在老師的雲端硬碟建立一份試算表，
 * 學習紀錄寫進去、學生名單從那裡讀。平台只能使用自己建立的這份檔案。
 */
export default function GoogleAccount() {
  const [account, setAccount] = useState<TeacherAccount | null>(null);
  const [loginResult] = useState(takeLoginResult);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getTeacher().then((data) => { if (!cancelled) setAccount(data); })
      .catch(() => { if (!cancelled) setAccount({ available: false, loggedIn: false }); });
    return () => { cancelled = true; };
  }, []);

  async function run(task: () => Promise<TeacherAccount | { loggedIn: false }>) {
    setBusy(true);
    setError('');
    try {
      const next = await task();
      setAccount((prev) => ({ available: prev?.available ?? true, ...next }));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const notice = loginResult && loginResult !== 'ok' ? loginMessages[loginResult] || loginMessages.failed : '';
  if (!account) return <div className="online-sheet"><h3>我的紀錄試算表</h3><p role="status">讀取登入狀態…</p></div>;
  if (!account.available) return <div className="online-sheet">
    <h3>我的紀錄試算表</h3>
    <p className="online-muted">這個網站還沒設定 Google 登入：學生自由填代號，紀錄只保存在房間 24 小時，結束前請下載 CSV。</p>
  </div>;

  const sheetError = account.error ? sheetMessage(account.error) : '';
  const needsNewSheet = account.error === 'sheet_missing' || account.error === 'records_tab_missing' || (account.loggedIn && !account.spreadsheetId);
  const needsLogin = account.error === 'google_revoked' || account.error === 'sheet_forbidden';

  return <div className="online-sheet" aria-busy={busy}>
    <h3>我的紀錄試算表</h3>
    {notice && <p className="online-alert" role="alert">{notice}</p>}
    {account.loggedIn
      ? <>
        {account.spreadsheetId && !needsNewSheet && !needsLogin && <p>已連結「<strong>{account.title || '社交心任務學習紀錄'}</strong>」。開房後學習紀錄會寫進這份試算表，
          並自動帶入「學生名單」工作表的代號。</p>}
        {sheetError && <p className="online-alert" role="alert">{sheetError}</p>}
        {!!account.pending && <p className="online-muted">有 {account.pending} 筆紀錄等待寫入，會自動補寫。</p>}
        <div className="online-actions">
          {account.spreadsheetId && !needsNewSheet && <a className="online-button-link" href={sheetLink(account.spreadsheetId)} target="_blank" rel="noopener">開啟試算表</a>}
          {needsLogin && <a className="online-button-link" href="/api/auth/google/start">重新用 Google 登入</a>}
          {needsNewSheet && <button type="button" disabled={busy} onClick={() => void run(newTeacherSheet)}>建立新的試算表</button>}
          <button type="button" className="online-secondary" disabled={busy} onClick={() => void run(signOutTeacher)}>登出這台裝置</button>
        </div>
        <details className="online-guide">
          <summary>名單怎麼填、資料放在哪裡</summary>
          <ul>
            <li>打開試算表的「學生名單」工作表，從 A2 起一列填一個學生代號（1～8 字，最多 50 位）。請用代號，不要填真實姓名。</li>
            <li>「學習紀錄」每次作答一列，「學生摘要」自動統計。試算表在您自己的 Google 雲端硬碟，可以改名、搬資料夾，但不要刪除工作表的標題列。</li>
            <li>平台只能使用它自己建立的這份試算表，看不到您雲端硬碟的其他檔案。</li>
            <li>共用電腦用完請按「登出這台裝置」。不想再讓平台寫入，可以解除連結；試算表會留在您的雲端硬碟。</li>
            <li><a href="/privacy" target="_blank" rel="noopener">隱私權政策</a></li>
          </ul>
          <button type="button" className="online-secondary" disabled={busy} onClick={() => {
            if (window.confirm('解除後平台會刪除您的授權，不再寫入這份試算表（試算表本身保留）。確定要解除嗎？')) void run(unlinkTeacher);
          }}>解除與 Google 的連結</button>
        </details>
      </>
      : <>
        <p>用 Google 登入後，平台會在您的雲端硬碟建立一份「社交心任務學習紀錄」試算表：學習紀錄長期保存在那裡，學生名單也填在那裡，學生加入時直接點選自己的代號。</p>
        <p className="online-muted">平台只能使用它自己建立的這份試算表，看不到您雲端硬碟的其他檔案。不登入也能玩，紀錄只保存在房間 24 小時，可下載 CSV。
          <a href="/privacy" target="_blank" rel="noopener">隱私權政策</a></p>
        <div className="online-actions">
          <a className="online-button-link online-google" href="/api/auth/google/start">用 Google 登入</a>
        </div>
      </>}
    {error && <p className="online-alert" role="alert">{error}</p>}
  </div>;
}
