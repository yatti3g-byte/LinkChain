// LinkChain のしくみ：教科の登録と、記録の読み書き（教科のことは知らない）
// - 教科は subjects/*.js が LinkChain.addSubject({...}) で登録する。独立データは data/*.js に置き、読み込み側で変換する。
// - 次の問題の選び方は chain-walk.js、問題どうしのつながりは chains.js にある。
// - 記録は linkChainV1 だけに保存する。StudyDesk・GeoDrill の記録は書きかえない。
//
// 教科の形：
//   { id, name, color, group?・groupName?（同じまとまりの教科。社会は地理・歴史・公民で "social"。groupName は画面に出す名前）,
//     load(): Promise<boolean>   データを読み込む。読めなければ false（その教科は休む）
//     questions(opts): 問題の配列  [{ id, prompt, choices: [4つ], answer: 正解の番号, explain, label }]
//     practice(q): { url, text } か null   まちがえたときに、くわしく練習できるほかのアプリへの案内（なくてもよい） }
const LinkChain = (() => {
  "use strict";
  const KEY = "linkChainV1";
  const subjects = [];
  const addSubject = s => { subjects.push(s); };

  // 独立した選択問題データの形式確認と id 重複除外を共通化する。
  // 最初の同一 id を残し、後続の同一 id は復習記録の混線を防ぐため除外する。
  function validUniqueChoiceItems(list) {
    if (!Array.isArray(list)) return [];
    const valid = list.filter(item => item
      && item.type === "choice"
      && typeof item.id === "string" && item.id.trim()
      && typeof item.question === "string" && item.question.trim()
      && typeof item.point === "string" && item.point.trim()
      && Array.isArray(item.choices) && item.choices.length === 4
      && item.choices.every(choice => typeof choice === "string")
      && typeof item.answer === "string" && item.choices.includes(item.answer));
    const seen = new Set();
    return valid.filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  // ---- 記録（読めない・こわれているときは、はじめからにする） ----
  // due・miss は前の選び方の復習の記録。今は使わないが、記録を消さないように残す（backup.js も、この2つがある形を読む）
  const fresh = () => ({ v: 1, combo: 0, best: 0, links: 0, attempts: 0, recent: [], recentIds: [], due: {}, miss: {}, subjects: null, seenOn: {}, trail: [] });
  // 前の選び方が、次の問題を選ぶためだけに使っていた項目（学習の記録ではないので、読み込むときに消す）
  const OLD_KEYS = ["recentBySubject", "historyRecentIds", "themeRecent", "themeCounts", "tagStreaks", "streakTag", "tagStreak", "forceTaggedNext",
    "modeRecent", "recentEnglishWords", "weakLastShown", "weakEnabled", "reviewScheduleVersion", "grade"];
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const strings = (v, max) => (Array.isArray(v) ? v.filter(x => typeof x === "string").slice(-max) : []);
  const keep = (v, test) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter(([, x]) => test(x)));
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      if (!isObj(v)) return fresh();
      const s = { ...fresh(), ...v };
      for (const k of OLD_KEYS) delete s[k];
      for (const k of ["combo", "best", "links", "attempts"]) s[k] = Number.isFinite(+s[k]) && +s[k] >= 0 ? Math.floor(+s[k]) : 0;
      s.recent = strings(s.recent, 12);
      s.recentIds = strings(s.recentIds, 50);
      s.due = keep(s.due, Number.isFinite);
      s.miss = keep(s.miss, n => Number.isInteger(n) && n >= 0);
      if (s.subjects !== null && !Array.isArray(s.subjects)) s.subjects = null;
      // seenOn は { 問題 id: 最後に答えた日 }、trail は続けてつないだ最近の3問
      s.seenOn = keep(s.seenOn, day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day));
      s.trail = strings(s.trail, 3);
      return s;
    } catch (e) { return fresh(); }
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
  // ほかのアプリの記録を読むだけの関数（JSON でなければ null）
  function readOther(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }

  const shuffle = (a, rnd) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // スクリプトを1つ読み込む（読めなければ false）
  const loadScript = src => new Promise(res => {
    const s = document.createElement("script");
    s.src = src; s.onload = () => res(true); s.onerror = () => res(false);
    document.head.appendChild(s);
  });

  return { KEY, subjects, addSubject, validUniqueChoiceItems, load, save, fresh, readOther, shuffle, loadScript };
})();
if (typeof module !== "undefined") module.exports = LinkChain;
