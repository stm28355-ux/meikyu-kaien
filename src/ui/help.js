// 遊び方と用語集：左で項目を選び、右に図（ゲームと同じ描き方の小さなマップ・絵・印）と短い説明を出す。
// 数は表から作る（書き写すと食い違う）。人は文字を読まないので、図を先に、文は短く
import * as S from '../core/sim.js';
import {
  MONSTERS, HEROES, HERO_IDS, ROUTES, STATUS, STATUS_IDS, REACH, FAMILY, STANCES, STANCE_IDS, RARITY,
  COMBO_STEP, COMBO_GAP, COMBO_MAX, STAR_PCT, lvPct, STATUS_TICKS, SHOUT_PCT, SHOUT_FULL, PITY, RANK_MAX, FEED_LV,
  BOSS_REWARDS, BOSS_EVERY, BOSS_HP, DIZZY_PCT, DROP_EVERY, DROP_TICKET, DROP_LIFE, RATE, AD_LENGTHS,
  CHAPTERS, SIZES, gachaPrice, GACHA_CAP, LV_MAX,
} from '../core/data.js';
import { monSprite, monShadow, heroSprite, lordSprite, clerkSprite, dropSprite, spriteUrl } from './sprites.js';
import { render } from './scene.js';
import { immuneTag } from './text.js';

// ---- 小さな絵 ----
const img = (key, cv, cls = '') => `<img class="spr ${cls}" src="${spriteUrl(key, cv)}" alt="" draggable="false">`;
const mon = (k, cls = '') => img(`m:${k}`, monSprite(k), cls);
const shadow = (k, cls = '') => img(`s:${k}`, monShadow(k), cls);
const hero = (t, boss = false, cls = '') => img(`h:${t}:${boss}`, heroSprite(t, boss), `hero ${boss ? 'boss' : ''} ${cls}`);
const lord = (talk = false) => img(`lord:${talk}`, lordSprite(talk), 'face');
const clerk = (talk = false) => img(`clerk:${talk}`, clerkSprite(talk), 'face flip');
const magic = '<span class="ico-magic"></span>';
const ticket = '<i class="ico-ticket"></i>';
const pow = '<i class="ico-pow"></i>';
const st = (id) => `<span class="st" style="--c:${STATUS[id].color}">${STATUS[id].name}</span>`;
const fam = (f) => `<span class="fam" style="--c:${FAMILY[f].color}">${FAMILY[f].name}</span>`;
const arrow = '<span class="hp-arrow">→</span>';
function reachMini(reach) {
  const cells = REACH[reach].cells;
  let h = '<span class="reach-mini">';
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
    const on = cells.some(([a, b]) => a === x && b === y);
    h += `<i class="${on ? (x === 0 && y === 0 ? 'me' : 'on') : ''}"></i>`;
  }
  return `${h}</span>`;
}

// ---- 小さなマップ（ゲームと同じ描き方。画面の見本） ----
// lines：折れ線の床、mons：[k, x, y, r]、o：render のおまけ（reach・route）、heroes：[type, 歩くマスの番号, mode]
function miniState(w, h, lines, mons = []) {
  const s = S.newGame(0, 1);
  s.w = w; s.h = h;
  s.floor = Array(w * h).fill(0);
  s.mons = Array(w * h).fill(null);
  s.heroes = []; s.drops = []; s.inv = []; s.parties = [];
  for (const pts of lines) {
    for (let i = 1; i < pts.length; i++) {
      let [x, y] = pts[i - 1];
      const [bx, by] = pts[i];
      for (;;) { s.floor[y * w + x] = 1; if (x === bx && y === by) break; x += Math.sign(bx - x); y += Math.sign(by - y); }
    }
  }
  for (const [k, x, y, r = 1] of mons) { s.mons[y * w + x] = { k, r }; s.dex[k] = { lv: 1, got: 1 }; }
  s.ver++;
  return s;
}
function addHero(s, type, x, y, { mode = 'walk', st = {}, hp = 0.6, boss = false } = {}) {
  const c = y * s.w + x;
  s.heroes.push({ id: s.heroes.length, party: 0, type, boss, hp: Math.round(100 * hp), hpMax: 100, mode, from: c, to: c, t: 0, dur: 4, st, stopUntil: 0, rule: 'straight' });
}
const cell = (s, x, y) => y * s.w + x;
// 8×5 の迷宮：入口 (1,4) から右、上がって左、また右へ上がり魔王の部屋の前 (6,0)
const PATH = [[1, 4], [1, 3], [5, 3], [5, 1], [6, 1], [6, 0]];
function mapFig(make) {
  const id = `mf${Math.random().toString(36).slice(2, 8)}`;
  return { html: `<canvas class="help-map" id="${id}"></canvas>`, mount: (root) => { const cv = root.querySelector(`#${id}`); if (cv) { const { s, o } = make(); render(cv, s, { frac: 0, fx: [], ...o }); } } };
}

// ---- 図 ----
const FIG = {
  cycle: () => `<div class="cycle">
    <div class="cy n1"><b>1</b>${img('ring', ringCanvas())}<span>宣伝する</span><small>冒険者がたくさん来る区切り</small></div>
    <div class="cy n2"><b>2</b><span class="cy-pics">${hero('fighter')}${hero('thief')}${hero('mage')}</span><span>冒険者が来る</span><small>道を通って魔王の部屋へ</small></div>
    <div class="cy n3"><b>3</b><span class="cy-pics">${mon('slime')}${mon('pit')}${mon('ghost')}</span><span>魔物が驚かせる</span><small>目を回して帰る</small></div>
    <div class="cy n4"><b>4</b><span class="cy-pics big">${magic}<em class="fame-ico">評</em></span><span>魔力と評判がたまる</span><small>驚き＝魔力、帰った数＝評判</small></div>
    <div class="cy n5"><b>5</b><span class="cy-pics">${ticket}<span class="gold">★↑</span>${mon('drake')}</span><span>召喚・育てる・組み直す</span><small>強い迷宮にして 2 へ</small></div>
    <i class="cy-a a12">➜</i><i class="cy-a a23">➜</i><i class="cy-a a34">➜</i><i class="cy-a a45">➜</i><i class="cy-a a52">➜</i>
    <div class="cy-mid">${lord()}<p>組むのは1回5分ほど。<br>あとは右下の<b>小窓</b>でちら見</p></div>
  </div>`,
  // 本物の画面の写真に番号（写真は assets/help/screen.png、1440×900 を半分にした物）
  screen: () => {
    const marks = [[50, 4, '上の帯'], [2.5, 12, '目標'], [30, 48, 'マップ'], [2.5, 97, '押すと何が起きるか'], [59, 97, '魔王の一声'], [73.5, 12, '冒険者'], [73.5, 36, '作戦'], [73.5, 51, 'くわしく'], [73.5, 75, '手持ち']];
    return `<div class="shot-fig"><div class="shot-wrap"><img src="assets/help/screen.png" alt="遊んでいる画面" draggable="false">${marks.map(([x, y], i) => `<b class="shot-n" style="left:${x}%;top:${y}%">${i + 1}</b>`).join('')}</div>
      <ol class="shot-legend">${marks.map(([, , name]) => `<li>${name}</li>`).join('')}</ol></div>`;
  },
  floor: () => mapFig(() => {
    const s = miniState(8, 5, [PATH]);
    return { s, o: { route: [S.entryCell(s), ...S.traceHero(s, 'fighter').cells] } };
  }),
  reach: () => mapFig(() => {
    const s = miniState(8, 5, [PATH], [['bat', 3, 2], ['slime', 2, 4], ['candle', 6, 2]]);
    addHero(s, 'fighter', 3, 3);
    const o = {};
    const c = cell(s, 3, 2);
    o.reach = REACH.line.cells.map(([dx, dy]) => [3 + dx, 2 + dy]).filter(([x, y]) => x >= 0 && y >= 0 && x < 8 && y < 5).map(([x, y]) => cell(s, x, y));
    o.sel = c;
    return { s, o };
  }),
  reachShapes: () => `<div class="fig-row">${Object.entries(REACH).map(([id, r]) => `<div class="fig-cell">${reachMini(id)}<b>${r.name}</b><small>${id === 'step' ? '自分のマスだけ' : `${r.cells.length - 1}マス`}</small></div>`).join('')}</div>`,
  step: () => mapFig(() => {
    const s = miniState(8, 5, [PATH], [['pit', 3, 3], ['bucket', 5, 2], ['spin', 6, 1]]);
    addHero(s, 'thief', 3, 3, { st: { stuck: 1e9 } });
    return { s, o: {} };
  }),
  cheer: () => mapFig(() => {
    const s = miniState(8, 5, [PATH], [['imp', 3, 2], ['bat', 2, 2], ['ghost', 4, 2], ['slime', 6, 2]]);
    return { s, o: { reach: REACH.ring.cells.map(([dx, dy]) => cell(s, 3 + dx, 2 + dy)), sel: cell(s, 3, 2) } };
  }),
  heroes: (s) => `<div class="hero-list">${HERO_IDS.map((t) => {
    const H = HEROES[t];
    const open = !s || H.rank <= s.rank;
    return `<div class="hl ${open ? '' : 'locked'}">${hero(t)}<b>${H.name}</b><small>${ROUTES[H.route]}${immuneTag(t)}</small><span class="hl-tags">苦手 ${fam(H.weak)} 平気 ${fam(H.tough)}${H.rank > 1 ? ` <em>評判${H.rank}から</em>` : ''}</span></div>`;
  }).join('')}</div>`,
  dizzy: () => mapFig(() => {
    const s = miniState(8, 5, [PATH], [['ghost', 2, 2], ['rat', 4, 4]]);
    addHero(s, 'mage', 3, 3, { mode: 'dizzy' });
    addHero(s, 'fighter', 5, 2, { hp: 0.35 });
    return { s, o: {} };
  }),
  status: () => `<div class="fig-col">${STATUS_IDS.map((id) => `<div class="fig-line"><i class="pip" style="--c:${STATUS[id].color}"></i>${st(id)}<small>${STATUS[id].text || '好物の魔物が大きく驚かせる'}</small></div>`).join('')}<p class="hint">冒険者の頭の上の色の点が、付いている状態。${STATUS_TICKS / 10}秒で消える。</p></div>`,
  likes: () => `<div class="fig-col">
    <div class="fig-line big">${mon('pit')}<small>付ける</small>${st('stuck')}${arrow}${mon('slime')}<small>好物</small>${st('stuck')}${arrow}<b class="mult">×2</b></div>
    <div class="fig-line big">${hero('fighter')}<small>苦手</small>${fam('obake')}${mon('ghost')}<b class="mult">×2</b><small>平気</small>${fam('puru')}${mon('slime')}<b class="mult low">×½</b></div>
    <p class="hint">先に状態を付ける魔物、後ろに好物の魔物を並べると大きく驚く。</p></div>`,
  combo: () => `<div class="fig-col"><div class="combo-row">${[1, 2, 3, 4, 5, 6].map((n) => `<span class="cb"><b>${Math.round(10 * (100 + COMBO_STEP * (n - 1)) / 100)}</b><small>${n}連鎖</small></span>`).join('<i>›</i>')}</div>
    <p class="hint">${COMBO_GAP / 10}秒のうちに次の驚きが来ると伸びる。1つで +${COMBO_STEP}%（${COMBO_MAX}連鎖まで）。魔物を詰めて置くほど伸びる。</p></div>`,
  forecast: () => `<div class="fig-col"><div class="fc-mock">
      <span class="tab on">次の一団</span><span class="tab">みんなの道</span>
      <div class="fcm-row">${hero('knight')}<span class="fcm-bar ok"><i style="width:100%"></i></span><b>185/150</b><i class="ico-dizzy"></i></div>
      <div class="fcm-row">${hero('monk')}<span class="fcm-bar"><i style="width:55%"></i></span><b>61/110</b><i class="ico-throne"></i></div>
    </div><p class="hint">数字は、いまの組み方を通った時の驚きの見込み／元気。元気を超えると目を回して帰る（<i class="ico-dizzy inl"></i>）。押すとマップに通る道が出る。</p></div>`,
  boss: () => `<div class="fig-col"><div class="fig-line big">${hero('knight', true, 'xl')}<span><b>大物</b>：${BOSS_EVERY}組ごとに1人。元気はふつうの${BOSS_HP}倍</span></div>
    <div class="fig-line">${BOSS_REWARDS.map((k) => `<span class="fig-cell">${mon(k)}<small>評判${MONSTERS[k].tier}</small></span>`).join('')}</div>
    <p class="hint">追い返すと当たり：金の魔物が上の順に仲間になる（それぞれの評判から）。作戦「大物ねらい」が効く。</p></div>`,
  stances: (s) => `<div class="fig-col">${STANCE_IDS.map((id) => `<div class="fig-line"><i class="stance-ico ico-stance-${id}"></i><b>${STANCES[id].name}</b><small>${STANCES[id].text}${STANCES[id].rank ? `（評判${STANCES[id].rank}から）` : ''}</small></div>`).join('')}</div>`,
  shout: () => `<div class="fig-col"><div class="fig-line big">${lord(true)}<span class="shout-mock"><b>魔王の一声</b><span class="sbar"><i></i></span></span></div>
    <p class="hint">冒険者を${SHOUT_FULL}回驚かせるとたまる。押すと中の冒険者みんなが元気の${SHOUT_PCT}%驚く（大物は10%）。マップの右下と小窓で押せる。</p></div>`,
  drops: () => `<div class="fig-col"><div class="fig-line big">${img('drop:bag', dropSprite('bag'), 'xl')}<small>魔力の袋</small>${img('drop:ticket', dropSprite('ticket'), 'xl')}<small>召喚の札（${DROP_TICKET}個に1つ）</small></div>
    <p class="hint">目を回した冒険者の${DROP_EVERY}人めごとに落とす。押すとすぐ入り、一声が少したまる。${DROP_LIFE / 10}秒で袋に入り、あとで入る（なくならない）。</p></div>`,
  gacha: (s) => `<div class="fig-col"><div class="fig-line">${[1, 2, 3].map((r) => `<span class="rar-pill" style="--c:${RARITY[r].color}">${RARITY[r].name} ${RARITY[r].rate}%</span>`).join('')}</div>
    <div class="fig-line">${ticket}<small>札1枚で1回・10枚で10回</small>${magic}<small>魔力 ${s ? gachaPrice(s.bought || 0).toLocaleString('ja-JP') : ''}（10回は1回分おまけ）</small></div>
    <p class="hint">${PITY}回のうちに、まだいない魔物が必ず出る。出る魔物は評判で増える。魔法陣の色が金まで上がると金が出る。</p></div>`,
  rarity: () => `<div class="fig-row">${[['slime', 1], ['ghost', 2], ['drake', 3]].map(([k, r]) => `<div class="hcard rar${r} demo"><span class="hc-img">${mon(k)}</span><small style="color:${RARITY[r].color}">${RARITY[r].name}</small></div>`).join('')}</div>
    <p class="hint">枠の色と角の印（銀はひし形、金は星）。めずらしいほど強く、レベルに要る魔力も多い。</p>`,
  merge: () => `<div class="fig-col"><div class="fig-line big">${[1, 1, 1].map(() => `<span class="demo-card">${mon('rat')}<em>★</em></span>`).join('<b class="plus">+</b>')}${arrow}<span class="demo-card gold">${mon('rat')}<em>★★</em></span></div>
    <p class="hint">同じ魔物・同じ★を手持ちで3つ重ねると、必ず★が1つ上がる（★${STAR_PCT.length}まで）。★2は驚き${STAR_PCT[1] / 100}倍、★3は${STAR_PCT[2] / 100}倍。手持ちの角の「★↑」か「全部重ねる」。</p></div>`,
  level: () => `<div class="fig-col"><div class="fig-line big">${mon('bat')}<span class="lv-mock">Lv 3 ${arrow} Lv 4</span><small>魔力で</small></div>
    <div class="fig-line big"><span class="demo-card">${mon('bat')}<em>★</em></span><small>食べる</small>${arrow}<span class="lv-mock">Lv +${FEED_LV[0]}</span><small>★2なら +${FEED_LV[1]}</small></div>
    <p class="hint">レベルは同じ魔物みんなに効く。1つで驚き +${lvPct(2) - 100}%（Lv${LV_MAX}まで）。「LvNまで」で上げられるだけ上げる。</p></div>`,
  dex: (s) => `<div class="fig-row">${['slime', 'bat', 'pit'].map((k) => `<div class="dex-cell rar${MONSTERS[k].rar}">${mon(k)}<small>${MONSTERS[k].name}</small></div>`).join('')}<div class="dex-cell rar2 locked">${shadow('ghost')}<small>？？？</small><em>召喚で出る</em></div><div class="dex-cell rar3 locked">${shadow('golem')}<small>？？？</small><em>大物・評判1</em></div></div>
    <p class="hint">魔物は全部で42。まだの魔物は影で、どこで仲間になるかが書いてある。</p>`,
  fame: (s) => `<div class="fig-col"><div class="goal-mock"><span class="goal-k">次の節目</span><span><b>評判2「${CHAPTERS[1].title}」</b><small>あと 12（目を回して帰ると +1・大物 +10）</small></span></div>
    <div class="fig-line"><small>評判が上がるたび：</small><span class="tag">一団が大きく</span><span class="tag">置ける魔物 +2</span><span class="tag">新しい魔物</span><span class="tag">札+1</span></div>
    <p class="hint">左上の目標か、上の「評判」を押すと道のり（評判1〜${RANK_MAX}で開く物の一覧）が出る。迷宮は評判${SIZES[1][0]}・${SIZES[2][0]}で広がる。</p></div>`,
  chapters: () => `<div class="fig-col"><div class="fig-line big">${lord(true)}<span class="say-mock">「右下より失礼します！」</span>${clerk(false)}</div>
    <p class="hint">評判が上がるたびに、魔王と番頭のホネの短い場面（全${CHAPTERS.length}話）。道のりで見直せる。評判${RANK_MAX}で「三つ星迷宮」に選ばれて完成。その後も遊べる（新しい物は出ない）。</p></div>`,
  ad: () => `<div class="fig-col"><div class="fig-line big">${img('ring', ringCanvas())}<span class="rate-bars">
      <span><b>宣伝中</b><i style="width:100%"></i></span><span><b>宣伝のあと</b><i style="width:${RATE.open / RATE.ad * 100}%"></i></span><span><b>閉じている間</b><i style="width:${RATE.closed / RATE.ad * 100}%"></i></span></span></div>
    <p class="hint">区切りは ${AD_LENGTHS.join('・')}分。何回でも、魔力なしでやり直せる。最後まで続けると札が1枚。終わると輪が光って小さな音。</p></div>`,
  // 本物の小窓の写真（assets/help/pip.png、268×292）
  pip: () => `<div class="fig-line big"><img class="pip-shot" src="assets/help/pip.png" alt="小窓" draggable="false"><ol class="shot-legend col"><li>迷宮（落とし物は押して拾う）</li><li>宣伝の残り（輪）</li><li>魔力・評判・札</li><li>魔王の一声</li></ol></div>`,
  away: () => `<div class="fig-col"><div class="fig-line big">${clerk(true)}<span class="say-mock">「おかえりなさい。留守の間に…」</span></div>
    <p class="hint">ブラウザを閉じている間も、冒険者はゆっくり（宣伝中の1/10）来たことになる。12時間で止まる。パソコンが眠っていた間も同じ。</p></div>`,
};

// 宣伝の輪（25分）
function ringCanvas() {
  const cv = document.createElement('canvas');
  cv.width = 22; cv.height = 22;
  const g = cv.getContext('2d');
  g.lineWidth = 3; g.strokeStyle = '#3a2e52'; g.beginPath(); g.arc(11, 11, 8, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#ffd23a'; g.beginPath(); g.arc(11, 11, 8, -Math.PI / 2, Math.PI * 0.9); g.stroke();
  return cv;
}

// ---- 項目 ----
export const HELP = [
  { group: 'はじめに', items: [
    { id: 'cycle', title: '遊び方（ひとまわり）', fig: 'cycle', points: ['宣伝 → 冒険者が来る → 驚かせる → 魔力と評判 → 召喚・育てる・組み直す、をくり返す', '冒険者は倒さない。目を回して帰ってもらう', '評判10 で「三つ星迷宮」になって完成'] },
    { id: 'screen', title: '画面の見方', fig: 'screen', points: ['左がマップ、右が冒険者・作戦・くわしく・手持ち', 'マップの下に「押すと何が起きるか」が出る', '迷ったら左上の目標を見る'] },
  ] },
  { group: '迷宮をつくる', items: [
    { id: 'floor', title: '床を敷く・埋める', fig: 'floor', points: ['岩をなぞると床を敷く（床のとなりだけ）', '右クリックでなぞると埋める（最後の1枚分の魔力が戻る）', '道を曲げて長くすると、魔物のそばを長く通る'] },
    { id: 'reach', title: '魔物を置く・届く所', fig: 'reach', points: ['手持ちをマスへドラッグ（押してからマスでも）', '光ったマスが届く所。冒険者がいる間、何度でも驚かせる', '魔物はドラッグで動かす、右クリックで手持ちへ戻す'] },
    { id: 'shapes', title: '届く所の形', fig: 'reachShapes', points: ['形は5つ。手持ちの札の小さな形と同じ', 'まっすぐ・ひろく は遠くまで届く'] },
    { id: 'step', title: '踏ませる魔物', fig: 'step', points: ['落とし穴・水がめ・ぐるぐる床など', '床に置き、上を通った冒険者を驚かせる', '1回の驚きが大きく、状態を付ける物が多い'] },
    { id: 'cheer', title: 'おうえん', fig: 'cheer', points: ['チアこあくま・おばけ合唱団', '届く所にいる仲間の魔物の驚きが上がる（音符が出る）', '重なると足し算'] },
  ] },
  { group: '冒険者', items: [
    { id: 'heroes', title: '冒険者と道の選び方', fig: 'heroes', points: ['種類ごとに道の選び方・苦手・平気がちがう', '道の説明の後ろの印は、付かない状態（その状態にならない）', '評判が上がると新しい冒険者が来る'] },
    { id: 'dizzy', title: '元気と目を回す', fig: 'dizzy', points: ['驚くと元気が減り、同じだけ魔力になる', `元気が0 で星を回して帰る（おまけは元気の${DIZZY_PCT}%）`, '魔王の部屋まで来ても、魔王に驚いて帰る'] },
    { id: 'status', title: '状態', fig: 'status', points: ['魔物が付ける印。頭の上の色の点', 'はまった＝止まる、ねばねば＝遅い、ふらふら＝戻る'] },
    { id: 'likes', title: '好物と苦手', fig: 'likes', points: ['好物の状態の冒険者には驚き2倍', '苦手ななかまは2倍、平気ななかまは半分'] },
    { id: 'combo', title: '連鎖', fig: 'combo', points: ['続けて驚かせると数が伸びる', '魔物を詰めて並べると長く続く'] },
    { id: 'forecast', title: '見込みと道を見る', fig: 'forecast', points: ['右上の冒険者の欄。押すと通る道がマップに出る', '「みんなの道」で、来る冒険者全員の見込み'] },
    { id: 'boss', title: '大物と当たり', fig: 'boss', points: [`${BOSS_EVERY}組ごとに大物（「大物まで N 組」）`, '追い返すと金の魔物が仲間になる'] },
  ] },
  { group: 'その場で触る', items: [
    { id: 'stances', title: '作戦', fig: 'stances', points: ['迷宮全体の作戦。1つ選ぶと、変えるまで続く', '大物の前だけ「大物ねらい」にする手もある'] },
    { id: 'shout', title: '魔王の一声', fig: 'shout', points: ['たまったら押す大技', '小窓からも押せる'] },
    { id: 'drops', title: '落とし物', fig: 'drops', points: ['押して拾う（小窓でも）', '拾わなくてもなくならない'] },
  ] },
  { group: '魔物をふやす・育てる', items: [
    { id: 'gacha', title: '召喚', fig: 'gacha', points: ['札か魔力で魔物を呼ぶ', `魔力の値段は、魔力で召喚するほど少しずつ上がり、${GACHA_CAP.toLocaleString('ja-JP')} で止まる（評判では上がらない）`, '同じ魔物は手持ちに増える（★の材料・食べさせる）'] },
    { id: 'rarity', title: 'めずらしさ（銅・銀・金）', fig: 'rarity', points: ['銅・銀・金の3つ'] },
    { id: 'merge', title: '★を上げる', fig: 'merge', points: ['3つ重ねると必ず1段上がる（運なし）'] },
    { id: 'level', title: 'レベルと食べさせる', fig: 'level', points: ['魔力か、あまりの魔物で上げる', 'くわしくの欄のボタン'] },
    { id: 'dex', title: '図鑑', fig: 'dex', points: ['上の「図鑑」。押すとくわしく出て、レベルも上げられる'] },
  ] },
  { group: '目標', items: [
    { id: 'fame', title: '評判と道のり', fig: 'fame', points: ['目を回して帰った冒険者で上がる（大物は10）', '上がると、新しい魔物・冒険者・作戦が開く'] },
    { id: 'chapters', title: '節目の場面と完成', fig: 'chapters', points: ['評判が上がるたびに短い場面', `評判${RANK_MAX} で完成`] },
  ] },
  { group: '時間と小窓', items: [
    { id: 'ad', title: '宣伝と区切り', fig: 'ad', points: ['宣伝中は冒険者がたくさん来る', '区切りは仕事の区切りにも使える'] },
    { id: 'pip', title: '小窓（右下で見る）', fig: 'pip', points: ['上の「小窓で見る」で、右下に浮く窓が出る', '一声と落とし物は小窓で押せる', 'このタブは裏に置いたまま（閉じると小窓も閉じる）'] },
    { id: 'away', title: '留守の間', fig: 'away', points: ['閉じていても遅く進む（12時間まで）', '戻ると「おかえりなさい」でまとめが出る'] },
  ] },
];

// 図の HTML と、描いた後にすること（小さなマップ）
export function figure(id, s) {
  const f = FIG[id];
  if (!f) return { html: '', mount: () => {} };
  const r = f(s);
  return typeof r === 'string' ? { html: r, mount: () => {} } : r;
}

// 遊び方と用語集の中身を root に作る。sel は選んだ項目の id。
// 左の一覧は1回だけ作り、押したら右の中身と「選んだ」の印だけ変える（一覧は流れない・勝手にスクロールしない。人、12/18）
export function mountHelp(root, s, sel, onSelect) {
  const items = HELP.flatMap((g) => g.items);
  if (!root.querySelector('.help')) {
    root.innerHTML = `<div class="help">
      <nav class="help-nav">${HELP.map((g) => `<p class="help-g">${g.group}</p>${g.items.map((it) => `<button class="help-i" data-id="${it.id}">${it.title}</button>`).join('')}`).join('')}</nav>
      <section class="help-body"></section>
    </div>`;
    for (const b of root.querySelectorAll('.help-i')) b.addEventListener('click', () => onSelect(b.dataset.id));
  }
  const cur = items.find((it) => it.id === sel) || items[0];
  for (const b of root.querySelectorAll('.help-i')) b.classList.toggle('on', b.dataset.id === cur.id);
  const body = root.querySelector('.help-body');
  body.innerHTML = `<h3>${cur.title}</h3><div class="help-fig" id="help-fig"></div><ul class="help-pts">${cur.points.map((p) => `<li>${p}</li>`).join('')}</ul>`;
  body.scrollTop = 0;
  const f = figure(cur.fig, s);
  body.querySelector('#help-fig').innerHTML = f.html;
  f.mount(body);
}
