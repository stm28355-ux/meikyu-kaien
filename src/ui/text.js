// 言葉をそろえる所（用語集の中身は help.js）。数は表から作る（書き写すと食い違う）
import { HEROES, ROUTES, STATUS } from '../core/data.js';

// 冒険者の呼び方：名前（付かない状態）。道の説明はその後ろ。どこでもこの書き方にそろえる
export const heroLabel = (type) => {
  const h = HEROES[type];
  return h.immune.length ? `${h.name}（${h.immune.map((x) => STATUS[x].not).join('・')}）` : h.name;
};
export const heroLine = (type, rule = HEROES[type].route) => `${heroLabel(type)}：${ROUTES[rule]}`;
