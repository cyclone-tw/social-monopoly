import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import OnlineGame from './OnlineGame';
import QrCode from './QrCode';
import GoogleAccount from './GoogleAccount';
import { PetPicker } from '../../components/PetPicker';
import { PET_NAME, petFor, petIcon, seatPet } from '../../domain/pets';
import { getRoster, post, readSeat, roomPattern, saveSeat, sheetMessage } from './roomClient';
import type { Seat, Snapshot } from './roomClient';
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
  // 老師有設定名單時，學生點選代號；undefined＝還不知道，null＝自由填寫。
  const [roster, setRoster] = useState<string[] | null | undefined>(undefined);
  const [rosterTick, setRosterTick] = useState(0);
  // 學生自己選的 3D 動物；別人選走的不能選。沒選就由伺服器配一隻。
  const [pet, setPet] = useState('');
  const [takenPets, setTakenPets] = useState<string[]>([]);
  const normalizedCode = code.replace(/[\s-]/g, '').toUpperCase();
  const validCode = roomPattern.test(normalizedCode);

  useEffect(() => {
    if (seat || !validCode) return;
    let cancelled = false;
    getRoster(normalizedCode).then(({ roster: list, pets }) => {
      if (cancelled) return;
      setRoster(list);
      setTakenPets(pets);
      setPet((current) => (pets.includes(current) ? '' : current));
    }).catch(() => { if (!cancelled) { setRoster(null); setTakenPets([]); } });
    return () => { cancelled = true; };
  }, [seat, validCode, normalizedCode, rosterTick]);
  const rosterList = validCode ? roster : undefined;

  function selectSeat(next: Seat | null) {
    saveSeat(next);
    setSeat(next);
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set(next ? 'room' : 'online', next?.code || '1');
    history.replaceState(null, '', url);
  }

  async function enter(event: FormEvent, create: boolean) {
    event.preventDefault();
    if (!create && !validCode) {
      setError('請填入 9 碼房間碼，或開啟老師提供的邀請連結。');
      codeField.current?.focus();
      return;
    }
    setError('');
    setPending(true);
    try {
      const response = await post<{ roomCode?: string; token: string }>(create ? '' : '/' + normalizedCode + '/join', create ? {} : { name: alias, ...(pet ? { pet } : {}) });
      selectSeat({ code: response.roomCode || normalizedCode, token: response.token });
    } catch (error) {
      setError((error as Error).message);
      // 代號或動物剛被別人選走時，重新查一次還能選的。
      if (rosterList) setAlias('');
      if (!create && validCode) setRosterTick((n) => n + 1);
    }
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
            {rosterList
              ? <fieldset className="online-fieldset">
                <legend>點選你的代號</legend>
                {rosterList.length
                  ? <div className="online-roster-pick">{rosterList.map((name) => <label key={name} className="online-roster-chip">
                    <input type="radio" name="roster-alias" required checked={alias === name} onChange={() => setAlias(name)} />
                    <span>{name}</span>
                  </label>)}</div>
                  : <p>名單上的代號都有人用了，請告訴老師。</p>}
                <button type="button" className="online-secondary" onClick={() => setRosterTick((n) => n + 1)}>重新整理名單</button>
              </fieldset>
              : <>
                <label htmlFor="player-alias">遊戲代號</label>
                <input id="player-alias" required autoFocus={Boolean(invited())} maxLength={8} placeholder="例如：小樹" autoComplete="off"
                  value={alias} onChange={(e) => setAlias(e.target.value)} />
                <p className="online-muted">請用代號，不要填真實姓名。作答紀錄會以代號保存給老師查看。</p>
              </>}
            {validCode && <fieldset className="online-fieldset">
              <legend>選一隻動物當你的棋子</legend>
              <PetPicker who="你" value={pet} taken={takenPets} onChange={setPet} />
              {!pet && <p className="online-muted">不選也可以，加入時會配一隻給你。</p>}
            </fieldset>}
            <button type="submit" disabled={pending || (!!rosterList && !rosterList.includes(alias))}>加入房間</button>
          </form>
          {!invited() && <section className="online-panel"><form onSubmit={(e) => void enter(e, true)}>
            <h2>教師開房</h2>
            <p>把邀請連結或房間碼分享給學生。學生各用一台裝置加入；可選自主練習或教師帶領，教師在這台裝置查看學習紀錄。</p>
            <button type="submit" disabled={pending}>建立房間</button>
          </form>
          <GoogleAccount />
          </section>}
        </div>
        {error && <p className="online-alert" role="alert">{error}</p>}
      </>}
  </main>;
}

function RoomScreen({ seat, forget }: { seat: Seat; forget: () => void }) {
  const { snapshot, connection } = useRoom(seat);
  const [deck, setDeck] = useState('A');
  const [mode, setMode] = useState<'self' | 'teacher'>('self');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const projector = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const online = connection === 'online';
  const link = inviteLink(seat.code);
  const autoSheet = useRef(false);

  async function act(path: string, fields: Record<string, unknown> = {}, timeout?: number) {
    if (!online || pending) return;
    setError('');
    setPending(true);
    try {
      await post('/' + seat.code + '/' + path, { ...fields, token: seat.token }, timeout);
    } catch (error) { setError((error as Error).message); }
    finally { setPending(false); }
  }
  // use=false：這局不使用試算表；use=true：讀老師試算表的名單（並恢復寫入）。
  const connectSheet = (use: boolean) => act('sheet', use ? {} : { clear: true }, 25_000);

  // 用 Google 登入後開的房：自動讀一次試算表的學生名單。
  useEffect(() => {
    if (!online || !snapshot?.isHost || !snapshot.linked || snapshot.game || snapshot.sheet || autoSheet.current) return;
    autoSheet.current = true;
    void connectSheet(true);
  });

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
      ? <OnlineGame seat={seat} snapshot={snapshot} game={snapshot.game} enabled={online && !pending} send={
          (type, fields) => void act('command', { ...fields, type, revision: snapshot.game?.revision })
        } />
      : <div className="online-entry">
        <section className="online-panel">
          <h2>{snapshot ? '已加入 ' + snapshot.room.players.length + ' / ' + snapshot.room.playerLimit + ' 人' : '讀取房間中'}</h2>
          {!!snapshot?.room.players.length && <ul className="online-players">
            {snapshot.room.players.map((p, index) => <li key={p.name}>
              <img className="online-pet" src={petIcon(petFor(p.pet) ?? seatPet(index))} alt="" width={32} height={32} />
              <strong>{p.name}<span className="sr">（{PET_NAME[petFor(p.pet) ?? seatPet(index)]}）</span></strong><span>{p.online ? '已連線' : '離線'}</span>
              {snapshot.isHost && !p.online && <button type="button" className="online-secondary" disabled={!online || pending}
                aria-label={'移除 ' + p.name} onClick={() => void act('remove', { index, revision: snapshot.room.revision })}>移除</button>}
            </li>)}
          </ul>}
          {snapshot?.isHost && snapshot.room.roster && <p className="online-muted">還沒加入：{
            snapshot.room.roster.filter((name) => !snapshot.room.players.some((p) => p.name === name)).join('、') || '全部到齊'}</p>}
          {snapshot && !snapshot.isHost && <p>等老師開始遊戲。保持這個頁面開啟即可。</p>}
          {snapshot?.isHost && <SheetLobby snapshot={snapshot} busy={!online || pending} connect={connectSheet} />}
        </section>
        {snapshot?.isHost && <section className="online-panel">
          <h2>邀請學生</h2>
          <div className="online-qr-box">
            <QrCode className="online-qr" text={link} label={'加入房間 ' + seat.code + ' 的 QR Code'} />
            <div>
              <p><strong>用平板相機掃描 QR Code</strong>，就會打開加入頁並帶入房間碼，學生只要{snapshot.room.roster ? '點選自己的代號' : '填代號'}。</p>
              <p className="online-muted">房間碼 <strong className="online-code">{seat.code}</strong></p>
              <button type="button" onClick={() => projector.current?.showModal()}>放大投影給全班掃</button>
            </div>
          </div>
          <dialog ref={projector} className="online-projector" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
            <h2>掃描加入「社交心任務」</h2>
            <QrCode className="online-qr-big" text={link} label={'加入房間 ' + seat.code + ' 的 QR Code'} />
            <p className="online-projector-code">房間碼 <strong className="online-code">{seat.code}</strong></p>
            <p role="status">已加入 {snapshot.room.players.length} / {snapshot.room.playerLimit} 人{snapshot.room.players.length
              ? '：' + snapshot.room.players.map((p) => p.name).join('、') : ''}</p>
            <form method="dialog"><button type="submit">關閉</button></form>
          </dialog>
          <label htmlFor="invite">邀請連結</label>
          <input id="invite" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="online-secondary" onClick={() => void copy()}>複製邀請</button>
          <p role="status">{notice}</p>
          <label htmlFor="room-deck">題庫</label>
          <select id="room-deck" value={deck} onChange={(e) => setDeck(e.target.value)}>
            <option value="A">A 卷</option><option value="B">B 卷</option>
          </select>
          <fieldset className="online-fieldset online-mode-pick">
            <legend>遊玩方式</legend>
            <label className="online-choice"><input type="radio" name="room-mode" checked={mode === 'self'} onChange={() => setMode('self')} />
              <span><strong>自主練習</strong>：有正解的題目立即回饋；分享、演練題由學生自評完成，老師可隨時補記觀察。</span></label>
            <label className="online-choice"><input type="radio" name="room-mode" checked={mode === 'teacher'} onChange={() => setMode('teacher')} />
              <span><strong>教師帶領</strong>：有正解的題目一樣立即回饋；分享、演練題由老師在這台裝置判定。</span></label>
          </fieldset>
          <button type="button" disabled={!online || pending || !snapshot.room.players.length} onClick={() => void act('start', { deck, mode })}>開始遊戲</button>
        </section>}
      </div>}
    <button className="online-secondary online-leave" type="button" onClick={() => {
      if (snapshot?.game?.phase === 'finished' || window.confirm('離開後會清除這個頁籤的席位。確定要離開嗎？')) forget();
    }}>{snapshot?.game?.phase === 'finished' ? '回到房間入口' : '離開房間'}</button>
  </>;
}

/** 大廳：老師試算表的連線狀態與學生名單。 */
function SheetLobby({ snapshot, busy, connect }: { snapshot: Snapshot; busy: boolean; connect: (use: boolean) => Promise<void> }) {
  const status = snapshot.sheet;
  if (!snapshot.linked) return <div className="online-sheet">
    <h3>學習紀錄與學生名單</h3>
    <p className="online-muted">這間房沒有用 Google 登入：學生自由填代號，紀錄只保存在本房間 24 小時，結束前請在「學習紀錄」下載 CSV。
      想長期保存，請回到房間入口用 Google 登入後再開房。</p>
  </div>;
  return <div className="online-sheet" aria-busy={busy}>
    <h3>學習紀錄與學生名單</h3>
    <div role="status">
      {!status ? <p>正在讀取您試算表的學生名單…</p>
        : status.detached ? <p className="online-muted">這局不使用試算表：學生自由填代號，紀錄只保存在本房間 24 小時。</p>
        : status.connected ? <p>已連結「{status.title || '我的紀錄試算表'}」，學習紀錄會寫進這份試算表。{
          !status.rosterApplied ? '' : status.rosterCount ? `已帶入名單 ${status.rosterCount} 位，學生加入時點選自己的代號。` : '「學生名單」還是空的，學生自由填代號。'}
          {status.skipped ? `有 ${status.skipped} 個代號被略過（超過 8 個字、重複或超過 50 位）。` : ''}</p>
        : null}
      {status?.error && <p className="online-alert">{sheetMessage(status.error)}</p>}
    </div>
    <div className="online-actions">
      {!snapshot.game && <button type="button" className="online-secondary" disabled={busy} onClick={() => void connect(true)}>
        {status?.detached ? '改回使用試算表' : '重新讀取名單'}</button>}
      {!status?.detached && <button type="button" className="online-secondary" disabled={busy} onClick={() => void connect(false)}>這局不使用試算表</button>}
    </div>
  </div>;
}
