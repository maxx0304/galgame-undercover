import test from 'node:test';
import assert from 'node:assert/strict';
import { dealRoles, winner } from '../js/game.js';
import { cleanDescription, toCard, choosePair, similarity, workSimilarity, chooseWorkPair } from '../js/vndb.js';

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

test('相似模式抽不同作品、同性別', () => {
  const c = (id, vnId, sex = 'f') => ({ id, vnId, sex, traits: [] });
  const [a, b] = choosePair([c(1, 'v1'), c(2, 'v2'), c(3, 'v3', 'm')], 'similar');
  assert.notEqual(a.vnId, b.vnId);
  assert.equal(a.sex, b.sex);
  assert.equal(choosePair([c(1, 'v1')], 'same'), null);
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
  const [x, y] = chooseWorkPair([a, w('v2', ['Mystery', 'Thriller']), w('v3', ['Mystery'])]);
  assert.ok(![x.id, y.id].includes('v1') || ![x.id, y.id].includes('v2'));
});
