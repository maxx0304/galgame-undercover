import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, join, deal, act, viewFor, guessMatches } from '../js/room.js';

const pair = [{ name: '鳥居 小羽', romaji: 'Torii Kohane' }, { name: 'B', romaji: 'B' }];
function game(n = 4, opts = { undercover: 1, blank: 0 }) {
  const room = createRoom('ABCDE');
  for (let i = 0; i < n; i++) join(room, 'p' + i, 'P' + i);
  deal(room, opts, pair);
  room.players.forEach(p => act(room, p.id, { type: 'seen' }));
  return room;
}

test('視角不洩漏別人的身分與卡片', () => {
  const room = game();
  const v = viewFor(room, 'p0');
  assert.equal(v.reveal, null);
  assert.ok(v.players.every(p => p.role === null));
  assert.equal(v.me.card, room.cards[room.players[0].role]);
});

test('只有房主能開投票，票投完自動淘汰臥底', () => {
  const room = game();
  act(room, 'p1', { type: 'openVote' });
  assert.equal(room.phase, 'talk');
  act(room, 'p0', { type: 'openVote' }, true);
  const spy = room.players.find(p => p.role === 'undercover');
  for (const p of room.players) {
    act(room, p.id, { type: 'vote', target: p === spy ? room.players.find(x => x !== spy).id : spy.id });
  }
  assert.equal(room.winner, 'civilian');
});

test('平票進下一輪', () => {
  const room = game();
  act(room, 'p0', { type: 'openVote' }, true);
  [['p0', 'p1'], ['p1', 'p0'], ['p2', 'p3'], ['p3', 'p2']].forEach(([a, b]) => act(room, a, { type: 'vote', target: b }));
  assert.equal(room.round, 2);
  assert.ok(room.players.every(p => p.alive));
});

test('白板猜名字', () => {
  assert.ok(guessMatches(pair[0], '小羽'));
  assert.ok(guessMatches(pair[0], 'kohane'));
  assert.ok(guessMatches(pair[0], '鳥居小羽'));
  assert.ok(!guessMatches(pair[0], '鳥'));
});

test('開始後新玩家不能加入，原玩家可重連', () => {
  const room = game();
  assert.equal(join(room, 'new', 'X'), false);
  assert.equal(join(room, 'p1', 'P1'), true);
});

test('房內的人都能加題庫，只能移除自己的；房主可移除任何人的', () => {
  const room = createRoom('ABCDE');
  join(room, 'host', 'H'); join(room, 'g1', 'A'); join(room, 'g2', 'B');
  const item = { type: 'vn', id: 'v17', title: 'T', image: 'https://evil.example/x.jpg' };
  act(room, 'g1', { type: 'poolAdd', item });
  act(room, 'g2', { type: 'poolAdd', item });
  assert.equal(room.pool.length, 1);
  assert.equal(room.pool[0].image, null);
  act(room, 'g2', { type: 'poolRemove', key: 'v17' });
  assert.equal(room.pool.length, 1);
  assert.equal(viewFor(room, 'g1').pool[0].mine, true);
  act(room, 'host', { type: 'poolRemove', key: 'v17' }, true);
  assert.equal(room.pool.length, 0);
  act(room, 'g1', { type: 'poolAdd', item: { type: 'char', id: 'v1' } });
  assert.equal(room.pool.length, 0);
});

test('候選清單：所有人看到同一份，白板點選猜測', () => {
  const room = createRoom('ABCDE');
  for (let i = 0; i < 5; i++) join(room, 'p' + i, 'P' + i);
  const cards = Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, name: 'N' + i }));
  deal(room, { undercover: 1, blank: 1 }, cards);
  assert.equal(viewFor(room, 'p0').board.length, 10);
  assert.deepEqual(viewFor(room, 'p0').board, viewFor(room, 'p1').board);
  const blank = room.players.find(p => p.role === 'blank');
  Object.assign(room, { phase: 'guess', guesser: blank.id });
  act(room, blank.id, { type: 'guess', pick: 'c0' });
  assert.equal(room.winner, 'blank');
  deal(room, { undercover: 1, blank: 1 }, cards.slice(0, 2));
  assert.equal(room.board.length, 0);
});

test('一個人加兩個電腦玩家可以玩完整局', () => {
  const room = createRoom('ABCDE');
  join(room, 'me', 'M');
  act(room, 'me', { type: 'addBot' }, true);
  act(room, 'me', { type: 'addBot' }, true);
  deal(room, { undercover: 1, blank: 0 }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  act(room, 'me', { type: 'seen' });
  assert.equal(room.phase, 'talk');
  for (let i = 0; i < 100 && room.phase !== 'end'; i++) {
    act(room, 'me', { type: 'openVote' }, true);
    const me = room.players[0];
    if (room.phase === 'vote' && me.alive) {
      act(room, 'me', { type: 'vote', target: room.players.find(p => p.alive && p !== me).id });
    }
  }
  assert.equal(room.phase, 'end');
});

test('挑角色：只有加入者或房主能改，格式不對的忽略', () => {
  const room = createRoom('ABCDE');
  join(room, 'host', 'H'); join(room, 'g1', 'A'); join(room, 'g2', 'B');
  act(room, 'g1', { type: 'poolAdd', item: { type: 'vn', id: 'v17', title: 'T' } });
  act(room, 'g2', { type: 'poolChars', key: 'v17', chars: ['c1'] });
  assert.equal(room.pool[0].chars, undefined);
  act(room, 'g1', { type: 'poolChars', key: 'v17', chars: ['c1', 'x', 'c1'] });
  assert.deepEqual(room.pool[0].chars, ['c1']);
});

test('玩法由房主決定，房內的人看得到', () => {
  const room = createRoom('ABCDE');
  join(room, 'host', 'H'); join(room, 'g1', 'A');
  act(room, 'g1', { type: 'setMode', mode: 'work' });
  assert.equal(viewFor(room, 'g1').mode, 'char');
  act(room, 'host', { type: 'setMode', mode: 'work' }, true);
  assert.equal(viewFor(room, 'g1').mode, 'work');
  assert.equal(viewFor(room, 'g1').kind, 'work');
});
