// LinkChain の記録のバックアップ（ファイルの中身を作る・確かめる）
// - ここでは localStorage にさわらない。保存と画面は index.html が受け持つ。
// - ファイルの形：{ format: "linkchain-backup", version: 1, exportedAt: 書き出した日時, state: 記録 }
// - 形がちがう記録を保存するとアプリが動かなくなるので、読み込む前に必ず parse() で確かめる。
// - 知らない項目は消さずに残す（あとから項目を足した記録も、そのまま戻せるように）。
const LinkChainBackup = (() => {
  "use strict";
  const FORMAT = "linkchain-backup", VERSION = 1;
  const MAX_SIZE = 1024 * 1024; // 1MB（ふつうの記録は数十KB）
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const isCount = v => Number.isInteger(v) && v >= 0;
  const isStrings = v => Array.isArray(v) && v.every(x => typeof x === "string");
  const optional = (v, test) => v === undefined || test(v);

  // 細かい直し（古い形・多すぎる履歴など）は engine.js の load() がする。ここでは、大もとの形だけを確かめる
  const isState = s => isObj(s) && s.v === 1
    && ["combo", "best", "links", "attempts"].every(k => isCount(s[k]))
    && isObj(s.due) && Object.values(s.due).every(Number.isFinite)
    && isObj(s.miss) && Object.values(s.miss).every(isCount)
    && optional(s.recent, isStrings) && optional(s.recentIds, isStrings)
    && optional(s.subjects, v => v === null || isStrings(v))
    && optional(s.grade, v => v === null || ["5", "4", "3"].includes(v));

  function create(state, now = new Date()) {
    return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: now.toISOString(), state }, null, 1);
  }
  function fileName(now = new Date()) {
    const two = n => String(n).padStart(2, "0");
    return `linkchain-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.json`;
  }
  // 正しければ { ok: true, state, exportedAt }、ちがえば { ok: false, error: 画面に出す文 }
  function parse(text) {
    const bad = error => ({ ok: false, error });
    if (typeof text !== "string" || text.length > MAX_SIZE) return bad("ファイルが大きすぎて読み込めません。");
    let file;
    try { file = JSON.parse(text.replace(/^\uFEFF/, "")); } catch (e) { return bad("LinkChainの記録のファイルではないか、中身がこわれています。"); }
    if (!isObj(file) || file.format !== FORMAT) return bad("LinkChainの記録のファイルではありません。");
    if (file.version !== VERSION) return bad("このファイルの形には対応していません。ページを開き直してから、もう一度ためしてください。");
    if (!isState(file.state)) return bad("ファイルの中身がこわれているので、読み込めません。");
    const time = typeof file.exportedAt === "string" ? new Date(file.exportedAt) : null;
    return { ok: true, state: file.state, exportedAt: time && !Number.isNaN(time.getTime()) ? time : null };
  }
  return { MAX_SIZE, create, fileName, parse };
})();
