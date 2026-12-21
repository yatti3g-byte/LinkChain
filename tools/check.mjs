#!/usr/bin/env node
// LinkChain のチェック：StudyDesk・GeoDrill のデータと、内蔵の歴史問題を読み、問題やつながりを確かめる。
// 使い方：node tools/check.mjs <StudyDesk（ThinkTrace）のフォルダ> <GeoDrill のフォルダ>
//   例）node tools/check.mjs ../ThinkTrace ../GeoDrill
// StudyDesk・GeoDrill 側のデータの形が変わったら、ここで止まる（約束が守られているかの確認）。
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [studyDir = "../ThinkTrace", geoDir = "../GeoDrill"] = process.argv.slice(2).map(p => path.resolve(p));
const errors = [], notes = [];
const err = m => errors.push(m), note = m => notes.push(m);

// ブラウザのかわり：読み込むファイルの場所を、手元のフォルダに置きかえる
const storage = {};
const ctx = {
  console, Math, JSON, Set, Map, Promise, Function,
  localStorage: { getItem: k => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); } },
  document: { head: { appendChild(s) {
    const file = s.src.startsWith("/ThinkTrace/") ? path.join(studyDir, s.src.slice("/ThinkTrace/".length)) : s.src.startsWith("/GeoDrill/") ? path.join(geoDir, s.src.slice("/GeoDrill/".length)) : null;
    try { vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: file }); setTimeout(s.onload); } catch (e) { err(`${s.src} を読み込めません（${e.message}）`); setTimeout(s.onerror); }
  } }, createElement: () => ({}) },
  setTimeout,
};
vm.createContext(ctx);
for (const f of ["engine.js", "links.js", "subjects/geography.js", "subjects/english.js", "subjects/history.js"]) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
// geography.js は Function(...) で変数を探すので、同じ文脈で動くようにする
ctx.Function = (...a) => vm.runInContext(`(function(){ ${a[a.length - 1]} })`, ctx);

const LC = vm.runInContext("LinkChain", ctx), TAGS = vm.runInContext("LINK_TAGS", ctx), GEO_TAGS = vm.runInContext("GEO_TAGS", ctx);
const loaded = [];
for (const s of LC.subjects) { if (await s.load()) loaded.push(s); else err(`教科「${s.name}」のデータを読み込めません`); }

const historySubject = LC.subjects.find(s => s.id === "history");
if (!historySubject) err("歴史の教科が登録されていません");
else {
  const historyQuestions = historySubject.questions({ grade: "3" });
  if (historyQuestions.length < 30) err(`歴史の問題が少なすぎます（${historyQuestions.length}問）`);
  for (const q of historyQuestions) if (!/^history:[a-z0-9-]+$/.test(q.id)) err(`歴史の問題 id が正しくありません（${q.id}）`);
}
const WORDS = vm.runInContext("typeof WORDS !== 'undefined' ? WORDS : []", ctx);
const wordSet = new Set(WORDS.map(w => w.word));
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
    }
  }
}

for (const grade of ["5", "4", "3"]) {
  const pool = loaded.flatMap(s => s.questions({ grade }));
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
    if (participating.length < 2) err(`つながり「${TAGS[id].label}」は2つ以上の教科に問題がありません`);
    for (const item of participating) if (item.count < 2) {
      err(`つながり「${TAGS[id].label}」の${item.subject.name}の問題が2問未満です（${item.count}問）`);
    }
    if (participating.length >= 2 && participating.every(x => x.count >= 2)) {
      console.log(`  つながり「${TAGS[id].label}」：${participating.map(x => `${x.subject.name} ${x.count}問`).join("・")}`);
    }
  }
}

// 記録の単体チェック：つながり数は横断出題だけ、まちがいは3問後に復習できる。
{
  const state = LC.fresh();
  const q = { id: "test:linked", label: "テスト" };
  LC.record(state, q, false);
  if (state.links !== 0) err("横断出題でない問題まで「つないだ数」に加算されています");
  LC.record(state, q, false, true);
  if (state.links !== 0) err("教科をまたいだ問題をまちがえたのに「つないだ数」に加算されています");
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
  const fillers = [1, 2, 3].map(i => ({ id: `test:next:${i}`, label: `次の問題${i}`, subject: "english", tags: [] }));
  for (const q of fillers) LC.record(state, q, true);
  const next = LC.pickNext({ pool: [missed, ...fillers], last: fillers[2], state, weak: new Set(), rnd: () => 0 });
  if (next.q.id !== missed.id || next.mode !== "review") err("まちがえた問題が、3問解いたあとに復習として出てきません");
}

// 全問正解の連続プレイ：61〜120問目に「まちがいの復習」が出ず、教科横断のつながりが起きる。
{
  const pool = loaded.flatMap(s => s.questions({ grade: "3" }));
  const state = LC.fresh(); let last = null, links = 0;
  let seed = 17; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 1; i <= 120; i++) {
    const { q, mode } = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
    if (i >= 61 && i <= 120 && mode === "review") err(`全問正解の${i}問目に「まちがいの復習」が出ました`);
    if (mode === "link") links++;
    LC.record(state, q, true, mode === "link");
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
    const { q } = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
    if (!pool.some(item => item.id === q.id)) err(`歴史だけの${i + 1}問目に、選択した教科以外の問題が出ました`);
    LC.record(state, q, true);
    last = q;
  }
  if (pool.length) console.log(`歴史だけ100問：問題を続けて選べました（${pool.length}問から出題）`);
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
  delete legacy.historyRecentIds; // 追加前の linkChainV1 を読み込む
  storage[LC.KEY] = JSON.stringify(legacy);
  const loadedState = LC.load();
  if (!Array.isArray(loadedState.historyRecentIds)) err("古い linkChainV1 に historyRecentIds が補われていません");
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

// 次の問題の選び方：つながりのある問題が、別の教科から選ばれるか
{
  const pool = loaded.flatMap(s => s.questions({ grade: "3" }));
  const simulate = historyLimit => {
    const state = LC.fresh(); let last = null, link = 0;
    const subjectCounts = new Map(), historyCounts = new Map();
    let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const { q, mode, via } = LC.pickNext({ pool, last, state, weak: new Set(), rnd });
      subjectCounts.set(q.subject, (subjectCounts.get(q.subject) || 0) + 1);
      if (q.subject === "history") historyCounts.set(q.id, (historyCounts.get(q.id) || 0) + 1);
      if (mode === "link") {
        link++;
        if (q.subject === last.subject) err("つながりの問題が、同じ教科から選ばれました");
        if (!last.tags.includes(via) || !q.tags.includes(via)) err(`つながり「${via}」が、前の問題（${last.id}）と次の問題（${q.id}）の両方に入っていません`);
      }
      LC.record(state, q, i % 5 !== 4);
      if (historyLimit === 0) state.historyRecentIds = [];
      else state.historyRecentIds = state.historyRecentIds.slice(-historyLimit);
      last = q;
    }
    return { link, subjectCounts, historyTotal: [...historyCounts.values()].reduce((sum, n) => sum + n, 0), historyMax: Math.max(0, ...historyCounts.values()) };
  };
  const current = simulate(0), historyLimited = simulate(4);
  const counts = result => ["geography", "english", "history"].map(id => `${id} ${result.subjectCounts.get(id) || 0}`).join("・");
  console.log(`300問シミュレーション（歴史だけ直近4問を避ける）：`);
  console.log(`  従来：${counts(current)}・横断 ${current.link}問・歴史1問あたり最大 ${current.historyMax}回`);
  console.log(`  変更後：${counts(historyLimited)}・横断 ${historyLimited.link}問・歴史 ${historyLimited.historyTotal}問・歴史1問あたり最大 ${historyLimited.historyMax}回`);
  if (historyLimited.historyMax >= current.historyMax) err("歴史だけの再出題間隔を広げても、最大くり返し回数が減っていません");
  for (const id of ["geography", "english"]) {
    const diff = Math.abs((historyLimited.subjectCounts.get(id) || 0) - (current.subjectCounts.get(id) || 0));
    if (diff > 5) err(`歴史の問題だけを入れ替えた結果、${id}の出題数が大きく変わりました（差 ${diff}問）`);
  }
  if (historyLimited.link < 60) err(`教科をまたいだつながりが少なすぎます（300問中 ${historyLimited.link}問）`);
}

if (notes.length) console.log(`\n注意 ${notes.length}件\n` + notes.map(s => "  - " + s).join("\n"));
if (errors.length) { console.error(`\nエラー ${errors.length}件\n` + errors.map(s => "  ✗ " + s).join("\n")); process.exit(1); }
console.log("\nエラーはありません ✓");
