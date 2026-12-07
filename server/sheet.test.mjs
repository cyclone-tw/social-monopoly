// 老師自己的試算表題庫（src/domain/sheetDeck.ts）：GAS 傳回的分頁整理成題卡，能直接開局。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSheetSet, readSheetBook, sceneImageUrl, sheetLink, sheetUrlProblem, splitSets } from '../src/domain/sheetDeck.ts';
import { readCsv as readCsvLib } from '../src/lib/csv.ts';
import { localCommand, startLocalGame } from '../src/screens/Online/localRoom.ts';

const headers = ['編號', '主題', '情境', '題型', '選項', '正解', '答對說明', '答錯提醒', '提示1', '提示2', '提示3', '情境圖', '貢獻者'];
const row = (fields) => headers.map((h) => fields[h] ?? '');
const fullSet = (extra = []) => ({
  name: '三年級版', headers,
  rows: [
    row({ 主題: '1', 情境: '說出自己的一個優點', 題型: '問答題', 貢獻者: '王老師' }),
    row({ 主題: '界線與自我保護', 情境: '陌生人靠太近時，我應該要', 選項: '打招呼\n離開現場\n拿他給的玩具', 正解: 'B', 答對說明: '先離開最安全。', 答錯提醒: '想想看哪個比較安全。', 情境圖: 'https://drive.google.com/file/d/1_BCBej_6lGmAuVDhcUnrD5KBZhVQ8BoD/view?usp=sharing' }),
    row({ 主題: '3', 情境: '看見同學時假裝不認識', 題型: '是非題', 正解: '不適合', 貢獻者: '王老師' }),
    row({ 主題: 'S4', 情境: '排隊時有人插隊，我可以', 選項: '大聲罵他；告訴老師', 正解: '2' }),
    row({ 主題: '團隊合作', 情境: '和同學合作時要說「＿＿」', 題型: '演練', 提示1: '想想看可以說什麼', 貢獻者: '林老師' }),
    ...extra,
  ],
});

test('試算表分頁整理成題卡：主題、題型、正解、提示、圖片、貢獻者', () => {
  const deck = parseSheetSet(fullSet(), 0);
  assert.equal(deck.cards.length, 5);
  assert.equal(deck.playable, true, '五個主題都有題目');
  assert.deepEqual(deck.issues, []);
  const [open, choice, tf, choice2, perform] = deck.cards;
  assert.equal(open.type, 'open');
  assert.equal(open.themeId, 'S1');
  assert.equal(choice.type, 'choice', '有選項、沒寫題型就是選擇題');
  assert.deepEqual(choice.options, ['打招呼', '離開現場', '拿他給的玩具']);
  assert.deepEqual(choice.check.accept, [1]);
  assert.deepEqual(choice.check.wrong, { 0: '想想看哪個比較安全。', 2: '想想看哪個比較安全。' });
  assert.equal(choice.scaffolds[1].reduceOptionsTo, 2);
  assert.equal(choice.image, 'https://lh3.googleusercontent.com/d/1_BCBej_6lGmAuVDhcUnrD5KBZhVQ8BoD=w1200', '雲端硬碟分享連結改成能顯示的圖片網址');
  assert.equal(tf.type, 'truefalse');
  assert.deepEqual(tf.check.accept, [1]);
  assert.deepEqual(choice2.options, ['大聲罵他', '告訴老師'], '選項也可以用；分開');
  assert.deepEqual(choice2.check.accept, [1]);
  assert.equal(choice2.scaffolds[1].reduceOptionsTo, undefined, '只有兩個選項就不再縮減');
  assert.equal(perform.type, 'perform');
  assert.equal(perform.scaffolds[0].text, '想想看可以說什麼');
  assert.ok(perform.scaffolds[2].text, '沒填的提示用預設文字');
  assert.deepEqual(deck.contributors, ['王老師', '林老師']);
  assert.equal(new Set(deck.cards.map((c) => c.id)).size, 5);
});

test('看不懂的列跳過並說明是第幾列，不讓整個套組失敗', () => {
  const deck = parseSheetSet(fullSet([
    row({ 主題: '7', 情境: '主題寫錯' }),
    row({ 主題: '1', 情境: '' , 選項: '甲；乙' }),
    row({ 主題: '2', 情境: '只有一個選項', 選項: '甲', 題型: '選擇題' }),
    row({ 主題: '2', 情境: '題型寫錯', 題型: '申論題' }),
    row({ 主題: '2', 情境: '正解寫錯', 選項: '甲；乙', 正解: 'D' }),
    row({ 主題: '2', 情境: '圖片網址不合格', 情境圖: 'javascript:alert(1)' }),
    row({}),
  ]));
  assert.equal(deck.cards.length, 7, '正解看不懂、圖片不合格的題目還是收進來');
  assert.deepEqual(deck.issues.map((i) => i.row), [7, 8, 9, 10, 11, 12]);
  const unclear = deck.cards.find((c) => c.scenario === '正解寫錯');
  assert.equal(unclear.check, undefined, '正解看不懂就改由老師判定');
  assert.equal(deck.cards.find((c) => c.scenario === '圖片網址不合格').image, undefined);
  const seven = parseSheetSet({ name: '七個選項', headers, rows: [row({ 主題: '1', 情境: '太多選項', 選項: '1；2；3；4；5；6；7' })] });
  assert.equal(seven.cards[0].options.length, 6);
  assert.match(seven.issues[0].message, /最多 6 個/);
});

test('缺主題就不能開局；缺欄位名稱會說清楚', () => {
  const deck = parseSheetSet({ name: '只有一題', headers, rows: [row({ 主題: '1', 情境: '說出一個優點' })] });
  assert.equal(deck.playable, false);
  assert.deepEqual(deck.countsByTheme, { S1: 1, S2: 0, S3: 0, S4: 0, S5: 0 });
  const bad = parseSheetSet({ name: '沒標題', headers: ['A', 'B'], rows: [['1', '題目']] });
  assert.equal(bad.cards.length, 0);
  assert.match(bad.issues[0].message, /主題.*情境/);
});

test('主題寫 B 卷的名稱時，棋盤用 B 卷的主題名稱', () => {
  const deck = parseSheetSet({ name: 'B', headers, rows: [row({ 主題: '情緒辨識與調節', 情境: '生氣時可以怎麼做' })] });
  assert.equal(deck.cards[0].themeId, 'S1');
  assert.equal(deck.themeNames.S1.name, '情緒辨識與調節');
});

test('整理好的套組可以直接在同一台開局、抽題、作答', () => {
  const deck = parseSheetSet(fullSet(), 0);
  let game = startLocalGame({ players: [{ name: '小樹', avatarId: 'cat' }], deckKey: 'custom:sheet', deckTitle: deck.name, themeNames: deck.themeNames, mode: 'self', cards: deck.cards, turns: 8 });
  for (let i = 0; i < 50 && game.game.phase !== 'card'; i++) {
    const phase = game.game.phase;
    game = localCommand(game, phase === 'roll' ? 'roll' : phase === 'choose' ? 'choose' : 'next', phase === 'choose' ? { theme: 'S2' } : {});
  }
  assert.equal(game.game.phase, 'card');
  assert.ok(deck.cards.some((c) => c.id === game.game.openCard.card.id));
});

test('超過上限的分頁與列會說清楚沒讀進來；老師寫的編號不會和列號撞在一起', () => {
  const many = readSheetBook({ app: 'social-monopoly-sheet', sets: Array.from({ length: 32 }, (_, i) => ({ name: 'S' + i, headers, rows: [] })) });
  assert.equal(many.sets.length, 30);
  assert.equal(many.droppedSets, 2);
  const long = readSheetBook({ app: 'social-monopoly-sheet', sets: [{ name: '長', headers, rows: Array.from({ length: 305 }, () => row({ 主題: '1', 情境: '題目' })) }] });
  assert.equal(long.sets[0].droppedRows, 5);
  const deck = parseSheetSet(long.sets[0]);
  assert.equal(deck.cards.length, 300);
  assert.match(deck.issues.at(-1).message, /第 302 列以後的 5 列沒有讀進來，請分到另一個分頁。/);
  const ids = parseSheetSet({ name: '編號', headers, rows: [row({ 編號: 'R3', 主題: '1', 情境: '一' }), row({ 主題: '1', 情境: '二' }), row({ 編號: 'R3', 主題: '1', 情境: '三' })] });
  assert.equal(new Set(ids.cards.map((c) => c.id)).size, 3);
});

test('GAS 傳回的內容要先過格式檢查', () => {
  assert.equal(readSheetBook({ sets: [] }), null, '少了 app 標記');
  assert.equal(readSheetBook('<html>'), null);
  const book = readSheetBook({ app: 'social-monopoly-sheet', title: '我的題庫', sets: [{ name: 'A', headers: ['主題', 1], rows: [[1, null, '題目']] }, 'x'] });
  assert.equal(book.sets.length, 1);
  assert.deepEqual(book.sets[0].headers, ['主題', '1']);
  assert.deepEqual(book.sets[0].rows[0], ['1', '', '題目']);
});

test('網址與圖片網址檢查', () => {
  assert.equal(sheetUrlProblem('https://script.google.com/macros/s/AKfycbzj_eWasf4wrpT3kTXWHoyxGfw25iA0X/exec'), null);
  assert.match(sheetUrlProblem('https://script.google.com/macros/s/AKfycbzj_eWasf4wrpT3kTXWHoyxGfw25iA0X/dev'), /dev/);
  assert.equal(sheetUrlProblem('https://script.google.com/a/macros/school.edu.tw/s/AKfycbzj_eWasf4wrpT3kTXWHoyxGfw25iA0X/exec'), null, '學校帳號的網址');
  assert.equal(sheetUrlProblem('https://script.google.com/a/school.edu.tw/macros/s/AKfycbzj_eWasf4wrpT3kTXWHoyxGfw25iA0X/exec'), null);
  assert.ok(sheetUrlProblem('https://evil.example/exec'));
  assert.ok(sheetUrlProblem(''));
  assert.equal(sceneImageUrl('https://drive.google.com/open?id=1_BCBej_6lGmAuVDhcUnrD5KBZhVQ8BoD'), 'https://lh3.googleusercontent.com/d/1_BCBej_6lGmAuVDhcUnrD5KBZhVQ8BoD=w1200');
  assert.equal(sceneImageUrl('https://example.com/a.png'), 'https://example.com/a.png');
  assert.equal(sceneImageUrl('http://example.com/a.png'), undefined);
  assert.equal(sceneImageUrl(''), undefined);
});

test('範本 CSV 匯入試算表後就是一個能開局的套組，沒有要改的地方', async () => {
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(new URL('../public/templates/social-monopoly-sheet-template.csv', import.meta.url), 'utf8');
  const [head, ...rows] = readCsvLib(text);
  const sets = splitSets({ name: '我的題庫', headers: head, rows });
  assert.deepEqual(sets.map((x) => x.name), ['A 卷示範'], '範本用「套組」欄分組');
  const deck = parseSheetSet(sets[0]);
  assert.equal(deck.cards.length, 40);
  assert.deepEqual(deck.issues, []);
  assert.equal(deck.playable, true);
  const deckA = (await import('../src/data/deckA.json', { with: { type: 'json' } })).default;
  for (const card of deckA) {
    const mine = deck.cards.find((c) => c.id === 'G0-' + card.id.replace(/[^\w-]/g, ''));
    assert.ok(mine, card.id);
    assert.equal(mine.type, card.type);
    assert.deepEqual(mine.check?.accept, card.check?.accept, card.id + ' 的正解');
  }
});

test('說明頁裡的程式和可下載的 .gs 檔一致', async () => {
  const { readFile } = await import('node:fs/promises');
  const gs = await readFile(new URL('../public/gas/social-monopoly-sheet.gs', import.meta.url), 'utf8');
  const page = await readFile(new URL('../public/sheet-guide.html', import.meta.url), 'utf8');
  const escaped = gs.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
  assert.ok(page.includes(escaped), '改了 .gs 要重新產生說明頁的程式區塊');
});

test('讀 CSV：引號裡的逗號、換行、雙引號，CRLF 與 BOM', () => {
  assert.deepEqual(readCsvLib('﻿主題,情境\r\n1,"有逗號,也有""引號"""\r\n2,"兩行\n文字"\r\n'), [['主題', '情境'], ['1', '有逗號,也有"引號"'], ['2', '兩行\n文字']]);
  assert.deepEqual(readCsvLib('a,b\nc,'), [['a', 'b'], ['c', '']]);
  assert.deepEqual(readCsvLib('a,b\rc,d\r'), [['a', 'b'], ['c', 'd']], '只有 CR 的換行，結尾換行不多一列');
});

test('「套組」欄分組：照出現順序，空白歸到分頁名稱，錯誤訊息的列號是試算表上的列號', () => {
  const h = ['套組', ...headers];
  const r = (set, fields) => [set, ...row(fields)];
  const sets = splitSets({ name: '我的題庫', headers: h, rows: [
    r('下課', { 主題: '1', 情境: '一' }), r('', { 主題: '2', 情境: '二' }), r('下課', { 主題: '9', 情境: '主題寫錯' }), ['', '', ''], r('午餐', { 主題: '3', 情境: '三' }),
  ] });
  assert.deepEqual(sets.map((x) => x.name), ['下課', '我的題庫', '午餐']);
  assert.deepEqual(sets[0].rowNumbers, [2, 4]);
  const deck = parseSheetSet(sets[0]);
  assert.equal(deck.cards.length, 1);
  assert.equal(deck.issues[0].row, 4, '第 4 列（不是分組後的第 2 列）');
  assert.deepEqual(splitSets({ name: '整頁', headers, rows: [row({ 主題: '1', 情境: '一' })] }).map((x) => x.name), ['整頁'], '沒有套組欄就整頁一組');
});

test('試算表網址：取出 ID 與分頁，發布到網路的網址會提醒改貼', () => {
  const id = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  assert.deepEqual(sheetLink(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=123`), { id, gid: '123' });
  assert.deepEqual(sheetLink(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`), { id, gid: null }, '沒寫分頁就不指定，讓 Google 給排第一的分頁');
  assert.deepEqual(sheetLink(`https://docs.google.com/spreadsheets/u/1/d/${id}`), { id, gid: null });
  assert.equal(sheetLink('https://docs.google.com.evil.example/spreadsheets/d/' + id), null);
  assert.equal(sheetUrlProblem(`https://docs.google.com/spreadsheets/d/${id}/edit`), null);
  assert.match(sheetUrlProblem('https://docs.google.com/spreadsheets/d/e/2PACX-1vQabcdefghijklmnopqrstuvwxyz/pubhtml'), /發布到網路/);
  assert.match(sheetUrlProblem('https://example.com/sheet'), /docs\.google\.com/);
});

test('整份截斷：提示掛在最後一組一次，列號是整份的截斷點，不是那一組最後一列的下一列', () => {
  const h = ['套組', ...headers];
  const r = (set, fields) => [set, ...row(fields)];
  const sets = splitSets({ name: '我的題庫', headers: h, droppedRows: 7, droppedFromRow: 1002, rows: [
    r('午餐', { 主題: '1', 情境: '一' }), r('下課', { 主題: '2', 情境: '二' }), r('下課', { 主題: '3', 情境: '三' }),
  ] });
  assert.deepEqual(sets.map((x) => x.name), ['午餐', '下課']);
  assert.equal(sets[0].droppedRows, undefined);
  const last = parseSheetSet(sets[1]);
  assert.match(last.issues.at(-1).message, /第 1002 列以後的 7 列沒有讀進來，請分到另一份試算表。/);
  assert.equal(last.issues.at(-1).row, 1002);
});

test('瀏覽器端程式不用 AbortSignal.timeout（Safari 16 以前沒有，舊 iPad 會直接出錯）', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const files = (await readdir(new URL('../src', import.meta.url), { recursive: true })).filter((f) => /\.(ts|tsx)$/.test(f));
  const hits = [];
  for (const f of files) {
    const text = await readFile(new URL('../src/' + f, import.meta.url), 'utf8');
    if (/AbortSignal\.timeout\(/.test(text)) hits.push(f);
  }
  assert.deepEqual(hits, []);
});
