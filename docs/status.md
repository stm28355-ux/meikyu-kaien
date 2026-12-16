# 状況

新しい会話でも、ここと docs/decisions.md・docs/plan.md から続けられるようにする。時刻は日本時間。

## 今（12/16 20:35）

- **一旦止まっている。** 人の指示「PiP の調査をして、できることを確かめてから正式に作る」の途中
- 小窓の調査ページ `lab/` を作り、GitHub Pages に出した：https://stm28355-ux.github.io/meikyu-kaien/lab/
- 自動で測れる物は Chrome・Edge 159 で済み（`node tools/pip-probe.mjs --browser chrome|edge`）。結果は docs/plan.md の「小窓で分かったこと」
- ゲームのコードはまだない

## 次

1. 人が調査ページで「人に見てほしい」項目を試し、「結果をコピー」で貼る（ブラウザごと）
2. 結果を docs/plan.md に足し、企画とずれる所があれば人に聞く
3. 工程2 心臓部（小窓を開く・状態の共有・時刻の差でまとめて計算・ボット・テスト）

## 道具

- `node tools/serve.mjs [port]`：確かめ用のサーバー（/meikyu-kaien/... の形でも開ける）
- `node tools/pip-probe.mjs --browser chrome|edge --out <json> [--only sizes,resize,reopen,input,cpu,hidden,close,install,storage] [--hide 秒] [--nomin] [--dsf 1.5] [--shots <dir>] [--url <URL>]`：画面ありのブラウザで小窓を測る（窓が画面に出る）
- `tools/cdp.mjs`：ブラウザを DevTools の通信で動かす小さな道具

## 人の確かめ（3か所）

| # | いつ | 見る物 | 状況 |
|---|---|---|---|
| ① | 12/16 19:45 | 未決事項18個 | 済（全部推し） |
| ② | 工程3 の後 | 試作の手触り（組む・小窓で見る・号令・宣伝）と絵の見本 | まだ |
| ③ | 1.0.0 の前 | 最後の確かめ | まだ |

## 正の文書

- 企画まとめ：https://claude.ai/artifact/SeRMia7Urio715yJa6GN61
- 構想メモ（経緯と好み）：https://claude.ai/artifact/K5BSh7kCmJnEj1uvr8vd4i
- 手順：familiar-feint/docs/retrospective.md（手順 61〜67、前の回の手順へのつながりもここ）

## 量

- 期限 12/20（日）22:00
