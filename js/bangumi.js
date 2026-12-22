// 用角色的日文原名到 Bangumi 查中文名與中文介紹；查不到就維持 VNDB 的資料
const API = 'https://api.bgm.tv/v0/search/characters?limit=5';
const normalize = s => String(s ?? '').replace(/[\s・･·＝=]/g, '').toLowerCase();

export function findMatch(card, list) {
  const want = normalize(card.name);
  return list.find(c => {
    const aliases = (c.infobox || []).flatMap(i => Array.isArray(i.value) ? i.value.map(v => v.v) : [i.value]);
    return [c.name, ...aliases].some(n => normalize(n) === want);
  });
}

// 假名比例高就視為日文
export function isChinese(text) {
  const kana = (text.match(/[\u3041-\u30fa]/g) || []).length;
  return /[\u4e00-\u9fff]/.test(text) && kana < text.length * 0.05;
}

export function extract(match) {
  const nameZh = match.infobox?.find(i => i.key === '简体中文名')?.value;
  const summary = (match.summary || '')
    .replace(/\[mask\][\s\S]*?(\[\/mask\]|$)/gi, '')
    .replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, '')
    .replace(/\r/g, '').trim();
  return {
    nameZh: typeof nameZh === 'string' && nameZh ? nameZh : null,
    descriptionZh: summary.length >= 30 && isChinese(summary) ? summary : null,
  };
}

export async function addChinese(card) {
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword: card.name }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return card;
    const match = findMatch(card, (await res.json()).data || []);
    if (!match) return card;
    const found = extract(match);
    const toTw = globalThis.toTraditional ?? (s => s);
    return { ...card, nameZh: found.nameZh && toTw(found.nameZh), descriptionZh: found.descriptionZh && toTw(found.descriptionZh) };
  } catch {
    return card;
  }
}

// 用中文譯名反查日文原名
export async function searchNames(keyword) {
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? ((await res.json()).data || []).map(c => c.name) : [];
  } catch {
    return [];
  }
}

// 完全同名優先；其次是「主標題＋副標題」且有中文名的條目
export function matchSubject(name, list) {
  const want = normalize(name);
  const exact = list.find(x => normalize(x.name) === want);
  if (exact) return exact;
  return list.find(x => x.name_cn && normalize(x.name).startsWith(want) && /^[-－~～〜(（:：]/.test(normalize(x.name).slice(want.length)));
}

// 作品：用日文原名查 Bangumi 的中文名與簡介（type 4 = 遊戲）
export async function addChineseWork(card) {
  try {
    const res = await fetch('https://api.bgm.tv/v0/search/subjects?limit=8', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keyword: card.name, filter: { type: [4] } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return card;
    const list = (await res.json()).data || [];
    const match = matchSubject(card.name, list);
    if (!match) return card;
    const found = extract({ summary: match.summary });
    const toTw = globalThis.toTraditional ?? (s => s);
    return { ...card, nameZh: match.name_cn ? toTw(match.name_cn) : card.nameZh,
      descriptionZh: found.descriptionZh && toTw(found.descriptionZh) };
  } catch {
    return card;
  }
}
