// VNDB Kana API：https://api.vndb.org/kana
import { shuffle } from './game.js';
import { addChinese, searchNames } from './bangumi.js';

const API = 'https://api.vndb.org/kana';
const CHAR_FIELDS = 'name,original,description,sex,image.url,image.sexual,image.violence,' +
  'traits.name,traits.group_name,traits.spoiler,traits.sexual,' +
  'vns.id,vns.role,vns.spoiler,vns.title,vns.titles.lang,vns.titles.title';

async function post(path, body) {
  const res = await fetch(`${API}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 429) throw new Error('VNDB 請求太頻繁，請等幾分鐘再試');
  if (!res.ok) throw new Error(`VNDB 回應錯誤（${res.status}）`);
  return res.json();
}

// 移除劇透區塊與 BBCode
export function cleanDescription(text) {
  return (text || '')
    .replace(/\[spoiler\][\s\S]*?(\[\/spoiler\]|$)/gi, '')
    .replace(/\[url=[^\]]*\]|\[\/?(url|b|i|u|s|quote|raw|code)\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// 只留圖片安全、且在指定作品中是主要角色（非劇透登場）的角色
export function toCard(c, vnIds, picked = false) {
  const img = c.image;
  if (!img || !(img.sexual < 0.5) || !(img.violence < 0.5)) return null;
  const isMain = v => v.role === 'main' || v.role === 'primary';
  const open = (c.vns || []).filter(v => v.spoiler === 0);
  // 指定的角色不限定位；從作品抽的只取主要角色
  const vn = picked ? (open.find(isMain) ?? open[0]) : open.find(v => vnIds.includes(v.id) && isMain(v));
  if (!vn) return null;
  const title = lang => vn.titles?.find(t => t.lang === lang)?.title;
  const description = cleanDescription(c.description);
  if (!picked && description.length < 80) return null; // 介紹太短的角色不好描述
  return {
    id: c.id,
    name: c.original || c.name,
    romaji: c.name,
    sex: c.sex?.[0] ?? null,
    image: img.url,
    vnId: vn.id,
    work: title('zh-Hant') || title('zh-Hans') || title('ja') || vn.title,
    traits: (c.traits || []).filter(t => t.spoiler === 0 && !t.sexual)
      .map(t => ({ name: t.name, group: t.group_name })),
    description,
  };
}

export function similarity(a, b) {
  const weight = { Hair: 3, Eyes: 1, Personality: 3, Role: 2, Clothes: 1 };
  const names = new Set(a.traits.map(t => `${t.group}:${t.name}`));
  return b.traits.reduce((n, t) => n + (names.has(`${t.group}:${t.name}`) ? weight[t.group] ?? 0.5 : 0), 0);
}

// same：同作品兩角色；similar：不同作品、同性別、特徵最接近（取前五名隨機）
export function choosePair(cards, mode, rand = Math.random) {
  for (const a of shuffle(cards, rand)) {
    const others = cards.filter(b => b.id !== a.id && b.sex === a.sex &&
      (mode === 'same' ? b.vnId === a.vnId : b.vnId !== a.vnId));
    if (!others.length) continue;
    const pool = mode === 'same' ? others
      : shuffle(others, rand).sort((x, y) => similarity(a, y) - similarity(a, x)).slice(0, 5);
    return [a, pool[Math.floor(rand() * pool.length)]];
  }
  return null;
}

const WORK_FIELDS = 'title,released,titles.lang,titles.title,image.thumbnail,image.sexual,image.violence';
const safe = img => img && img.sexual < 0.5 && img.violence < 0.5;
const zhTitle = v => {
  const title = lang => v.titles?.find(t => t.lang === lang)?.title;
  return title('zh-Hant') || title('zh-Hans') || title('ja') || v.title;
};
export const workItem = v => ({
  key: v.id, type: 'vn', id: v.id, title: zhTitle(v), sub: v.released?.slice(0, 4) || '',
  image: safe(v.image) ? v.image.thumbnail : null,
});
export const charItem = card => ({
  key: card.id, type: 'char', id: card.id, title: card.name, sub: card.work, image: card.image,
});

const cache = new Map();
const cached = (key, load) => {
  if (!cache.has(key)) cache.set(key, load().catch(e => { cache.delete(key); throw e; }));
  return cache.get(key);
};
const anyOf = (field, list) => (list.length === 1 ? list[0] : ['or', ...list]);
const byId = ids => anyOf('id', ids.map(id => ['id', '=', id]));
const MAIN = ['or', ['role', '=', 'main'], ['role', '=', 'primary']];

const popularPage = (page, results) => post('vn', { fields: WORK_FIELDS, sort: 'votecount', reverse: true, results, page });

export const popularWorks = (page = 1) => cached(`works:${page}`, () =>
  popularPage(page, 24).then(r => ({ items: r.results.map(workItem), more: r.more })));

// 一頁 = 熱門排行的 6 部作品的主要角色
export const popularCharacters = (page = 1) => cached(`chars:${page}`, async () => {
  const { results: works, more } = await popularPage(page, 6);
  const ids = works.map(w => w.id);
  const { results } = await post('character', {
    filters: ['and', ['vn', '=', byId(ids)], MAIN], fields: CHAR_FIELDS, results: 100,
  });
  return { items: results.map(c => toCard(c, ids)).filter(Boolean).map(charItem), more };
});

// 先用原字串查；查不到再試簡體（VNDB 多半只收簡體中文名）
const variants = q => [...new Set([q, globalThis.toSimplified?.(q) ?? q])];

export const searchWorks = query => cached(`w:${query}`, async () => {
  for (const text of variants(query)) {
    const { results } = await post('vn', {
      filters: ['search', '=', text], fields: WORK_FIELDS, sort: 'searchrank', results: 24,
    });
    if (results.length) return results.map(workItem);
  }
  return [];
});

async function findCharacters(text) {
  const { results } = await post('character', {
    filters: ['search', '=', text], fields: CHAR_FIELDS, sort: 'searchrank', results: 24,
  });
  return results.map(c => toCard(c, [], true)).filter(Boolean).map(charItem);
}

export const searchCharacters = query => cached(`c:${query}`, async () => {
  for (const text of variants(query)) {
    const found = await findCharacters(text);
    if (found.length) return found;
  }
  // 中文譯名：先問 Bangumi 日文原名，再回 VNDB 查
  const found = [];
  for (const name of (await searchNames(query)).slice(0, 3)) found.push(...await findCharacters(name));
  return [...new Map(found.map(x => [x.key, x])).values()];
});

const characters = async (filters) =>
  (await post('character', { filters, fields: CHAR_FIELDS, results: 100 })).results;

async function drawFromPool(pool, mode) {
  const works = shuffle(pool.filter(x => x.type === 'vn').map(x => x.id)).slice(0, 10);
  const chosen = pool.filter(x => x.type === 'char').map(x => x.id);
  const cards = new Map();
  if (works.length) {
    for (const c of await characters(['and', ['vn', '=', byId(works)], MAIN])) {
      const card = toCard(c, works);
      if (card) cards.set(card.id, card);
    }
  }
  if (chosen.length) {
    for (const c of await characters(byId(chosen))) {
      const card = toCard(c, [], true);
      if (card) cards.set(card.id, card);
    }
  }
  const list = [...cards.values()];
  if (list.length < 2) throw new Error('題庫裡可用的角色不到 2 名，請再加作品或角色');
  // 指定的題庫可能湊不出理想組合，逐步放寬
  return choosePair(list, mode) ?? choosePair(list, mode === 'same' ? 'similar' : 'same') ?? shuffle(list).slice(0, 2);
}

export async function drawPair({ poolSize, mode, pool = [] }) {
  if (pool.length) return drawFromPool(pool, mode);
  const page = 1 + Math.floor(Math.random() * Math.ceil(poolSize / 100));
  const { results: vns } = await post('vn', { fields: 'id', sort: 'votecount', reverse: true, results: 100, page });
  const ids = shuffle(vns.map(v => v.id)).slice(0, mode === 'same' ? 1 : 12);
  const results = await characters(['and', ['vn', '=', byId(ids)], MAIN]);
  return choosePair(results.map(c => toCard(c, ids)).filter(Boolean), mode);
}

// 同作品模式可能抽到角色不足的作品，多試幾次
export async function drawPairWithRetry(options, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const pair = await drawPair(options);
    if (pair) return Promise.all(pair.map(addChinese));
  }
  throw new Error('抽不到合適的角色組合，請再試一次');
}
