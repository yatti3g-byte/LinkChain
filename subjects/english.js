// 英語：StudyDesk（https://yatti3g-byte.github.io/ThinkTrace/）の共通の単語リストを使う
// 読むもの（約束。StudyDesk 側で変えるときは、ここも直す）：
//   /ThinkTrace/shared/words.js の WORDS（[{ word, grade: "5"|"4"|"3", pos, ja, proper? }]）
//   localStorage の wordCardsV1（StudyDesk の単語カード。{ words: { 単語: { review: true/false } } }）… 読むだけ
// 問題：意味 → 英単語、英単語 → 意味 の2通り（4択）。級は StudyDesk と同じく 5級だけ／4級まで／3級まで。
(() => {
  "use strict";
  const SRC = "/ThinkTrace/shared/words.js";
  const LEVELS = { "5": ["5"], "4": ["5", "4"], "3": ["5", "4", "3"] };
  let words = [];
  const show = w => (w.proper ? w.word[0].toUpperCase() + w.word.slice(1) : w.word);
  const short = ja => ja.replace(/：.*/, "").trim();
  const tagsOf = word => Object.keys(LINK_TAGS).filter(t => (LINK_TAGS[t].terms.english || []).includes(word));

  LinkChain.addSubject({
    id: "english", name: "英語", color: "#7a5af8",
    async load() {
      if (typeof WORDS === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      words = (typeof WORDS !== "undefined" && Array.isArray(WORDS) ? WORDS : []).filter(w => w && /^[a-z]+$/.test(w.word) && w.ja);
      return words.length >= 20;
    },
    questions({ grade = "5", rnd = Math.random } = {}) {
      const pool = words.filter(w => (LEVELS[grade] || LEVELS["5"]).includes(w.grade));
      const out = [];
      for (const w of pool) {
        const targetTags = tagsOf(w.word);
        const usable = x => x !== w && short(x.ja) !== short(w.ja);
        const samePos = pool.filter(x => usable(x) && x.pos === w.pos);
        const sameGradePos = samePos.filter(x => x.grade === w.grade);
        const sameThemePos = samePos.filter(x => targetTags.some(tag => (LINK_TAGS[tag].terms.english || []).includes(x.word)));
        const sameGradeTheme = pool.filter(x => usable(x) && x.grade === w.grade
          && targetTags.some(tag => (LINK_TAGS[tag].terms.english || []).includes(x.word)));
        const tiers = [sameGradePos, samePos, sameThemePos, sameGradeTheme,
          pool.filter(x => usable(x) && x.grade === w.grade), pool.filter(usable)];
        const others = tiers.find(items => items.length >= 3) || [];
        const wrong = LinkChain.shuffle(others, rnd).slice(0, 3);
        if (wrong.length < 3) continue;
        const tags = targetTags;
        out.push({
          id: `en:ja2en:${w.word}`, subject: "english", label: show(w), tags, word: w.word,
          prompt: `「${w.ja}」を表す英単語は？`,
          choices: [show(w), ...wrong.map(show)], answer: 0, lang: "en",
          explain: `${show(w)}：${short(w.ja)}（英検${w.grade}級）`,
        });
        out.push({
          id: `en:en2ja:${w.word}`, subject: "english", label: show(w), tags, word: w.word,
          prompt: `英単語「${show(w)}」の意味は？`, promptLang: "en",
          choices: [short(w.ja), ...wrong.map(x => short(x.ja))], answer: 0,
          explain: `${show(w)}：${short(w.ja)}（英検${w.grade}級）`,
        });
      }
      return out;
    },
    // StudyDesk の単語カードで「要復習」の単語
    weak() {
      const v = LinkChain.readOther("wordCardsV1");
      const set = new Set();
      if (v && v.words && typeof v.words === "object") for (const [word, c] of Object.entries(v.words)) if (c && c.review) { set.add(`en:ja2en:${word}`); set.add(`en:en2ja:${word}`); }
      return set;
    },
    bridge(q, from, via) {
      const t = via && LINK_TAGS[via];
      return t ? `🔗 テーマ「${t.label}」：「${from.label}」から英語へ` : "";
    },
  });
})();
