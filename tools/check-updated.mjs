#!/usr/bin/env node
// ページの一番下の「更新日」を直し忘れていないかを確かめる（PR のときだけ使う）。
//   node tools/check-updated.mjs              # origin/main とくらべる
//   node tools/check-updated.mjs <くらべる先>
// 画面に関わるファイルを変えたら、更新日を、その作業を始めた日（日本時間）以降の日付にする。
// 文書・検査・GitHub の設定だけの変更では、直さなくてよい。
import { execFileSync } from "node:child_process";
import fs from "node:fs";

// ページと、変えたらそのページの更新日を直すファイル
const PAGES = { "index.html": () => true };
const IGNORE = [/\.md$/, /^\.github\//, /^\.claude\//, /^tools\//, /^scripts\//, /^docs\//, /^sitemap\.xml$/, /^LICENSE$/, /^\.gitignore$/];
const UPDATED = /更新日 <time datetime="(\d{4}-\d{2}-\d{2})">\1<\/time>/;

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const lines = s => s.split("\n").filter(Boolean);
const jst = date => new Date(date.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

let base;
try { base = git("merge-base", process.argv[2] || "origin/main", "HEAD"); } catch (e) {
  console.error("くらべる先が見つかりません。git fetch origin main をしてから、もう一度実行してください。"); process.exit(1);
}
const changed = [...new Set([...lines(git("diff", "--name-only", "--no-renames", base)), ...lines(git("ls-files", "--others", "--exclude-standard"))])]
  .filter(f => !IGNORE.some(re => re.test(f)));

let errors = 0;
const fail = msg => { console.error(`✗ ${msg}`); errors++; };
for (const [page, uses] of Object.entries(PAGES)) {
  const m = UPDATED.exec(fs.readFileSync(page, "utf8"));
  if (!m || isNaN(new Date(m[1]))) { fail(`${page}：「更新日」が見つからないか、形がちがいます（YYYY-MM-DD）`); continue; }
  if (m[1] > jst(new Date())) fail(`${page}：更新日 ${m[1]} が、今日より先の日付です`);
  const mine = changed.filter(uses);
  if (!mine.length) continue;
  const first = lines(git("log", "--reverse", "--format=%aI", `${base}..HEAD`, "--", ...mine))[0];
  const need = jst(first ? new Date(first) : new Date());
  if (m[1] < need) fail(`${page}：画面に関わるファイル（${mine.slice(0, 3).join("、")}${mine.length > 3 ? " など" : ""}）を変えたので、更新日を ${m[1]} から ${need} 以降に直してください`);
}
if (errors) process.exit(1);
console.log("更新日 ✓");
