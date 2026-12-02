import { useEffect, useRef, useState } from 'react';
import { Icon } from '../common/Icon';
import { Avatar } from '../common/Avatar';
import { Tile } from './Tile';
import { boardOf } from '../../domain/board.geometry';
import { useGameStore } from '../../store/gameStore';
import type { GameState } from '../../domain/types';

const PIP: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export function Board({ state }: { state: GameState }) {
  const board = boardOf(state.layout);
  const litTile = useGameStore((s) => s.litTile);
  const landTile = useGameStore((s) => s.landTile);
  const displayDie = useGameStore((s) => s.displayDie);
  const dieRolling = useGameStore((s) => s.dieRolling);
  const rollDice = useGameStore((s) => s.rollDice);
  const floatScore = useGameStore((s) => s.floatScore);

  const panelRef = useRef<HTMLDivElement>(null);
  const [floatPos, setFloatPos] = useState<{ left: number; top: number } | null>(null);

  const p = state.players[state.currentPlayerIndex];
  const idle = state.phase === 'IDLE';
  const on = PIP[displayDie] || [];
  const hintline =
    idle ? '點擊按鈕擲骰子！' : state.phase === 'TURN_END' ? state.players.length === 1 ? '按「下一回合」繼續' : '按「換下一位」繼續' : '進行中……';

  useEffect(() => {
    if (!floatScore) return;
    const host = panelRef.current;
    const tileEl = document.getElementById('tile' + p.position);
    if (host && tileEl) {
      const hb = host.getBoundingClientRect();
      const tb = tileEl.getBoundingClientRect();
      setFloatPos({ left: tb.left - hb.left + tb.width / 2 - 34, top: tb.top - hb.top - 14 });
    }
    const t = setTimeout(() => setFloatPos(null), 1400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floatScore?.seq]);

  return (
    <div className="clay boardpanel" ref={panelRef}>
      <div className="board" id="board">
        {board.map((t) => (
          <Tile key={t.index} tile={t} state={state} lit={litTile === t.index} landed={landTile === t.index} />
        ))}
        <div className="center">
          <div className="who" id="who">
            輪到<span className="pill"><Avatar id={p.avatarId} size={40} />{p.name}</span>
          </div>
          <p className="hintline" id="hintline">{hintline}</p>
          <div className={'die' + (dieRolling ? ' rolling' : '')} id="die" role="img" aria-label={`骰子：${displayDie} 點`}>
            {Array.from({ length: 9 }).map((_, i) => (
              <i key={i} className={on.includes(i) ? 'on' : ''} />
            ))}
          </div>
          <button className="rollbtn" id="btnRoll" disabled={!idle} onClick={() => rollDice()}>
            <Icon name="dice" size={30} />擲骰子
          </button>
        </div>
      </div>
      {floatScore && floatPos && (
        <div className={'floatscore' + (floatScore.stamp ? ' stamped' : '')} style={{ left: floatPos.left, top: floatPos.top }}>
          {floatScore.stamp && <Icon name="stamp" size={24} />}+{floatScore.pts}
        </div>
      )}
    </div>
  );
}
