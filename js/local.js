// 單機傳閱模式
import { dealRoles, winner } from './game.js';
import { drawPairWithRetry } from './vndb.js';
import { ROLE } from './room.js';
import { openBoard } from './board.js';
import { BOARD_MIN } from './room.js';
import { shuffle } from './game.js';
import { h, button, screen, cardView, NOUN, commonView, recentCards, rememberCards, settings, stepper, segmented, section, topbar, rules, modePicker, poolFor } from './ui.js';
import { openPicker } from './picker.js';
import { home, poolPreview } from './app.js';

let state;
settings.players = 6;

export function startLocal(error) {
  const addPool = () => openPicker({
    items: () => settings.pool,
    mode: () => settings.mode,
    add: item => settings.pool.push(item),
    remove: key => { settings.pool = settings.pool.filter(x => x.key !== key); },
    setChars: (key, chars) => { settings.pool = settings.pool.map(x => (x.key === key ? { ...x, chars } : x)); },
    canRemove: () => true,
    done: () => startLocal(),
  });
  const custom = poolFor(settings.pool, settings.mode).length > 0;
  screen('local', [
    topbar('單機傳閱', () => home()),
    error ? h('p', { className: 'alert', role: 'alert' }, error) : null,
    section('玩家', h('div', { className: 'card' }, stepper('人數', 'players', 3, 12))),
    modePicker(settings.mode, mode => { settings.mode = mode; startLocal(); }),
    section('2. 題庫', poolPreview(settings.pool, settings.mode),
      button(custom ? '新增或調整題庫' : settings.mode === 'work' ? '自己挑作品' : '自己挑作品和角色', addPool),
      custom ? null : segmented('熱門範圍', 'poolSize', [[100, '前 100'], [200, '前 200'], [500, '前 500']])),
    rules(settings.mode, custom),
  ], button('抽卡開始', start, 'primary'));
}

async function start() {
  let players;
  try { players = dealRoles(settings.players, settings.undercover, settings.blank); } catch (e) { return startLocal(e.message); }
  screen('loading', h('p', {}, '正在從 VNDB 抽卡…'));
  try {
    const cards = await drawPairWithRetry({ ...settings, exclude: recentCards() });
    const [civilian, undercover] = cards;
    rememberCards(cards);
    state = { players, cards: { civilian, undercover }, board: cards.length >= BOARD_MIN ? shuffle(cards) : [], round: 1 };
    handOver(0);
  } catch (e) { startLocal(e.message); }
}

function handOver(i) {
  if (i >= state.players.length) return round();
  screen(`hand${i}`, h('div', { className: 'cardback' }, h('span', {}, `${i + 1} 號`)),
    [button(`我是 ${i + 1} 號，翻牌`, () => card(i), 'primary'),
      i === 0 ? button('大家不認識？換一組', start, 'text') : null]);
}

function card(i) {
  const { role } = state.players[i];
  screen(`card${i}`,
    role === 'blank'
      ? h('div', { className: 'panel center' }, h('h2', {}, '你是白板'), h('p', {}, `你沒有${NOUN[settings.mode]}，聽別人的描述矇混過去。`))
      : cardView(state.cards[role]),
    button('記住了，蓋牌', () => handOver(i + 1), 'primary'));
}

function round() {
  screen(`round${state.round}`, [
    h('header', {}, h('h2', {}, `第 ${state.round} 輪`), h('p', { className: 'muted' }, '輪流描述後投票，點選被淘汰的人。')),
    h('div', { className: 'vote' }, state.players.map(p =>
      Object.assign(button(`${p.no} 號${p.alive ? '' : '（出局）'}`, () => eliminate(p)), { disabled: !p.alive }))),
    state.board.length ? button('候選清單', () => openBoard(state.board)) : null,
    button('放棄本局', () => startLocal(), 'text quiet'),
  ]);
}

function eliminate(p) {
  if (!confirm(`確定淘汰 ${p.no} 號？`)) return;
  p.alive = false;
  const next = () => {
    const win = winner(state.players);
    if (win) return result(win);
    state.round++;
    round();
  };
  screen('out', [
    h('div', { className: 'panel center' },
      h('h2', {}, `${p.no} 號是${ROLE[p.role]}`),
      p.role === 'blank' ? h('p', {}, `白板可以猜一次平民的${NOUN[settings.mode]}名，大家判定。`) : null),
  ], [p.role === 'blank' && state.board.length ? button('候選清單', () => openBoard(state.board)) : null,
    p.role === 'blank' ? button('猜中了，白板獲勝', () => result('blank')) : null, button('繼續', next, 'primary')]);
}

function result(win) {
  const title = { civilian: '平民獲勝', undercover: '臥底陣營獲勝', blank: '白板獲勝' }[win];
  screen('localend', [
    h('header', { className: 'hero' }, h('h1', {}, title)),
    h('ul', { className: 'players' }, state.players.map(p => h('li', {}, h('span', {}, `${p.no} 號`), h('small', {}, ROLE[p.role])))),
    commonView(state.cards.civilian, state.cards.undercover),
    h('header', {}, h('h2', {}, `平民${NOUN[settings.mode]}`)), cardView(state.cards.civilian),
    h('header', {}, h('h2', {}, `臥底${NOUN[settings.mode]}`)), cardView(state.cards.undercover),
  ], [button('回設定', () => startLocal()), button('再來一局', start, 'primary')]);
}
