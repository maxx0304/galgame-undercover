import { zhTrait, GROUP_ZH, TAG_ZH } from './zh.js';

const app = document.getElementById('app');

// 一律用文字節點，API 與玩家輸入不會被當成 HTML
export function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
export const button = (text, onclick, className = '') => h('button', { type: 'button', textContent: text, onclick, className });

let lastKey = '';
export const currentScreen = () => lastKey;
// key 相同時保留捲動位置（例如別人投票造成的重畫）
export function screen(key, body, actions = []) {
  const same = key === lastKey;
  const y = window.scrollY;
  lastKey = key;
  app.replaceChildren(
    h('div', { className: 'body' }, body),
    h('div', { className: 'actions' }, actions),
  );
  window.scrollTo(0, same ? y : 0);
}

// 沒標記的劇透通常寫在後段，先只露開頭
export function excerpt(text, max = 90) {
  const first = String(text).split(/\n+/).find(line => line.trim()) ?? '';
  const sentences = first.match(/[^。！？.!?]+[。！？.!?]?/g) ?? [first];
  let out = sentences[0];
  for (const s of sentences.slice(1)) { if ((out + s).length > max) break; out += s; }
  return out.length > max * 1.6 ? `${out.slice(0, max)}…` : out.trim();
}
function intro(label, text) {
  const short = excerpt(text);
  const rest = short.replace(/…$/, '').length < text.trim().length;
  return h('details', {}, h('summary', {}, `${label}（可能有雷）`), h('p', {}, short),
    rest ? h('details', {}, h('summary', {}, '看全文（劇透風險較高）'), h('p', {}, text)) : null);
}

export const NOUN = { char: '角色', work: '作品' };
export const cardView = c => (c.kind === 'work' ? workView(c) : characterView(c));

function workView(c) {
  const tags = c.tags.map(t => TAG_ZH[t.name]).filter(Boolean).slice(0, 10);
  return h('article', { className: 'vncard' },
    c.image ? h('img', { src: c.image, alt: c.nameZh, referrerPolicy: 'no-referrer' }) : null,
    h('div', { className: 'nameplate' }, c.nameZh),
    h('div', { className: 'dialogue' },
      h('div', { className: 'muted' }, [c.name !== c.nameZh ? c.name : null, c.developer, c.year].filter(Boolean).join('／')),
      h('div', { className: 'tags trait' }, h('div', {}, tags.map(t => h('span', {}, t)))),
      c.cast.length ? h('div', { className: 'covers cast' }, c.cast.map(x => h('figure', {},
        h('img', { src: x.image, alt: '', referrerPolicy: 'no-referrer' }), h('figcaption', {}, x.name)))) : null,
      intro(c.descriptionZh ? '作品簡介（Bangumi）' : '作品簡介（英文原文）', c.descriptionZh || c.description),
    ),
  );
}

export function characterView(c) {
  const groups = Object.entries(GROUP_ZH).map(([group, label]) => {
    const names = c.traits.filter(t => t.group === group).map(t => zhTrait(group, t.name)).filter(Boolean).slice(0, group === 'Clothes' ? 3 : 5);
    return names.length ? h('div', { className: 'trait' }, h('b', {}, label), h('div', {}, names.map(n => h('span', {}, n)))) : null;
  });
  return h('article', { className: 'vncard' },
    h('img', { src: c.image, alt: c.name, referrerPolicy: 'no-referrer' }),
    h('div', { className: 'nameplate' }, c.nameZh || c.name),
    h('div', { className: 'dialogue' },
      h('div', { className: 'muted' }, [c.nameZh && c.nameZh !== c.name ? c.name : null, c.romaji !== c.name ? c.romaji : null].filter(Boolean).join('／')),
      h('div', { className: 'work' }, `《${c.work}》`),
      groups,
      intro(c.descriptionZh ? '角色介紹（Bangumi）' : '角色介紹（英文原文）', c.descriptionZh || c.description),
    ),
  );
}

export const settings = { undercover: 1, blank: 0, poolSize: 200, mode: 'char', difficulty: 'normal', cast: 'f', topic: 'romance', board: true, pool: [] };

// 記住最近出過的卡，避免一直重複
const RECENT = 'recent-cards';
export const recentCards = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
export const rememberCards = pair => {
  try { localStorage.setItem(RECENT, JSON.stringify([...pair.slice(0, 2).map(c => c.id), ...recentCards()].slice(0, 80))); } catch { /* 無痕模式 */ }
};

export function commonPoints(a, b) {
  if (a.kind === 'work') {
    const mine = new Set(a.tags.map(t => t.name));
    return b.tags.filter(t => mine.has(t.name)).map(t => TAG_ZH[t.name]).filter(Boolean).slice(0, 8);
  }
  const mine = new Set(a.traits.map(t => `${t.group}:${t.name}`));
  return b.traits.filter(t => mine.has(`${t.group}:${t.name}`))
    .map(t => { const zh = zhTrait(t.group, t.name); return zh && `${GROUP_ZH[t.group]}：${zh}`; }).filter(Boolean).slice(0, 10);
}
export const commonView = (a, b) => {
  const points = commonPoints(a, b);
  return h('div', { className: 'card' }, h('b', {}, '兩張卡的共同點'),
    h('div', { className: 'trait' }, h('div', {}, points.length ? points.map(p => h('span', {}, p)) : '幾乎沒有')));
};

export const topbar = (title, back, right) => h('nav', { className: 'topbar' },
  back ? button('返回', back, 'text') : h('span'),
  h('h2', {}, title),
  right || h('span'));

export const section = (title, ...kids) => h('section', { className: 'group' }, h('h3', {}, title), kids);

export function stepper(label, key, min, max) {
  const value = h('output', {}, String(settings[key]));
  const step = d => { settings[key] = Math.min(max, Math.max(min, settings[key] + d)); value.textContent = settings[key]; };
  const minus = button('−', () => step(-1));
  const plus = button('+', () => step(1));
  minus.ariaLabel = `減少${label}`;
  plus.ariaLabel = `增加${label}`;
  return h('div', { className: 'row' }, h('span', {}, label), h('div', { className: 'stepper' }, minus, value, plus));
}
export function segmented(label, key, options) {
  const buttons = options.map(([value, text]) => {
    const b = button(text, () => { settings[key] = value; buttons.forEach(x => x.classList.toggle('on', x === b)); });
    b.classList.toggle('on', settings[key] === value);
    return b;
  });
  return h('div', { className: 'seg' }, h('span', {}, label), h('div', {}, buttons));
}
const MODES = [['char', '猜角色', '卡片是一名角色'], ['work', '猜作品', '卡片是一部作品']];

export const modePicker = (current, choose) => section('1. 玩什麼',
  h('div', { className: 'modes' }, MODES.map(([value, title, note]) => {
    const b = button('', () => choose(value), value === current ? 'on' : '');
    b.ariaPressed = String(value === current);
    b.append(h('b', {}, title), h('small', {}, note));
    return b;
  })));

// 猜作品只看作品，單獨加的角色不算
export const poolFor = (pool, mode) => (mode === 'work' ? pool.filter(x => x.type === 'vn') : pool);

export const rules = (mode, custom) => section('3. 規則',
  h('div', { className: 'card' },
    segmented('難度（兩張卡有多像）', 'difficulty', [['easy', '簡單'], ['normal', '普通'], ['hard', '困難']]),
    custom ? null : segmented('題材', 'topic', [['romance', '戀愛向'], ['all', '全部']]),
    custom || mode === 'work' ? null : segmented('角色性別', 'cast', [['f', '女角'], ['m', '男角'], ['any', '不限']]),
    segmented('本局候選清單', 'board', [[true, '開（可查資料）'], [false, '關']]),
    stepper('臥底人數', 'undercover', 1, 3),
    stepper('白板人數', 'blank', 0, 2)));

export const thumb = item => (item.image
  ? h('img', { src: item.image, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' })
  : h('div', { className: 'noimg' }, String(item.title ?? '').slice(0, 6)));
