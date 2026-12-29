#!/usr/bin/env node
// 線にそった出題（chain-walk.js）のテスト。小さな線を使って、選び方と記録の決まりを確かめる。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const W = vm.runInNewContext(`${readFileSync(new URL("../chain-walk.js", import.meta.url), "utf8")}\nChainWalk`);
let count = 0;
const test = (name, fn) => { fn(); count += 1; console.log(`✓ ${name}`); };
const plain = v => JSON.parse(JSON.stringify(v));
// a → b → c → d → a の輪と、b → x → d の分かれ道
const next = W.graph([
  { steps: [{ q: "a" }, { q: "b", why: "aからb" }, { q: "c", why: "bからc" }, { q: "d", why: "cからd" }, { q: "a", why: "dからa" }] },
  { steps: [{ q: "b" }, { q: "x", why: "bからx" }, { q: "d", why: "xからd" }] },
]);
const TODAY = "2027-01-02", YESTERDAY = "2027-01-01";
const q = (id, subject = "s") => ({ id, subject, label: id.toUpperCase() });
const fullPool = ["a", "b", "c", "d", "x"].map(id => q(id));
const pick = ({ pool = fullPool, lastId = null, seen = {}, rnd = () => 0, lastGroup } = {}) =>
  W.pick({ next, pool, lastId, lastGroup, state: { seenOn: seen }, day: TODAY, rnd, groupOf: item => item.subject });
const RNDS = [0, 0.3, 0.6, 0.99].map(v => () => v);

test("線の次の問題へ進み、理由を返す", () => {
  const r = pick({ lastId: "a" });
  assert.deepEqual([r.q.id, r.mode, r.why], ["b", "link", "aからb"]);
});
test("分かれ道では、今日まだ出ていない方へ進む", () => {
  for (const rnd of RNDS) assert.equal(pick({ lastId: "b", seen: { c: TODAY }, rnd }).q.id, "x");
});
test("どちらも今日まだなら、しばらく出ていない方へ進む", () => {
  for (const rnd of RNDS) assert.equal(pick({ lastId: "b", seen: { x: YESTERDAY }, rnd }).q.id, "c");
});
test("線の先が全部今日出ていたら、まだ出ていない問題へ飛ぶ", () => {
  for (const rnd of RNDS) {
    const r = pick({ lastId: "a", seen: { a: TODAY, b: TODAY }, rnd });
    assert.equal(r.mode, "start"); assert.equal(r.why, ""); assert.ok(["c", "d", "x"].includes(r.q.id));
  }
});
test("はずした教科はとばして先へ進み、理由は出さない", () => {
  const r = pick({ lastId: "a", pool: [q("a"), q("d")], seen: { a: TODAY } });
  assert.deepEqual([r.q.id, r.mode, r.why], ["d", "skip", ""]);
});
test("今日出た問題を通りぬけて先へは進まない", () => {
  assert.equal(pick({ lastId: "a", seen: { a: TODAY, b: TODAY, c: TODAY, x: TODAY } }).mode, "start");
});
test("全部今日出ていたら null（次の日はまた出る）", () => {
  const all = day => Object.fromEntries(fullPool.map(item => [item.id, day]));
  assert.equal(pick({ lastId: "a", seen: all(TODAY) }), null);
  assert.ok(pick({ lastId: "a", seen: all(YESTERDAY) }));
  assert.equal(pick({ pool: [] }), null);
});
test("線の上にない問題は出さない", () => assert.equal(pick({ pool: [q("other")] }), null));
test("飛ぶときは、ちがうまとまりを先に選ぶ", () => {
  const pool = [q("a", "s"), q("c", "s"), q("d", "t")];
  for (const rnd of RNDS) assert.equal(pick({ pool, lastGroup: "s", rnd }).q.id, "d");
});
test("新しく始めるときは、始まりの問題（starts）を先に選ぶ", () => {
  const walk = opt => W.pick({ next, pool: fullPool, lastId: null, state: { seenOn: {} }, day: TODAY, groupOf: item => item.subject, starts: ["c", "x"], ...opt });
  for (const rnd of RNDS) {
    assert.ok(["c", "x"].includes(walk({ rnd }).q.id));
    assert.equal(walk({ rnd, state: { seenOn: { c: YESTERDAY } } }).q.id, "x"); // しばらく出ていない方
    assert.equal(walk({ rnd, state: { seenOn: { c: TODAY } } }).q.id, "x");
    assert.ok(["a", "b", "d"].includes(walk({ rnd, state: { seenOn: { c: TODAY, x: TODAY } } }).q.id)); // starts がなくなったら、ほかの問題
    assert.equal(walk({ rnd, pool: [q("a"), q("b")], }).mode, "start"); // 選んだ教科に starts がなくても始められる
    assert.equal(walk({ rnd, lastId: "a" }).q.id, "b"); // 線の先があるときは、starts より線を先にする
  }
});
test("飛ぶときは、ちがうまとまりに始まりの問題がなくても、残っている始まりの問題を先に選ぶ", () => {
  const jump = (pool, starts, rnd) => W.pick({ next, pool, lastId: null, lastGroup: "s", state: { seenOn: {} }, day: TODAY, rnd, groupOf: item => item.subject, starts }).q.id;
  for (const rnd of RNDS) {
    assert.equal(jump([q("a", "s"), q("c", "s"), q("d", "t")], ["c"], rnd), "c"); // t に始まりの問題がない
    assert.equal(jump([q("a", "s"), q("c", "s"), q("d", "t"), q("x", "t")], ["c", "x"], rnd), "x"); // 両方にあれば、ちがうまとまり
  }
});
test("前の問題が線の上になくても始められる", () => assert.equal(pick({ lastId: "geo:unknown" }).mode, "start"));
test("記録：つないだ数・連続正解・出た日・続けてつないだ問題", () => {
  const s = { attempts: 0, links: 0, combo: 0, best: 0, recent: [], recentIds: [], trail: [], seenOn: {} };
  W.record(s, q("a"), { ok: true, mode: "start", day: TODAY });
  W.record(s, q("b"), { ok: true, mode: "link", day: TODAY });
  W.record(s, q("c"), { ok: true, mode: "link", hinted: true, day: TODAY });
  assert.deepEqual([s.attempts, s.links, s.combo, s.best], [3, 2, 2, 2]);
  W.record(s, q("d"), { ok: false, mode: "link", day: TODAY });
  assert.deepEqual([s.links, s.combo, s.best], [2, 0, 2]);
  assert.deepEqual(plain(s.trail), ["B", "C", "D"]);
  W.record(s, q("x"), { ok: true, mode: "start", day: TODAY });
  assert.deepEqual(plain(s.trail), ["X"]);
  assert.equal(s.links, 2);
  assert.deepEqual(plain(s.seenOn), { a: TODAY, b: TODAY, c: TODAY, d: TODAY, x: TODAY });
});
test("記録：つづき（skip）は前の問題とつなげず、次の link からまたつなげる", () => {
  const s = { attempts: 0, links: 0, combo: 0, best: 0, recent: [], recentIds: [], trail: [], seenOn: {} };
  W.record(s, q("a"), { ok: true, mode: "start", day: TODAY });
  W.record(s, q("b"), { ok: true, mode: "link", day: TODAY });
  assert.deepEqual(plain(s.trail), ["A", "B"]);
  const links = s.links;
  W.record(s, q("d"), { ok: true, mode: "skip", day: TODAY });
  assert.deepEqual(plain(s.trail), ["D"]); // 前の問題と矢印でつながらない
  assert.equal(s.links, links); // つないだ数は増えない
  W.record(s, q("a"), { ok: true, mode: "link", day: TODAY });
  assert.deepEqual(plain(s.trail), ["D", "A"]); // skip の問題から次へはつながる
  assert.equal(s.links, links + 1);
});
test("日付は端末の日付で YYYY-MM-DD", () => assert.equal(W.dayOf(new Date(2027, 0, 5, 23, 59)), "2027-01-05"));
console.log(`${count}件のテストがすべて通りました ✓`);
