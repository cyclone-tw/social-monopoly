import { lazy, Suspense, useEffect, useState } from 'react';
import { useGameStore } from './store/gameStore';
import { SetupScreen } from './screens/Setup/SetupScreen';
import { GameScreen } from './screens/Game/GameScreen';
import { ResultScreen } from './screens/Result/ResultScreen';
import { TeacherConsole } from './screens/TeacherConsole/TeacherConsole';

const OnlineScreen = lazy(() => import('./screens/Online/OnlineScreen'));
const onlineEnabled = import.meta.env.MODE === 'worker';
const query = new URLSearchParams(location.search);

type View = 'setup' | 'game' | 'result' | 'teacher';

export default function App() {
  if (onlineEnabled && (query.has('online') || query.has('room'))) {
    return <Suspense fallback={<main aria-busy="true">正在載入房間……</main>}><OnlineScreen /></Suspense>;
  }
  return <LocalApp />;
}

function LocalApp() {
  const [view, setView] = useState<View>('setup');
  const phase = useGameStore((s) => s.state?.phase);

  useEffect(() => {
    if (phase === 'GAME_OVER' && view === 'game') setView('result');
  }, [phase, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === 'T' && view === 'setup') {
        e.preventDefault();
        setView('teacher');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  return (
    <>
      <div id="live" className="sr" role="status" aria-live="polite" aria-atomic="true">
        {useGameStore((s) => s.live.msg)}
      </div>
      {view === 'setup' && <SetupScreen onlineEnabled={onlineEnabled} onPlay={() => setView('game')} onTeacher={() => setView('teacher')} />}
      {view === 'game' && <GameScreen />}
      {view === 'result' && (
        <ResultScreen onPlayAgain={() => setView('game')} onHome={() => setView('setup')} />
      )}
      {view === 'teacher' && <TeacherConsole onExit={() => setView('setup')} />}
    </>
  );
}
