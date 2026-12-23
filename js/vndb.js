// VNDB Kana API：https://api.vndb.org/kana
import { shuffle } from './game.js';
import { addChinese, addChineseWork, searchNames } from './bangumi.js';
import { pickUndercover, pickWork, pickDecoys, similarity, workSimilarity, hairColor } from './match.js';

const API = 'https://api.vndb.org/kana';
const CHAR_FIELDS = 'name,original,description,sex,image.url,image.sexual,image.violence,' +
  'traits.id,traits.name,traits.group_name,traits.spoiler,traits.sexual,' +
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

// 第一人稱用詞看卡片看不出來，也不能拿來描述
const PRONOUNS = ['Watashi', 'Watakushi', 'Atashi', 'Boku', 'Ore', 'Third Person'];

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
  const here = open.filter(v => vnIds.includes(v.id));
  const vn = picked ? (here[0] ?? open.find(isMain) ?? open[0]) : here.find(isMain);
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
    traits: (c.traits || []).filter(t => t.spoiler === 0 && !t.sexual && !PRONOUNS.includes(t.name))
      .map(t => ({ id: t.id, name: t.name, group: t.group_name })),
    description,
  };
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

const ROLE_ORDER = ['main', 'primary', 'side'];
const ROLE_ZH = { main: '主角', primary: '主要角色', side: '配角' };

// 「挑角色」用：一部作品的主角、主要角色和配角
export const workCharacters = id => cached(`cast:${id}`, async () => {
  const { results } = await post('character', { filters: ['vn', '=', ['id', '=', id]], fields: CHAR_FIELDS, results: 100 });
  return results.map(c => {
    const role = c.vns?.find(v => v.id === id && v.spoiler === 0)?.role;
    const card = ROLE_ORDER.includes(role) ? toCard(c, [id], true) : null;
    return card && { id: card.id, name: card.name, image: card.image, role, roleZh: ROLE_ZH[role], main: role !== 'side' };
  }).filter(Boolean).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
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

const characters = async (filters, extra = {}) =>
  (await post('character', { filters, fields: CHAR_FIELDS, results: 100, ...extra })).results;

const ROMANCE = ['tag', '=', 'g96'];
const randomPage = pages => 1 + Math.floor(Math.random() * pages);
const pickOne = list => list[Math.floor(Math.random() * list.length)];
// 最近出過的先不抽；全都出過就照常抽
const fresh = (list, exclude) => {
  const left = list.filter(x => !exclude.includes(x.id));
  return left.length ? left : list;
};

// 熱門第 N 名的票數，當作「熱門範圍」的門檻
const threshold = size => cached(`min:${size}`, async () =>
  (await popularPage(size, 1)).results[0]?.votecount ?? 0);

async function popularFilter(poolSize, topic) {
  const votes = ['votecount', '>=', await threshold(poolSize)];
  return topic === 'all' ? votes : ['and', votes, ROMANCE];
}

async function popularFrom(filters, poolSize, fields, results = 100) {
  const query = page => post('vn', { filters, fields, sort: 'votecount', reverse: true, results, page });
  const found = (await query(randomPage(Math.ceil(poolSize / results)))).results;
  return found.length ? found : (await query(1)).results; // 題材篩選後可能沒那麼多頁
}

// 卡片要夠好描述：有髮色、有性格、有介紹
const describable = c => c && hairColor(c) && c.traits.filter(t => t.group === 'Personality').length >= 2 &&
  c.description.length >= 80;

async function drawFromPool(pool, difficulty, exclude) {
  const items = shuffle(pool.filter(x => x.type === 'vn')).slice(0, 10);
  const works = items.map(x => x.id);
  // 有挑過角色的作品只用挑的那些，其他作品取主要角色
  const whole = items.filter(x => !x.chars?.length).map(x => x.id);
  const chosen = [...new Set([
    ...pool.filter(x => x.type === 'char').map(x => x.id),
    ...items.flatMap(x => x.chars ?? []),
  ])].slice(0, 100);
  const cards = new Map();
  if (whole.length) {
    for (const c of await characters(['and', ['vn', '=', byId(whole)], MAIN])) {
      const card = toCard(c, whole);
      if (card) cards.set(card.id, card);
    }
  }
  if (chosen.length) {
    for (const c of await characters(byId(chosen))) {
      const card = toCard(c, works, true);
      if (card) cards.set(card.id, card);
    }
  }
  const list = [...cards.values()];
  if (list.length < 2) throw new Error('題庫裡可用的角色不到 2 名，請再加作品或角色');
  const civilian = pickOne(fresh(list, exclude));
  const others = list.filter(c => c.id !== civilian.id);
  const undercover = pickUndercover(civilian, fresh(others, exclude), difficulty) ?? pickOne(others);
  return [civilian, undercover, ...pickDecoys(civilian, undercover, others.filter(c => c.sex === civilian.sex), similarity)];
}

export async function drawPair({ poolSize, pool = [], difficulty = 'normal', cast = 'f', topic = 'romance', exclude = [] }) {
  if (pool.length) return drawFromPool(pool, difficulty, exclude);
  const filters = await popularFilter(poolSize, topic);
  const sex = cast === 'any' ? null : ['sex', '=', cast];
  const where = (...more) => ['and', ...[sex, MAIN, ...more].filter(Boolean)];

  // 平民：熱門作品裡容易描述的主要角色
  const works = await popularFrom(filters, poolSize, 'id');
  const ids = shuffle(works.map(v => v.id)).slice(0, 8);
  if (!ids.length) return null;
  const civilians = (await characters(where(['vn', '=', byId(ids)]))).map(c => toCard(c, ids)).filter(describable);
  if (!civilians.length) return null;
  const civilian = pickOne(fresh(civilians, exclude));

  // 臥底：整個熱門範圍裡找。普通、困難只看同髮色的
  const hair = difficulty === 'easy' ? null : ['trait', '=', hairColor(civilian).id];
  const query = where(['vn', '=', filters], hair);
  const { count } = await post('character', { filters: query, fields: 'id', results: 1, count: true });
  const found = await characters(query, { page: randomPage(Math.max(1, Math.min(3, Math.ceil((count || 1) / 100)))) });
  const { results: own } = await post('vn', { filters: ['id', '=', civilian.vnId], fields: 'relations.id' });
  const series = [civilian.vnId, ...(own[0]?.relations ?? []).map(r => r.id)];
  const candidates = found.map(c => toCard(c, [], true))
    .filter(c => describable(c) && !series.includes(c.vnId));
  const undercover = pickUndercover(civilian, fresh(candidates, exclude), difficulty);
  const sameSex = [...candidates, ...civilians.filter(c => !series.includes(c.vnId))].filter(c => c.sex === civilian.sex);
  return undercover && [civilian, undercover, ...pickDecoys(civilian, undercover, sameSex, similarity)];
}

// ── 作品模式 ──
const WORK_CARD_FIELDS = 'title,alttitle,released,titles.lang,titles.title,description,developers.name,developers.original,' +
  'image.url,image.sexual,image.violence,tags.name,tags.category,tags.rating,tags.spoiler,relations.id';

// 使用者指定的作品不要求資料完整
export function toWorkCard(v, picked = false) {
  const description = cleanDescription(v.description);
  const tags = (v.tags || []).filter(t => t.category === 'cont' && t.spoiler === 0 && t.rating >= 1.5)
    .sort((a, b) => b.rating - a.rating).map(t => ({ name: t.name, rating: t.rating }));
  if (!picked && (description.length < 80 || tags.length < 5)) return null;
  const dev = v.developers?.[0];
  return {
    kind: 'work', id: v.id, name: v.alttitle || v.title, romaji: v.title, nameZh: zhTitle(v),
    image: safe(v.image) ? v.image.url : null,
    year: v.released?.slice(0, 4) || '', developer: dev ? dev.original || dev.name : '',
    tags, description, related: (v.relations || []).map(r => r.id), cast: [],
  };
}

export async function drawWorks({ poolSize, pool = [], difficulty = 'normal', topic = 'romance', exclude = [] }) {
  const ids = shuffle(pool.filter(x => x.type === 'vn').map(x => x.id)).slice(0, 30);
  // 單獨加的角色只用在猜角色；沒有自選作品就用熱門作品
  if (ids.length === 1) throw new Error('猜作品的題庫至少要 2 部作品，再加一部或移除它');
  const results = ids.length
    ? (await post('vn', { filters: byId(ids), fields: WORK_CARD_FIELDS, results: 30 })).results
    : await popularFrom(await popularFilter(poolSize, topic), poolSize, WORK_CARD_FIELDS);
  const cards = results.map(v => toWorkCard(v, ids.length > 0)).filter(Boolean);
  if (cards.length < 2) return null;
  const civilian = pickOne(fresh(cards, exclude));
  const others = cards.filter(c => c.id !== civilian.id);
  const undercover = pickWork(civilian, fresh(others, exclude), difficulty) ?? pickOne(others);
  const all = [civilian, undercover, ...pickDecoys(civilian, undercover, others, workSimilarity)];

  // 附上主要角色的立繪，方便認出是哪部
  const chars = await characters(['and', ['vn', '=', byId(all.map(c => c.id))], MAIN]);
  return all.map(card => ({
    ...card,
    cast: chars.map(c => toCard(c, [card.id], true)).filter(c => c?.vnId === card.id).slice(0, 6)
      .map(c => ({ name: c.name, image: c.image })),
  }));
}

// 偶爾抽到資料不足的組合，多試幾次
export async function drawPairWithRetry(options, tries = 4) {
  const work = options.mode === 'work';
  for (let i = 0; i < tries; i++) {
    // [平民卡, 臥底卡, ...干擾項]
    const cards = await (work ? drawWorks : drawPair)(options);
    if (cards) return Promise.all((options.board === false ? cards.slice(0, 2) : cards).map(work ? addChineseWork : addChinese));
  }
  throw new Error('抽不到合適的組合，請再試一次');
}
