import { useMemo } from 'react';
import { Icon } from '../../components/common/Icon';
import { listAllDecks, getDeckCards } from '../../domain/deckRegistry';
import { checkDeckHealth } from '../../domain/health';
import { THEME_IDS } from '../../domain/themes.config';
import type { DeckKey } from '../../domain/types';

export function Overview({
  version,
  onGoList,
  onImport,
}: {
  version: number;
  onGoList: (deckKey: DeckKey) => void;
  onNewCard: () => void;
  onImport: () => void;
}) {
  const decks = useMemo(() => listAllDecks(), [version]);
  const totalCards = decks.reduce((n, d) => n + d.cardCount, 0);
  const totalIssues = useMemo(
    () => decks.reduce((n, d) => n + checkDeckHealth(d.key, getDeckCards(d.key)).issues.length, 0),
    [version, decks],
  );

  return (
    <div>
      <div className="tc-head">
        <div>
          <h1>總覽</h1>
          <p>卷別卡片、題數統計、題庫健康度與快速動作。</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="tc-btn" onClick={onImport}><Icon name="undo" size={16} />匯入題庫</button>
          <button className="tc-btn primary" onClick={() => onGoList(decks[0]?.key ?? 'A')}>
            <Icon name="check" size={16} />新增任務卡
          </button>
        </div>
      </div>

      <div className="tc-statrow" style={{ marginBottom: 16 }}>
        <div className="tc-stat"><div className="n">{decks.length}</div><div className="l">卷別數</div></div>
        <div className="tc-stat"><div className="n">{totalCards}</div><div className="l">任務卡總數</div></div>
        <div className="tc-stat"><div className="n">{totalIssues}</div><div className="l">健康度提示</div></div>
      </div>

      <div className="tc-grid cols-3">
        {decks.map((d) => {
          const cards = getDeckCards(d.key);
          const health = checkDeckHealth(d.key, cards);
          return (
            <div className="tc-panel" key={d.key}>
              <h2 style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                {d.title}
                {!d.editable && <span className="tc-badge ok">內建 · 唯讀</span>}
              </h2>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {THEME_IDS.map((id) => (
                  <span key={id} className="tc-chip" style={{ cursor: 'default' }}>
                    {id} · {health.countsByTheme[id]}
                  </span>
                ))}
              </div>
              {health.playable ? (
                <span className="tc-badge ok">可正式開課</span>
              ) : (
                <span className="tc-badge err">部分主題題數不足</span>
              )}
              {health.issues.filter((i) => i.level === 'warning').length > 0 && (
                <span className="tc-badge warn" style={{ marginLeft: 6 }}>
                  {health.issues.filter((i) => i.level === 'warning').length} 項警告
                </span>
              )}
              <div style={{ marginTop: 12 }}>
                <button className="tc-btn sm" onClick={() => onGoList(d.key)}>檢視題庫</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
