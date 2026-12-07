import { Component, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/common/Icon';
import { DEFAULT_PETS, PET_GROUPS, PET_NAME, petGroupOf, petIcon } from '../../domain/pets';
import { SLOTS, SLOT_ICON } from '../../domain/themes.config';
import { listAllDecks, getDeckCards, getDeckTitle, getThemeNamesForDeck } from '../../domain/deckRegistry';
import type { BuiltinDeck } from '../../domain/deckRegistry';
import { parseSheetSet, splitSets } from '../../domain/sheetDeck';
import type { SheetDeck } from '../../domain/sheetDeck';
import { fetchSheetBook, savedSheetUrl, saveSheetUrl, templateCopyUrl } from '../../lib/sheetSource';
import { loadLocalGame, saveLocalGame, startLocalGame } from '../Online/localRoom';
import type { LocalGame } from '../Online/localRoom';
import { errorMessage } from '../Online/roomClient';
import type { Mode } from '../Online/roomClient';

const Board3D = lazy(() => import('../Online/Board3D'));
// 首頁展示用的棋盤：四個角是挑戰格，其餘五個主題輪流排。
const SHOWCASE_LAYOUT = Array.from({ length: 28 }, (_, i) => i % 7 === 0 ? null : (['S1', 'S2', 'S3', 'S4', 'S5'] as const)[(i * 3) % 5]);

/** 首頁的 3D 場景只是裝飾：載不到（例如剛部署完、瀏覽器還拿著舊首頁）就不顯示，設定照常可用。 */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

interface PlayerCfg {
  name: string;
  avatarId: string;
}


// 一局的回合數上限（全部主題都集到印章會提早結束）
const TURN_CHOICES = [8, 12, 16] as const;

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'teacher', label: '教師帶領', hint: '有正解的題目立即回饋；分享、演練題由老師在這台判定。' },
  { id: 'self', label: '自主練習', hint: '有正解的題目立即回饋；分享、演練題由學生自評完成。' },
];

/** 有主題不到 4 題：抽題會避開最近 3 題，少於 4 題時同一題很快又會出現。 */
const fewCards = (counts: Record<string, number>) => Object.values(counts).some((n) => n < 4);

export function SetupScreen({ onStart, onlineEnabled }: { onStart: (game: LocalGame) => void; onlineEnabled?: boolean }) {
  const decks = useMemo(() => listAllDecks(), []);
  const [saved, setSaved] = useState(loadLocalGame);
  const [deckKey, setDeckKey] = useState<BuiltinDeck>('A');
  // 題目從哪裡來：內建示範卷，或老師自己的 Google 試算表。貼過網址就預設用試算表。
  const [source, setSource] = useState<'demo' | 'sheet'>(() => savedSheetUrl() ? 'sheet' : 'demo');
  const [sheetUrl, setSheetUrl] = useState(savedSheetUrl);
  // url：這批套組是從哪個網址讀到的。畫面上的網址改了或正在重讀，就不能拿這批套組開局。
  const [sheet, setSheet] = useState<{ url: string; title: string; decks: SheetDeck[]; droppedSets: number } | null>(null);
  const [sheetState, setSheetState] = useState<{ loading: boolean; error: string }>({ loading: false, error: '' });
  const [setIndex, setSetIndex] = useState(0);
  const [mode, setMode] = useState<Mode>('teacher');
  const [count, setCount] = useState<1 | 2 | 3 | 4>(2);
  const [turns, setTurns] = useState<(typeof TURN_CHOICES)[number]>(16);
  const [players, setPlayers] = useState<PlayerCfg[]>(
    DEFAULT_PETS.map((a) => ({ name: '', avatarId: a })),
  );
  // 每位玩家選角色時正在看的動物分類
  const [groups, setGroups] = useState(() => DEFAULT_PETS.map(petGroupOf));
  const [warn, setWarn] = useState('');
  const reducedMotion = useReducedMotion();

  // 首頁是白天的 3D 場景：顯示時用淺色主題，離開時還原。
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute('data-theme');
    root.setAttribute('data-theme', 'light');
    return () => { if (previous) root.setAttribute('data-theme', previous); else root.removeAttribute('data-theme'); };
  }, []);

  const activePlayers = players.slice(0, count);
  const taken = activePlayers.map((p) => p.avatarId);
  const sheetCurrent = Boolean(sheet && !sheetState.loading && sheet.url === sheetUrl.trim());
  const sheetDeck = source === 'sheet' && sheetCurrent ? sheet?.decks[setIndex] : undefined;
  const themeNames = sheetDeck ? sheetDeck.themeNames : getThemeNamesForDeck(deckKey);

  async function loadSheet(url = sheetUrl) {
    setSheet(null);
    setSheetState({ loading: true, error: '' });
    try {
      const book = await fetchSheetBook(url);
      const decks = book.sets.flatMap(splitSets).map((set, i) => parseSheetSet(set, i));
      setSheet({ url: url.trim(), title: book.title, decks, droppedSets: book.droppedSets ?? 0 });
      setSetIndex(Math.max(0, decks.findIndex((d) => d.playable)));
      saveSheetUrl(url.trim());
      setSheetState({ loading: false, error: '' });
    } catch (e) {
      // 讀失敗就清掉上一次的套組，免得畫面上的網址和能開局的題目對不起來
      setSheet(null);
      setSheetState({ loading: false, error: (e as Error).message });
    }
  }

  // 選了「我的試算表」而且貼過網址：自動讀一次（每次打開首頁都重新讀，老師改了試算表就看得到）。
  useEffect(() => {
    if (source === 'sheet' && sheetUrl && !sheet && !sheetState.loading && !sheetState.error) void loadSheet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  const setName = (i: number, name: string) =>
    setPlayers((ps) => ps.map((p, idx) => (idx === i ? { ...p, name } : p)));
  const setAvatar = (i: number, avatarId: string) =>
    setPlayers((ps) => ps.map((p, idx) => (idx === i ? { ...p, avatarId } : p)));

  const start = () => {
    const ps = activePlayers.map((p, i) => ({
      name: p.name.trim() || `玩家 ${i + 1}`,
      avatarId: p.avatarId,
    }));
    const names = ps.map((p) => p.name);
    if (new Set(names).size !== names.length) {
      setWarn('有玩家名字重複了，請改成不一樣的名字再開始。');
      return;
    }
    if (source === 'sheet' && !sheetDeck) {
      setWarn(sheetState.loading ? '試算表還在讀取中，請稍等一下。'
        : sheet ? '題庫網址改過了，請先按「讀取」讀這個網址的題庫。' : '請先讀取你的試算表，或改選示範題庫。');
      return;
    }
    if (sheetDeck && !sheetDeck.playable) {
      const missing = (['S1', 'S2', 'S3', 'S4', 'S5'] as const).filter((t) => !sheetDeck.countsByTheme[t]).map((t) => themeNames[t].name);
      setWarn(`「${sheetDeck.name}」還缺這些主題的題目：${missing.join('、')}。每個主題至少要有一題才能開局。`);
      return;
    }
    try {
      onStart(startLocalGame(sheetDeck ? {
        players: ps, deckKey: 'custom:sheet', deckTitle: sheetDeck.name, themeNames: sheetDeck.themeNames, mode, cards: sheetDeck.cards, turns,
      } : {
        players: ps, deckKey, deckTitle: getDeckTitle(deckKey), mode, cards: getDeckCards(deckKey), turns,
      }));
      setWarn('');
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      setWarn(code === 'incomplete_deck' ? '這份題庫有主題還沒有題目，請換一份題庫。' : errorMessage(code));
    }
  };

  const savedDone = saved?.game.phase === 'finished';
  const abandon = () => {
    if (!window.confirm(savedDone
      ? '清掉後就看不到這局的成果和作答紀錄了（需要的話請先打開成果，下載 CSV）。確定要清掉嗎？'
      : '放棄這局後無法接續，這局的作答紀錄也會一起清掉（需要的話請先接著玩，從選單下載 CSV）。確定要放棄嗎？')) return;
    saveLocalGame(null);
    setSaved(null);
  };

  return (
    <main id="setup" className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-scene" aria-hidden="true">
          <SceneBoundary>
            <Suspense fallback={null}>
              <Board3D layout={SHOWCASE_LAYOUT} positions={[0, 5, 11, 19]} active={0} die={5} spin={null} fx={null}
                reduced={reducedMotion} animals={DEFAULT_PETS} showcase />
            </Suspense>
          </SceneBoundary>
        </div>
        <div className="home-copy">
          <p className="home-kicker">社交技巧桌遊</p>
          <h1 id="home-title">社交心任務</h1>
          <p className="home-lead">擲骰子、走格子、抽題卡，在遊戲裡練習和人相處的方法。</p>
          <div className="home-ctas">
            {saved && <div className="home-resume">
              <button type="button" className="home-cta primary" onClick={() => onStart(saved)}>
                <Icon name="play" size={24} />
                <span>{savedDone ? '查看上一局成果' : '繼續上一局'}<small>{savedDone ? '已結束' : `第 ${saved.game.turn} 回合`} · {saved.players.map((p) => p.name).join('、')}</small></span>
              </button>
              <button type="button" className="home-link" onClick={abandon}>{savedDone ? '清掉這局' : '放棄這局'}</button>
            </div>}
            <a className={'home-cta' + (saved ? '' : ' primary')} href="#local-setup">
              <Icon name="users" size={24} /><span>同一台輪流玩<small>1～4 人，輪流用這台作答</small></span>
            </a>
            {onlineEnabled && <a className="home-cta" href="?online=1">
              <Icon name="chats" size={24} /><span>每人一台，一起玩<small>老師開房，學生用自己的平板加入</small></span>
            </a>}
          </div>
        </div>
      </section>

      <div className="setgrid home-setup" id="local-setup">
        <h2 className="home-setup-title">同一台輪流玩</h2>
        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="info" size={18} />第 1 步　選題庫</h2>
          <div className="pet-tabs source-tabs" role="group" aria-label="題目從哪裡來">
            <button type="button" className="pet-tab" aria-pressed={source === 'demo'} onClick={() => setSource('demo')}>示範題庫</button>
            <button type="button" className="pet-tab" aria-pressed={source === 'sheet'} onClick={() => setSource('sheet')}>我的試算表</button>
          </div>
          {source === 'sheet' ? <div className="sheet-source">
            <form className="sheet-url" onSubmit={(event) => { event.preventDefault(); void loadSheet(); }}>
              {templateCopyUrl() && <ol className="sheet-steps">
                <li>按 <a className="btn sheet-copy" href={templateCopyUrl()} target="_blank" rel="noopener">建立我的題庫</a>，在 Google 雲端硬碟複製一份範本（第一次需要登入 Google）。</li>
                <li>在複製好的試算表按「共用」，把「一般存取權」改成「知道連結的任何人」。</li>
                <li>複製瀏覽器網址列的網址，貼到下面。</li>
              </ol>}
              <label htmlFor="sheet-url">你的 Google 試算表網址</label>
              <div className="sheet-url-row">
                <input id="sheet-url" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={sheetUrl}
                  placeholder="https://docs.google.com/spreadsheets/d/……" onChange={(event) => setSheetUrl(event.target.value)} />
                <button type="submit" className="btn" disabled={sheetState.loading}>{sheetState.loading ? '讀取中…' : sheetCurrent ? '重新讀取' : '讀取'}</button>
              </div>
              <p className="sheet-help">欄位怎麼填、圖片怎麼放，看 <a href={import.meta.env.BASE_URL + 'sheet-guide.html'} target="_blank" rel="noopener">題庫說明</a>。已經用 Apps Script（GAS）做題庫的老師，也可以貼結尾是 <code>/exec</code> 的網址。題目由瀏覽器直接向 Google 讀取；網址只記在這台裝置。</p>
            </form>
            <p role="status" className={sheetState.error ? 'sheet-error' : 'sheet-status'}>
              {sheetState.error || (sheet && !sheetCurrent && !sheetState.loading ? '網址改過了，按「讀取」讀這個網址的題庫。'
                : sheetCurrent && sheet ? `已讀到${sheet.title ? `「${sheet.title}」` : '你的試算表'}，共 ${sheet.decks.length} 個套組。${sheet.droppedSets ? `最多讀 30 個分頁，後面 ${sheet.droppedSets} 個沒有讀進來。` : ''}` : '')}
            </p>
            {sheet && sheetCurrent && <div className="opts" role="group" aria-label="套組">
              {sheet.decks.map((d, i) => (
                <button key={i} className="opt" aria-pressed={setIndex === i} onClick={() => setSetIndex(i)}>
                  <span className="tick"><Icon name="check" size={16} /></span>
                  <span>
                    {d.name}
                    <span className="s">{d.cards.length} 題{d.contributors.length ? `・${d.contributors.slice(0, 3).join('、')}${d.contributors.length > 3 ? ' 等' : ''}分享` : ''}{!d.playable ? '・⚠ 有主題還沒有題目' : fewCards(d.countsByTheme) ? '・題目較少，同一題會常出現' : ''}</span>
                  </span>
                </button>
              ))}
            </div>}
            {sheetDeck && sheetDeck.issues.length > 0 && <details className="sheet-issues">
              <summary>「{sheetDeck.name}」有 {sheetDeck.issues.length} 個地方要改</summary>
              <ul>{sheetDeck.issues.slice(0, 30).map((issue, i) => <li key={i}>第 {issue.row} 列：{issue.message}</li>)}</ul>
            </details>}
          </div> : <div className="opts" role="group" aria-label="題庫卷別">
            {decks.map((d) => (
              <button
                key={d.key}
                className="opt"
                aria-pressed={deckKey === d.key}
                onClick={() => setDeckKey(d.key)}
              >
                <span className="tick"><Icon name="check" size={16} /></span>
                <span>
                  {d.title}
                  {!d.playable && (
                    <span className="s">⚠ 部分主題題數不足 5 張</span>
                  )}
                </span>
              </button>
            ))}
          </div>}
          <div className="themerow">
            <span style={{ fontSize: 15, color: 'var(--muted)' }}>棋盤主題：</span>
            {SLOTS.map((s) => {
              const k = s.id.toLowerCase();
              return (
                <span
                  key={s.id}
                  className="themepill"
                  style={{ background: `var(--${k})`, color: `var(--${k}-ink)`, borderColor: `var(--${k}-edge)` }}
                >
                  <Icon name={SLOT_ICON[s.id]} size={18} />
                  {themeNames[s.id].name}
                </span>
              );
            })}
          </div>
        </section>

        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="chats" size={18} />第 2 步　選遊玩方式</h2>
          <div className="opts" role="group" aria-label="遊玩方式">
            {MODES.map((m) => (
              <button key={m.id} className="opt" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                <span className="tick"><Icon name="check" size={16} /></span>
                <span>{m.label}<span className="s">{m.hint}</span></span>
              </button>
            ))}
          </div>
          <h3 className="eyebrow sub">玩幾回合</h3>
          <div className="opts" role="group" aria-label="回合數">
            {TURN_CHOICES.map((n) => (
              <button key={n} className="opt" aria-pressed={turns === n} onClick={() => setTurns(n)}>
                <span className="tick"><Icon name="check" size={16} /></span>
                <span>{n} 回合{n === 16 && <span className="s">預設</span>}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="users" size={18} />第 3 步　選玩家人數</h2>
          <div className="opts" role="group" aria-label="玩家人數">
            {([1, 2, 3, 4] as const).map((n) => (
              <button key={n} className="opt" aria-pressed={count === n} onClick={() => setCount(n)}>
                <span className="tick"><Icon name="check" size={16} /></span>
                <span>{n} 人</span>
              </button>
            ))}
          </div>
        </section>

        <section className="clay sec">
          <h2 className="eyebrow"><Icon name="self" size={18} />第 4 步　選角色、取名字</h2>
          <div className="plist">
            {activePlayers.map((p, i) => (
              <div className="prow" key={i}>
                <div className="no" aria-hidden="true">{i + 1}</div>
                <div className="fields">
                  <label className="namelab" htmlFor={`nm${i}`}>
                    玩家 {i + 1} 的名字
                    <input
                      type="text"
                      id={`nm${i}`}
                      maxLength={8}
                      placeholder={`玩家 ${i + 1}`}
                      value={p.name}
                      autoComplete="off"
                      onChange={(e) => setName(i, e.target.value)}
                    />
                  </label>
                  <div className="pet-picker">
                    <div className="pet-tabs" role="group" aria-label={`玩家 ${i + 1} 的動物分類`}>
                      {PET_GROUPS.map((group, g) => (
                        <button type="button" key={group.label} className="pet-tab" aria-pressed={groups[i] === g}
                          onClick={() => setGroups((gs) => gs.map((value, idx) => (idx === i ? g : value)))}>{group.label}</button>
                      ))}
                    </div>
                    <div className="avs" role="group" aria-label={`玩家 ${i + 1} 的角色：${PET_GROUPS[groups[i]].label}`}>
                      {PET_GROUPS[groups[i]].ids.map((a) => {
                        const disabled = taken.includes(a) && p.avatarId !== a;
                        return (
                          <button
                            type="button"
                            key={a}
                            className="av pet"
                            aria-pressed={p.avatarId === a}
                            disabled={disabled}
                            aria-label={PET_NAME[a] + (disabled ? '（已被選走）' : '')}
                            onClick={() => setAvatar(i, a)}
                          >
                            <img src={petIcon(a)} alt="" width={64} height={64} />
                            <span>{PET_NAME[a]}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="pet-chosen">目前角色：<img src={petIcon(p.avatarId)} alt="" width={28} height={28} />{PET_NAME[p.avatarId]}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <p className="warn" role="alert">{warn && (<><Icon name="info" size={20} />{warn}</>)}</p>
      <div className="startrow">
        <button className="btn lg accent" onClick={start}>
          <Icon name="play" size={28} />開始遊戲
        </button>
      </div>
    </main>
  );
}
