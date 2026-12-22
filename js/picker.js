// 題庫選擇畫面。蓋在遊戲畫面上，房間更新時不會打斷搜尋。
import { h, button, thumb } from './ui.js';
import { popularWorks, popularCharacters, searchWorks, searchCharacters } from './vndb.js';
import { POOL_MAX } from './room.js';

const TABS = {
  vn: { label: '作品', popular: popularWorks, search: searchWorks, hint: '搜尋作品名，中／日／英皆可', head: '熱門作品' },
  char: { label: '角色', popular: popularCharacters, search: searchCharacters, hint: '搜尋角色名，中／日／英皆可', head: '熱門作品的角色' },
};

let open = null;

export function closePicker() {
  open?.sheet.remove();
  document.body.classList.remove('locked');
  open = null;
}
export const refreshPicker = () => open?.refresh();

// api: { items(), add(item), remove(key), canRemove(item), done() }
export function openPicker(api) {
  closePicker();
  let tab = 'vn', results = [], seq = 0, timer;
  let page = 1, more = false, busy = false; // 熱門清單的分頁狀態
  const input = h('input', { type: 'search', enterKeyHint: 'search', autocomplete: 'off', ariaLabel: '搜尋' });
  const count = h('small');
  const chosen = h('div', { className: 'strip' });
  const status = h('p', { className: 'muted', role: 'status' });
  const grid = h('div', { className: 'grid' });
  const tail = h('p', { className: 'muted center' });
  const tabs = Object.entries(TABS).map(([key, t]) => Object.assign(button(t.label, () => { tab = key; load(); }), { id: `tab-${key}` }));

  function draw() {
    const items = api.items();
    const keys = new Set(items.map(x => x.key));
    count.textContent = `${items.length} / ${POOL_MAX}`;
    chosen.replaceChildren(...(items.length ? items.map(x => {
      const b = button('', () => { if (api.canRemove(x)) { api.remove(x.key); draw(); } }, 'chip');
      b.append(thumb(x), h('span', {}, x.title));
      b.disabled = !api.canRemove(x);
      b.ariaLabel = `移除 ${x.title}`;
      if (b.disabled) b.append(h('small', {}, x.byName || ''));
      else b.append(h('i', {}, '移除'));
      return b;
    }) : [h('p', { className: 'muted' }, '還沒加任何東西，會從熱門作品抽角色。')]));
    grid.replaceChildren(...results.map(item => tile(item, keys)));
  }

  function tile(item, keys) {
    const added = keys.has(item.key);
    const b = button('', () => {
      const current = api.items().find(x => x.key === item.key);
      if (!current) api.add(item);
      else if (api.canRemove(current)) api.remove(item.key);
      draw();
    }, added ? 'tile on' : 'tile');
    b.ariaPressed = String(added);
    b.append(thumb(item), h('span', { className: 'name' }, item.title), h('span', { className: 'sub' }, item.sub));
    if (added) b.append(h('em', {}, '已加入'));
    return b;
  }

  async function loadMore() {
    const body = grid.parentElement;
    if (busy || !more || body.scrollHeight - body.scrollTop - body.clientHeight > 500) return;
    busy = true;
    const mine = seq;
    tail.replaceChildren('載入中…');
    try {
      const next = await TABS[tab].popular(page + 1);
      if (mine !== seq) return;
      page++;
      more = next.more;
      const seen = new Set(results.map(x => x.key));
      const fresh = next.items.filter(x => !seen.has(x.key));
      results = [...results, ...fresh];
      const keys = new Set(api.items().map(x => x.key));
      grid.append(...fresh.map(item => tile(item, keys)));
      tail.replaceChildren(more ? '' : '沒有更多了');
    } catch (e) {
      if (mine !== seq) return;
      // 失敗就停住，讓使用者按一下重試，避免一直打 API
      tail.replaceChildren(button(`${e.message}（點一下重試）`, () => { tail.replaceChildren(); busy = false; loadMore(); }));
      return;
    }
    busy = false;
    loadMore(); // 畫面還沒填滿就繼續
  }

  async function load() {
    const mine = ++seq;
    const t = TABS[tab], q = input.value.trim();
    tabs.forEach(b => b.classList.toggle('on', b.id === `tab-${tab}`));
    input.placeholder = t.hint;
    status.textContent = q ? '搜尋中…' : '載入中…';
    more = false; busy = false; page = 1;
    tail.replaceChildren();
    grid.parentElement?.scrollTo(0, 0);
    try {
      const data = await (q ? t.search(q) : t.popular(1));
      if (mine !== seq) return; // 較舊的結果丟掉
      const found = q ? data : data.items;
      results = found;
      more = !q && data.more;
      status.textContent = !q ? t.head : found.length ? `找到 ${found.length} 筆` : '找不到，換個寫法或改用日文原名';
    } catch (e) {
      if (mine !== seq) return;
      results = [];
      status.textContent = e.message;
    }
    draw();
    loadMore();
  }

  input.oninput = () => { clearTimeout(timer); timer = setTimeout(load, 450); };
  const done = () => { clearTimeout(timer); closePicker(); api.done?.(); };
  const sheet = h('div', { className: 'sheet', role: 'dialog', ariaLabel: '題庫' },
    h('div', { className: 'sheet-head' },
      h('nav', { className: 'topbar' }, h('span'), h('h2', {}, '題庫 ', count), button('完成', done, 'text strong')),
      h('form', { onsubmit: e => { e.preventDefault(); input.blur(); clearTimeout(timer); load(); } }, input),
      h('div', { className: 'tabs' }, tabs)),
    h('div', { className: 'sheet-body', onscroll: () => loadMore() }, chosen, status, grid, tail));
  document.body.append(sheet);
  document.body.classList.add('locked');
  open = { sheet, refresh: draw };
  draw();
  load();
}
