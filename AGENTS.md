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
- 出題のまとまりは各 `subjects/*.js` の `group`・`groupWeight`・`groupMemberWeight` で設定する。エンジンに教科名や分野名を直接書かない。地理・歴史・公民は同じグループにまとめ、グループ内の分野の偏りは `groupMemberWeight` で調整する。
- 地理は GeoDrill の世界地理と `data/japan-geography.js` の日本地理を「地理」1教科として出す。片方が読めなくても、もう片方が読めれば続ける。GeoDrill の苦手記録は `geo:` の問題だけに使う。日本地理の問題 id は `jgeo:<id>`。
- 歴史・理科・公民・国語の問題データは `data/history.js`・`data/science.js`・`data/civics.js`・`data/kokugo.js` に置く。漢字問題は独立した `data/kanji.js` に置き、`subjects/kokugo.js` が両方を読み込んで国語として出す。問題 id は `history:<id>`・`science:<id>`・`civics:<id>`・`kokugo:<id>`・`jgeo:<id>` の形を変えない。国語の通常問題は `answer`、漢字問題は `answer` または `kanji` の完全一致でテーマタグを付ける。`kanji?` は対象の漢字1字。
- 公民の問題は中学・公立高校入試の標準レベルとし、憲法・政治制度・経済の基本的なしくみなど、教科書や公的資料で確認できる内容にする。意見が分かれる政策評価・政党や政治家の評価は出題しない。
- 税率・議員定数・選挙権年齢など変わる数字は原則として出題しない。必要な場合は解説に基準年と資料の年を明記する。
- つながり・苦手・期限が来た復習・新しい知識は教科ごとではなく `group` ごとに候補を選ぶ。グループ間は `groupWeight`、グループ内の教科は `groupMemberWeight` で調整する。英語は `groupWeight: 1.0`、社会は `groupWeight: 0.8`、理科・国語は既定値1.0。地理・歴史・公民は `group: "social"` とし、地理・歴史は `groupMemberWeight: 1.0`、公民は2.5。公民だけを3倍にする重みは使わない。
- 英語は選んだ級を中心に出す。3級まで=3級60%・4級25%・5級15%、4級まで=4級65%・5級35%、5級だけ=5級100%。全体の級別目標は3級まで=60/25/15。つながり候補に3級がない場合も4級・5級の単語でつなぐ。候補不足を補うため、新しい知識は3級70/20/10、苦手復習は65/23/12に少し寄せ、全体で60/25/15に近づける。重みは `subjects/english.js` で設定し、割合を変えるときはシミュレーションで比較する。
- `main` に直接 push しない。

## チェック

```sh
node tools/check.mjs ../ThinkTrace ../GeoDrill
```
