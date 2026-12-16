// 決まった数と表（運なし）。数はボットで釣り合いを見て直してよい。
// 時間は「刻み」で数える。1刻み = 0.1秒。

export const TICK_MS = 100;
export const MOVE = 12;          // 部屋から部屋へ歩く刻み（1.2秒）
export const FALL = 6;           // 落とし穴で下の部屋へ落ちる刻み
export const ENTER_GAP = 15;     // 一団の勇者が1人ずつ入る間（1.5秒）
export const DIZZY_WAIT = 18;    // 目を回して星が回る刻み
export const LEAVE_MOVE = 6;     // 目を回した勇者が帰る速さ（部屋1つの刻み）
export const THRONE_WAIT = 12;   // 魔王の部屋で驚く刻み

// 来客の気配：1刻みにたまる量。宣伝中を1として、宣伝のあと 1/4、閉じている間 1/10（決めたこと2）
export const RATE = { ad: 20, open: 5, closed: 2 };
export const PARTY_COST = 20 * 300;            // 宣伝中なら 30秒で次の一団の気配がたまる
export const CLOSED_CAP_MS = 12 * 3600 * 1000; // 閉じている間は12時間で止まる
export const AD_LENGTHS = [15, 25, 50];        // 宣伝の区切り（分）。初めは25分
export const AD_DEFAULT = 25;

// 勇者の状態（連鎖でつなぐ物）
export const STATUS = {
  fall:   { name: '落ちた',     color: '#8a6a4a' },
  sticky: { name: 'ねばねば',   color: '#5fc26b' },
  dark:   { name: 'まっくら',   color: '#5a4a8a' },
  wet:    { name: 'びしょぬれ', color: '#4aa3e0' },
  spun:   { name: 'ふらふら',   color: '#e0b84a' },
};

// 魔物と罠。base は段 1・2・3 の驚き。applies は勇者に付ける状態、likes は連鎖になる状態
export const PIECES = {
  // 魔物
  slime:  { name: 'スライム',   kind: 'monster', base: [2, 4, 7],  applies: 'sticky', likes: ['fall'],          price: 60, color: '#5fc26b' },
  wisp:   { name: 'ひとだま',   kind: 'monster', base: [3, 6, 10], applies: null,     likes: ['sticky', 'wet'], price: 90, color: '#f08a3c' },
  bat:    { name: 'コウモリ',   kind: 'monster', base: [2, 4, 7],  applies: 'dark',   likes: [],                price: 60, color: '#7a5ac0' },
  ghost:  { name: 'おばけ',     kind: 'monster', base: [3, 6, 10], applies: null,     likes: ['dark', 'spun'],  price: 90, color: '#d8dcf0' },
  // 罠
  pit:    { name: '落とし穴',   kind: 'trap', base: [1, 2, 4],  applies: 'fall',  likes: [],              price: 45, color: '#8a6a4a', drop: true },
  bucket: { name: '水がめ',     kind: 'trap', base: [1, 2, 4],  applies: 'wet',   likes: [],              price: 45, color: '#4aa3e0' },
  spin:   { name: 'ぐるぐる床', kind: 'trap', base: [2, 4, 7],  applies: 'spun',  likes: ['wet', 'fall'], price: 75, color: '#e0b84a' },
  box:    { name: 'びっくり箱', kind: 'trap', base: [3, 6, 10], applies: null,    likes: ['dark', 'spun'],price: 90, color: '#e05a8a' },
};
export const PIECE_IDS = Object.keys(PIECES);
// はじめから呼べる物。ほかは大物を追い返すと、この順に仲間になる（運なし）
export const START_PIECES = ['slime', 'bat', 'pit', 'bucket'];
export const UNLOCK_ORDER = ['ghost', 'wisp', 'spin', 'box'];
export const START_MAGIC = 60;
export const MAX_RANK = 3;
export const MERGE_COUNT = 3; // 同じ物を3つ重ねると必ず1段上がる（決めたこと11）

// 勇者。route は分かれ道の選び方（運なし）。weak は苦手（驚き2倍）、tough は平気（半分）
export const HEROES = {
  fighter: { name: '剣士',     hp: 12, route: 'straight', weak: ['ghost', 'box'],   tough: ['slime'],  color: '#e04848' },
  thief:   { name: '盗賊',     hp: 8,  route: 'explore',  weak: ['slime', 'bat'],   tough: ['pit', 'box'], color: '#4a9a5a' },
  mage:    { name: '魔法使い', hp: 7,  route: 'monster',  weak: ['bucket', 'spin'], tough: ['wisp'],   color: '#4a6ae0' },
  priest:  { name: '僧侶',     hp: 10, route: 'follow',   weak: ['wisp', 'pit'],    tough: ['ghost'],  color: '#e8e0c0' },
};
export const HERO_IDS = Object.keys(HEROES);

export const ROUTES = {
  straight: 'いちばん近い道で魔王の部屋へ',
  explore:  'まだ入っていない部屋を、遠い方から寄り道する',
  monster:  'まだ会っていない魔物のいる部屋へ寄る',
  follow:   '前の仲間と同じ選び方をする',
};

// 号令：次の一団の間だけ効く作戦
export const COMMANDS = {
  hide:     { name: '隠れて待て',       text: '勇者ごとに、最初の驚きが2倍' },
  together: { name: '一斉におどかせ',   text: '連鎖で増える驚きが2倍' },
  lord:     { name: '魔王さまの出番',   text: '魔王の部屋に着いた勇者の驚きが5倍' },
};
export const COMMAND_IDS = Object.keys(COMMANDS);

export const THRONE_SURPRISE = 2;  // 魔王の部屋に着いた勇者の驚き
export const CHAIN_STEP = 50;      // 連鎖1つで驚き +50%
export const BOSS_EVERY = 10;      // 10組ごとに大物（予告する）
export const BOSS_HP = 4;          // 大物の元気は、ふつうの勇者の (4 + 追い返した大物の数) 倍
export const BOSS_BONUS = 3;       // 大物を追い返したおまけは、元気の3倍

// 部屋を掘る魔力（掘った数で上がる）
export function digCost(rooms) {
  const k = Math.max(0, rooms - 8);
  return 80 + k * 60 + k * k * 10;
}
