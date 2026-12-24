// 国語：独立した問題データを読み込み、LinkChain の問題形式に変換する
// 読むもの：data/kokugo.js の kokugoQuestions と data/kanji.js の kanjiQuestions
(() => {
  "use strict";
  const SRC = "data/kokugo.js";
  const KANJI_SRC = "data/kanji.js";
  let items = [];
  const tagsOf = (answer, kanji, question) => Object.keys(LINK_TAGS).filter(tag => {
    const terms = LINK_TAGS[tag].terms.kokugo || [];
    const quotedTerm = question.match(/「([^」]+)」/)?.[1] || "";
    return terms.includes(answer) || (kanji && terms.includes(kanji)) || (quotedTerm && terms.includes(quotedTerm));
  });
  LinkChain.addSubject({
    id:"kokugo", name:"国語", color:"#8b5cf6",
    async load() {
      if (typeof kokugoQuestions === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      if (typeof kanjiQuestions === "undefined" && !(await LinkChain.loadScript(KANJI_SRC))) return false;
      if (typeof kokugoQuestions === "undefined" || !Array.isArray(kokugoQuestions)
        || typeof kanjiQuestions === "undefined" || !Array.isArray(kanjiQuestions)) return false;
      items = LinkChain.validUniqueChoiceItems([...kokugoQuestions, ...kanjiQuestions]);
      return items.length >= 10;
    },
    questions({ rnd = Math.random } = {}) {
      return items.map(item => {
        const choices = LinkChain.shuffle(item.choices, rnd);
        return { id:"kokugo:"+item.id, subject:"kokugo", label:item.label || item.answer, tags:tagsOf(item.answer, item.kanji, item.question), prompt:item.question, choices, answer:choices.indexOf(item.answer), explain:item.point, unit:item.unit || "" };
      });
    },
    weak() { return new Set(); },
    bridge(q, from, via) {
      const tag = via && LINK_TAGS[via];
      return tag ? `🔗 テーマ「${tag.label}」：「${from.label}」から国語へ` : "";
    },
  });
})();
