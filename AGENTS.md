# AGENTS.md

Claude 以外の AI（Codex・ChatGPT など）のためのルールの入口です。ルールの本体は `CLAUDE.md` にあり、AI の種類にかかわらず当てはまります。作業の前に `CLAUDE.md` と `README.md` を読んでください。

## とくに大事なこと

- CDN・外部ライブラリ・ビルドは使わない。
- GeoDrill・StudyDesk の記録（`geoDrillState_v1`・`wordCardsV1`・`thinkTraceSharedGrade` など）は読むだけ。書きかえない。
- LinkChain の保存キー `linkChainV1` と問題の id の形は変えない。
- 自分でまちがえた問題は最初5問後、再度まちがえたら20問後を目安に復習し、直近20問の復習は最大3問。未復習の記録は消さない。
- 通常出題では同じ教科の問題を直近12問避ける。期限が来た復習は教科別間隔より優先するが、英単語は英→日・日→英をまとめて直近50問を避ける。
- 画面の文言は中学生が読める日本語にする。
- 教科をまたぐ「つながり」は `links.js` の `terms` に教科 id ごとに定義し、チェックも教科共通で行う。
- 歴史・理科・国語の問題データは `data/history.js`・`data/science.js`・`data/kokugo.js` に置き、`subjects/*.js` は読み込みと LinkChain 用の問題変換だけを行う。問題 id は `history:<id>`・`science:<id>`・`kokugo:<id>` とする。歴史・国語データの任意項目 `label` は画面表示用の短い名前で、教科をまたぐタグは必ず `answer` の完全一致で付ける。
- `main` に直接 push しない。

## チェック

```sh
node tools/check.mjs ../ThinkTrace ../GeoDrill
```
