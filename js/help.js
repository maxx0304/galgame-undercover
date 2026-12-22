// 右上角的「?」：先講現在該做什麼，再列完整規則
import { h, button } from './ui.js';

// [畫面 key 的開頭, 提示]；順序有意義，localend 要排在 local 前面
const NOW = [
  ['home', '一個人按「建立房間」，其他人掃他的 QR code 或輸入房間碼。只有一支手機就選「輪流傳閱」。'],
  ['lobby', '等人到齊（至少 3 人）。想指定角色範圍可以加題庫，房主按「開始發牌」。'],
  ['localend', '公布身分和兩張卡，可以再來一局。'],
  ['local', '設定人數和題庫，按「抽卡開始」。'],
  ['hand', '把手機交給畫面上的號碼，其他人不要看。'],
  ['card', '記住你的卡，蓋牌後交給下一位。'],
  ['cover', '翻開你的卡，別讓旁邊的人看到。'],
  ['mycard', '記住卡上的內容，看好按「記住了」。'],
  ['peek', '看完記得蓋牌。'],
  ['waiting', '等其他人看完牌。'],
  ['talk', '照順序每人用一句話描述自己卡上的角色或作品，講完由房主開始投票。'],
  ['vote', '點你覺得拿到不同卡的人。全部投完自動計票，可以改投。'],
  ['guess', '被淘汰的是白板，白板猜中平民卡的名稱就直接獲勝。'],
  ['round', '輪流描述、討論投票，再點被淘汰的號碼。'],
  ['out', '公布被淘汰者的身分，按「繼續」。'],
  ['end', '公布身分和兩張卡。房主可以回大廳再開一局。'],
];

const list = (tag, items) => h(tag, {}, items.map(t => h('li', {}, t)));
const part = (title, ...kids) => h('section', {}, h('h3', {}, title), kids);

export function openHelp(key = '') {
  const now = NOW.find(([k]) => key.startsWith(k))?.[1];
  const close = () => { dialog.close(); dialog.remove(); };
  const dialog = h('dialog', { className: 'help', onclose: () => dialog.remove(), onclick: e => { if (e.target === dialog) close(); } },
    h('div', { className: 'help-body' },
      h('nav', { className: 'topbar' }, h('span'), h('h2', {}, '怎麼玩'), button('關閉', close, 'text strong')),
      now ? h('p', { className: 'log' }, h('b', {}, '現在：'), now) : null,
      part('一句話', h('p', {}, '大部分人拿到同一張卡，少數人拿到很像的另一張。靠描述找出誰跟大家不一樣。')),
      part('兩種玩法', list('ul', [
        '角色模式：卡片是角色，臥底拿另一部作品裡相似的角色。',
        '作品模式：卡片是作品，臥底拿另一部題材相似的作品。',
      ])),
      part('難度', list('ul', [
        '簡單：髮色不同，性格有共通點。',
        '普通：同髮色，性格相近。',
        '困難：髮色、髮長相同，性格重疊更多。作品模式則挑題材最接近的。',
      ])),
      part('身分', list('ul', [
        '平民：人數最多，拿同一張卡。',
        '臥底：拿相似的卡。卡片不會告訴你是臥底，要從別人的描述自己發現。',
        '白板（可不開）：沒有卡，靠聽的混過去。',
      ])),
      part('流程', list('ol', [
        '看牌，記住內容。',
        '照順序每人說一句描述。',
        '討論後投票，最高票出局；平票就沒人出局。',
        '重複到分出勝負。',
      ])),
      part('勝負', list('ul', [
        '臥底和白板全部出局：平民贏。',
        '臥底加白板的人數追上平民：臥底陣營贏。',
        '白板出局時猜中平民的角色名或作品名：白板贏。',
      ])),
      part('描述的訣竅',
        h('p', {}, '不能講角色名、作品名。太明顯會被白板猜到，太模糊會被懷疑。'),
        list('ul', [
          '安全：「她頭髮很長。」',
          '剛好：「感覺很會照顧人。」',
          '太明顯：「她是學生會長，還是主角的青梅竹馬。」',
        ])),
    ));
  document.body.append(dialog);
  dialog.showModal();
}
