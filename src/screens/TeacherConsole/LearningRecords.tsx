import { Fragment, useMemo, useState } from 'react';
import { Icon } from '../../components/common/Icon';
import { loadResults } from '../../repositories/resultsRepo';
import { THEME_IDS } from '../../domain/themes.config';
import { downloadTextFile } from '../../domain/csv';
import type { ResultRecord } from '../../domain/types';

const REASON_LABEL: Record<ResultRecord['endReason'], string> = {
  stamps: '集滿印章', turns: '回合上限', time: '時間上限', manual: '教師手動結束',
};

export function LearningRecords({ version }: { version: number; bump: () => void }) {
  const records = useMemo(() => loadResults(), [version]);
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [anonymize, setAnonymize] = useState(false);

  const themeAgg = useMemo(() => {
    const agg: Record<string, { done: number; hinted: number; retry: number }> = {};
    THEME_IDS.forEach((id) => (agg[id] = { done: 0, hinted: 0, retry: 0 }));
    records.forEach((r) => r.players.forEach((p) => THEME_IDS.forEach((id) => {
      const t = p.byTheme[id];
      if (!t) return;
      agg[id].done += t.done;
      agg[id].hinted += t.hinted;
      agg[id].retry += t.retry;
    })));
    return agg;
  }, [records]);

  const exportCsv = () => {
    const rows = ['局次,日期,卷別,玩家,名次,分數,印章數,完成題數,主題,完成,提示後完成,再試一次'];
    records.forEach((r, ri) => {
      r.players.forEach((p) => {
        const name = anonymize ? `P${p.rank}` : p.name;
        THEME_IDS.forEach((id) => {
          const t = p.byTheme[id];
          if (!t) return;
          rows.push([ri + 1, new Date(r.at).toLocaleString('zh-TW'), r.deck, name, p.rank, p.score, p.stamps.length, p.doneCount, id, t.done, t.hinted, t.retry].join(','));
        });
      });
    });
    downloadTextFile('社交心任務_學習記錄.csv', '﻿' + rows.join('\r\n'), 'text/csv');
  };

  return (
    <div>
      <div className="tc-head">
        <div><h1>學習記錄</h1><p>歷史局次、各主題完成率、鷹架使用層級統計。紀錄僅存於本機瀏覽器，不上傳。</p></div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label className="tc-checkbox-row"><input type="checkbox" checked={anonymize} onChange={(e) => setAnonymize(e.target.checked)} />以代號取代姓名</label>
          <button className="tc-btn" onClick={exportCsv}><Icon name="undo" size={16} />匯出 CSV</button>
        </div>
      </div>

      <div className="tc-panel">
        <h2>各主題完成情形（全部局次加總）</h2>
        <div className="tc-grid cols-3">
          {THEME_IDS.map((id) => {
            const t = themeAgg[id];
            const total = t.done + t.hinted + t.retry || 1;
            return (
              <div key={id}>
                <div style={{ fontSize: 12.5, marginBottom: 4 }}>{id}</div>
                <div className="tc-bars-mini">
                  <div className="b" style={{ height: (t.done / total) * 46, background: 'var(--s1)' }} title={`完成 ${t.done}`} />
                  <div className="b" style={{ height: (t.hinted / total) * 46, background: 'var(--s3)' }} title={`提示後完成 ${t.hinted}`} />
                  <div className="b" style={{ height: (t.retry / total) * 46, background: 'var(--s5)' }} title={`再試一次 ${t.retry}`} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="tc-panel">
        <h2>局次列表</h2>
        {records.length === 0 ? (
          <p className="tc-empty">尚無歷史紀錄。完成一局遊戲後會自動記錄於此。</p>
        ) : (
          <div className="tc-table-wrap">
            <table className="tc-table">
              <thead><tr><th>日期</th><th>卷別</th><th>玩家</th><th>回合</th><th>結束原因</th><th></th></tr></thead>
              <tbody>
                {records.map((r, i) => (
                  <Fragment key={r.sessionId}>
                    <tr>
                      <td>{new Date(r.at).toLocaleString('zh-TW')}</td>
                      <td>{r.deck}</td>
                      <td>{r.players.map((p) => (anonymize ? `P${p.rank}` : p.name)).join('、')}</td>
                      <td className="num">{r.turns}</td>
                      <td>{REASON_LABEL[r.endReason]}</td>
                      <td><button className="tc-btn sm" onClick={() => setOpenIdx(openIdx === i ? null : i)}>{openIdx === i ? '收合' : '明細'}</button></td>
                    </tr>
                    {openIdx === i && (
                      <tr>
                        <td colSpan={6}>
                          <table className="tc-table">
                            <thead><tr><th>名次</th><th>玩家</th><th>分數</th><th>印章</th><th>完成題數</th></tr></thead>
                            <tbody>
                              {r.players.map((p) => (
                                <tr key={p.name}>
                                  <td className="num">{p.rank}</td>
                                  <td>{anonymize ? `P${p.rank}` : p.name}</td>
                                  <td className="num">{p.score}</td>
                                  <td className="num">{p.stamps.length} / 5</td>
                                  <td className="num">{p.doneCount}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
