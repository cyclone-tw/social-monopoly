import { Icon } from '../../components/common/Icon';
import { Avatar } from '../../components/common/Avatar';
import { Passport } from '../../components/Passport/Passport';
import { SLOTS } from '../../domain/themes.config';
import { ranked } from '../../domain/ranking';
import { stampCount, doneCount } from '../../domain/passport';
import { useGameStore } from '../../store/gameStore';

export function ResultScreen({ onPlayAgain, onHome }: { onPlayAgain: () => void; onHome: () => void }) {
  const state = useGameStore((s) => s.state);
  const lastResult = useGameStore((s) => s.lastResult);
  const playAgain = useGameStore((s) => s.playAgain);

  if (!state) return null;
  const byStamps = lastResult?.endReason === 'stamps';
  const solo = state.players.length === 1;
  const rk = ranked(state.players);
  const podium = rk.slice(0, 3);
  const ordered = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium;
  const MEDAL = ['var(--gold-edge)', '#9AA3B8', '#B87333'];

  return (
    <main id="result">
      <header className="hero">
        <div className="badge"><Icon name="trophy" size={48} /></div>
        <h1>{solo ? '我的任務成果' : '遊戲結束！'}</h1>
        <p>
          {byStamps ? (solo ? '你集滿五色印章了' : '所有玩家都集滿五色印章了') : lastResult?.endReason === 'manual' ? '教師手動結束本局' : '達到回合上限，依已完成的主題數量結算'}
          　·　共 {state.turn} 回合 · {state.config.deck} 卷
        </p>
      </header>

      <div className="podium" style={{ gridTemplateColumns: `repeat(${ordered.length},1fr)`, maxWidth: ordered.length * 250 }}>
        {ordered.map((p) => {
          const i = rk.indexOf(p);
          return (
            <div className={'pod' + (i === 0 ? ' p1' : '')} key={p.id}>
              {!solo && <div className="medal" style={{ borderColor: MEDAL[i] || 'var(--line)', color: MEDAL[i] || 'var(--muted)' }}>{i + 1}</div>}
              <div className="fa"><Avatar id={p.avatarId} size={58} /></div>
              <div className="nm">{p.name}</div>
              <div className="sc">{p.score}</div>
              <div className="sub">印章 {stampCount(p)} / 5 · 完成 {doneCount(p)} 題</div>
              <Passport player={p} themeNames={state.themeNames} />
            </div>
          );
        })}
      </div>

      <div className="clay rwrap">
        <table className="rtable">
          <caption className="sr">最終成績表</caption>
          <thead>
            <tr>
              {!solo && <th scope="col">名次</th>}
              <th scope="col">玩家</th>
              <th scope="col">任務護照</th>
              <th scope="col" style={{ textAlign: 'right' }}>印章</th>
              <th scope="col" style={{ textAlign: 'right' }}>分數</th>
              <th scope="col" style={{ textAlign: 'right' }}>完成題數</th>
              <th scope="col">各主題答題數</th>
            </tr>
          </thead>
          <tbody>
            {rk.map((p, i) => (
              <tr key={p.id}>
                {!solo && <td className="n">{i + 1}</td>}
                <td><span className="pl"><Avatar id={p.avatarId} size={32} />{p.name}</span></td>
                <td><Passport player={p} themeNames={state.themeNames} /></td>
                <td className="n">{stampCount(p)} / 5</td>
                <td className="n">{p.score}</td>
                <td className="n">{doneCount(p)}</td>
                <td>
                  <div className="bars">
                    {SLOTS.map((s) => {
                      const n = p.history.filter((h) => h.themeId === s.id).length;
                      const k = s.id.toLowerCase();
                      return (
                        <div key={s.id}>
                          <div className="bar" style={{ height: Math.min(30, Math.max(4, n * 6)), background: `var(--${k})`, borderColor: `var(--${k}-edge)` }} />
                          <span className="sr">{state.themeNames[s.id]?.name} {n} 題</span>
                        </div>
                      );
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="barlegend">
        {SLOTS.map((s) => {
          const k = s.id.toLowerCase();
          return (
            <span key={s.id}>
              <i style={{ background: `var(--${k})`, borderColor: `var(--${k}-edge)` }} />
              {state.themeNames[s.id]?.name}
            </span>
          );
        })}
      </div>

      <div className="startrow">
        <button
          className="btn lg accent"
          onClick={() => {
            playAgain();
            onPlayAgain();
          }}
        >
          <Icon name="retry" size={26} />再玩一局
        </button>
        <button className="btn ghost" onClick={onHome}>
          <Icon name="home" size={24} />回到首頁
        </button>
      </div>
    </main>
  );
}
