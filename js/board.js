// 本局候選清單：平民卡、臥底卡混在干擾項裡，只能瀏覽，不能搜尋
import { h, button, thumb, cardView } from './ui.js';

let dialog = null;
export function closeBoard() {
  dialog?.remove();
  dialog = null;
}

// onPick：白板猜測時傳入，看完詳細資料可直接選定
export function openBoard(cards, onPick) {
  closeBoard();
  const title = h('h2');
  const body = h('div', { className: 'help-body' });
  const left = h('span');
  const name = c => c.nameZh || c.name;
  function list() {
    left.replaceChildren();
    title.textContent = onPick ? '猜平民是哪一張' : `候選清單（${cards.length}）`;
    body.replaceChildren(
      h('p', { className: 'muted' }, '平民和臥底的卡都在裡面。點圖看資料。'),
      h('div', { className: 'grid' }, cards.map(c => {
        const b = button('', () => detail(c), 'tile');
        b.append(thumb({ image: c.image, title: name(c) }), h('span', { className: 'name' }, name(c)));
        if (c.work) b.append(h('span', { className: 'sub' }, c.work));
        return b;
      })));
    dialog.scrollTop = 0;
  }
  function detail(c) {
    left.replaceChildren(button('返回', list, 'text'));
    title.textContent = '';
    body.replaceChildren(cardView(c),
      ...(onPick ? [button('就猜這張', () => { if (confirm(`確定猜「${name(c)}」？`)) { closeBoard(); onPick(c.id); } }, 'primary wide')] : []));
    dialog.scrollTop = 0;
  }
  dialog = h('dialog', { className: 'help board', onclose: closeBoard },
    h('div', { className: 'board-head' }, h('nav', { className: 'topbar' }, left, title, button('關閉', closeBoard, 'text strong'))),
    body);
  document.body.append(dialog);
  dialog.showModal();
  list();
}
