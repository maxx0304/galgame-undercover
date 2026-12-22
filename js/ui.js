import { zhTrait, GROUP_ZH } from './zh.js';
import { searchWorks } from './vndb.js';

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
    const names = c.traits.filter(t => t.group === group).map(t => zhTrait(group, t.name)).filter(Boolean).slice(0, 6);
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

export const settings = { undercover: 1, blank: 0, poolSize: 200, mode: 'similar', works: [] };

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
export const settingsPanel = onPickWorks => h('div', { className: 'panel' },
  stepper('臥底', 'undercover', 1, 3),
  stepper('白板', 'blank', 0, 2),
  button(settings.works.length ? `題庫：自選 ${settings.works.length} 部作品` : '題庫：熱門作品（點我自選）', onPickWorks),
  settings.works.length ? h('p', { className: 'muted' }, settings.works.map(w => w.title).join('、')) : null,
  settings.works.length ? null : segmented('熱門範圍', 'poolSize', [[100, '熱門 100'], [200, '熱門 200'], [500, '熱門 500']]),
  segmented('出題', 'mode', [['similar', '相似角色'], ['same', '同一作品']]),
);


const MAX_WORKS = 10;
export function openPicker(done) {
  const chosen = h('div', { className: 'chips' });
  const results = h('div', {});
  const input = h('input', { type: 'search', placeholder: '作品名（中／日／英）', enterKeyHint: 'search' });
  const drawChosen = () => chosen.replaceChildren(...settings.works.map(w =>
    button(`${w.title} ✕`, () => { settings.works = settings.works.filter(x => x.id !== w.id); drawChosen(); })));
  const search = async e => {
    e.preventDefault();
    input.blur();
    results.replaceChildren(h('p', {}, '搜尋中…'));
    try {
      const found = await searchWorks(input.value);
      results.replaceChildren(...(found.length ? found.map(w => button(`${w.title}${w.year ? `（${w.year}）` : ''}`, () => {
        if (settings.works.length < MAX_WORKS && !settings.works.some(x => x.id === w.id)) settings.works.push(w);
        drawChosen();
      })) : [h('p', {}, '找不到，換個名稱試試')]));
    } catch (err) { results.replaceChildren(h('p', { className: 'alert' }, err.message)); }
  };
  drawChosen();
  screen('picker', [
    h('header', {}, h('h2', {}, '自選題庫'), h('p', { className: 'muted' }, `最多 ${MAX_WORKS} 部。只選 1 部時，兩個角色都從那部抽；不選則用熱門作品。`)),
    h('form', { onsubmit: search }, input),
    chosen, results,
  ], [button('清空', () => { settings.works = []; drawChosen(); }), button('完成', done, 'primary')]);
}
