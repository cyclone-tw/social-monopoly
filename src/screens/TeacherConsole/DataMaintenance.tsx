import { useMemo, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { saveConsoleSettings, sha256 } from '../../repositories/consoleRepo';
import { storageUsageBytes } from '../../repositories/keys';
import { clearResults } from '../../repositories/resultsRepo';
import type { ConsoleSettings } from '../../domain/types';

const QUOTA_ESTIMATE = 5 * 1024 * 1024;

export function DataMaintenance({
  settings,
  onSettingsChange,
  bump,
  onDataCleared,
}: {
  settings: ConsoleSettings;
  onSettingsChange: (s: ConsoleSettings) => void;
  bump: () => void;
  onDataCleared: () => void;
}) {
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearAllTyped, setClearAllTyped] = useState('');

  const usage = useMemo(() => storageUsageBytes(), [settings]);
  const pct = Math.min(100, Math.round((usage / QUOTA_ESTIMATE) * 100));

  const setPin = async () => {
    if (!/^\d{4}$/.test(newPin)) {
      setPinMsg('請輸入 4 位數字。');
      return;
    }
    const hash = await sha256(newPin);
    const next = { ...settings, pinHash: hash };
    saveConsoleSettings(next);
    onSettingsChange(next);
    setNewPin('');
    setPinMsg('PIN 已更新。');
  };

  const disablePin = () => {
    const next = { ...settings, pinHash: null };
    saveConsoleSettings(next);
    onSettingsChange(next);
    setPinMsg('已關閉進入保護。');
  };

  const doClearHistory = () => {
    clearResults();
    setConfirmClearHistory(false);
    bump();
  };

  const doClearAll = () => {
    localStorage.clear();
    setConfirmClearAll(false);
    onDataCleared();
  };

  return (
    <div>
      <div className="tc-head"><div><h1>資料維護</h1><p>PIN 設定、儲存空間用量、清除歷史紀錄或所有資料。</p></div></div>

      <div className="tc-panel">
        <h2>PIN 設定</h2>
        <p className="hint">PIN 為防止學生誤觸的機制，非資安機制。目前狀態：{settings.pinHash ? '已啟用' : '未啟用'}</p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input className="tc-input" style={{ maxWidth: 140 }} placeholder="新 PIN（4 位數）" maxLength={4} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
          <button className="tc-btn primary" onClick={setPin}>更新 PIN</button>
          {settings.pinHash && <button className="tc-btn ghost" onClick={disablePin}>關閉進入保護</button>}
        </div>
        {pinMsg && <p className="hint" style={{ marginTop: 6 }}>{pinMsg}</p>}
      </div>

      <div className="tc-panel">
        <h2>儲存空間用量</h2>
        <div className="tc-storagebar"><i style={{ width: pct + '%' }} /></div>
        <p className="hint" style={{ marginTop: 6 }}>約 {(usage / 1024).toFixed(0)} KB（多數瀏覽器 localStorage 上限約 5 MB）</p>
      </div>

      <div className="tc-panel">
        <h2>清除歷史紀錄</h2>
        <p className="hint">僅清除「學習記錄」中的局次結算紀錄，不影響題庫與設定。</p>
        {!confirmClearHistory ? (
          <button className="tc-btn danger" onClick={() => setConfirmClearHistory(true)}><Icon name="stop" size={16} />清除歷史紀錄</button>
        ) : (
          <div className="tc-issue error">
            確定要清除所有學習記錄嗎？此動作無法復原。
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="tc-btn ghost" onClick={() => setConfirmClearHistory(false)}>取消</button>
              <button className="tc-btn danger" onClick={doClearHistory}>確認清除</button>
            </div>
          </div>
        )}
      </div>

      <div className="tc-panel">
        <h2>清除所有資料</h2>
        <p className="hint">清除本機瀏覽器所有題庫、設定、學習記錄與進行中的存檔，且無法復原。用於重置或忘記 PIN 時使用。</p>
        {!confirmClearAll ? (
          <button className="tc-btn danger" onClick={() => setConfirmClearAll(true)}><Icon name="stop" size={16} />清除所有資料</button>
        ) : (
          <div className="tc-issue error">
            <p style={{ margin: '0 0 8px' }}>請輸入「清除」以確認這是不可復原的操作：</p>
            <input className="tc-input" style={{ maxWidth: 160 }} value={clearAllTyped} onChange={(e) => setClearAllTyped(e.target.value)} />
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button className="tc-btn ghost" onClick={() => { setConfirmClearAll(false); setClearAllTyped(''); }}>取消</button>
              <button className="tc-btn danger" disabled={clearAllTyped !== '清除'} onClick={doClearAll}>確認清除所有資料</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
