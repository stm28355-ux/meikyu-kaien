# 迷宮開園～右下より失礼します～

新米の魔王が、可愛い魔物たちとアトラクションのようなダンジョンを作るブラウザのゲーム。
勇者は倒しません。床を敷いて道を作り、魔物で驚かせ、目を回させて帰らせます。

- 組むのはタブで1回5分ほど。あとはブラウザの右下に浮く小窓で、勇者が目を回して帰るのをちら見します
- パソコンの Chrome と Edge 向け（浮く小窓は Document Picture-in-Picture）

遊ぶ：https://stm28355-ux.github.io/meikyu-kaien/

## 今の状況

作り直した試作（0.3.0）。マスの迷宮を組む・魔物を召喚して置く・宣伝・小窓で見る・魔王の一声・落とし物・評判が遊べます。魔物は20（図鑑の枠は42）、数は仮です。

- 小窓の調査ページ：https://stm28355-ux.github.io/meikyu-kaien/lab/
- 試しの形：URL の最後に `?test` を付けると、時間を進める・閉じて3時間／13時間・速さ ×10／×60・魔力・札・評判のボタンが出ます（記録はふだんと別）

## 文書

- `docs/plan.md`：企画
- `docs/design.md`：心臓部の決まり（時間・迷宮・道・驚き・召喚・評判）
- `docs/decisions.md`：決めたこと（理由つき）
- `docs/status.md`：今の状況

## 確かめ

- `npm test`
- `node tools/game-check.mjs --browser chrome|edge`（画面ありのブラウザで小窓を確かめる）
- `node tools/bot.mjs --days 14`（1日の遊び方を早送り）
