import { useEffect } from 'react';
import { Icon } from '../../components/common/Icon';
import { Toast } from '../../components/common/Toast';
import { Board } from '../../components/Board/Board';
import { Leaderboard } from '../../components/Leaderboard/Leaderboard';
import { CardModal } from '../../components/TaskCard/CardModal';
import { ChoiceModal } from '../../components/TaskCard/ChoiceModal';
import { THEME_IDS } from '../../domain/themes.config';
import { stampCount } from '../../domain/passport';
import { useGameStore } from '../../store/gameStore';

export function GameScreen() {
  const state = useGameStore((s) => s.state);
  const reduceMotion = useGameStore((s) => s.reduceMotion);
  const toggleReduceMotion = useGameStore((s) => s.toggleReduceMotion);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const endTurn = useGameStore((s) => s.endTurn);
  const undo = useGameStore((s) => s.undo);
  const quit = useGameStore((s) => s.quit);
  const undoStack = useGameStore((s) => s.undoStack);
  const choiceOpen = useGameStore((s) => s.choiceOpen);
  const openCard = useGameStore((s) => s.openCard);
  const rollDice = useGameStore((s) => s.rollDice);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !document.querySelector('.scrim') &&
        state &&
        state.phase === 'IDLE' &&
        !/INPUT|TEXTAREA/.test((document.activeElement as HTMLElement)?.tagName || '')
      ) {
        e.preventDefault();
        rollDice();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state, rollDice]);

  if (!state) return null;

  const total = state.config.endCondition.turnLimit ?? 16;
  const got = state.players.reduce((n, x) => n + stampCount(x), 0);
  const need = state.players.length * THEME_IDS.length;
  const pct = Math.round((got / need) * 100);

  return (
    <main id="game">
      <aside className="side">
        <div className="clay lbcard">
          <h2><Icon name="trophy" size={22} />{state.players.length === 1 ? '我的任務進度' : '玩家排行榜'}</h2>
          <div className="progress">
            <div className="row">
              <span id="turnLabel">印章 {got} / {need}　·　第 {state.turn} / {total} 回合</span>
              <span id="deckTag">{state.config.deck} 卷</span>
            </div>
            <div
              className="track"
              role="progressbar"
              aria-label="印章收集進度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-valuetext={`已收集 ${got} 個印章，共需 ${need} 個`}
            >
              <i style={{ width: pct + '%' }} />
            </div>
            <p className="goal"><Icon name="stamp" size={15} />{state.players.length === 1 ? '集滿五色印章就結束遊戲' : '全部人集滿五色印章就結束遊戲'}</p>
          </div>
          <Leaderboard state={state} />
          <div className="sidebtns">
            <button className="btn danger" disabled={state.phase !== 'TURN_END'} onClick={endTurn}>
              <Icon name="next" size={24} />{state.players.length === 1 ? '下一回合' : '換下一位'}
            </button>
          </div>
          <div className="tinybar">
            <button className="tiny" disabled={!undoStack.length || state.phase !== 'IDLE'} onClick={undo}>
              <Icon name="undo" size={20} /><span>上一步</span>
            </button>
            <button className="tiny" aria-pressed={state.config.soundOn} onClick={toggleSound}>
              <Icon name={state.config.soundOn ? 'sound' : 'mute'} size={20} /><span>音效{state.config.soundOn ? '開' : '關'}</span>
            </button>
            <button className="tiny" aria-pressed={reduceMotion} onClick={toggleReduceMotion}>
              <Icon name="motion" size={20} /><span>動態{reduceMotion ? '低' : '正常'}</span>
            </button>
            <button
              className="tiny"
              aria-label="切換深淺色"
              onClick={() => {
                const r = document.documentElement;
                const now = r.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
                r.setAttribute('data-theme', now === 'dark' ? 'light' : 'dark');
              }}
            >
              <Icon name="sun" size={20} />
            </button>
            <button
              className="tiny"
              onClick={() => {
                if (confirm('要結束本局並看結算嗎？')) quit();
              }}
            >
              <Icon name="stop" size={20} /><span>結束本局</span>
            </button>
          </div>
        </div>
      </aside>
      <Board state={state} />
      {openCard && <CardModal state={state} />}
      {choiceOpen && !openCard && <ChoiceModal state={state} />}
      <Toast />
    </main>
  );
}
