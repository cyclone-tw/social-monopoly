import { lazy, Suspense, useState } from 'react';
import { SetupScreen } from './screens/Setup/SetupScreen';
import { saveLocalGame } from './screens/Online/localRoom';
import type { LocalGame } from './screens/Online/localRoom';

const OnlineScreen = lazy(() => import('./screens/Online/OnlineScreen'));
const LocalGameScreen = lazy(() => import('./screens/Online/LocalGameScreen'));
const onlineEnabled = import.meta.env.MODE === 'worker';
const query = new URLSearchParams(location.search);

type View = 'setup' | 'game';

export default function App() {
  if (onlineEnabled && (query.has('online') || query.has('room'))) {
    return <Suspense fallback={<main aria-busy="true">正在載入房間……</main>}><OnlineScreen /></Suspense>;
  }
  return <LocalApp />;
}

/** 同一台裝置輪流玩：和跨裝置房間共用 3D 棋盤與規則（見 screens/Online/localRoom.ts）。 */
function LocalApp() {
  const [view, setView] = useState<View>('setup');
  const [game, setGame] = useState<LocalGame | null>(null);

  return (
    <>
      {view === 'setup' && <SetupScreen onlineEnabled={onlineEnabled} onStart={(next) => {
        saveLocalGame(next);
        setGame(next);
        setView('game');
      }} />}
      {view === 'game' && game && (
        <Suspense fallback={<main aria-busy="true">正在載入棋盤……</main>}>
          <LocalGameScreen key={game.game.sessionId} initial={game} onExit={() => setView('setup')} />
        </Suspense>
      )}
    </>
  );
}
