import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import OnlineGame from './OnlineGame';
import { post, readSeat, roomPattern, saveSeat } from './roomClient';
import type { Seat } from './roomClient';
import { useRoom } from './useRoom';
import './online.css';

const invited = () => new URLSearchParams(location.search).get('room')?.toUpperCase() || '';
const homeLink = () => location.pathname;

function inviteLink(code: string) {
  const link = new URL(location.pathname, location.origin);
  link.searchParams.set('room', code);
  return link.toString();
}

export default function OnlineScreen() {
  const [seat, setSeat] = useState(() => {
    const saved = readSeat();
    return invited() && invited() !== saved?.code ? null : saved;
  });
  const [code, setCode] = useState(invited);
  const codeField = useRef<HTMLInputElement>(null);
  const [alias, setAlias] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  function selectSeat(next: Seat | null) {
    saveSeat(next);
    setSeat(next);
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set(next ? 'room' : 'online', next?.code || '1');
    history.replaceState(null, '', url);
  }

  async function enter(event: FormEvent, create: boolean) {
    event.preventDefault();
    const normalizedCode = code.replace(/[\s-]/g, '').toUpperCase();
    if (!create && !roomPattern.test(normalizedCode)) {
      setError('請填入 9 碼房間碼，或開啟老師提供的邀請連結。');
      codeField.current?.focus();
      return;
    }
    setError('');
    setPending(true);
    try {
      const response = await post<{ roomCode?: string; token: string }>(create ? '' : '/' + normalizedCode + '/join', create ? {} : { name: alias });
      selectSeat({ code: response.roomCode || normalizedCode, token: response.token });
    } catch (error) { setError((error as Error).message); }
    finally { setPending(false); }
  }

  return <main className="online-page">
    <header className="online-top">
      <div>
        <p className="online-kicker">社交心任務</p>
        <h1>跨裝置一起玩</h1>
      </div>
      <a href={homeLink()}>回到同機遊玩</a>
    </header>
    {seat
      ? <RoomScreen key={seat.token} seat={seat} forget={() => selectSeat(null)} />
      : <>
        <div className="online-entry">
          <form className="online-panel" onSubmit={(e) => void enter(e, false)}>
            <h2>學生加入</h2>
            <label htmlFor="room-code">房間碼</label>
            <p className="online-muted" id="room-code-hint">請輸入 9 碼，或貼上老師提供的房間碼。</p>
            <input ref={codeField} id="room-code" aria-describedby="room-code-hint" required autoComplete="off" autoCapitalize="characters" spellCheck={false}
              maxLength={14} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <label htmlFor="player-alias">遊戲代號</label>
            <input id="player-alias" required maxLength={8} placeholder="例如：小樹" autoComplete="off"
              value={alias} onChange={(e) => setAlias(e.target.value)} />
            <p className="online-muted">使用代號即可，老師會在房間裡看到。</p>
            <button type="submit" disabled={pending}>加入房間</button>
          </form>
          {!invited() && <form className="online-panel" onSubmit={(e) => void enter(e, true)}>
            <h2>教師開房</h2>
            <p>把邀請連結或房間碼分享給學生。學生各用一台裝置加入，教師在這台裝置給提示和回饋。</p>
            <button type="submit" disabled={pending}>建立房間</button>
          </form>}
        </div>
        {error && <p className="online-alert" role="alert">{error}</p>}
      </>}
  </main>;
}

function RoomScreen({ seat, forget }: { seat: Seat; forget: () => void }) {
  const { snapshot, connection } = useRoom(seat);
  const [deck, setDeck] = useState('A');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const online = connection === 'online';
  const link = inviteLink(seat.code);

  async function act(path: string, fields: Record<string, unknown> = {}) {
    if (!online || pending) return;
    setError('');
    setPending(true);
    try {
      await post('/' + seat.code + '/' + path, { ...fields, token: seat.token });
    } catch (error) { setError((error as Error).message); }
    finally { setPending(false); }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice('已複製邀請連結。');
    } catch { setNotice('請點選下方欄位，手動複製邀請連結。'); }
  }

  if (connection === 'expired' || connection === 'replaced') return <section className="online-panel">
    <h2>{connection === 'expired' ? '房間或席位已失效' : '這個席位已在另一個頁籤連線'}</h2>
    <button type="button" onClick={forget}>回到房間入口</button>
  </section>;

  return <>
    <div className="online-room-bar">
      <p>房間 <strong className="online-code">{seat.code}</strong></p>
      <span role="status">{online ? '已連線' : connection === 'retrying' ? '連線中斷，正在重連…' : '正在連線…'}</span>
      {snapshot && !snapshot.hostOnline && online && <span className="online-muted">教師離線，等待重新連線</span>}
    </div>
    {error && <p className="online-alert" role="alert">{error}</p>}
    {snapshot?.game
      ? <OnlineGame snapshot={snapshot} game={snapshot.game} enabled={online && !pending} send={
          (type, fields) => void act('command', { ...fields, type, revision: snapshot.game?.revision })
        } />
      : <div className="online-entry">
        <section className="online-panel">
          <h2>{snapshot ? '已加入 ' + snapshot.room.players.length + ' / ' + snapshot.room.playerLimit + ' 人' : '讀取房間中'}</h2>
          {!!snapshot?.room.players.length && <ul className="online-players">
            {snapshot.room.players.map((p, index) => <li key={p.name}>
              <strong>{p.name}</strong><span>{p.online ? '已連線' : '離線'}</span>
              {snapshot.isHost && !p.online && <button type="button" className="online-secondary" disabled={!online || pending}
                aria-label={'移除 ' + p.name} onClick={() => void act('remove', { index, revision: snapshot.room.revision })}>移除</button>}
            </li>)}
          </ul>}
          {snapshot && !snapshot.isHost && <p>等老師開始遊戲。保持這個頁面開啟即可。</p>}
        </section>
        {snapshot?.isHost && <section className="online-panel">
          <h2>邀請學生</h2>
          <label htmlFor="invite">邀請連結</label>
          <input id="invite" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="online-secondary" onClick={() => void copy()}>複製邀請</button>
          <p role="status">{notice}</p>
          <label htmlFor="room-deck">題庫</label>
          <select id="room-deck" value={deck} onChange={(e) => setDeck(e.target.value)}>
            <option value="A">A 卷</option><option value="B">B 卷</option>
          </select>
          <button type="button" disabled={!online || pending || !snapshot.room.players.length} onClick={() => void act('start', { deck })}>開始遊戲</button>
        </section>}
      </div>}
    <button className="online-secondary online-leave" type="button" onClick={() => {
      if (snapshot?.game?.phase === 'finished' || window.confirm('離開後會清除這個頁籤的席位。確定要離開嗎？')) forget();
    }}>{snapshot?.game?.phase === 'finished' ? '回到房間入口' : '離開房間'}</button>
  </>;
}
