import { useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { loadSettings, saveSettings } from '../../repositories/settingsRepo';
import type { GameConfig } from '../../domain/types';

/**
 * 同一台輪流玩的設定。計分、提示與結束規則和跨裝置房間共用同一套（server/game.mjs），
 * 這裡只留下這台裝置可以調的項目。
 */
export function GameSettingsScreen() {
  const [cfg, setCfg] = useState<GameConfig>(() => loadSettings());
  const [saved, setSaved] = useState(false);

  const update = (patch: Partial<GameConfig>) => {
    setCfg((c) => ({ ...c, ...patch }));
    setSaved(false);
  };
  const save = () => {
    saveSettings(cfg);
    setSaved(true);
  };

  return (
    <div>
      <div className="tc-head">
        <div><h1>遊戲設定</h1><p>儲存後，下一次在這台開局時生效；不影響進行中的局次。</p></div>
        <button className="tc-btn primary" onClick={save}><Icon name="check" size={16} />儲存設定{saved && '（已儲存）'}</button>
      </div>

      <div className="tc-panel">
        <h2>結束條件</h2>
        <p style={{ color: 'var(--tc-muted)', fontSize: 13.5 }}>全員集滿五色印章，或到達回合上限時結束；老師也可以隨時按「結束本局」。計分方式和跨裝置房間相同。</p>
        <div className="tc-grid cols-3">
          <div className="tc-field">
            <label htmlFor="turn-limit">回合上限</label>
            <select id="turn-limit" className="tc-select" value={cfg.endCondition.turnLimit ?? 16}
              onChange={(e) => update({ endCondition: { ...cfg.endCondition, turnLimit: Number(e.target.value) } })}>
              {[8, 12, 16, 20, 24].map((n) => <option key={n} value={n}>{n} 回合</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="tc-panel">
        <h2>朗讀與紀錄</h2>
        <div className="tc-grid cols-3">
          <div className="tc-field">
            <label htmlFor="speech-rate">朗讀語速</label>
            <select id="speech-rate" className="tc-select" value={cfg.speechRate} onChange={(e) => update({ speechRate: Number(e.target.value) as GameConfig['speechRate'] })}>
              {[0.8, 0.9, 1.0, 1.1].map((n) => <option key={n} value={n}>{n}×</option>)}
            </select>
          </div>
          <div className="tc-field">
            <label htmlFor="history-keep">歷史成績保留</label>
            <select id="history-keep" className="tc-select" value={cfg.historyKeep} onChange={(e) => update({ historyKeep: Number(e.target.value) as GameConfig['historyKeep'] })}>
              {[10, 50, 100].map((n) => <option key={n} value={n}>{n} 局</option>)}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
