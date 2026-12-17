# 状況

新しい会話でも、ここと docs/decisions.md・docs/plan.md・docs/design.md から続けられるようにする。時刻は日本時間。

## 今（12/18）

- **1.0.0 で完成（12/18 08:18）**。遊ぶ：https://stm28355-ux.github.io/meikyu-kaien/ （Chrome・Edge のパソコン）
- ふり返り：docs/retrospective.md（手順 68〜74）
- ③ は2回（12/18、途中まで）。1回目の感想6つを 0.6.0、2回目の2つ（付かない状態は説明の後ろ・用語集の自動スクロール）を 1.0.0
- 中身：魔物42（踏ませる魔物12・大物の当たり6）・冒険者8・作戦5・節目の場面10・遊び方と用語集（7分類26項目）・評判10 で完成
- 決まりは docs/design.md、決めたことは docs/decisions.md、下請けの確かめは docs/review-0.5.1.md

## 次

- 遊んだ人の感想を待つ

## 道具

- `npm test`：心臓部と見せる物のテスト（29個）
- `node tools/serve.mjs [port]`：確かめ用のサーバー（/meikyu-kaien/... の形でも開ける）
- `node tools/game-check.mjs --browser chrome|edge [--hide 秒] [--shots <dir>]`：画面ありのブラウザでゲームの小窓を確かめる（窓が画面に出る）
- `node tools/bot.mjs --days 14 [--trace]`：1日の遊び方を早送り
- `node tools/pip-probe.mjs ...`：小窓の調査（lab/）を測る
- `?test`：時間を進める・閉じて3時間／13時間・速さ・魔力・札・評判・一声（記録は別に保存）

## 人の確かめ（3か所）

| # | いつ | 見る物 | 状況 |
|---|---|---|---|
| ① | 12/16 19:45 | 未決事項18個 | 済（全部推し） |
| — | 12/16 21:41 | 小窓の調査（人の指示で足した） | 済 |
| ② | 12/17 | 試作の手触り（組む・小窓で見る・号令・宣伝）と絵の見本 | 済（絵は A。手触りから作り直しの案 → 全部推し、罠は魔物に） |
| ②' | 12/17 | 作り直した試作（0.3.0）の手触り | 済（この方向で。感想5つ → 0.3.1 と工程4） |
| ③ | 12/18 | 最後の確かめ（2回、途中まで） | 済（感想6つ → 0.6.0、2つ → 1.0.0） |

## 正の文書

- 企画まとめ：https://claude.ai/artifact/SeRMia7Urio715yJa6GN61
- 構想メモ（経緯と好み）：https://claude.ai/artifact/K5BSh7kCmJnEj1uvr8vd4i
- 手順：familiar-feint/docs/retrospective.md（手順 61〜67、前の回の手順へのつながりもここ）

## 量

- 期限 12/20（日）22:00
