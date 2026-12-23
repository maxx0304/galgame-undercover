// 題庫選擇畫面。蓋在遊戲畫面上，房間更新時不會打斷搜尋。
import { h, button, thumb, poolFor } from './ui.js';
import { popularWorks, popularCharacters, searchWorks, searchCharacters, workCharacters } from './vndb.js';
import { POOL_MAX } from './room.js';

const TABS = {
  vn: { label: '整部作品', popular: popularWorks, search: searchWorks, hint: '搜尋作品名，中／日／英皆可', head: '熱門作品' },
  char: { label: '單獨角色', popular: popularCharacters, search: searchCharacters, hint: '搜尋角色名，中／日／英皆可', head: '熱門作品的角色' },
};

let open = null;

export function closePicker() {
  open?.sheet.remove();
  document.body.classList.remove('locked');
  open = null;
}
export const refreshPicker = () => open?.refresh();

// api: { mode(), items(), add(item), remove(key), setChars(key, ids), canRemove(item), done() }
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
  const tabs = Object.entries(TABS).map(([key, t]) => Object.assign(button(t.label, () => { tab = key; editing = null; load(); }), { id: `tab-${key}` }));

  // 單一作品的角色清單；選取立即生效
  const castTitle = h('h3');
  const castHint = h('p', { className: 'muted', role: 'status' });
  const castGrid = h('div', { className: 'grid' });
  const cast = h('div', { hidden: true },
    button('← 回題庫', () => { editing = null; draw(); }, 'text'), castTitle, castHint, castGrid);
  let editing = null, list = [];

  async function editChars(key) {
    const item = api.items().find(x => x.key === key);
    if (!item) return;
    editing = key; list = [];
    castTitle.textContent = item.title;
    draw();
    castHint.textContent = '載入角色中…';
    cast.parentElement.scrollTop = 0;
    try {
      const found = await workCharacters(item.id);
      if (editing !== key) return;
      list = found;
      draw();
    } catch (e) {
      if (editing === key) castHint.textContent = e.message;
    }
  }

  function drawCast(item) {
    const picked = new Set(item.chars?.length ? item.chars : list.filter(c => c.main).map(c => c.id));
    const allowed = api.canRemove(item);
    castHint.textContent = list.length
      ? `會抽的角色：${picked.size} 人。${allowed ? '點一下加入或排除。' : '只有加入的人和房主能改。'}`
      : '這部作品沒有可用的角色';
    castGrid.replaceChildren(...list.map(c => {
      const on = picked.has(c.id);
      const b = button('', () => {
        const next = new Set(picked);
        if (on) next.delete(c.id); else next.add(c.id);
        if (!next.size) { castHint.textContent = '至少留一個角色；整部不要的話回題庫移除'; return; }
        api.setChars(item.key, [...next]);
        draw();
      }, on ? 'tile on' : 'tile off');
      b.disabled = !allowed;
      b.ariaPressed = String(on);
      b.append(thumb({ image: c.image, title: c.name }), h('span', { className: 'name' }, c.name), h('span', { className: 'sub' }, c.roleZh));
      return b;
    }));
  }

  const heading = h('span');
  const note = h('p', { className: 'muted' });
  const tabBar = h('div', { className: 'tabs' }, tabs);
  function draw() {
    const work = api.mode() === 'work';
    heading.textContent = work ? '作品題庫 ' : '角色題庫 ';
    note.textContent = work ? '猜作品：加 2 部以上，臥底會拿其中另一部。' : '猜角色：加整部作品（可再挑角色），或單獨加角色。';
    tabBar.hidden = work;
    // 房主中途改玩法時，角色分頁要退回作品
    if (work && (tab === 'char' || editing)) { tab = 'vn'; editing = null; load(); }
    const items = poolFor(api.items(), api.mode());
    const keys = new Set(items.map(x => x.key));
    count.textContent = `${items.length} / ${POOL_MAX}`;
    const current = editing && items.find(x => x.key === editing);
    if (editing && !current) editing = null; // 別人移除了這部
    cast.hidden = !current;
    for (const el of [chosen, status, grid, tail]) el.hidden = !!current;
    if (current) return drawCast(current);
    chosen.replaceChildren(...(items.length ? items.map(x => {
      const allowed = api.canRemove(x);
      const remove = button(allowed ? '移除' : (x.byName || ''), () => { api.remove(x.key); draw(); }, 'mini warn');
      remove.disabled = !allowed;
      remove.ariaLabel = `移除 ${x.title}`;
      return h('div', { className: 'chip' }, thumb(x), h('span', {}, x.title),
        x.type === 'vn' && !work ? button(x.chars?.length ? `已挑 ${x.chars.length} 人` : '挑角色', () => editChars(x.key), 'mini') : null,
        remove);
    }) : [h('p', { className: 'muted' }, '還沒加任何東西，會從熱門作品裡抽。')]));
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

  input.oninput = () => { if (editing) { editing = null; draw(); } clearTimeout(timer); timer = setTimeout(load, 450); };
  const done = () => { clearTimeout(timer); closePicker(); api.done?.(); };
  const sheet = h('div', { className: 'sheet', role: 'dialog', ariaLabel: '題庫' },
    h('div', { className: 'sheet-head' },
      h('nav', { className: 'topbar' }, h('span'), h('h2', {}, heading, count), button('完成', done, 'text strong')),
      note,
      h('form', { onsubmit: e => { e.preventDefault(); input.blur(); clearTimeout(timer); load(); } }, input),
      tabBar),
    h('div', { className: 'sheet-body', onscroll: () => { if (!editing) loadMore(); } }, chosen, status, grid, tail, cast));
  document.body.append(sheet);
  document.body.classList.add('locked');
  open = { sheet, refresh: draw };
  draw();
  load();
}
