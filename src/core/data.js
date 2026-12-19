// 決まった数と表。冒険者の動きと驚きは運なし（召喚だけ種つきの乱数）。数はボットで釣り合いを見て直してよい。
// 時間は「刻み」で数える。1刻み = 0.1秒。

export const TICK_MS = 100;
export const TILE = 16;            // 1マス 16ドット
export const MOVE = 4;             // 冒険者が1マス歩く刻み（2.5マス/秒）
export const ENTER_GAP = 5;        // 一団の冒険者が1人ずつ入る間（行列になる）
export const DIZZY_WAIT = 15;      // 目を回して星が回る刻み
export const LEAVE_MOVE = 2;       // 目を回した冒険者が入口へ帰る速さ（1マスの刻み）
export const THRONE_WALK = 6;      // 魔王の部屋へ上がる刻み
export const SCARED_WAIT = 10;     // 魔王に驚いて消えるまで
export const STATUS_TICKS = 80;    // 状態が続く刻み（8秒）
export const STUCK_TICKS = 25;     // はまった冒険者が止まる刻み
export const SPUN_BACK = 2;        // ふらふらの冒険者が戻るマス
export const COMBO_GAP = 25;       // この刻みの内に次の驚きが来ると連鎖が伸びる（2.5秒）
export const COMBO_STEP = 5;       // 連鎖1つで驚き +5%
export const COMBO_MAX = 30;       // 連鎖の上乗せは30まで（×4）

// 来客の気配：1刻みにたまる量。宣伝中を1として、宣伝のあと 1/4、閉じている間 1/10（決めたこと2）
export const RATE = { ad: 20, open: 5, closed: 2 };
export const PARTY_COST = 20 * 120;            // 宣伝中なら 12秒ごとに一団が来る（前の一団を待たない）
export const CLOSED_CAP_MS = 12 * 3600 * 1000; // 閉じている間は12時間で止まる
export const AD_LENGTHS = [15, 25, 50];        // 宣伝の区切り（分）。初めは25分
export const AD_DEFAULT = 25;

// 冒険者の状態（時間で消える印）。好物の状態の冒険者には驚き2倍
export const STATUS = {
  stuck:  { name: 'はまった',   color: '#c08a4a', text: '2.5秒その場で止まる',     not: 'はまらない' },
  sticky: { name: 'ねばねば',   color: '#5fc26b', text: '歩くのが半分の速さになる', not: 'ねばねばにならない' },
  wet:    { name: 'びしょぬれ', color: '#4aa3e0', text: '',                         not: 'びしょぬれにならない' },
  dark:   { name: 'まっくら',   color: '#8a6ae0', text: '',                         not: 'まっくらにならない' },
  spun:   { name: 'ふらふら',   color: '#e0b84a', text: '2マス戻る',               not: 'ふらふらにならない' },
};
export const STATUS_IDS = Object.keys(STATUS);

// 魔物のなかま（冒険者の苦手・平気はなかまで決まる）
export const FAMILY = {
  puru:  { name: 'ぷるぷる', color: '#5fc26b' },
  hane:  { name: 'はね',     color: '#8a6ae0' },
  obake: { name: 'おばけ',   color: '#d8dcf0' },
  hono:  { name: 'ほのお',   color: '#f08a3c' },
  kemo:  { name: 'けもの',   color: '#c08a4a' },
  mono:  { name: 'しかけ',   color: '#e0b84a' },
};

// 届く所（魔物のマスからのずれ）。踏む = 自分のマスだけ（床に置く）
const cross = (r) => { const o = [[0, 0]]; for (let k = 1; k <= r; k++) o.push([k, 0], [-k, 0], [0, k], [0, -k]); return o; };
const square = (r) => { const o = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) o.push([x, y]); return o; };
const diamond = (r) => square(r).filter(([x, y]) => Math.abs(x) + Math.abs(y) <= r);
export const REACH = {
  step: { name: '踏む',     cells: [[0, 0]] },
  near: { name: 'となり',   cells: cross(1) },
  ring: { name: 'まわり',   cells: square(1) },
  line: { name: 'まっすぐ', cells: cross(2) },
  wide: { name: 'ひろく',   cells: diamond(2) },
};

// めずらしさ：1 銅・2 銀・3 金（段の★とは別）
export const RARITY = {
  1: { name: '銅', color: '#c98a5a', rate: 60, lvMul: 100 },
  2: { name: '銀', color: '#c8d4e8', rate: 30, lvMul: 150 },
  3: { name: '金', color: '#ffd23a', rate: 10, lvMul: 250 },
};

// 魔物。pow は ★1・Lv1 の1回の驚き、every は同じ冒険者をまた驚かせるまでの刻み。
// applies は冒険者に付ける状態、likes は好物の状態（驚き2倍）。tier はその評判から召喚に出る。boss は大物の当たりだけ。
// cheer は「おうえん」：届く所にいる仲間の魔物の驚きを +cheer%（重なると足す）
export const MONSTERS = {
  // 評判1
  slime:   { name: 'スライム',     fam: 'puru',  rar: 1, reach: 'near', pow: 3,  every: 8,  applies: 'sticky', likes: ['stuck'],           tier: 1 },
  bat:     { name: 'コウモリ',     fam: 'hane',  rar: 1, reach: 'line', pow: 3,  every: 12, applies: 'dark',   likes: [],                  tier: 1 },
  pit:     { name: '落とし穴',     fam: 'mono',  rar: 1, reach: 'step', pow: 6,  every: 20, applies: 'stuck',  likes: [],                  tier: 1 },
  bucket:  { name: '水がめ',       fam: 'mono',  rar: 1, reach: 'step', pow: 4,  every: 16, applies: 'wet',    likes: [],                  tier: 1 },
  shroom:  { name: 'おばけきのこ', fam: 'kemo',  rar: 1, reach: 'ring', pow: 2,  every: 10, applies: null,     likes: ['wet'],             tier: 1 },
  rat:     { name: 'ねずみ',       fam: 'kemo',  rar: 1, reach: 'near', pow: 2,  every: 6,  applies: null,     likes: ['dark'],            tier: 1 },
  spin:    { name: 'ぐるぐる床',   fam: 'mono',  rar: 1, reach: 'step', pow: 4,  every: 20, applies: 'spun',   likes: ['wet'],             tier: 1 },
  candle:  { name: 'ろうそく',     fam: 'hono',  rar: 1, reach: 'near', pow: 3,  every: 10, applies: null,     likes: ['sticky'],          tier: 1 },
  ghost:   { name: 'おばけ',       fam: 'obake', rar: 2, reach: 'wide', pow: 3,  every: 14, applies: null,     likes: ['dark', 'spun'],    tier: 1 },
  wisp:    { name: 'ひとだま',     fam: 'hono',  rar: 2, reach: 'line', pow: 4,  every: 10, applies: null,     likes: ['sticky', 'stuck'], tier: 1 },
  jackbox: { name: 'びっくり箱',   fam: 'mono',  rar: 2, reach: 'step', pow: 12, every: 30, applies: null,     likes: ['dark', 'spun'],    tier: 1 },
  drake:   { name: 'ドラゴンの子', fam: 'hono',  rar: 3, reach: 'ring', pow: 6,  every: 12, applies: null,     likes: ['sticky'],          tier: 1 },
  // 評判2
  goo:     { name: 'ねばねば床',   fam: 'puru',  rar: 1, reach: 'step', pow: 3,  every: 10, applies: 'sticky', likes: [],                  tier: 2 },
  crow:    { name: 'カラス',       fam: 'hane',  rar: 1, reach: 'line', pow: 3,  every: 10, applies: null,     likes: ['stuck'],           tier: 2 },
  bones:   { name: 'がいこつ',     fam: 'obake', rar: 1, reach: 'near', pow: 4,  every: 12, applies: null,     likes: ['dark'],            tier: 2 },
  frog:    { name: 'カエル',       fam: 'kemo',  rar: 1, reach: 'near', pow: 3,  every: 10, applies: 'wet',    likes: ['sticky'],          tier: 2 },
  icicle:  { name: 'つらら',       fam: 'mono',  rar: 2, reach: 'step', pow: 8,  every: 24, applies: 'stuck',  likes: ['wet'],             tier: 2 },
  lamp:    { name: 'まほうランプ', fam: 'hono',  rar: 2, reach: 'wide', pow: 3,  every: 12, applies: 'spun',   likes: ['dark'],            tier: 2 },
  // 評判3
  puddle:  { name: 'みずたまり',   fam: 'puru',  rar: 1, reach: 'step', pow: 3,  every: 8,  applies: 'wet',    likes: [],                  tier: 3 },
  snail:   { name: 'でんでん',     fam: 'puru',  rar: 1, reach: 'near', pow: 2,  every: 6,  applies: 'sticky', likes: [],                  tier: 3 },
  imp:     { name: 'チアこあくま', fam: 'hane',  rar: 2, reach: 'ring', pow: 1,  every: 10, applies: null,     likes: [],                  tier: 3, cheer: 25 },
  flytrap: { name: 'ぱっくん花',   fam: 'kemo',  rar: 2, reach: 'step', pow: 9,  every: 24, applies: 'stuck',  likes: ['wet'],             tier: 3 },
  // 評判4
  owl:     { name: 'フクロウ',     fam: 'hane',  rar: 1, reach: 'line', pow: 3,  every: 9,  applies: null,     likes: ['dark'],            tier: 4 },
  wolf:    { name: 'こおおかみ',   fam: 'kemo',  rar: 1, reach: 'near', pow: 5,  every: 10, applies: null,     likes: ['stuck'],           tier: 4 },
  pumpkin: { name: 'かぼちゃ',     fam: 'obake', rar: 2, reach: 'ring', pow: 4,  every: 12, applies: 'dark',   likes: ['spun'],            tier: 4 },
  mimic:   { name: 'ミミック',     fam: 'mono',  rar: 3, reach: 'step', pow: 16, every: 28, applies: null,     likes: ['stuck', 'dark'],   tier: 4 },
  // 評判5
  shade:   { name: 'かげだまり',   fam: 'obake', rar: 1, reach: 'step', pow: 5,  every: 14, applies: 'dark',   likes: [],                  tier: 5 },
  mole:    { name: 'もぐら',       fam: 'kemo',  rar: 1, reach: 'near', pow: 4,  every: 8,  applies: null,     likes: ['sticky'],          tier: 5 },
  jelly:   { name: 'ふわクラゲ',   fam: 'puru',  rar: 2, reach: 'wide', pow: 3,  every: 10, applies: 'spun',   likes: ['wet'],             tier: 5 },

  // 評判6
  witch:   { name: '見習い魔女',   fam: 'hono',  rar: 3, reach: 'line', pow: 7,  every: 12, applies: null,     likes: ['dark', 'sticky'],  tier: 6 },
  gargoyle:{ name: 'ガーゴイル',   fam: 'mono',  rar: 1, reach: 'line', pow: 6,  every: 14, applies: 'stuck',  likes: ['spun'],            tier: 6 },
  cushion: { name: 'ぶーぶー床',   fam: 'mono',  rar: 2, reach: 'step', pow: 11, every: 20, applies: 'spun',   likes: ['sticky'],          tier: 6 },

  // 評判7
  cloud:   { name: 'かみなり雲',   fam: 'hane',  rar: 1, reach: 'wide', pow: 4,  every: 10, applies: 'wet',    likes: ['wet'],             tier: 7 },
  hotfloor:{ name: 'あちち床',     fam: 'hono',  rar: 2, reach: 'step', pow: 12, every: 18, applies: null,     likes: ['wet', 'stuck'],    tier: 7 },
  // 評判8・9
  choir:   { name: 'おばけ合唱団', fam: 'obake', rar: 3, reach: 'wide', pow: 2,  every: 12, applies: null,     likes: [],                  tier: 8, cheer: 40 },
  yeti:    { name: 'ゆきんこ',     fam: 'kemo',  rar: 3, reach: 'ring', pow: 8,  every: 14, applies: 'sticky', likes: ['wet'],             tier: 9 },
  // 大物の当たり（金）。boss の順に、その評判（tier）になってから大物を追い返すと仲間になる
  golem:   { name: 'ゴーレム',     fam: 'mono',  rar: 3, reach: 'ring', pow: 8,  every: 14, applies: 'stuck',  likes: ['spun'],            boss: 1, tier: 1 },
  vampire: { name: 'きゅうけつき', fam: 'obake', rar: 3, reach: 'wide', pow: 5,  every: 10, applies: 'dark',   likes: ['stuck', 'sticky'], boss: 2, tier: 3 },
  kingslime:{ name: 'キングスライム', fam: 'puru', rar: 3, reach: 'ring', pow: 9, every: 8,  applies: 'sticky', likes: ['stuck'],           boss: 3, tier: 4 },
  octo:    { name: '大だこ',       fam: 'kemo',  rar: 3, reach: 'wide', pow: 7,  every: 10, applies: 'dark',   likes: ['wet'],             boss: 4, tier: 6 },
  lich:    { name: 'リッチ',       fam: 'obake', rar: 3, reach: 'line', pow: 12, every: 12, applies: 'spun',   likes: ['dark'],            boss: 5, tier: 8 },
  dragon:  { name: '大ドラゴン',   fam: 'hono',  rar: 3, reach: 'wide', pow: 14, every: 12, applies: null,     likes: ['sticky', 'stuck', 'wet'], boss: 6, tier: 9 },
};
export const MONSTER_IDS = Object.keys(MONSTERS);
export const BOSS_REWARDS = MONSTER_IDS.filter((k) => MONSTERS[k].boss).sort((a, b) => MONSTERS[a].boss - MONSTERS[b].boss);
export const DEX_SIZE = 42; // 図鑑の数

export const MAX_RANK = 3;    // 段（★）
export const MERGE_COUNT = 3; // 同じ物（同じ段）を3つ重ねると必ず1段上がる
export const STAR_PCT = [100, 200, 350];
export const LV_MAX = 30;
export const FEED_LV = [1, 3, 9]; // あまりを食べさせると上がるレベル（★1・★2・★3）
export const lvPct = (lv) => 100 + 20 * (lv - 1);
export function lvCost(k, lv) {
  return Math.round((300 * RARITY[MONSTERS[k].rar].lvMul / 100) * 1.5 ** (lv - 1));
}

// 冒険者。route は分かれ道の選び方（運なし）。weak は苦手（驚き2倍）、tough は平気（半分）のなかま。
// immune は付かない状態。rank はその評判から来る
export const HEROES = {
  fighter: { name: '剣士',     hp: 120, route: 'straight', weak: 'obake', tough: 'puru',  immune: [],         rank: 1 },
  thief:   { name: '盗賊',     hp: 80,  route: 'explore',  weak: 'hane',  tough: 'mono',  immune: [],         rank: 1 },
  mage:    { name: '魔法使い', hp: 70,  route: 'monster',  weak: 'kemo',  tough: 'hono',  immune: [],         rank: 1 },
  priest:  { name: '僧侶',     hp: 95,  route: 'follow',   weak: 'mono',  tough: 'obake', immune: [],         rank: 1 },
  knight:  { name: '騎士',     hp: 150, route: 'straight', weak: 'hono',  tough: 'hane',  immune: ['spun'],   rank: 3 },
  monk:    { name: '武闘家',   hp: 110, route: 'avoid',    weak: 'puru',  tough: 'kemo',  immune: ['stuck'],  rank: 5 },
  hunter:  { name: '狩人',     hp: 100, route: 'monster',  weak: 'obake', tough: 'mono',  immune: ['dark'],   rank: 7 },
  brave:   { name: '勇者',     hp: 160, route: 'straight', weak: 'hane',  tough: 'hono',  immune: ['sticky'], rank: 8 },
};
export const HERO_IDS = Object.keys(HEROES);

export const ROUTES = {
  straight: 'いちばん近い道で魔王の部屋へ',
  explore:  'まだ歩いていない道を、遠い方から寄り道する（行き止まりは戻る）',
  monster:  'まだ会っていない魔物のそばへ寄る',
  follow:   '前の仲間と同じ選び方をする',
  avoid:    'まだ歩いていない道のうち、魔物の届く数がいちばん少ない方へ',
};

// 作戦：変えるまで続く。どれか1つ
export const STANCES = {
  hide:     { name: '物かげから', text: '魔物ごとに、冒険者への最初の驚きが3倍' },
  together: { name: 'たたみかけ', text: '連鎖1つの上乗せが +10%（ふだん +5%）' },
  lord:     { name: '魔王の出番', text: '魔王の部屋の驚きが5倍、魔王の一声が2倍の速さでたまる' },
  boss:     { name: '大物ねらい', text: '大物への驚きが3倍（ふつうの冒険者には半分）', rank: 3 },
  slow:     { name: 'じっくり',   text: '状態が2倍長く続き、好物の上乗せが2倍（好物1つで3倍、ふだん2倍）', rank: 6 },
};
export const STANCE_IDS = Object.keys(STANCES);
export const stanceOpen = (id, rank) => (STANCES[id].rank || 1) <= rank;

export const THRONE_PCT = 10;      // 魔王の部屋に着いた冒険者の驚き（元気の%）
export const SHOUT_FULL = 400;     // 魔王の一声がたまる驚きの回数
export const SHOUT_PCT = 30;       // 一声で、中の冒険者みんなが元気の30%分驚く（大物は10%）
export const BOSS_EVERY = 10;      // 10組ごとに大物（予告する）
export const BOSS_HP = 3;          // 大物の元気は、ふつうの3倍（評判で上がる。追い返した数では上げない）。1.0 は6倍（冒険者の元気を上げたので下げた）
export const DIZZY_PCT = 50;       // 目を回したおまけは元気の半分（大物は元気と同じ）
export const BOSS_DIZZY_PCT = 100;

// 落とし物：目を回した冒険者の何人めごとに落とすか。5つめごとに召喚の札、ほかは魔力の袋
export const DROP_EVERY = 6;
export const DROP_TICKET = 50;     // 50個めごとの落とし物は召喚の札
export const DROP_LIFE = 300;      // 30秒で消えて、袋（タブに戻ると入る）へ
export const DROP_BAG = 5;         // 魔力の袋は冒険者の元気の5倍
export const PICK_SHOUT = 20;      // 拾うと、一声が少したまる

// 評判：目を回した冒険者の数（大物は10）。上がると一団が大きく、冒険者が強くなり、召喚に出る魔物が増える
export const FAME_STEPS = [0, 30, 500, 3000, 10000, 25000, 50000, 90000, 150000, 200000];
export const RANK_MAX = FAME_STEPS.length;
export const partySize = (rank) => Math.min(12, 3 + rank);
export const placeCap = (rank) => 6 + 2 * rank; // 置ける魔物の数
// 冒険者の元気（評判1を100とした%）。固めて足止めする組み方に合わせて、ボット（tools/bot.mjs）と人の記録で決めた。
// 12/19 人「冒険者と火力の数字が離れて見栄えが悪い。数字を上げるだけでよい」。1.0 は評判で 1.6倍ずつ（評判5で 655）
export const HP_PCT = [100, 250, 750, 1750, 3500, 6000, 8700, 11500, 15000, 19500];
export const hpPct = (rank) => HP_PCT[Math.max(1, Math.min(rank, HP_PCT.length)) - 1];
// 節目：評判が上がるたびの短い場面。話すのは魔王（lord）と番頭のホネ（clerk）。
// 開く物（魔物・冒険者・作戦・広さ・置ける数）は表から数えて道のりに出す
export const CHAPTERS = [
  { title: '開園', lines: [
    ['clerk', '魔王さま。先代さまから継いだこの迷宮、冒険者がひとりも来ませぬ'],
    ['lord', 'こわがられてるのかな……。そうだ、驚かせて楽しんでもらう「アトラクション」にしよう！'],
    ['clerk', '目を回して帰った冒険者は、口コミを広めてくれましょう。評判が上がれば、仲間も増えますぞ'],
  ] },
  { title: 'はじめての口コミ', lines: [
    ['clerk', '「目が回って最高だった」と、酒場で口コミが立っておりますぞ！'],
    ['lord', 'やった！ 新しい魔物も呼べるようになったね'],
  ] },
  { title: '行列のできる迷宮', lines: [
    ['clerk', '入口に行列が……。よろいの騎士さままで並んでおります'],
    ['lord', '騎士はふらふらにならないみたい。組み方を考えなきゃ'],
    ['clerk', '大物の前だけ「大物ねらい」に切りかえる手もございます'],
  ] },
  { title: '増築', lines: [
    ['clerk', 'お客が増えましたので、迷宮を広げておきました'],
    ['lord', '床を敷けるところが増えた！ もっと長い道にしよう'],
  ] },
  { title: '迷宮ガイドにのる', lines: [
    ['clerk', '「大陸の迷宮ガイド」に載りました。武闘家どのが読んで来られるそうで'],
    ['lord', '武闘家は、魔物の少ない道を選ぶんだって。分かれ道に気をつけよう'],
  ] },
  { title: '遠足の名所', lines: [
    ['clerk', '村の学校から、遠足に来たいとお手紙が'],
    ['lord', 'こわすぎないように……でも、ちゃんと目は回してもらうよ！'],
    ['clerk', '「じっくり」作戦なら、状態を長く残せますぞ'],
  ] },
  { title: '大増築', lines: [
    ['clerk', 'もう一度広げましょう。森の狩人どのも並んでおります'],
    ['lord', '狩人は暗いのが平気なんだ。まっくらに頼りすぎないようにしよう'],
  ] },
  { title: '勇者さま、来園', lines: [
    ['clerk', 'た、たいへんです！ 本物の勇者さまが、お休みの日に遊びに来られると！'],
    ['lord', 'き、緊張する……。右下より失礼します！'],
  ] },
  { title: '三つ星の候補', lines: [
    ['clerk', '冒険者ギルドの調べ役が来ております。三つ星迷宮の候補だとか'],
    ['lord', 'あとひと息。いちばんの組み方を見せよう'],
  ] },
  { title: '一人前の魔王', lines: [
    ['clerk', '魔王さま！ この迷宮が「三つ星迷宮」に選ばれましたぞ！'],
    ['lord', 'みんなのおかげだよ。魔物のみんなも、ホネも、ありがとう'],
    ['clerk', '先代さまも、きっとお喜びです。これで一人前の魔王さまですな'],
    ['lord', 'これからも、右下より失礼します！'],
  ] },
];

// 広さ：評判で広がる（入口は左下、魔王の部屋は右上のまま）
export const SIZES = [[1, 16, 12], [4, 18, 14], [7, 20, 16]];

// 召喚
// 魔力の召喚は、魔力で召喚した回数で値段が上がり、GACHA_CAP で止まる。評判では上がらない
// （12/19 人「評判が上がる前に引かないと損な感じが嫌」）。10回は1回分おまけ（いまの値段の9回分）
export const GACHA_PRICE = 45000;
export const GACHA_GROW = 1.02;    // 1回ごとに 2% 上がる
export const GACHA_CAP = 5000000;
export const gachaPrice = (bought, ten = false) => {
  const one = Math.min(GACHA_CAP, Math.round((GACHA_PRICE * GACHA_GROW ** bought) / 100) * 100);
  return ten ? one * 9 : one;
};
export const PITY = 10;            // 10回で、まだいない魔物が必ず1つ
export const START_MAGIC = 1000;
export const START_TICKETS = 5;

// 床を敷く魔力（敷いた数で上がる）。埋めると、いちばん最後の1枚分が戻る
export function digCost(floors) {
  return Math.round(20 * 1.06 ** Math.max(0, floors - 30));
}
