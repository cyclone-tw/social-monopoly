import { useEffect, useState } from 'react';
import { getRecords, sheetMessage } from './roomClient';
import type { LearningEvent, Records, Seat } from './roomClient';

const RESULT_LABEL: Record<string, string> = {
  correct: '答對（自動判定）', incorrect: '答錯一次', revealed: '看答案', practice_done: '自評完成練習',
  done: '教師：完成', hinted: '教師：提示後完成', retry: '教師：再試一次',
  observed_independent: '觀察：獨立完成', observed_hinted: '觀察：提示後完成', observed_practice: '觀察：仍需練習',
};
const SOURCE_LABEL: Record<string, string> = { auto: '系統', self_report: '學生自評', teacher: '教師判定', teacher_observation: '教師觀察' };

function toCsv(events: LearningEvent[]) {
  const header = ['事件時間', '學生代號', '回合', '題卡', '主題', '題型', '第幾次作答', '選項內容', '提示層級', '結果', '判定來源', '得分', '新印章'];
  const cell = (value: unknown) => {
    const text = String(value ?? '');
    const safe = /^[=+\-@]/.test(text) ? "'" + text : text;
    return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  const rows = events.map((e) => [new Date(e.eventAt).toLocaleString('zh-TW'), e.student, e.turn, e.cardId, e.theme, e.cardType, e.attempt,
    e.optionText, e.hintLevel, RESULT_LABEL[e.result] || e.result, SOURCE_LABEL[e.source] || e.source, e.points, e.stamp ? '是' : '']);
  return '﻿' + [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}

/**
 * 教師端：本局學習紀錄，以及寫進老師試算表的狀態。
 * 同一台裝置輪流玩時由外層直接給 local（紀錄存在這台裝置，不向伺服器讀）。
 */
export default function RecordsPanel({ seat, local, revision, open = false }: { seat?: Seat; local?: Records; revision: number; open?: boolean }) {
  const [fetched, setRecords] = useState<Records | null>(null);
  const [error, setError] = useState('');
  const records = local ?? fetched;
  useEffect(() => {
    if (!seat) return;
    let cancelled = false;
    const load = () => getRecords(seat).then((data) => { if (!cancelled) { setRecords(data); setError(''); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    void load();
    const id = window.setInterval(load, 10_000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, [seat, revision]);

  const events = records?.events ?? [];
  const byStudent = new Map<string, Record<string, number>>();
  for (const e of events) {
    const row = byStudent.get(e.student) || {};
    row[e.result] = (row[e.result] || 0) + 1;
    byStudent.set(e.student, row);
  }
  const central = records?.central;
  const download = () => {
    const blob = new Blob([toCsv(events)], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = (records?.sessionId || 'session') + '-學習紀錄.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return <details className="online-panel online-records" open={open}>
    <summary><h2>學習紀錄（教師）</h2></summary>
    <p className="online-muted" role="status">{local ? '紀錄只存在這台裝置的這一局，不會上傳。結束後也會留著，開新的一局或在首頁按「放棄這局」「清掉這局」後就不見了；需要保存請先下載 CSV。'
      : !central ? '讀取中…' : !central.configured ? '未連接試算表，紀錄只保存在本房間 24 小時，請在結束前下載。'
      : central.sent === null ? '暫時查不到試算表的寫入狀態。'
      : `已寫入您的試算表${central.title ? '「' + central.title + '」' : ''} ${central.sent} 筆${central.pending || central.waiting ? `，待寫入 ${(central.pending || 0) + central.waiting} 筆（每 15 秒左右寫入一次）` : ''}。`}</p>
    {central?.paused && <p className="online-alert">{sheetMessage(central.paused)}</p>}
    {!central?.paused && central?.lastError && <p className="online-muted">上次寫入沒成功（{new Date(central.lastError.at).toLocaleTimeString('zh-TW')}，{sheetMessage(central.lastError.code)}），會自動重試。</p>}
    {error && <p className="online-alert">{error}</p>}
    {byStudent.size > 0 ? <table className="online-table">
      <thead><tr><th>代號</th><th>答對</th><th>答錯</th><th>看答案</th><th>自評</th><th>教師</th></tr></thead>
      <tbody>{[...byStudent].map(([name, r]) => <tr key={name}>
        <th>{name}</th><td>{r.correct || 0}</td><td>{r.incorrect || 0}</td><td>{r.revealed || 0}</td><td>{r.practice_done || 0}</td>
        <td>{(r.observed_independent || 0) + (r.observed_hinted || 0) + (r.observed_practice || 0) + (r.done || 0) + (r.hinted || 0)}</td>
      </tr>)}</tbody>
    </table> : <p className="online-muted">還沒有作答紀錄。</p>}
    {events.length > 0 && <button type="button" className="online-secondary" onClick={download}>下載本局紀錄（CSV）</button>}
  </details>;
}
