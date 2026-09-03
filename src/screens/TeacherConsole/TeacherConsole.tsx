import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { PinGate } from './PinGate';
import { Overview } from './Overview';
import { DeckList } from './DeckList';
import { ThemeNames } from './ThemeNames';
import { GameSettingsScreen } from './GameSettingsScreen';
import { ImportExport } from './ImportExport';
import { LearningRecords } from './LearningRecords';
import { DataMaintenance } from './DataMaintenance';
import { loadConsoleSettings, saveConsoleSettings, sha256 } from '../../repositories/consoleRepo';
import { loadSession } from '../../repositories/gameRepo';
import type { DeckKey } from '../../domain/types';

type ScreenId = 'overview' | 'list' | 'themes' | 'settings' | 'io' | 'records' | 'maintenance';

const NAV: { id: ScreenId; label: string; icon: string; code: string }[] = [
  { id: 'overview', label: '總覽', icon: 'info', code: 'T-01' },
  { id: 'list', label: '題庫列表', icon: 'chats', code: 'T-02' },
  { id: 'themes', label: '主題名稱設定', icon: 'compass', code: 'T-04' },
  { id: 'settings', label: '遊戲設定', icon: 'gear', code: 'T-05' },
  { id: 'io', label: '匯入匯出', icon: 'undo', code: 'T-06' },
  { id: 'records', label: '學習記錄', icon: 'trophy', code: 'T-07' },
  { id: 'maintenance', label: '資料維護', icon: 'shield', code: 'T-08' },
];

export function TeacherConsole({ onExit }: { onExit: () => void }) {
  const [settings, setSettings] = useState(() => loadConsoleSettings());
  const [unlocked, setUnlocked] = useState(false);
  const [screen, setScreen] = useState<ScreenId>('overview');
  const [version, setVersion] = useState(0);
  const [activeDeckForList, setActiveDeckForList] = useState<DeckKey>(settings.activeDeckKey || 'A');
  const bump = () => setVersion((v) => v + 1);

  const blockedByActiveGame = useMemo(() => loadSession() !== null, []);

  useEffect(() => {
    if (settings.lastOpenedAt === '' && settings.pinHash === null && !blockedByActiveGame) {
      (async () => {
        const hash = await sha256('0000');
        const next = { ...settings, pinHash: hash };
        saveConsoleSettings(next);
        setSettings(next);
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markOpened = () => {
    const next = { ...settings, lastOpenedAt: new Date().toISOString() };
    saveConsoleSettings(next);
    setSettings(next);
  };

  if (blockedByActiveGame) {
    return (
      <div className="teacher tc-pin-gate">
        <div className="tc-pin-card">
          <Icon name="stop" size={32} />
          <h2 style={{ margin: '10px 0 4px', fontFamily: 'var(--display)' }}>遊戲進行中</h2>
          <p style={{ color: 'var(--tc-muted)', fontSize: 13.5 }}>請先結束或放棄目前這一局，才能進入教師後台。</p>
          <button className="tc-btn primary" style={{ marginTop: 12 }} onClick={onExit}>
            <Icon name="home" size={16} />返回開始頁
          </button>
        </div>
      </div>
    );
  }

  if (settings.pinHash && !unlocked) {
    return (
      <PinGate
        settings={settings}
        onExit={onExit}
        onUnlock={() => {
          setUnlocked(true);
          markOpened();
        }}
      />
    );
  }

  return (
    <div className="teacher">
      <div className="tc-shell">
        <nav className="tc-nav">
          <div className="tc-brand"><Icon name="gear" size={20} />教師後台</div>
          {NAV.map((n) => (
            <button key={n.id} className={'tc-navitem' + (screen === n.id ? ' on' : '')} onClick={() => setScreen(n.id)}>
              <Icon name={n.icon} size={17} />
              {n.label}
              <span style={{ marginLeft: 'auto', fontSize: 10, opacity: 0.55 }}>{n.code}</span>
            </button>
          ))}
          <div className="tc-navgap" />
          <button className="tc-navitem" onClick={onExit}>
            <Icon name="home" size={17} />返回遊戲開始頁
          </button>
        </nav>
        <div className="tc-main">
          {screen === 'overview' && (
            <Overview
              version={version}
              onGoList={(deckKey) => {
                setActiveDeckForList(deckKey);
                setScreen('list');
              }}
              onNewCard={() => setScreen('list')}
              onImport={() => setScreen('io')}
            />
          )}
          {screen === 'list' && (
            <DeckList version={version} bump={bump} initialDeckKey={activeDeckForList} />
          )}
          {screen === 'themes' && <ThemeNames version={version} bump={bump} />}
          {screen === 'settings' && <GameSettingsScreen />}
          {screen === 'io' && <ImportExport version={version} bump={bump} />}
          {screen === 'records' && <LearningRecords version={version} bump={bump} />}
          {screen === 'maintenance' && (
            <DataMaintenance
              settings={settings}
              onSettingsChange={(s) => setSettings(s)}
              bump={bump}
              onDataCleared={onExit}
            />
          )}
        </div>
      </div>
    </div>
  );
}
