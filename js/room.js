// 房間狀態與規則。房主的手機持有完整狀態，其他人只收到 viewFor() 的結果。
import { dealRoles, winner, shuffle } from './game.js';

export const BOARD_MIN = 5;

export const createRoom = code => ({
  code, phase: 'lobby', players: [], cards: null, board: [], pool: [], mode: 'char', round: 0, order: [], votes: {}, log: '', winner: null,
});

const find = (room, id) => room.players.find(p => p.id === id);

export function join(room, id, name) {
  const clean = String(name ?? '').trim().slice(0, 12) || '無名';
  const old = find(room, id);
  if (old) { old.online = true; if (room.phase === 'lobby') old.name = clean; return true; }
  if (room.phase !== 'lobby' || room.players.length >= 12) return false;
  room.players.push({ id, name: clean, online: true, role: null, alive: true, seen: false });
  return true;
}

// 電腦玩家：湊人數用。自動看牌、隨機投票，不會描述也不會猜名字
export function addBot(room) {
  if (room.phase !== 'lobby' || room.players.length >= 12) return;
  let n = 1;
  while (find(room, `bot${n}`)) n++;
  room.players.push({ id: `bot${n}`, name: `電腦 ${n}`, bot: true, online: true, role: null, alive: true, seen: false });
}

export function leave(room, id) {
  const p = find(room, id);
  if (!p) return;
  if (room.phase === 'lobby') room.players = room.players.filter(x => x !== p);
  else p.online = false;
}

export function deal(room, { undercover, blank }, pair, rand = Math.random) {
  if (room.players.length < 3) throw new Error('至少要 3 人');
  const roles = dealRoles(room.players.length, undercover, blank, rand);
  room.players.forEach((p, i) => Object.assign(p, { role: roles[i].role, alive: true, seen: !!p.bot }));
  room.cards = { civilian: pair[0], undercover: pair[1] };
  // 打散順序，清單才不會透露答案；太少張等於直接公布，就不給
  room.board = pair.length >= BOARD_MIN ? shuffle(pair, rand) : [];
  Object.assign(room, { phase: 'reveal', round: 0, votes: {}, log: '', winner: null });
}

function startRound(room, rand = Math.random) {
  room.round++;
  room.phase = 'talk';
  room.votes = {};
  const alive = room.players.filter(p => p.alive);
  const ordered = shuffle(alive, rand);
  // 白板沒有線索，不讓白板第一個發言
  if (ordered[0].role === 'blank') ordered.push(ordered.shift());
  room.order = ordered.map(p => p.id);
}

const normalize = s => String(s ?? '').toLowerCase().replace(/[\s・･·.\-＊*!！?？~～:：、。'"’]/g, '');
export function guessMatches(card, guess) {
  const g = normalize(guess);
  if (!g) return false;
  const names = [card.name, card.romaji, card.nameZh].filter(Boolean);
  // 全名，或以空白分開的姓／名其中之一
  if (card.kind === 'work') return names.some(n => normalize(n) === g);
  return names.some(n => normalize(n) === g || n.split(/\s+/).some(part => part.length > 1 && normalize(part) === g));
}

function settle(room) {
  const win = winner(room.players);
  if (win) { room.phase = 'end'; room.winner = win; } else startRound(room);
}

function botVotes(room) {
  const alive = room.players.filter(p => p.alive);
  for (const bot of alive.filter(p => p.bot)) {
    const others = alive.filter(p => p !== bot);
    room.votes[bot.id] = others[Math.floor(Math.random() * others.length)].id;
  }
  // 真人都出局時，沒有人會再送出投票
  if (alive.every(p => p.bot)) tally(room);
}

function tally(room) {
  const alive = room.players.filter(p => p.alive);
  // 斷線的人不擋住計票
  if (!alive.filter(p => p.online).every(p => p.id in room.votes)) return;
  const count = {};
  for (const [voter, target] of Object.entries(room.votes)) {
    if (find(room, voter)?.alive) count[target] = (count[target] || 0) + 1;
  }
  const max = Math.max(0, ...Object.values(count));
  const top = Object.keys(count).filter(id => count[id] === max);
  if (top.length !== 1) {
    room.log = '平票，沒有人被淘汰';
    return startRound(room);
  }
  const out = find(room, top[0]);
  out.alive = false;
  room.log = `${out.name} 被淘汰（${max} 票），身分是${ROLE[out.role]}`;
  if (out.role === 'blank' && !out.bot) { room.phase = 'guess'; room.guesser = out.id; } else settle(room);
}

export const ROLE = { civilian: '平民', undercover: '臥底', blank: '白板' };

export const POOL_MAX = 30;
const charList = list => (Array.isArray(list) ? [...new Set(list.filter(c => /^c\d+$/.test(c)))].slice(0, 60) : []);

// 題庫內容來自其他玩家的手機，只收格式正確的欄位
export function poolItem(x) {
  const prefix = { vn: 'v', char: 'c' }[x?.type];
  if (!prefix || !new RegExp(`^${prefix}\\d+$`).test(x.id)) return null;
  const text = s => String(s ?? '').slice(0, 80);
  const image = typeof x.image === 'string' && x.image.startsWith('https://t.vndb.org/') ? x.image : null;
  const chars = x.type === 'vn' ? charList(x.chars) : [];
  return { key: x.id, type: x.type, id: x.id, title: text(x.title), sub: text(x.sub), image, ...(chars.length ? { chars } : {}) };
}

// fromHost：只有房主能推進階段
export function act(room, id, action, fromHost = false) {
  const me = find(room, id);
  if (!me) return;
  if (action.type === 'setMode' && room.phase === 'lobby' && fromHost) {
    room.mode = action.mode === 'work' ? 'work' : 'char';
  } else if (action.type === 'addBot' && fromHost) {
    addBot(room);
  } else if (action.type === 'removeBots' && room.phase === 'lobby' && fromHost) {
    room.players = room.players.filter(p => !p.bot);
  } else if (action.type === 'poolAdd' && room.phase === 'lobby') {
    const item = poolItem(action.item);
    if (item && room.pool.length < POOL_MAX && !room.pool.some(x => x.key === item.key)) {
      room.pool.push({ ...item, by: id, byName: me.name });
    }
  } else if (action.type === 'poolChars' && room.phase === 'lobby') {
    const item = room.pool.find(x => x.key === action.key && x.type === 'vn');
    if (item && (fromHost || item.by === id)) item.chars = charList(action.chars);
  } else if (action.type === 'poolRemove' && room.phase === 'lobby') {
    room.pool = room.pool.filter(x => x.key !== action.key || !(fromHost || x.by === id));
  } else if (action.type === 'seen' && room.phase === 'reveal') {
    me.seen = true;
    if (room.players.every(p => p.seen || !p.online)) startRound(room);
  } else if (action.type === 'begin' && room.phase === 'reveal' && fromHost) {
    startRound(room);
  } else if (action.type === 'openVote' && room.phase === 'talk' && fromHost) {
    room.phase = 'vote';
    botVotes(room);
  } else if (action.type === 'vote' && room.phase === 'vote' && me.alive) {
    const target = find(room, action.target);
    if (!target?.alive || target === me) return;
    room.votes[id] = target.id;
    tally(room);
  } else if (action.type === 'closeVote' && room.phase === 'vote' && fromHost) {
    for (const p of room.players) if (!(p.id in room.votes)) p.online = false;
    if (Object.keys(room.votes).length) tally(room);
  } else if (action.type === 'guess' && room.phase === 'guess' && id === room.guesser) {
    const right = action.pick ? action.pick === room.cards.civilian.id : guessMatches(room.cards.civilian, action.text);
    if (right) {
      Object.assign(room, { phase: 'end', winner: 'blank', log: `${me.name} 猜中了平民角色` });
    } else { room.log = `${me.name} 猜錯了`; settle(room); }
  } else if (action.type === 'skipGuess' && room.phase === 'guess' && fromHost) {
    settle(room);
  } else if (action.type === 'lobby' && fromHost) {
    room.players = room.players.filter(p => p.online);
    room.players.forEach(p => Object.assign(p, { role: null, alive: true, seen: false }));
    Object.assign(room, { phase: 'lobby', cards: null, board: [], log: '', winner: null });
  }
}

export function viewFor(room, id) {
  const me = find(room, id);
  const end = room.phase === 'end';
  return {
    code: room.code, phase: room.phase, round: room.round, log: room.log, winner: room.winner,
    order: room.order,
    mode: room.mode ?? 'char',
    kind: room.cards ? (room.cards.civilian.kind === 'work' ? 'work' : 'char') : room.mode ?? 'char',
    pool: room.pool.map(({ by, ...x }) => ({ ...x, mine: by === id })),
    players: room.players.map(p => ({
      id: p.id, name: p.name, bot: !!p.bot, online: p.online, alive: p.alive, seen: p.seen,
      voted: p.id in room.votes,
      role: end || !p.alive ? p.role : null,
    })),
    me: me && {
      id, alive: me.alive, seen: me.seen, vote: room.votes[id] ?? null,
      blank: me.role === 'blank',
      // 平民與臥底都只看得到自己的角色，不告訴自己是哪一邊
      card: room.cards && me.role !== 'blank' ? room.cards[me.role] : null,
      guessing: room.phase === 'guess' && room.guesser === id,
    },
    board: room.phase === 'lobby' ? [] : room.board,
    reveal: end ? room.cards : null,
  };
}
