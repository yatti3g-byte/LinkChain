# LinkChain

中学の社会（地理・歴史・公民）・理科・国語と英単語を、1問ずつ「つながり」でつなげて覚える無料の学習アプリです。
公開 URL：https://yatti3g-byte.github.io/LinkChain/

内閣不信任（公民）→ ドント式の計算（公民）→ solve（英語）→ 硝酸カリウムの結晶（理科）のように、前の問題と関係のある問題を1問ずつ出します。どんな関係かは、問題文の上に 🔗 で出します。

## 開発・PRのルール

変更は PR の目的に関係するファイルだけに限定します。検査値が合わない場合も無関係な単語・問題・タグを足し引きせず、基準もゆるめず、原因と数字を PR に書いて判断を待ちます。新しい検査はまず警告表示とし、エラー化は合意後に行います。レビューは指定順（A、だめならB）を守り、push 前に `node tools/check.mjs ../ThinkTrace ../GeoDrill` を実行します。実行できない場合は PR に明記し、未実施の画面確認を確認済みとは書きません。修正は1〜数コミットにまとめます。

レビューは PR ごとに自動で最大2回動き、1回目の指摘がかるいものだけのときは、1回だけ自動で直します。それ以外は、持ち主が PR に `@claude 直して` と書いたときだけ直します。PR はまず下書きで出し、検査が成功してからレビューできる状態にします（下書きの PR は数えません）。上限のあとにもう一度見せるときは `@claude レビューして` と書きます。大きめの作業は、先に Brief の Issue を作ります。くわしくは `CLAUDE.md` の「AI どうしの分担」を見てください。

## しくみ

世界地理は GeoDrill、日本地理は LinkChain 内の独立した問題データを使います。英語は同じアドレス（`yatti3g-byte.github.io`）にある別のアプリのデータを読み込み、歴史・理科・公民・国語は `data/history.js`・`data/science.js`・`data/civics.js`・`data/kokugo.js` の独立した問題データを読み込みます。漢字問題は `data/kanji.js` に分け、画面では国語としてまとめて出します。漢字は中学で学ぶ常用漢字を中心に、公立高校入試の標準レベルを想定した読み・書き・部首・熟語の組み立てを収録し、id は `kj101` から始まります。`subjects/history.js`・`subjects/science.js`・`subjects/civics.js`・`subjects/kokugo.js` は、データを LinkChain の出題形式に変換します。

| 教科 | 問題のもと |
|---|---|
| 地理 | GeoDrill の `/GeoDrill/data/*.js`（世界地理）と LinkChain の `data/japan-geography.js`（日本地理。`{id, type:"choice", question, choices[4], answer, point, unit?}`。id は `jgeo:<id>`） |
| 英語 | StudyDesk の `/ThinkTrace/shared/words.js`（`WORDS`）。出題するのは、`chains.js` の線にある3級の単語だけ（級は選ばない） |
| 歴史 | LinkChain の `data/history.js`（`historyQuestions`。`{id, type:"choice", question, choices, answer, point, unit?, label?（画面表示用の省略名）}`） |
| 理科 | LinkChain の `data/science.js`（`scienceQuestions`。`{id, type:"choice", question, choices, answer, point, unit?}`） |
| 公民 | LinkChain の `data/civics.js`（`civicsQuestions`。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`。LinkChain 専用タグは含めない） |
| 国語 | LinkChain の `data/kokugo.js`（`kokugoQuestions`）と `data/kanji.js`（`kanjiQuestions`）。漢字問題は `{id, type:"choice", question, choices, answer, point, unit?, label?, kanji?}`（kanji は対象の漢字1字） |

| ファイル | 内容 |
|---|---|
| `index.html` | 画面 |
| `engine.js` | 教科の登録・記録の読み書き（`linkChainV1`） |
| `chains.js` | 問題どうしを1本ずつつなぐ線のデータ |
| `chain-walk.js` | 画面の出題。`chains.js` の線にそって次の問題を選び、記録する |
| `dialog.js` | ダイアログの閉じ方（✕・戻る・Esc・外側） |
| `backup.js` | 記録のバックアップ（ファイルの中身を作る・読み込む前に形を確かめる） |
| `english-themes.js` | 英単語のなかま分け（英語の誤答を選ぶために使う） |
| `subjects/geography.js`・`subjects/english.js`・`subjects/history.js`・`subjects/science.js`・`subjects/civics.js`・`subjects/kokugo.js` | 教科ごとの読み込みと LinkChain 用の問題の作り方 |
| `data/japan-geography.js`・`data/history.js`・`data/science.js`・`data/civics.js`・`data/kokugo.js`・`data/kanji.js` | 独立して使える日本地理・歴史・理科・公民・国語・漢字の問題データ（LinkChain のタグは含めない） |
| `tools/check.mjs` | チェック |
| `tools/test-chain-walk.mjs` | 線にそった出題のテスト（`node tools/test-chain-walk.mjs`） |
| `tools/check-updated.mjs` | 画面を変えたら更新日を直しているか（PR で動く） |
| `tools/test-backup.mjs` | バックアップのテスト（`node tools/test-backup.mjs`） |
| `og.jpg`・`tools/og-image.html` | SNS用の画像（1200×630）と、その元になるページ |
| `icons/` | ブラウザのタブとスマホのホーム画面のアイコン。元の絵は `icon.svg`、`icon-192.png`・`apple-180.png` はそこから作った画像 |
| `sitemap.xml` | 検索エンジン向けのページ一覧 |

### 次の問題の選び方

画面では、`chain-walk.js` が `chains.js` の線にそって次の問題を選びます。

1. 前の問題から線が出ている問題へ進む。線の理由を、問題文の上に 🔗 で出す。
2. 分かれ道では、今日まだ出ていない方へ進む。どちらもまだなら、しばらく出ていない方を選ぶ。
3. 線の先が全部今日出ていたら、まだ出ていない問題へランダムに飛ぶ（ちがう教科のまとまりを優先）。
4. はずした教科の問題は、とばして線の先へ進む。
5. 同じ問題は1日1回まで。出せる問題がなくなったら、その日は終わりにする。
6. 線の上にない問題・まちがいの復習・ほかのアプリの苦手は出さない。

### つながりの線

`chains.js` に、問題どうしを1本ずつつなぐ線があります。今は6つの大きな輪があり、ところどころで分かれ道があります。分かれ道で6つの輪を行き来できます。輪や線にテーマ名は付けず、画面にも出しません。英単語は3級の単語だけを使います。新しい所から始めるときは、同じファイルの `START_QUESTIONS`（高校入試で問われる形の問題）を先に出します。1本1本の線には、「解散のあとの選挙で、当選者を決める計算」のような理由が付いています。画面の出題は、この線にそって進みます。小さな輪にならないこと（100問未満で元にもどらない）、1問のつながりが3本までであることなどを `tools/check.mjs` で確かめています。

英単語の級は選びません。どの単語を出すかは `chains.js` で決めます。

### 教科を足すとき

1. `data/<教科>.js` に LinkChain 専用情報を含まない問題データを置き、`subjects/<教科>.js` を作り、`LinkChain.addSubject({ id, name, color, group?, load, questions, practice? })` を呼ぶ（`practice` は、まちがえたときにほかのアプリへ案内する教科だけ。形は `engine.js` の説明）。問題データは教科の独立したファイルに置き、読み込み側で LinkChain 用に変換する。日本地理・歴史・理科・公民・国語の問題 id は `jgeo:<id>`・`history:<id>`・`science:<id>`・`civics:<id>`・`kokugo:<id>`。
2. `chains.js` の線に、その教科の問題を足す。前の問題からのつながりの理由（`why`）を、正解を書かずに30字までで書く。
3. `index.html` で読み込み、`tools/check.mjs` にその教科のデータ読み込み・問題形式の確認を追加する。公民は中立を守り、意見が分かれる政策評価や政党・政治家の評価は扱わない。税率・議員定数・選挙権年齢など変わる数字は原則として避け、必要な場合は解説に基準年と資料の年を書く。外部リポジトリのデータを使う場合だけ、CI にそのリポジトリを追加する。

## 確かめ方

```sh
# ThinkTrace と GeoDrill をとなりに置いて
node tools/check.mjs ../ThinkTrace ../GeoDrill
```

画面は、3つのリポジトリを同じフォルダにならべて（`ThinkTrace/`・`GeoDrill/`・`LinkChain/`）そのフォルダで `python3 -m http.server 8000` を動かし、http://localhost:8000/LinkChain/ を開きます。

出題のテストは `node tools/test-chain-walk.mjs`、バックアップのテストは `node tools/test-backup.mjs` です。

英検®は公益財団法人 日本英語検定協会の登録商標です。
