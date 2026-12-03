// 同一台輪流玩（src/screens/Online/localRoom.ts）：用跨裝置房間同一套規則，在瀏覽器裡跑。
import test from 'node:test';
import assert from 'node:assert/strict';
import { localCommand, localSnapshot, startLocalGame, toResultRecord } from '../src/screens/Online/localRoom.ts';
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
  const record = toResultRecord(game, later(game, 5 * 60_000));
  assert.equal(record.endReason, 'manual');
  assert.equal(record.durationMin, 5);
  assert.deepEqual(record.players.map((p) => p.avatarId), ['cat', 'dog']);
  const scorer = record.players.find((p) => p.doneCount === 1);
  assert.ok(scorer, '判定完成的那題算進成果');
  assert.equal(scorer.rank, 1);
});

test('自主練習：這台不顯示老師判定；名字不合格或題庫缺主題就不開局', () => {
  const game = startLocalGame({ players, deckKey: 'A', deckTitle: 'A 卷', mode: 'self', cards: deckA });
  assert.equal(localSnapshot(game).isHost, false);
  assert.equal(game.game.turnLimit, 16);
  assert.throws(() => startLocalGame({ players: [{ name: '', avatarId: 'cat' }], deckKey: 'A', deckTitle: '', mode: 'self', cards: deckA }), { code: 'invalid_name' });
  assert.throws(() => startLocalGame({ players, deckKey: 'A', deckTitle: '', mode: 'self', cards: deckA.filter((c) => c.themeId !== 'S3') }), { code: 'incomplete_deck' });
});
