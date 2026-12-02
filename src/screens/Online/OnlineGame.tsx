import { lazy, Suspense, useEffect, useState } from 'react';
import { SLOTS, themeNameFor } from '../../domain/themes.config';
import { PAWN_COLORS } from './pawnColors';
import { useRollAnimation } from './useRollAnimation';
import type { Snapshot, OnlineGame as Game } from './roomClient';

const Board3D = lazy(() => import('./Board3D'));


type Props = {
  snapshot: Snapshot;
  game: Game;
  enabled: boolean;
  send: (type: string, fields?: Record<string, unknown>) => void;
};

export default function OnlineGame({ snapshot, game, enabled, send }: Props) {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const animation = useRollAnimation(game.lastRoll, reduced);
  const positions = game.players.map((p, i) => i === animation?.playerIndex ? animation.position : p.position);
  const active = game.players[game.currentPlayer];
  const yourTurn = game.currentPlayer === snapshot.playerIndex;
  const canAct = enabled && !animation;
  const die = game.lastRoll?.points ?? 1;
  const online = snapshot.room.players[game.currentPlayer]?.online;
  const activeTheme = game.layout[active.position];

  if (game.phase === 'finished') {
    const ordered = [...game.players].sort((a, b) => b.stamps.length - a.stamps.length || b.score - a.score);
    return <section className="online-panel">
      <h2>本局成果</h2>
      <p>共 {game.turn} 回合。每位玩家完成的任務如下。</p>
      <ul className="online-players">
        {ordered.map((player) => <li key={player.name}><strong>{player.name}</strong><span>{player.stamps.length} 枚印章 · {player.score} 分</span></li>)}
      </ul>
    </section>;
  }

  return (
    <div className="online-game">
      <section className="online-panel online-board-panel">
        <div className="online-row">
          <h2>第 {game.turn} / {game.turnLimit} 回合</h2>
          <label className="online-motion"><input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} />減少動畫</label>
        </div>
        <p className="online-turn" role="status">{yourTurn ? '輪到你了' : '輪到 ' + active.name}
          {animation?.spin != null ? ' · 骰子滾動中' : game.lastRoll && game.lastRoll.playerIndex === game.currentPlayer && game.phase !== 'roll'
            ? ' · 擲出 ' + die + ' 點' : ''}
        </p>
        <Suspense fallback={<p>正在載入棋盤……</p>}>
          <Board3D layout={game.layout} positions={positions} active={game.currentPlayer} die={die} spin={animation?.spin ?? null} />
        </Suspense>
        <div className="online-row online-board-actions">
          <p>所在格 {animation ? Math.floor(animation.position) : active.position}
            {!animation && (active.position === 0 ? ' · 起點' : activeTheme ? ' · ' + themeNameFor(game.deck, activeTheme) : ' · 自主挑戰')}
          </p>
          {game.phase === 'roll' && <button type="button" disabled={!canAct || !yourTurn} onClick={() => send('roll')}>擲骰子</button>}
          {game.phase === 'turn_end' && <button type="button" disabled={!canAct || (!yourTurn && !snapshot.isHost)} onClick={() => send('next')}>換下一位</button>}
        </div>
        {game.phase === 'choose' && !animation && (
          <div className="online-picks">
            <h3>選一個主題挑戰</h3>
            {yourTurn ? <div className="online-actions">
              {SLOTS.filter(({ id }) => active.stamps.length === SLOTS.length || !active.stamps.includes(id)).map(({ id }) =>
                <button type="button" key={id} disabled={!canAct} onClick={() => send('choose', { theme: id })}>{themeNameFor(game.deck, id)}</button>)}
            </div> : <p>等待 {active.name} 選擇主題。</p>}
          </div>
        )}
      </section>

      <aside className="online-stack">
        {game.openCard && !animation && <TaskPanel key={game.openCard.card.id + ':' + game.lastRoll?.revision + ':' + game.hintLevel}
          game={game} isHost={snapshot.isHost} yourTurn={yourTurn} enabled={canAct} send={send} />}
        <section className="online-panel">
          <h2>玩家與印章</h2>
          <ul className="online-players">
            {game.players.map((p, i) => <li key={p.name} className={i === game.currentPlayer ? 'online-active' : undefined}>
              <span className="online-dot" style={{ background: PAWN_COLORS[i % PAWN_COLORS.length] }} aria-hidden="true" />
              <strong>{p.name}</strong>
              <span>{p.stamps.length} / 5 · {p.score} 分</span>
              {!snapshot.room.players[i]?.online && <span>離線</span>}
            </li>)}
          </ul>
          {snapshot.isHost && <div className="online-actions">
            <button type="button" className="online-secondary" disabled={!canAct} onClick={() => {
              if (!online || window.confirm('要略過這位玩家的回合嗎？')) send('skip');
            }}>略過這回合</button>
            <button type="button" className="online-secondary" disabled={!canAct} onClick={() => {
              if (window.confirm('要結束本局並顯示成果嗎？')) send('finish');
            }}>結束本局</button>
          </div>}
        </section>
      </aside>
    </div>
  );
}

function TaskPanel({ game, isHost, yourTurn, enabled, send }: {
  game: Game; isHost: boolean; yourTurn: boolean; enabled: boolean; send: Props['send'];
}) {
  const [selected, setSelected] = useState<number | null>(null);
  if (!game.openCard) return null;
  const { card, theme } = game.openCard;
  const choices = card.options?.length ? card.options : card.type === 'truefalse' ? ['適合', '不適合'] : [];
  const submitted = game.submission;
  const speech = () => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance([card.scenario, ...choices].join('。'));
    utterance.lang = 'zh-TW';
    window.speechSynthesis.speak(utterance);
  };
  return (
    <section className="online-panel online-task">
      <h2>{themeNameFor(game.deck, theme)}</h2>
      <p className="online-scenario">{card.scenario}</p>
      {'speechSynthesis' in window && <button type="button" className="online-secondary" onClick={speech}>朗讀題目</button>}
      {card.scaffolds?.map((hint) => <p className="online-hint" key={hint.level}>提示 {hint.level} · {hint.text}</p>)}
      {choices.length > 0 && (
        yourTurn && !submitted ? <fieldset className="online-fieldset">
          <legend>請選擇你的答案</legend>
          {choices.map((choice, i) => <label className="online-choice" key={i}>
            <input type="radio" name="online-answer" checked={selected === i} disabled={!enabled} onChange={() => setSelected(i)} />{choice}
          </label>)}
        </fieldset> : <ol className="online-options">{choices.map((choice, i) => <li key={i}>{choice}</li>)}</ol>
      )}
      {yourTurn && !submitted && <>
        {!choices.length && <p>請先和老師口頭分享或演練，完成後再送出。</p>}
        <button type="button" disabled={!enabled || (choices.length > 0 && selected === null)} onClick={() => send('submit', { option: selected })}>
          {choices.length ? '送出答案' : '我已分享'}
        </button>
      </>}
      {submitted && <p className="online-hint" role="status">{submitted.option !== undefined
        ? '已選「' + choices[submitted.option] + '」，等待教師回饋。' : '已回報完成分享，等待教師回饋。'}</p>}
      {isHost && <>
        {card.completionCriteria && <p>觀察重點 · {card.completionCriteria}</p>}
        {card.correctCriteria && card.correctCriteria !== card.completionCriteria && <p>參考準則 · {card.correctCriteria}</p>}
        {!submitted ? <p>等待學生送出作答。</p> : <div className="online-actions">
          <button type="button" disabled={!enabled} onClick={() => send('judge', { result: 'done' })}>完成任務</button>
          <button type="button" className="online-secondary" disabled={!enabled} onClick={() => send('judge', { result: 'hinted' })}>提示後完成</button>
          <button type="button" className="online-secondary" disabled={!enabled} onClick={() => send('judge', { result: 'retry' })}>再試一次</button>
        </div>}
      </>}
    </section>
  );
}
