// 同一台輪流玩（src/screens/Online/localRoom.ts）：用跨裝置房間同一套規則，在瀏覽器裡跑。
import test from 'node:test';
import assert from 'node:assert/strict';
import { localCommand, localRecords, localSnapshot, startLocalGame } from '../src/screens/Online/localRoom.ts';
import deckA from '../src/data/deckA.json' with { type: 'json' };

const players = [{ name: '小樹', avatarId: 'cat' }, { name: '星星', avatarId: 'dog' }];
const later = (game, ms = 60_000) => game.game.startedAt + ms;

/** 一直擲骰、選主題，直到抽到一張要老師判定的題目（沒有自動判定）。 */
function drawTeacherCard(game) {
  for (let i = 0; i < 200; i++) {
    const g = game.game;
    if (g.phase === 'card' && !localSnapshot(game, later(game)).game.openCard.card.autoCheck) return game;
    if (g.phase === 'roll') game = localCommand(game, 'roll');
    else if (g.phase === 'choose') game = localCommand(game, 'choose', { theme: 'S2' });
    else if (g.phase === 'card') game = localCommand(game, 'skip');
    else if (g.phase === 'turn_end') game = localCommand(game, 'next');
  }
  throw new Error('抽不到要老師判定的題目');
}

test('同機遊玩：每位玩家輪流在這台作答，老師在這台判定，紀錄存在這局', () => {
  let game = startLocalGame({ players, deckKey: 'A', deckTitle: 'A 卷', mode: 'teacher', cards: deckA, turns: 8 });
  assert.equal(game.game.turnLimit, 8);
  game = drawTeacherCard(game);
  const snap = localSnapshot(game);
  assert.equal(snap.local, true);
  assert.equal(snap.isHost, true, '教師帶領：這台顯示老師的判定按鈕');
  assert.equal(snap.game.openCard.card.accept, undefined, '同一個螢幕學生也看得到，不放參考答案');
  assert.equal(snap.game.openCard.card.correctCriteria, undefined);
  const card = game.game.openCard.card;
  const count = card.options?.length || (card.type === 'truefalse' ? 2 : 0);
  game = localCommand(game, 'submit', count ? { option: 0 } : {}, later(game));
  game = localCommand(game, 'judge', { result: 'done' }, later(game));
  assert.equal(game.log.at(-1).result, 'done');
  assert.equal(game.log.at(-1).source, 'teacher');
  game = localCommand(game, 'observe', { level: 'independent' });
  assert.equal(game.log.at(-1).result, 'observed_independent');
  assert.equal(game.game.events.length, 0, '事件已移進這局的紀錄');
  game = localCommand(game, 'next');
  assert.throws(() => localCommand(game, 'judge', { result: 'done' }), { code: 'invalid_phase' });
  game = localCommand(game, 'finish');
  assert.equal(game.game.phase, 'finished');
  // 結算畫面下載 CSV 用的就是這局的紀錄：老師判定與觀察都在，學生名字是玩家輸入的名字
  const records = localRecords(game);
  assert.equal(records.sessionId, game.game.sessionId);
  assert.deepEqual(records.events.map((e) => e.result), ['done', 'observed_independent']);
  assert.ok(records.events.every((e) => players.some((p) => p.name === e.student)));
});

test('自主練習：這台不顯示老師判定；名字不合格或題庫缺主題就不開局', () => {
  const game = startLocalGame({ players, deckKey: 'A', deckTitle: 'A 卷', mode: 'self', cards: deckA });
  assert.equal(localSnapshot(game).isHost, false);
  assert.equal(game.game.turnLimit, 16);
  assert.throws(() => startLocalGame({ players: [{ name: '', avatarId: 'cat' }], deckKey: 'A', deckTitle: '', mode: 'self', cards: deckA }), { code: 'invalid_name' });
  assert.throws(() => startLocalGame({ players, deckKey: 'A', deckTitle: '', mode: 'self', cards: deckA.filter((c) => c.themeId !== 'S3') }), { code: 'incomplete_deck' });
});

test('同一台輪流玩：設定頁選的動物記進遊戲（舊代號換成對應的動物）', () => {
  const game = startLocalGame({ players: [{ name: '小樹', avatarId: 'fox' }, { name: '星星', avatarId: 'rabbit' }], deckKey: 'A', deckTitle: 'A 卷', mode: 'self', cards: deckA });
  assert.deepEqual(game.game.players.map((p) => p.pet), ['fox', 'bunny']);
});
