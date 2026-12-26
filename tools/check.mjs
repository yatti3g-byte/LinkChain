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
const balanceDelta = (key, value, message) => balanceRange(key, Math.abs(value), message);
const grade3Target = balanceTargets.ranges.englishGrade3;
if (classifyBalanceRange(grade3Target.max + 0.01, grade3Target) !== "warning"
  || classifyBalanceRange(grade3Target.max + balanceTargets.severeDeviation.ratio, grade3Target) !== "error") {
  errors.push("出題バランス判定の自己テストに失敗しました");
} else console.log("出題バランス判定の自己テスト：3級73%は警告、77%はエラー");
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
  if (!html.includes('<script src="word-links.js"></script>')) err("index.html に word-links.js の読み込みがありません");
  for (const file of ["chains.js", "chain-walk.js"]) if (!html.includes(`<script src="${file}"></script>`)) err(`index.html に ${file} の読み込みがありません`);
  if (!/const keep = \{[^}]*weakEnabled: state\.weakEnabled[^}]*\}/.test(html)
      || !/state = \{ \.\.\.LinkChain\.fresh\(\), \.\.\.keep \}/.test(html)) {
    err("記録のリセット時に weakEnabled が保持されていません");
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
for (const f of ["engine.js", "links.js", "word-links.js", "subjects/geography.js", "subjects/english.js", "subjects/history.js", "subjects/science.js", "subjects/civics.js", "subjects/kokugo.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
// geography.js は Function(...) で変数を探すので、同じ文脈で動くようにする
ctx.Function = (...a) => vm.runInContext(`(function(){ ${a[a.length - 1]} })`, ctx);

const LC = vm.runInContext("LinkChain", ctx), TAGS = vm.runInContext("LINK_TAGS", ctx), GEO_TAGS = vm.runInContext("GEO_TAGS", ctx);
const compareBeforeBalance = process.argv.includes("--compare-before-balance") || process.env.LINKCHAIN_COMPARE_BEFORE_BALANCE === "1";
const runExtendedSimulations = process.argv.includes("--extended-simulations");
const pickNextBeforeBalance = compareBeforeBalance ? vm.runInContext(
  fs.readFileSync(path.join(root, "tools/pick-next-before-balance.js"), "utf8") + "\npickNextBeforeBalance", ctx
) : null;
const loaded = [];
for (const s of LC.subjects) { if (await s.load()) loaded.push(s); else err(`教科「${s.name}」のデータを読み込めません`); }
const socialSubjects = loaded.filter(subject => subject.group === "social");
const groupTestPool = [
  ...socialSubjects.map(subject => ({ id: "group-test:" + subject.id, subject: subject.id, tags: [] })),
  { id: "group-test:science", subject: "science", tags: [] },
];
const groupTest = LC.pickNext({ pool: groupTestPool, last: null, state: LC.fresh(), weak: new Set(), rnd: () => 0.7 });
if (groupTest.q.subject !== "science") err("社会3分野が1グループとして数えられず、新しい知識の選択で社会が重複して数えられています");
const linkGroupTestPrevious = { id: "group-link:previous", subject: "english", tags: ["group-link"] };
const linkGroupTestPool = [
  linkGroupTestPrevious,
  ...socialSubjects.map(subject => ({ id: "group-link:" + subject.id, subject: subject.id, tags: ["group-link"] })),
  { id: "group-link:science", subject: "science", tags: ["group-link"] },
];
const linkGroupTest = LC.pickNext({ pool: linkGroupTestPool, last: linkGroupTestPrevious, state: LC.fresh(), weak: new Set(), rnd: () => 0.7 });
if (linkGroupTest.mode !== "link" || linkGroupTest.q.subject !== "science") {
  err("つながり候補で社会3分野が別々に数えられ、社会が過剰に選ばれています");
}

// 社会だけを選んだときも、グループ内の分野重みが新知識に反映される。
const socialMemberPool = socialSubjects.map(subject => ({ id: "social-member:" + subject.id, subject: subject.id, tags: [] }));
const socialMemberTest = LC.pickNext({ pool: socialMemberPool, last: null, state: LC.fresh(), weak: new Set(), rnd: () => 0.5 });
if (socialMemberTest.q.subject !== "civics") err("社会内の分野重みが新しい知識の選択に反映されていません");
// 社会だけがつながり候補のときも、同じ分野重みを適用する。
const socialLinkPrevious = { id: "social-member:previous", subject: "science", tags: ["social-member"] };
const socialLinkPool = [socialLinkPrevious, ...socialSubjects.map(subject => ({ id: "social-link:" + subject.id, subject: subject.id, tags: ["social-member"] }))];
const socialLinkTest = LC.pickNext({ pool: socialLinkPool, last: socialLinkPrevious, state: LC.fresh(), weak: new Set(), rnd: () => 0.5 });
if (socialLinkTest.mode !== "link" || socialLinkTest.q.subject !== "civics") err("社会内の分野重みがつながり候補の選択に反映されていません");
// 社会だけを30問進める想定で、20回の試行でも公民が20%以上になることを確認する。
const socialOnlyPool = socialSubjects.flatMap(subject => subject.questions({ grade: "3" }));
let socialCivicsCount = 0;
const socialSampleSeeds = Array.from({ length: 20 }, (_, i) => 3301 + i * 7919);
for (const seed of socialSampleSeeds) {
  const state = LC.fresh();
  let last = null, value = seed;
  const rnd = () => (value = (value * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30; i++) {
    const next = LC.pickNext({ pool: socialOnlyPool, last, state, weak: new Set(), rnd });
    if (next.q.subject === "civics") socialCivicsCount++;
    LC.record(state, next.q, true, next.mode === "link", false, next.mode, next.via);
    last = next.q;
  }
}
const socialCivicsShare = socialCivicsCount / (socialSampleSeeds.length * 30);
console.log(`社会3分野だけ（30問×20回）：公民 ${socialCivicsCount}/600問（${(socialCivicsShare * 100).toFixed(1)}%）`);
balanceRange("socialCivicsShare", socialCivicsShare, `社会だけの出題で公民が20%未満です（${(socialCivicsShare * 100).toFixed(1)}%）`);

if (socialSubjects.length !== 3 || !["geography", "history", "civics"].every(id => socialSubjects.some(subject => subject.id === id))
  || socialSubjects.some(subject => !Number.isFinite(subject.groupWeight) || subject.groupWeight <= 0)
  || new Set(socialSubjects.map(subject => subject.groupWeight)).size !== 1) {
  err("地理・歴史・公民が同じ出題グループ・同じ正の重みで登録されていません");
}
if (socialSubjects.some(subject => !Number.isFinite(subject.groupMemberWeight) || subject.groupMemberWeight <= 0)) {
  err("社会グループの分野に正の groupMemberWeight が設定されていません");
}
if (LC.subjects.some(subject => subject.id !== "geography" && subject.id !== "history" && subject.id !== "civics" && subject.group === "social")) {
  err("社会グループに地理・歴史・公民以外の教科が含まれています");
}
// 3級の英語リンク候補がない場合も、英語を飛ばさず3級の新しい知識へ切り替える。
{
  const previous = { id: "grade-fallback:previous", subject: "geography", tags: ["grade-fallback"] };
  const linkedGradeFour = { id: "grade-fallback:en4", subject: "english", grade: "4", gradeWeight: 25, linkGradeWeight: 17, newGradeWeight: 22, weakGradeWeight: 22, word: "gradefour", tags: ["grade-fallback"] };
  const freshGradeThree = { id: "grade-fallback:en3", subject: "english", grade: "3", gradeWeight: 60, linkGradeWeight: 75, newGradeWeight: 65, weakGradeWeight: 65, word: "gradethree", tags: [] };
  const next = LC.pickNext({ pool: [previous, linkedGradeFour, freshGradeThree], last: previous, state: LC.fresh(), weak: new Set(), rnd: () => 0.5 });
  if (next.q.id !== linkedGradeFour.id || next.mode !== "link") err("英語の3級リンク候補がないとき、4級のつながり候補を使えていません");
}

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
  const quotedKokugoTerm = item => item.id.startsWith("kj") && item.unit === "漢字（読み）" ? (item.question.match(/傍線部「([^」]+)」/)?.[1] || "") : "";
  const expectedKokugoTags = item => Object.keys(TAGS).filter(tag => {
    const terms = TAGS[tag].terms.kokugo || [];
    const quoted = quotedKokugoTerm(item);
    return terms.includes(item.answer) || (item.kanji && terms.includes(item.kanji)) || (quoted && terms.includes(quoted));
  }).sort();
  const kokugoPool = LC.subjects.find(subject => subject.id === "kokugo")?.questions({ grade: "3" }) || [];
  for (const item of [...(kokugoData || []), ...kanjiData]) {
    const actual = kokugoPool.find(question => question.id === "kokugo:" + item.id);
    const expected = expectedKokugoTags(item);
    if (!actual || JSON.stringify([...(actual.tags || [])].sort()) !== JSON.stringify(expected)) {
      err(`国語 ${item.id} のテーマタグが answer・kanji・読み問題の傍線部語による完全一致判定と一致しません`);
    }
  }
  const themeMatches = kanjiData.filter(item => expectedKokugoTags(item).length > 0);
  const kokugoExactTerms = new Set([
    ...(kokugoData || []).flatMap(item => [item.answer, item.kanji].filter(Boolean)),
    ...kanjiData.flatMap(item => [item.answer, item.kanji, quotedKokugoTerm(item)].filter(Boolean))
  ]);
  for(const [tag,def] of Object.entries(TAGS)) for(const term of (def.terms.kokugo||[])) if(!kokugoExactTerms.has(term)) err(`links.js の国語 term「${term}」（${tag}）がどの問題にも一致しません`);

  console.log(`漢字データ：${kanjiData.length}問、読み40・書き40・部首10・組み立て10、テーマ一致${themeMatches.length}問`);
  balanceRange("kanjiThemeMatches", themeMatches.length, `意味の合う漢字テーマが8問未満です（${themeMatches.length}問）`);
  const legacyIds=["kokugo:kj001","kokugo:kj093"], activeIds=new Set(kanjiData.map(item=>"kokugo:"+item.id));
  for(const id of legacyIds) if(activeIds.has(id)) err(`旧漢字 id ${id} が新データに残っています`);
  const legacyKokugoPool=LC.subjects.find(s=>s.id==="kokugo")?.questions({grade:"3"})||[];
  const legacyReviewState={...LC.fresh(),due:{"kokugo:kj001":0,"kokugo:kj093":0},miss:{"kokugo:kj001":1,"kokugo:kj093":1}};
  const legacyPick=LC.pickNext({pool:legacyKokugoPool,last:null,state:legacyReviewState,weak:new Set(),rnd:()=>0});
  if(["kokugo:kj001","kokugo:kj093"].includes(legacyPick.q.id)) err("削除済み漢字問題の古い復習記録が出題されています");
}
const kokugoSubjectForKanji = LC.subjects.find(s => s.id === "kokugo");
if (kokugoSubjectForKanji) {
  const taggedKokugo = kokugoSubjectForKanji.questions({ grade: "3" });
  const activeIds = new Set(taggedKokugo.map(q=>q.id));
  if (activeIds.has("kokugo:kj001") || activeIds.has("kokugo:kj093")) err("削除した旧漢字問題が出題候補に残っています");
  const expectedKanjiTags = new Map([
    ["震源","earthquakeVolcano"],["貿易","industry"],["噴出","earthquakeVolcano"],["噴火","earthquakeVolcano"],
    ["侵食","river"],["汚染","environment"],["循環","environment"],["栽培","farm"],
    ["蒸発","rain"],["浸水","rain"],["義務","society"],["需要","life"],
    ["憲法","society"],["裁判","society"],["侵害","society"],["選挙","society"],
    ["資源","energy"],["酪農","farm"],["繊維","industry"],["排出","environment"],
    ["堆積","river"],["融資","life"],["媒体","information"]
  ]);
  for (const [word,tag] of expectedKanjiTags) {
    const item = kanjiData.find(q=>q.answer===word || q.question.includes("「"+word+"」"));
    if (!item || !taggedKokugo.some(q=>q.id==="kokugo:"+item.id && (q.tags||[]).includes(tag))) {
      err(`漢字の語「${word}」に ${tag} テーマが正しく付いていません`);
    }
  }
  const kanjiCharacters = new Set(kanjiData.map(q=>q.kanji));
  for (const [tag,def] of Object.entries(TAGS)) for (const term of (def.terms.kokugo||[])) {
    if ([...term].length===1 && kanjiCharacters.has(term)) err(`漢字一字「${term}」だけで ${tag} テーマを付けています。意味の合う熟語を登録してください`);
  }
  console.log(`漢字の意味に基づくテーマタグ：${expectedKanjiTags.size}語を確認`);
  for (const [tag,def] of Object.entries(TAGS)) {
    const terms=def.terms.kokugo||[];
    const count=taggedKokugo.filter(q=>(q.tags||[]).includes(tag)).length;
    if(count>0) console.log(`  国語テーマ「${def.label}」：${count}問`);
  }
}
const historySubject = LC.subjects.find(s => s.id === "history");
if (!historySubject) err("歴史の教科が登録されていません");
else {
  const historyQuestions = historySubject.questions({ grade: "3" });
  balanceRange("historyQuestionCount", historyQuestions.length, `歴史の問題が少なすぎます（${historyQuestions.length}問）`);
  for (const q of historyQuestions) if (!/^history:[a-z0-9-]+$/.test(q.id)) err(`歴史の問題 id が正しくありません（${q.id}）`);
  const historyByAnswer = answer => historyQuestions.find(q => q.label === answer);
  if (historyByAnswer("比叡山焼き討ち")?.tags.includes("mountain")) err("「比叡山焼き討ち」が部分一致で山テーマに入っています");
  if (!historyByAnswer("比叡山")?.tags.includes("mountain")) err("「比叡山」の問題に山テーマが付いていません");
  if (historyByAnswer("安土城")?.tags.includes("mountain")) err("「安土城」に山テーマが付いています");
  if (historyByAnswer("屯田兵")?.tags.includes("people")) err("「屯田兵」に人々・言葉テーマが付いています");
  if (!historyByAnswer("屯田兵")?.tags.includes("farm")) err("「屯田兵」に農業・食べ物テーマが付いていません");
  if (!historyByAnswer("元寇")?.tags.includes("sea")) err("「元寇」に海テーマが付いていません");
  if (TAGS.island.terms.history.includes("厳島の戦い") || TAGS.island.terms.history.includes("対馬")) err("島テーマに、差し替え後の歴史問題で使われない古い用語が残っています");
  if (TAGS.people.terms.history.includes("尚巴志")) err("人々・言葉テーマに、差し替え後の歴史問題で使われない尚巴志が残っています");
  if (historyByAnswer("日清戦争")?.tags.includes("island")) err("「日清戦争」に島テーマが付いています");
  if (historyByAnswer("三大改革")?.tags.includes("farm")) err("「三大改革」に農業テーマが付いています");
  if (!historyByAnswer("佐渡島")?.explain.includes("佐渡は")) err("佐渡島の解説で、直轄地となった対象が正しく書かれていません");
  if (!historyByAnswer("安土城")?.choices.includes("大坂城") || historyByAnswer("安土城")?.choices.includes("大阪城")) err("安土城の誤答選択肢が当時の表記「大坂城」になっていません");
}
// label を付けても、答え「遣唐使」による既存の海テーマは変わらない。
{
  const source = Array.isArray(historyData) && historyData.find(item => item.id === "h001");
  if (source) {
    const previous = source.label;
    source.label = "唐への使節";
    await historySubject.load();
    const q = historySubject.questions({ rnd: () => 0 }).find(item => item.id === "history:h001");
    const expected = Object.keys(TAGS).filter(tag => (TAGS[tag].terms.history || []).includes(source.answer)).sort();
    if (!q || q.label !== source.label || [...q.tags].sort().join("|") !== expected.join("|") || !expected.length) {
      err("歴史の label が answer による完全一致タグ判定を変えています");
    }
    if (previous === undefined) delete source.label; else source.label = previous;
    await historySubject.load();
  } else {
    err("label とタグの検査対象 h001 がありません");
  }
}
// s012 は雲と霧を区別する「上空」の語を含み、正解・解説とも矛盾しない。
{
  const s012 = Array.isArray(scienceData) && scienceData.find(item => item.id === "s012");
  if (!s012 || !/上空/.test(s012.question) || s012.answer !== "雲"
    || !s012.point.includes("上空") || !s012.point.includes("地表付近")) {
    err("s012 は雲と霧の違い（上空・地表付近）が問題文と解説で区別されていません");
  }
}
// 表示用 label は任意。タグは label ではなく正解の完全一致で決める。
{
  const h040 = historySubject && historySubject.questions({ rnd: () => 0 }).find(q => q.id === "history:h040");
  const source = Array.isArray(historyData) && historyData.find(item => item.id === "h040");
  if (!h040 || !source || h040.label !== source.label || h040.label === source.answer) {
    err("歴史の短い表示名 label が画面用の label に反映されていません");
  } else {
    const expected = Object.keys(TAGS).filter(tag => (TAGS[tag].terms.history || []).includes(source.answer)).sort();
    if ([...h040.tags].sort().join("|") !== expected.join("|")) err("歴史の短い表示名が答えの完全一致によるタグ判定に影響しています");
  }
}
const kokugoSubject = LC.subjects.find(s => s.id === "kokugo");
if (!kokugoSubject) err("国語の教科が登録されていません");
else {
  const questions = kokugoSubject.questions({ grade: "3" });
  balanceRange("kokugoQuestionPoolCount", questions.length, `国語の問題が少なすぎます（${questions.length}問）`);
  for (const q of questions) if (!/^kokugo:(?:k\d{3}|kj\d{3})$/.test(q.id)) err(`国語の問題 id が正しくありません（${q.id}）`);
  for (const q of questions) {
    const sourceItem = q.id.startsWith("kokugo:kj")
      ? (Array.isArray(kanjiData) ? kanjiData.find(item => `kokugo:${item.id}` === q.id) : null)
      : (Array.isArray(kokugoData) ? kokugoData.find(item => `kokugo:${item.id}` === q.id) : null);
    const quoted = sourceItem?.id?.startsWith("kj") && sourceItem.unit === "漢字（読み）"
      ? (sourceItem.question.match(/傍線部「([^」]+)」/)?.[1] || "") : "";
    const expected = Object.keys(TAGS).filter(tag => {
      const terms = TAGS[tag].terms.kokugo || [];
      return terms.includes(sourceItem?.answer) || (sourceItem?.kanji && terms.includes(sourceItem.kanji)) || (quoted && terms.includes(quoted));
    }).sort();
    if ([...q.tags].sort().join("|") !== expected.join("|")) err(`国語「${q.label}」のテーマが新しい完全一致判定と合っていません`);
  }
  const seasonIds = questions.filter(q => q.tags.includes("season")).map(q => q.id).sort();
  const expectedSeasonIds = ["kokugo:k052", "kokugo:k053", "kokugo:k054", "kokugo:k055"];
  if (seasonIds.join("|") !== expectedSeasonIds.join("|")) err(`国語の季節テーマは k052〜k055 だけに付く必要があります（${seasonIds.join(", ")}）`);
  if ((TAGS.season.terms.kokugo || []).join("|") !== "春|夏|冬") err("季節テーマの国語 terms は「春・夏・冬」にしてください");
  if (questions.find(q => q.id === "kokugo:k056")?.tags.includes("wind")) err("k056「春一番」は国語の風テーマに含めないでください");
  for (const [themeId, theme] of Object.entries(TAGS)) {
    const terms = theme.terms && theme.terms.kokugo;
    if (Array.isArray(terms) && terms.length) {
      const count = questions.filter(q => q.tags.includes(themeId)).length;
      balanceRange("kokugoThemeQuestionCount", count, "国語の「" + theme.label + "」テーマは terms に言葉がありますが、該当問題が2問未満です（" + count + "問）");
    }
  }
}
// 国語データが読めない環境では、load() が false を返して教科を休む。
{
  const missingCtx = {
    console, Math, JSON, Set, Map, Promise, Function, setTimeout,
    document: { head: { appendChild(script) { setTimeout(script.onerror); } }, createElement: () => ({}) },
  };
  vm.createContext(missingCtx);
  for (const file of ["engine.js", "links.js", "subjects/kokugo.js"]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), missingCtx, { filename: file });
  }
  const missingSubject = vm.runInContext("LinkChain", missingCtx).subjects[0];
  if (await missingSubject.load()) err("国語データが読み込めないときに、国語が休みになりません");
  else console.log("国語データが読めない場合：教科は休止");
}
const scienceSubject = LC.subjects.find(s => s.id === "science");
if (!scienceSubject) err("理科の教科が登録されていません");
else {
  const scienceQuestions = scienceSubject.questions({ grade: "3" });
  balanceRange("scienceDataCount", scienceQuestions.length, `理科の問題が少なすぎます（${scienceQuestions.length}問）`);
  for (const q of scienceQuestions) if (!/^science:s\d{3}$/.test(q.id)) err(`理科の問題 id が正しくありません（${q.id}）`);
  const scienceTerms = TAGS;
  for (const q of scienceQuestions) {
    const expected = Object.keys(scienceTerms).filter(tag => (scienceTerms[tag].terms.science || []).includes(q.label)).sort();
    const actual = [...q.tags].sort();
    if (expected.join("|") !== actual.join("|")) err(`理科「${q.label}」のテーマが答えの完全一致と合っていません`);
  }
}
// 理科データが読み込めない環境では、load() が false を返して教科を休む。
{
  const missingCtx = {
    console, Math, JSON, Set, Map, Promise, Function, setTimeout,
    document: { head: { appendChild(script) { setTimeout(script.onerror); } }, createElement: () => ({}) },
  };
  vm.createContext(missingCtx);
  for (const file of ["engine.js", "links.js", "subjects/science.js"]) {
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
  const deduped = scienceSubject.questions({ grade: "3" });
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
  const deduped = historySubject.questions({ grade: "3" });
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
  const questions = civicsSubject.questions({ grade: "3" });
  if (questions.length !== 58) err(`公民の問題が58問ではありません（${questions.length}問）`);
  for (const q of questions) if (!/^civics:c\d{3}$/.test(q.id)) err(`公民の問題 id が正しくありません（${q.id}）`);
  for (const q of questions) {
    const source = civicsData.find(item => `civics:${item.id}` === q.id);
    const expected = Object.keys(TAGS).filter(tag => (TAGS[tag].terms.civics || []).includes(source?.answer)).sort();
    if ([...(q.tags || [])].sort().join("|") !== expected.join("|")) err(`公民「${q.label}」のテーマが答えの完全一致と合っていません`);
  }
  console.log(`公民：${questions.length}問、civics:<id>・答えの完全一致タグを確認`);
}
// 公民データが読めない環境では、load() が false を返して教科を休む。
{
  const missingCtx = {
    console, Math, JSON, Set, Map, Promise, Function, setTimeout,
    document: { head: { appendChild(script) { setTimeout(script.onerror); } }, createElement: () => ({}) },
  };
  vm.createContext(missingCtx);
  for (const file of ["engine.js", "links.js", "subjects/civics.js"]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), missingCtx, { filename: file });
  }
  const missingSubject = vm.runInContext("LinkChain", missingCtx).subjects[0];
  if (await missingSubject.load()) err("公民データが読み込めないときに、公民が休みになりません");
  else console.log("公民データが読めない場合：教科は休止");
}
// 社会だけを選んだ場合も30問続け、公民が20%以上になることを確認する。
if (socialSubjects.length === 3) {
  const socialPool = socialSubjects.flatMap(subject => subject.questions({ grade: "3" }));
  const state = LC.fresh(); let last = null, civicsCount = 0, seed = 7331;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30; i++) {
    const next = LC.pickNext({ pool: socialPool, last, state, weak: new Set(), rnd });
    if (!next.q || !socialPool.some(item => item.id === next.q.id)) err(`社会だけの${i + 1}問目を出題できません`);
    else {
      if (next.q.subject === "civics") civicsCount++;
      LC.record(state, next.q, true, false, false, next.mode, next.via); last = next.q;
    }
  }
  if (civicsCount < 1) err("社会だけ30問で公民の問題が出題されません");
  console.log(`社会だけ30問：地理・歴史・公民の出題を確認（公民${civicsCount}問）`);
}
// 公民だけを選んでも30問連続して出題できる。
if (civicsSubject) {
  const civicsPool = civicsSubject.questions({ grade: "3" });
  const state = LC.fresh(); let last = null, seed = 7331;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30; i++) {
    const next = LC.pickNext({ pool: civicsPool, last, state, weak: new Set(), rnd });
    if (!next.q || next.q.subject !== "civics") err(`公民だけの${i + 1}問目を出題できません`);
    else { LC.record(state, next.q, true, next.mode === "link", false, next.mode, next.via); last = next.q; }
  }
  console.log("公民だけ：30問の連続出題を確認");
}

const WORDS = vm.runInContext("typeof WORDS !== 'undefined' ? WORDS : []", ctx);
const WORD_LINK_PAIRS = vm.runInContext("typeof WORD_LINK_PAIRS !== 'undefined' ? WORD_LINK_PAIRS : []", ctx);
const validWords = WORDS.filter(w => w && /^[a-z]+$/.test(w.word) && w.ja);
const wordSet = new Set(WORDS.map(w => w.word));

// 問題文の言葉→英単語の対応を、問題文・WORDS・問題 id の3点で確認する。
{
  const pairs = WORD_LINK_PAIRS;
  const sourceQuestions = loaded.flatMap(subject => subject.questions({ grade: "3" }));
  const sourceById = new Map(sourceQuestions.map(q => [q.id, q]));
  const english = loaded.find(subject => subject.id === "english");
  const linkedQuestions = english ? english.questions({ grade: "3" }).filter(q => q.wordLinkPairId) : [];
  const pairIds = new Set();
  for (const pair of pairs) {
    const where = `ことばのつながり「${pair.id}」`;
    const source = sourceById.get(pair.id);
    const word = WORDS.find(item => item.word === pair.word);
    if (pairIds.has(pair.id)) err(where + "：1つの問題に複数の組み合わせがあります");
    pairIds.add(pair.id);
    if (!source) err(where + "：元になる問題 id がありません");
    else if (!source.prompt.includes(pair.term)) err(where + `：問題文に「${pair.term}」がありません`);
    if (!word) err(where + `：英単語「${pair.word}」がStudyDesk WORDSにありません`);
    const linked = linkedQuestions.find(q => q.wordLinkPairId === pair.id);
    if (!linked) err(where + "：英語のつながり問題を作れません");
    else {
      if (linked.word !== pair.word || !linked.prompt.includes(pair.term) || linked.tags.length !== 0
        || linked.choices.length !== 4 || new Set(linked.choices).size !== 4 || linked.choices[linked.answer] !== linked.label) {
        err(where + "：英語の問題・言葉・タグなし・4択が対応表と一致しません");
      }
      const bridgeText = english.bridge(linked, source, "wordLink:" + pair.id + ":" + pair.word);
      if (bridgeText.toLowerCase().includes(pair.word.toLowerCase())) {
        err(where + `：回答前の bridge に正解「${pair.word}」が含まれています`);
      }
      if (!bridgeText.trim()) err(where + "：専用問題の bridge が空です");
    }
  }
  if (pairIds.size !== pairs.length) err("ことばのつながりの問題 id が重複しています");
  if (pairs.length < 20 || pairs.length > 30) err(`ことばのつながりは20〜30組にしてください（現在：${pairs.length}組）`);
  console.log(`ことばのつながり：${pairs.length}組、問題文・英単語・問題 id を確認`);

  // 100問×20回、専用問題は毎回まちがえる条件でも、直前が元問題で link のときだけ出る。
  const simulationPool = sourceQuestions;
  // 元問題にも専用問題にも一時タグを付けず、id の組み合わせだけで出題を確認する。
  let linkedOnlyCount = 0;
  for (let run = 0; run < 20; run++) {
    const state = LC.fresh();
    let last = null, seed = 4801 + run * 7919;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 100; i++) {
      const next = LC.pickNext({ pool: simulationPool, last, state, weak: new Set(), rnd });
      const q = next.q;
      if (q.linkOnly) {
        linkedOnlyCount++;
        if (!last || last.id !== q.wordLinkPairId || next.mode !== "link") {
          err(`専用問題 ${q.id} の直前が元問題ではありません（${last?.id || "なし"}／${next.mode}）`);
        }
      }
      LC.record(state, q, !q.linkOnly, next.mode === "link", false, next.mode, next.via);
      if (q.linkOnly && (state.miss[q.id] || state.due[q.id] !== undefined)) {
        err(`専用問題 ${q.id} がまちがいの復習に登録されています`);
      }
      last = q;
    }
  }
  if (!linkedOnlyCount) err("100問×20回の検査で専用問題が一度も出ませんでした");
  console.log(`専用問題の連続出題検査：100問×20回、専用問題 ${linkedOnlyCount}回、すべて直前の元問題から link`);
}

// 新テーマの英単語は links.js だけで管理し、StudyDesk WORDS に存在するか確認する。
const expectedNewEnglishTerms = {
  society: ["society", "peace", "freedom", "citizen", "community", "volunteer", "youth", "education", "development", "progress", "contest", "competition", "tournament", "performance", "stage", "information", "pollution", "international", "movement", "action", "act"],
  earthquakeVolcano: ["earthquake", "danger", "dangerous", "safety", "safely", "safe", "sudden", "protect", "protection", "serious"],
  industry: ["industry", "product", "develop", "technology", "machine", "engine"],
  environment: ["environment", "pollution", "recycle", "reduce", "reuse", "waste"],
  energy: ["energy", "power", "engine", "resource", "sun", "wind"],
  pastPresent: ["ancient", "modern", "village", "invent", "invention", "progress"],
  information: ["information", "message", "report", "article", "internet", "explain"],
};
const expectedNewEnglishGrades = {
  energy: { energy: "4", sun: "5", wind: "5" },
};
for (const [tag, expected] of Object.entries(expectedNewEnglishTerms)) {
  const actual = TAGS[tag]?.terms?.english || [];
  if (actual.join("|") !== expected.join("|")) err(`新テーマ「${tag}」の英単語が想定と一致しません`);
  for (const word of actual) {
    if (!wordSet.has(word)) err(`新テーマ「${tag}」の英単語「${word}」がStudyDesk WORDSにありません`);
    const entry = WORDS.find(item => item.word === word);
    const expectedGrade = expectedNewEnglishGrades[tag]?.[word] || "3";
    if (entry && entry.grade !== expectedGrade) {
      err(`新テーマ「${tag}」の「${word}」は${expectedGrade}級想定ですが、StudyDesk WORDSでは${entry.grade}級です`);
    }
  }
}
for (const tag of Object.keys(expectedNewEnglishTerms)) {
  const nonEnglishSubjects = Object.keys(TAGS[tag]?.terms || {}).filter(id => id !== "english");
  if (nonEnglishSubjects.length < 2 && tag !== "pastPresent") {
    err(`新テーマ「${tag}」は英語以外の教科が2つ未満です`);
  }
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
    const questions = englishSubject ? englishSubject.questions({ grade: scope.grade, rnd: () => 0.37 }) : [];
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
      // 問題文の言葉から作る専用問題は、通常の日→英・英→日の選択肢検査とは別に検査する。
      if (q.wordLinkPairId) continue;
      const correct = scopeWords.find(w => w.word === q.word);
      if (!correct) {
        err("英語 " + scope.label + "「" + q.word + "」：選んだ級の範囲外の単語が問題に含まれています");
        continue;
      }
      const tags = Object.keys(TAGS).filter(tag => (TAGS[tag].terms.english || []).includes(correct.word));
      // 候補全体を級の範囲内で作る。意味が正解と重なる候補は対象外。
      const themedCandidates = scopeWords.filter(w => w.word !== correct.word
        && tags.some(tag => (TAGS[tag].terms.english || []).includes(w.word))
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
// 地理の問題 id ごとのテーマ表が、実際の GeoDrill の問題と合っているか。
const geoIds = new Set();
for (const file of ["basics.js", "asia.js", "europe.js", "africa.js", "northAmerica.js", "southAmerica.js", "oceania.js", "timeProjection.js"]) {
  const source = fs.readFileSync(path.join(geoDir, "data", file), "utf8");
  for (const m of source.matchAll(/id:\s*"([A-Z]+\d+)"/g)) geoIds.add(m[1]);
}
for (const [id, tags] of Object.entries(GEO_TAGS)) {
  if (!geoIds.has(id)) err(`GEO_TAGS の問題 id「${id}」が GeoDrill にありません`);
  for (const tag of tags) if (!TAGS[tag]) err(`GEO_TAGS の「${id}」に知らないテーマ「${tag}」があります`);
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
  const volcanoQuestions = japanGeoData.filter(item => item.answer === "火山");
  if (volcanoQuestions.length !== 2 || !volcanoQuestions.some(item => item.id === "jp007") || !volcanoQuestions.some(item => item.id === "jp051")) err("地震・火山テーマの日本地理は、jp007・jp051 の2問で火山に完全一致する必要があります");
  console.log("日本地理データ：" + japanGeoData.length + "問、形式・正解・id・重複を確認");
  const geography = loaded.find(s => s.id === "geography");
  if (geography) {
    const allGeographyQuestions = geography.questions({ grade: "3" });
    const questions = allGeographyQuestions.filter(q => q.id.startsWith("jgeo:"));
    const worldPairs = new Set(allGeographyQuestions.filter(q => q.id.startsWith("geo:")).map(q => q.prompt + "\\u0000" + q.choices[q.answer]));
    for (const q of questions) {
      const expected = Object.keys(TAGS).filter(tag => (TAGS[tag].terms.geography || []).includes(q.label)).sort();
      if ([...(q.tags || [])].sort().join("|") !== expected.join("|")) err(q.id + "：日本地理のテーマタグが答えの完全一致と合いません");
      if (worldPairs.has(q.prompt + "\\u0000" + q.choices[q.answer])) err(q.id + "：GeoDrill の問題と問題文・正解が重複しています");
    }
    if (Object.keys(TAGS).some(tag => (TAGS[tag].terms.geography || []).includes("山形県"))) err("山形県が「山」の部分一致でテーマに登録されています");
    const worldQuestions = allGeographyQuestions.filter(q => q.id.startsWith("geo:"));
    // GeoDrill の問題は増えていくので、下限だけを確かめる（2026-12-25 持ち主の決定。減ったときは読み込みの失敗などを疑う）
    if (worldQuestions.length < 47) err("世界地理の問題数が47問より少なくなっています（" + worldQuestions.length + "問）");
    if (worldQuestions.some(q => q.tags.includes("earthquakeVolcano"))) err("地震・火山テーマの追加で世界地理のタグが変わっています");
    for (const [tag, def] of Object.entries(TAGS)) {
      const tagged = questions.filter(q => q.tags.includes(tag)).map(q => q.id);
      if (tagged.length) console.log("  日本地理テーマ「" + def.label + "」：" + tagged.join("・"));
      const terms = def.terms.geography || [];
      if (terms.length) balanceRange("japanGeographyThemeCount", tagged.length, "日本地理の「" + def.label + "」は terms に言葉がありますが、該当問題が2問未満です（" + tagged.length + "問）");
    }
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
    const testCtx = { LinkChain: fake, LINK_TAGS: TAGS, GEO_TAGS: {}, console, Function };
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

// つながりの定義を教科共通の形で確認する。
// terms のキーは登録済みの教科 id、値はその教科でテーマに結びつける言葉。
const subjectIds = new Set(loaded.map(s => s.id));
for (const [id, t] of Object.entries(TAGS)) {
  if (!t.label) err(`つながり「${id}」に label がありません`);
  if (!t.terms || typeof t.terms !== "object" || Array.isArray(t.terms)) {
    err(`つながり「${id}」に教科ごとの terms がありません`);
    continue;
  }
  for (const [subjectId, terms] of Object.entries(t.terms)) {
    if (!subjectIds.has(subjectId)) err(`つながり「${id}」に未登録の教科「${subjectId}」があります`);
    if (!Array.isArray(terms) || terms.some(term => typeof term !== "string" || !term.trim())) {
      err(`つながり「${id}」の「${subjectId}」の terms が正しくありません`);
      continue;
    }
    if (subjectId === "english") for (const word of terms) {
      if (!wordSet.has(word)) err(`つながり「${id}」の英単語「${word}」が StudyDesk の単語リストにありません`);
    }    if (subjectId === "english") {
      const minimums = { wind: 3, snow: 6, heat: 7, forest: 7, japan: 5 };
      if (minimums[id] && terms.length < minimums[id]) err(`つながり「${id}」の英単語が少なすぎます（${terms.length}語、最低${minimums[id]}語）`);
    }
  }
}

const expectedEnglishTerms = {
  wind: ["wind", "weather", "windy"],
  snow: ["snow", "cold", "winter", "ice", "weather", "snowy"],
  heat: ["hot", "warm", "summer", "sun", "weather", "heat", "sunny"],
  sea: ["sea", "ocean", "beach", "fish", "island", "ship", "boat", "water", "swim", "pollution"],
  river: ["river", "water", "fish", "boat", "bridge", "pollution"],
  forest: ["forest", "tree", "bird", "animal", "bear", "flower", "nature"],
  japan: ["japan", "history", "culture", "traditional", "tradition", "cultural"],
};
for (const [theme, expected] of Object.entries(expectedEnglishTerms)) {
  const actual = TAGS[theme]?.terms?.english || [];
  if (actual.join("|") !== expected.join("|")) err(`英語の「${theme}」テーマは関連語だけを正しい順で登録してください`);
}
// 以前からの「そのテーマでは使わない」語。別テーマでの使用は許可する。
const excludedThemeEnglishTerms = {
  rain: ["condition", "sudden", "suddenly"],
  snow: ["condition", "sudden", "suddenly"],
  wind: ["direction", "power", "powerful", "strength"],
  season: ["festival", "activity", "event", "ceremony"],
  sea: ["abroad", "foreign", "international", "journey"],
  river: ["across", "length", "direction"],
  mountain: ["danger", "dangerous", "safety", "safely", "strength", "length"],
};
for (const [theme, excluded] of Object.entries(excludedThemeEnglishTerms)) {
  const actual = TAGS[theme]?.terms?.english || [];
  for (const word of excluded) if (actual.includes(word)) err(`英語の「${theme}」テーマに関係の薄い「${word}」が残っています`);
}
// 除外語は元のテーマだけで禁止する。別テーマで意味が合う場合は使用できる。
for (const [theme, excluded] of Object.entries({
  earthquakeVolcano: ["power", "powerful", "suddenly"],
  society: ["activity", "event", "ceremony", "resource"],
  life: ["condition"],
  farm: ["technology", "machine", "resource"],
  japan: ["technology"],
})) {
  const actual = TAGS[theme]?.terms?.english || [];
  for (const word of excluded) if (actual.includes(word)) err(`英語の「${theme}」テーマに関係の薄い「${word}」が残っています`);
}

for (const [theme, excluded] of Object.entries({
  wind: ["cold", "warm"],
  snow: ["mountain"],
  forest: ["lion", "tiger", "monkey", "rabbit", "horse", "zoo", "environment", "natural", "protect", "protection", "resource"],
  japan: ["country", "city", "town", "village", "international", "local", "foreign", "abroad", "modern", "ancient", "language"],
})) {
  const actual = TAGS[theme]?.terms?.english || [];
  for (const word of excluded) if (actual.includes(word)) err(`英語の「${theme}」テーマに関係の薄い「${word}」が残っています`);
}
const themesForEnglishWord = word => Object.entries(TAGS)
  .filter(([, data]) => (data.terms?.english || []).includes(word))
  .map(([theme]) => theme);
for (const [word, expectedTheme] of [["gardener", "farm"], ["international", "society"], ["sudden", "earthquakeVolcano"], ["danger", "earthquakeVolcano"], ["dangerous", "earthquakeVolcano"], ["safety", "earthquakeVolcano"], ["safely", "earthquakeVolcano"]]) {
  const actual = themesForEnglishWord(word);
  if (actual.length !== 1 || actual[0] !== expectedTheme) {
    err(`英単語「${word}」は「${expectedTheme}」テーマだけに登録してください（現在：${actual.join("・") || "なし"}）`);
  }
}
if (!(TAGS.people?.terms?.english || []).includes("language")) err("language は「人々・言葉」テーマに移してください");

const englishMeaningParts = ja => String(ja || "").replace(/：.*/, "").split(/[、,，・;；/／]/).map(part => part.trim()).filter(Boolean);
const englishMeaningsOverlap = (a, b) => {
  const parts = new Set(englishMeaningParts(a));
  return englishMeaningParts(b).some(part => parts.has(part));
};
const englishDisplay = w => w.proper ? w.word[0].toUpperCase() + w.word.slice(1) : w.word;
for (const grade of ["3"]) { // 英単語の級は選ばず、いつも5級・4級・3級の全単語を使う
  const pool = loaded.flatMap(s => s.questions({ grade }));
  const englishQuestions = pool.filter(q => q.subject === "english");
  const gradeWeights = { "5": { "5": 100 }, "4": { "4": 65, "5": 35 }, "3": { "3": 60, "4": 25, "5": 15 } }[grade];
  for (const q of englishQuestions) {
    const sourceWord = WORDS.find(word => word.word === q.word);
    if (!sourceWord || q.grade !== sourceWord.grade || q.gradeWeight !== gradeWeights[sourceWord.grade]) {
      err(`${q.id}（${grade}級まで）：StudyDesk の級と出題重みが一致していません`);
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
    for (const t of q.tags || []) if (!TAGS[t]) err(`${where}：知らないつながり「${t}」`);
  }
  if (ids.size !== pool.length) err(`${grade}級の設定：問題 id に重複があります（${pool.length - ids.size}件）`);
  else console.log(`  問題 id：${ids.size}件、重複なし`);
  const by = id => pool.filter(q => q.subject === id);
  console.log(`${grade}級の設定：${loaded.map(s => `${s.name} ${by(s.id).length}問`).join("・")}`);
  // すべてのテーマが2つ以上の教科にあり、各教科に2問以上あることを確認する。
  if (grade === "3") for (const id of Object.keys(TAGS)) {
    const counts = loaded.map(subject => ({
      subject,
      count: by(subject.id).filter(q => (q.tags || []).includes(id)).length,
    }));
    // terms に言葉がある教科は、そのテーマの問題も1問以上必要。
    for (const item of counts) {
      const terms = TAGS[id].terms && typeof TAGS[id].terms === "object" ? TAGS[id].terms[item.subject.id] : null;
      if (Array.isArray(terms) && terms.length > 0 && item.count === 0) {
        err(`つながり「${TAGS[id].label}」の${item.subject.name}は、terms に言葉がありますが問題が0問です`);
      }
    }
    const participating = counts.filter(x => x.count > 0);
    balanceRange("kokugoThemeQuestionCount", participating.length, `つながり「${TAGS[id].label}」は2つ以上の教科に問題がありません`);
    for (const item of participating) if (item.count < 2) {
      balanceRange("kokugoThemeQuestionCount", item.count, `つながり「${TAGS[id].label}」の${item.subject.name}の問題が2問未満です（${item.count}問）`);
    }
    if (participating.length >= 2 && participating.every(x => x.count >= 2)) {
      console.log(`  つながり「${TAGS[id].label}」：${participating.map(x => `${x.subject.name} ${x.count}問`).join("・")}`);
    }
  }
}

// 記録の単体チェック：つながり数は横断出題だけ、まちがいは50問後・150問後に復習できる。
{
  const state = LC.fresh();
  const q = { id: "test:linked", label: "テスト" };
  LC.record(state, q, false);
  if (state.due[q.id] !== 51) err("最初のまちがいの復習予定が50問後になっていません");
  if (state.links !== 0) err("横断出題でない問題まで「つないだ数」に加算されています");
  LC.record(state, q, false, true);
  if (state.links !== 0) err("教科をまたいだ問題をまちがえたのに「つないだ数」に加算されています");
  if (state.due[q.id] !== 152) err("2回目のまちがいの復習予定が150問後になっていません");
  const many = LC.fresh();
  for (let i = 0; i < 405; i++) {
    const item = { id: `test:pending:${i}`, label: `未復習${i}` };
    LC.record(many, item, false);
  }
  if (Object.keys(many.due).length !== 30 || Object.prototype.hasOwnProperty.call(many.due, "test:pending:0") || !Object.prototype.hasOwnProperty.call(many.due, "test:pending:404")) err("復習予定が30問を超えたとき、期限の古い予定から削除されていません");
  LC.record(state, q, true, true);
  if (state.links !== 1) err("教科をまたいだ問題が「つないだ数」に加算されていません");
}
// ヒントを使って正解したときは、連続正解を増やさず、0 にも戻さない。
{
  const state = LC.fresh();
  const q = { id: "test:hint", label: "テスト" };
  LC.record(state, q, true); LC.record(state, q, true);
  LC.record(state, q, true, false, true);
  if (state.combo !== 2 || state.best !== 2) err("ヒントを使った正解で、連続正解が変わっています");
  LC.record(state, q, true);
  if (state.combo !== 3) err("ヒントのあとの正解で、連続正解が続いていません");
}
{
  const state = LC.fresh();
  const missed = { id: "test:missed", label: "まちがえた問題", subject: "geography", tags: [] };
  LC.record(state, missed, false);
  const fillers = Array.from({ length: 50 }, (_, i) => ({ id: `test:next:${i}`, label: `次の問題${i}`, subject: "english", tags: [] }));
  for (const q of fillers) LC.record(state, q, true);
  const next = LC.pickNext({ pool: [missed, ...fillers], last: fillers[4], state, weak: new Set(), rnd: () => 0 });
  if (next.q.id !== missed.id || next.mode !== "review") err("まちがえた問題が、50問解いたあとに復習として出てきません");
}

// 2回目のまちがいは150問後まで待ち、復習上限に達しても期限を消さず保留する。
{
  const state = LC.fresh();
  const missed = { id: "test:repeat-miss", label: "再度まちがえた問題", subject: "history", tags: [] };
  LC.record(state, missed, false);
  const fillers = Array.from({ length: 50 }, (_, i) => ({ id: `test:repeat-fill:${i}`, label: `間の問題${i}`, subject: "geography", tags: [] }));
  for (const q of fillers) LC.record(state, q, true);
  const firstReview = LC.pickNext({ pool: [missed, ...fillers], last: fillers[4], state, weak: new Set(), rnd: () => 0 });
  if (firstReview.mode !== "review") err("最初のまちがいを50問後に復習できません");
  LC.record(state, missed, false, false, false, "review");
  if (state.due[missed.id] !== state.attempts + 150) err("復習でもまちがえた問題が150問後に再設定されていません");

  const capped = LC.fresh();
  capped.attempts = 20;
  capped.miss[missed.id] = 1;
  capped.due[missed.id] = 1;
  capped.modeRecent = ["review", "new", "new", "new", "new", "new", "review", "new", "new", "new", "new", "new", "review", "new", "new", "new", "new", "new", "new", "new"];
  const other = { id: "test:cap-other", label: "別の問題", subject: "geography", tags: [] };
  const held = LC.pickNext({ pool: [missed, other], last: null, state: capped, weak: new Set(), rnd: () => 0 });
  if (held.q.id !== other.id || held.mode === "review") err("直近50問に復習があるとき、2問目の復習を保留できません");
  if (capped.due[missed.id] !== 1 || capped.miss[missed.id] !== 1) err("上限で保留した復習の記録が消えています");
  capped.modeRecent = Array(20).fill("new");
  const released = LC.pickNext({ pool: [missed, other], last: other, state: capped, weak: new Set(), rnd: () => 0 });
  if (released.q.id !== missed.id || released.mode !== "review") err("復習枠が空いたあと、期限切れのまちがいを再開できません");
}

// 英単語は英→日・日→英を同じ単語として50問避け、他教科も同じ問題を全体50問・教科別12問避ける。
{
  const word = { id: "en:ja2en:meat", word: "meat", subject: "english", label: "meat", tags: [] };
  const reverse = { id: "en:en2ja:meat", word: "meat", subject: "english", label: "meat", tags: [] };
  const otherWord = { id: "en:ja2en:rice", word: "rice", subject: "english", label: "rice", tags: [] };
  const state = { ...LC.fresh(), recentEnglishWords: ["meat", ...Array(49).fill(null)] };
  const next = LC.pickNext({ pool: [word, reverse, otherWord], last: null, state, weak: new Set(), rnd: () => 0 });
  if (next.q.word !== "rice") err("直近50問に出た英単語が、逆向き問題でも再出題されています");
  const dueEnglish = { ...LC.fresh(), attempts: 10, miss: { "en:ja2en:meat": 1 }, due: { "en:ja2en:meat": 1 }, recentEnglishWords: ["meat"] };
  const heldEnglish = LC.pickNext({ pool: [word, otherWord], last: null, state: dueEnglish, weak: new Set(), rnd: () => 0 });
  if (heldEnglish.q.word !== "rice" || !Object.prototype.hasOwnProperty.call(dueEnglish.due, word.id)) err("英単語の復習でも直近50問の同じ単語を避け、予定を保留できません");
  dueEnglish.recentEnglishWords = [];
  const resumedEnglish = LC.pickNext({ pool: [word, otherWord], last: otherWord, state: dueEnglish, weak: new Set(), rnd: () => 0 });
  if (resumedEnglish.q.id !== word.id || resumedEnglish.mode !== "review") err("英単語の期限切れ復習が50問の間隔後に再開されません");

  const recent = { id: "history:h001", subject: "history", label: "最近の歴史問題", tags: [] };
  const alternative = { id: "history:h002", subject: "history", label: "別の歴史問題", tags: [] };
  const historyState = { ...LC.fresh(), recentBySubject: { history: [recent.id] } };
  const nextHistory = LC.pickNext({ pool: [recent, alternative], last: null, state: historyState, weak: new Set(), rnd: () => 0 });
  if (nextHistory.q.id !== alternative.id) err("歴史の問題が教科別の直近12問の対象になっていません");
}

// ほかのアプリの苦手はテーマがつながる候補を優先し、mode:weak のまま「つないだ数」には加えない。
{
  const last = { id: "test:last", subject: "geography", tags: ["shared"] };
  const weakTagged = { id: "test:weak-tagged", subject: "english", tags: ["shared"] };
  const weakUntagged = { id: "test:weak-untagged", subject: "english", tags: [] };
  const state = { ...LC.fresh(), attempts: 49 };
  const next = LC.pickNext({ pool: [weakUntagged, weakTagged], last, state, weak: new Set([weakUntagged.id, weakTagged.id]), rnd: () => 0 });
  if (next.mode !== "weak" || next.q.id !== weakTagged.id) err("テーマがつながる苦手より、テーマのない苦手を優先しています");
  LC.record(state, next.q, true, next.mode === "link", false, next.mode);
  if (state.links !== 0) err("mode:weak の問題が「つないだ数」に加算されています");
}
{
  const last = { id: "test:last-untagged", subject: "english", tags: [] };
  const weak = { id: "test:weak-untagged", subject: "english", tags: [] };
  const tagged = { id: "test:tagged", subject: "history", tags: ["theme"] };
  const state = { ...LC.fresh(), attempts: 49 };
  const first = LC.pickNext({ pool: [weak, tagged], last, state, weak: new Set([weak.id]), rnd: () => 0 });
  if (first.mode !== "weak" || first.q.id !== weak.id) err("テーマのない苦手を復習として出せません");
  LC.record(state, first.q, true, false, false, first.mode);
  const second = LC.pickNext({ pool: [weak, tagged], last: first.q, state, weak: new Set([weak.id]), rnd: () => 0 });
  if (second.q.id !== tagged.id || second.mode !== "new") err("テーマのない苦手の次に、テーマのある問題へ戻っていません");
}
{
  const last = { id: "test:last", subject: "geography", tags: ["shared"] };
  const weak = { id: "test:weak", subject: "english", tags: ["shared"] };
  const state = { ...LC.fresh(), attempts: 7, weakEnabled: false };
  const next = LC.pickNext({ pool: [last, weak], last, state, weak: new Set([weak.id]), rnd: () => 0 });
  if (next.mode === "weak") err("設定を切にしたのに、ほかのアプリの苦手が出ています");
}
{
  const legacy = LC.fresh();
  delete legacy.weakEnabled;
  delete legacy.forceTaggedNext;
  delete legacy.modeRecent;
  delete legacy.recentEnglishWords;
  storage[LC.KEY] = JSON.stringify(legacy);
  const migrated = LC.load();
  if (migrated.weakEnabled !== true || migrated.forceTaggedNext !== false) err("古い linkChainV1 に苦手復習設定の初期値が補われていません");
  if (!Array.isArray(migrated.modeRecent) || migrated.modeRecent.length || !Array.isArray(migrated.recentEnglishWords) || migrated.recentEnglishWords.length) err("古い linkChainV1 に復習上限・英単語の間隔の初期値が補われていません");
  storage[LC.KEY] = JSON.stringify({ ...legacy, weakEnabled: "yes", forceTaggedNext: "yes" });
  const repaired = LC.load();
  if (repaired.weakEnabled !== true || repaired.forceTaggedNext !== false) err("不正な苦手復習設定が load() で初期値に直っていません");
  delete storage[LC.KEY];
}

// つながりの線（chains.js）：問題どうしを1本ずつつなぐデータを確かめる。画面の出題（chain-walk.js）が使う。
{
  const chainsSrc = fs.readFileSync(path.join(root, "chains.js"), "utf8");
  const chainCtx = {};
  vm.createContext(chainCtx);
  vm.runInContext(chainsSrc.replace(/^const LINK_CHAINS/m, "var LINK_CHAINS"), chainCtx);
  const chains = chainCtx.LINK_CHAINS;
  const all = loaded.flatMap(s => s.questions({ grade: "3" })).filter(q => !q.linkOnly);
  const byId = new Map(all.map(q => [q.id, q]));
  const groupOf = q => loaded.find(s => s.id === q.subject)?.group || q.subject;
  const answerOf = q => q.subject === "english" ? q.choices[q.answer] : q.choices[q.answer];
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
    chains.forEach((chain, ci) => {
      const where = `${chain.id || ci}`;
      if (!chain.id || ids.has(chain.id)) err(`chains.js：線の id がないか重なっています（${where}）`);
      ids.add(chain.id);
      if (!Array.isArray(chain.steps) || chain.steps.length < 2) { err(`chains.js ${where}：steps が2問未満です`); return; }
      chain.steps.forEach((step, si) => {
        const q = byId.get(step.q);
        if (!q) { err(`chains.js ${where} の${si + 1}問目：問題がありません（${step.q}）`); return; }
        if (si === 0) { if (step.why) err(`chains.js ${where}：最初の問題には why を書きません（${step.q}）`); return; }
        const why = String(step.why || "");
        if (!why.trim()) err(`chains.js ${where} の${si + 1}問目：つながりの理由（why）がありません（${step.q}）`);
        if (why.length > 30) err(`chains.js ${where} の${si + 1}問目：理由が30字をこえています（${why}）`);
        const answer = String(answerOf(q));
        if (answer && why.toLowerCase().includes(answer.toLowerCase())) err(`chains.js ${where} の${si + 1}問目：理由に正解（${answer}）が入っています`);
        addEdge(chain.steps[si - 1].q, step.q, why, where);
      });
    });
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
          const picked = walk.pick({ next, pool, lastId: state.recentIds[state.recentIds.length - 1] || null, lastGroup, state, day, rnd, groupOf });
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

// 全問正解の連続プレイ：61〜120問目に「まちがいの復習」が出ず、教科横断のつながりが起きる。
{
  const pool = loaded.flatMap(s => s.questions({ grade: "3" }));
  const state = LC.fresh(); let last = null, links = 0;
  let seed = 17; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 1; i <= 120; i++) {
    const { q, mode, via } = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
    if (i >= 61 && i <= 120 && mode === "review") err(`全問正解の${i}問目に「まちがいの復習」が出ました`);
    if (mode === "link") links++;
    LC.record(state, q, true, mode === "link", false, mode, via);
    last = q;
  }
  if (links === 0) err("全問正解で120問進めても、教科をまたいだつながりが出ません");
  console.log(`全問正解120問：教科をまたいだつながり ${links}問`);
}

// 歴史だけを選んだ場合も、問題を続けて選べることを確認する。
{
  const historySubject = loaded.find(s => s.id === "history");
  const pool = historySubject ? historySubject.questions({ grade: "3" }) : [];
  const state = LC.fresh(); let last = null;
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (!pool.length) err("歴史だけの出題テストに使う問題がありません");
  for (let i = 0; i < 100 && pool.length; i++) {
    const { q, mode, via } = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
    if (!pool.some(item => item.id === q.id)) err(`歴史だけの${i + 1}問目に、選択した教科以外の問題が出ました`);
    LC.record(state, q, true, false, false, mode, via);
    last = q;
  }
  if (pool.length) console.log(`歴史だけ100問：問題を続けて選べました（${pool.length}問から出題）`);
}
// 理科だけを選んだ場合も、問題を続けて選べることを確認する。
{
  const subject = loaded.find(s => s.id === "science");
  const pool = subject ? subject.questions({ grade: "3" }) : [];
  const state = LC.fresh(); let last = null;
  let seed = 31; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (!pool.length) err("理科だけの出題テストに使う問題がありません");
  for (let i = 0; i < 100 && pool.length; i++) {
    const { q, mode, via } = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
    if (!pool.some(item => item.id === q.id)) err(`理科だけの${i + 1}問目に、選択した教科以外の問題が出ました`);
    LC.record(state, q, true, false, false, mode, via);
    last = q;
  }
  if (pool.length) console.log(`理科だけ100問：問題を続けて選べました（${pool.length}問から出題）`);
}
// 英語だけを選んだ場合も、テーマの有無や教科の均等選択で止まらずに出題できる。
{
  const subject = loaded.find(s => s.id === "english");
  const pool = subject ? subject.questions() : [];
  const state = LC.fresh();
  let last = null, seed = 43;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (!pool.length) err("英語だけの出題テストに使う問題がありません");
  for (let i = 0; i < 100 && pool.length; i++) {
    const { q, mode, via } = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
    if (!pool.some(item => item.id === q.id)) err(`英語だけの${i + 1}問目に、選択した教科以外の問題が出ました`);
    LC.record(state, q, true, mode === "link", false, mode, via);
    last = q;
  }
  if (pool.length) console.log(`英語だけ100問：問題を続けて選べました（${pool.length}問から出題）`);
}

// 正解した問題の復習予定を消し、古い保存データの正解分も読み込み時に消す。
{
  const state = LC.fresh();
  const q = { id: "test:legacy", label: "正解した問題" };
  state.due[q.id] = 99;
  state.miss[q.id] = 1;
  LC.record(state, q, true);
  if (Object.prototype.hasOwnProperty.call(state.due, q.id)) err("正解した問題の復習予定が消えていません");
  const legacy = LC.fresh();
  legacy.due = { "geo:old-correct": 20, "geo:old-miss": 5 };
  legacy.miss = { "geo:old-miss": 1 };
  legacy.historyRecentIds = ["history:h001", "history:h002"]; // 旧形式
  delete legacy.recentBySubject;
  delete legacy.streakTag;
  delete legacy.tagStreak;
  storage[LC.KEY] = JSON.stringify(legacy);
  const loadedState = LC.load();
  if (!Array.isArray(loadedState.recentBySubject.history)
    || !["history:h001", "history:h002"].every(id => loadedState.recentBySubject.history.includes(id))) {
    err("古い historyRecentIds が recentBySubject.history に移されていません");
  }
  if (!Number.isInteger(loadedState.tagStreak) || loadedState.streakTag !== null || Object.keys(loadedState.tagStreaks).length) err("古い linkChainV1 にテーマ連続記録の初期値が補われていません");
  if (!Array.isArray(loadedState.themeRecent) || loadedState.themeRecent.length !== 0 || Object.keys(loadedState.themeCounts).length) err("古い linkChainV1 にテーマ出題数の初期値が補われていません");
  if (Object.prototype.hasOwnProperty.call(loadedState.due, "geo:old-correct")) err("古い正解問題の復習予定が load() で消えていません");
  if (!Object.prototype.hasOwnProperty.call(loadedState.due, "geo:old-miss")) err("まちがい問題の復習予定まで load() で消えています");
  delete storage[LC.KEY];
}

// 歴史の問題が、同じテーマを持つ別教科の問題からつながって出るか。
// 対象の2問だけを候補にするため、教科の登録順や乱数の値に依存しない。
{
  const pool = loaded.flatMap(s => s.questions({ grade: "3" }));
  const history = pool.find(q => q.subject === "history" && q.tags.length);
  const previous = history && pool.find(q => q.subject !== "history" && q.tags.some(t => history.tags.includes(t)));
  if (!history || !previous) err("歴史と別教科をつなぐ問題がありません");
  else {
    const next = LC.pickNext({ pool: [previous, history], last: previous, state: LC.fresh(), weak: new Set(), rnd: () => 0 });
    if (next.mode !== "link" || next.q.id !== history.id || !next.q.tags.some(t => previous.tags.includes(t))) err("別教科から歴史へのつながり出題ができません");
  }
}

// 英語の全単語で、StudyDesk の要復習が0語・30語・100語のときの出題を変更前後で比較する。
{
  if (runExtendedSimulations) {
  const pool = loaded.flatMap(s => s.questions());
  const englishWords = [...new Set(pool.filter(q => q.subject === "english").map(q => q.word))];
  const weakSets = [0, 30, 100].map(count => new Set(englishWords.slice(0, count).flatMap(word => [
    `en:ja2en:${word}`, `en:en2ja:${word}`,
  ])));

  // 変更前の pickNext（4問に1回の苦手復習・テーマ問題70%）を比較用に再現する。
  const legacyPickNext = ({ pool: items, last, state, weak, rnd, maxTagStreak = 10, maxThemeShare = 0.5 }) => {
    const recentIds = new Set(state.recentIds || []);
    const recentBySubject = state.recentBySubject || {};
    const sizes = new Map();
    for (const q of items) if (q.subject) sizes.set(q.subject, (sizes.get(q.subject) || 0) + 1);
    const smallest = Math.min(...sizes.values());
    const subjectRecent = subject => (sizes.get(subject) || Infinity) <= smallest * 1.2 ? recentBySubject[subject] || [] : [];
    const fresh = q => !recentIds.has(q.id) && (!last || q.id !== last.id);
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const window = (state.themeRecent || []).length;
    const overused = q => window > 0 && (q.tags || []).some(tag => (state.themeCounts && state.themeCounts[tag] || 0) >= Math.floor((window + 1) * maxThemeShare));
    const within = (arr, { avoidPreviousTags = false, preferShared = false, preserveTags = false } = {}) => {
      const q = pick(arr);
      const avoided = item => subjectRecent(item.subject).includes(item.id) || overused(item)
        || (avoidPreviousTags && (item.tags || []).some(tag => (last.tags || []).includes(tag)));
      if (!avoided(q)) return q;
      const alternatives = items.filter(item => item.subject === q.subject && fresh(item) && !avoided(item));
      const sameTags = alternatives.filter(item => {
        const a = [...(item.tags || [])].sort(), b = [...(q.tags || [])].sort();
        return a.length === b.length && a.every((tag, i) => tag === b[i]);
      });
      if (preferShared) {
        const shared = alternatives.filter(item => (item.tags || []).some(tag => (last?.tags || []).includes(tag)));
        const sameShared = sameTags.filter(item => (item.tags || []).some(tag => (last?.tags || []).includes(tag)));
        if (sameShared.length) return pick(sameShared);
        if (shared.length) return pick(shared);
      }
      if (preserveTags && sameTags.length) return pick(sameTags);
      return alternatives.length ? pick(alternatives) : q;
    };
    const breakChain = state.tagStreak >= maxTagStreak && !!state.streakTag;
    const due = items.filter(q => (state.miss[q.id] || 0) > 0 && (!last || q.id !== last.id)
      && state.due[q.id] !== undefined && state.due[q.id] <= state.attempts).sort((a, b) => state.due[a.id] - state.due[b.id]);
    if (due.length) return { q: due[0], mode: "review" };
    if (state.attempts % 4 === 3) {
      const others = items.filter(q => fresh(q) && weak.has(q.id));
      if (others.length) return { q: pick(others), mode: "weak" };
    }
    if (last && last.tags && last.tags.length) {
      const share = q => q.tags && q.tags.some(t => last.tags.includes(t));
      const cross = items.filter(q => fresh(q) && q.subject !== last.subject && share(q));
      if (cross.length) {
        const q = within(cross, { avoidPreviousTags: breakChain, preferShared: !breakChain });
        const via = last.tags.find(t => q.tags && q.tags.includes(t));
        if (!breakChain && via && !overused(q) && !subjectRecent(q.subject).includes(q.id)) return { q, mode: "link", via };
        return { q, mode: "new" };
      }
      const same = items.filter(q => fresh(q) && q.subject === last.subject && share(q));
      if (same.length) {
        const q = within(same, { avoidPreviousTags: breakChain, preferShared: !breakChain });
        const via = last.tags.find(t => q.tags && q.tags.includes(t));
        if (!breakChain && via && !overused(q) && !(recentBySubject[q.subject] || []).includes(q.id)) return { q, mode: "related", via };
        return { q, mode: "new" };
      }
    }
    const cand = items.filter(fresh), tagged = cand.filter(q => q.tags && q.tags.length);
    const from = tagged.length && rnd() < 0.7 ? tagged : cand.length ? cand : items;
    return { q: within(from, { avoidPreviousTags: breakChain, preserveTags: !breakChain }), mode: "new" };
  };

  const run = (seed, weakSet, picker, items = pool) => {
    const state = LC.fresh();
    let last = null, activeTag = null, streak = 0, maxTagStreak = 0, links = 0, weakCount = 0, untaggedEnglish = 0;
    const subjectCounts = new Map(), themeCounts = new Map(), questionIds = new Set(), untaggedQuestionIds = new Set(), questionCounts = new Map();
    let value = seed;
    const rnd = () => (value = (value * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const { q, mode, via } = picker({ pool: items, last, state, weak: weakSet, rnd });
      subjectCounts.set(q.subject, (subjectCounts.get(q.subject) || 0) + 1);
      questionIds.add(q.id);
      questionCounts.set(q.id, (questionCounts.get(q.id) || 0) + 1);
      if (!(q.tags || []).length) untaggedQuestionIds.add(q.id);
      if (q.subject === "english" && !(q.tags || []).length) untaggedEnglish++;
      for (const tag of new Set(q.tags || [])) themeCounts.set(tag, (themeCounts.get(tag) || 0) + 1);
      if (mode === "link") links++;
      if (mode === "weak") weakCount++;
      if ((mode === "link" || mode === "related") && via) {
        if (activeTag === via) streak++;
        else { activeTag = via; streak = 2; }
      } else { activeTag = null; streak = 0; }
      maxTagStreak = Math.max(maxTagStreak, streak);
      LC.record(state, q, i % 5 !== 4, mode === "link", false, mode, via);
      if (picker === legacyPickNext) state.forceTaggedNext = false; // 変更前の出題には、この復帰ルールはなかった。
      last = q;
    }
    return { subjectCounts, untaggedEnglish, questionIds, untaggedQuestionIds, questionCounts, links, weakCount, maxTagStreak, maxThemeCount: Math.max(0, ...themeCounts.values()) };
  };
  const seeds = Array.from({ length: 20 }, (_, i) => 1009 + i * 7919);
  const summarize = results => {
    const subjectIds = ["geography", "history", "science", "civics", "english", "kokugo"];
    const subjects = Object.fromEntries(subjectIds.map(id => {
      const values = results.map(r => r.subjectCounts.get(id) || 0);
      return [id, { average: Math.round(values.reduce((a, b) => a + b, 0) / values.length), min: Math.min(...values), max: Math.max(...values), zeroRuns: values.filter(value => value === 0).length }];
    }));
    return {
      untaggedEnglish: results.reduce((n, r) => n + r.untaggedEnglish, 0) / (results.length * 300),
      uniqueQuestionTypes: new Set(results.flatMap(r => [...r.questionIds])).size,
      uniqueUntaggedQuestionTypes: new Set(results.flatMap(r => [...r.untaggedQuestionIds])).size,
      linkRate: results.reduce((n, r) => n + r.links, 0) / (results.length * 300),
      weakAverage: results.reduce((n, r) => n + r.weakCount, 0) / results.length,
      maxTagStreak: Math.max(...results.map(r => r.maxTagStreak)),
      maxThemeCount: Math.max(...results.map(r => r.maxThemeCount)),
      subjects,
    };
  };
  const fmt = n => `${(n * 100).toFixed(1)}%`;
  // 国語追加前（4教科）と追加後（5教科）を、同じ乱数・同じ出題ロジックで比較する。
  {
    const legacyFiveSubjectPool = pool.filter(q => q.subject !== "civics");
    const fourSubjectPool = legacyFiveSubjectPool.filter(q => q.subject !== "kokugo");
    const beforeKokugo = summarize(seeds.map(seed => run(seed, weakSets[1], args => LC.pickNext({ ...args, weakEnabled: true }), fourSubjectPool)));
    const afterKokugo = summarize(seeds.map(seed => run(seed, weakSets[1], args => LC.pickNext({ ...args, weakEnabled: true }), legacyFiveSubjectPool)));
    const maxKokugoPerQuestion = Math.max(0, ...seeds.flatMap(seed => {
      const result = run(seed, weakSets[1], args => LC.pickNext({ ...args, weakEnabled: true }), legacyFiveSubjectPool);
      return [...result.questionCounts].filter(([id]) => id.startsWith("kokugo:")).map(([, count]) => count);
    }));
    console.log("国語追加前後（英語全級・要復習30語、各300問×20回）");
    console.log(`  同じテーマの link/related 最長：${beforeKokugo.maxTagStreak}問 → ${afterKokugo.maxTagStreak}問`);
    console.log(`  最大テーマの問題数：${beforeKokugo.maxThemeCount}問 → ${afterKokugo.maxThemeCount}問`);
    console.log(`  国語の1問あたり最大出題回数：対象外 → ${maxKokugoPerQuestion}回`);
    for (const id of ["geography", "history", "science", "english", "kokugo"]) {
      const a = beforeKokugo.subjects[id], b = afterKokugo.subjects[id];
      console.log(`  ${id}：追加前 平均${a ? a.average : "—"} → 追加後 平均${b.average}問（${b.min}〜${b.max}）`);
    }
    console.log(`  要復習30語のつながりのない英単語：追加前 ${fmt(beforeKokugo.untaggedEnglish)} → 追加後 ${fmt(afterKokugo.untaggedEnglish)}`);
    balanceRange("untaggedEnglishShare", afterKokugo.untaggedEnglish, `国語追加後、要復習30語のテーマのない英単語が15%を超えています（${fmt(afterKokugo.untaggedEnglish)}）`);
  }
  for (const [index, count] of [0, 30, 100].entries()) {
    const weakSet = weakSets[index];
    const before = summarize(seeds.map(seed => run(seed, weakSet, legacyPickNext)));
    const after = summarize(seeds.map(seed => run(seed, weakSet, args => LC.pickNext({ ...args, weakEnabled: true }))));
    console.log(`英語全級・要復習 ${count}語（各300問×20回）`);
    console.log(`  テーマのない英単語：変更前 ${fmt(before.untaggedEnglish)} → 変更後 ${fmt(after.untaggedEnglish)}`);
    console.log(`  出てきた問題の種類（20回の合計）：変更前 ${before.uniqueQuestionTypes} → 変更後 ${after.uniqueQuestionTypes}`);
    console.log(`  テーマのない問題の種類（20回の合計）：変更前 ${before.uniqueUntaggedQuestionTypes} → 変更後 ${after.uniqueUntaggedQuestionTypes}`);
    console.log(`  link の割合：変更前 ${fmt(before.linkRate)} → 変更後 ${fmt(after.linkRate)}`);
    console.log(`  ほかのアプリの苦手：変更前 平均${before.weakAverage.toFixed(1)}問 → 変更後 平均${after.weakAverage.toFixed(1)}問`);
    console.log(`  同じテーマの link/related 最長：変更前 ${before.maxTagStreak}問 → 変更後 ${after.maxTagStreak}問`);
    console.log(`  いちばん多いテーマ：変更前 ${before.maxThemeCount}問 → 変更後 ${after.maxThemeCount}問`);
    for (const id of ["geography", "history", "science", "english", "kokugo"]) {
      const a = before.subjects[id], b = after.subjects[id];
      console.log(`  ${id}：変更前 平均${a.average}（${a.min}〜${a.max}）→ 変更後 平均${b.average}（${b.min}〜${b.max}）`);
    }
    if (count === 30) balanceRange("untaggedEnglishShare", after.untaggedEnglish, `要復習30語のとき、テーマのない英単語が15%を超えています（${fmt(after.untaggedEnglish)}）`);
    balanceRange("themeStreak", after.maxTagStreak, `要復習${count}語のとき、同じテーマの連続が10問を超えています（${after.maxTagStreak}問）`);
    balanceRange("themeShare300", after.maxThemeCount, `要復習${count}語のとき、1テーマが300問の半分を超えています（${after.maxThemeCount}問）`);
    for (const id of ["geography", "history", "science", "english", "kokugo"]) if (after.subjects[id].zeroRuns > 0) warnings.push(`出題バランス：要復習${count}語のシミュレーションで${id}が出題されない回があります（${after.subjects[id].zeroRuns}/20回）`);
  }
  
  }
// 100問×20回。変更前はmainの森テーマ12語、変更後は5語を外したtermsを、同じエンジン・乱数で比較する。
  {
    // 3級までを選んだ状態で、変更前後の出題バランスを同じ問題プールで比較する。
    const pool = loaded.flatMap(subject => subject.questions({ grade: "3" }));
    // 元問題に専用タグを加えず、対応元 id だけで4条件を回す。
    const englishWordsFor100 = [...new Set(pool.filter(q => q.subject === "english").map(q => q.word))];
    // 変更前はmainの森テーマ12語（今回削除する5語を含む）、変更後は整理後のtermsを使う。
    const removedForestWords = new Set(["environment", "natural", "protect", "protection", "resource"]);
    const beforePool = pool.map(q => {
      const tags = [...(q.tags || [])];
      if (q.subject === "english" && removedForestWords.has(q.word)) tags.push("forest");
      return { ...q, tags };
    });
    // main 時点にはなかった今回追加の英語タグを外し、変更前の候補を再現する。
    const addedPeopleTerms = new Set(["citizen", "community", "youth", "volunteer"]);
    const addedLifeTerms = new Set(["industry", "product", "customer", "service"]);
    const addedSocietyTerms = new Set(["youth"]);
    const baselinePool = pool.map(q => ({
      ...q,
      tags: q.subject !== "english" ? [...(q.tags || [])] : (q.tags || []).filter(tag =>
        !(tag === "people" && addedPeopleTerms.has(q.word))
        && !(tag === "life" && addedLifeTerms.has(q.word))
        && !(tag === "society" && addedSocietyTerms.has(q.word))
      ),
    }));
    const baselinePicker = args => pickNextBeforeBalance({ ...args, maxThemeShare: 0.5 });
    const setGroupWeights = (socialWeight, englishWeight) => {
      socialSubjects.forEach(subject => { subject.groupWeight = socialWeight; });
      const englishSubject = LC.subjects.find(subject => subject.id === "english");
      if (englishSubject) englishSubject.groupWeight = englishWeight;
    };
    const beforePicker = args => {
      setGroupWeights(0.8, 1.0);
      return LC.pickNext({ ...args, maxThemeShare: 0.5 });
    };
    const afterPicker = args => {
      // 英語の教科重みは本番設定と同じ1.0で検査する。
      setGroupWeights(0.8, 1.0);
      return LC.pickNext({ ...args, maxThemeShare: 0.5 });
    };
    const afterPicker2 = args => {
      setGroupWeights(1.0, 1.0);
      return LC.pickNext({ ...args, maxThemeShare: 0.5 });
    };
    const afterPicker40 = args => {
      setGroupWeights(1.5, 1.5);
      return LC.pickNext({ ...args, maxThemeShare: 0.4 });
    };
    const kanjiBeforePool = pool.filter(q => !(q.subject === "kokugo" && q.id.startsWith("kokugo:kj")));
    const run100 = (seed, weakSet, accuracy, picker, before, poolOverride = null) => {
      const state = LC.fresh();
      let last = null, activeTag = null, streak = 0, maxTagStreak = 0;
      let links = 0, first30Links = 0, reviews = 0, newKnowledge = 0, weakCount = 0, repeatedAnswers = 0, untaggedEnglish = 0, untaggedQuestions = 0, wordLinkQuestions = 0, wordLinkPredecessorErrors = 0;
      const subjectCounts = new Map(), themeCounts = new Map(), englishCounts = new Map(), wordLinkCounts = new Map(), englishGradeCounts = new Map(), englishNormalGradeCounts = new Map(), englishModeGradeCounts = new Map(), englishThemeCounts = new Map(), kokugoThemeCounts = new Map(), geographyThemeCounts = new Map(), recentAnswers = [];
      let socialCount = 0;
      // 同じ教科のまとまり（社会は地理・歴史・公民をまとめて1つ）が続いた最長と、直近20問での最多。
      const groupStreaks = {}, groupWindows = {}, recentGroups = [];
      const normalSubjectCounts = new Map();
      let groupStreak = 0, prevGroup = null;
      let selectSeed = seed, answerSeed = seed + 104729;
      const rnd = () => (selectSeed = (selectSeed * 16807) % 2147483647) / 2147483647;
      const answerRnd = () => (answerSeed = (answerSeed * 48271) % 2147483647) / 2147483647;
      const items = poolOverride || (before ? beforePool : pool);
      for (let i = 0; i < 100; i++) {
        const { q, mode, via } = picker({ pool: items, last, state, weak: weakSet, rnd });
        subjectCounts.set(q.subject, (subjectCounts.get(q.subject) || 0) + 1);
        if (!q.linkOnly) normalSubjectCounts.set(q.subject, (normalSubjectCounts.get(q.subject) || 0) + 1);
        const groupKey = LC.subjects.find(subject => subject.id === q.subject)?.group || q.subject;
        groupStreak = groupKey === prevGroup ? groupStreak + 1 : 1;
        prevGroup = groupKey;
        groupStreaks[groupKey] = Math.max(groupStreaks[groupKey] || 0, groupStreak);
        recentGroups.push(groupKey);
        if (recentGroups.length > 20) recentGroups.shift();
        if (recentGroups.length === 20) groupWindows[groupKey] = Math.max(groupWindows[groupKey] || 0, recentGroups.filter(key => key === groupKey).length);
        if (!(q.tags || []).length) untaggedQuestions++;
        if (q.linkOnly) {
          wordLinkQuestions++;
          wordLinkCounts.set(q.word, (wordLinkCounts.get(q.word) || 0) + 1);
          if (mode !== "link" || !last || last.id !== q.wordLinkPairId) wordLinkPredecessorErrors++;
        }
        if (mode === "link" || mode === "related") { links++; if (i < 30) first30Links++; }
        else if (mode === "review") reviews++;
        else if (mode === "weak") weakCount++;
        else if (mode === "new") newKnowledge++;
        if (q.subject === "kokugo") for (const tag of new Set(q.tags || [])) kokugoThemeCounts.set(tag, (kokugoThemeCounts.get(tag) || 0) + 1);
        if (q.subject === "geography") for (const tag of new Set(q.tags || [])) geographyThemeCounts.set(tag, (geographyThemeCounts.get(tag) || 0) + 1);
        if (LC.subjects.find(subject => subject.id === q.subject)?.group === "social") socialCount++;
        if (q.subject === "english") {
          englishGradeCounts.set(q.grade, (englishGradeCounts.get(q.grade) || 0) + 1);
          // 3級60〜72%などの級別目標は、通常の英語問題に当てはめる（ことばのつながりの専用問題 linkOnly は除く）。
          if (!q.linkOnly) englishNormalGradeCounts.set(q.grade, (englishNormalGradeCounts.get(q.grade) || 0) + 1);
          const gradeMode = mode === "related" ? "link" : mode;
          const modeGradeKey = `${gradeMode}:${q.grade}`;
          englishModeGradeCounts.set(modeGradeKey, (englishModeGradeCounts.get(modeGradeKey) || 0) + 1);
          englishCounts.set(q.word, (englishCounts.get(q.word) || 0) + 1);
          if (!(q.tags || []).length) untaggedEnglish++;
          for (const tag of new Set(q.tags || [])) englishThemeCounts.set(tag, (englishThemeCounts.get(tag) || 0) + 1);
        }
        const answerKey = q.subject === "english" ? `english:${q.word}` : `${q.subject}:${q.label}`;
        if (recentAnswers.slice(-30).includes(answerKey)) repeatedAnswers++;
        recentAnswers.push(answerKey);
        for (const tag of new Set(q.tags || [])) themeCounts.set(tag, (themeCounts.get(tag) || 0) + 1);
        if ((mode === "link" || mode === "related") && via) {
          if (activeTag === via) streak++;
          else { activeTag = via; streak = 2; }
        } else { activeTag = null; streak = 0; }
        maxTagStreak = Math.max(maxTagStreak, streak);
        const ok = answerRnd() < accuracy;
        LC.record(state, q, ok, mode === "link", false, mode, via);
        last = q;
      }
      return { subjectCounts, normalSubjectCounts, socialCount, groupStreaks, groupWindows, englishGradeCounts, englishNormalGradeCounts, englishModeGradeCounts, links, first30Links, reviews, newKnowledge, weakCount, repeatedAnswers, untaggedEnglish, untaggedQuestions, wordLinkQuestions, wordLinkPredecessorErrors, wordLinkCounts, englishCounts, englishThemeCounts, kokugoThemeCounts, geographyThemeCounts, themeCounts, maxTagStreak, maxThemeCount: Math.max(0, ...themeCounts.values()) };
    };
    const summarize100 = results => {
      const total = results.length * 100;
      const subjectIds = ["geography", "history", "science", "civics", "english", "kokugo"];
      const subjects = Object.fromEntries(subjectIds.map(id => {
        const values = results.map(r => r.subjectCounts.get(id) || 0);
        return [id, Math.round(values.reduce((a, b) => a + b, 0) / values.length)];
      }));
      const englishCounts = new Map();
      for (const result of results) for (const [word, count] of result.englishCounts) englishCounts.set(word, (englishCounts.get(word) || 0) + count);
      const mostCommon = [...englishCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      const wordLinkCounts = new Map();
      for (const result of results) for (const [word, count] of result.wordLinkCounts) wordLinkCounts.set(word, (wordLinkCounts.get(word) || 0) + count);
      const mostCommonWordLinks = [...wordLinkCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      const englishGradeCounts = new Map();
      for (const result of results) for (const [grade, count] of result.englishGradeCounts) englishGradeCounts.set(grade, (englishGradeCounts.get(grade) || 0) + count);
      const englishTotal = [...englishGradeCounts.values()].reduce((sum, count) => sum + count, 0);
      const englishGrades = Object.fromEntries(["3", "4", "5"].map(grade => [grade, englishTotal ? (englishGradeCounts.get(grade) || 0) / englishTotal : 0]));
      const englishNormalGradeCounts = new Map();
      for (const result of results) for (const [grade, count] of result.englishNormalGradeCounts) englishNormalGradeCounts.set(grade, (englishNormalGradeCounts.get(grade) || 0) + count);
      const englishNormalTotal = [...englishNormalGradeCounts.values()].reduce((sum, count) => sum + count, 0);
      const englishGradesNormal = Object.fromEntries(["3", "4", "5"].map(grade => [grade, englishNormalTotal ? (englishNormalGradeCounts.get(grade) || 0) / englishNormalTotal : 0]));
      const modeGradeCounts = new Map();
      for (const result of results) for (const [key, count] of result.englishModeGradeCounts) modeGradeCounts.set(key, (modeGradeCounts.get(key) || 0) + count);
      const englishGradesByMode = Object.fromEntries(["new", "link", "weak", "review"].map(mode => {
        const counts = ["3", "4", "5"].map(grade => modeGradeCounts.get(`${mode}:${grade}`) || 0);
        const total = counts.reduce((sum, count) => sum + count, 0);
        return [mode, { total, shares: Object.fromEntries(["3", "4", "5"].map((grade, i) => [grade, total ? counts[i] / total : 0])) }];
      }));
      const socialAverage = Math.round(results.reduce((sum, result) => sum + result.socialCount, 0) / results.length);
      const removedForestCounts = Object.fromEntries(["environment", "natural", "protect", "protection", "resource"].map(word => [word, results.reduce((sum, result) => sum + (result.englishCounts.get(word) || 0), 0)]));
      const englishThemeCounts = new Map();
      for (const result of results) for (const [theme, count] of result.englishThemeCounts) englishThemeCounts.set(theme, (englishThemeCounts.get(theme) || 0) + count);
      const englishThemes = Object.fromEntries([...englishThemeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([theme, count]) => [theme, Math.round(count / results.length)]));
      const kokugoThemeCounts = new Map();
      for (const result of results) for (const [theme, count] of result.kokugoThemeCounts) kokugoThemeCounts.set(theme, (kokugoThemeCounts.get(theme) || 0) + count);
      const kokugoThemes = Object.fromEntries([...kokugoThemeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([theme, count]) => [theme, Math.round(count / results.length)]));
      const allThemeCounts = new Map();
      for (const result of results) for (const [theme, count] of result.themeCounts) allThemeCounts.set(theme, (allThemeCounts.get(theme) || 0) + count);
      const themeAverages = Object.fromEntries([...allThemeCounts.entries()].map(([theme, count]) => [theme, Math.round(count / results.length)]));
      const geographyThemeCounts = new Map();
      for (const result of results) for (const [theme, count] of result.geographyThemeCounts) geographyThemeCounts.set(theme, (geographyThemeCounts.get(theme) || 0) + count);
      const geographyThemes = Object.fromEntries([...geographyThemeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([theme, count]) => [theme, Math.round(count / results.length)]));
      const groupStreaks = {}, groupWindows = {};
      for (const result of results) {
        for (const [key, value] of Object.entries(result.groupStreaks || {})) groupStreaks[key] = Math.max(groupStreaks[key] || 0, value);
        for (const [key, value] of Object.entries(result.groupWindows || {})) groupWindows[key] = Math.max(groupWindows[key] || 0, value);
      }
      // 一巡の計算用：linkOnly を除いた出題数の、20回の平均（丸めない）。
      const normalSubjectsPer100 = Object.fromEntries(subjectIds.map(id => [id, results.reduce((sum, result) => sum + (result.normalSubjectCounts?.get(id) || 0), 0) / results.length]));
      return {
        groupStreaks, groupWindows, normalSubjectsPer100,
        links: results.reduce((n, r) => n + r.links, 0) / total,
        first30Links: results.reduce((n, r) => n + r.first30Links, 0) / (results.length * 30),
        reviews: results.reduce((n, r) => n + r.reviews, 0) / total,
        newKnowledge: results.reduce((n, r) => n + r.newKnowledge, 0) / total,
        weak: results.reduce((n, r) => n + r.weakCount, 0) / total,
        repeatedAnswers: results.reduce((n, r) => n + r.repeatedAnswers, 0) / total,
        untaggedEnglish: results.reduce((n, r) => n + r.untaggedEnglish, 0) / total,
        untaggedQuestions: results.reduce((n, r) => n + r.untaggedQuestions, 0) / total,
        englishKinds: englishCounts.size, mostCommon, englishThemes, kokugoThemes, geographyThemes, removedForestCounts,
        wordLinkQuestions: results.reduce((n, r) => n + r.wordLinkQuestions, 0) / results.length,
        wordLinkPredecessorErrors: results.reduce((n, r) => n + r.wordLinkPredecessorErrors, 0),
        mostCommonWordLinks,
        maxTagStreak: Math.max(...results.map(r => r.maxTagStreak)),
        maxThemeCount: Math.max(...results.map(r => r.maxThemeCount)),
        englishGrades, englishGradesNormal, englishGradesByMode, socialAverage, themeAverages,
        civicsAverage: Math.round(results.reduce((n, r) => n + (r.subjectCounts.get("civics") || 0), 0) / results.length),
        civicsMin: Math.min(...results.map(r => r.subjectCounts.get("civics") || 0)),
        civicsMax: Math.max(...results.map(r => r.subjectCounts.get("civics") || 0)),
        civicsZeroRuns: results.filter(r => !(r.subjectCounts.get("civics") || 0)).length,
        subjects,
      };
    };
    const showPct = n => `${(n * 100).toFixed(1)}%`;
    const seeds100 = Array.from({ length: 20 }, (_, i) => 2027 + i * 7919);
    // 今回の変更を、main の変更前 picker と新 picker で同じ問題・乱数を使って比較する。
    console.log("教科グループ・英語級別重みの変更前後（6教科・英語3級まで・100問×20回）");
    for (const accuracy of [0.8, 0.65]) for (const weakCount of [0, 30]) {
      const englishWordsByGrade = Object.fromEntries(["3", "4", "5"].map(grade => [grade,
        [...new Set(pool.filter(q => q.subject === "english" && q.grade === grade).map(q => q.word))]
      ]));
      const weakWords = weakCount === 0 ? [] : [
        ...englishWordsByGrade["3"].slice(0, 18),
        ...englishWordsByGrade["4"].slice(0, 7),
        ...englishWordsByGrade["5"].slice(0, 5),
      ];
      const weakSet = new Set(weakWords.flatMap(word => [`en:ja2en:${word}`, `en:en2ja:${word}`]));
      const before = compareBeforeBalance
        ? summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, baselinePicker, false, baselinePool)))
        : null;
      const after = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, pool)));
      const modes = x => `つながり ${showPct(x.links)}／復習 ${showPct(x.reviews)}／新しい知識 ${showPct(x.newKnowledge)}／苦手 ${showPct(x.weak)}`;
      console.log(`  正答率${Math.round(accuracy * 100)}%・要復習${weakCount}語${before ? "（変更前→変更後）" : "（変更後）"}`);
      if (before) console.log(`    種類：${modes(before)} → ${modes(after)}`);
      else console.log(`    種類：${modes(after)}`);
      if (before) console.log(`    英語の級：3級 ${showPct(before.englishGrades["3"])}→${showPct(after.englishGrades["3"])}／4級 ${showPct(before.englishGrades["4"])}→${showPct(after.englishGrades["4"])}／5級 ${showPct(before.englishGrades["5"])}→${showPct(after.englishGrades["5"])}`);
      else console.log(`    英語の級：3級 ${showPct(after.englishGrades["3"])}／4級 ${showPct(after.englishGrades["4"])}／5級 ${showPct(after.englishGrades["5"])}`);
      console.log(`    英語の級（専用問題を除く通常の英語問題・目標の判定に使う）：3級 ${showPct(after.englishGradesNormal["3"])}／4級 ${showPct(after.englishGradesNormal["4"])}／5級 ${showPct(after.englishGradesNormal["5"])}`);
      const modeGradeText = summary => ["new", "link", "weak"].map(mode => {
        const data = summary.englishGradesByMode[mode];
        return `${mode} ${data.total ? `3級 ${showPct(data.shares["3"])}・4級 ${showPct(data.shares["4"])}・5級 ${showPct(data.shares["5"])}` : "英語なし"}`;
      }).join("／");
      if (before) console.log(`    英語の級（新知識／つながり／苦手）：変更前 ${modeGradeText(before)} → 変更後 ${modeGradeText(after)}`);
      else console.log(`    英語の級（新知識／つながり／苦手）：${modeGradeText(after)}`);
      console.log(`    教科平均：${Object.keys(after.subjects).map(id => `${id} ${before ? before.subjects[id] + "→" : ""}${after.subjects[id]}`).join("／")}／社会合計 ${before ? before.socialAverage + "→" : ""}${after.socialAverage}問／公民 ${after.subjects.civics}問`);
      console.log(`    英語：${after.subjects.english}問/100問・級割合 3級 ${showPct(after.englishGrades["3"])}／4級 ${showPct(after.englishGrades["4"])}／5級 ${showPct(after.englishGrades["5"])}・${after.englishKinds}種類`);
      console.log(`    問題文→英単語の専用問題：平均 ${after.wordLinkQuestions.toFixed(1)}回/100問（20回合計 ${Math.round(after.wordLinkQuestions * 20)}回）・専用問題の上位語 ${after.mostCommonWordLinks.map(([word, count]) => `${word} ${count}回`).join("／") || "なし"}`);
      console.log(`    英語全体の上位語：${after.mostCommon.map(([word, count]) => `${word} ${count}回`).join("／")}`);
      console.log(`    4条件判定：英語 ${after.subjects.english}問／3級 ${showPct(after.englishGrades["3"])}／新知識3級 ${showPct(after.englishGradesByMode.new.shares["3"])}／苦手3級 ${showPct(after.englishGradesByMode.weak.shares["3"])}／テーマなし ${showPct(after.untaggedQuestions)}／専用 ${Math.round(after.wordLinkQuestions * 20)}回（直前違反 ${after.wordLinkPredecessorErrors}件）`);
      if (after.wordLinkPredecessorErrors > 0) err(`専用問題の直前が元問題ではない出題があります（${after.wordLinkPredecessorErrors}件）`);
      console.log(`    新テーマ平均出題（100問）：${["industry","environment","energy","pastPresent","information"].map(tag => tag + " " + (after.themeAverages[tag] || 0)).join("／")}`);
      balanceRange("englishQuestionCountPer100", after.subjects.english, `英語の出題が25〜35問/100問の範囲外です（正答率${Math.round(accuracy * 100)}%・要復習${weakCount}語・${after.subjects.english}問）`);

      console.log(`    link/related最長 ${after.maxTagStreak}問、最大テーマ ${after.maxThemeCount}問`);
      // 教科のかたより：同じまとまり（社会は1つ）の連続と、直近20問の最多。新しい検査なので警告だけにする。
      const groupText = values => Object.entries(values).sort((x, y) => y[1] - x[1]).map(([key, value]) => `${key} ${value}`).join("／");
      console.log(`    同じ教科のまとまりの連続（最長）：${groupText(after.groupStreaks)}`);
      console.log(`    直近20問で同じまとまりが出た最多：${groupText(after.groupWindows)}`);
      const limits = balanceTargets.subjectRunLimits;
      for (const [key, value] of Object.entries(after.groupStreaks)) if (value > limits.maxStreak) warnings.push(`出題バランス（教科のかたより・警告のみ）：${key} が${value}問続いています（目安${limits.maxStreak}問まで、正答率${Math.round(accuracy * 100)}%・要復習${weakCount}語）`);
      for (const [key, value] of Object.entries(after.groupWindows)) if (value > limits.maxIn20) warnings.push(`出題バランス（教科のかたより・警告のみ）：直近20問のうち${key} が${value}問あります（目安${limits.maxIn20}問まで、正答率${Math.round(accuracy * 100)}%・要復習${weakCount}語）`);
      // 教科ごとの出題数と、同じ問題が一巡するまでの問題数（問題数 ÷ 100問あたりの出題数 × 100）。
      if (accuracy === 0.80 && weakCount === 0) {
        const cycleText = [];
        for (const subject of LC.subjects) {
          // 問題数も出題数も linkOnly（ことばのつながりの専用問題）を除いてそろえ、出題数は丸めずに使う。
          const per100 = after.normalSubjectsPer100[subject.id] || 0;
          const count = pool.filter(q => q.subject === subject.id && !q.linkOnly).length;
          if (!per100) continue;
          const cycle = count / per100 * 100;
          cycleText.push(`${subject.id} ${count}問・${per100.toFixed(2)}問/100問・約${Math.round(cycle)}問で一巡`);
          balanceRange("questionCycle", cycle, `${subject.id} の問題が少なく、約${Math.round(cycle)}問で一巡します（${count}問、${per100.toFixed(2)}問/100問）`);
        }
        console.log(`    問題の一巡：${cycleText.join("／")}`);
        balanceRange("scienceQuestionsPer100", after.subjects.science, `理科の出題が10〜20問/100問の範囲外です（${after.subjects.science}問）`);
        balanceRange("kokugoQuestionsPer100", after.subjects.kokugo, `国語（漢字をふくむ）の出題が15〜25問/100問の範囲外です（${after.subjects.kokugo}問）`);
      }
      console.log(`    直近30問以内の同じ答え ${showPct(after.repeatedAnswers)}、テーマのない英単語 ${showPct(after.untaggedEnglish)}`);
      balanceRange("englishKinds", after.englishKinds, `英単語の出題種類が95語未満です（正答率${Math.round(accuracy * 100)}%・要復習${weakCount}語・${after.englishKinds}語）`);
      if (accuracy === 0.65) balanceRange("reviewShare", after.reviews, `正答率65%・要復習${weakCount}語で、まちがいの復習が20%を超えています（${showPct(after.reviews)}）`);
      if (accuracy === 0.65) balanceRange("linkShare", after.links, `正答率65%・要復習${weakCount}語で、つながりが55%未満です（${showPct(after.links)}）`);
      balanceRange("repeatedAnswers", after.repeatedAnswers, `直近30問以内の同じ答えの再出題が15%を超えています（${showPct(after.repeatedAnswers)}）`);
      balanceRange("commonEnglishWord", after.mostCommon[0]?.[1] || 0, `最も多く出た英単語が35回を超えています（${after.mostCommon[0]?.[0] || "なし"} ${after.mostCommon[0]?.[1] || 0}回）`);
      balanceRange("themeStreak", after.maxTagStreak, `同じテーマの link/related 最長が10問を超えています（${after.maxTagStreak}問）`);
      balanceRange("themeShare100", after.maxThemeCount, `100問シミュレーションで1テーマが半分を超えています（${after.maxThemeCount}問）`);
      // 3級割合の下限は、正答率80%・要復習0語の条件で、linkOnlyを除いた通常の英語問題を対象に判定する。下限は58%とする。
      if (accuracy === 0.80 && weakCount === 0) balanceRange("englishGrade3Baseline", after.englishGradesNormal["3"], `正答率80%・要復習0語の3級割合が58%未満です（${showPct(after.englishGradesNormal["3"])}）`);
      // 級別60/25/15の範囲検査は、正答率65%・要復習30語の条件で実施する。
      if (accuracy === 0.65 && weakCount === 30) {
        for (const grade of ["3", "4", "5"]) {
          const share = after.englishGradesNormal[grade];
          balanceRange(`englishGrade${grade}`, share, `英語の${grade}級の割合が目標範囲外です（${showPct(share)}）`);
        }
        for (const mode of ["new", "link", "weak"]) {
          const data = after.englishGradesByMode[mode];
          // 苦手は50問に1回で標本が少ない。100問×20回でも100問未満なら級別割合は判定しない。
          if (mode === "weak" && data.total < 100) {
            console.log(`    英語の苦手は${data.total}問のため、級別割合の検査対象外（100問以上で判定）`);
            continue;
          }
          const grade3Key = mode === "link" ? "englishGrade3Link" : mode === "new" ? "englishGrade3New" : "englishGrade3Weak";
          if (data.total < 10) err(`英語の${mode}の検査標本が10問未満です（${data.total}問）`);
          else balanceRange(grade3Key, data.shares["3"], `英語の${mode}の3級割合が基準未満です（${data.total}問・${showPct(data.shares["3"])}）`);
          if (mode !== "link") {
            balanceRange("englishGrade4Mode", data.shares["4"], `英語の${mode}の4級割合が目標から外れています（${showPct(data.shares["4"])}）`);
            balanceRange(mode === "new" ? "englishGrade5New" : "englishGrade5Weak", data.shares["5"], `英語の${mode}の5級割合が目標から外れています（${showPct(data.shares["5"])}）`);
          }
        }
        balanceRange("socialQuestionsPer100", after.socialAverage, `社会の出題が25〜35問/100問の範囲外です（${after.socialAverage}問）`);
        balanceRange("civicsQuestionsPer100", after.subjects.civics, `公民の出題が7問/100問未満です（${after.subjects.civics}問）`);
      }
    }

    if (compareBeforeBalance) {
    console.log("漢字問題の追加前後（6教科・英語3級まで・100問×20回）");
    for (const accuracy of [0.8, 0.65]) for (const weakCount of [0, 30]) {
      const words = englishWordsFor100.slice(0, weakCount);
      const weakSet = new Set(words.flatMap(word => [`en:ja2en:${word}`, `en:en2ja:${word}`]));
      const beforeKanji = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, kanjiBeforePool)));
      const afterKanji = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, pool)));
      const afterKanji2 = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker2, false, pool)));
      const modes = x => `つながり ${showPct(x.links)}／まちがいの復習 ${showPct(x.reviews)}／新しい知識 ${showPct(x.newKnowledge)}／苦手 ${showPct(x.weak)}`;
      console.log(`  正答率${Math.round(accuracy*100)}%・要復習${weakCount}語：種類 ${modes(beforeKanji)} → ${modes(afterKanji)}`);
      console.log(`    教科平均（国語1倍）：${Object.keys(afterKanji.subjects).map(id => `${id} ${beforeKanji.subjects[id]}→${afterKanji.subjects[id]}`).join("／")}`);
      console.log(`    基準重み（英語1.0・社会1.0）の教科平均：${Object.keys(afterKanji2.subjects).map(id => `${id} ${afterKanji2.subjects[id]}`).join("／")}／社会合計 ${afterKanji2.socialAverage}問（最終重み・英語1.0／社会0.8時 ${afterKanji.socialAverage}問）`);
      console.log(`    国語のテーマ別出題数（平均/100問）：変更前 ${Object.entries(beforeKanji.kokugoThemes).map(([id,n])=>`${id} ${n}`).join("・") || "なし"} → 変更後 ${Object.entries(afterKanji.kokugoThemes).map(([id,n])=>`${id} ${n}`).join("・") || "なし"}`);
      console.log(`    同じテーマの link/related 最長 ${beforeKanji.maxTagStreak}→${afterKanji.maxTagStreak}問、最大テーマ ${beforeKanji.maxThemeCount}→${afterKanji.maxThemeCount}問`);
      console.log(`    直近30問以内の同じ答え ${showPct(beforeKanji.repeatedAnswers)}→${showPct(afterKanji.repeatedAnswers)}、テーマのない英単語 ${showPct(beforeKanji.untaggedEnglish)}→${showPct(afterKanji.untaggedEnglish)}`);
      if (accuracy === 0.65 && afterKanji.reviews > 0.20) err(`漢字追加後、正答率65%・要復習${weakCount}語で復習が20%を超えています`);
      if (accuracy === 0.65 && afterKanji.links < 0.55) err(`漢字追加後、正答率65%・要復習${weakCount}語でつながりが55%未満です`);
      balanceRange("repeatedAnswers", afterKanji.repeatedAnswers, "漢字追加後、直近30問以内の同じ答えの再出題が15%を超えています");
      balanceRange("themeStreak", afterKanji.maxTagStreak, "漢字追加後、同じテーマの link/related 最長が10問を超えています");
      balanceRange("themeShare100", afterKanji.maxThemeCount, "漢字追加後、1テーマが100問の半分を超えています");
    }
    // 今回追加する歴史・理科問題を除いたmain相当と、追加後のテーマ×教科別問題数を比較する。
    const addedHistoryIds = new Set(["h056","h057","h058","h059","h060","h061","h062","h063","h064","h065"].map(id => "history:" + id));
    const addedScienceIds = new Set(["s051","s052","s053","s054","s055","s056","s057","s058"].map(id => "science:" + id));
    const historySciencePool = loaded.filter(s => s.id !== "civics").flatMap(s => s.questions({ grade: "3" }));

    const beforeHistorySciencePool = historySciencePool.filter(q => !addedHistoryIds.has(q.id) && !addedScienceIds.has(q.id)).map(q => ({ ...q, tags: (q.tags || []).filter(tag => tag !== "earthquakeVolcano") }));
    const countThemeSubjects = items => {
      const counts = new Map();
      for (const q of items) for (const tag of new Set(q.tags || [])) {
        const key = tag + "|" + q.subject;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      return counts;
    };
    const themeBeforeCounts = countThemeSubjects(beforeHistorySciencePool);
    const themeAfterCounts = countThemeSubjects(historySciencePool);
    const subjectOrder = ["geography","history","science","english","kokugo"];
    console.log("テーマ別・教科別の問題数（変更前→変更後）");
    console.log("テーマ | " + subjectOrder.map(id => id + " 前→後").join(" | "));
    for (const [tag, def] of Object.entries(TAGS)) {
      const cells = subjectOrder.map(id => (themeBeforeCounts.get(tag + "|" + id) || 0) + "→" + (themeAfterCounts.get(tag + "|" + id) || 0));
      console.log(def.label + " | " + cells.join(" | "));
    }
    console.log("歴史・理科の追加前後（5教科・英語3級まで・100問×20回）");
    for (const accuracy of [0.8, 0.65]) for (const weakCount of [0, 30]) {
      const weakSet = new Set(englishWordsFor100.slice(0, weakCount).flatMap(word => ["en:ja2en:" + word, "en:en2ja:" + word]));
      const beforeAdditions = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, beforeHistorySciencePool)));
      const afterAdditions = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, historySciencePool)));
      const modes = x => "つながり " + showPct(x.links) + "／まちがいの復習 " + showPct(x.reviews) + "／新しい知識 " + showPct(x.newKnowledge) + "／苦手 " + showPct(x.weak);
      console.log("  正答率" + Math.round(accuracy * 100) + "%・要復習" + weakCount + "語：種類 " + modes(beforeAdditions) + " → " + modes(afterAdditions));
      console.log("    教科平均（100問）：" + Object.keys(afterAdditions.subjects).map(id => id + " " + beforeAdditions.subjects[id] + "→" + afterAdditions.subjects[id]).join("／"));
      console.log("    同じテーマの link/related 最長 " + beforeAdditions.maxTagStreak + "→" + afterAdditions.maxTagStreak + "問、最大テーマ " + beforeAdditions.maxThemeCount + "→" + afterAdditions.maxThemeCount + "問");
      console.log("    直近30問以内の同じ答え " + showPct(beforeAdditions.repeatedAnswers) + "→" + showPct(afterAdditions.repeatedAnswers) + "、テーマのない英単語 " + showPct(beforeAdditions.untaggedEnglish) + "→" + showPct(afterAdditions.untaggedEnglish));
      if (accuracy === 0.65 && afterAdditions.reviews > 0.20) err("歴史・理科追加後、正答率65%・要復習" + weakCount + "語で復習が20%を超えています");
      if (accuracy === 0.65 && afterAdditions.links < 0.55) err("歴史・理科追加後、正答率65%・要復習" + weakCount + "語でつながりが55%未満です");
      if (afterAdditions.repeatedAnswers > 0.15) err("歴史・理科追加後、直近30問以内の同じ答えが15%を超えています");
      balanceRange("themeStreak", afterAdditions.maxTagStreak, "歴史・理科追加後、同じテーマの連続が10問を超えています");
      balanceRange("themeShare100", afterAdditions.maxThemeCount, "歴史・理科追加後、1テーマが100問の半分を超えています");
    }
    // 公民を加える前（5教科）と後（6教科）を同じ乱数で比較する。
    const afterCivicsPool = loaded.flatMap(s => s.questions({ grade: "3" }));
    // レビュー修正前の6教科を再現し、今回追加する公民タグだけを取り除く。
    const beforeReviewCivicsPool = afterCivicsPool.map(q => {
      if (q.subject !== "civics") return q;
      const addedTerms = {
        people: new Set(["公共の福祉", "消費者"]),
        japan: new Set(["三権分立", "立法権", "行政権", "司法権", "国会", "二院制", "内閣総理大臣", "議院内閣制", "国政調査権", "違憲審査権", "最高裁判所", "日本銀行"]),
        society: new Set(["直接請求", "地方議会", "安全保障理事会", "普通選挙", "参政権", "秘密選挙", "小選挙区制", "比例代表制"]),
      };
      return { ...q, tags: (q.tags || []).filter(tag =>
        !Object.entries(addedTerms).some(([id, terms]) => tag === id && terms.has(q.label))
      ) };
    });
    const beforeCivicsCounts = countThemeSubjects(beforeReviewCivicsPool);
    const afterCivicsCounts = countThemeSubjects(afterCivicsPool);
    const civicsSubjectOrder = ["geography","history","science","english","kokugo","civics"];
    console.log("公民追加前後のテーマ別・教科別問題数（変更前→変更後）");
    console.log("テーマ | " + civicsSubjectOrder.map(id => id + " 前→後").join(" | "));
    for (const [tag, def] of Object.entries(TAGS)) {
      const cells = civicsSubjectOrder.map(id => (beforeCivicsCounts.get(tag + "|" + id) || 0) + "→" + (afterCivicsCounts.get(tag + "|" + id) || 0));
      console.log(def.label + " | " + cells.join(" | "));
    }
    if (compareBeforeBalance) {
      console.log("旧ロジック比較（明示指定時のみ・6教科・100問×20回）");
      for (const accuracy of [0.8, 0.65]) for (const weakCount of [0, 30]) {
        const weakSet = new Set(englishWordsFor100.slice(0, weakCount).flatMap(word => ["en:ja2en:" + word, "en:en2ja:" + word]));
        const beforeCivicsPicker = args => baselinePicker(args);
        const beforeCivics = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, beforeCivicsPicker, false, beforeReviewCivicsPool)));
        const afterCivics = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, afterCivicsPool)));
        const modes = x => "つながり " + showPct(x.links) + "／まちがいの復習 " + showPct(x.reviews) + "／新しい知識 " + showPct(x.newKnowledge) + "／苦手 " + showPct(x.weak);
        console.log("  正答率" + Math.round(accuracy * 100) + "%・要復習" + weakCount + "語：" + modes(beforeCivics) + " → " + modes(afterCivics));
        console.log("    教科平均（100問）：" + Object.keys(afterCivics.subjects).map(id => id + " " + beforeCivics.subjects[id] + "→" + afterCivics.subjects[id]).join("／"));
      }
    }
    console.log("6教科・英語3級まで・100問×20回（変更前→変更後）");
    for (const accuracy of [0.8, 0.65]) for (const weakCount of [0, 30]) {
      const words = englishWordsFor100.slice(0, weakCount);
      const weakSet = new Set(words.flatMap(word => [`en:ja2en:${word}`, `en:en2ja:${word}`]));
      const before = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, beforePicker, true)));
      const after = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false)));
      const after40 = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker40, false)));
      const modes = x => `つながり ${showPct(x.links)}／まちがいの復習 ${showPct(x.reviews)}／新しい知識 ${showPct(x.newKnowledge)}／苦手 ${showPct(x.weak)}`;
      console.log(`  正答率${Math.round(accuracy * 100)}%・要復習${weakCount}語`);
      console.log(`    種類：変更前 ${modes(before)} → 変更後 ${modes(after)}`);
      console.log(`    直近30問以内の同じ答え：${showPct(before.repeatedAnswers)} → ${showPct(after.repeatedAnswers)}`);
      console.log(`    英単語：${before.englishKinds}種類・最多 ${before.mostCommon[0]} ${before.mostCommon[1]}回 → ${after.englishKinds}種類・最多 ${after.mostCommon[0]} ${after.mostCommon[1]}回`);
      console.log(`    テーマ別の英語出題数（平均/100問）：変更前 ${Object.entries(before.englishThemes).map(([id,n]) => `${id} ${n}`).join("・")} → 変更後 ${Object.entries(after.englishThemes).map(([id,n]) => `${id} ${n}`).join("・")}`);
      console.log(`    今回外す森テーマ語の出題数（20回合計）：${Object.entries(before.removedForestCounts).map(([word,count]) => `${word} ${count}`).join("・")} → ${Object.entries(after.removedForestCounts).map(([word,count]) => `${word} ${count}`).join("・")}`);
      console.log(`    テーマ：最長連続 ${before.maxTagStreak}→${after.maxTagStreak}問、最多 ${before.maxThemeCount}→${after.maxThemeCount}問`);
      console.log(`    上限比較（50%／40%）：最大テーマ ${after.maxThemeCount}／${after40.maxThemeCount}問、最初30問のつながり ${showPct(after.first30Links)}／${showPct(after40.first30Links)}`);
      console.log(`    テーマなし英単語：${showPct(before.untaggedEnglish)} → ${showPct(after.untaggedEnglish)}`);
      console.log(`    教科平均：${Object.keys(after.subjects).map(id => `${id} ${before.subjects[id]}→${after.subjects[id]}`).join("／")}`);
      if (accuracy === 0.65 && after.reviews > 0.20) err(`正答率65%・要復習${weakCount}語で、まちがいの復習が20%を超えています（${showPct(after.reviews)}）`);
      if (accuracy === 0.65 && after.links < 0.55) err(`正答率65%・要復習${weakCount}語で、つながりが55%未満です（${showPct(after.links)}）`);
      // テーマとの関連を優先して語を厳選するため、100語に届かなくても95語以上なら許容する。
      balanceRange("englishKinds", after.englishKinds, `英単語の出題種類が95語未満です（${after.englishKinds}語）`);
      balanceRange("repeatedAnswers", after.repeatedAnswers, `直近30問以内の同じ答えの再出題が15%を超えています（${showPct(after.repeatedAnswers)}）`);
      if (after.mostCommon[1] > 35) err(`最も多く出た英単語が35回を超えています（${after.mostCommon[0]} ${after.mostCommon[1]}回）`);
      balanceRange("themeStreak", after.maxTagStreak, `同じテーマの link/related 最長が10問を超えています（${after.maxTagStreak}問）`);
      balanceRange("themeShare100", after.maxThemeCount, `100問シミュレーションで1テーマが半分を超えています（${after.maxThemeCount}問）`);
    }
     // 日本地理を追加する前（GeoDrillのみ）と後（GeoDrill＋日本地理）を同じ乱数で比較。
     const worldOnlyPool = pool.filter(q => q.subject !== "geography" || q.id.startsWith("geo:"));
     console.log("日本地理の追加前後（世界地理のみ→世界地理＋日本地理、100問×20回）");
     for (const accuracy of [0.8, 0.65]) for (const weakCount of [0, 30]) {
       const weakSet = new Set(englishWordsFor100.slice(0, weakCount).flatMap(word => ["en:ja2en:" + word, "en:en2ja:" + word]));
       const beforeJapan = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, worldOnlyPool)));
       const afterJapan = summarize100(seeds100.map(seed => run100(seed, weakSet, accuracy, afterPicker, false, pool)));
       const modes = x => "つながり " + showPct(x.links) + "／まちがいの復習 " + showPct(x.reviews) + "／新しい知識 " + showPct(x.newKnowledge) + "／苦手 " + showPct(x.weak);
       console.log("  正答率" + Math.round(accuracy * 100) + "%・要復習" + weakCount + "語：種類 " + modes(beforeJapan) + " → " + modes(afterJapan));
       console.log("    教科平均（100問）： " + Object.keys(afterJapan.subjects).map(id => id + " " + beforeJapan.subjects[id] + "→" + afterJapan.subjects[id]).join("／"));
       console.log("    地理テーマ別（平均/100問）：変更前 " + (Object.entries(beforeJapan.geographyThemes).map(([id,n]) => id + " " + n).join("・") || "なし") + " → 変更後 " + (Object.entries(afterJapan.geographyThemes).map(([id,n]) => id + " " + n).join("・") || "なし"));
       console.log("    同じテーマの link/related 最長 " + beforeJapan.maxTagStreak + "→" + afterJapan.maxTagStreak + "問、最大テーマ " + beforeJapan.maxThemeCount + "→" + afterJapan.maxThemeCount + "問");
       console.log("    直近30問以内の同じ答え " + showPct(beforeJapan.repeatedAnswers) + "→" + showPct(afterJapan.repeatedAnswers) + "、テーマのない英単語 " + showPct(beforeJapan.untaggedEnglish) + "→" + showPct(afterJapan.untaggedEnglish));
       if (accuracy === 0.65 && afterJapan.reviews > 0.20) err("日本地理追加後、正答率65%・要復習" + weakCount + "語で復習が20%を超えています");
       if (accuracy === 0.65 && afterJapan.links < 0.55) err("日本地理追加後、正答率65%・要復習" + weakCount + "語でつながりが55%未満です");
       if (afterJapan.repeatedAnswers > 0.15) err("日本地理追加後、直近30問以内の同じ答えが15%を超えています");
       balanceRange("themeStreak", afterJapan.maxTagStreak, "日本地理追加後、同じテーマの連続が10問を超えています");
       balanceRange("themeShare100", afterJapan.maxThemeCount, "日本地理追加後、1テーマが100問の半分を超えています");
     }
 
    }
  }
}

if (runExtendedSimulations) {
// 地理だけ・英語だけ・国語だけ・6教科のどの場合も、テーマのない問題が「新しい知識」として選ばれる。
{
  const allPool = loaded.flatMap(s => s.questions());
  const selections = [
    ["地理だけ", allPool.filter(q => q.subject === "geography")],
    ["社会3分野だけ", allPool.filter(q => socialSubjects.some(subject => subject.id === q.subject))],
    ...socialSubjects.map(subject => [`${subject.name}だけ`, allPool.filter(q => q.subject === subject.id)]),
    ["英語だけ", allPool.filter(q => q.subject === "english")],
    ["国語だけ", allPool.filter(q => q.subject === "kokugo")],
    ["6教科", allPool],
  ];
  const seeds = Array.from({ length:  20 }, (_, i) => 1907 + i * 7919);
  for (const [name, pool] of selections) {
    const untagged = new Set(pool.filter(q => !(q.tags || []).length).map(q => q.id));
    const seen = new Set(), seenAsNew = new Set();
    for (const seed of seeds) {
      const state = LC.fresh();
      let last = null, value = seed;
      const rnd = () => (value = (value * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 300; i++) {
        const next = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
        seen.add(next.q.id);
        if (!(next.q.tags || []).length && next.mode === "new") seenAsNew.add(next.q.id);
        LC.record(state, next.q, true, next.mode === "link", false, next.mode, next.via);
        last = next.q;
      }
    }
    const coverage = untagged.size ? seenAsNew.size / untagged.size : 1;
    const minimumCoverage = balanceTargets.ranges[name === "6教科" ? "untaggedCoverageAllSubjects" : "untaggedCoverage"].min;
    console.log(`${name}：テーマのない問題 ${seenAsNew.size}/${untagged.size}種類（${(coverage * 100).toFixed(1)}%）を新しい知識として出題、全問題 ${seen.size}/${pool.length}種類`);
    if (untagged.size) balanceRange(name === "6教科" ? "untaggedCoverageAllSubjects" : "untaggedCoverage", coverage, `${name}でテーマのない問題の出題種類が基準を下回っています（${(coverage * 100).toFixed(1)}%、基準${(minimumCoverage * 100).toFixed(0)}%）`);
    // coverage の目標範囲チェックで、未出題は重大逸脱としてエラーになる。
  }
}
}

if (runExtendedSimulations) {
// 理科を追加する前（既存3教科）と後（4教科）を、乱数を変えて20回×300問で比較する。
{
  const fullPool = loaded.flatMap(s => s.questions({ grade: "3" }));
  const beforePool = fullPool.filter(q => q.subject !== "science");
  const afterPool = fullPool;
  const run = (seed, pool) => {
    const state = LC.fresh();
    let last = null, activeTag = null, streak = 0, maxTagStreak = 0;
    const subjectCounts = new Map(), themeCounts = new Map(), questionCounts = new Map();
    let value = seed;
    const rnd = () => (value = (value * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const { q, mode, via } = LC.pickNext({ pool, last, state, weak: new Set(), rnd, maxTagStreak: 10, maxThemeShare: 0.5 });
      subjectCounts.set(q.subject, (subjectCounts.get(q.subject) || 0) + 1);
      for (const tag of new Set(q.tags || [])) themeCounts.set(tag, (themeCounts.get(tag) || 0) + 1);
      if (q.subject === "science") questionCounts.set(q.id, (questionCounts.get(q.id) || 0) + 1);
      if (mode === "link") {
        if (q.subject === last.subject) err("つながりの問題が、同じ教科から選ばれました");
        if (q.linkOnly) {
          const expectedVia = "wordLink:" + q.wordLinkPairId + ":" + q.word;
          if (via !== expectedVia || !last || last.id !== q.wordLinkPairId) {
            err(`専用問題「${q.id}」の via または直前の元問題 id が一致しません`);
          }
        } else if (!last.tags.includes(via) || !q.tags.includes(via)) {
          err(`つながり「${via}」が、前後の問題の両方にありません`);
        }
      }
      // 同じテーマの「つながり」または「関連する知識」が続いた長さを数える。
      if ((mode === "link" || mode === "related") && via) {
        if (activeTag === via) streak++;
        else { activeTag = via; streak = 2; }
      } else { activeTag = null; streak = 0; }
      maxTagStreak = Math.max(maxTagStreak, streak);
      LC.record(state, q, i % 5 !== 4, mode === "link", false, mode, via);
      last = q;
    }
    return {
      subjectCounts,
      maxTagStreak,
      maxThemeCount: Math.max(0, ...themeCounts.values()),
      maxThemeId: [...themeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "なし",
      maxScienceRepeat: Math.max(0, ...questionCounts.values()),
    };
  };
  const seeds = Array.from({ length: 20 }, (_, i) => 1009 + i * 7919);
  const before = seeds.map(seed => run(seed, beforePool));
  const after = seeds.map(seed => run(seed, afterPool));
  const summary = results => {
    const ids = ["geography", "english", "history", "science"];
    const subjects = Object.fromEntries(ids.map(id => {
      const values = results.map(r => r.subjectCounts.get(id) || 0);
      return [id, { average: Math.round(values.reduce((a, b) => a + b, 0) / values.length), min: Math.min(...values), max: Math.max(...values), zeroRuns: values.filter(value => value === 0).length }];
    }));
    return {
      maxTagStreak: Math.max(...results.map(r => r.maxTagStreak)),
      maxThemeCount: Math.max(...results.map(r => r.maxThemeCount)),
      maxThemeId: [...results].sort((a, b) => b.maxThemeCount - a.maxThemeCount)[0].maxThemeId,
      maxScienceRepeat: Math.max(...results.map(r => r.maxScienceRepeat)),
      subjects,
    };
  };
  const oldStats = summary(before), newStats = summary(after);
  console.log("300問×20回シミュレーション（変更前＝地理・英語・歴史／変更後＝地理・英語・歴史・理科）");
  console.log(`  同じテーマの最大連続：変更前 ${oldStats.maxTagStreak}問 → 変更後 ${newStats.maxTagStreak}問（maxTagStreak 10以内）`);
  console.log(`  1テーマの最大出題数：変更前 ${oldStats.maxThemeCount}問 → 変更後 ${newStats.maxThemeCount}問（300問の半分150問以内、最多「${newStats.maxThemeId}」）`);
  console.log(`  理科1問あたりの最大出題回数：変更前 対象なし → 変更後 ${newStats.maxScienceRepeat}回`);
  for (const id of ["geography", "english", "history", "science"]) {
    const a = oldStats.subjects[id], b = newStats.subjects[id];
    console.log(`  ${id} 出題数（変更前 平均${a.average}・${a.min}〜${a.max}／変更後 平均${b.average}・${b.min}〜${b.max}）`);
  }
  balanceRange("themeStreak", newStats.maxTagStreak, `同じテーマの連続が maxTagStreak 10 を超えています（最大 ${newStats.maxTagStreak}問）`);
  balanceRange("themeShare300", newStats.maxThemeCount, `1つのテーマ「${newStats.maxThemeId}」が300問の半分を超えています（最大 ${newStats.maxThemeCount}問）`);
  if (newStats.subjects.science.zeroRuns > 0) warnings.push(`出題バランス：300問シミュレーションで理科が出題されない seed があります（${newStats.subjects.science.zeroRuns}/20回）`);
}
}
// テーマ連続数が上限に達したら、教科・テーマ名に関係なく mode:new に切り替える。
{
  const last = { id: "test:last", subject: "geography", tags: ["test-theme"] };
  const candidates = [
    { id: "test:same", subject: "english", tags: ["test-theme"] },
    { id: "test:other", subject: "english", tags: ["other-theme"] },
    { id: "test:history", subject: "history", tags: ["other-theme"] },
  ];
  const state = { ...LC.fresh(), streakTag: "test-theme", tagStreak: 10 };
  const next = LC.pickNext({ pool: candidates, last, state, weak: new Set(), rnd: () => 0 });
  if (next.mode !== "new" || next.q.id !== "test:other") err("同じテーマが10問続いたあと、同じ教科内で別テーマの新しい問題に切り替わりません");
}
// テーマの連続数は、出題モードや教科ではなく問題のタグで数える。
{
  const state = LC.fresh();
  const a = { id: "test:tag-a", subject: "geography", label: "A", tags: ["theme-a"] };
  const b = { id: "test:tag-b", subject: "english", label: "B", tags: ["theme-a"] };
  const c = { id: "test:tag-c", subject: "history", label: "C", tags: ["theme-b"] };
  LC.record(state, a, true, false, false, "new");
  LC.record(state, b, true, false, false, "new");
  if (state.tagStreak !== 2 || state.streakTag !== "theme-a") err("教科や出題モードをまたいだテーマの連続数が正しく記録されていません");
  LC.record(state, c, true, false, false, "new");
  if (state.tagStreak !== 1 || state.streakTag !== "theme-b") err("別のテーマに移ったとき連続数がリセットされていません");
}
// 直近300問でテーマが半分に達したら、そのテーマを含まない問題を優先する。
{
  const last = { id: "test:last", subject: "geography", tags: ["test-theme"] };
  const over = { id: "test:over", subject: "english", tags: ["test-theme"] };
  const other = { id: "test:other", subject: "english", tags: ["other-theme"] };
  const state = { ...LC.fresh(), attempts: 1, themeRecent: [["test-theme"], ["test-theme"], ["test-theme"], ["test-theme"], ["test-theme"], [], [], [], [], []], themeCounts: { "test-theme": 5 } };
  const next = LC.pickNext({ pool: [over, other], last, state, weak: new Set(), rnd: () => 0 });
  if (next.q.id !== other.id || next.q.subject !== over.subject) err("出題数が5割に達したテーマを避ける際、同じ教科内の別テーマに差し替えられていません");
}
// 出題履歴が短い最初の数問では、まだ一度も出ていないテーマを過剰と判定しない。
{
  const last = { id: "test:early-last", subject: "geography", tags: ["early-theme"] };
  const linked = { id: "test:early-linked", subject: "english", tags: ["early-theme"] };
  const state = { ...LC.fresh(), themeRecent: [[]], themeCounts: {} };
  const next = LC.pickNext({ pool: [last, linked], last, state, weak: new Set(), rnd: () => 0 });
  if (next.mode !== "link" || next.q.id !== linked.id) err("履歴が短いときに未出題テーマまで過剰と判定しています");
}
// 教科ごとの直近問題は、候補の教科を変えず同じ教科・同じテーマ内で使う。
{
  const last = { id: "test:last", subject: "geography", tags: ["test-theme"] };
  const recent = { id: "test:recent", subject: "english", tags: ["test-theme"] };
  const alternative = { id: "test:alternative", subject: "english", tags: ["test-theme"] };
  const state = { ...LC.fresh(), recentBySubject: { english: [recent.id] } };
  const next = LC.pickNext({ pool: [recent, alternative], last, state, weak: new Set(), rnd: () => 0 });
  if (next.mode !== "link" || next.q.id !== alternative.id) err("教科ごとの直近記録が、同じ教科・同じテーマの別問題を選べていません");
  for (let i = 0; i < 12; i++) LC.record(state, { id: `test:record:${i}`, subject: "history", label: "記録" }, true);
  if (state.recentBySubject.history.length !== 12) err("教科ごとの直近問題が12問分記録されていません");
}


// 復習・苦手の間隔、保存データ移行、50問以内の同一問題再出題を検査する。
{
  const first = { id: "test:review", subject: "history", label: "復習", tags: [] };
  const state = LC.fresh();
  LC.record(state, first, false);
  if (state.due[first.id] !== 51 || state.miss[first.id] !== 1) err("最初のまちがいは50問後に予定されません");
  state.attempts = 51;
  const due = LC.pickNext({ pool: [first], last: null, state, weak: new Set(), rnd: () => 0 });
  if (due.mode !== "review" || due.q.id !== first.id) err("50問後の期限が来た復習を優先できません");
  LC.record(state, first, false, false, false, "review");
  if (state.due[first.id] !== 202 || state.miss[first.id] !== 2) err("復習で再度まちがえた問題は150問後に予定されません");
  LC.record(state, first, false, false, false, "review");
  if (state.due[first.id] !== undefined || state.miss[first.id] !== 3) err("3回目のまちがいで復習予定が作られています");

  const other = { id: "test:other", subject: "science", label: "別問題", tags: [] };
  const recentState = LC.fresh();
  recentState.recentIds = [first.id];
  const notRepeated = LC.pickNext({ pool: [first, other], last: null, state: recentState, weak: new Set(), rnd: () => 0 });
  if (notRepeated.q.id === first.id) err("通常問題が全教科共通の直近50問以内に再出題されています");

  const cappedState = LC.fresh();
  cappedState.attempts = 100;
  cappedState.modeRecent = ["review"];
  cappedState.due = { "test:due": 100 };
  cappedState.miss = { "test:due": 1 };
  const capped = LC.pickNext({ pool: [{ ...first, id: "test:due" }, other], last: null, state: cappedState, weak: new Set(), rnd: () => 0 });
  if (capped.mode === "review") err("直近50問に復習があるのに、2問目の復習を出しています");

  const queueState = LC.fresh();
  for (let i = 0; i < 31; i++) {
    queueState.miss["test:queued:" + i] = 1;
    queueState.due["test:queued:" + i] = i + 1;
  }
  LC.record(queueState, { id: "test:queue-new", subject: "history", label: "新規", tags: [] }, false);
  if (Object.keys(queueState.due).length !== 30
    || Object.prototype.hasOwnProperty.call(queueState.due, "test:queued:0")
    || !Object.prototype.hasOwnProperty.call(queueState.due, "test:queued:30")) {
    err("復習予定が30問に制限されず、期限の古い予定から削除されていません");
  }

  const weakQuestion = { id: "test:weak", subject: "geography", label: "苦手", tags: ["weak-theme"] };
  const weakOther = { id: "test:weak-other", subject: "english", label: "別", tags: ["weak-theme"] };
  const recentWeakState = LC.fresh();
  recentWeakState.attempts = 49;
  recentWeakState.recentIds = [weakQuestion.id];
  const recentWeak = LC.pickNext({ pool: [weakQuestion, weakOther], last: null, state: recentWeakState, weak: new Set([weakQuestion.id]), rnd: () => 0 });
  if (recentWeak.mode === "weak") err("直近50問以内に出た問題を、ほかのアプリの苦手として再出題しています");

  const weakState = LC.fresh();
  weakState.attempts = 49;
  const weakFirst = LC.pickNext({ pool: [weakQuestion, weakOther], last: null, state: weakState, weak: new Set([weakQuestion.id]), rnd: () => 0 });
  if (weakFirst.mode !== "weak") err("苦手が50問目に出題されません");
  LC.record(weakState, weakQuestion, true, false, false, "weak");
  weakState.attempts = 99;
  const tooSoon = LC.pickNext({ pool: [weakQuestion, weakOther], last: null, state: weakState, weak: new Set([weakQuestion.id]), rnd: () => 0 });
  if (tooSoon.mode === "weak") err("同じ苦手が150問未満で再出題されています");
  weakState.attempts = 249;
  weakState.recentIds = [];
  weakState.miss = {};
  weakState.due = {};
  const afterCooldown = LC.pickNext({ pool: [weakQuestion, weakOther], last: null, state: weakState, weak: new Set([weakQuestion.id]), rnd: () => 0 });
  if (afterCooldown.mode !== "weak") err("150問以上あけた同じ苦手が再出題されません");

  const previousStored = storage[LC.KEY];
  storage[LC.KEY] = JSON.stringify({
    attempts: 200,
    miss: { "old:first": 1, "old:second": 2, "old:third": 3 },
    due: { "old:first": 205, "old:second": 220, "old:third": 300 },
    modeRecent: Array(20).fill("new")
  });
  const migrated = LC.load();
  if (migrated.due["old:first"] !== 250 || migrated.due["old:second"] !== 350
    || migrated.due["old:third"] !== undefined || migrated.reviewScheduleVersion !== 2) {
    err("古い5問後・20問後の予定を新しい間隔へ移行できません");
  }
  if (previousStored === undefined) delete storage[LC.KEY]; else storage[LC.KEY] = previousStored;
}

// main の旧設定（5/20問後・復習3/20問・苦手8問に1回）と、新設定を同じ問題・乱数で比較する。
// 英語の英→日・日→英は word を共通キーにして、同じ単語として数える。
{
  const simulationPool = loaded.flatMap(subject => subject.questions({ grade: "3" }));
  const englishWords = [...new Set(simulationPool.filter(q => q.subject === "english").map(q => q.word))];
  const geoWeakIds = simulationPool.filter(q => q.subject === "geography").slice(0, 30).map(q => q.id);
  const runFrequency = (seed, length, accuracy, weakSet, baseline) => {
    const state = LC.fresh();
    let last = null, value = seed, answerValue = seed + 104729;
    const rnd = () => (value = value * 16807 % 2147483647) / 2147483647;
    const answerRnd = () => (answerValue = answerValue * 48271 % 2147483647) / 2147483647;
    const counts = { link: 0, new: 0, review: 0, weak: 0 };
    const recentKeys = [];
    let repeatedWithin50 = 0, englishCount = 0, englishGrade3 = 0, wordLinkErrors = 0;
    let maxDue = 0;
    const weakShown = new Map();
    let weakRepeatViolations = 0;
    for (let i = 0; i < length; i++) {
      const options = baseline
        ? { reviewLimit: 3, reviewWindow: 20, weakEvery: 8, weakRepeatWindow: 0, weakAvoidRecent: false }
        : {};
      const next = LC.pickNext({ pool: simulationPool, last, state, weak: weakSet, rnd, ...options });
      const { q, mode, via } = next;
      const category = mode === "related" ? "link" : mode;
      counts[category] = (counts[category] || 0) + 1;
      const key = q.subject === "english" ? "english:" + q.word : q.id;
      if (recentKeys.slice(-50).includes(key)) repeatedWithin50++;
      recentKeys.push(key);
      if (q.subject === "english") {
        englishCount++;
        if (String(q.grade) === "3") englishGrade3++;
      }
      if (q.linkOnly && (mode !== "link" || !last || last.id !== q.wordLinkPairId || via !== "wordLink:" + q.wordLinkPairId + ":" + q.word)) wordLinkErrors++;
      if (mode === "weak") {
        const previous = weakShown.get(q.id);
        if (previous !== undefined && state.attempts + 1 - previous < 150) weakRepeatViolations++;
        weakShown.set(q.id, state.attempts + 1);
      }
      const settings = baseline
        ? { reviewFirstInterval: 5, reviewRepeatInterval: 20, reviewMaxMisses: Infinity, reviewQueueLimit: Infinity }
        : {};
      LC.record(state, q, answerRnd() < accuracy, mode === "link", false, mode, via, settings);
      if (baseline) {
        state.recentIds = state.recentIds.slice(-8);
        state.modeRecent = state.modeRecent.slice(-20);
      }
      maxDue = Math.max(maxDue, Object.keys(state.due).length);
      last = q;
    }
    const finalDue = Object.keys(state.due).length;
    return { counts, repeatedWithin50, englishCount, englishGrade3, wordLinkErrors, maxDue, finalDue, weakRepeatViolations };
  };
  const summarizeFrequency = runs => {
    const n = runs.length, total = runs.reduce((sum, r) => sum + r.counts.link + r.counts.new + r.counts.review + r.counts.weak, 0);
    const sum = key => runs.reduce((v, r) => v + r[key], 0);
    const counts = Object.fromEntries(["link", "new", "review", "weak"].map(mode => [mode, runs.reduce((v, r) => v + r.counts[mode], 0) / total]));
    return {
      counts,
      repeated: sum("repeatedWithin50") / total,
      englishPer100: sum("englishCount") / n / (total / n) * 100,
      grade3: sum("englishGrade3") / Math.max(1, sum("englishCount")),
      maxDue: Math.max(...runs.map(r => r.maxDue)),
      averageDue: sum("maxDue") / n,
      maxFinalDue: Math.max(...runs.map(r => r.finalDue)),
      averageFinalDue: sum("finalDue") / n,
      weakRepeatViolations: sum("weakRepeatViolations"),
      wordLinkErrors: sum("wordLinkErrors"),
    };
  };
  const fmt = value => (value * 100).toFixed(2) + "%";
    for (const length of (runExtendedSimulations ? [100, 300] : [100])) {
    for (const accuracy of [0.8, 0.65]) for (const weakCount of [0, 30]) {
      const weakSet = new Set(weakCount
        ? [...englishWords.slice(0, weakCount).flatMap(word => ["en:ja2en:" + word, "en:en2ja:" + word]), ...geoWeakIds]
        : []);
      const seeds = Array.from({ length: 20 }, (_, i) => 1301 + i * 7919);
      const before = summarizeFrequency(seeds.map(seed => runFrequency(seed, length, accuracy, weakSet, true)));
      const after = summarizeFrequency(seeds.map(seed => runFrequency(seed, length, accuracy, weakSet, false)));
      const label = length + "問×20回・正答率" + Math.round(accuracy * 100) + "%・要復習" + weakCount + "語";
      console.log(label);
      console.log("  種類 main→変更後：つながり " + fmt(before.counts.link) + "→" + fmt(after.counts.link)
        + "／新しい知識 " + fmt(before.counts.new) + "→" + fmt(after.counts.new)
        + "／復習 " + fmt(before.counts.review) + "→" + fmt(after.counts.review)
        + "／苦手 " + fmt(before.counts.weak) + "→" + fmt(after.counts.weak));
      console.log("  同じ問題/単語が50問以内 main→変更後：" + fmt(before.repeated) + "→" + fmt(after.repeated));
      console.log("  英語平均：" + before.englishPer100.toFixed(1) + "→" + after.englishPer100.toFixed(1) + "問/100問、3級割合（変更後）" + fmt(after.grade3));
      console.log("  " + length + "問終了時の復習予定数 main→変更後：" + before.averageFinalDue.toFixed(1) + "（最大" + before.maxFinalDue + "）→" + after.averageFinalDue.toFixed(1) + "（最大" + after.maxFinalDue + "）");
      console.log("  実行中の復習予定ピーク main→変更後：" + before.maxDue + "→" + after.maxDue);
      balanceRange("reviewOrWeakShare", Math.max(after.counts.review, after.counts.weak), label + "：復習または苦手が約2%を超えています");
      balanceRange("repeatedIncreaseVsMain", Math.max(0, after.repeated - before.repeated), label + "：50問以内の同一問題再出題率がmainより減っていません");
      if (after.maxDue > 30) err(label + "：復習予定が30問を超えています");
      if (after.weakRepeatViolations > 0) err(label + "：同じ苦手が150問未満で再出題されています");
      if (after.wordLinkErrors > 0) err(label + "：専用問題が元問題の直後以外に出ています");
      if (length === 100) balanceRange("englishQuestionCountPer100", after.englishPer100, label + "：英語が25〜35問の範囲外です");
      if (length === 300) balanceRange("englishQuestionCountPer100", after.englishPer100, label + "：英語が25〜35問/100問の範囲外です");
      if (accuracy === 0.8 && weakCount === 0) balanceRange("englishGrade3Baseline", after.grade3, label + "：英語3級の割合が58%未満です");
    }
  }
}

console.log(`検査時間：${((Date.now() - checkStartedAt) / 1000).toFixed(1)}秒`);
console.log(`検査結果：エラー ${errors.length}件・警告 ${warnings.length}件`);
if (warnings.length) console.log("\n警告（出題バランス）\n" + warnings.map(s => "  ⚠ " + s).join("\n"));
if (errors.length) { console.error("\nエラー（データの正しさ・大幅な出題バランス逸脱）\n" + errors.map(s => "  ✗ " + s).join("\n")); process.exit(1); }
console.log("\nエラーはありません ✓");
