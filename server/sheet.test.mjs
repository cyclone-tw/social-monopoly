// 老師自己的試算表題庫（src/domain/sheetDeck.ts）：GAS 傳回的分頁整理成題卡，能直接開局。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSheetSet, readSheetBook, sceneImageUrl, sheetUrlProblem } from '../src/domain/sheetDeck.ts';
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
  assert.match(deck.issues.at(-1).message, /5 列沒有讀進來/);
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

// 範本 CSV（scripts/build-sheet-template.py 產生）用最簡單的 CSV 規則讀回來：雙引號包住的欄位可以有逗號、換行。
function readCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

test('範本 CSV 匯入試算表後就是一個能開局的套組，沒有要改的地方', async () => {
  const { readFile } = await import('node:fs/promises');
  const text = (await readFile(new URL('../public/templates/social-monopoly-sheet-template.csv', import.meta.url), 'utf8')).replace(/^﻿/, '');
  const [head, ...rows] = readCsv(text);
  const deck = parseSheetSet({ name: '範本', headers: head, rows });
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
