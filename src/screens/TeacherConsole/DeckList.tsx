import { useMemo, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { THEME_IDS } from '../../domain/themes.config';
import { listAllDecks, getDeckCards, duplicateDeckAsCustom } from '../../domain/deckRegistry';
import { loadCustomDecks, saveCustomDeck, createEmptyDeck, deleteCustomDeck } from '../../repositories/decksRepo';
import { checkDeckHealth } from '../../domain/health';
import { CardEditor } from './CardEditor';
import type { CardType, CustomDeck, DeckKey, TaskCard, ThemeId } from '../../domain/types';

const TYPE_LABEL: Record<CardType, string> = { open: '問答', choice: '選擇', truefalse: '是非', picture: '圖卡', perform: '演練' };

export function DeckList({ version, bump, initialDeckKey }: { version: number; bump: () => void; initialDeckKey: DeckKey }) {
  const [deckKey, setDeckKey] = useState<DeckKey>(initialDeckKey);
  const [search, setSearch] = useState('');
  const [themeFilter, setThemeFilter] = useState<ThemeId[]>([]);
  const [typeFilter, setTypeFilter] = useState<CardType[]>([]);
  const [editing, setEditing] = useState<{ deck: CustomDeck; card: TaskCard | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ deck: CustomDeck; card: TaskCard } | null>(null);
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [newDeckTitle, setNewDeckTitle] = useState('');

  const decks = useMemo(() => listAllDecks(), [version]);
  const cards = useMemo(() => getDeckCards(deckKey), [deckKey, version]);
  const isEditable = deckKey.toString().startsWith('custom:');
  const currentCustomDeck = isEditable ? loadCustomDecks()[deckKey] : null;

  const filtered = cards.filter((c) => {
    if (themeFilter.length && !themeFilter.includes(c.themeId)) return false;
    if (typeFilter.length && !typeFilter.includes(c.type)) return false;
    if (search.trim()) {
      const q = search.trim();
      const hit = c.scenario.includes(q) || (c.title || '').includes(q) || (c.options || []).some((o) => o.includes(q));
      if (!hit) return false;
    }
    return true;
  });

  const health = checkDeckHealth(deckKey, cards);

  const toggleTheme = (id: ThemeId) => setThemeFilter((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  const toggleType = (t: CardType) => setTypeFilter((f) => (f.includes(t) ? f.filter((x) => x !== t) : [...f, t]));

  const openNewCard = () => {
    if (!currentCustomDeck) return;
    setEditing({ deck: currentCustomDeck, card: null });
  };

  const duplicateSingleCard = (card: TaskCard) => {
    let target = currentCustomDeck;
    if (!target) {
      const sourceTitle = decks.find((d) => d.key === deckKey)?.title || String(deckKey);
      target = createEmptyDeck(`${sourceTitle}（複製）`);
      setDeckKey(target.deckKey);
    }
    const newCard: TaskCard = { ...card, id: `${target.deckKey}-${card.themeId}-${Date.now().toString(36)}`, deck: target.deckKey };
    const updated = { ...target, cards: [...target.cards, newCard], updatedAt: new Date().toISOString() };
    saveCustomDeck(updated);
    bump();
    setEditing({ deck: updated, card: newCard });
  };

  const doDeleteCard = () => {
    if (!confirmDelete) return;
    const { deck, card } = confirmDelete;
    saveCustomDeck({ ...deck, cards: deck.cards.filter((c) => c.id !== card.id), updatedAt: new Date().toISOString() });
    setConfirmDelete(null);
    bump();
  };

  return (
    <div>
      <div className="tc-head">
        <div>
          <h1>題庫列表</h1>
          <p>依卷別／主題／題型篩選，搜尋、編輯與批次操作。</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="tc-btn" onClick={() => setNewDeckOpen(true)}><Icon name="check" size={16} />建立新卷</button>
          {!isEditable && (
            <button
              className="tc-btn"
              onClick={() => {
                const src = decks.find((d) => d.key === deckKey);
                const d = duplicateDeckAsCustom(deckKey, `${src?.title || deckKey}（複製）`);
                setDeckKey(d.deckKey);
                bump();
              }}
            >
              <Icon name="undo" size={16} />複製整卷為自訂卷
            </button>
          )}
          <button className="tc-btn primary" disabled={!isEditable} onClick={openNewCard}>
            <Icon name="check" size={16} />新增任務卡
          </button>
        </div>
      </div>

      <div className="tc-toolbar">
        <select className="tc-select" style={{ maxWidth: 260 }} value={deckKey} onChange={(e) => setDeckKey(e.target.value as DeckKey)}>
          {decks.map((d) => (
            <option key={d.key} value={d.key}>{d.title}{d.editable ? '' : ' · 唯讀'}</option>
          ))}
        </select>
        <input className="tc-search" placeholder="搜尋情境、任務名稱或選項…" value={search} onChange={(e) => setSearch(e.target.value)} />
        {isEditable && (
          <button
            className="tc-btn sm danger"
            onClick={() => {
              if (!confirm(`確定要刪除整份卷「${currentCustomDeck?.title}」嗎？此動作無法復原。`)) return;
              deleteCustomDeck(deckKey);
              setDeckKey('A');
              bump();
            }}
          >
            刪除本卷
          </button>
        )}
      </div>
      <div className="tc-toolbar">
        <div className="tc-chiprow">
          {THEME_IDS.map((id) => (
            <button key={id} className="tc-chip" aria-pressed={themeFilter.includes(id)} onClick={() => toggleTheme(id)}>{id}</button>
          ))}
        </div>
        <div className="tc-chiprow">
          {(Object.keys(TYPE_LABEL) as CardType[]).map((t) => (
            <button key={t} className="tc-chip" aria-pressed={typeFilter.includes(t)} onClick={() => toggleType(t)}>{TYPE_LABEL[t]}</button>
          ))}
        </div>
        <span style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--tc-muted)' }}>{filtered.length} / {cards.length} 張</span>
      </div>

      {!health.playable && (
        <div className="tc-issue error" style={{ marginBottom: 12 }}>
          <Icon name="info" size={16} />此卷有主題題數不足 5 張，開局時會提示教師。
        </div>
      )}

      <div className="tc-panel">
        <div className="tc-table-wrap">
          <table className="tc-table">
            <thead>
              <tr>
                <th>編號</th><th>主題</th><th>題型</th><th>情境</th><th>鷹架</th><th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td style={{ fontFamily: 'var(--num)', fontSize: 12 }}>{c.id}</td>
                  <td>{c.themeId}</td>
                  <td>{TYPE_LABEL[c.type]}</td>
                  <td style={{ maxWidth: 380 }}>{c.title ? <b>{c.title}　</b> : null}{c.scenario}</td>
                  <td>{c.scaffolds.filter((s) => s.text).length} / 3</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {isEditable ? (
                      <>
                        <button className="tc-btn sm" onClick={() => setEditing({ deck: currentCustomDeck!, card: c })}>編輯</button>{' '}
                        <button className="tc-btn sm" onClick={() => duplicateSingleCard(c)}>複製</button>{' '}
                        <button className="tc-btn sm danger" onClick={() => setConfirmDelete({ deck: currentCustomDeck!, card: c })}>刪除</button>
                      </>
                    ) : (
                      <button className="tc-btn sm" onClick={() => duplicateSingleCard(c)}>複製為新卡</button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6}><p className="tc-empty">沒有符合條件的任務卡。</p></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <CardEditor
          deck={editing.deck}
          card={editing.card}
          onClose={() => setEditing(null)}
          onSaved={bump}
        />
      )}

      {confirmDelete && (
        <div className="tc-modal-scrim">
          <div className="tc-modal" role="alertdialog" aria-modal="true">
            <h2>刪除任務卡？</h2>
            <p className="sub">「{confirmDelete.card.scenario}」刪除後無法復原。</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="tc-btn ghost" onClick={() => setConfirmDelete(null)}>取消</button>
              <button className="tc-btn danger" onClick={doDeleteCard}>確認刪除</button>
            </div>
          </div>
        </div>
      )}

      {newDeckOpen && (
        <div className="tc-modal-scrim">
          <div className="tc-modal" role="dialog" aria-modal="true">
            <h2>建立新卷</h2>
            <div className="tc-field">
              <label>卷名稱</label>
              <input className="tc-input" value={newDeckTitle} onChange={(e) => setNewDeckTitle(e.target.value)} placeholder="例：三年級社會技巧（自訂）" />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="tc-btn ghost" onClick={() => setNewDeckOpen(false)}>取消</button>
              <button
                className="tc-btn primary"
                onClick={() => {
                  const d = createEmptyDeck(newDeckTitle || '未命名卷');
                  setDeckKey(d.deckKey);
                  setNewDeckOpen(false);
                  setNewDeckTitle('');
                  bump();
                }}
              >
                建立
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
