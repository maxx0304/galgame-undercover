// 出題規則：挑臥底。不碰網路，方便單獨測試。
import { shuffle } from './game.js';

const HAIR_COLORS = ['Black', 'Brown', 'Blond', 'Red', 'Pink', 'Purple', 'Violet', 'Blue', 'Green', 'White', 'Grey', 'Orange'];
const LONG = ['Long', 'Waist Length+', 'Ankle Length'];
const SHORT = ['Short', 'Shoulder-length'];
const WEIGHT = { Hair: 3, Eyes: 1.5, Personality: 3, Role: 2, Clothes: 0.5 };

const has = (c, group, names) => c.traits.some(t => t.group === group && names.includes(t.name));
export const hairColor = c => c.traits.find(t => t.group === 'Hair' && HAIR_COLORS.includes(t.name)) ?? null;
const lengthOf = c => (has(c, 'Hair', LONG) ? 'long' : has(c, 'Hair', SHORT) ? 'short' : null);
const keys = (items, key) => new Set(items.map(key));
const traitKey = t => `${t.group}:${t.name}`;

export function sharedCount(a, b, group) {
  const mine = keys(a.traits.filter(t => t.group === group), traitKey);
  return b.traits.filter(t => mine.has(traitKey(t))).length;
}

// 越少人有的特徵越能代表「像」
export function rarity(cards, field, key) {
  const df = new Map();
  for (const c of cards) for (const k of keys(c[field], key)) df.set(k, (df.get(k) || 0) + 1);
  return k => Math.log((cards.length + 1) / ((df.get(k) || 0) + 0.5));
}

export function similarity(a, b, weightOf = () => 1) {
  const mine = keys(a.traits, traitKey);
  const shared = b.traits.reduce((n, t) => n + (mine.has(traitKey(t)) ? (WEIGHT[t.group] ?? 0.3) * weightOf(traitKey(t)) : 0), 0);
  return shared / Math.sqrt(b.traits.length || 1); // 標籤多的角色不佔便宜
}

// 難度條件，由嚴到寬；前面找不到人才用後面的
const RULES = {
  hard: [
    (a, b) => sameHair(a, b) && lengthOf(a) === lengthOf(b) && sharedCount(a, b, 'Personality') >= 2,
    (a, b) => sameHair(a, b) && lengthOf(a) === lengthOf(b),
  ],
  normal: [(a, b) => sameHair(a, b) && sharedCount(a, b, 'Personality') >= 1, (a, b) => sameHair(a, b)],
  easy: [(a, b) => !sameHair(a, b) && sharedCount(a, b, 'Personality') >= 1, (a, b) => !sameHair(a, b)],
};
function sameHair(a, b) {
  return !!hairColor(a) && hairColor(a).name === hairColor(b)?.name;
}

export function pickUndercover(civilian, candidates, difficulty = 'normal', rand = Math.random) {
  const others = candidates.filter(c => c.id !== civilian.id && c.sex === civilian.sex);
  if (!others.length) return null;
  const otherWork = others.filter(c => c.vnId !== civilian.vnId);
  const base = otherWork.length ? otherWork : others;
  const tier = RULES[difficulty].map(rule => base.filter(c => rule(civilian, c))).find(list => list.length) ?? base;
  const weightOf = rarity([civilian, ...base], 'traits', traitKey);
  const ranked = shuffle(tier, rand).sort((x, y) => similarity(civilian, y, weightOf) - similarity(civilian, x, weightOf));
  const top = difficulty === 'easy' ? ranked : ranked.slice(0, 5);
  return top[Math.floor(rand() * top.length)];
}

export function workSimilarity(a, b, weightOf = () => 1) {
  const mine = new Map(a.tags.map(t => [t.name, t.rating]));
  const shared = b.tags.reduce((n, t) => n + Math.min(mine.get(t.name) ?? 0, t.rating) * weightOf(t.name), 0);
  return shared / Math.sqrt((a.tags.length * b.tags.length) || 1);
}

// 困難取最像的前 3，普通前 10，簡單取中段
const BANDS = { hard: [0, 3], normal: [0, 10], easy: [15, 45] };

export function pickWork(civilian, candidates, difficulty = 'normal', rand = Math.random) {
  // 同系列（續作、外傳）太像，排除
  const others = candidates.filter(b => b.id !== civilian.id &&
    !civilian.related.includes(b.id) && !b.related.includes(civilian.id));
  if (!others.length) return null;
  const weightOf = rarity([civilian, ...others], 'tags', t => t.name);
  const ranked = shuffle(others, rand)
    .sort((x, y) => workSimilarity(civilian, y, weightOf) - workSimilarity(civilian, x, weightOf));
  const [from, to] = BANDS[difficulty];
  const band = ranked.slice(Math.min(from, Math.max(0, ranked.length - 3)), to);
  return band[Math.floor(rand() * band.length)];
}

export const BOARD_SIZE = 10;
// 干擾項也要跟平民卡相近，否則清單裡最像的兩張就是答案
export function pickDecoys(civilian, undercover, candidates, score, rand = Math.random) {
  const seen = new Set([civilian.id, undercover.id]);
  const others = candidates.filter(c => !seen.has(c.id) && seen.add(c.id));
  const near = shuffle(others, rand).sort((a, b) => score(civilian, b) - score(civilian, a)).slice(0, 20);
  return shuffle(near, rand).slice(0, BOARD_SIZE - 2);
}
