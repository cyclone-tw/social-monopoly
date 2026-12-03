import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, startRoom, publicRoom } from './room.mjs';

const add = (room, n) => joinRoom(room, { playerId: `id${n}`, name: `玩家${n}` });

test('預設十人，拒絕第十一人，重新加入不重複佔位', () => {
  let room = createRoom({ hostId: 'host' });
  for (let n = 1; n <= 10; n++) room = add(room, n);
  assert.equal(room.players.length, 10);
  assert.equal(add(room, 1), room);
  assert.throws(() => add(room, 11), { code: 'room_full' });
});

test('人數上限可調整並驗證範圍', () => {
  let room = createRoom({ hostId: 'host', playerLimit: 1 });
  room = add(room, 1);
  assert.throws(() => add(room, 2), { code: 'room_full' });
  assert.throws(() => createRoom({ hostId: 'host', playerLimit: 0 }), { code: 'invalid_limit' });
  assert.equal(createRoom({ hostId: 'host', playerLimit: 12 }).playerLimit, 12);
});

test('只有房主可開始，開始後不可加入', () => {
  let room = add(createRoom({ hostId: 'host' }), 1);
  assert.throws(() => startRoom(room, 'student'), { code: 'host_only' });
  room = startRoom(room, 'host');
  assert.equal(add(room, 1), room);
  assert.throws(() => add(room, 2), { code: 'game_started' });
  assert.equal(room.revision, 2);
});

test('公開狀態不洩漏身分憑證', () => {
  const room = add(createRoom({ hostId: 'secret-host' }), 1);
  assert.deepEqual(publicRoom(room).players, [{ name: '玩家1' }]);
  assert.equal(JSON.stringify(publicRoom(room)).includes('secret'), false);
  assert.equal(JSON.stringify(publicRoom(room)).includes('id1'), false);
});
