import { Avatar } from '../common/Avatar';
import { Passport } from '../Passport/Passport';
import { ranked } from '../../domain/ranking';
import { doneCount } from '../../domain/passport';
import type { GameState } from '../../domain/types';

export function Leaderboard({ state }: { state: GameState }) {
  const rk = ranked(state.players);
  const curId = state.players[state.currentPlayerIndex].id;
  return (
    <div id="lb">
      {rk.map((p, i) => (
        <div className={'lbrow' + (p.id === curId ? ' cur' : '')} key={p.id} data-id={p.id}>
          <span className="rk">{i + 1}</span>
          <span className="fa"><Avatar id={p.avatarId} size={32} /></span>
          <span className="nm">
            {p.name}
            {p.id === curId && <span className="sr">（現在輪到）</span>}
            <small>完成 {doneCount(p)} 題 · {p.laps} 圈</small>
          </span>
          <span className="sc">{p.score}</span>
          <Passport player={p} themeNames={state.themeNames} />
        </div>
      ))}
    </div>
  );
}
