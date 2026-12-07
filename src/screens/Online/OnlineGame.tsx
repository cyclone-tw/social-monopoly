import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { SLOTS, themeNameFor } from '../../domain/themes.config';
import type { ThemeId } from '../../domain/types';
import Celebration from './Celebration';
import type { Burst } from './Celebration';
import type { BoardFx, TileOrigin } from './Board3D';
import { PAWN_COLORS } from './pawnColors';
import RecordsPanel from './RecordsPanel';
import { sfx, setSoundEnabled, soundEnabled, unlockSound } from './sfx';
import { useRollAnimation } from './useRollAnimation';
import { canSpeak, speak, useStopSpeechOnChange } from '../../lib/speech';
import { setZhuyin, useZhuyin } from '../../lib/zhuyin';
import { Icon } from '../../components/common/Icon';
import { PET_NAME, petFor, petIcon, seatPet } from '../../domain/pets';
import type { Seat, Snapshot, OnlineGame as Game, Outcome } from './roomClient';
import type { ThemeNames } from './localRoom';

const Board3D = lazy(() => import('./Board3D'));
const THEME_COLORS: Record<ThemeId, string> = { S1: '#f8a65d', S2: '#5fc7a6', S3: '#6fa8f0', S4: '#e58ac4', S5: '#f2cf3f' };
const tfOptions = ['適合', '不適合'];
const choicesOf = (card: { type: string; options?: string[] }) => card.options?.length ? card.options : card.type === 'truefalse' ? tfOptions : [];

/** 同一台裝置輪流玩時，外層提供的控制：上一步、結束本局與本局紀錄。 */
export type LocalTools = { undo: ReactNode; bar: ReactNode; finish: ReactNode };

type Props = {
  seat?: Seat;
  snapshot: Snapshot;
  game: Game;
  enabled: boolean;
  send: (type: string, fields?: Record<string, unknown>) => void;
  local?: LocalTools;
  /** 自訂題庫的主題名稱；內建卷不用給。 */
  themeNames?: ThemeNames;
  /** 同機遊玩時每位玩家選的動物；跨裝置房間依加入順序配。 */
  animals?: string[];
};

const letter = (i: number) => String.fromCharCode(65 + i);

/** 小喇叭：只念旁邊這一段（題目、某個選項或提示）。 */
function SpeakButton({ text, label }: { text: string; label: string }) {
  if (!canSpeak()) return null;
  return <button type="button" className="online-speak" aria-label={label} title={label}
    onClick={() => speak(text)}><Icon name="speaker" size={22} /></button>;
}

// 立體骰子按鈕的三個看得到的面：正面 5、上面 1、右面 3（3×3 格裡哪幾格有點）
const DICE_FACES: Record<string, number[]> = { front: [0, 2, 4, 6, 8], top: [4], right: [0, 4, 8] };

function DiceButton({ ready, disabled, onRoll }: { ready: boolean; disabled: boolean; onRoll: () => void }) {
  return <button type="button" className={'online-dice-btn' + (ready ? ' ready' : '')} disabled={disabled} onClick={onRoll}>
    <span className="online-dice-cube" aria-hidden="true">
      {Object.entries(DICE_FACES).map(([face, pips]) => <span key={face} className={'online-dice-face ' + face}>
        {Array.from({ length: 9 }, (_, i) => <i key={i} className={pips.includes(i) ? 'on' : undefined} />)}
      </span>)}
    </span>
    <span className="online-dice-label">擲骰子</span>
  </button>;
}

function ZhuyinToggle() {
  const on = useZhuyin();
  return <button type="button" className="online-secondary online-zhuyin-toggle" aria-pressed={on} onClick={() => setZhuyin(!on)}>
    {on ? '注音：開' : '注音：關'}</button>;
}

const ThemeNamesContext = createContext<ThemeNames | undefined>(undefined);
const useThemeName = (deck: string) => {
  const names = useContext(ThemeNamesContext);
  return (id: ThemeId) => themeNameFor(deck, id, names);
};

/** 依遊戲狀態變化觸發音效、撒花與 3D 特效；重新整理時不重播。 */
function useGameEffects(game: Game, animation: ReturnType<typeof useRollAnimation>) {
  const [burst, setBurst] = useState<Burst | null>(null);
  const [fx, setFx] = useState<BoardFx | null>(null);
  const [shakeKey, setShakeKey] = useState('');
  const outcomeKey = game.outcome ? `${game.turn}-${game.outcome.playerIndex}-${game.outcome.cardId}` : '';
  const feedbackKey = game.feedback && game.openCard ? `${game.openCard.card.id}-${game.task?.attempt}` : '';
  const cardKey = game.openCard ? `${game.openCard.card.id}-${game.lastRoll?.revision}` : '';
  const seen = useRef({ outcome: outcomeKey, feedback: feedbackKey, card: cardKey, roll: game.lastRoll?.revision, step: -1 });

  useEffect(() => {
    if (game.lastRoll?.revision === seen.current.roll) return;
    seen.current.roll = game.lastRoll?.revision;
    if (animation?.spin != null) sfx.dice();
  }, [game.lastRoll?.revision, animation?.spin]);

  const step = animation && animation.spin == null ? Math.floor(animation.position) : -1;
  useEffect(() => {
    if (step >= 0 && step !== seen.current.step) sfx.step();
    seen.current.step = step;
  }, [step]);

  useEffect(() => {
    if (!cardKey || animation || cardKey === seen.current.card) return;
    seen.current.card = cardKey;
    sfx.card();
  }, [cardKey, animation]);

  useEffect(() => {
    if (!feedbackKey || feedbackKey === seen.current.feedback || !game.feedback) return;
    seen.current.feedback = feedbackKey;
    sfx.wrong();
    setShakeKey(feedbackKey);
    setFx({ key: 'w' + feedbackKey, kind: 'wrong', playerIndex: game.currentPlayer, color: '#9aa3a8' });
    setBurst({ key: 'w' + feedbackKey, kind: 'wrong' });
  }, [feedbackKey, game.feedback, game.currentPlayer]);

  useEffect(() => {
    const outcome = game.outcome;
    if (!outcome || outcomeKey === seen.current.outcome) return;
    seen.current.outcome = outcomeKey;
    const color = THEME_COLORS[outcome.theme];
    const success = outcome.kind === 'correct' || (outcome.kind === 'teacher' && outcome.result !== 'retry');
    if (success) {
      sfx.correct();
      if (outcome.stamp) sfx.stamp();
      setBurst({ key: outcomeKey, kind: outcome.stamp ? 'stamp' : 'correct', colors: [color] });
      setFx({ key: outcomeKey, kind: outcome.stamp ? 'stamp' : 'correct', playerIndex: outcome.playerIndex, color });
    } else if (outcome.kind === 'practice') {
      sfx.practice();
      if (outcome.stamp) sfx.stamp();
      setBurst({ key: outcomeKey, kind: 'practice', colors: [color] });
      setFx({ key: outcomeKey, kind: 'practice', playerIndex: outcome.playerIndex, color });
    } else {
      sfx.reveal();
      setShakeKey(outcomeKey);
      setFx({ key: outcomeKey, kind: 'revealed', playerIndex: outcome.playerIndex, color });
    }
  }, [outcomeKey, game.outcome]);

  return { burst, fx, shakeKey };
}

export default function OnlineGame({ themeNames, ...props }: Props) {
  return <ThemeNamesContext.Provider value={themeNames}><GameView {...props} /></ThemeNamesContext.Provider>;
}

function GameView({ seat, snapshot, game, enabled, send, local, animals }: Omit<Props, 'themeNames'>) {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [sound, setSound] = useState(soundEnabled);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    media.addEventListener('change', onChange);
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      media.removeEventListener('change', onChange);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const animation = useRollAnimation(game.lastRoll, reduced);
  const tileOrigin: TileOrigin = useRef(null);
  const { burst, fx, shakeKey } = useGameEffects(game, animation);
  const positions = game.players.map((p, i) => i === animation?.playerIndex ? animation.position : p.position);
  const active = game.players[game.currentPlayer];
  const shared = Boolean(snapshot.local);
  const yourTurn = shared || game.currentPlayer === snapshot.playerIndex;
  const themeName = useThemeName(game.deck);
  const canAct = enabled && !animation;
  const die = game.lastRoll?.points ?? 1;
  const online = snapshot.room.players[game.currentPlayer]?.online;
  // 學生加入時選的動物；舊房間沒有記錄時，同機用設定頁選的，跨裝置依座位配。
  const pets = game.players.map((p, i) => petFor(p.pet) ?? petFor(animals?.[i]) ?? seatPet(i));
  const tileName = (position: number) => {
    const theme = game.layout[position];
    return position === 0 ? '起點' : theme ? themeName(theme) : '自主挑戰';
  };

  if (game.phase === 'finished') {
    const ordered = [...game.players].sort((a, b) => b.stamps.length - a.stamps.length || b.score - a.score);
    return <div className="online-game online-finished">
      <Celebration burst={{ key: 'finish', kind: 'stamp' }} reduced={reduced} />
      <section className="online-panel online-pop">
        <h2>本局成果</h2>
        <p>共 {game.turn} 回合。每位玩家完成的任務如下。</p>
        <ul className="online-players">
          {ordered.map((player) => <li key={player.name}><strong>{player.name}</strong>
            <span className="online-stamps">{SLOTS.map(({ id }) => <i key={id} style={{ background: player.stamps.includes(id) ? THEME_COLORS[id] : '#e6ece9' }} />)}</span>
            <span>{player.stamps.length} 枚印章 · {player.score} 分</span></li>)}
        </ul>
      </section>
      {local ? local.finish : snapshot.isHost && seat && <RecordsPanel seat={seat} revision={game.revision} open />}
    </div>;
  }

  // 學生端與同機遊玩都用全螢幕題目卡的版面；教師端題目在側欄。
  const student = !snapshot.isHost || shared;
  const taskNode = game.openCard && !animation ? <TaskPanel key={game.openCard.card.id + ':' + game.lastRoll?.revision}
    game={game} isHost={snapshot.isHost} shared={shared} yourTurn={yourTurn} enabled={canAct} send={send} shakeKey={shakeKey} /> : null;
  const outcomeKey = game.outcome ? `${game.turn}-${game.outcome.playerIndex}-${game.outcome.cardId}` : '';
  const outcomeNode = game.phase === 'turn_end' && game.outcome ? <OutcomePanel key={outcomeKey} game={game} outcome={game.outcome}
    isHost={snapshot.isHost} enabled={canAct} send={send} shake={shakeKey === outcomeKey}
    next={student ? <button type="button" className="online-next" disabled={!canAct || !yourTurn} onClick={() => send('next')}>
      {yourTurn ? '換下一位' : '等待 ' + active.name + ' 換下一位'}</button> : null} /> : null;
  const overlayOpen = student && Boolean(taskNode || outcomeNode);

  const board = (
    <section className="online-panel online-board-panel" inert={overlayOpen}>
      <div className="online-hud online-hud-top">
        <div className="online-row">
          <h2>第 {game.turn} / {game.turnLimit} 回合 <span className="online-mode">{game.mode === 'self' ? '自主練習' : '教師帶領'}</span></h2>
          <div className="online-toggles">
            <label className="online-motion"><input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); setSoundEnabled(e.target.checked); }} />音效</label>
            <label className="online-motion"><input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} />減少動畫</label>
            {student && <FullscreenButton />}
          </div>
        </div>
        <p className="online-turn" role="status">
          <span className="online-dot" style={{ background: PAWN_COLORS[game.currentPlayer % PAWN_COLORS.length] }} aria-hidden="true" />
          {yourTurn && !shared ? '輪到你了！' : '輪到 ' + active.name}
          {animation?.spin != null ? ' · 骰子滾動中…' : animation ? ' · 擲出 ' + die + ' 點' : game.lastRoll && game.lastRoll.playerIndex === game.currentPlayer && game.phase !== 'roll'
            ? ' · 擲出 ' + die + ' 點，走到第 ' + active.position + ' 格（' + tileName(active.position) + '）' : ''}
        </p>
      </div>
      <Suspense fallback={<p>正在載入棋盤……</p>}>
        <Board3D layout={game.layout} positions={positions} active={game.currentPlayer} die={die}
          spin={animation?.spin ?? null} fx={fx} reduced={reduced} originRef={tileOrigin} zoomable={student} animals={pets}
          onDieClick={game.phase === 'roll' && yourTurn && canAct ? () => send('roll') : undefined} />
      </Suspense>
      {/* 3D 棋盤是圖像，螢幕報讀改念這份文字版 */}
      <div className="sr">
        <h3>棋盤位置</h3>
        <ul>{game.players.map((p, i) => <li key={p.name}>{p.name}{i === game.currentPlayer ? '（現在輪到）' : ''}：第 {p.position} 格，{tileName(p.position)}，{p.stamps.length} 枚印章</li>)}</ul>
      </div>
      <div className="online-hud online-hud-bottom">
        {student && <ul className="online-score-strip" aria-label="玩家分數與印章">
          {game.players.map((p, i) => <li key={p.name} className={(i === game.currentPlayer ? 'now ' : '') + (i === snapshot.playerIndex ? 'me' : '')}>
            <img className="online-pet" src={petIcon(pets[i])} alt="" width={36} height={36}
              style={{ borderColor: PAWN_COLORS[i % PAWN_COLORS.length] }} />
            <strong>{p.name}{i === snapshot.playerIndex ? '（你）' : ''}<span className="sr">（{PET_NAME[pets[i]]}）</span></strong>
            <span className="online-stamps" aria-label={p.stamps.length + ' 枚印章'}>
              {SLOTS.map(({ id }) => <i key={id} className={p.stamps.includes(id) ? 'on' : undefined}
                style={{ background: p.stamps.includes(id) ? THEME_COLORS[id] : '#e6ece9' }} />)}
            </span>
            <span>{p.score} 分</span>
          </li>)}
        </ul>}
        <div className="online-row online-board-actions">
          <p>所在格 {animation ? Math.floor(animation.position) : active.position}
            {!animation && ' · ' + tileName(active.position)}
          </p>
          {game.phase === 'roll' && <DiceButton ready={yourTurn && canAct} disabled={!canAct || !yourTurn} onRoll={() => send('roll')} />}
          {game.phase === 'turn_end' && !student && <button type="button" disabled={!canAct} onClick={() => send('next')}>換下一位</button>}
        </div>
      </div>
      {game.phase === 'choose' && !animation && (
        <div className="online-picks">
          <h3>選一個主題挑戰</h3>
          {yourTurn ? <div className="online-actions">
            {SLOTS.filter(({ id }) => active.stamps.length === SLOTS.length || !active.stamps.includes(id)).map(({ id }) =>
              <button type="button" key={id} className="online-theme-pick" style={{ background: THEME_COLORS[id] }} disabled={!canAct}
                onClick={() => send('choose', { theme: id })}>{themeName(id)}</button>)}
          </div> : <p>等待 {active.name} 選擇主題。</p>}
        </div>
      )}
      {local && <details className="online-hud online-hud-menu">
        <summary>選單</summary>
        {local.bar}
      </details>}
    </section>
  );

  if (student) return (
    <div className="online-game online-student online-immersive">
      <Celebration burst={burst} reduced={reduced} />
      {board}
      {overlayOpen && <TaskOverlay key={game.turn + '-' + game.currentPlayer + '-' + game.lastRoll?.revision} origin={tileOrigin} reduced={reduced}>
        {taskNode}{outcomeNode}{local?.undo}
      </TaskOverlay>}
    </div>
  );

  return (
    <div className="online-game">
      <Celebration burst={burst} reduced={reduced} />
      {board}
      <aside className="online-stack">
        {taskNode}
        {outcomeNode}
        <section className="online-panel">
          <h2>玩家與印章</h2>
          <ul className="online-players">
            {game.players.map((p, i) => <li key={p.name} className={i === game.currentPlayer ? 'online-active' : undefined}>
              <span className="online-dot" style={{ background: PAWN_COLORS[i % PAWN_COLORS.length] }} aria-hidden="true" />
              <strong>{p.name}</strong>
              <span className="online-stamps" aria-label={p.stamps.length + ' 枚印章'}>
                {SLOTS.map(({ id }) => <i key={id} className={p.stamps.includes(id) ? 'on' : undefined}
                  style={{ background: p.stamps.includes(id) ? THEME_COLORS[id] : '#e6ece9' }} />)}
              </span>
              <span className="online-score">{p.score} 分</span>
              {!snapshot.room.players[i]?.online && <span>離線</span>}
            </li>)}
          </ul>
          <div className="online-actions">
            <button type="button" className="online-secondary" disabled={!canAct} onClick={() => {
              if (!online || window.confirm('要略過這位玩家的回合嗎？')) send('skip');
            }}>略過這回合</button>
            <button type="button" className="online-secondary" disabled={!canAct} onClick={() => {
              if (window.confirm('要結束本局並顯示成果嗎？')) send('finish');
            }}>結束本局</button>
          </div>
        </section>
        {seat && <RecordsPanel seat={seat} revision={game.revision} />}
      </aside>
    </div>
  );
}

/** 全螢幕按鈕：平板上把棋盤畫面放到最大（瀏覽器不支援時不顯示）。 */
function FullscreenButton() {
  const [on, setOn] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const sync = () => setOn(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return <button type="button" className="online-secondary online-fullscreen" aria-pressed={on} onClick={() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => { /* 使用者或瀏覽器拒絕時維持原樣 */ });
  }}>{on ? '離開全螢幕' : '全螢幕'}</button>;
}

/** 學生端：題目卡從棋子落點的格子放大成全螢幕，背後棋盤變暗。 */
function TaskOverlay({ origin, reduced, children }: { origin: TileOrigin; reduced: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [from] = useState(() => {
    const point = origin.current;
    return point ? { x: point.x - window.innerWidth / 2, y: point.y - window.innerHeight / 2 } : { x: 0, y: 0 };
  });
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  return <div className={'online-overlay' + (reduced ? ' calm' : '')} role="dialog" aria-modal="true" aria-label="任務卡">
    <div ref={box} tabIndex={-1} className="online-overlay-card"
      style={{ '--from-x': from.x + 'px', '--from-y': from.y + 'px' } as CSSProperties}>
      {children}
    </div>
  </div>;
}

function useCountdown(ms: number) {
  const [deadline] = useState(() => performance.now() + ms);
  const [left, setLeft] = useState(ms);
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setInterval(() => setLeft(Math.max(0, deadline - performance.now())), 200);
    return () => window.clearInterval(id);
  }, [deadline, left]);
  return left;
}

function TaskPanel({ game, isHost, shared, yourTurn, enabled, send, shakeKey }: {
  game: Game; isHost: boolean; shared: boolean; yourTurn: boolean; enabled: boolean; send: Props['send']; shakeKey: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const themeName = useThemeName(game.deck);
  const thinkLeft = useCountdown(game.task?.thinkMs ?? 0);
  useStopSpeechOnChange(game.openCard ? `${game.turn}-${game.currentPlayer}-${game.openCard.card.id}` : null);
  const zhuyin = useZhuyin();
  // 老師試算表裡的圖片網址可能失效：載不到就整個拿掉圖片欄，不留破圖或空白
  const [brokenImage, setBrokenImage] = useState('');
  if (!game.openCard) return null;
  const { card, theme } = game.openCard;
  const scene = card.image && card.image !== brokenImage ? card.image : '';
  const choices = choicesOf(card);
  const tried = game.task?.tried ?? [];
  const feedback = game.feedback;
  const submitted = game.submission;
  const selfMode = game.mode === 'self';
  const waitingTeacher = !card.autoCheck && !selfMode;
  const shaking = feedback && shakeKey === `${card.id}-${game.task?.attempt}`;
  const thinking = thinkLeft > 0;
  const verb = card.type === 'perform' ? '演練' : '分享';
  const speech = () => speak([card.scenario, ...choices.map((choice, i) => letter(i) + '，' + choice)].join('。'));
  const submitChoice = () => {
    if (selected === null) return;
    send('submit', { option: selected });
    setSelected(null);
  };

  return (
    <section className={'online-panel online-task online-pop' + (shaking ? ' online-shake' : '') + (zhuyin ? ' zhuyin' : '')} style={{ borderTop: '8px solid ' + THEME_COLORS[theme] }}>
      <div className="online-row">
        <h2>{themeName(theme)}</h2>
        <div className="online-actions">
          <ZhuyinToggle />
          {canSpeak() && <button type="button" className="online-secondary" onClick={speech}>
            <Icon name="speaker" size={20} />{choices.length ? '全部朗讀' : '朗讀題目'}</button>}
        </div>
      </div>
      <div className={'online-task-body' + (scene ? ' has-scene' : '')}>
      {scene && <img className="online-scene" src={scene} alt="" referrerPolicy="no-referrer" onError={() => setBrokenImage(scene)} />}
      <div className="online-task-main">
      <div className="online-says"><p className="online-scenario">{card.scenario}</p><SpeakButton text={card.scenario} label="朗讀題目" /></div>

      {feedback && <div className="online-feedback online-wrong" role="alert">
        <strong>再想想看！「{choices[feedback.option]}」不是最好的做法。</strong>
        {feedback.wrongWhy && <p>{feedback.wrongWhy}</p>}
        {card.scaffolds?.length > 0 && <p>已經幫你打開提示，看完再選一次。</p>}
      </div>}
      {card.scaffolds?.map((hint) => <div className="online-says" key={hint.level}><p className="online-hint">提示 {hint.level} · {hint.text}</p>
        <SpeakButton text={hint.text} label={`朗讀提示 ${hint.level}`} /></div>)}

      {choices.length > 0 && (yourTurn && !submitted ? <div className="online-choices" role="radiogroup" aria-label="請選擇你的答案">
        {choices.map((choice, i) => {
          const wrong = tried.includes(i);
          return <div className="online-says" key={i}>
            <button type="button" role="radio" aria-checked={selected === i} disabled={!enabled || wrong}
              className={'online-choice-btn' + (selected === i ? ' selected' : '') + (wrong ? ' tried' : '')}
              onClick={() => setSelected(i)}>
              <span className="online-choice-mark" aria-hidden="true">{wrong ? '✕' : letter(i)}</span>{choice}
            </button>
            <SpeakButton text={letter(i) + '，' + choice} label={`朗讀選項 ${letter(i)}`} />
          </div>;
        })}
      </div> : <ol className="online-options">{choices.map((choice, i) => <li key={i} className={[
        tried.includes(i) ? 'tried' : '', isHost && card.accept?.includes(i) ? 'answer' : '',
      ].join(' ')}><span>{choice}{isHost && card.accept?.includes(i) ? '（參考答案）' : ''}</span>
        <SpeakButton text={letter(i) + '，' + choice} label={`朗讀選項 ${letter(i)}`} /></li>)}</ol>)}

      {yourTurn && !submitted && <>
        {!card.autoCheck && selfMode && <div className="online-guide">
          <p><strong>{card.type === 'perform' ? '演一演' : '說一說'}：</strong>{choices.length
            ? '選好以後，跟同伴或自己小聲說說為什麼這樣選。'
            : `請把答案說出來，或和同伴${verb}一次。`}</p>
          {card.completionCriteria && <p className="online-muted">做到了嗎？{card.completionCriteria}</p>}
        </div>}
        {waitingTeacher && !choices.length && <p>請先和老師口頭分享或演練，完成後再送出。</p>}
        <div className="online-actions">
          {card.hintsLeft > 0 && (selfMode || card.autoCheck) && <button type="button" className="online-secondary" disabled={!enabled}
            onClick={() => send('hint')}>看提示</button>}
          <button type="button" className={'online-submit' + (thinking ? ' thinking' : '')}
            disabled={!enabled || thinking || (choices.length > 0 && selected === null)}
            onClick={() => choices.length ? submitChoice() : send('submit')}>
            {thinking ? `想一想… ${Math.ceil(thinkLeft / 1000)}` : card.autoCheck ? '確定送出' : waitingTeacher
              ? (choices.length ? '送出答案' : '我已分享') : choices.length ? '我選好了，也說了理由' : `我已${verb}`}
          </button>
        </div>
      </>}
      {!yourTurn && !isHost && <p className="online-muted">等待 {game.players[game.currentPlayer].name} 作答。</p>}
      {submitted && <p className="online-hint" role="status">{submitted.option !== undefined
        ? '已選「' + choices[submitted.option] + '」，等待教師回饋。' : '已回報完成分享，等待教師回饋。'}</p>}

      {isHost && <div className="online-host-notes">
        {card.why && <p>答案說明 · {card.why}</p>}
        {card.completionCriteria && <p>觀察重點 · {card.completionCriteria}</p>}
        {card.correctCriteria && card.correctCriteria !== card.completionCriteria && <p>參考準則 · {card.correctCriteria}</p>}
        {card.autoCheck ? <p className="online-muted">這題由系統依正解立即回饋，作答後可補記觀察。</p>
          : selfMode ? <p className="online-muted">自主練習：學生自評完成後，可補記觀察。</p>
          : !submitted ? (shared ? null : <p>等待學生送出作答。</p>) : <div className="online-actions">
            <button type="button" disabled={!enabled} onClick={() => send('judge', { result: 'done' })}>完成任務</button>
            <button type="button" className="online-secondary" disabled={!enabled} onClick={() => send('judge', { result: 'hinted' })}>提示後完成</button>
            <button type="button" className="online-secondary" disabled={!enabled} onClick={() => send('judge', { result: 'retry' })}>再試一次</button>
          </div>}
      </div>}
      </div>
      </div>
    </section>
  );
}

const OBSERVE = [['independent', '獨立完成'], ['hinted', '提示後完成'], ['practice', '仍需練習']] as const;

function OutcomePanel({ game, outcome, isHost, enabled, send, shake, next }: {
  game: Game; outcome: Outcome; isHost: boolean; enabled: boolean; send: Props['send']; shake: boolean; next?: ReactNode;
}) {
  const player = game.players[outcome.playerIndex];
  const themeName = useThemeName(game.deck);
  const options = outcome.options;
  const success = outcome.kind === 'correct' || (outcome.kind === 'teacher' && outcome.result !== 'retry');
  const title = outcome.kind === 'correct' ? (outcome.attempts > 1 || outcome.hintLevel > 0 ? '答對了！越來越厲害！' : '答對了！太棒了！')
    : outcome.kind === 'revealed' ? '一起來看答案'
    : outcome.kind === 'practice' ? `完成${outcome.type === 'perform' ? '演練' : '練習'}！`
    : outcome.result === 'retry' ? '下次再試試' : outcome.result === 'hinted' ? '提示後完成！' : '任務完成！';
  const observed = game.lastTask?.observed;
  const zhuyin = useZhuyin();
  return (
    <section className={'online-panel online-outcome ' + (zhuyin ? 'zhuyin ' : '') + (success ? 'good online-pop' : outcome.kind === 'practice' ? 'practice online-pop' : 'retry') + (shake ? ' online-shake' : '')}
      role="status" style={{ borderTop: '8px solid ' + THEME_COLORS[outcome.theme] }}>
      <p className="online-outcome-badge" aria-hidden="true">{success ? '🎉' : outcome.kind === 'practice' ? '🌟' : '💡'}</p>
      <h2>{title}</h2>
      <p className="online-muted">{player.name} · {outcome.scenario}</p>
      {outcome.kind === 'revealed' && outcome.option !== null && <div className="online-feedback online-wrong">
        <strong>你選了「{options[outcome.option]}」</strong>
        {outcome.wrongWhy && <p>{outcome.wrongWhy}</p>}
      </div>}
      {outcome.accept && <div className="online-feedback online-right">
        <strong>{outcome.kind === 'correct' ? '你選了「' + options[outcome.option ?? 0] + '」' : '比較好的做法：' + outcome.accept.map((i) => '「' + options[i] + '」').join('或')}</strong>
        {outcome.why && <p>{outcome.why}</p>}
      </div>}
      {outcome.kind === 'practice' && <p className="online-muted">這是你自己回報完成的練習，老師可以再補充觀察。</p>}
      <p className="online-points">
        <span className="online-points-num">+{outcome.points} 分</span>
        {outcome.stamp && <span className="online-stamp-earned" style={{ background: THEME_COLORS[outcome.theme] }}>獲得「{themeName(outcome.theme)}」印章</span>}
        {outcome.kind === 'revealed' && <span>練習參與分</span>}
      </p>
      {isHost && <div className="online-observe">
        <p>教師觀察（另外記錄，不改分數）</p>
        {observed ? <p className="online-muted">已記錄：{OBSERVE.find(([key]) => key === observed)?.[1]}</p>
          : <div className="online-actions">{OBSERVE.map(([key, label]) =>
            <button type="button" key={key} className="online-secondary" disabled={!enabled} onClick={() => send('observe', { level: key })}>{label}</button>)}</div>}
      </div>}
      {next}
    </section>
  );
}
