# LinkChain

中学の世界地理・日本地理を同じ「地理」にまとめ、日本史・理科・公民・国語と英単語を、1問ずつ「つながり」でつなげて覚える無料の学習アプリです。
公開 URL：https://yatti3g-byte.github.io/LinkChain/

偏西風（地理）→ wind（英語）→ 季節風（理科）、遣唐使（歴史）→ sea（英語）のように、前の問題と同じテーマ（風・海・山・社会のしくみなど）の問題を別の教科から出します。

新しい「地震・火山」テーマでは、earthquake（英語）、P波・S波や震度・マグニチュード、火山のしくみ（理科）、浅間山噴火や関東大震災（歴史）、日本地理の「火山」をつなぎます。「工業・ものづくり」「環境」「電気・エネルギー」「昔と今」「情報・伝える」「時差と時間」「世界とのつながり」の7テーマも追加しました。英語のテーマ語は `links.js` で管理し、StudyDesk の単語リストにある語だけを使います。問題文に出てきた言葉から英単語へつなぐ組み合わせも用意しています。専用問題は、直前の問題 id が対応元 id と一致するときだけ「つながり」として出し、テーマタグの一致は使いません。単独の新しい知識・苦手・まちがいの復習には使いません。 専用問題の単語は通常英語の直近履歴に加えません。世界地理の既存タグは変えず、地形としての山はこれまでどおり「山」テーマで扱います。

## 開発・PRのルール

変更は PR の目的に関係するファイルだけに限定します。検査値が合わない場合も無関係な単語・問題・タグを足し引きせず、基準もゆるめず、原因と数字を PR に書いて判断を待ちます。新しい検査はまず警告表示とし、エラー化は合意後に行います。レビューは指定順（A、だめならB）を守り、push 前に `node tools/check.mjs ../ThinkTrace ../GeoDrill` を実行します。実行できない場合は PR に明記し、未実施の画面確認を確認済みとは書きません。修正は1〜数コミットにまとめます。

## しくみ

世界地理は GeoDrill、日本地理は LinkChain 内の独立した問題データを使います。英語は同じアドレス（`yatti3g-byte.github.io`）にある別のアプリのデータを読み込み、歴史・理科・公民・国語は `data/history.js`・`data/science.js`・`data/civics.js`・`data/kokugo.js` の独立した問題データを読み込みます。漢字問題は `data/kanji.js` に分け、画面では国語としてまとめて出します。漢字は中学で学ぶ常用漢字を中心に、公立高校入試の標準レベルを想定した読み・書き・部首・熟語の組み立てを収録し、id は `kj101` から始まります。 国語のテーマタグは、既存問題では `answer` または `kanji` の完全一致、漢字の読み問題ではそれに加えて傍線部「」内の語の完全一致で判定します。`subjects/history.js`・`subjects/science.js`・`subjects/civics.js`・`subjects/kokugo.js` は、データを LinkChain の出題形式に変換します。

| 教科 | 問題のもと | 復習に使う記録（読むだけ） |
|---|---|---|
| 地理 | GeoDrill の `/GeoDrill/data/*.js`（世界地理）と LinkChain の `data/japan-geography.js`（日本地理。`{id, type:"choice", question, choices[4], answer, point, unit?}`。id は `jgeo:<id>`） | `geoDrillState_v1.wrongIds`（`geo:` の世界地理だけ） |
| 英語 | StudyDesk の `/ThinkTrace/shared/words.js`（`WORDS`） | `wordCardsV1.words[単語].review`、級は `thinkTraceSharedGrade`（未設定時は3級まで） |
| 歴史 | LinkChain の `data/history.js`（`historyQuestions`。`{id, type:"choice", question, choices, answer, point, unit?, label?（画面表示用の省略名。タグは answer の完全一致で判定）}`） | なし（LinkChain 内の問題） |
| 理科 | LinkChain の `data/science.js`（`scienceQuestions`。`{id, type:"choice", question, choices, answer, point, unit?}`） | なし（LinkChain 内の問題） |
| 公民 | LinkChain の `data/civics.js`（`civicsQuestions`。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`。LinkChain 専用タグは含めない） | なし（LinkChain 内の問題） |
| 国語 | LinkChain の `data/kokugo.js`（`kokugoQuestions`）と `data/kanji.js`（`kanjiQuestions`）。漢字問題は `{id, type:"choice", question, choices, answer, point, unit?, label?, kanji?}`（kanji は対象の漢字1字。タグは通常問題で answer/kanji の完全一致、漢字問題で answer/kanji の完全一致＋読み（unit:「漢字（読み）」）だけ傍線部「」内の語も完全一致） | なし（LinkChain 内の問題） |

| ファイル | 内容 |
|---|---|
| `index.html` | 画面 |
| `engine.js` | 教科の登録・次の問題の選び方・記録（`linkChainV1`） |
| `backup.js` | 記録のバックアップ（ファイルの中身を作る・読み込む前に形を確かめる） |
| `links.js` | つながり（テーマ）と、各教科・英語のどの言葉がそのテーマに入るかを定義 |
| `subjects/geography.js`・`subjects/english.js`・`subjects/history.js`・`subjects/science.js`・`subjects/civics.js`・`subjects/kokugo.js` | 教科ごとの読み込みと LinkChain 用の問題の作り方 |
| `data/japan-geography.js`・`data/history.js`・`data/science.js`・`data/civics.js`・`data/kokugo.js`・`data/kanji.js` | 独立して使える日本地理・歴史・理科・公民・国語・漢字の問題データ（LinkChain のタグは含めない） |
| `tools/check.mjs` | チェック |
| `tools/test-backup.mjs` | バックアップのテスト（`node tools/test-backup.mjs`） |
| `og.jpg`・`tools/og-image.html` | SNS用の画像（1200×630）と、その元になるページ |
| `sitemap.xml` | 検索エンジン向けのページ一覧 |

### 新しいテーマの範囲

| テーマ | 英語以外の教科 |
|---|---|
| 工業・ものづくり | 地理・歴史・公民 |
| 環境 | 地理・理科・公民 |
| 電気・エネルギー | 地理・理科 |
| 昔と今 | 歴史 |
| 情報・伝える | 国語・公民 |
| 時差と時間 | 地理（世界地理の時差）・英語 |
| 世界とのつながり | 地理・歴史・公民 |

「昔と今」は、現行の地理・公民問題から無理なく結びつく入試標準レベルの問題を用意できないため、歴史だけにしています。

### 次の問題の選び方

1. LinkChain でまちがえた問題は、最初は50問後、復習でもまちがえたら150問後に再度出題。同じ問題の復習は2回までとし、3回目以降にまちがえても予定には戻さない。直近50問に「まちがいの復習」が1問あるときは一時保留し、予定は消さず、枠が空いたら出題する（直近50問の2%が上限）。復習予定は最大30問とし、あふれたら期限の古い予定から削除して、新しい30問を残す。正解した問題は予定から消し、期限の早いものから出す。古い保存データの予定は、読み込み時に現在の attempts を基準に新しい間隔へ付け直す。
2. 設定が「入」のとき、50問に1回を目安に GeoDrill・StudyDesk で苦手になっている問題を出題（テーマがつながる苦手を優先）。一度出した苦手は150問以上あけてから再び出す。
3. テーマのない苦手を出した次は、テーマのある問題を選んでつながりに戻す
4. 同じテーマの「つながり」が10問続いたら、いったんそのテーマから離れて新しい問題へ
5. それ以外は、前の問題と同じつながりがある別の教科の問題（「つながり」）。候補は教科ごとではなく `group` ごとに選び、同じグループ内の教科は `groupMemberWeight` で選ぶ。グループ間は `groupWeight` で調整する。英語のつながりは候補がある級から選び、候補のない級でもつながり自体を切らない。3級までの級別割合は60/25/15を目標にする。3級割合の実測と検査下限は、`tools/check.mjs` の100問×20回の結果を基準にする。テーマごとの候補数に差があるため、つながりは75/18/7、新しい知識は50/35/15、苦手復習は56/29/15。英語のテーマ語は `links.js` だけで管理し、StudyDesk の単語リストにある語を使う。さらに、一部の問題では問題文に出てきた言葉から英単語へ直接つながることもあります。たとえば「自動車工業が特にさかんな…」の「特に」から especially へ進みます。専用問題は元の問題 id との一致で結び、テーマタグは付けません。
6. 同じ教科で同じつながりの問題
7. つながる候補がないときは、新しい知識を出す。教科ごとの `group` を1つのまとまりとして選び、同じグループ内の教科は `groupMemberWeight` で選ぶ。地理・歴史・公民は社会の1グループ（`groupWeight: 0.8`）にまとめる。英語は `groupWeight: 1.0`、理科・国語は既定値1.0とする。社会内は地理1.0・歴史1.0・公民2.5の `groupMemberWeight` で調整する。グループ内の重みは新しい知識・つながり・苦手・復習のすべてに適用する。重みは各 `subjects/*.js` で設定する。この重みはつながり・苦手・期限が来た復習にも使う。複数グループを選んでいるときはテーマ付きの問題を約80%、テーマのない問題を約20%選ぶ。1グループだけならテーマの有無で候補をしぼらない（テーマのない苦手を出した直後だけは、テーマ付きの問題に戻る）。

英語は選んだ級を中心にし、3級まで=3級60%・4級25%・5級15%、4級まで=4級65%・5級35%、5級だけ=5級100%。基本の級別目標60/25/15を保ちます。3級中心の方針のため、3級までのときの3級割合は60〜72%を範囲とし、4級は20〜30%、5級は10〜20%を範囲とします。この範囲は、ことばのつながりの専用問題を除いた通常の英語問題で判定します（検査では全体の割合もあわせて表示します）。つながり75/18/7、新しい知識50/35/15、苦手復習56/29/15のモード別重みは変更しません。つながり候補に3級がない場合も4級・5級の単語でつなぎます。

同じ問題が続かないよう、通常出題では全教科共通で同じ問題を直近50問避け、さらに教科ごとの直近12問も避けます。期限が来たまちがいの復習はこの教科別間隔より優先しますが、英単語は復習でも英→日・日→英を同じ単語として直近50問以内に出た語を避け、後で必ず復習します。また、直近300問で同じテーマが4割に達したときは、そのテーマを含まない問題を優先します。

### 教科を足すとき

1. `data/<教科>.js` に LinkChain 専用情報を含まない問題データを置き、`subjects/<教科>.js` を作り、`LinkChain.addSubject({ id, name, color, load, questions, weak, bridge })` を呼ぶ（形は `engine.js` の説明）。問題データは教科の独立したファイルに置き、読み込み側で LinkChain 用に変換する。日本地理・歴史・理科・公民・国語の問題 id は `jgeo:<id>`・`history:<id>`・`science:<id>`・`civics:<id>`・`kokugo:<id>`。
2. `links.js` の各つながりの `terms` に、その教科 id で言葉を足す。国語の通常問題（`data/kokugo.js`）は `answer` または `kanji` の完全一致だけで判定する。漢字問題（`data/kanji.js`）は `answer` または `kanji` の完全一致に加え、読み問題（`unit: "漢字（読み）"`）だけは問題文の傍線部「」内の語も完全一致で判定する。既存の国語問題や、書き・部首・組み立て問題の引用語は使わない。`kanji` の一字だけで結びつけるのは、その字を使う全問題が同じテーマに合うと確認できる場合に限る。
3. `index.html` で読み込み、`tools/check.mjs` にその教科のデータ読み込み・問題形式の確認を追加する。公民は中立を守り、意見が分かれる政策評価や政党・政治家の評価は扱わない。税率・議員定数・選挙権年齢など変わる数字は原則として避け、必要な場合は解説に基準年と資料の年を書く。テーマの横断数や問題数の確認は教科共通で行う。外部リポジトリのデータを使う場合だけ、CI にそのリポジトリを追加する。

## 確かめ方

```sh
# ThinkTrace と GeoDrill をとなりに置いて
node tools/check.mjs ../ThinkTrace ../GeoDrill
```

画面は、3つのリポジトリを同じフォルダにならべて（`ThinkTrace/`・`GeoDrill/`・`LinkChain/`）そのフォルダで `python3 -m http.server 8000` を動かし、http://localhost:8000/LinkChain/ を開きます。

通常の検査は `node tools/check.mjs ../ThinkTrace ../GeoDrill`。現在の6教科・英語3級までの100問×20回の検査は毎回実行します。4級の300問×20回の拡張シミュレーションは `--extended-simulations`、変更前の picker との比較は `--compare-before-balance` を付けて必要なときだけ実行します。

英検®は公益財団法人 日本英語検定協会の登録商標です。
