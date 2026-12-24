// 英語：StudyDesk（https://yatti3g-byte.github.io/ThinkTrace/）の共通の単語リストを使う
// 読むもの（約束。StudyDesk 側で変えるときは、ここも直す）：
//   /ThinkTrace/shared/words.js の WORDS（[{ word, grade: "5"|"4"|"3", pos, ja, proper? }]）
//   localStorage の wordCardsV1（StudyDesk の単語カード。{ words: { 単語: { review: true/false } } }）… 読むだけ
// 問題：意味 → 英単語、英単語 → 意味 の2通り（4択）。級は StudyDesk と同じく 5級だけ／4級まで／3級まで。
// 各問題にモード別の級重みを付ける。リンクは候補の少ない級も使い、新知識・苦手で3級寄りに補正する。
(() => {
  "use strict";
  const SRC = "/ThinkTrace/shared/words.js";
  const LEVELS = { "5": ["5"], "4": ["5", "4"], "3": ["5", "4", "3"] };
  // 3級までの全体目標。リンク・新知識・苦手は下のモード別重みで調整する。
  const GRADE_WEIGHTS = {
    "5": { "5": 100 },
    "4": { "4": 65, "5": 35 },
    "3": { "3": 60, "4": 25, "5": 15 },
  };
  // テーマによって3級語が少ないため、つながりでは候補がある3級を優先する。
  // 基本の級別目標60/25/15は維持し、リンク候補の不足分を新知識・苦手も含めて全体で補う。
  const LINK_GRADE_WEIGHTS = {
    "5": { "5": 100 },
    "4": { "4": 65, "5": 35 },
    "3": { "3": 81, "4": 14, "5": 5 },
  };
  // 新しい知識は3級50%・4級35%・5級15%を基準にし、3級への偏りを抑える。
  const NEW_GRADE_WEIGHTS = {
    "5": { "5": 100 },
    "4": { "4": 65, "5": 35 },
    "3": { "3": 50, "4": 35, "5": 15 },
  };
  // 苦手復習は3級56%・4級29%・5級15%を基準にする。
  const WEAK_GRADE_WEIGHTS = {
    "5": { "5": 100 },
    "4": { "4": 65, "5": 35 },
    "3": { "3": 56, "4": 29, "5": 15 },
  };
  let words = [];
  const show = w => (w.proper ? w.word[0].toUpperCase() + w.word.slice(1) : w.word);
  const short = ja => ja.replace(/：.*/, "").trim();
  const meaningParts = ja => short(ja).split(/[、,，・;；/／]/).map(part => part.trim()).filter(Boolean);
  const sharesMeaning = (a, b) => {
    const parts = new Set(meaningParts(a));
    return meaningParts(b).some(part => parts.has(part));
  };
  const tagsOf = word => Object.keys(LINK_TAGS).filter(t => (LINK_TAGS[t].terms.english || []).includes(word));

  LinkChain.addSubject({
    id: "english", name: "英語", color: "#7a5af8", groupWeight: 1.0,
    async load() {
      if (typeof WORDS === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      words = (typeof WORDS !== "undefined" && Array.isArray(WORDS) ? WORDS : []).filter(w => w && /^[a-z]+$/.test(w.word) && w.ja);
      return words.length >= 20;
    },
    questions({ grade = "5", rnd = Math.random } = {}) {
      const pool = words.filter(w => (LEVELS[grade] || LEVELS["5"]).includes(w.grade));
      const gradeWeights = GRADE_WEIGHTS[grade] || GRADE_WEIGHTS["5"];
      const linkGradeWeights = LINK_GRADE_WEIGHTS[grade] || gradeWeights;
      const newGradeWeights = NEW_GRADE_WEIGHTS[grade] || gradeWeights;
      const weakGradeWeights = WEAK_GRADE_WEIGHTS[grade] || gradeWeights;
      const out = [];
      for (const w of pool) {
        const targetTags = tagsOf(w.word);
        const usable = x => x !== w && !sharesMeaning(x.ja, w.ja);
        const posParts = value => value.split("・");
        const samePos = x => posParts(x.pos).some(pos => posParts(w.pos).includes(pos));
        const sameTheme = x => targetTags.some(tag => (LINK_TAGS[tag].terms.english || []).includes(x.word));
        const sameThemePos = pool.filter(x => usable(x) && samePos(x) && sameTheme(x));
        const sameThemeAnyPos = pool.filter(x => usable(x) && sameTheme(x));
        const sameGradePos = pool.filter(x => usable(x) && x.grade === w.grade && samePos(x));
        const allSamePos = pool.filter(x => usable(x) && samePos(x));
        const sameGradeTheme = pool.filter(x => usable(x) && x.grade === w.grade && sameTheme(x));
        const tiers = [sameThemePos, sameThemeAnyPos, sameGradePos, allSamePos, sameGradeTheme,
          pool.filter(x => usable(x) && x.grade === w.grade), pool.filter(usable)];
        const wrong = [], usedWords = new Set([w.word]), usedMeanings = new Set(meaningParts(w.ja));
        for (const tier of tiers) {
          for (const candidate of LinkChain.shuffle(tier, rnd)) {
            const meanings = meaningParts(candidate.ja);
            if (usedWords.has(candidate.word) || meanings.some(meaning => usedMeanings.has(meaning))) continue;
            wrong.push(candidate);
            usedWords.add(candidate.word);
            for (const meaning of meanings) usedMeanings.add(meaning);
            if (wrong.length === 3) break;
          }
          if (wrong.length === 3) break;
        }
        if (wrong.length < 3) continue;
        const tags = targetTags;
        out.push({
          id: `en:ja2en:${w.word}`, subject: "english", label: show(w), tags, word: w.word, grade: w.grade, gradeWeight: gradeWeights[w.grade] || 0, linkGradeWeight: linkGradeWeights[w.grade] || 0, newGradeWeight: newGradeWeights[w.grade] || 0, weakGradeWeight: weakGradeWeights[w.grade] || 0,
          prompt: `「${w.ja}」を表す英単語は？`,
          choices: [show(w), ...wrong.map(show)], answer: 0, lang: "en",
          explain: `${show(w)}：${short(w.ja)}（英検${w.grade}級）`,
        });
        out.push({
          id: `en:en2ja:${w.word}`, subject: "english", label: show(w), tags, word: w.word, grade: w.grade, gradeWeight: gradeWeights[w.grade] || 0, linkGradeWeight: linkGradeWeights[w.grade] || 0, newGradeWeight: newGradeWeights[w.grade] || 0, weakGradeWeight: weakGradeWeights[w.grade] || 0,
          prompt: `英単語「${show(w)}」の意味は？`, promptLang: "en",
          choices: [short(w.ja), ...wrong.map(x => short(x.ja))], answer: 0,
          explain: `${show(w)}：${short(w.ja)}（英検${w.grade}級）`,
        });
      }
      // 問題文の言葉から英単語へつなぐ専用問題。元の問題 id との一致だけで直後の link 候補にする。
      for (const pair of WORD_LINK_PAIRS) {
        const w = pool.find(item => item.word === pair.word);
        if (!w) continue;
        const meanings = new Set(meaningParts(w.ja));
        const samePosForPair = item => item.pos.split("・").some(pos => w.pos.split("・").includes(pos));
        const candidates = pool.filter(item => item !== w && item.grade === w.grade && samePosForPair(item)
          && !meaningParts(item.ja).some(part => meanings.has(part)));
        const wrong = [];
        const usedWords = new Set([w.word]);
        const usedMeanings = new Set(meanings);
        for (const candidate of LinkChain.shuffle(candidates, rnd)) {
          const parts = meaningParts(candidate.ja);
          if (usedWords.has(candidate.word) || parts.some(part => usedMeanings.has(part))) continue;
          wrong.push(candidate);
          usedWords.add(candidate.word);
          for (const part of parts) usedMeanings.add(part);
          if (wrong.length === 3) break;
        }
        if (wrong.length < 3) continue;
        out.push({
          id: `en:phrase:${pair.id}:${w.word}`, subject: "english", label: show(w),
          tags: [], word: w.word, grade: w.grade,
          gradeWeight: gradeWeights[w.grade] || 0,
          linkGradeWeight: linkGradeWeights[w.grade] || 0,
          newGradeWeight: newGradeWeights[w.grade] || 0,
          weakGradeWeight: weakGradeWeights[w.grade] || 0,
          wordLinkPairId: pair.id, linkOnly: true,
          prompt: `さっきの問題に出た「${pair.term}」は英語で？`,
          choices: [show(w), ...wrong.map(show)], answer: 0, lang: "en",
          explain: `「${pair.term}」は ${show(w)}（${short(w.ja)}）です。`,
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
      if (typeof via === "string" && via.startsWith("wordLink:")) {
        const pair = WORD_LINK_PAIRS.find(item => via === "wordLink:" + item.id + ":" + item.word);
        return pair ? `🔗 問題文「${pair.term}」→ ${pair.word}` : "🔗 問題文の言葉から英単語へ";
      }
      const t = via && LINK_TAGS[via];
      return t ? `🔗 テーマ「${t.label}」：「${from.label}」から英語へ` : "";
    },
  });
})();
