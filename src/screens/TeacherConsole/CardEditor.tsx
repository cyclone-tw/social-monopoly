import { useMemo, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { SLOTS, SLOT_ICON, THEME_IDS } from '../../domain/themes.config';
import { validateCardFields } from '../../domain/validation';
import { templateScaffolds } from '../../domain/scaffoldTemplates';
import { saveCustomDeck } from '../../repositories/decksRepo';
import type { CardType, CustomDeck, ScaffoldHint, TaskCard, ThemeId } from '../../domain/types';

const TYPE_OPTIONS: { id: CardType; label: string }[] = [
  { id: 'open', label: '問答題' },
  { id: 'choice', label: '選擇題' },
  { id: 'truefalse', label: '是非題' },
  { id: 'picture', label: '圖卡選擇' },
  { id: 'perform', label: '實際演練' },
];

function blankCard(deck: CustomDeck): TaskCard {
  return {
    id: '',
    deck: deck.deckKey,
    themeId: 'S1',
    scenario: '',
    type: 'open',
    answerMode: '口語表達',
    options: [],
    correctCriteria: '',
    completionCriteria: '',
    scaffolds: [],
  };
}

export function CardEditor({
  deck,
  card,
  onClose,
  onSaved,
}: {
  deck: CustomDeck;
  card: TaskCard | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tab, setTab] = useState<'basic' | 'options' | 'scaffold' | 'preview'>('basic');
  const [draft, setDraft] = useState<TaskCard>(() => (card ? { ...card, scaffolds: card.scaffolds.map((s) => ({ ...s })) } : blankCard(deck)));
  const [touched, setTouched] = useState(false);

  const errors = useMemo(() => validateCardFields(draft), [draft]);
  const hasErrors = Object.keys(errors).length > 0;
  const showErr = (field: string) => touched && errors[field];

  const set = <K extends keyof TaskCard>(key: K, value: TaskCard[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const setScaffold = (level: 1 | 2 | 3, patch: Partial<ScaffoldHint>) => {
    setDraft((d) => {
      const others = d.scaffolds.filter((s) => s.level !== level);
      const existing = d.scaffolds.find((s) => s.level === level);
      const merged: ScaffoldHint = { level, text: '', ...existing, ...patch };
      return { ...d, scaffolds: [...others, merged].sort((a, b) => a.level - b.level) };
    });
  };
  const scaffoldAt = (level: 1 | 2 | 3) => draft.scaffolds.find((s) => s.level === level);

  const applyTemplate = () => {
    const themeName = deck.themes[draft.themeId]?.name || draft.themeId;
    setDraft((d) => ({ ...d, scaffolds: templateScaffolds(d.type, themeName, d.options?.length) }));
  };

  const needsOptions = ['choice', 'truefalse', 'picture'].includes(draft.type);

  const save = () => {
    setTouched(true);
    if (Object.keys(validateCardFields(draft)).length > 0) {
      setTab('basic');
      return;
    }
    const id = draft.id || `${deck.deckKey}-${draft.themeId}-${Date.now().toString(36)}`;
    const finalCard: TaskCard = { ...draft, id, deck: deck.deckKey };
    const existingIdx = deck.cards.findIndex((c) => c.id === finalCard.id);
    const cards = existingIdx >= 0 ? deck.cards.map((c, i) => (i === existingIdx ? finalCard : c)) : [...deck.cards, finalCard];
    saveCustomDeck({ ...deck, cards, updatedAt: new Date().toISOString() });
    onSaved();
    onClose();
  };

  return (
    <div className="tc-modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tc-modal wide" role="dialog" aria-modal="true" aria-label="任務卡編輯器">
        <h2>{card ? '編輯任務卡' : '新增任務卡'}</h2>
        <p className="sub">卷別：{deck.title}</p>

        <div className="tc-editor-layout">
          <div>
            <div className="tc-tabs">
              <button className={'tc-tab' + (tab === 'basic' ? ' on' : '')} onClick={() => setTab('basic')}>① 基本內容</button>
              <button className={'tc-tab' + (tab === 'options' ? ' on' : '')} onClick={() => setTab('options')}>② 選項與圖片</button>
              <button className={'tc-tab' + (tab === 'scaffold' ? ' on' : '')} onClick={() => setTab('scaffold')}>③ 鷹架提示</button>
              <button className={'tc-tab' + (tab === 'preview' ? ' on' : '')} onClick={() => setTab('preview')}>④ 預覽</button>
            </div>

            {tab === 'basic' && (
              <div>
                <div className="tc-grid cols-2">
                  <div className="tc-field">
                    <label>學習主題 <span className="req">必填</span></label>
                    <select className="tc-select" value={draft.themeId} onChange={(e) => set('themeId', e.target.value as ThemeId)}>
                      {THEME_IDS.map((id) => (
                        <option key={id} value={id}>{id} · {deck.themes[id]?.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="tc-field">
                    <label>題型 <span className="req">必填</span></label>
                    <select className="tc-select" value={draft.type} onChange={(e) => set('type', e.target.value as CardType)}>
                      {TYPE_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="tc-field">
                  <label>任務名稱 <span className="hint">選填 · 供教師辨識，遊戲端不顯示</span></label>
                  <input className="tc-input" maxLength={16} value={draft.title || ''} onChange={(e) => set('title', e.target.value)} />
                </div>
                <div className="tc-field">
                  <label>任務情境描述 <span className="req">必填</span></label>
                  <textarea className={'tc-textarea' + (showErr('scenario') ? ' invalid' : '')} maxLength={120} value={draft.scenario} onChange={(e) => set('scenario', e.target.value)} />
                  <span className="hint">{draft.scenario.length} / 120 字{draft.scenario.length > 60 ? '（投影時字級會自動縮小）' : ''}</span>
                  {showErr('scenario') && <span className="err">{errors.scenario}</span>}
                </div>
                <div className="tc-field">
                  <label>作答方式 <span className="req">必填</span></label>
                  <input className="tc-input" value={draft.answerMode} onChange={(e) => set('answerMode', e.target.value)} placeholder="口語表達／點選選項／指認圖片／動作演練" />
                </div>
                <div className="tc-grid cols-2">
                  <div className="tc-field">
                    <label>正確條件 <span className="req">必填</span></label>
                    <textarea className={'tc-textarea' + (showErr('correctCriteria') ? ' invalid' : '')} maxLength={60} value={draft.correctCriteria} onChange={(e) => set('correctCriteria', e.target.value)} />
                    <span className="hint">供教師評分參考，不顯示給學生</span>
                  </div>
                  <div className="tc-field">
                    <label>任務完成條件 <span className="req">必填</span></label>
                    <textarea className={'tc-textarea' + (showErr('completionCriteria') ? ' invalid' : '')} maxLength={60} value={draft.completionCriteria} onChange={(e) => set('completionCriteria', e.target.value)} />
                  </div>
                </div>
                <div className="tc-field">
                  <label>備註 <span className="hint">選填 · 教師自用</span></label>
                  <input className="tc-input" maxLength={60} value={draft.note || ''} onChange={(e) => set('note', e.target.value)} />
                </div>
              </div>
            )}

            {tab === 'options' && (
              <div>
                {needsOptions ? (
                  <div className="tc-field">
                    <label>選項（2～4 項） {showErr('options') && <span className="err">{errors.options}</span>}</label>
                    {(draft.options || []).map((o, i) => (
                      <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                        <input
                          className="tc-input"
                          value={o}
                          maxLength={20}
                          onChange={(e) => set('options', (draft.options || []).map((x, idx) => (idx === i ? e.target.value : x)))}
                        />
                        <button className="tc-btn sm danger" onClick={() => set('options', (draft.options || []).filter((_, idx) => idx !== i))}>刪除</button>
                      </div>
                    ))}
                    {(draft.options?.length || 0) < 4 && (
                      <button className="tc-btn sm" onClick={() => set('options', [...(draft.options || []), ''])}>+ 新增選項</button>
                    )}
                  </div>
                ) : (
                  <p className="tc-empty">此題型（{TYPE_OPTIONS.find((t) => t.id === draft.type)?.label}）不需要選項。</p>
                )}
                <p className="hint" style={{ marginTop: 12 }}>
                  圖片上傳（圖卡選擇題）尚未在本版提供介面，可透過 JSON 匯入內嵌 dataURL 圖片。
                </p>
              </div>
            )}

            {tab === 'scaffold' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <p className="hint" style={{ margin: 0 }}>每層皆可留空；留空的層級在遊戲中會被跳過。</p>
                  <button className="tc-btn sm" onClick={applyTemplate}><Icon name="bulb" size={14} />套用通用範本</button>
                </div>
                {[1, 2, 3].map((lv) => {
                  const s = scaffoldAt(lv as 1 | 2 | 3);
                  return (
                    <div className="tc-scafcol" key={lv}>
                      <span className="lv" style={{ background: 'var(--primary-soft)', color: 'var(--primary-ink)' }}>
                        L{lv} {lv === 1 ? '提醒／聚焦' : lv === 2 ? '縮減／示例' : '示範／共作'}
                      </span>
                      <textarea
                        className="tc-textarea"
                        maxLength={lv === 3 ? 60 : 40}
                        placeholder="提示文字，留空則跳過此層"
                        value={s?.text || ''}
                        onChange={(e) => setScaffold(lv as 1 | 2 | 3, { text: e.target.value })}
                      />
                      {lv === 2 && needsOptions && (
                        <div className="tc-field" style={{ marginTop: 8 }}>
                          <label>縮減後選項數</label>
                          <select
                            className="tc-select"
                            value={s?.reduceOptionsTo ?? ''}
                            onChange={(e) => setScaffold(2, { reduceOptionsTo: e.target.value ? Number(e.target.value) : undefined })}
                          >
                            <option value="">不縮減</option>
                            <option value="2">2</option>
                            <option value="3">3</option>
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'preview' && (
              <div className="tc-preview-card">
                <div className="cardhd" style={{ background: `var(--${draft.themeId.toLowerCase()})`, color: `var(--${draft.themeId.toLowerCase()}-ink)`, borderColor: `var(--${draft.themeId.toLowerCase()}-edge)` }}>
                  <span className="badge"><Icon name={SLOT_ICON[draft.themeId]} size={26} /></span>
                  <span className="t">{deck.themes[draft.themeId]?.name}</span>
                  <span className="ty">{TYPE_OPTIONS.find((t) => t.id === draft.type)?.label}</span>
                </div>
                <div className="cardbody" style={{ overflow: 'visible' }}>
                  <p className="prompt">{draft.scenario || '（尚未填寫情境）'}</p>
                  {needsOptions && (
                    <div className="choices">
                      {(draft.options || []).map((o, i) => (
                        <button className="choice" key={i} disabled>
                          <span className="k">{'ABCD'[i]}</span><span>{o || `選項 ${i + 1}`}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {draft.scaffolds.filter((s) => s.text).map((s) => (
                    <p className="hintbox" key={s.level}><Icon name="bulb" size={20} /><span><b>鷹架 L{s.level}：</b>{s.text}</span></p>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="tc-panel">
              <h2>快速資訊</h2>
              <p className="hint">主題：{SLOTS.find((s) => s.id === draft.themeId)?.short}</p>
              <p className="hint">編號：{draft.id || '（儲存時自動產生）'}</p>
              {hasErrors && touched && (
                <div className="tc-issue-list">
                  {Object.entries(errors).map(([k, v]) => (
                    <div className="tc-issue error" key={k}>{v}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button className="tc-btn ghost" onClick={onClose}>取消</button>
          <button className="tc-btn primary" onClick={save}><Icon name="check" size={16} />儲存</button>
        </div>
      </div>
    </div>
  );
}
