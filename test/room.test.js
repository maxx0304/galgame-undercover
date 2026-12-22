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
