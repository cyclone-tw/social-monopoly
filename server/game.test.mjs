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

// ── 自主練習與立即回饋 ──
const keyed = (overrides = {}) => ({
  type: 'choice', options: ['甲', '乙', '丙'], scenario: '情境',
  check: { mode: 'auto', accept: [1], why: '乙最合適', wrong: { 0: '甲會讓人受傷', 2: '丙不安全' } },
  scaffolds: [{ level: 1, text: '提示一' }, { level: 2, text: '提示二' }],
  ...overrides,
});
function selfFixture(card, mode = 'self') {
  let room = createRoom({ hostId: 'host' });
  room = joinRoom(room, { playerId: 'one', name: '小一' });
  room = joinRoom(room, { playerId: 'two', name: '小二' });
  const deck = ['S1', 'S2', 'S3', 'S4', 'S5'].map((themeId) => ({ id: themeId, themeId, ...card }));
  return createGame(startRoom(room, 'host'), deck, random, { mode, sessionId: 'T1', deck: 'A', now: 0 });
}
const at = (game, actorId, type, now, extra = {}) =>
  gameCommand(game, { actorId, hostId: 'host', expectedRevision: game.revision, type, ...extra }, random, now);

test('選擇題第一次就答對：立即回饋、得分與印章，學生端看不到正解', () => {
  let game = at(selfFixture(keyed()), 'one', 'roll', 0);
  assert.equal(publicGame(game, false, 0).openCard.card.accept, undefined);
  assert.equal(publicGame(game, false, 0).openCard.card.autoCheck, true);
  assert.throws(() => at(game, 'one', 'submit', 500, { option: 1 }), { code: 'too_fast' });
  game = at(game, 'one', 'submit', 2000, { option: 1 });
  assert.equal(game.phase, 'turn_end');
  assert.equal(game.outcome.kind, 'correct');
  assert.equal(game.outcome.why, '乙最合適');
  assert.equal(game.players[0].score, 15);
  assert.deepEqual(game.players[0].stamps, ['S1']);
  assert.equal(game.events.length, 1);
  assert.equal(game.events[0].result, 'correct');
  assert.equal(game.events[0].source, 'auto');
  assert.equal(game.events[0].eventId, 'T1-0001');
});

test('答錯會說明錯在哪、給提示，不能重選同一個；刪到只剩正解就公布答案、不算答對', () => {
  let game = at(selfFixture(keyed()), 'one', 'roll', 0);
  game = at(game, 'one', 'submit', 2000, { option: 0 });
  assert.equal(game.phase, 'card');
  assert.equal(game.feedback.wrongWhy, '甲會讓人受傷');
  assert.equal(game.hintLevel, 1);
  assert.equal(game.events[0].result, 'incorrect');
  assert.throws(() => at(game, 'one', 'submit', 3000, { option: 0 }), { code: 'already_tried' });
  game = at(game, 'one', 'submit', 3000, { option: 2 });
  assert.equal(game.outcome.kind, 'revealed');
  assert.deepEqual(game.outcome.accept, [1]);
  assert.equal(game.players[0].score, 2);
  assert.deepEqual(game.players[0].stamps, []);
  assert.equal(game.events[0].result, 'revealed');
});

test('二選一答錯直接公布，答錯後再答對只拿一半分數', () => {
  let game = at(selfFixture(keyed({ options: ['甲', '乙'], check: { mode: 'auto', accept: [1], why: '', wrong: { 0: '不好' } } })), 'one', 'roll', 0);
  game = at(game, 'one', 'submit', 2000, { option: 0 });
  assert.equal(game.outcome.kind, 'revealed');
  game = at(selfFixture(keyed()), 'one', 'roll', 0);
  game = at(game, 'one', 'submit', 2000, { option: 0 });
  game = at(game, 'one', 'submit', 3000, { option: 1 });
  assert.equal(game.outcome.kind, 'correct');
  assert.equal(game.players[0].score, 10);
});

test('開放題自主模式要思考一段時間才能回報，記為自評練習而非答對', () => {
  let game = at(selfFixture({ type: 'open', scaffolds: [{ level: 1, text: '句型' }] }), 'one', 'roll', 0);
  assert.throws(() => at(game, 'one', 'submit', 3000), { code: 'too_fast' });
  assert.throws(() => at(game, 'two', 'submit', 9000), { code: 'not_your_turn' });
  game = at(game, 'one', 'submit', 9000);
  assert.equal(game.outcome.kind, 'practice');
  assert.equal(game.events[0].result, 'practice_done');
  assert.equal(game.events[0].source, 'self_report');
  assert.throws(() => at(game, 'one', 'judge', 9000, { result: 'done' }), { code: 'host_only' });
});

test('沒有正解設定的選擇題不自動判定，教師模式等教師、教師可補觀察', () => {
  let game = at(selfFixture({ type: 'choice', options: ['甲', '乙'], scaffolds: [{ level: 1, text: '提示' }] }, 'teacher'), 'one', 'roll', 0);
  assert.equal(publicGame(game).openCard.card.autoCheck, false);
  game = at(game, 'one', 'submit', 100, { option: 0 });
  assert.equal(game.phase, 'card');
  game = at(game, 'host', 'judge', 200, { result: 'done' });
  assert.equal(game.events[0].source, 'teacher');
  game = at(game, 'host', 'observe', 300, { level: 'hinted' });
  assert.equal(game.events[0].result, 'observed_hinted');
  assert.equal(game.events[0].student, '小一');
  assert.throws(() => at(game, 'host', 'observe', 400, { level: 'hinted' }), { code: 'invalid_phase' });
  assert.throws(() => at(game, 'one', 'observe', 400, { level: 'hinted' }), { code: 'host_only' });
});

test('教師帶領模式中，有正解的選擇題也立即回饋', () => {
  let game = at(selfFixture(keyed(), 'teacher'), 'one', 'roll', 0);
  game = at(game, 'one', 'submit', 2000, { option: 1 });
  assert.equal(game.outcome.kind, 'correct');
  assert.equal(publicGame(game, true).outcome.why, '乙最合適');
});

test('學生可自行看提示，提示用完會拒絕', () => {
  let game = at(selfFixture(keyed()), 'one', 'roll', 0);
  game = at(game, 'one', 'hint', 100);
  game = at(game, 'one', 'hint', 200);
  assert.equal(publicGame(game).openCard.card.scaffolds.length, 2);
  assert.throws(() => at(game, 'one', 'hint', 300), { code: 'no_more_hints' });
  game = at(game, 'one', 'submit', 2000, { option: 1 });
  assert.equal(game.players[0].score, 10);
});

test('內建題卡的正解設定都有效，每個錯誤選項都有說明', async () => {
  const { readFile } = await import('node:fs/promises');
  const { autoCheck, optionCount } = await import('./game.mjs');
  for (const file of ['deckA', 'deckB']) {
    const cards = JSON.parse(await readFile(new URL('../src/data/' + file + '.json', import.meta.url)));
    for (const card of cards.filter((item) => item.check)) {
      const check = autoCheck(card);
      assert.ok(check, card.id);
      for (let i = 0; i < optionCount(card); i++) {
        if (!check.accept.includes(i)) assert.ok(check.wrong[String(i)], card.id + ' 缺少選項 ' + i + ' 的說明');
      }
    }
  }
});

test('試算表的欄位標題和伺服器的事件欄位一一對應', async () => {
  const { EVENT_FIELDS, normalizeEvent } = await import('./events.mjs');
  const { HEADERS, eventRow } = await import('./google.mjs');
  assert.equal(HEADERS.length, EVENT_FIELDS.length + 1);
  const row = eventRow({ eventId: 'ABC123-0001', eventAt: '2026-12-03T07:00:00.000Z', student: '小樹', result: 'correct', source: 'auto', stamp: true }, new Date('2026-12-03T07:00:05Z'));
  assert.equal(row.length, HEADERS.length);
  assert.equal(row[1], '2026-12-03 15:00:00');
  assert.equal(row.at(-1), '2026-12-03 15:00:05');
  assert.equal(normalizeEvent({ eventId: 'bad id', result: 'correct', source: 'auto' }), null);
  assert.equal(normalizeEvent({ eventId: 'ABC123-0001', result: 'correct', source: 'auto', student: '一二三四五六七八九十', extra: 1 }).student.length, 8);
});

test('情境圖只公開安全的路徑', async () => {
  const { sceneImage } = await import('./game.mjs');
  assert.ok(sceneImage('/scenes/A-S2-02.webp'));
  assert.ok(sceneImage('https://example.com/a.png'));
  assert.ok(!sceneImage('javascript:alert(1)'));
  assert.ok(!sceneImage('/scenes/../secret.webp'));
  let game = at(selfFixture(keyed({ image: '/scenes/x.webp' })), 'one', 'roll', 0);
  assert.equal(publicGame(game).openCard.card.image, '/scenes/x.webp');
  game = at(selfFixture(keyed({ image: 'data:text/html,hi' })), 'one', 'roll', 0);
  assert.equal(publicGame(game).openCard.card.image, undefined);
});

test('每個主題只有 1～2 題、10 位學生玩到 40 回合，也不會抽不到題（題目用完就重新洗牌）', () => {
  for (const perTheme of [1, 2]) {
    let seed = 7 + perTheme;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const few = ['S1', 'S2', 'S3', 'S4', 'S5'].flatMap((themeId) => Array.from({ length: perTheme }, (_, i) => ({ id: `${themeId}-${i}`, themeId, scaffolds: [] })));
    let room = createRoom({ hostId: 'host' });
    for (let i = 0; i < 10; i++) room = joinRoom(room, { playerId: 'p' + i, name: '生' + i });
    let game = createGame(startRoom(room, 'host'), few, rand, { turns: 40 });
    const send = (actorId, type, extra = {}) => { game = gameCommand(game, { actorId, hostId: 'host', expectedRevision: game.revision, type, ...extra }, rand); };
    let draws = 0;
    for (let step = 0; game.phase !== 'finished'; step++) {
      assert.ok(step < 20000, '遊戲沒有結束');
      const player = game.players[game.currentPlayer];
      if (game.phase === 'roll') send(player.id, 'roll');
      else if (game.phase === 'choose') {
        const missing = ['S1', 'S2', 'S3', 'S4', 'S5'].filter((t) => !player.stamps.includes(t));
        send(player.id, 'choose', { theme: (missing.length ? missing : ['S1'])[0] });
      } else if (game.phase === 'card') {
        draws++;
        assert.ok(few.some((c) => c.id === game.openCard.card.id));
        send(player.id, 'submit');
        send('host', 'judge', { result: draws % 3 ? 'done' : 'retry' });
      } else if (game.phase === 'turn_end') send(player.id, 'next');
      else assert.fail('未預期的階段 ' + game.phase);
    }
    assert.ok(draws > 5 * perTheme, `只抽了 ${draws} 次，沒有測到洗牌後重抽`);
  }
});
