# LinkChain

中学の世界地理（GeoDrill）・日本地理（LinkChain内の独立した問題データ）を同じ「地理」としてまとめ、日本史・理科・公民・国語（LinkChain内の独立した問題データ）・英単語（StudyDesk）を「つながり」でつなげて出題する学習アプリ。くわしくは README.md。

## 作り方のルール

- **ビルドも外部ライブラリも使わない。** HTML・CSS・JavaScript だけ。CDN は読み込まない。
- **利用者は中学生。** 画面の文言は中学生が読みやすい日本語にする。むずかしい言葉・大人向けの言い回しは使わない。
- **ほかのアプリのデータと記録は読むだけ。** `geoDrillState_v1`・`wordCardsV1` などは書きかえない（今は、記録は読んでもいない）。全アプリが同じアドレスなので、書くと GeoDrill・StudyDesk の記録をこわす。
- **LinkChain の保存は `linkChainV1` だけ。** キー名は変えない。形を変えるときは、`engine.js` の `load()` で古い形を直し、`backup.js` の `isState` と `tools/test-backup.mjs` も合わせて直す。書き出したバックアップのファイル（`format: "linkchain-backup"`・`version: 1`）は、あとの版でも読めるようにする。
- **問題の id** は `geo:<GeoDrill の id>`・`en:ja2en:<単語>`・`en:en2ja:<単語>`・`history:<data/history.js 内の id>`・`science:<data/science.js 内の id>`・`civics:<data/civics.js 内の id>`・`kokugo:<data/kokugo.js または data/kanji.js 内の id>`・`jgeo:<data/japan-geography.js 内の id>`。記録と `chains.js` のキーなので既存の形を変えない。歴史・理科・公民・国語の問題 id は、国語の2ファイルを合わせて重ならないようにする。漢字問題は `kj101` から別ファイルで管理する。中学で学ぶ常用漢字を中心に90〜110問を収録し、小学校配当漢字は対象漢字の20%以下とする。読み・書き・部首・熟語の組み立てをおよそ4:4:1:1で構成する。
- **地理** は GeoDrill の世界地理と LinkChain の日本地理を `subjects/geography.js` で1教科にまとめる。片方のデータが読めなくても、もう片方が読めれば地理を出す。
- **英単語のなかま分け（`english-themes.js`）** は、英語の誤答をなかまの単語から先に選ぶためだけに使う。StudyDesk `shared/words.js` にある単語だけを書く。問題のつながりには使わない（つながりは `chains.js` だけで決める）。
- **画面の出題（`chain-walk.js`）**：`chains.js` の線の上にある問題だけを、線にそって出す。同じ問題は1日1回まで（端末の日付。`linkChainV1` の `seenOn` に最後に答えた日を残す）。分かれ道では今日まだ出ていない方へ進み、どちらもまだなら、しばらく出ていない方を選ぶ。線の先が全部今日出ていたら、まだ出ていない問題へランダムに飛ぶ（ちがうまとまりを優先）。新しい所から始めるとき（初めて開いたとき・飛ぶとき）は、`chains.js` の `START_QUESTIONS`（計算する・理由や順番を考えるなど、高校入試で問われる形の問題）を先に出す。はずした教科はとばして先へ進む。まちがいの復習・ほかのアプリの苦手・線の上にない新しい知識は出さない。出せる問題がなくなったら、その日は終わりにする。
- **前の選び方の記録**：`linkChainV1` の `due`・`miss` は今は使わないが、学習の記録なので消さない。
- **つながりの線（`chains.js`）**：問題どうしを1本ずつつなぐ線のデータ。`LINK_CHAINS` のうち、`steps` の最初と最後の問題 id が同じ線を大きな輪とする。最初の線は大きな輪でなければならず、2本目以降も大きな輪にできる。大きな輪以外の線は分かれ道とし、始点と終点はそれぞれ別の線の上にある問題にする。輪どうしを分かれ道でつなぎ、すべての問題を行き来できるようにする。各 step の `why` は前の問題からのつながりの理由で、答える前に表示するので正解を書かない（30字まで）。1問のつながりは1〜3本、どこからたどっても100問未満で元にもどる輪は作らない、同じまとまり（社会は1つ）は5問まで、同じ英単語は1回だけ使う。ここまでは `tools/check.mjs` で確かめる（エラー）。線にテーマ名（label）は付けず、画面にも出さない。英単語は3級だけを使い、5級・4級のやさしい単語は線に入れない（`tools/check.mjs` が警告する）。小学生でも分かることわざや単語で、つなぎをうめない。
- **まとまり**：地理・歴史・公民は、各 `subjects/*.js` の `group: "social"` で1つのまとまりとして数え、画面では `groupName`（「社会」）で囲んで出す。画面や紹介文では、地理・歴史・公民を別々の教科として数えない（「6教科」と書かず「社会・理科・国語・英語」と書く）。同じまとまりが続くのは5問までを目安にする。`engine.js`・`chain-walk.js` に教科名を直接書かない。
- **英単語の級は選ばない**（級を選ぶ機能はなくした。StudyDesk の `thinkTraceSharedGrade` も読まない）。どの単語を出すかは `chains.js` で決める。
- **問題数の目安**：`tools/balance-targets.js` に下限だけを置く。上限は設けない。
- **公民の問題は中学・公立高校入試の標準レベルにする。** 教科書や衆議院・参議院・裁判所・総務省・日本銀行などの公的資料で事実を確認し、問題文と解説は自分で書く。
- **公民は中立にする。** 憲法改正、自衛隊、原子力発電、領土、特定の政党・政治家の評価など、意見が分かれる政策や評価は出題しない。制度や用語の基本的なしくみを扱う。
- **変わる数字に注意する。** 税率・議員定数・選挙権年齢・為替など、変更される数字は原則として出題しない。必要な場合は解説に「〇年時点」と資料の年を明記する。
- **ダイアログは `<dialog>`**。`alert`・`confirm` は使わない。ダイアログは右上の ✕・戻る・Esc・外側で閉じる（`dialog.js` がすべての `<dialog>` に効く）。入力や確認の画面には `data-form` を付け、外側では閉じないようにする。
- **更新日**：画面に関わるファイルを変えたら、ページの一番下の「更新日」を作業した日（日本時間、`YYYY-MM-DD`）に直す。公開中の画面が新しい版かを、スマホで確かめるため。直し忘れは `tools/check-updated.mjs` が PR で止める。
- 「英検」はアプリ名に入れない。ページに「英検®は公益財団法人 日本英語検定協会の登録商標です。」と書く。

## ほかのアプリとの約束（データの形）

| 使うもの | 場所 | 形 |
|---|---|---|
| 世界地理の問題 | GeoDrill `data/{basics,asia,europe,africa,northAmerica,southAmerica,oceania,timeProjection}.js` | トップレベルの `const` 配列。`{id, type:"choice", question, choices[4], answer, point}`。id は `geo:<GeoDrill の id>` |
| 日本地理の問題 | LinkChain `data/japan-geography.js` | トップレベルの `const japanGeoQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?}`。id は `jgeo:<id>`。LinkChain 専用タグは含めない |
| 歴史の問題 | LinkChain `data/history.js` | トップレベルの `const historyQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`（label は画面表示用の省略名。LinkChain 専用のタグは含めない） |
| 理科の問題 | LinkChain `data/science.js` | トップレベルの `const scienceQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?}`（LinkChain 専用のタグは含めない） |
| 公民の問題 | LinkChain `data/civics.js` | トップレベルの `const civicsQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`（label は画面表示用の省略名。LinkChain 専用のタグは含めない） |
| 国語の既存問題 | LinkChain `data/kokugo.js` | トップレベルの `const kokugoQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`（既存問題は変更しない） |
| 国語の漢字問題 | LinkChain `data/kanji.js` | トップレベルの `const kanjiQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?, kanji?}`（kanji? は対象の漢字1字。小学校配当漢字は20%以下、id は kj101 から。LinkChain 専用のタグは含めない） |
| 英単語 | StudyDesk `shared/words.js` | `WORDS = [{word, grade:"5"/"4"/"3", pos, ja}]` |
| 世界地理をまちがえたときの案内先 | GeoDrill `/GeoDrill/?unit=<単元の id>` | 問題の `unit`（GeoDrill の `UNITS` の id）と `unitName` を使う。知らない id なら GeoDrill のホームが開く |
| 英単語をまちがえたときの案内先 | StudyDesk `/ThinkTrace/sphere/`（WordSphere） | 出る単語は指定できないので、同じ単語が出るとは書かない |

まちがえたときの案内リンクは、`subjects/<教科>.js` の `practice(q)` が `{ url, text }` か `null` を返して決める。`index.html` に教科名や行き先を直接書かない。

この形が変わると `tools/check.mjs` が止まる（CI は毎週も動く）。GeoDrill・StudyDesk 側でこの形を変えるときは、LinkChain も合わせて直す。

## 作業のルール

- PR の目的に関係のないファイル・データは変えない（漢字の PR で英語のなかま分けを変えない）。
- 検査値が合わなくても無関係なデータを足し引きせず、基準もゆるめない。原因と数字を PR に書いて止まり、持ち主の判断を待つ。
- 頼まれていない検査はまず警告表示だけにし、エラー化は持ち主・レビューの決定後にする。
- 「A、だめならB」はまずAを試し、AでもだめならBの前に止めて報告する。
- push 前に `node tools/check.mjs ../ThinkTrace ../GeoDrill` を実行する。実行できなければ PR に「手元では未実行、CI で確認」と書く。
- 未実施の確認（390px 画面など）を確認済みと書かない。修正は1〜数コミットにまとめ、同じ内容のコミットを重ねない。

## 作業の流れ

- `main` には直接 push しない。ブランチを作って PR を出し、マージは持ち主（yatti3g-byte）がする。
- PR の前に `node tools/check.mjs ../ThinkTrace ../GeoDrill` を通し、スマホ幅（390px）で画面を開いて、はみ出し・エラーがないか確かめる。
- PR の説明は日本語で、目的・変更内容・確かめたことを書く。
- ルールを変えたら `AGENTS.md` と `README.md` も合わせて直す。

## AI どうしの分担

- **原本は GitHub に置く。** 大きめの作業は Brief の Issue（`.github/ISSUE_TEMPLATE/brief.yml`）を先に作り、PR の説明に `Closes #番号` と書く。どの AI も、要約ではなく Brief・`CLAUDE.md`・差分をじかに読む。小さな直しは、PR の説明の「目的」を原本とする。
- **PR はまず下書き（Draft）で出す。** GitHub Actions の検査がすべて成功してから「Ready for review」にする（検査に落ちて直すたびに、レビューの回数を使わないため）。検査に落ちたら、下書きのまま直す。自分で切りかえられない AI は、検査が成功したことを持ち主に伝えて、切りかえてもらう。
- **レビューは自動で最大2回**（`.github/workflows/ai-review.yml`）。1回目の指摘が全部かるいもの（直し方が1つに決まる小さな直し）のときだけ、1つの PR で1回だけ自動で直す。保存データ・問題の内容や id・ほかのアプリとの約束・ルール・検査は、自動では直さない。それ以外は、持ち主が PR に `@claude 直して` と書いたときだけ直す（`.github/workflows/ai-fix.yml`）。これより多く、AI どうしで自動の往復をさせない。下書きの PR は数えない。上限のあとにもう一度見せるときは `@claude レビューして` と書く。
- **Auto-merge を押すのは、自動レビューの「マージ可」を見たあと。** 押したあとは `@claude` で修正を頼まない（レビューの前にマージされることがある）。
- 自動で直したコミットが足されることがあるので、続けて作業する AI は、先に PR のブランチの最新を取りこむ。
- **1つのアプリで同時に作る AI は1つ。** muse・Grok などの指摘は参考で、直すかどうかは持ち主が決める。Claude・ChatGPT・muse・Grok はマージしない。
- **秘密のことは Issue・PR に書かない。** このリポジトリは公開されている。
