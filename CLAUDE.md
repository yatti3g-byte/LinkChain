# LinkChain

中学の世界地理（GeoDrill）・日本地理（LinkChain内の独立した問題データ）を同じ「地理」としてまとめ、日本史・理科・公民・国語（LinkChain内の独立した問題データ）・英単語（StudyDesk）を「つながり」でつなげて出題する学習アプリ。くわしくは README.md。

## 作り方のルール

- **ビルドも外部ライブラリも使わない。** HTML・CSS・JavaScript だけ。CDN は読み込まない。
- **利用者は中学生。** 画面の文言は中学生が読みやすい日本語にする。むずかしい言葉・大人向けの言い回しは使わない。
- **ほかのアプリのデータと記録は読むだけ。** `geoDrillState_v1`・`wordCardsV1` などは `LinkChain.readOther()` で読むだけにし、書きかえない。全アプリが同じアドレスなので、書くと GeoDrill・StudyDesk の記録をこわす。
- **LinkChain の保存は `linkChainV1` だけ。** キー名は変えない。形を変えるときは、`engine.js` の `load()` で古い形を直し、`backup.js` の `isState` と `tools/test-backup.mjs` も合わせて直す。書き出したバックアップのファイル（`format: "linkchain-backup"`・`version: 1`）は、あとの版でも読めるようにする。
- **問題の id** は `geo:<GeoDrill の id>`・`en:ja2en:<単語>`・`en:en2ja:<単語>`・`history:<data/history.js 内の id>`・`science:<data/science.js 内の id>`・`civics:<data/civics.js 内の id>`・`kokugo:<data/kokugo.js または data/kanji.js 内の id>`・`jgeo:<data/japan-geography.js 内の id>`。復習の記録のキーなので既存の形を変えない。歴史・理科・公民・国語の問題 id は、国語の2ファイルを合わせて重ならないようにする。漢字問題は `kj101` から別ファイルで管理する。中学で学ぶ常用漢字を中心に90〜110問を収録し、小学校配当漢字は対象漢字の20%以下とする。読み・書き・部首・熟語の組み立てをおよそ4:4:1:1で構成する。
- **地理** は GeoDrill の世界地理と LinkChain の日本地理を `subjects/geography.js` で1教科にまとめる。片方のデータが読めなくても、もう片方が読めれば地理を出す。GeoDrill の苦手記録は `geo:` の問題だけに使う。日本地理のテーマタグは答えの完全一致で付ける。
- **教科をまたぐテーマの「つながり」** は `links.js` の `LINK_TAGS` に定義し、各テーマの `terms` に教科 id ごとの言葉を入れる。英語のテーマ語も `links.js` だけで管理し、StudyDesk `shared/words.js` に存在する単語を使う。
- 問題文に出てきた言葉から英単語へ直接つなぐ対応は `word-links.js` に問題 id・問題文中の言葉・StudyDesk の英単語をセットで定義する。問題データ `data/*.js` にも専用問題にも LinkChain 専用タグは付けない。対応する元問題の直後かどうかは、直前の問題 id と専用問題の `wordLinkPairId` の一致だけで判定し、「つながり」としてだけ英語の専用問題を出す。テーマタグの一致は条件にしない。専用問題には教科名に依存しない `linkOnly` 印を付け、通常の新しい知識・苦手・復習候補からは除き、間違えても専用問題自体は復習に登録しない。また、専用問題の単語は通常英語の直近履歴に加えず、通常問題の級別候補を偏らせない。画面には「さっきの問題に出た『〇〇』は英語で？」と表示する。対応表は `tools/check.mjs` で問題 id・問題文中の表現・WORDS の存在と、100問×20回の直前問題を確認する。
- **新テーマの範囲**：工業・ものづくり（地理・歴史・公民）、環境（地理・理科・公民）、電気・エネルギー（地理・理科）、昔と今（歴史）、情報・伝える（国語・公民）、時差と時間（世界地理の時差と英語）、世界とのつながり（世界地理の国際組織・歴史の条約と外交・公民の国際連合と国際協力）。「昔と今」は他教科に無理なく結びつく入試標準問題がないため、歴史だけにする。`technology`・`machine` は農業・日本テーマでは禁止するが、工業テーマでは使ってよい。
- **画面の出題（`chain-walk.js`）**：`chains.js` の線の上にある問題だけを、線にそって出す。同じ問題は1日1回まで（端末の日付。`linkChainV1` の `seenOn` に最後に答えた日を残す）。分かれ道では今日まだ出ていない方へ進み、どちらもまだなら、しばらく出ていない方を選ぶ。線の先が全部今日出ていたら、まだ出ていない問題へランダムに飛ぶ（ちがうまとまりを優先）。はずした教科はとばして先へ進む。まちがいの復習・ほかのアプリの苦手・線の上にない新しい知識は出さない。出せる問題がなくなったら、その日は終わりにする。
- **前の選び方（`engine.js` の `pickNext`・`record`、`links.js`・`word-links.js` のテーマ、級や教科の重み、復習の間隔）は、もう画面では使っていない。** このファイルにある決まりのうち、これらについてのものは `pickNext` の検査のために残してある。消すときは、それだけを目的にした PR にする。
- **つながりの線（`chains.js`）**：問題どうしを1本ずつつなぐ線のデータ。`LINK_CHAINS` のうち、`steps` の最初と最後の問題 id が同じ線を大きな輪とする。最初の線は大きな輪でなければならず、2本目以降も大きな輪にできる。大きな輪以外の線は分かれ道とし、始点と終点はそれぞれ別の線の上にある問題にする。輪どうしを分かれ道でつなぎ、すべての問題を行き来できるようにする。各 step の `why` は前の問題からのつながりの理由で、答える前に表示するので正解を書かない（30字まで）。1問のつながりは1〜3本、どこからたどっても100問未満で元にもどる輪は作らない、同じまとまり（社会は1つ）は5問まで、同じ英単語は1回だけ使う。ここまでは `tools/check.mjs` で確かめる（エラー）。線にテーマ名（label）は付けず、画面にも出さない。英単語は3級中心にし（目安は3級60%以上・5級15%以下）、5級のやさしい単語を並べてつなぎにしない。
- **出題グループ** は各 `subjects/*.js` の `group`・`groupWeight`・`groupMemberWeight` で設定する。英語は `groupWeight: 1.0`、社会は `groupWeight: 0.8`、理科・国語は既定値1.0。地理・歴史・公民は `group: "social"` にまとめ、地理・歴史は `groupMemberWeight: 1.0`、公民は2.5とする。グループ間は `groupWeight`、グループ内の教科は `groupMemberWeight` で選ぶ。教科名・分野名を `engine.js` に直接書かない。
- **復習の間隔と上限**：自分でまちがえた問題は最初50問後、復習でもまちがえたら150問後に再度出す。同じ問題の復習は2回までとし、3回目以降にまちがえても新しい予定は作らない。直近50問のうち復習は最大1問（2%）。予定は最大30問とし、あふれたら期限の古い予定から削除して、新しい30問を残す。出題上限中も予定は消さず、枠が空くまで保留する。正解した問題は予定から消し、期限が早い問題から出す。既存の古い予定は load() で現在の attempts を基準に50問後／150問後へ付け直す。
- **再出題の間隔**：通常出題では同じ問題を全教科共通で直近50問避け、同じ教科の問題も直近12問避ける。期限が来た復習はこの間隔より優先するが、英単語は英→日・日→英をまとめて直近50問を避け、後で復習する。ほかのアプリの苦手は設定が「入」のとき50問に1回を目安にし、同じ苦手は一度出したら150問以上あける。前の問題とテーマがつながる苦手を優先する。
- **英語の級別重み**：英単語の級は選ばない（級を選ぶ機能はなくした。StudyDesk の `thinkTraceSharedGrade` も読まない）。いつも5級・4級・3級のすべての単語から出し、級別割合は3級60%・4級25%・5級15%を目標にする。3級中心の方針のため、3級の実測割合は60〜72%を範囲とし、4級は20〜30%、5級は10〜20%を範囲とする。この範囲は、ことばのつながりの専用問題（`linkOnly`）を除いた通常の英語問題で判定する。テーマごとの候補数に差があるため、つながりは75/18/7、新しい知識は50/35/15、苦手復習は56/29/15。重みだけで不足を補わず、テーマ追加で目標に近づける。重みは `subjects/english.js` に置き、エンジンに級や教科名を直接書かない。
- **グループ重み**：社会の3分野は1グループとして数える。英語の `groupWeight` は1.0、社会は0.8、理科と国語は1.0。社会内は地理1.0・歴史1.0・公民2.5の `groupMemberWeight` で選ぶ。公民だけを3倍にする重みは使わない。いずれも各 subject の設定で持ち、エンジンに教科名を直接書かない。変更するときはシミュレーション結果を PR に記録する。
- **出題数と問題数の目安**：教科が出る回数は重み（`groupWeight`・`groupMemberWeight`）で決まり、問題数では決まらない。そのため問題数の目安に上限は設けず、「同じ問題が一巡するまでの問題数（問題数 ÷ 100問あたりの出題数 × 100）が400問以上」を下限とする。100問あたりの出題数の範囲は、英語25〜35問・社会25〜35問・理科10〜20問・国語（漢字をふくむ）15〜25問・公民7問以上。同じまとまり（社会は地理・歴史・公民で1つ）が続くのは5問まで、直近20問のうち10問までを目安とし、今は警告だけで確かめる。目安の数字は `tools/balance-targets.js` にまとめる。
- **公民の問題は中学・公立高校入試の標準レベルにする。** 教科書や衆議院・参議院・裁判所・総務省・日本銀行などの公的資料で事実を確認し、問題文と解説は自分で書く。
- **公民は中立にする。** 憲法改正、自衛隊、原子力発電、領土、特定の政党・政治家の評価など、意見が分かれる政策や評価は出題しない。制度や用語の基本的なしくみを扱う。
- **変わる数字に注意する。** 税率・議員定数・選挙権年齢・為替など、変更される数字は原則として出題しない。必要な場合は解説に「〇年時点」と資料の年を明記する。
- **ダイアログは `<dialog>`**。`alert`・`confirm` は使わない。
- 「英検」はアプリ名に入れない。ページに「英検®は公益財団法人 日本英語検定協会の登録商標です。」と書く。

## ほかのアプリとの約束（データの形）

| 使うもの | 場所 | 形 |
|---|---|---|
| 世界地理の問題 | GeoDrill `data/{basics,asia,europe,africa,northAmerica,southAmerica,oceania,timeProjection}.js` | トップレベルの `const` 配列。`{id, type:"choice", question, choices[4], answer, point}`。id は `geo:<GeoDrill の id>` |
| 日本地理の問題 | LinkChain `data/japan-geography.js` | トップレベルの `const japanGeoQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?}`。id は `jgeo:<id>`。LinkChain 専用タグは含めない |
| 歴史の問題 | LinkChain `data/history.js` | トップレベルの `const historyQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`（label は画面表示用の省略名。タグは answer の完全一致で判定。LinkChain 専用のタグは含めない） |
| 理科の問題 | LinkChain `data/science.js` | トップレベルの `const scienceQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?}`（LinkChain 専用のタグは含めない） |
| 公民の問題 | LinkChain `data/civics.js` | トップレベルの `const civicsQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`（label は画面表示用の省略名。LinkChain 専用のタグは含めない） |
| 国語の既存問題 | LinkChain `data/kokugo.js` | トップレベルの `const kokugoQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?}`（既存問題は変更しない） |
| 国語の漢字問題 | LinkChain `data/kanji.js` | トップレベルの `const kanjiQuestions` 配列。`{id, type:"choice", question, choices[4], answer, point, unit?, label?, kanji?}`（kanji? は対象の漢字1字。小学校配当漢字は20%以下、id は kj101 から。国語の通常問題（data/kokugo.js）は answer または kanji の完全一致だけで判定する。漢字問題（data/kanji.js）は answer または kanji の完全一致に加え、unit が「漢字（読み）」の問題に限って、問題文の傍線部「」内の語も完全一致で判定する。書き・部首・組み立て問題の引用語は使わない。一字だけのタグは、その字を使う全問題が同じテーマに合う場合以外は付けない。LinkChain 専用のタグは含めない） |
| 地理のまちがい | `geoDrillState_v1` | `{wrongIds:[id…]}` |
| 英単語 | StudyDesk `shared/words.js` | `WORDS = [{word, grade:"5"/"4"/"3", pos, ja}]` |
| 英単語の要復習 | `wordCardsV1` | `{words:{単語:{review:true}}}` |
| 世界地理をまちがえたときの案内先 | GeoDrill `/GeoDrill/?unit=<単元の id>` | 問題の `unit`（GeoDrill の `UNITS` の id）と `unitName` を使う。知らない id なら GeoDrill のホームが開く |
| 英単語をまちがえたときの案内先 | StudyDesk `/ThinkTrace/sphere/`（WordSphere） | 出る単語は指定できないので、同じ単語が出るとは書かない |

まちがえたときの案内リンクは、`subjects/<教科>.js` の `practice(q)` が `{ url, text }` か `null` を返して決める。`index.html` に教科名や行き先を直接書かない。

この形が変わると `tools/check.mjs` が止まる（CI は毎週も動く）。GeoDrill・StudyDesk 側でこの形を変えるときは、LinkChain も合わせて直す。

## 作業のルール

- PR の目的に関係のないファイル・データは変えない（漢字 PR で英語のテーマ語を変えない）。
- 検査値が合わなくても無関係なデータを足し引きせず、基準もゆるめない。原因と数字を PR に書いて止まり、持ち主の判断を待つ。
- 頼まれていない検査はまず警告表示だけにし、エラー化は持ち主・レビューの決定後にする。
- 「A、だめならB」はまずAを試し、AでもだめならBの前に止めて報告する。
- push 前に `node tools/check.mjs ../ThinkTrace ../GeoDrill` を実行する。実行できなければ PR に「手元では未実行、CI で確認」と書く。
- 未実施の確認（390px 画面など）を確認済みと書かない。修正は1〜数コミットにまとめ、同じ内容のコミットを重ねない。

## 作業の流れ

- `main` には直接 push しない。ブランチを作って PR を出し、マージは持ち主（yatti3g-byte）がする。
- PR の前に `node tools/check.mjs ../ThinkTrace ../GeoDrill` を通し、スマホ幅（390px）で画面を開いて、はみ出し・エラーがないか確かめる。 英語全級の300問×20回の拡張シミュレーションは `--extended-simulations`、変更前 picker との比較は `--compare-before-balance` を付けたときだけ実行する。
- PR の説明は日本語で、目的・変更内容・確かめたことを書く。
- ルールを変えたら `AGENTS.md` と `README.md` も合わせて直す。

## AI どうしの分担

- **原本は GitHub に置く。** 大きめの作業は Brief の Issue（`.github/ISSUE_TEMPLATE/brief.yml`）を先に作り、PR の説明に `Closes #番号` と書く。どの AI も、要約ではなく Brief・`CLAUDE.md`・差分をじかに読む。小さな直しは、PR の説明の「目的」を原本とする。
- **レビューは自動で最大2回**（`.github/workflows/ai-review.yml`）。直すのは、持ち主が PR に `@claude 直して` と書いたときだけ（`.github/workflows/ai-fix.yml`）。AI どうしで自動の往復をさせない。
- **1つのアプリで同時に作る AI は1つ。** muse・Grok などの指摘は参考で、直すかどうかは持ち主が決める。Claude・ChatGPT・muse・Grok はマージしない。
- **秘密のことは Issue・PR に書かない。** このリポジトリは公開されている。
