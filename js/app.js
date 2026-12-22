import { dealRoles, winner } from './game.js';
import { drawPairWithRetry } from './vndb.js';

const app = document.getElementById('app');
const settings = { players: 6, undercover: 1, blank: 0, poolSize: 200, mode: 'similar' };
let state;

// 一律用文字節點，API 內容不會被當成 HTML
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.flat().filter(k => k !== null && k !== false));
  return el;
}
const show = (...nodes) => { app.replaceChildren(...nodes); window.scrollTo(0, 0); };
const button = (text, onclick, className = '') => h('button', { textContent: text, onclick, className });

function select(label, key, options) {
  const el = h('select', { onchange: e => { settings[key] = isNaN(e.target.value) ? e.target.value : Number(e.target.value); } },
    options.map(([value, text]) => h('option', { value, textContent: text })));
  el.value = settings[key];
  return h('label', {}, label, el);
}
const range = (a, b, unit) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, `${a + i} ${unit}`]);

function setup(error) {
  show(
    h('h1', {}, '誰是臥底：Galgame 版'),
    h('div', { className: 'panel' },
      select('玩家人數', 'players', range(3, 12, '人')),
      select('臥底人數', 'undercover', range(1, 3, '人')),
      select('白板人數', 'blank', range(0, 2, '人')),
      select('作品範圍', 'poolSize', [[100, '熱門前 100'], [200, '熱門前 200'], [500, '熱門前 500']]),
      select('出題方式', 'mode', [['similar', '不同作品的相似角色'], ['same', '同一作品的兩名角色']]),
    ),
    error ? h('p', { role: 'alert' }, error) : null,
    button('抽角色開始', start, 'primary'),
    h('p', { className: 'muted' }, '一支手機輪流傳閱。角色介紹為 VNDB 的英文原文。'),
  );
}

async function start() {
  let players;
  try {
    players = dealRoles(settings.players, settings.undercover, settings.blank);
  } catch (e) { return setup(e.message); }
  show(h('p', {}, '正在從 VNDB 抽角色…'));
  try {
    const [civilian, undercover] = await drawPairWithRetry(settings);
    state = { players, cards: { civilian, undercover }, round: 1 };
    handOver(0);
  } catch (e) { setup(e.message); }
}

function handOver(i) {
  if (i >= state.players.length) return round();
  show(
    h('div', { className: 'panel' },
      h('h2', {}, `請把手機交給 ${i + 1} 號`),
      h('p', { className: 'muted' }, '其他人不要偷看')),
    button('我是本人，看卡片', () => card(i), 'primary'),
  );
}

function characterView(c) {
  return h('div', { className: 'panel' },
    h('img', { className: 'portrait', src: c.image, alt: c.name, referrerPolicy: 'no-referrer' }),
    h('h2', {}, c.name),
    c.name !== c.romaji ? h('div', { className: 'muted' }, c.romaji) : null,
    h('p', {}, `作品：${c.work}`),
    h('div', { className: 'tags' },
      c.traits.filter(t => ['Hair', 'Eyes', 'Personality', 'Role', 'Clothes'].includes(t.group))
        .slice(0, 14).map(t => h('span', {}, t.name))),
    h('p', { className: 'desc' }, c.description || '（VNDB 沒有這個角色的介紹）'),
  );
}

function card(i) {
  const { role } = state.players[i];
  show(
    role === 'blank'
      ? h('div', { className: 'panel' }, h('h2', {}, '你是白板'), h('p', {}, '你沒有角色，仔細聽別人的描述矇混過去。'))
      : characterView(state.cards[role]),
    button('記住了，蓋牌', () => handOver(i + 1), 'primary'),
  );
}

function round() {
  show(
    h('h1', {}, `第 ${state.round} 輪`),
    h('p', {}, '存活玩家輪流用一句話描述自己的角色，不能講出角色名或作品名。討論後投票，點選被淘汰的人。'),
    h('div', { className: 'panel' }, state.players.map(p =>
      Object.assign(button(`${p.no} 號${p.alive ? '' : '（已淘汰）'}`, () => eliminate(p)), { disabled: !p.alive }))),
    button('放棄本局', () => setup()),
  );
}

const ROLE = { civilian: '平民', undercover: '臥底', blank: '白板' };

function eliminate(p) {
  if (!confirm(`確定淘汰 ${p.no} 號？`)) return;
  p.alive = false;
  const next = () => {
    const win = winner(state.players);
    if (win) return result(win);
    state.round++;
    round();
  };
  show(
    h('div', { className: 'panel' },
      h('h2', {}, `${p.no} 號是${ROLE[p.role]}`),
      p.role === 'blank' ? h('p', {}, '白板可以猜一次平民的角色名，大家判定是否猜中。') : null),
    p.role === 'blank' ? button('猜中了，白板獲勝', () => result('blank')) : null,
    button('繼續', next, 'primary'),
  );
}

function result(win) {
  const title = { civilian: '平民獲勝', undercover: '臥底陣營獲勝', blank: '白板獲勝' }[win];
  show(
    h('h1', {}, title),
    h('div', { className: 'panel' }, state.players.map(p => h('div', {}, `${p.no} 號：${ROLE[p.role]}`))),
    h('h2', {}, '平民角色'), characterView(state.cards.civilian),
    h('h2', {}, '臥底角色'), characterView(state.cards.undercover),
    button('再來一局', start, 'primary'),
    button('回設定', () => setup()),
  );
}

setup();
