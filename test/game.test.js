import test from 'node:test';
import assert from 'node:assert/strict';
import { dealRoles, winner } from '../js/game.js';
import { cleanDescription, toCard } from '../js/vndb.js';
import { similarity, pickUndercover, workSimilarity, pickWork } from '../js/match.js';

test('發身分的人數正確', () => {
  const roles = dealRoles(7, 2, 1).map(p => p.role);
  assert.equal(roles.filter(r => r === 'civilian').length, 4);
  assert.equal(roles.filter(r => r === 'undercover').length, 2);
  assert.throws(() => dealRoles(4, 2, 0));
});

test('勝負判定', () => {
  const p = (...r) => r.map(role => ({ role, alive: true }));
  assert.equal(winner(p('civilian', 'civilian')), 'civilian');
  assert.equal(winner(p('civilian', 'undercover')), 'undercover');
  assert.equal(winner(p('civilian', 'civilian', 'blank')), null);
});

test('劇透與 BBCode 會移除', () => {
  assert.equal(cleanDescription('A [spoiler]secret[/spoiler][url=/c1]B[/url]'), 'A B');
});

const raw = (over = {}) => ({
  id: 'c1', name: 'A', sex: ['f', 'f'], description: 'x'.repeat(80), traits: [],
  image: { url: 'x', sexual: 0, violence: 0 },
  vns: [{ id: 'v1', role: 'main', spoiler: 0, title: 'T', titles: [] }], ...over,
});

test('過濾不安全圖片與非主要角色', () => {
  assert.ok(toCard(raw(), ['v1']));
  assert.equal(toCard(raw({ image: { url: 'x', sexual: 1, violence: 0 } }), ['v1']), null);
  assert.equal(toCard(raw(), ['v2']), null);
});

const ch = (id, hair, length, personality, extra = {}) => ({ id, vnId: 'v' + id, sex: 'f', ...extra, traits: [
  { name: hair, group: 'Hair' }, { name: length, group: 'Hair' },
  ...personality.map(name => ({ name, group: 'Personality' }))] });

test('難度決定髮色與性格要多像', () => {
  const civ = ch(1, 'Black', 'Long', ['Kind', 'Shy']);
  const twin = ch(2, 'Black', 'Long', ['Kind', 'Shy']);
  const half = ch(3, 'Black', 'Short', ['Kind']);
  const other = ch(4, 'Blond', 'Long', ['Kind']);
  const male = ch(5, 'Black', 'Long', ['Kind', 'Shy'], { sex: 'm' });
  const all = [civ, twin, half, other, male];
  assert.equal(pickUndercover(civ, all, 'hard').id, 2);
  assert.ok([2, 3].includes(pickUndercover(civ, all, 'normal').id));
  assert.equal(pickUndercover(civ, all, 'easy').id, 4);
});

test('藍色頭髮和藍色眼睛不算相同特徵', () => {
  const card = group => ({ traits: [{ name: 'Blue', group }] });
  assert.equal(similarity(card('Hair'), card('Eyes')), 0);
  assert.equal(similarity(card('Hair'), card('Hair')), 3);
});

test('作品模式：排除同系列，挑標籤相近的', () => {
  const w = (id, tags, related = []) => ({ id, related, tags: tags.map(name => ({ name, rating: 3 })) });
  const a = w('v1', ['Mystery', 'Thriller'], ['v2']);
  assert.ok(workSimilarity(a, w('v3', ['Mystery'])) > workSimilarity(a, w('v4', ['Comedy'])));
  assert.equal(pickWork(a, [a, w('v2', ['Mystery', 'Thriller']), w('v3', ['Mystery'])], 'hard').id, 'v3');
});
