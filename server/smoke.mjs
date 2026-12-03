import assert from 'node:assert/strict';

const target = new URL(process.argv[2] || 'http://127.0.0.1:8788');
const limit = Number(process.argv[3] || 10);
const sockets = new Set();

async function request(path, body, status = 200) {
  const response = await fetch(new URL('/api/' + path, target), body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}

function peer(code, token) {
  const url = new URL('/api/rooms/' + code + '/live', target);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(url, ['social-room.v1', 'seat.' + token]);
  sockets.add(ws);
  let last;
  const events = new EventTarget();
  ws.addEventListener('message', ({ data }) => {
    if (data === 'pong') return;
    last = JSON.parse(data);
    events.dispatchEvent(new Event('snapshot'));
  });
  return {
    close: () => ws.close(),
    async until(predicate) {
      if (last && predicate(last)) return last;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { cleanup(); reject(Error('未收到預期房間狀態')); }, 8000);
        const onUpdate = () => { if (predicate(last)) { cleanup(); resolve(last); } };
        const cleanup = () => { clearTimeout(timer); events.removeEventListener('snapshot', onUpdate); };
        events.addEventListener('snapshot', onUpdate);
      });
    },
  };
}

try {
  assert.equal((await request('health')).ok, true);
  const { roomCode, token: hostToken } = await request('rooms', {}, 201);
  const room = 'rooms/' + roomCode + '/';
  const host = peer(roomCode, hostToken);
  await host.until((s) => s.isHost && s.room.playerLimit === limit);
  const seats = await Promise.all(Array.from({ length: limit }, (_, i) => request(room + 'join', { name: '測試' + (i + 1) }, 201)));
  const students = seats.map(({ token }) => peer(roomCode, token));
  const lobby = await host.until((s) => s.room.players.length === limit && s.room.players.every((p) => p.online));
  assert.equal(lobby.room.players.length, limit);
  assert.equal((await request(room + 'join', { name: '多一位' }, 400)).error, 'room_full');
  assert.equal((await request(room + 'start', { token: seats[0].token, deck: 'A' }, 403)).error, 'host_only');
  await request(room + 'start', { token: hostToken, deck: 'A', mode: 'teacher' });
  const roles = await Promise.all(students.map((student) => student.until((s) => s.game?.phase === 'roll')));
  let active = roles.findIndex((s) => s.playerIndex === 0);
  const activeToken = seats[active].token;
  if (limit > 1) {
    const other = seats.find((_, i) => i !== active);
    assert.equal((await request(room + 'command', { token: other.token, type: 'roll', revision: 0 }, 403)).error, 'not_your_turn');
  }
  const rolled = await request(room + 'command', { token: activeToken, type: 'roll', revision: 0 });
  const allRolled = await Promise.all(students.map((student) => student.until((s) => s.game?.revision === 1)));
  assert.ok(allRolled.every(({ game }) => game.die === rolled.game.die && game.players[0].position === game.die));
  assert.equal((await request(room + 'command', { token: activeToken, type: 'roll', revision: 0 }, 409)).error, 'stale_revision');

  students[active].close();
  await host.until((s) => !s.room.players[0].online);
  const recovered = peer(roomCode, activeToken);
  const restored = await recovered.until((s) => s.playerIndex === 0 && s.game?.revision === 1);
  assert.equal(restored.game.openCard.card.id, rolled.game.openCard.card.id);
  assert.ok(!('correctCriteria' in restored.game.openCard.card));

  const hostView = await host.until((s) => s.game?.revision === 1);
  const card = hostView.game.openCard.card;
  assert.ok(!('accept' in restored.game.openCard.card), '學生端不應拿到正解');
  let revision = 1;
  if (card.autoCheck) {
    // 有正解的題目立即回饋，不必等教師判定；太快送出會被擋下。
    assert.equal((await request(room + 'command', { token: activeToken, type: 'submit', option: card.accept[0], revision }, 400)).error, 'too_fast');
    await new Promise((resolve) => setTimeout(resolve, 1600));
    await request(room + 'command', { token: activeToken, type: 'submit', option: card.accept[0], revision });
    revision += 1;
  } else {
    await request(room + 'command', { token: activeToken, type: 'submit', option: 0, revision });
    await host.until((s) => s.game?.revision === revision + 1 && s.game.submission);
    await request(room + 'command', { token: hostToken, type: 'judge', result: 'done', revision: revision + 1 });
    revision += 2;
  }
  const ended = await recovered.until((s) => s.game?.phase === 'turn_end');
  assert.ok(ended.game.outcome.points > 0);
  await request(room + 'command', { token: activeToken, type: 'next', revision });
  revision += 1;
  await host.until((s) => s.game?.revision === revision && s.game.currentPlayer === (limit === 1 ? 0 : 1));
  const records = await fetch(new URL('/api/rooms/' + roomCode + '/records', target), { headers: { Authorization: 'Bearer ' + hostToken } }).then((r) => r.json());
  assert.equal(records.events.length, 1);
  await request(room + 'command', { token: hostToken, type: 'finish', revision });
  await recovered.until((s) => s.game?.phase === 'finished');
  console.log(`房間支援 ${limit} 位玩家。全員同步、超額限制、輪流、斷線復原與教師結算均通過。`);
} finally {
  for (const socket of sockets) socket.close();
}
