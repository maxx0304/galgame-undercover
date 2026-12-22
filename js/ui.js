import { ZH, GROUP_ZH } from './zh.js';

const app = document.getElementById('app');

// 一律用文字節點，API 與玩家輸入不會被當成 HTML
export function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
export const button = (text, onclick, className = '') => h('button', { type: 'button', textContent: text, onclick, className });

let lastKey = '';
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

export function characterView(c) {
  const groups = Object.entries(GROUP_ZH).map(([group, label]) => {
    const names = c.traits.filter(t => t.group === group).slice(0, 6).map(t => ZH[t.name] || t.name);
    return names.length ? h('div', { className: 'trait' }, h('b', {}, label), h('div', {}, names.map(n => h('span', {}, n)))) : null;
  });
  return h('article', { className: 'vncard' },
    h('img', { src: c.image, alt: c.name, referrerPolicy: 'no-referrer' }),
    h('div', { className: 'nameplate' }, c.name),
    h('div', { className: 'dialogue' },
      c.name !== c.romaji ? h('div', { className: 'muted' }, c.romaji) : null,
      h('div', { className: 'work' }, `《${c.work}》`),
      groups,
      h('details', {}, h('summary', {}, '角色介紹（英文原文）'), h('p', {}, c.description)),
    ),
  );
}

export const settings = { undercover: 1, blank: 0, poolSize: 200, mode: 'similar' };

export function stepper(label, key, min, max) {
  const value = h('output', {}, String(settings[key]));
  const step = d => { settings[key] = Math.min(max, Math.max(min, settings[key] + d)); value.textContent = settings[key]; };
  return h('div', { className: 'row' }, h('span', {}, label),
    h('div', { className: 'stepper' }, button('−', () => step(-1)), value, button('＋', () => step(1))));
}
export function segmented(label, key, options) {
  const buttons = options.map(([value, text]) => {
    const b = button(text, () => { settings[key] = value; buttons.forEach(x => x.classList.toggle('on', x === b)); });
    b.classList.toggle('on', settings[key] === value);
    return b;
  });
  return h('div', { className: 'seg' }, h('span', {}, label), h('div', {}, buttons));
}
export const settingsPanel = () => h('div', { className: 'panel' },
  stepper('臥底', 'undercover', 1, 3),
  stepper('白板', 'blank', 0, 2),
  segmented('作品範圍', 'poolSize', [[100, '熱門 100'], [200, '熱門 200'], [500, '熱門 500']]),
  segmented('出題', 'mode', [['similar', '相似角色'], ['same', '同一作品']]),
);

