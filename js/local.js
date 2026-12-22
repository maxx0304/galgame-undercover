// 單機傳閱模式
import { dealRoles, winner } from './game.js';
import { drawPairWithRetry } from './vndb.js';
import { ROLE } from './room.js';
import { h, button, screen, characterView, settings, stepper, settingsPanel, openPicker } from './ui.js';
import { home } from './app.js';

let state;
settings.players = 6;

export function startLocal(error) {
  screen('local', [
    h('header', {}, h('h2', {}, '一支手機輪流傳閱')),
    error ? h('p', { className: 'alert', role: 'alert' }, error) : null,
    h('div', { className: 'panel' }, stepper('玩家', 'players', 3, 12)),
    settingsPanel(() => openPicker(() => startLocal())),
    button('回首頁', () => home(), 'link'),
  ], button('抽角色開始', start, 'primary'));
}

async function start() {
  let players;
  try { players = dealRoles(settings.players, settings.undercover, settings.blank); } catch (e) { return startLocal(e.message); }
  screen('loading', h('p', {}, '正在從 VNDB 抽角色…'));
  try {
    const [civilian, undercover] = await drawPairWithRetry(settings);
    state = { players, cards: { civilian, undercover }, round: 1 };
    handOver(0);
  } catch (e) { startLocal(e.message); }
}

function handOver(i) {
  if (i >= state.players.length) return round();
  screen(`hand${i}`, h('div', { className: 'cardback' }, h('span', {}, `${i + 1} 號`)),
    button(`我是 ${i + 1} 號，翻牌`, () => card(i), 'primary'));
}

function card(i) {
  const { role } = state.players[i];
  screen(`card${i}`,
    role === 'blank'
      ? h('div', { className: 'panel center' }, h('h2', {}, '你是白板'), h('p', {}, '你沒有角色，聽別人的描述矇混過去。'))
      : characterView(state.cards[role]),
    button('記住了，蓋牌', () => handOver(i + 1), 'primary'));
}

function round() {
  screen(`round${state.round}`, [
    h('header', {}, h('h2', {}, `第 ${state.round} 輪`), h('p', { className: 'muted' }, '輪流描述後投票，點選被淘汰的人。')),
    h('div', { className: 'vote' }, state.players.map(p =>
      Object.assign(button(`${p.no} 號${p.alive ? '' : '（出局）'}`, () => eliminate(p)), { disabled: !p.alive }))),
    button('放棄本局', () => startLocal(), 'link'),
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
      p.role === 'blank' ? h('p', {}, '白板可以猜一次平民的角色名，大家判定。') : null),
  ], [p.role === 'blank' ? button('猜中了，白板獲勝', () => result('blank')) : null, button('繼續', next, 'primary')]);
}

function result(win) {
  const title = { civilian: '平民獲勝', undercover: '臥底陣營獲勝', blank: '白板獲勝' }[win];
  screen('localend', [
    h('header', { className: 'hero' }, h('h1', {}, title)),
    h('ul', { className: 'players' }, state.players.map(p => h('li', {}, h('span', {}, `${p.no} 號`), h('small', {}, ROLE[p.role])))),
    h('header', {}, h('h2', {}, '平民角色')), characterView(state.cards.civilian),
    h('header', {}, h('h2', {}, '臥底角色')), characterView(state.cards.undercover),
  ], [button('回設定', () => startLocal()), button('再來一局', start, 'primary')]);
}
