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
      h('details', {}, h('summary', {}, c.descriptionZh ? '作品簡介（Bangumi）' : '作品簡介（英文原文）'), h('p', {}, c.descriptionZh || c.description)),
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
      h('details', {}, h('summary', {}, c.descriptionZh ? '角色介紹（Bangumi）' : '角色介紹（英文原文）'), h('p', {}, c.descriptionZh || c.description)),
    ),
  );
}

export const settings = { undercover: 1, blank: 0, poolSize: 200, mode: 'char', pool: [] };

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
export const rules = () => section('規則',
  h('div', { className: 'card' },
    stepper('臥底人數', 'undercover', 1, 3),
    stepper('白板人數', 'blank', 0, 2),
    segmented('玩法', 'mode', [['char', '角色模式（猜角色）'], ['work', '作品模式（猜作品）']])));

export const thumb = item => (item.image
  ? h('img', { src: item.image, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' })
  : h('div', { className: 'noimg' }, String(item.title ?? '').slice(0, 6)));
