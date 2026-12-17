// 言葉をそろえる所（用語集の中身は help.js）。数は表から作る（書き写すと食い違う）
import { HEROES, ROUTES, STATUS } from '../core/data.js';

// 冒険者の書き方（人、12/18）：名前は単独。付かない状態は道の説明の後ろ。
// 道の説明にも（　）があるので、付かない状態は括弧にせず、文なら「。ふらふらにならない」、画面では印つきの札にする
export const immuneText = (type) => HEROES[type].immune.map((x) => STATUS[x].not).join('・');
export const immuneTag = (type) => HEROES[type].immune.map((x) => `<span class="imm-tag" style="--c:${STATUS[x].color}"><i></i>${STATUS[x].not}</span>`).join('');
export const heroLine = (type, route = ROUTES[HEROES[type].route]) => {
  const imm = immuneText(type);
  return `${HEROES[type].name}：${route}${imm ? `。${imm}` : ''}`;
};
