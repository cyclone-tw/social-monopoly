import { useMemo, useState } from 'react';
import { THEME_IDS } from '../../domain/themes.config';
import { loadCustomDecks, saveCustomDeck } from '../../repositories/decksRepo';
import type { DeckKey } from '../../domain/types';

export function ThemeNames({ version, bump }: { version: number; bump: () => void }) {
  const customDecks = useMemo(() => Object.values(loadCustomDecks()), [version]);
  const [deckKey, setDeckKey] = useState<DeckKey | ''>(customDecks[0]?.deckKey || '');
  const deck = customDecks.find((d) => d.deckKey === deckKey);

  if (customDecks.length === 0) {
    return (
      <div>
        <div className="tc-head"><div><h1>主題名稱設定</h1><p>S1～S5 顯示名稱與棋盤短名（配色與格數固定）。</p></div></div>
        <p className="tc-empty">尚未建立任何自訂卷。內建 A／B 卷的主題名稱為唯讀；請先於「題庫列表」建立或複製一份自訂卷，才能調整主題名稱。</p>
      </div>
    );
  }

  return (
    <div>
      <div className="tc-head">
        <div>
          <h1>主題名稱設定</h1>
          <p>槽位（S1～S5）綁定配色與格數，永遠不變；可調整的只是顯示名稱與棋盤短名。</p>
        </div>
        <select className="tc-select" style={{ maxWidth: 260 }} value={deckKey} onChange={(e) => setDeckKey(e.target.value as DeckKey)}>
          {customDecks.map((d) => (
            <option key={d.deckKey} value={d.deckKey}>{d.title}</option>
          ))}
        </select>
      </div>

      {deck && (
        <div className="tc-panel">
          <div className="tc-table-wrap">
            <table className="tc-table">
              <thead>
                <tr><th>槽位</th><th>色塊</th><th>完整名稱（≤12 字）</th><th>棋盤短名（≤6 字）</th></tr>
              </thead>
              <tbody>
                {THEME_IDS.map((id) => {
                  const k = id.toLowerCase();
                  const t = deck.themes[id];
                  return (
                    <tr key={id}>
                      <td style={{ fontFamily: 'var(--num)' }}>{id}</td>
                      <td><span style={{ display: 'inline-block', width: 28, height: 18, borderRadius: 5, background: `var(--${k})`, border: `1px solid var(--${k}-edge)` }} /></td>
                      <td>
                        <input
                          className="tc-input"
                          maxLength={12}
                          value={t.name}
                          onChange={(e) => {
                            const themes = { ...deck.themes, [id]: { ...t, name: e.target.value } };
                            saveCustomDeck({ ...deck, themes, updatedAt: new Date().toISOString() });
                            bump();
                          }}
                        />
                      </td>
                      <td>
                        <input
                          className="tc-input"
                          maxLength={6}
                          value={t.short}
                          onChange={(e) => {
                            const themes = { ...deck.themes, [id]: { ...t, short: e.target.value } };
                            saveCustomDeck({ ...deck, themes, updatedAt: new Date().toISOString() });
                            bump();
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
