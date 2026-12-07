import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, startRoom, publicRoom, takenPets, PETS } from './room.mjs';
import { createGame } from './game.mjs';
import { PET_NAME } from '../src/domain/pets.ts';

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
  assert.deepEqual(publicRoom(room).players, [{ name: '玩家1', pet: 'dog' }]);
  assert.equal(JSON.stringify(publicRoom(room)).includes('secret'), false);
  assert.equal(JSON.stringify(publicRoom(room)).includes('id1'), false);
});

test('學生加入時可選動物：同房不能重複、不認得的代號拒絕、不選就配一隻還沒人用的', () => {
  let room = createRoom({ hostId: 'host' });
  room = joinRoom(room, { playerId: 'a', name: '小樹', pet: 'dog' });
  assert.equal(room.players[0].pet, 'dog');
  assert.throws(() => joinRoom(room, { playerId: 'b', name: '星星', pet: 'dog' }), { code: 'pet_taken' });
  assert.throws(() => joinRoom(room, { playerId: 'b', name: '星星', pet: 'dragon' }), { code: 'invalid_pet' });
  assert.throws(() => joinRoom(room, { playerId: 'b', name: '星星', pet: { id: 'cat' } }), { code: 'invalid_pet' });
  room = joinRoom(room, { playerId: 'b', name: '星星' });
  assert.equal(room.players[1].pet, 'cat', '不選時跳過已被選走的小狗');
  room = joinRoom(room, { playerId: 'c', name: '小雨', pet: '' });
  assert.equal(room.players[2].pet, 'bunny');
  assert.deepEqual(takenPets(room), ['dog', 'cat', 'bunny']);
  assert.deepEqual(publicRoom(room).players, [{ name: '小樹', pet: 'dog' }, { name: '星星', pet: 'cat' }, { name: '小雨', pet: 'bunny' }]);
  // 重新加入不換動物
  assert.equal(joinRoom(room, { playerId: 'a', name: '小樹', pet: 'fox' }), room);
  const game = createGame(startRoom(room, 'host'), ['S1', 'S2', 'S3', 'S4', 'S5'].map((themeId) => ({ id: themeId, themeId, scaffolds: [] })), () => 0);
  assert.deepEqual(game.players.map((p) => p.pet), ['dog', 'cat', 'bunny']);
});

test('24 隻動物都配得到；房間滿 24 人後不選的人沒有動物，畫面改用座位預設', () => {
  let room = createRoom({ hostId: 'host', playerLimit: 30 });
  for (let n = 1; n <= 25; n++) room = joinRoom(room, { playerId: `id${n}`, name: `玩家${n}` });
  assert.equal(new Set(takenPets(room)).size, 24);
  assert.equal(room.players[24].pet, undefined);
});

test('伺服器的動物清單和前端 pets.ts 一樣', () => {
  assert.deepEqual([...PETS].sort(), Object.keys(PET_NAME).sort());
});
