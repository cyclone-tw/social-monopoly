import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, startRoom } from './room.mjs';
import { createGame, gameCommand, publicGame } from './game.mjs';

const cards = ['S1', 'S2', 'S3', 'S4', 'S5'].map((themeId) => ({ id: themeId, themeId, scaffolds: [{ level: 1, text: '提示' }] }));
const random = () => 0;
function fixture() {
  let room = createRoom({ hostId: 'host' });
  room = joinRoom(room, { playerId: 'one', name: '小一' });
  room = joinRoom(room, { playerId: 'two', name: '小二' });
  return createGame(startRoom(room, 'host'), cards, random);
}
const command = (game, actorId, type, extra = {}) => gameCommand(game, { actorId, hostId: 'host', expectedRevision: game.revision, type, ...extra }, random);

test('伺服器控制擲骰、教師判定與輪流', () => {
  let game = fixture();
  assert.throws(() => command(game, 'two', 'roll'), { code: 'not_your_turn' });
  game = command(game, 'one', 'roll');
  assert.equal(game.die, 1);
  assert.equal(game.players[0].position, 1);
  assert.throws(() => command(game, 'one', 'judge', { result: 'done' }), { code: 'host_only' });
  assert.throws(() => command(game, 'host', 'judge', { result: 'done' }), { code: 'invalid_phase' });
  game = command(game, 'one', 'submit');
  game = command(game, 'host', 'judge', { result: 'done' });
  assert.equal(game.players[0].score, 15);
  game = command(game, 'one', 'next');
  assert.equal(game.currentPlayer, 1);
});

test('重複與過期指令不改變狀態', () => {
  const before = fixture();
  const after = command(before, 'one', 'roll');
  assert.throws(() => gameCommand(after, { actorId: 'one', expectedRevision: 0, type: 'roll' }, random), { code: 'stale_revision' });
  assert.equal(before.players[0].position, 0);
  assert.equal(after.players[0].position, 1);
});

test('提示後再試，且不向玩家公開身分與未抽取題庫', () => {
  let game = command(fixture(), 'one', 'roll');
  game = command(game, 'one', 'submit');
  game = command(game, 'host', 'judge', { result: 'retry' });
  assert.equal(game.hintLevel, 1);
  assert.equal(game.phase, 'card');
  game = command(game, 'one', 'submit');
  game = command(game, 'host', 'judge', { result: 'hinted' });
  assert.equal(game.players[0].score, 10);
  const visible = publicGame(game);
  assert.equal('cards' in visible, false);
  assert.equal('id' in visible.players[0], false);
});


test('學生送出可用的選項後教師才能給回饋，遊戲只公開已顯示提示', () => {
  let game = command(fixture(), 'one', 'roll');
  game.openCard.card = { ...game.openCard.card, type: 'choice', options: ['甲', '乙'], correctCriteria: '教師觀察依據' };
  assert.throws(() => command(game, 'one', 'submit', { option: 2 }), { code: 'invalid_option' });
  assert.throws(() => command(game, 'two', 'submit', { option: 0 }), { code: 'not_your_turn' });
  assert.deepEqual(publicGame(game).openCard.card.scaffolds, []);
  assert.ok(!('correctCriteria' in publicGame(game).openCard.card));
  assert.equal(publicGame(game, true).openCard.card.correctCriteria, '教師觀察依據');
  game = command(game, 'one', 'submit', { option: 1 });
  assert.equal(publicGame(game).submission.option, 1);
  game = command(game, 'host', 'judge', { result: 'retry' });
  assert.equal(game.submission, null);
  assert.equal(publicGame(game).openCard.card.scaffolds.length, 1);
});

test('教師可以略過離線回合並結算，學生不能控制本局結束', () => {
  let game = command(fixture(), 'host', 'skip');
  assert.equal(game.currentPlayer, 1);
  assert.throws(() => command(game, 'two', 'finish'), { code: 'host_only' });
  game = command(game, 'host', 'finish');
  assert.equal(game.phase, 'finished');
  assert.throws(() => command(game, 'host', 'skip'), { code: 'invalid_phase' });
});
