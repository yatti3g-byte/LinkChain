// 英語：StudyDesk（https://yatti3g-byte.github.io/ThinkTrace/）の共通の単語リストを使う
// 読むもの（約束。StudyDesk 側で変えるときは、ここも直す）：
//   /ThinkTrace/shared/words.js の WORDS（[{ word, grade: "5"|"4"|"3", pos, ja, proper? }]）
//   english-themes.js の ENGLISH_THEMES（誤答を選ぶときの、なかまの単語）
// 問題：意味 → 英単語、英単語 → 意味 の2通り（4択）。級は選ばない。ここでは5級・4級・3級のすべての単語から問題を作れるようにし、実際に出すのは chains.js の線にある3級の単語だけ。
(() => {
  "use strict";
  const SRC = "/ThinkTrace/shared/words.js";
  const GRADES = ["5", "4", "3"];
  let words = [];
  const show = w => (w.proper ? w.word[0].toUpperCase() + w.word.slice(1) : w.word);
  const short = ja => ja.replace(/：.*/, "").trim();
  const meaningParts = ja => short(ja).split(/[、,，・;；/／]/).map(part => part.trim()).filter(Boolean);
  const tagsOf = word => Object.keys(ENGLISH_THEMES).filter(t => ENGLISH_THEMES[t].includes(word));

  LinkChain.addSubject({
    id: "english", name: "英語", color: "#7a5af8",
    async load() {
      if (typeof WORDS === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      words = (typeof WORDS !== "undefined" && Array.isArray(WORDS) ? WORDS : []).filter(w => w && /^[a-z]+$/.test(w.word) && w.ja);
      return words.length >= 20;
    },
    questions({ rnd = Math.random } = {}) {
      const pool = words.filter(w => GRADES.includes(w.grade));
      const out = [];
      // 単語どうしを総当たりでくらべるので、意味・品詞・テーマの分解は単語ごとに1回だけにする
      const info = new Map(pool.map(w => [w, { meanings: meaningParts(w.ja), pos: w.pos.split("・"), tags: tagsOf(w.word) }]));
      for (const w of pool) {
        const { meanings: targetMeanings, pos: targetPos, tags: targetTags } = info.get(w);
        const usable = x => x !== w && !info.get(x).meanings.some(part => targetMeanings.includes(part));
        const samePos = x => info.get(x).pos.some(pos => targetPos.includes(pos));
        const sameTheme = x => info.get(x).tags.some(tag => targetTags.includes(tag));
        const sameGrade = x => x.grade === w.grade;
        // 誤答の候補。上から順に使い、3つそろったら、下の候補は作らない（全部作ると単語が増えたときに遅くなる）
        const tiers = [
          x => samePos(x) && sameTheme(x),
          x => sameTheme(x),
          x => sameGrade(x) && samePos(x),
          x => samePos(x),
          x => sameGrade(x) && sameTheme(x),
          x => sameGrade(x),
          () => true,
        ];
        const wrong = [], usedWords = new Set([w.word]), usedMeanings = new Set(targetMeanings);
        for (const inTier of tiers) {
          for (const candidate of LinkChain.shuffle(pool.filter(x => inTier(x) && usable(x)), rnd)) {
            const { meanings } = info.get(candidate);
            if (usedWords.has(candidate.word) || meanings.some(meaning => usedMeanings.has(meaning))) continue;
            wrong.push(candidate);
            usedWords.add(candidate.word);
            for (const meaning of meanings) usedMeanings.add(meaning);
            if (wrong.length === 3) break;
          }
          if (wrong.length === 3) break;
        }
        if (wrong.length < 3) continue;
        out.push({
          id: `en:ja2en:${w.word}`, subject: "english", label: show(w), word: w.word, grade: w.grade,
          prompt: `「${w.ja}」を表す英単語は？`,
          choices: [show(w), ...wrong.map(show)], answer: 0, lang: "en",
          explain: `${show(w)}：${short(w.ja)}（英検${w.grade}級）`,
        });
        out.push({
          id: `en:en2ja:${w.word}`, subject: "english", label: show(w), word: w.word, grade: w.grade,
          prompt: `英単語「${show(w)}」の意味は？`, promptLang: "en",
          choices: [short(w.ja), ...wrong.map(x => short(x.ja))], answer: 0,
          explain: `${show(w)}：${short(w.ja)}（英検${w.grade}級）`,
        });
      }
      return out;
    },
    // まちがえたときに、StudyDesk の単語アプリへ案内する（出る単語は選べないので、同じ単語が出るとは書かない）
    practice() {
      return { url: "/ThinkTrace/sphere/", text: "StudyDesk の WordSphere で英単語を練習する" };
    },
  });
})();
