import { useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { cardsToCsv, parseCsv, downloadTextFile } from '../../domain/csv';
import { validateDeck } from '../../domain/validation';
import { loadCustomDecks, saveCustomDeck, newDeckKey } from '../../repositories/decksRepo';
import { canWrite } from '../../repositories/keys';
import { getDeckCards, getThemeNamesForDeck, listAllDecks } from '../../domain/deckRegistry';
import type { DeckKey, ImportReport } from '../../domain/types';

export function ImportExport({ version, bump }: { version: number; bump: () => void }) {
  const decks = useMemo(() => listAllDecks(), [version]);
  const [exportDeck, setExportDeck] = useState<DeckKey>(decks[0]?.key ?? 'A');
  const [dragOver, setDragOver] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [issueFilter, setIssueFilter] = useState<'all' | 'error' | 'warning'>('all');
  const fileRef = useRef<HTMLInputElement>(null);

  const exportJsonSingle = () => {
    const cards = getDeckCards(exportDeck);
    const themeNames = getThemeNamesForDeck(exportDeck);
    const title = decks.find((d) => d.key === exportDeck)?.title || String(exportDeck);
    const key = exportDeck.toString().startsWith('custom:') ? exportDeck : newDeckKey(title);
    const payload = {
      format: 'social-quest-deck',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      deckKey: key,
      title,
      themes: themeNames,
      cards,
    };
    downloadTextFile(`社交心任務_題庫_${title}_${dateStr()}.json`, JSON.stringify(payload, null, 2));
  };

  const exportJsonAll = () => {
    const all = loadCustomDecks();
    downloadTextFile(`社交心任務_題庫_全部自訂卷_${dateStr()}.json`, JSON.stringify({ format: 'social-quest-deck-bundle', schemaVersion: 2, exportedAt: new Date().toISOString(), decks: all }, null, 2));
  };

  const exportCsv = () => {
    const cards = getDeckCards(exportDeck);
    const title = decks.find((d) => d.key === exportDeck)?.title || String(exportDeck);
    downloadTextFile(`社交心任務_題目_${title}_${dateStr()}.csv`, cardsToCsv(cards), 'text/csv');
  };

  const handleFile = async (file: File) => {
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.csv')) {
      const rows = parseCsv(text);
      const themeNames = getThemeNamesForDeck('A');
      const wrapper = {
        deckKey: newDeckKey(file.name.replace(/\.csv$/i, '')),
        title: file.name.replace(/\.csv$/i, ''),
        schemaVersion: 2,
        themes: themeNames,
        cards: rows,
      };
      setReport(validateDeck(wrapper));
      return;
    }
    try {
      const json = JSON.parse(text);
      setReport(validateDeck(json));
    } catch {
      setReport({ ok: false, deck: null, accepted: 0, rejected: 0, issues: [{ code: 'E00', level: 'error', message: '檔案無法解析為 JSON，請確認是由本系統匯出的檔案。' }] });
    }
  };

  const commitImport = (mode: 'new' | 'overwrite' | 'partial') => {
    if (!report?.deck) return;
    if (!canWrite(JSON.stringify(report.deck).length)) {
      alert('儲存空間不足，請先於「資料維護」清除歷史紀錄後再試一次。');
      return;
    }
    const deck = report.deck;
    if (mode === 'new' || mode === 'partial') {
      const existing = loadCustomDecks();
      let key = deck.deckKey;
      let n = 2;
      while (existing[key]) key = `custom:${deck.deckKey.replace('custom:', '')}-${n++}` as `custom:${string}`;
      saveCustomDeck({ ...deck, deckKey: key, cards: deck.cards.map((c) => ({ ...c, deck: key })) });
    } else {
      saveCustomDeck(deck);
    }
    setReport(null);
    bump();
  };

  const filteredIssues = report?.issues.filter((i) => issueFilter === 'all' || i.level === issueFilter) || [];
  const deckKeyExists = report?.deck && !!loadCustomDecks()[report.deck.deckKey];

  return (
    <div>
      <div className="tc-head"><div><h1>匯入匯出</h1><p>JSON（完整）／CSV（可用 Excel 編輯）；匯入逐條驗證，失敗不覆寫既有題庫。</p></div></div>

      <div className="tc-panel">
        <h2>匯出</h2>
        <div className="tc-toolbar">
          <select className="tc-select" style={{ maxWidth: 260 }} value={exportDeck} onChange={(e) => setExportDeck(e.target.value as DeckKey)}>
            {decks.map((d) => <option key={d.key} value={d.key}>{d.title}</option>)}
          </select>
          <button className="tc-btn" onClick={exportJsonSingle}><Icon name="undo" size={16} />匯出 JSON（單卷）</button>
          <button className="tc-btn" onClick={exportCsv}><Icon name="undo" size={16} />匯出 CSV（題目）</button>
          <button className="tc-btn" onClick={exportJsonAll}><Icon name="undo" size={16} />匯出全部自訂卷（JSON）</button>
        </div>
        <p className="hint">檔名格式：社交心任務_題庫_{'{卷別名稱}'}_{'{YYYYMMDD}'}.json。CSV 以 UTF-8 with BOM 輸出，Excel 開啟不亂碼。</p>
      </div>

      <div className="tc-panel">
        <h2>匯入</h2>
        <div
          className={'tc-dropzone' + (dragOver ? ' over' : '')}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
        >
          <Icon name="undo" size={26} />
          <p style={{ margin: '8px 0 0' }}>拖放檔案到這裡，或點擊選擇檔案（.json / .csv）</p>
        </div>
        <input ref={fileRef} type="file" accept=".json,.csv" style={{ display: 'none' }} onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />

        {report && (
          <div style={{ marginTop: 16 }}>
            <p>
              <b>{report.accepted}</b> 張成功、<b>{report.rejected}</b> 張有誤
              {report.deck && <span>　·　卷名：{report.deck.title}</span>}
            </p>
            <div className="tc-toolbar">
              <button className="tc-chip" aria-pressed={issueFilter === 'all'} onClick={() => setIssueFilter('all')}>全部 {report.issues.length}</button>
              <button className="tc-chip" aria-pressed={issueFilter === 'error'} onClick={() => setIssueFilter('error')}>錯誤 {report.issues.filter((i) => i.level === 'error').length}</button>
              <button className="tc-chip" aria-pressed={issueFilter === 'warning'} onClick={() => setIssueFilter('warning')}>警告 {report.issues.filter((i) => i.level === 'warning').length}</button>
            </div>
            <div className="tc-issue-list">
              {filteredIssues.map((i, idx) => (
                <div className={'tc-issue ' + i.level} key={idx}>
                  <b>{i.code}</b>&nbsp;{i.message}
                </div>
              ))}
              {filteredIssues.length === 0 && <p className="hint">沒有符合的項目。</p>}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button className="tc-btn ghost" onClick={() => setReport(null)}>取消</button>
              {report.ok ? (
                <>
                  <button className="tc-btn primary" onClick={() => commitImport('new')}>新增為新卷</button>
                  {deckKeyExists && <button className="tc-btn danger" onClick={() => commitImport('overwrite')}>覆寫同名卷</button>}
                </>
              ) : (
                report.accepted > 0 && (
                  <button className="tc-btn primary" onClick={() => commitImport('partial')}>僅匯入正確的 {report.accepted} 張</button>
                )
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function dateStr() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
