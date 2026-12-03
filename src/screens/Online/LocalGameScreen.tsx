import { useEffect, useMemo, useState } from 'react';
import OnlineGame from './OnlineGame';
import RecordsPanel from './RecordsPanel';
import { errorMessage } from './roomClient';
import { localCommand, localRecords, localSnapshot, saveLocalGame, toResultRecord } from './localRoom';
import type { LocalGame } from './localRoom';
import { appendResult } from '../../repositories/resultsRepo';
import { loadSettings } from '../../repositories/settingsRepo';
import './online.css';

const UNDO_LIMIT = 20;

/**
 * 同一台裝置輪流玩：和跨裝置房間同一個 3D 畫面、同一套規則，只是所有玩家輪流用這台。
 * 每一步都存在這台裝置，重新整理或回首頁後可以接著玩；「上一步」可退回最近 20 步。
 */
export default function LocalGameScreen({ initial, onExit }: { initial: LocalGame; onExit: () => void }) {
  const [saved, setSaved] = useState(initial);
  const [history, setHistory] = useState<LocalGame[]>([]);
  const [error, setError] = useState('');
  const snapshot = useMemo(() => localSnapshot(saved), [saved]);
  const finished = saved.game.phase === 'finished';

  // 進行中的局存起來（可接續）；結束後清掉，成果已存進教師後台的「學習記錄」。
  useEffect(() => { saveLocalGame(finished ? null : saved); }, [saved, finished]);

  function send(type: string, fields: Record<string, unknown> = {}) {
    try {
      let next = localCommand(saved, type, fields);
      if (next.game.phase === 'finished' && !next.archived) {
        appendResult(toResultRecord(next), loadSettings().historyKeep);
        next = { ...next, archived: true };
      }
      setHistory([...history.slice(-(UNDO_LIMIT - 1)), saved]);
      setSaved(next);
      setError('');
    } catch (e) {
      setError(errorMessage((e as { code?: string }).code ?? ''));
    }
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0, -1));
    setSaved(previous);
    setError('');
  }

  const undoButton = <button type="button" className="online-secondary" disabled={!history.length} onClick={undo}>上一步</button>;
  const records = <RecordsPanel local={localRecords(saved)} revision={saved.game.revision} open={finished} />;
  const tools = {
    undo: <div className="online-actions online-local-undo">{undoButton}</div>,
    bar: <div className="online-local-bar">
      <div className="online-actions">
        {undoButton}
        <button type="button" className="online-secondary" onClick={() => {
          if (window.confirm('要結束本局並顯示成果嗎？')) send('finish');
        }}>結束本局</button>
        <button type="button" className="online-secondary" onClick={onExit}>回到首頁（之後可接著玩）</button>
      </div>
      {records}
    </div>,
    finish: <>
      {records}
      <div className="online-actions"><button type="button" onClick={onExit}>回到首頁</button></div>
    </>,
  };

  return <main className="online-page">
    <header className="online-top">
      <div>
        <p className="online-kicker">社交心任務 · 同一台輪流玩</p>
        <h1>{saved.deckTitle}</h1>
      </div>
    </header>
    {error && <p className="online-alert" role="alert">{error}</p>}
    {snapshot.game && <OnlineGame snapshot={snapshot} game={snapshot.game} enabled send={send} local={tools} themeNames={saved.themeNames}
      animals={saved.players.map((player) => player.avatarId)} />}
  </main>;
}
