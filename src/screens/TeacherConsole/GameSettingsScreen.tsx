import { useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { defaultGameConfig, loadSettings, saveSettings } from '../../repositories/settingsRepo';
import type { GameConfig } from '../../domain/types';

export function GameSettingsScreen() {
  const [cfg, setCfg] = useState<GameConfig>(() => loadSettings());
  const [saved, setSaved] = useState(false);

  const update = (patch: Partial<GameConfig>) => {
    setCfg((c) => ({ ...c, ...patch }));
    setSaved(false);
  };
  const updateScoring = (patch: Partial<GameConfig['scoring']>) => update({ scoring: { ...cfg.scoring, ...patch } });

  const save = () => {
    saveSettings(cfg);
    setSaved(true);
  };

  return (
    <div>
      <div className="tc-head">
        <div><h1>遊戲設定</h1><p>設定於儲存時寫入，並在下一次開局時生效；不影響進行中的局次。</p></div>
        <button className="tc-btn primary" onClick={save}><Icon name="check" size={16} />儲存設定{saved && '（已儲存）'}</button>
      </div>

      <div className="tc-panel">
        <h2 style={{ display: 'flex', justifyContent: 'space-between' }}>
          計分權重
          <button className="tc-btn sm ghost" onClick={() => updateScoring(defaultGameConfig().scoring)}>恢復預設值</button>
        </h2>
        <div className="tc-grid cols-3">
          <div className="tc-field"><label>完成任務</label><input className="tc-input" type="number" min={0} max={30} value={cfg.scoring.done} onChange={(e) => updateScoring({ done: Number(e.target.value) })} /></div>
          <div className="tc-field"><label>提示後完成</label><input className="tc-input" type="number" min={0} max={30} value={cfg.scoring.hinted} onChange={(e) => updateScoring({ hinted: Number(e.target.value) })} /></div>
          <div className="tc-field"><label>再試一次</label><input className="tc-input" type="number" min={0} max={30} value={cfg.scoring.retry} onChange={(e) => updateScoring({ retry: Number(e.target.value) })} /></div>
          <div className="tc-field"><label>取得印章</label><input className="tc-input" type="number" min={0} max={30} value={cfg.scoring.stamp} onChange={(e) => updateScoring({ stamp: Number(e.target.value) })} /></div>
          <div className="tc-field"><label>通過起點</label><input className="tc-input" type="number" min={0} max={50} value={cfg.scoring.passStart} onChange={(e) => updateScoring({ passStart: Number(e.target.value) })} /></div>
        </div>
        <div className="tc-checkbox-row" style={{ marginTop: 6 }}>
          <input type="checkbox" id="hbl" checked={cfg.scoring.useHintedByLevel} onChange={(e) => updateScoring({ useHintedByLevel: e.target.checked })} />
          <label htmlFor="hbl">依鷹架層級細分「提示後完成」分數（L1/L2/L3）</label>
        </div>
        {cfg.scoring.useHintedByLevel && (
          <div className="tc-grid cols-3" style={{ marginTop: 8 }}>
            {[0, 1, 2].map((i) => (
              <div className="tc-field" key={i}>
                <label>L{i + 1} 後完成</label>
                <input
                  className="tc-input"
                  type="number"
                  min={0}
                  max={30}
                  value={cfg.scoring.hintedByLevel?.[i] ?? 0}
                  onChange={(e) => {
                    const arr = [...(cfg.scoring.hintedByLevel || [8, 6, 4])] as [number, number, number];
                    arr[i] = Number(e.target.value);
                    updateScoring({ hintedByLevel: arr });
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="tc-panel">
        <h2>結束條件</h2>
        <div className="tc-grid cols-3">
          <div className="tc-field">
            <label>主要條件</label>
            <input className="tc-input" value="全員集滿五色印章" disabled />
          </div>
          <div className="tc-field">
            <label>回合上限</label>
            <select className="tc-select" value={cfg.endCondition.turnLimit ?? ''} onChange={(e) => update({ endCondition: { ...cfg.endCondition, turnLimit: e.target.value ? Number(e.target.value) : undefined } })}>
              <option value="">不啟用</option>
              {[8, 12, 16, 20].map((n) => <option key={n} value={n}>{n} 回合</option>)}
            </select>
          </div>
          <div className="tc-field">
            <label>時間上限</label>
            <select className="tc-select" value={cfg.endCondition.timeLimitMin ?? ''} onChange={(e) => update({ endCondition: { ...cfg.endCondition, timeLimitMin: e.target.value ? Number(e.target.value) : undefined } })}>
              <option value="">不啟用</option>
              {[20, 30, 40].map((n) => <option key={n} value={n}>{n} 分鐘</option>)}
            </select>
          </div>
        </div>
        <div className="tc-field" style={{ maxWidth: 200 }}>
          <label>鷹架層數</label>
          <select className="tc-select" value={cfg.scaffoldLevels} onChange={(e) => update({ scaffoldLevels: Number(e.target.value) as 1 | 2 | 3 })}>
            {[1, 2, 3].map((n) => <option key={n} value={n}>{n} 層</option>)}
          </select>
        </div>
      </div>

      <div className="tc-panel">
        <h2>顯示與無障礙</h2>
        <div className="tc-grid cols-3">
          <div className="tc-field">
            <label>任務卡字級</label>
            <select className="tc-select" value={cfg.cardFontSize} onChange={(e) => update({ cardFontSize: Number(e.target.value) as 24 | 28 | 32 })}>
              {[24, 28, 32].map((n) => <option key={n} value={n}>{n} px</option>)}
            </select>
          </div>
          <div className="tc-field">
            <label>朗讀語速</label>
            <select className="tc-select" value={cfg.speechRate} onChange={(e) => update({ speechRate: Number(e.target.value) as 0.8 | 0.9 | 1.0 | 1.1 })}>
              {[0.8, 0.9, 1.0, 1.1].map((n) => <option key={n} value={n}>{n}×</option>)}
            </select>
          </div>
          <div className="tc-field">
            <label>歷史成績保留</label>
            <select className="tc-select" value={cfg.historyKeep} onChange={(e) => update({ historyKeep: Number(e.target.value) as 10 | 50 | 100 })}>
              {[10, 50, 100].map((n) => <option key={n} value={n}>{n} 局</option>)}
            </select>
          </div>
          <div className="tc-checkbox-row"><input type="checkbox" id="sound" checked={cfg.soundOn} onChange={(e) => update({ soundOn: e.target.checked })} /><label htmlFor="sound">預設開啟音效</label></div>
          <div className="tc-field">
            <label>降低動態效果</label>
            <select className="tc-select" value={cfg.reduceMotion} onChange={(e) => update({ reduceMotion: e.target.value as 'on' | 'off' | 'system' })}>
              <option value="system">依系統設定</option>
              <option value="on">開啟</option>
              <option value="off">關閉</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
