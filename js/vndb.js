// VNDB Kana API：https://api.vndb.org/kana
import { shuffle } from './game.js';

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
export function toCard(c, vnIds) {
  const img = c.image;
  if (!img || !(img.sexual < 0.5) || !(img.violence < 0.5)) return null;
  const vn = (c.vns || []).find(v =>
    vnIds.includes(v.id) && v.spoiler === 0 && (v.role === 'main' || v.role === 'primary'));
  if (!vn) return null;
  const title = lang => vn.titles?.find(t => t.lang === lang)?.title;
  const description = cleanDescription(c.description);
  if (description.length < 80) return null; // 介紹太短的角色不好描述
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
  const names = new Set(a.traits.map(t => t.name));
  return b.traits.reduce((n, t) => n + (names.has(t.name) ? weight[t.group] ?? 0.5 : 0), 0);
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

export async function drawPair({ poolSize, mode }) {
  const pages = Math.ceil(poolSize / 100);
  const page = 1 + Math.floor(Math.random() * pages);
  const { results: vns } = await post('vn', {
    fields: 'id', sort: 'votecount', reverse: true, results: 100, page,
  });
  const ids = shuffle(vns.map(v => v.id)).slice(0, mode === 'same' ? 1 : 12);
  const { results } = await post('character', {
    filters: ['and',
      ['vn', '=', ids.length === 1 ? ['id', '=', ids[0]] : ['or', ...ids.map(id => ['id', '=', id])]],
      ['or', ['role', '=', 'main'], ['role', '=', 'primary']]],
    fields: CHAR_FIELDS,
    results: 100,
  });
  return choosePair(results.map(c => toCard(c, ids)).filter(Boolean), mode);
}

// 同作品模式可能抽到角色不足的作品，多試幾次
export async function drawPairWithRetry(options, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const pair = await drawPair(options);
    if (pair) return pair;
  }
  throw new Error('抽不到合適的角色組合，請再試一次');
}
