import { dealRoles, winner } from './game.js';
import { drawPairWithRetry } from './vndb.js';
import { createRoom, join, leave, deal, act, viewFor, ROLE } from './room.js';
import { hostPeer, joinPeer, newCode } from './net.js';
import { h, button, screen, cardView, NOUN, currentScreen, commonView, recentCards, rememberCards, settings, rules, modePicker, poolFor, segmented, section, topbar, thumb } from './ui.js';
import { openPicker, closePicker, refreshPicker } from './picker.js';
import { popularWorks } from './vndb.js';
import { openHelp } from './help.js';
import { openBoard, closeBoard } from './board.js';
import { startLocal } from './local.js';

const store = {
  get: (s, k) => { try { return JSON.parse(s.getItem(k)); } catch { return null; } },
  set: (s, k, v) => { try { s.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式 */ } },
};
// 存在 sessionStorage：同一分頁重新整理可接回原本座位
const pid = store.get(sessionStorage, 'pid') || newCode() + newCode();
store.set(sessionStorage, 'pid', pid);

export function home(error) {
  closePicker();
  closeBoard();
  const name = h('input', { id: 'nick', placeholder: '例如：小明', maxLength: 12, value: store.get(localStorage, 'name') || '' });
  const code = h('input', {
    id: 'code', className: 'codein', placeholder: '5 碼', maxLength: 5, autocapitalize: 'characters', autocomplete: 'off',
    value: new URLSearchParams(location.search).get('room') || '',
  });
  const invited = !!code.value;
  const nickname = () => { const n = name.value.trim() || '玩家'; store.set(localStorage, 'name', n); return n; };
  const enter = e => {
    e?.preventDefault();
    const c = code.value.trim().toUpperCase();
    if (c.length !== 5) return home('房間碼是 5 個字元');
    startGuest(c, nickname());
  };
  screen('home', [
    h('header', { className: 'masthead' }, h('h1', {}, '誰是臥底'), h('p', {}, '視覺小說角色版')),
    error ? h('p', { className: 'alert', role: 'alert' }, error) : null,
    h('label', { className: 'field', htmlFor: 'nick' }, '你的暱稱'), name,
    h('label', { className: 'field', htmlFor: 'code' }, '加入朋友的房間'),
    h('form', { className: 'joinrow', onsubmit: enter }, code, button('加入', enter, invited ? 'primary' : '')),
  ], [
    button('建立房間', () => startHost(newCode(), nickname()), invited ? '' : 'primary'),
    button('只有一支手機，輪流傳閱', () => startLocal(), 'text'),
  ]);
}

// ── 房主 ──
function startHost(code, name, saved) {
  const room = saved || createRoom(code);
  if (saved) room.players.forEach(p => { if (p.id !== pid) p.online = false; });
  else join(room, pid, name);
  let busy = false, error = '', net;
  const persist = () => store.set(sessionStorage, 'host', { room, name });
  const update = () => {
    persist();
    for (const p of room.players) if (p.id !== pid) net.send(p.id, { type: 'view', view: viewFor(room, p.id) });
    render(viewFor(room, pid), ctx);
  };
  const ctx = {
    host: true,
    send: action => { act(room, pid, action, true); update(); },
    get busy() { return busy; },
    get error() { return error; },
    deal: async () => {
      const { undercover, blank } = settings;
      if (room.players.length < 3) { error = '至少要 3 人'; return update(); }
      if (undercover + blank >= room.players.length / 2) { error = '臥底加白板必須少於一半人數'; return update(); }
      busy = true; error = ''; update();
      try {
        const pair = await drawPairWithRetry({ ...settings, mode: room.mode ?? 'char', pool: room.pool, exclude: recentCards() });
        rememberCards(pair);
        deal(room, { undercover, blank }, pair);
      } catch (e) { error = e.message; }
      busy = false; update();
    },
    quit: () => {
      if (!confirm('解散房間？')) return;
      net.destroy(); sessionStorage.removeItem('host'); home();
    },
  };
  screen('connecting', h('p', {}, '建立房間中…'));
  net = hostPeer(code, {
    onReady: update,
    onError: type => {
      if (type === 'peer-unavailable') return;
      // 重新整理後舊連線可能還沒釋放
      if (type === 'unavailable-id' && saved) { net.destroy(); return setTimeout(() => startHost(code, name, room), 3000); }
      error = `連線問題（${type}）`; render(viewFor(room, pid), ctx);
    },
    onMessage: (id, msg) => {
      if (msg.type === 'ping') return net.send(id, { type: 'pong' });
      if (id === pid) return;
      if (msg.type === 'join') {
        if (!join(room, id, msg.name)) return net.send(id, { type: 'full' });
      } else if (msg.type === 'action') act(room, id, msg.action);
      update();
    },
    onClose: id => { leave(room, id); update(); },
  });
  keepAwake();
}

// ── 玩家 ──
function startGuest(code, name) {
  let view = null, status = '連線中…', net;
  const stop = () => { closeBoard(); closePicker(); net.destroy(); sessionStorage.removeItem('guest'); };
  const draw = () => view ? render(view, ctx) : screen('connecting', h('p', {}, status), button('取消', () => { stop(); home(); }));
  const ctx = {
    host: false,
    send: action => net.send({ type: 'action', action }),
    get error() { return status; },
    quit: () => { if (confirm('離開房間？')) { stop(); home(); } },
  };
  store.set(sessionStorage, 'guest', { code, name });
  draw();
  net = joinPeer(code, pid, name, {
    onStatus: s => { status = s; draw(); },
    onMessage: m => {
      if (m.type === 'full') { stop(); return home('房間已滿，或遊戲已經開始'); }
      if (m.type === 'view') { view = m.view; draw(); }
    },
  });
  keepAwake();
}

async function keepAwake() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* 不支援就算了 */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

// ── 房內畫面（房主與玩家共用）──
let showCard = false;
let guessText = '';
let view = null; // 最新畫面資料，題庫畫面會讀它
function render(v, ctx) {
  const { me } = v;
  view = v;
  if (v.phase === 'lobby') refreshPicker(); else closePicker();
  if (v.phase === 'lobby' || v.phase === 'end') closeBoard();
  const names = Object.fromEntries(v.players.map(p => [p.id, p.name]));
  const noun = NOUN[v.kind];
  const redraw = () => render(v, ctx);
  const redeal = () => (ctx.host ? button(ctx.busy ? '抽卡中…' : '大家不認識？換一組', () => {
    if (!ctx.busy && confirm('重新抽一組卡？')) { showCard = false; ctx.deal(); }
  }, 'text') : null);
  const alert = ctx.error ? h('p', { className: 'alert' }, ctx.error) : null;
  const playerList = (extra = () => '') => h('ul', { className: 'players' }, v.players.map(p =>
    h('li', { className: p.alive ? '' : 'dead' },
      h('span', {}, p.name + (p.id === me.id ? '（你）' : '')),
      h('small', {}, [p.online ? '' : '斷線', p.role ? ROLE[p.role] : '', extra(p)].filter(Boolean).join('・')))));
  const myCard = () => me.blank
    ? h('div', { className: 'panel center' }, h('h2', {}, '你是白板'), h('p', {}, `你沒有${noun}，聽別人的描述矇混過去。`))
    : cardView(me.card);
  const header = (title, sub) => h('header', {}, h('h2', {}, title), sub ? h('p', { className: 'muted' }, sub) : null);
  const quit = button(ctx.host ? '解散房間' : '離開房間', ctx.quit, 'text quiet');

  if (v.phase === 'lobby') {
    showCard = false;
    guessText = '';
    const url = `${location.origin}${location.pathname}?room=${v.code}`;
    let qr = null;
    if (ctx.host) {
      const q = window.qrcode(0, 'M'); q.addData(url); q.make();
      qr = h('img', { className: 'qr', src: q.createDataURL(4, 8), alt: '加入房間的 QR code' });
    }
    const addPool = () => openPicker({
      items: () => view.pool,
      mode: () => view.mode,
      add: item => ctx.send({ type: 'poolAdd', item }),
      remove: key => ctx.send({ type: 'poolRemove', key }),
      setChars: (key, chars) => ctx.send({ type: 'poolChars', key, chars }),
      canRemove: x => ctx.host || x.mine,
    });
    return screen('lobby', [
      alert,
      h('div', { className: 'card invite' },
        h('div', {},
          h('small', {}, '房間碼'), h('div', { className: 'code' }, v.code),
          button('複製邀請連結', e => navigator.clipboard?.writeText(url).then(() => { e.target.textContent = '已複製'; }))),
        qr),
      section(`玩家 ${v.players.length} 人`, playerList(),
        ctx.host && v.players.length < 12 ? button('加一個電腦玩家（人不夠或測試用）', () => ctx.send({ type: 'addBot' })) : null,
        ctx.host && v.players.some(p => p.bot) ? button('移除電腦玩家', () => ctx.send({ type: 'removeBots' }), 'text quiet') : null),
      ctx.host ? modePicker(v.mode, mode => ctx.send({ type: 'setMode', mode }))
        : h('p', { className: 'log' }, v.mode === 'work' ? '本局玩法：猜作品' : '本局玩法：猜角色'),
      section(ctx.host ? '2. 題庫' : '題庫', poolPreview(v.pool, v.mode),
        button(poolFor(v.pool, v.mode).length ? '新增或調整題庫' : v.mode === 'work' ? '自己挑作品' : '自己挑作品和角色', addPool),
        ctx.host && !poolFor(v.pool, v.mode).length ? segmented('熱門範圍', 'poolSize', [[100, '前 100'], [200, '前 200'], [500, '前 500']]) : null),
      ctx.host ? rules(v.mode, poolFor(v.pool, v.mode).length > 0) : null,
      quit,
    ], ctx.host
      ? Object.assign(button(ctx.busy ? '抽卡中…' : v.players.length < 3 ? '至少要 3 人才能開始' : v.mode === 'work' ? '發牌（猜作品）' : '發牌（猜角色）', ctx.deal, 'primary'),
        { disabled: !!ctx.busy || v.players.length < 3 })
      : h('p', { className: 'muted center' }, '等房主開始'));
  }

  if (v.phase === 'reveal') {
    if (me.seen) {
      return screen('waiting', [alert, header('等大家看牌'), playerList(p => p.seen ? '看好了' : '看牌中'), quit],
        ctx.host ? [button('不等了，直接開始', () => ctx.send({ type: 'begin' })), redeal()] : []);
    }
    if (!showCard) {
      return screen('cover', [alert, h('div', { className: 'cardback' }, h('span', {}, '？'))], [
        button('翻開我的卡（別讓人看到）', () => { showCard = true; redraw(); }, 'primary'),
        redeal()]);
    }
    return screen('mycard', [alert, myCard()],
      button('記住了', () => { showCard = false; ctx.send({ type: 'seen' }); }, 'primary'));
  }

  if (v.phase !== 'end' && showCard) {
    return screen('peek', [alert, myCard()], button('蓋牌', () => { showCard = false; redraw(); }, 'primary'));
  }
  const peek = button('看我的卡', () => { showCard = true; redraw(); });
  const boardButton = v.board.length ? button('候選清單', () => openBoard(v.board)) : null;
  const log = v.log ? h('p', { className: 'log' }, v.log) : null;

  if (v.phase === 'talk') {
    return screen(`talk${v.round}`, [
      alert, log,
      header(`第 ${v.round} 輪：描述`, v.kind === 'work' ? '照順序各說一句，不能講出作品名或角色名' : '照順序各說一句，不能講出角色名或作品名'),
      h('ol', { className: 'order' }, v.order.map(id => h('li', {}, names[id] + (id === me.id ? '（你）' : '')))),
      quit,
    ], [peek, boardButton, ctx.host ? button('大家講完了，開始投票', () => ctx.send({ type: 'openVote' }), 'primary') : null]);
  }

  if (v.phase === 'vote') {
    const targets = v.players.filter(p => p.alive && p.id !== me.id);
    return screen(`vote${v.round}`, [
      alert,
      header('投票', me.alive ? (me.vote ? '已投票，可以改投' : '你覺得誰是臥底？') : '你已出局，看大家投票'),
      me.alive ? h('div', { className: 'vote' }, targets.map(p => button(
        p.name + (p.online ? '' : '（斷線）'),
        () => ctx.send({ type: 'vote', target: p.id }),
        me.vote === p.id ? 'on' : ''))) : null,
      h('p', { className: 'muted' }, `已投 ${v.players.filter(p => p.voted).length} / ${v.players.filter(p => p.alive).length}`),
      quit,
    ], [peek, boardButton, ctx.host ? button('結束投票', () => ctx.send({ type: 'closeVote' })) : null]);
  }

  if (v.phase === 'guess') {
    const list = v.board.length > 0;
    const input = h('input', { placeholder: v.kind === 'work' ? '平民的作品名' : '平民的角色名（姓或名即可）', value: guessText, oninput: () => { guessText = input.value; } });
    const mine = list
      ? button('從清單裡猜', () => openBoard(v.board, pick => ctx.send({ type: 'guess', pick })), 'primary')
      : button('就猜這個', () => ctx.send({ type: 'guess', text: input.value }), 'primary');
    return screen('guess', [
      alert, log,
      me.guessing
        ? h('div', { className: 'card' }, h('h2', {}, '白板的最後機會'), list ? h('p', {}, '只能猜一次。') : input)
        : header(`白板正在猜${noun}…`),
      quit,
    ], me.guessing ? mine : [boardButton, ctx.host ? button('跳過猜測', () => ctx.send({ type: 'skipGuess' })) : null]);
  }

  showCard = false;
  const title = { civilian: '平民獲勝', undercover: '臥底陣營獲勝', blank: '白板獲勝' }[v.winner];
  return screen('end', [
    alert, h('header', { className: 'hero' }, h('h1', {}, title)), log, playerList(), commonView(v.reveal.civilian, v.reveal.undercover),
    header(`平民${noun}`), cardView(v.reveal.civilian),
    header(`臥底${noun}`), cardView(v.reveal.undercover),
    quit,
  ], ctx.host ? button('回大廳，再來一局', () => ctx.send({ type: 'lobby' }), 'primary') : []);
}

// 題庫縮圖；沒自選時顯示熱門作品封面
export function poolPreview(all, mode) {
  const pool = poolFor(all, mode);
  const row = h('div', { className: 'covers' });
  const fill = items => row.replaceChildren(...items.map(x => h('figure', {}, thumb(x), h('figcaption', {}, x.title))));
  if (pool.length) fill(pool);
  else popularWorks().then(w => fill(w.items.slice(0, 8)), () => row.replaceChildren(h('p', { className: 'muted' }, '封面載入失敗')));
  const text = pool.length ? `自選 ${pool.length} 項` : mode === 'work' ? '目前從熱門作品裡抽' : '目前從熱門作品抽角色';
  return h('div', {}, h('p', { className: 'muted' }, text), row);
}

const helpButton = button('?', () => openHelp(currentScreen()), 'helpbtn');
helpButton.ariaLabel = '遊戲規則';
document.body.append(helpButton);

const host = store.get(sessionStorage, 'host');
const guest = store.get(sessionStorage, 'guest');
if (host?.room) startHost(host.room.code, host.name, host.room);
else if (guest?.code) startGuest(guest.code, guest.name);
else home();
