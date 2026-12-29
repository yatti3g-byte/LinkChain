#!/usr/bin/env node
// LinkChain のチェック：StudyDesk・GeoDrill・歴史・理科・公民データを読み、問題やつながりを確かめる。
// 使い方：node tools/check.mjs <StudyDesk（ThinkTrace）のフォルダ> <GeoDrill のフォルダ>
//   例）node tools/check.mjs ../ThinkTrace ../GeoDrill
// StudyDesk・GeoDrill 側のデータの形が変わったら、ここで止まる（約束が守られているかの確認）。
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errors = [], warnings = [];
const err = m => errors.push(m);
const balanceTargets = vm.runInNewContext(fs.readFileSync(path.join(root, "tools/balance-targets.js"), "utf8") + "\nBALANCE_TARGETS");
const classifyBalanceRange = (value, target) => {
  if ((target.min === undefined || value >= target.min) && (target.max === undefined || value <= target.max)) return "ok";
  const margin = balanceTargets.severeDeviation[target.unit || "count"];
  if ((target.min !== undefined && value <= target.min - margin) || (target.max !== undefined && value >= target.max + margin)) return "error";
  return "warning";
};
const balanceRange = (key, value, message) => {
  const target = balanceTargets.ranges[key];
  if (!target) throw new Error("出題バランス目標がありません: " + key);
  const level = classifyBalanceRange(value, target);
  if (level === "ok") return;
  if (level === "error") {
    errors.push("出題バランスの大幅逸脱：" + message);
  } else if (level === "warning") {
    warnings.push("出題バランス：" + message);
  }
};
const checkStartedAt = Date.now();
const [studyDir = "../ThinkTrace", geoDir = "../GeoDrill"] = process.argv.slice(2).map(p => path.resolve(p));

// 説明ファイルに、改行として誤入力された「\\n」が残っていないか確認する。
for (const file of ["README.md", "CLAUDE.md", "AGENTS.md"]) {
  const content = fs.readFileSync(path.join(root, file), "utf8");
  if (content.includes("\\n")) err(`${file} に文字の「\\n」が残っています。実際の改行に直してください`);
}

// index.html の src なし script は、ブラウザで実行する前に構文だけを検査する。
{
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)];
  if (!scripts.length) err("index.html にインライン script がありません");
  for (const [i, match] of scripts.entries()) {
    try { new Function(match[1]); }
    catch (e) { err(`index.html のインライン script ${i + 1} に構文エラーがあります（${e.message}）`); }
  }
  if (scripts.length) console.log(`index.html：インライン script ${scripts.length}個の構文を確認`);
  for (const file of ["english-themes.js", "chains.js", "chain-walk.js"]) if (!html.includes(`<script src="${file}"></script>`)) err(`index.html に ${file} の読み込みがありません`);
  if (!/const keep = \{[^}]*subjects: state\.subjects[^}]*\}/.test(html)
      || !/state = \{ \.\.\.LinkChain\.fresh\(\), \.\.\.keep \}/.test(html)) {
    err("記録のリセット時に、えらんだ教科が保持されていません");
  }
  if (!/state = \{ \.\.\.LinkChain\.fresh\(\), \.\.\.keep \}; LinkChain\.save\(state\);\s*renderSettings\(\);/.test(html)) {
    err("記録のリセット後に設定表示を再描画していません");
  }
}

// ブラウザのかわり：読み込むファイルの場所を、手元のフォルダに置きかえる
const storage = {};
const ctx = {
  console, Math, JSON, Set, Map, Promise, Function,
  localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
  document: { head: { appendChild(s) {
    const file = s.src.startsWith("/ThinkTrace/") ? path.join(studyDir, s.src.slice("/ThinkTrace/".length)) : s.src.startsWith("/GeoDrill/") ? path.join(geoDir, s.src.slice("/GeoDrill/".length)) : s.src.startsWith("data/") ? path.join(root, s.src) : null;
    try { vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: file }); setTimeout(s.onload); } catch (e) { err(`${s.src} を読み込めません（${e.message}）`); setTimeout(s.onerror); }
  } }, createElement: () => ({}) },
  setTimeout,
};
vm.createContext(ctx);
for (const f of ["engine.js", "english-themes.js", "subjects/geography.js", "subjects/english.js", "subjects/history.js", "subjects/science.js", "subjects/civics.js", "subjects/kokugo.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
// geography.js は Function(...) で変数を探すので、同じ文脈で動くようにする
ctx.Function = (...a) => vm.runInContext(`(function(){ ${a[a.length - 1]} })`, ctx);

const LC = vm.runInContext("LinkChain", ctx), ENGLISH_THEMES = vm.runInContext("ENGLISH_THEMES", ctx);
const loaded = [];
for (const s of LC.subjects) { if (await s.load()) loaded.push(s); else err(`教科「${s.name}」のデータを読み込めません`); }
const socialSubjects = loaded.filter(subject => subject.group === "social");
if (socialSubjects.map(subject => subject.id).sort().join("|") !== "civics|geography|history") err("地理・歴史・公民が、同じまとまり（social）で登録されていません");

const historyData = vm.runInContext("typeof historyQuestions !== 'undefined' ? historyQuestions : null", ctx);
if (!Array.isArray(historyData)) err("data/history.js の historyQuestions が読み込めません");
else {
  const dataIds = new Set(), historyPairs = new Set();
  for (const [i, item] of historyData.entries()) {
    const where = `data/history.js の ${i + 1}問目`;
    const allowed = new Set(["id", "type", "question", "choices", "answer", "point", "unit", "label"]);
    if (!item || typeof item !== "object" || Array.isArray(item)
      || Object.keys(item).some(key => !allowed.has(key))
      || typeof item.id !== "string" || !item.id
      || item.type !== "choice"
      || typeof item.question !== "string" || !item.question
      || !Array.isArray(item.choices) || item.choices.length !== 4 || item.choices.some(c => typeof c !== "string")
      || typeof item.answer !== "string" || typeof item.point !== "string" || !item.point
      || new Set(item.choices).size !== 4
      || item.question.includes(item.answer)
      || (item.unit !== undefined && (typeof item.unit !== "string" || !item.unit))
      || (item.label !== undefined && (typeof item.label !== "string" || !item.label.trim()))) {
      err(`${where}：{ id, type:"choice", question, choices, answer, point, unit? } の形ではありません`);
      continue;
    }
    if (!item.choices.includes(item.answer)) err(`${where}：choices に answer がありません`);
    if (dataIds.has(item.id)) err(`${where}：id「${item.id}」が重複しています`);
    const pair = item.question + "\u0000" + item.answer;
    if (historyPairs.has(pair)) err(`${where}：問題文と答えの組み合わせが重複しています`);
    historyPairs.add(pair);
    dataIds.add(item.id);
  }
  for (const id of ["h038","h039","h040","h041","h042","h043","h044","h045","h046","h047","h048","h049","h050","h051","h052","h053","h054","h055","h056","h057","h058","h059","h060","h061","h062","h063","h064","h065"]) {
    if (!historyData.some(item => item.id === id)) err(`歴史：追加問題 ${id} がありません`);
  }
  console.log(`歴史データ：${historyData.length}問、形式・正解選択肢・id 重複なし`);
  const h060 = historyData.find(item => item.id === "h060");
  if (!h060 || h060.answer !== "木の実" || ["稲", "鉄器", "青銅器"].some(choice => !h060.choices.includes(choice))) err("h060：縄文・弥生時代の違いで考えられる選択肢になっていません");
  const h065 = historyData.find(item => item.id === "h065");
  if (!h065 || h065.answer !== "関東大震災" || !h065.question.includes("1923年")) err("h065：標準的な関東大震災の問題になっていません");
}
const scienceData = vm.runInContext("typeof scienceQuestions !== 'undefined' ? scienceQuestions : null", ctx);
if (!Array.isArray(scienceData)) err("data/science.js の scienceQuestions が読み込めません");
else {
  const dataIds = new Set(), sciencePairs = new Set();
  for (const [i, item] of scienceData.entries()) {
    const where = `data/science.js の ${i + 1}問目`;
    const allowed = new Set(["id", "type", "question", "choices", "answer", "point", "unit"]);
    if (!item || typeof item !== "object" || Array.isArray(item)
      || Object.keys(item).some(key => !allowed.has(key))
      || typeof item.id !== "string" || !/^s\d{3}$/.test(item.id)
      || item.type !== "choice"
      || typeof item.question !== "string" || !item.question.trim()
      || !Array.isArray(item.choices) || item.choices.length !== 4
      || item.choices.some(c => typeof c !== "string" || !c.trim())
      || new Set(item.choices).size !== 4
      || typeof item.answer !== "string" || typeof item.point !== "string" || !item.point.trim()
      || (item.unit !== undefined && (typeof item.unit !== "string" || !item.unit.trim()))) {
      err(`${where}：{ id, type:"choice", question, choices[4], answer, point, unit? } の形ではありません`);
      continue;
    }
    if (!item.choices.includes(item.answer)) err(`${where}：choices に answer がありません`);
    if (item.question.includes(item.answer)) err(`${where}：問題文に答えが含まれています`);
    if (dataIds.has(item.id)) err(`${where}：id「${item.id}」が重複しています`);
    const pair = item.question + "\\u0000" + item.answer;
    if (sciencePairs.has(pair)) err(`${where}：問題文と答えの組み合わせが重複しています`);
    sciencePairs.add(pair);
    dataIds.add(item.id);
  }
  balanceRange("scienceDataCount", scienceData.length, `理科の問題数が目安の範囲外です（${scienceData.length}問）`);
  const expectedIds = Array.from({ length: scienceData.length }, (_, i) => `s${String(i + 1).padStart(3, "0")}`);
  if (scienceData.some((item, i) => item.id !== expectedIds[i])) err("理科の id が s001 から順番になっていません");
  console.log(`理科データ：${scienceData.length}問、形式・正解選択肢・id 重複なし`);
  for (const [id, answer] of [["s039","50％"],["s040","55°"],["s041","5,000Pa"],["s043","6m/s"],["s044","2.7g/cm³"],["s045","12Ω"],["s046","50W"],["s047","中和"],["s048","水素"],["s049","変わらない"],["s050","5Ω"],["s051","小笠原気団"],["s052","蒸し暑い晴天"],["s053","日本列島"],["s054","太平洋プレート"],["s055","P波"],["s056","S波"],["s057","震度"],["s058","マグニチュード"]]) {
    if (scienceData.find(item => item.id === id)?.answer !== answer) err(`${id}：計算・基本事項の正解が想定と異なります`);
  }
  const s053 = scienceData.find(item => item.id === "s053");
  if (!s053 || s053.answer !== "日本列島" || !["日本海溝", "南西諸島", "朝鮮半島"].every(choice => s053.choices.includes(choice))) err("s053：日本周辺の地形を使った紛らわしい選択肢になっていません");
  const winterQuestion = scienceData.find(item => item.id === "s010");
  if (!winterQuestion || winterQuestion.answer !== "雪雲" || winterQuestion.choices.includes("積乱雲")) {
    err("s010：正解が「雪雲」であり、選択肢に「積乱雲」が含まれないことを確認できません");
  } else console.log("s010：正解は雪雲、積乱雲は選択肢に含まれません");
  const strengthened = new Map([
    ["s008", ["水蒸気", "水滴", "氷晶", "霧"]],
    ["s012", ["雲", "霧", "露", "霜"]],
    ["s017", ["公転", "自転", "日周運動", "年周運動"]],
    ["s021", ["海流", "潮流", "潮汐", "波"]],
  ]);
  for (const [id, choices] of strengthened) {
    const item = scienceData.find(q => q.id === id);
    if (!item || choices.some(choice => !item.choices.includes(choice))) err(`${id}：同じ単元の紛らわしい選択肢がそろっていません`);
  }
  for (const id of ["s039","s040","s041","s042","s043","s044","s045","s046","s047","s048","s049","s050"]) {
    if (!scienceData.some(q => q.id === id)) err(`${id}：追加した入試標準問題がありません`);
  }
}
const civicsData = vm.runInContext("typeof civicsQuestions !== 'undefined' ? civicsQuestions : null", ctx);
if (!Array.isArray(civicsData)) err("data/civics.js の civicsQuestions が読み込めません");
else {
  const dataIds = new Set(), pairs = new Set();
  const expectedIds = Array.from({ length: civicsData.length }, (_, i) => `c${String(i + 1).padStart(3, "0")}`);
  for (const [i, item] of civicsData.entries()) {
    const where = `data/civics.js の ${i + 1}問目`;
    const allowed = new Set(["id", "type", "question", "choices", "answer", "point", "unit", "label"]);
    if (!item || typeof item !== "object" || Array.isArray(item)
      || Object.keys(item).some(key => !allowed.has(key))
      || typeof item.id !== "string" || !/^c\d{3}$/.test(item.id)
      || item.type !== "choice"
      || typeof item.question !== "string" || !item.question.trim()
      || !Array.isArray(item.choices) || item.choices.length !== 4
      || item.choices.some(choice => typeof choice !== "string" || !choice.trim())
      || new Set(item.choices).size !== 4
      || typeof item.answer !== "string" || !item.answer.trim() || !item.choices.includes(item.answer)
      || typeof item.point !== "string" || !item.point.trim()
      || item.question.includes(item.answer)
      || (item.unit !== undefined && (typeof item.unit !== "string" || !item.unit.trim()))
      || (item.label !== undefined && (typeof item.label !== "string" || !item.label.trim()))) {
      err(`${where}：問題の形・正解・選択肢・label が正しくありません`);
      continue;
    }
    if (dataIds.has(item.id)) err(`${where}：id「${item.id}」が重複しています`);
    dataIds.add(item.id);
    const pair = item.question + "\\u0000" + item.answer;
    if (pairs.has(pair)) err(`${where}：問題文と答えの組み合わせが重複しています`);
    pairs.add(pair);
  }
  balanceRange("civicsDataCount", civicsData.length, `公民の問題数が目安の範囲外です（${civicsData.length}問）`);
  if (civicsData.some((item, i) => item.id !== expectedIds[i])) err("公民の id が c001 から順番になっていません");
  for (const [id, answer] of [["c051","水俣病"],["c052","循環型社会"],["c053","個人情報"],["c054","情報化社会"],["c055","生産要素"]]) {
    if (civicsData.find(item => item.id === id)?.answer !== answer) err(`${id}：環境・情報化社会の標準問題がありません`);
  }
  console.log(`公民データ：${civicsData.length}問、形式・正解選択肢・id 重複なし`);
}


const kokugoData = vm.runInContext("typeof kokugoQuestions !== 'undefined' ? kokugoQuestions : null", ctx);
if (!Array.isArray(kokugoData)) err("data/kokugo.js の kokugoQuestions が読み込めません");
else {
  const dataIds = new Set();
  const expectedIds = Array.from({ length: kokugoData.length }, (_, i) => `k${String(i + 1).padStart(3, "0")}`);
  for (const [i, item] of kokugoData.entries()) {
    const where = `data/kokugo.js の ${i + 1}問目`;
    const allowed = new Set(["id", "type", "question", "choices", "answer", "point", "unit", "label"]);
    if (!item || typeof item !== "object" || Array.isArray(item)
      || Object.keys(item).some(key => !allowed.has(key))
      || typeof item.id !== "string" || !/^k\d{3}$/.test(item.id)
      || item.type !== "choice"
      || typeof item.question !== "string" || !item.question.trim()
      || !Array.isArray(item.choices) || item.choices.length !== 4
      || item.choices.some(choice => typeof choice !== "string" || !choice.trim())
      || new Set(item.choices).size !== 4
      || typeof item.answer !== "string" || typeof item.point !== "string" || !item.point.trim()
      || item.question.includes(item.answer)
      || (item.unit !== undefined && (typeof item.unit !== "string" || !item.unit.trim()))
      || (item.label !== undefined && (typeof item.label !== "string" || !item.label.trim()))) {
      err(`${where}：問題データの形・選択肢・label が正しくありません`);
      continue;
    }
    if (!item.choices.includes(item.answer)) err(`${where}：choices に answer がありません`);
    if (dataIds.has(item.id)) err(`${where}：id「${item.id}」が重複しています`);
    dataIds.add(item.id);
  }
  balanceRange("kokugoDataCount", kokugoData.length, `国語の問題数が目安の範囲外です（${kokugoData.length}問）`);
  if (kokugoData.some((item, i) => item.id !== expectedIds[i])) err("国語の id が k001 から順番になっていません");
  const k012 = kokugoData.find(item => item.id === "k012");
  if (!k012 || k012.choices.includes("ころも") || k012.choices.includes("ねへん") || !k012.choices.includes("のぎへん") || !k012.choices.includes("いとへん")) err("k012：補の部首の選択肢が適切な部首名に修正されていません");
  const seasonalAnswers = new Map([["k052", "冬"], ["k053", "夏"], ["k054", "春"], ["k055", "夏"]]);
  for (const [id, answer] of seasonalAnswers) {
    const item = kokugoData.find(q => q.id === id);
    if (!item || item.answer !== answer || item.choices.join("|") !== "春|夏|秋|冬" || item.question.includes(answer)) err(`${id}：季語の季節を四季から選ぶ問題になっていません`);
  }
  const infoQuestions = new Map([
    ["k057", "でんたつ"],
    ["k058", "新聞や放送などで、社会の出来事を広く伝えること"],
    ["k059", "情報を伝えるための手段や仲立ちとなるもの"],
    ["k060", "離れた場所にいる相手と情報をやり取りすること"],
  ]);
  for (const [id, answer] of infoQuestions) {
    const item = kokugoData.find(q => q.id === id);
    if (!item || item.answer !== answer) err(`${id}：情報テーマの入試標準問題がありません`);
  }
  console.log(`国語データ：${kokugoData.length}問、形式・正解選択肢・id 重複なし`);
}

const kanjiData = vm.runInContext("typeof kanjiQuestions !== 'undefined' ? kanjiQuestions : null", ctx);
if (!Array.isArray(kanjiData)) err("data/kanji.js の kanjiQuestions が読み込めません");
else {
  const dataIds = new Set(), unitCounts = new Map();
  const elementaryKanji = new Set([..."一右雨円王音下火花貝学気九休玉金空月犬見五口校左三山子四糸字耳七車手十出女小上森人水正生青夕石赤千川先早草足村大男竹中虫町天田土二日入年白八百文木本名目立力林六引羽雲園遠何科夏家歌画回会海絵外角楽活間丸岩顔汽記帰弓牛魚京強教近兄形計元言原戸古午後語工公広交光考行高黄合谷国黒今才細作算止市矢姉思紙寺自時室社弱首秋週春書少場色食心新親図数西声星晴切雪船線前組走多太体台地池知茶昼長鳥朝直通弟店点電刀冬当東答頭同道読内南肉馬売買麦半番父風分聞米歩母方北毎妹万明鳴毛門夜野友用曜来里理話悪安暗医委意育員院飲運泳駅央横屋温化荷界開階寒感漢館岸起期客究急級宮球去橋業曲局銀区苦具君係軽血決研県庫湖向幸港号根祭皿仕死使始指歯詩次事持式実写者主守取酒受州拾終習集住重宿所暑助昭消商章勝乗植申身神真深進世整昔全相送想息速族他打対待代第題炭短談着注柱丁帳調追定庭笛鉄転都度投豆島湯登等動童農波配倍箱畑発反坂板皮悲美鼻筆氷表秒病品負部服福物平返勉放味命面問役薬由油有遊予羊洋葉陽様落流旅両緑礼列練路和愛案以衣位茨印英栄媛塩岡億加果貨課芽賀改械害街各覚潟完官管関観願岐希季旗器機議求泣給挙漁共協鏡競極熊訓軍郡群径景芸欠結建健験固功好香候康佐差菜最埼材崎昨札刷察参産散残氏司試児治滋辞鹿失借種周祝順初松笑唱焼照城縄臣信井成省清静席積折節説浅戦選然争倉巣束側続卒孫帯隊達単置仲沖兆低底的典伝徒努灯働特徳栃奈梨熱念敗梅博阪飯飛必票標不夫付府阜富副兵別辺変便包法望牧末満未民無約勇要養浴利陸良料量輪類令冷例連老労録圧囲移因永営衛易益液演応往桜可仮価河過快解格確額刊幹慣眼紀基寄規喜技義逆久旧救居許境均禁句型経潔件険検限現減故個護効厚耕航鉱構興講告混査再災妻採際在財罪殺雑酸賛士支史志枝師資飼示似識質舎謝授修述術準序招証象賞条状常情織職制性政勢精製税責績接設絶祖素総造像増則測属率損貸態団断築貯張停提程適統堂銅導得毒独任燃能破犯判版比肥非費備評貧布婦武復複仏粉編弁保墓報豊防貿暴脈務夢迷綿輸余容略留領歴胃異遺域宇映延沿恩我灰拡革閣割株干巻看簡危机揮貴疑吸供胸郷勤筋系敬警劇激穴券絹権憲源厳己呼誤后孝皇紅降鋼刻穀骨困砂座済裁策冊蚕至私姿視詞誌磁射捨尺若樹収宗就衆従縦縮熟純処署諸除承将傷障蒸針仁垂推寸盛聖誠舌宣専泉洗染銭善奏窓創装層操蔵臓存尊退宅担探誕段暖値宙忠著庁頂腸潮賃痛敵展討党糖届難乳認納脳派拝背肺俳班晩否批秘俵腹奮並陛閉片補暮宝訪亡忘棒枚幕密盟模訳郵優預幼欲翌乱卵覧裏律臨朗論"]);
  for (const [i,item] of kanjiData.entries()) {
    const where = `data/kanji.js の ${i+1}問目`;
    const allowed = new Set(["id","type","question","choices","answer","point","unit","label","kanji"]);
    if (!item || typeof item!=="object" || Array.isArray(item) || Object.keys(item).some(key=>!allowed.has(key))
      || typeof item.id!=="string" || !/^kj\d{3}$/.test(item.id) || item.type!=="choice"
      || typeof item.question!=="string" || !item.question.trim() || !Array.isArray(item.choices) || item.choices.length!==4
      || item.choices.some(choice=>typeof choice!=="string"||!choice.trim()) || new Set(item.choices).size!==4
      || typeof item.answer!=="string" || !item.answer.trim() || item.choices.filter(choice=>choice===item.answer).length!==1
      || typeof item.point!=="string" || !item.point.trim() || item.question.includes(item.answer)
      || typeof item.kanji!=="string" || [...item.kanji].length!==1
      || !["漢字（読み）","漢字（書き）","漢字（部首）","漢字（組み立て）"].includes(item.unit)) {
      err(`${where}：問題の形・正解・対象漢字・unit が正しくありません`); continue;
    }
    if(dataIds.has(item.id)) err(`${where}：id「${item.id}」が重複しています`);
    dataIds.add(item.id); unitCounts.set(item.unit,(unitCounts.get(item.unit)||0)+1);
  }
  const expectedIds=Array.from({length:kanjiData.length},(_,i)=>`kj${String(i+101).padStart(3,"0")}`);
  if(kanjiData.length<90||kanjiData.length>110) err(`漢字問題の数が90〜110問ではありません（${kanjiData.length}問）`);
  if(kanjiData.some((item,i)=>item.id!==expectedIds[i])) err("漢字問題の id が kj101 から順番になっていません");
  if(elementaryKanji.size!==1026) err(`小学校配当漢字の検査データが1026字ではありません（${elementaryKanji.size}字）`);
  const elementaryCount=kanjiData.filter(item=>elementaryKanji.has(item.kanji)).length;
  const elementaryRatio=elementaryCount/Math.max(1,kanjiData.length);
  console.log(`小学校配当漢字：${elementaryCount}/${kanjiData.length}問（${(elementaryRatio*100).toFixed(1)}%）`);
  if(elementaryRatio>0.20) err(`小学校配当漢字が20%を超えています（${(elementaryRatio * 100).toFixed(1)}%）`);
  const expectedUnits={"漢字（読み）":40,"漢字（書き）":40,"漢字（部首）":10,"漢字（組み立て）":10};
  const expectedRadicals = new Map([["輸","くるまへん"],["鋼","かねへん"],["闘","もんがまえ"],["壁","つち"],["惑","こころ"],["織","いとへん"],["鏡","かねへん"],["潔","さんずい"],["燃","ひへん"],["魅","おに"]]);
  for(const [kanji,answer] of expectedRadicals){const item=kanjiData.find(q=>q.kanji===kanji&&q.unit==="漢字（部首）");if(!item||item.answer!==answer)err(`漢字「${kanji}」の部首が正しくありません（期待：${answer}）`);}
  const expectedStructures=new Map([["優劣","反対の意味の字を重ねる"],["興亡","反対の意味の字を重ねる"],["是非","反対の意味の字を重ねる"],["盛衰","反対の意味の字を重ねる"],["疲労","似た意味の字を重ねる"],["損傷","似た意味の字を重ねる"],["日没","主語と述語の関係"],["就任","下の字が上の字の目的・対象を表す"],["地震","主語と述語の関係"],["激増","上の字が下の字を修飾する"]]);
  for(const [term,answer] of expectedStructures){const item=kanjiData.find(q=>q.unit==="漢字（組み立て）"&&q.question.includes("「"+term+"」"));if(!item||item.answer!==answer)err(`熟語「${term}」の組み立てが正しくありません（期待：${answer}）`);}


  for (const [unit,count] of Object.entries(expectedUnits)) if((unitCounts.get(unit)||0)!==count) err(`${unit}は${count}問にしてください（${unitCounts.get(unit)||0}問）`);
  const vocabularyUses=[];
  for(const item of kanjiData) {
    if(item.unit==="漢字（読み）") {
      const word=item.question.match(/傍線部「([^」]+)」/)?.[1];
      if(!word) err(`漢字問題 ${item.id}：読みの対象語を取り出せません`);
      else vocabularyUses.push({word,id:item.id});
    } else if(item.unit==="漢字（書き）") vocabularyUses.push({word:item.answer,id:item.id});
  }
  const readingWritingKanji=new Set(kanjiData.filter(item=>item.unit==="漢字（読み）"||item.unit==="漢字（書き）").map(item=>item.kanji));
  for(const item of kanjiData.filter(item=>item.unit==="漢字（部首）")) if(readingWritingKanji.has(item.kanji)) err(`部首問題 ${item.id} の対象字「${item.kanji}」が読み・書き問題と重複しています`);
  const vocabularySeen=new Map();
  for(const item of vocabularyUses) {
    if(vocabularySeen.has(item.word)) err(`読み・書きで同じ語「${item.word}」が重複しています（${vocabularySeen.get(item.word)}・${item.id}）`);
    else vocabularySeen.set(item.word,item.id);
  }
  const overlyAdvancedKanji=new Set([..."遡斬緻賂罷謀襲賄濫"]);
  for(const item of kanjiData) if([...item.question+item.answer+item.kanji].some(ch=>overlyAdvancedKanji.has(ch))) err(`漢字問題 ${item.id}：入試標準を超える難字が残っています`);

  if(kanjiData.filter(item=>item.unit==="漢字（読み）").some(item=>!item.question.includes("読み")||item.choices.some(choice=>!/^[ァ-ヶー]+$/.test(choice)))) err("読み問題の形式が正しくありません");
  if(kanjiData.filter(item=>item.unit==="漢字（書き）").some(item=>!item.question.includes("カタカナ"))) err("書き問題の形式が正しくありません");
  console.log(`漢字データ：${kanjiData.length}問、読み40・書き40・部首10・組み立て10`);
  const legacyIds=["kokugo:kj001","kokugo:kj093"], activeIds=new Set(kanjiData.map(item=>"kokugo:"+item.id));
  for(const id of legacyIds) if(activeIds.has(id)) err(`旧漢字 id ${id} が新データに残っています`);
}
const historySubject = LC.subjects.find(s => s.id === "history");
if (!historySubject) err("歴史の教科が登録されていません");
else {
  const historyQuestions = historySubject.questions();
  balanceRange("historyQuestionCount", historyQuestions.length, `歴史の問題が少なすぎます（${historyQuestions.length}問）`);
  for (const q of historyQuestions) if (!/^history:[a-z0-9-]+$/.test(q.id)) err(`歴史の問題 id が正しくありません（${q.id}）`);
  const historyByAnswer = answer => historyQuestions.find(q => q.label === answer);
  if (!historyByAnswer("佐渡島")?.explain.includes("佐渡は")) err("佐渡島の解説で、直轄地となった対象が正しく書かれていません");
  if (!historyByAnswer("安土城")?.choices.includes("大坂城") || historyByAnswer("安土城")?.choices.includes("大阪城")) err("安土城の誤答選択肢が当時の表記「大坂城」になっていません");
}
// s012 は雲と霧を区別する「上空」の語を含み、正解・解説とも矛盾しない。
{
  const s012 = Array.isArray(scienceData) && scienceData.find(item => item.id === "s012");
  if (!s012 || !/上空/.test(s012.question) || s012.answer !== "雲"
    || !s012.point.includes("上空") || !s012.point.includes("地表付近")) {
    err("s012 は雲と霧の違い（上空・地表付近）が問題文と解説で区別されていません");
  }
}
// 表示用 label は任意。あるときは、画面用の label に使う。
{
  const h040 = historySubject && historySubject.questions({ rnd: () => 0 }).find(q => q.id === "history:h040");
  const source = Array.isArray(historyData) && historyData.find(item => item.id === "h040");
  if (!h040 || !source || h040.label !== source.label || h040.label === source.answer) err("歴史の短い表示名 label が画面用の label に反映されていません");
}
const kokugoSubject = LC.subjects.find(s => s.id === "kokugo");
if (!kokugoSubject) err("国語の教科が登録されていません");
else {
  const questions = kokugoSubject.questions();
  balanceRange("kokugoQuestionPoolCount", questions.length, `国語の問題が少なすぎます（${questions.length}問）`);
  for (const q of questions) if (!/^kokugo:(?:k\d{3}|kj\d{3})$/.test(q.id)) err(`国語の問題 id が正しくありません（${q.id}）`);
}
// 国語データが読めない環境では、load() が false を返して教科を休む。
{
  const missingCtx = {
    console, Math, JSON, Set, Map, Promise, Function, setTimeout,
    document: { head: { appendChild(script) { setTimeout(script.onerror); } }, createElement: () => ({}) },
  };
  vm.createContext(missingCtx);
  for (const file of ["engine.js", "subjects/kokugo.js"]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), missingCtx, { filename: file });
  }
  const missingSubject = vm.runInContext("LinkChain", missingCtx).subjects[0];
  if (await missingSubject.load()) err("国語データが読み込めないときに、国語が休みになりません");
  else console.log("国語データが読めない場合：教科は休止");
}
const scienceSubject = LC.subjects.find(s => s.id === "science");
if (!scienceSubject) err("理科の教科が登録されていません");
else {
  const scienceQuestions = scienceSubject.questions();
  balanceRange("scienceDataCount", scienceQuestions.length, `理科の問題が少なすぎます（${scienceQuestions.length}問）`);
  for (const q of scienceQuestions) if (!/^science:s\d{3}$/.test(q.id)) err(`理科の問題 id が正しくありません（${q.id}）`);
}
// 理科データが読み込めない環境では、load() が false を返して教科を休む。
{
  const missingCtx = {
    console, Math, JSON, Set, Map, Promise, Function, setTimeout,
    document: { head: { appendChild(script) { setTimeout(script.onerror); } }, createElement: () => ({}) },
  };
  vm.createContext(missingCtx);
  for (const file of ["engine.js", "subjects/science.js"]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), missingCtx, { filename: file });
  }
  const missingLinkChain = vm.runInContext("LinkChain", missingCtx);
  const missingSubject = missingLinkChain.subjects[0];
  if (await missingSubject.load()) err("理科データが読み込めないときに、理科が休みになりません");
  else console.log("理科データが読めない場合：教科は休止");
}
// 理科も同じ id の2問目以降を除外し、先にある問題を残す。
if (scienceSubject && Array.isArray(scienceData) && scienceData.length) {
  const first = scienceData[0];
  const originalLength = scienceData.length;
  scienceData.push({ ...first, question: "重複 id の後続問題", answer: first.choices.find(choice => choice !== first.answer) });
  await scienceSubject.load();
  const deduped = scienceSubject.questions();
  const kept = deduped.find(q => q.id === `science:${first.id}`);
  if (deduped.length !== originalLength || !kept || kept.label !== first.answer) err("理科の load() で、同じ id の2問目以降が除外されていません");
  else console.log("理科の重複 id：先の問題だけを採用");
  scienceData.pop();
  await scienceSubject.load();
}
// load() は同じ id の後続問題を除外し、先に現れた問題を残す。
if (historySubject && Array.isArray(historyData) && historyData.length) {
  const first = historyData[0];
  const originalLength = historyData.length;
  historyData.push({
    ...first,
    question: "重複 id の後続問題",
    answer: first.choices.find(choice => choice !== first.answer),
  });
  await historySubject.load();
  const deduped = historySubject.questions();
  const kept = deduped.find(q => q.id === `history:${first.id}`);
  if (deduped.length !== originalLength || !kept || kept.label !== first.answer) {
    err("歴史の load() で、同じ id の2問目以降が除外されていません");
  } else {
    console.log("歴史の重複 id：先の問題だけを採用");
  }
  historyData.pop();
  await historySubject.load();
}
const civicsSubject = LC.subjects.find(s => s.id === "civics");
if (!civicsSubject) err("公民の教科が登録されていません");
else {
  const questions = civicsSubject.questions();
  if (questions.length < 58) err(`公民の問題が58問より少なくなっています（${questions.length}問）`);
  for (const q of questions) if (!/^civics:c\d{3}$/.test(q.id)) err(`公民の問題 id が正しくありません（${q.id}）`);
  console.log(`公民：${questions.length}問、civics:<id> を確認`);
}
// 公民データが読めない環境では、load() が false を返して教科を休む。
{
  const missingCtx = {
    console, Math, JSON, Set, Map, Promise, Function, setTimeout,
    document: { head: { appendChild(script) { setTimeout(script.onerror); } }, createElement: () => ({}) },
  };
  vm.createContext(missingCtx);
  for (const file of ["engine.js", "subjects/civics.js"]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), missingCtx, { filename: file });
  }
  const missingSubject = vm.runInContext("LinkChain", missingCtx).subjects[0];
  if (await missingSubject.load()) err("公民データが読み込めないときに、公民が休みになりません");
  else console.log("公民データが読めない場合：教科は休止");
}
const WORDS = vm.runInContext("typeof WORDS !== 'undefined' ? WORDS : []", ctx);
const validWords = WORDS.filter(w => w && /^[a-z]+$/.test(w.word) && w.ja);
const wordSet = new Set(WORDS.map(w => w.word));

// 英単語のなかま分け（誤答に使う）が、StudyDesk の単語リストにある語だけでできているか。
for (const [id, terms] of Object.entries(ENGLISH_THEMES)) {
  if (!Array.isArray(terms) || !terms.length || new Set(terms).size !== terms.length) err(`english-themes.js「${id}」：単語がないか、重なっています`);
  else for (const word of terms) if (!wordSet.has(word)) err(`english-themes.js「${id}」の英単語「${word}」が StudyDesk の単語リストにありません`);
}

{
  const englishSubject = loaded.find(s => s.id === "english");
  const display = w => w.proper ? w.word[0].toUpperCase() + w.word.slice(1) : w.word;
  const posParts = value => value.split("・");
  const shortJa = ja => ja.replace(/：.*/, "").trim();
  const meaningParts = ja => shortJa(ja).split(/[、,，・;；/／]/).map(part => part.trim()).filter(Boolean);
  const samePos = (a, b) => posParts(a.pos).some(pos => posParts(b.pos).includes(pos));
  const sharesMeaning = (a, b) => {
    const left = new Set(meaningParts(a.ja));
    return meaningParts(b.ja).some(part => left.has(part));
  };
  // 候補全体から、意味が重ならない単語を最大3語選べる数を求める。
  // 候補の並び順で3語を先に選んで打ち切ると、実際のランダム抽選と比較できない。
  const maxDisjointCount = candidates => {
    const meanings = candidates.map(candidate => new Set(meaningParts(candidate.ja)));
    const compatible = Array(candidates.length).fill(0n);
    let hasPair = false;
    // compatible[i] は、i より後ろにある「意味が重ならない候補」のビット集合。
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        if ([...meanings[i]].some(part => meanings[j].has(part))) continue;
        compatible[i] |= 1n << BigInt(j);
        hasPair = true;
      }
    }
    if (!hasPair) return candidates.length ? 1 : 0;
    // 互いに重ならない候補 i・j の両方と重ならない k があれば、最大3語。
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const jBit = 1n << BigInt(j);
        if ((compatible[i] & jBit) !== 0n && (compatible[i] & compatible[j]) !== 0n) return 3;
      }
    }
    return 2;
  };
  const scopes = [
    { label: "3級まで", grade: "3", grades: ["5", "4", "3"] },
  ];
  for (const scope of scopes) {
    const scopeWords = validWords.filter(w => scope.grades.includes(w.grade));
    // 固定乱数を渡し、検査結果が実行ごとのランダム抽選に左右されないようにする。
    const questions = englishSubject ? englishSubject.questions({ rnd: () => 0.37 }) : [];
    const byWord = new Map();
    for (const q of questions) {
      if (!byWord.has(q.word)) byWord.set(q.word, []);
      byWord.get(q.word).push(q);
    }
    const missingWords = scopeWords.filter(w => {
      const items = byWord.get(w.word) || [];
      return !items.some(q => q.id === "en:ja2en:" + w.word) || !items.some(q => q.id === "en:en2ja:" + w.word);
    });
    console.log("英語 " + scope.label + "：" + questions.length + "問／対象単語" + scopeWords.length + "語／4択不足" + missingWords.length + "語");
    if (missingWords.length) err("英語 " + scope.label + "：4択を作れない単語があります（" + missingWords.map(w => w.word).join("・") + "）");

    for (const q of questions) {
      const correct = scopeWords.find(w => w.word === q.word);
      if (!correct) {
        err("英語 " + scope.label + "「" + q.word + "」：選んだ級の範囲外の単語が問題に含まれています");
        continue;
      }
      const tags = Object.keys(ENGLISH_THEMES).filter(tag => ENGLISH_THEMES[tag].includes(correct.word));
      // 候補全体を級の範囲内で作る。意味が正解と重なる候補は対象外。
      const themedCandidates = scopeWords.filter(w => w.word !== correct.word
        && tags.some(tag => ENGLISH_THEMES[tag].includes(w.word))
        && !sharesMeaning(correct, w));
      const themedSamePos = themedCandidates.filter(w => samePos(w, correct));
      const wrongChoices = q.choices.filter((_, i) => i !== q.answer);
      const wrongWords = q.id.startsWith("en:ja2en:")
        ? wrongChoices.map(choice => scopeWords.find(w => display(w) === choice)).filter(Boolean)
        : wrongChoices.map(meaning => scopeWords.find(w => shortJa(w.ja) === meaning)).filter(Boolean);

      if (wrongChoices.length !== 3 || wrongWords.length !== 3
        || new Set(wrongChoices).size !== 3
        || wrongWords.some(w => !scopeWords.includes(w))) {
        err("英語「" + correct.word + "」：誤答に同じ意味または重複した選択肢があります");
        continue;
      }
      const allOptions = [correct, ...wrongWords];
      let overlaps = false;
      for (let i = 0; i < allOptions.length; i++) {
        for (let j = i + 1; j < allOptions.length; j++) {
          if (sharesMeaning(allOptions[i], allOptions[j])) overlaps = true;
        }
      }
      if (overlaps) {
        err("英語「" + correct.word + "」：正解・誤答の意味が重なっています");
        continue;
      }

      const expectedSamePos = maxDisjointCount(themedSamePos);
      const actualSamePos = wrongWords.filter(word => themedSamePos.some(candidate => candidate.word === word.word)).length;
      if (actualSamePos < expectedSamePos) err("英語「" + correct.word + "」：同じテーマ・同じ品詞の誤答候補が先に使われていません");

      const expectedAnyTheme = maxDisjointCount(themedCandidates);
      const actualAnyTheme = wrongWords.filter(word => themedCandidates.some(candidate => candidate.word === word.word)).length;
      if (actualAnyTheme < expectedAnyTheme) err("英語「" + correct.word + "」：同じテーマの不足分を同テーマ語で補えていません");
    }

    if (scope.grade === "3") {
      for (const word of ["sea", "ocean", "quickly", "slow"]) {
        const ja2en = questions.find(item => item.id === "en:ja2en:" + word);
        const en2ja = questions.find(item => item.id === "en:en2ja:" + word);
        if (!ja2en || !en2ja) { err("英語「" + word + "」の修正例題がありません"); continue; }
        console.log("英語 " + word + "（英→日）の選択肢：" + en2ja.choices.join("・"));
        console.log("英語 " + word + "（日→英）の選択肢：" + ja2en.choices.join("・"));
      }
      for (const word of ["snow", "river", "rain"]) {
        const q = questions.find(item => item.id === "en:ja2en:" + word);
        if (!q) { err("英語「" + word + "」の例題がありません"); continue; }
        console.log("英語 " + word + " の誤答例：" + q.choices.filter((_, i) => i !== q.answer).join("・"));
      }
    }
  }
  console.log("英語：5級・4級・3級の全単語で、同じ級のテーマ候補・品詞優先・意味の重なり・4択不足を検査");
}
// GeoDrill の問題 id（日本地理の id と重ならないかを確かめるため）
const geoIds = new Set();
for (const file of ["basics.js", "asia.js", "europe.js", "africa.js", "northAmerica.js", "southAmerica.js", "oceania.js", "timeProjection.js"]) {
  const source = fs.readFileSync(path.join(geoDir, "data", file), "utf8");
  for (const m of source.matchAll(/id:\s*"([A-Z]+\d+)"/g)) geoIds.add(m[1]);
}
const japanGeoData = vm.runInContext("typeof japanGeoQuestions !== 'undefined' ? japanGeoQuestions : null", ctx);
if (!Array.isArray(japanGeoData)) err("data/japan-geography.js の japanGeoQuestions が読み込めません");
else {
  const ids = new Set(), pairs = new Set();
  for (const [i, item] of japanGeoData.entries()) {
    const where = "data/japan-geography.js の " + (i + 1) + "問目";
    if (!item || typeof item !== "object" || Array.isArray(item)
      || Object.keys(item).some(key => !["id", "type", "question", "choices", "answer", "point", "unit", "label"].includes(key))
      || typeof item.id !== "string" || !/^jp\d{3}$/.test(item.id)
      || item.type !== "choice" || typeof item.question !== "string" || !item.question.trim()
      || !Array.isArray(item.choices) || item.choices.length !== 4
      || item.choices.some(choice => typeof choice !== "string" || !choice.trim())
      || new Set(item.choices).size !== 4 || typeof item.answer !== "string"
      || !item.choices.includes(item.answer) || typeof item.point !== "string" || !item.point.trim()
      || item.question.includes(item.answer)
      || (item.unit !== undefined && (typeof item.unit !== "string" || !item.unit.trim()))
      || (item.label !== undefined && (typeof item.label !== "string" || !item.label.trim()))) {
      err(where + "：問題データの形・選択肢・正解が正しくありません");
      continue;
    }
    if (ids.has(item.id) || geoIds.has(item.id)) err(where + "：GeoDrill または日本地理内で id「" + item.id + "」が重複しています");
    ids.add(item.id);
    const pair = item.question + "\u0000" + item.answer;
    if (pairs.has(pair)) err(where + "：問題文と答えの組み合わせが重複しています");
    pairs.add(pair);
  }
  balanceRange("japanGeographyDataCount", japanGeoData.length, "日本地理の問題数が目安の範囲外です（" + japanGeoData.length + "問）");
  const hydro = japanGeoData.find(item => item.id === "jp052");
  const hydroReason = japanGeoData.find(item => item.id === "jp053");
  if (!hydro || hydro.answer !== "山地を流れる川" || !hydro.question.includes("水力発電")
      || !hydroReason || hydroReason.answer !== "高低差を利用しやすいから") {
    err("jp052・jp053：水力発電の立地を問う日本地理問題がそろっていません");
  }
  console.log("日本地理データ：" + japanGeoData.length + "問、形式・正解・id・重複を確認");
  const geography = loaded.find(s => s.id === "geography");
  if (geography) {
    const allGeographyQuestions = geography.questions();
    const questions = allGeographyQuestions.filter(q => q.id.startsWith("jgeo:"));
    const worldPairs = new Set(allGeographyQuestions.filter(q => q.id.startsWith("geo:")).map(q => q.prompt + "\\u0000" + q.choices[q.answer]));
    for (const q of questions) {
      if (worldPairs.has(q.prompt + "\\u0000" + q.choices[q.answer])) err(q.id + "：GeoDrill の問題と問題文・正解が重複しています");
    }
    const worldQuestions = allGeographyQuestions.filter(q => q.id.startsWith("geo:"));
    // GeoDrill の問題は増えていくので、下限だけを確かめる（2026-12-25 持ち主の決定。減ったときは読み込みの失敗などを疑う）
    if (worldQuestions.length < 47) err("世界地理の問題数が47問より少なくなっています（" + worldQuestions.length + "問）");
  }
}

// GeoDrill と日本地理のどちらか一方が読めない場合も、地理を続けられることを単体確認。
{
  const geographySource = fs.readFileSync(path.join(root, "subjects/geography.js"), "utf8");
  const makeContext = (worldAvailable, japanAvailable) => {
    const subjectList = [];
    const fake = {
      subjects: subjectList,
      addSubject: subject => subjectList.push(subject),
      loadScript: async () => false,
      validUniqueChoiceItems: items => items.filter(item => item && item.type === "choice" && item.choices?.includes(item.answer)),
    };
    const testCtx = { LinkChain: fake, console, Function };
    vm.createContext(testCtx);
    const sample = Array.from({ length: 10 }, (_, i) => ({ id: "T" + i, type: "choice", question: "世界地理の問題 " + i, choices: ["正解" + i, "誤答A", "誤答B", "誤答C"], answer: "正解" + i, point: "確認用" }));
    for (const name of ["basics", "asia", "europe", "africa", "northAmerica", "southAmerica", "oceania", "timeProjection"]) {
      testCtx[name] = worldAvailable && name === "basics" ? sample : [];
    }
    if (japanAvailable) testCtx.japanGeoQuestions = sample.map((q, i) => ({ ...q, id: "jp" + String(i + 1).padStart(3, "0") }));
    testCtx.Function = (...args) => vm.runInContext("(function(){ " + args[args.length - 1] + " })", testCtx);
    vm.runInContext(geographySource, testCtx);
    return subjectList[0];
  };
  const japanMissing = makeContext(true, false);
  const worldMissing = makeContext(false, true);
  if (!await japanMissing.load() || japanMissing.questions().filter(q => q.id.startsWith("geo:")).length !== 10) err("日本地理データが読めないとき、GeoDrill だけで地理を続けられません");
  if (!await worldMissing.load() || worldMissing.questions().filter(q => q.id.startsWith("jgeo:")).length !== 10) err("GeoDrill が読めないとき、日本地理だけで地理を続けられません");
  console.log("地理の片方だけ読み込み：日本地理なし／GeoDrillなしの両方で継続を確認");
}

const englishMeaningParts = ja => String(ja || "").replace(/：.*/, "").split(/[、,，・;；/／]/).map(part => part.trim()).filter(Boolean);
const englishMeaningsOverlap = (a, b) => {
  const parts = new Set(englishMeaningParts(a));
  return englishMeaningParts(b).some(part => parts.has(part));
};
const englishDisplay = w => w.proper ? w.word[0].toUpperCase() + w.word.slice(1) : w.word;
for (const grade of ["3"]) { // 英単語の級は選ばず、いつも5級・4級・3級の全単語を使う
  const pool = loaded.flatMap(s => s.questions());
  const englishQuestions = pool.filter(q => q.subject === "english");
  for (const q of englishQuestions) {
    const sourceWord = WORDS.find(word => word.word === q.word);
    if (!sourceWord || q.grade !== sourceWord.grade) {
      err(`${q.id}（${grade}級まで）：StudyDesk の級と一致していません`);
    }
  }
  let overlappingChoices = 0;
  for (const q of englishQuestions) {
    const meanings = q.id.startsWith("en:ja2en:")
      ? q.choices.map(choice => WORDS.find(w => englishDisplay(w) === choice)?.ja)
      : q.choices;
    if (meanings.length !== 4 || meanings.some(meaning => !meaning)) {
      err(`${q.id}（${grade}級まで）：英語の選択肢から意味を取り出せません`);
      continue;
    }
    for (let i = 0; i < meanings.length; i++) {
      for (let j = i + 1; j < meanings.length; j++) {
        if (englishMeaningsOverlap(meanings[i], meanings[j])) {
          overlappingChoices++;
          err(`${q.id}（${grade}級まで）：選択肢「${meanings[i]}」と「${meanings[j]}」の意味が重なっています`);
        }
      }
    }
  }
  const eligibleGrades = grade === "5" ? ["5"] : grade === "4" ? ["5", "4"] : ["5", "4", "3"];
  const eligibleWords = WORDS.filter(w => eligibleGrades.includes(w.grade));
  const includedWords = new Set(englishQuestions.map(q => q.word));
  const insufficientWords = eligibleWords.filter(w => !includedWords.has(w.word));
  console.log(`英語・${grade}級まで：${englishQuestions.length}/${eligibleWords.length * 2}問、4択を作れない単語 ${insufficientWords.length}語、意味の重なり ${overlappingChoices}件`);
  const ids = new Set();
  for (const q of pool) {
    const where = `${q.id}（${grade}級の設定）`;
    if (ids.has(q.id)) err(`${where}：問題の id が重なっています`); ids.add(q.id);
    if (!q.prompt || !q.explain || !q.label) err(`${where}：問題文・解説・名前のどれかがありません`);
    if (!Array.isArray(q.choices) || q.choices.length !== 4 || new Set(q.choices).size !== 4) err(`${where}：答えの候補が4つ（ちがうもの）になっていません`);
    if (!(q.answer >= 0 && q.answer < q.choices.length)) err(`${where}：正解の番号が正しくありません`);
  }
  if (ids.size !== pool.length) err(`${grade}級の設定：問題 id に重複があります（${pool.length - ids.size}件）`);
  else console.log(`  問題 id：${ids.size}件、重複なし`);
  const by = id => pool.filter(q => q.subject === id);
  console.log(`${grade}級の設定：${loaded.map(s => `${s.name} ${by(s.id).length}問`).join("・")}`);
}

// 古い記録（前の選び方のころの linkChainV1）を読んでも、学習の記録が消えないことを確かめる。
{
  const old = { v: 1, combo: 3, best: 9, links: 40, attempts: 120, recent: ["雲"], recentIds: ["science:s012"], subjects: ["science"], grade: "4", weakEnabled: false,
    due: { "geo:A1": 130 }, miss: { "geo:A1": 1 }, themeRecent: [["sea"]], modeRecent: ["link"], reviewScheduleVersion: 2 };
  storage[LC.KEY] = JSON.stringify(old);
  const s = LC.load();
  for (const key of ["combo", "best", "links", "attempts", "recent", "recentIds", "subjects", "due", "miss"]) {
    if (JSON.stringify(s[key]) !== JSON.stringify(old[key])) err(`古い記録の ${key} が、読み込みで変わっています`);
  }
  if (JSON.stringify([s.seenOn, s.trail]) !== "[{},[]]") err("古い記録に seenOn・trail の初期値が補われていません");
  if (["grade", "weakEnabled", "themeRecent", "modeRecent"].some(key => key in s)) err("使わなくなった項目が、記録に残っています");
  const backup = vm.runInNewContext(fs.readFileSync(path.join(root, "backup.js"), "utf8") + "\nLinkChainBackup");
  for (const state of [LC.fresh(), s]) if (!backup.parse(backup.create(JSON.parse(JSON.stringify(state)))).ok) err("記録を書き出したバックアップが、読み込める形になっていません");
  storage[LC.KEY] = "こわれた記録";
  if (JSON.stringify(LC.load()) !== JSON.stringify(LC.fresh())) err("こわれた記録のとき、はじめからになっていません");
  delete storage[LC.KEY];
}

// つながりの線（chains.js）：問題どうしを1本ずつつなぐデータを確かめる。画面の出題（chain-walk.js）が使う。
chainCheck: {
  const chainsSrc = fs.readFileSync(path.join(root, "chains.js"), "utf8");
  const chainCtx = {};
  vm.createContext(chainCtx);
  vm.runInContext(chainsSrc.replace(/^const (LINK_CHAINS|START_QUESTIONS)/gm, "var $1"), chainCtx);
  const chains = chainCtx.LINK_CHAINS, starts = chainCtx.START_QUESTIONS;
  const all = loaded.flatMap(s => s.questions());
  const byId = new Map(all.map(q => [q.id, q]));
  const groupOf = q => loaded.find(s => s.id === q.subject)?.group || q.subject;
  const answerOf = q => q.subject === "english" ? q.choices[q.answer] : q.choices[q.answer];
  // 問題がないとき、どこを見ればよいか
  const sourceOf = id => String(id).startsWith("geo:") ? "GeoDrill の data/" : String(id).startsWith("en:") ? "StudyDesk の shared/words.js" : "LinkChain の data/";
  const out = new Map(), inn = new Map(), whyOf = new Map();
  const addEdge = (a, b, why, where) => {
    if (a === b) { err(`chains.js ${where}：同じ問題どうしの線があります（${a}）`); return; }
    if (!out.has(a)) out.set(a, new Set());
    if (!inn.has(b)) inn.set(b, new Set());
    if (out.get(a).has(b)) err(`chains.js ${where}：同じ線が2回あります（${a} → ${b}）`);
    out.get(a).add(b); inn.get(b).add(a); whyOf.set(`${a}→${b}`, why);
  };
  if (!Array.isArray(chains) || !chains.length) err("chains.js：LINK_CHAINS がありません");
  else {
    const ids = new Set();
    let missing = false;
    chains.forEach((chain, ci) => {
      const where = `${chain.id || ci}`;
      if (!chain.id || ids.has(chain.id)) err(`chains.js：線の id がないか重なっています（${where}）`);
      ids.add(chain.id);
      if (!Array.isArray(chain.steps) || chain.steps.length < 2) { err(`chains.js ${where}：steps が2問未満です`); return; }
      chain.steps.forEach((step, si) => {
        const q = byId.get(step.q);
        if (!q) { missing = true; err(`chains.js ${where} の${si + 1}問目：問題がありません（${step.q}）。${sourceOf(step.q)} で、消した・名前や id を変えた・使えない形にした、のどれかです`); return; }
        if (si === 0) { if (step.why) err(`chains.js ${where}：最初の問題には why を書きません（${step.q}）`); return; }
        const why = String(step.why || "");
        if (!why.trim()) err(`chains.js ${where} の${si + 1}問目：つながりの理由（why）がありません（${step.q}）`);
        if (why.length > 30) err(`chains.js ${where} の${si + 1}問目：理由が30字をこえています（${why}）`);
        const answer = String(answerOf(q));
        if (answer && why.toLowerCase().includes(answer.toLowerCase())) err(`chains.js ${where} の${si + 1}問目：理由に正解（${answer}）が入っています`);
        addEdge(chain.steps[si - 1].q, step.q, why, where);
      });
    });
    // 問題がない所では線が切れているので、ここから先の検査（輪の形・出題の試算）はできない。上のエラーだけを出す。
    if (missing) { console.log("つながりの線（chains.js）：線にある問題が見つからないので、輪の形と出題の試算は調べていません"); break chainCheck; }
    const nodes = new Set([...out.keys(), ...inn.keys()]);
    // 最初の問題と最後の問題が同じ線は大きな輪。ほかの線は分かれ道で、ほかの線の上の問題から分かれて、ほかの線の上の問題に合流する。
    const isLoop = chain => chain.steps.length > 2 && chain.steps[0].q === chain.steps[chain.steps.length - 1].q;
    if (!isLoop(chains[0])) err(`chains.js：最初の線（${chains[0].id}）が輪になっていません`);
    const onOther = (chainIndex, qid) => chains.some((c, i) => i !== chainIndex && c.steps.some(s => s.q === qid));
    chains.forEach((chain, i) => {
      if (isLoop(chain)) return;
      const steps = chain.steps;
      if (!onOther(i, steps[0].q)) err(`chains.js ${chain.id}：分かれ道の始まり（${steps[0].q}）が、ほかの線の上にありません`);
      if (!onOther(i, steps[steps.length - 1].q)) err(`chains.js ${chain.id}：分かれ道の終わり（${steps[steps.length - 1].q}）が、ほかの線の上にありません`);
    });
    // 輪どうしは分かれ道でつながり、どの問題からでも、ほかのすべての問題へ線をたどって行ける。
    const reach = start => { const seen = new Set([start]), queue = [start]; while (queue.length) { for (const n of out.get(queue.shift()) || []) if (!seen.has(n)) { seen.add(n); queue.push(n); } } return seen; };
    const firstNode = chains[0].steps[0].q;
    const fromFirst = reach(firstNode);
    const toFirst = [...nodes].filter(id => reach(id).has(firstNode));
    if (fromFirst.size !== nodes.size || toFirst.length !== nodes.size) err(`chains.js：線がつながっていない問題があります（最初の問題から行ける ${fromFirst.size}問・もどれる ${toFirst.length}問／全${nodes.size}問）`);
    // 1問のつながりは1〜3本。どの問題からも先へ進め、どこからか入ってこられる。
    for (const id of nodes) {
      const o = out.get(id)?.size || 0, n = inn.get(id)?.size || 0;
      if (!o) err(`chains.js：${id} から先へ進む線がありません`);
      if (!n) err(`chains.js：${id} に入ってくる線がありません`);
      const neighbors = new Set([...(out.get(id) || []), ...(inn.get(id) || [])]);
      if (neighbors.size > 3) err(`chains.js：${id} のつながりが3本をこえています（${neighbors.size}本）`);
    }
    // 同じ英単語は、英→日・日→英のどちらか1回だけ使う。
    const englishWords = new Map();
    for (const id of nodes) {
      const q = byId.get(id);
      if (q?.subject !== "english") continue;
      if (englishWords.has(q.word)) err(`chains.js：英単語 ${q.word} が2回使われています（${englishWords.get(q.word)}・${id}）`);
      englishWords.set(q.word, id);
    }
    // 線には、4級・5級のやさしい単語を使わない。級は StudyDesk で変わることがあるので、警告にする。
    const easyWords = [...nodes].map(id => byId.get(id)).filter(q => q?.subject === "english" && q.grade !== "3");
    if (easyWords.length) warnings.push(`chains.js：線に3級でない英単語が${easyWords.length}語あります（${easyWords.map(q => `${q.word} ${q.grade}級`).join("・")}）`);
    // 始まりの問題（START_QUESTIONS）：線の上にあり、重ならず、社会と理科の両方から選べる。
    if (!Array.isArray(starts) || !starts.length) err("chains.js：START_QUESTIONS がありません");
    else {
      if (new Set(starts).size !== starts.length) err("chains.js：START_QUESTIONS に同じ問題が2回あります");
      for (const id of starts) if (!nodes.has(id)) err(`chains.js：START_QUESTIONS の ${id} が、線の上にありません`);
      const startGroups = new Set(starts.filter(id => byId.has(id)).map(id => groupOf(byId.get(id))));
      if (startGroups.size < 2) err("chains.js：START_QUESTIONS は、2つ以上のまとまりから選んでください");
    }
    // 小さな輪を作らない：どの問題からたどっても、元にもどるまで100問以上。
    let shortest = Infinity, shortestFrom = "";
    for (const start of nodes) {
      const dist = new Map([[start, 0]]), queue = [start];
      while (queue.length) {
        const cur = queue.shift();
        for (const next of out.get(cur) || []) {
          if (next === start) { if (dist.get(cur) + 1 < shortest) { shortest = dist.get(cur) + 1; shortestFrom = start; } continue; }
          if (!dist.has(next)) { dist.set(next, dist.get(cur) + 1); queue.push(next); }
        }
      }
    }
    if (shortest < 100) err(`chains.js：${shortest}問で元にもどる小さな輪があります（${shortestFrom} から）`);
    // 同じまとまり（社会は地理・歴史・公民で1つ）が線の上で続くのは5問まで。
    let longestRun = 0, longestRunAt = "";
    const runFrom = (id, group, depth) => {
      if (depth > 6) return depth;
      let best = depth;
      for (const next of out.get(id) || []) if (groupOf(byId.get(next)) === group) best = Math.max(best, runFrom(next, group, depth + 1));
      return best;
    };
    for (const id of nodes) {
      const run = runFrom(id, groupOf(byId.get(id)), 1);
      if (run > longestRun) { longestRun = run; longestRunAt = id; }
    }
    if (longestRun > 5) err(`chains.js：同じまとまりが${longestRun}問以上続く線があります（${longestRunAt} から）`);
    const groupCounts = {};
    for (const id of nodes) { const g = groupOf(byId.get(id)); groupCounts[g] = (groupCounts[g] || 0) + 1; }
    const branchPoints = [...nodes].filter(id => (out.get(id)?.size || 0) > 1).length, loopCount = chains.filter(isLoop).length;
    console.log(`つながりの線（chains.js）：${chains.length}本（大きな輪${loopCount}本）・${nodes.size}問・分かれ道${branchPoints}か所・いちばん小さな輪 ${shortest}問・同じまとまりの連続 最長${longestRun}問`);
    // 画面と同じ選び方（chain-walk.js）で、1日100問を10日続けたときの出方。新しい検査なので警告だけ。
    vm.runInContext(fs.readFileSync(path.join(root, "chain-walk.js"), "utf8").replace(/^const ChainWalk/m, "var ChainWalk"), chainCtx);
    const walk = chainCtx.ChainWalk, next = walk.graph(chains), pool = [...nodes].map(id => byId.get(id)).filter(Boolean);
    const walked = { total: 0, repeated: 0, linked: 0, stopped: 0, streak: 0, groups: {} };
    for (let seed = 1; seed <= 20; seed++) {
      let value = seed * 7919, streak = 0, lastGroup;
      const rnd = () => (value = (value * 16807) % 2147483647) / 2147483647, state = LC.fresh();
      for (let d = 1; d <= 10; d++) {
        const day = `2027-01-${String(d).padStart(2, "0")}`, today = new Set();
        for (let i = 0; i < 100; i++) {
          const picked = walk.pick({ next, pool, lastId: state.recentIds[state.recentIds.length - 1] || null, lastGroup, state, day, rnd, groupOf, starts });
          if (!picked) { walked.stopped++; break; }
          const group = groupOf(picked.q);
          streak = group === lastGroup ? streak + 1 : 1; lastGroup = group;
          walked.streak = Math.max(walked.streak, streak);
          walked.total++; walked.groups[group] = (walked.groups[group] || 0) + 1;
          if (today.has(picked.q.id)) walked.repeated++;
          today.add(picked.q.id);
          if (picked.mode === "link") walked.linked++;
          walk.record(state, picked.q, { ok: rnd() < 0.8, mode: picked.mode, day });
        }
      }
    }
    const linkedShare = walked.linked / walked.total;
    console.log(`  線にそった出題（1日100問×10日×20回）：直接つながる問題 ${(linkedShare * 100).toFixed(1)}%・同じ日の重複 ${walked.repeated}問・同じまとまりの連続 最長${walked.streak}問・${Object.entries(walked.groups).sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${(n / walked.total * 100).toFixed(0)}%`).join("／")}`);
    if (walked.repeated) warnings.push(`線にそった出題：同じ問題が同じ日に${walked.repeated}回重なりました`);
    if (walked.stopped) warnings.push(`線にそった出題：100問の前に問題がなくなった日が${walked.stopped}回ありました`);
    if (linkedShare < 0.95) warnings.push(`線にそった出題：直接つながる問題が${(linkedShare * 100).toFixed(1)}%です（目安95%以上）`);
    if (walked.streak > 5) warnings.push(`線にそった出題：同じまとまりが${walked.streak}問続きました（目安5問まで）`);
    console.log(`  まとまりごとの問題数：${Object.entries(groupCounts).sort((a, b) => b[1] - a[1]).map(([g, c]) => `${g} ${c}問（${Math.round(c / nodes.size * 100)}%）`).join("／")}`);
  }
}

console.log(`検査時間：${((Date.now() - checkStartedAt) / 1000).toFixed(1)}秒`);
console.log(`検査結果：エラー ${errors.length}件・警告 ${warnings.length}件`);
if (warnings.length) console.log("\n警告（出題バランス）\n" + warnings.map(s => "  ⚠ " + s).join("\n"));
if (errors.length) { console.error("\nエラー（データの正しさ・大幅な出題バランス逸脱）\n" + errors.map(s => "  ✗ " + s).join("\n")); process.exit(1); }
console.log("\nエラーはありません ✓");
