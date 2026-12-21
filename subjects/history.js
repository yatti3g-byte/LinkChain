// 歴史：独立した問題データを読み込み、LinkChain の問題形式に変換する
// 読むもの：data/history.js の historyQuestions
(() => {
  "use strict";
  const SRC = "data/history.js";
  let items = [];
  // 答えの言葉が完全に一致したときだけタグを付ける（「比叡山焼き討ち」を「比叡山」に含めない）。
  const tagsOf = answer => Object.keys(LINK_TAGS).filter(tag => (LINK_TAGS[tag].terms.history || []).includes(answer));
  LinkChain.addSubject({
    id:"history", name:"歴史", color:"#b7791f",
    async load() {
      if (typeof historyQuestions === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      if (typeof historyQuestions === "undefined" || !Array.isArray(historyQuestions)) return false;
      const validItems = historyQuestions.filter(item => item
        && item.type === "choice"
        && typeof item.id === "string" && item.id.trim()
        && typeof item.question === "string" && item.question.trim()
        && typeof item.point === "string" && item.point.trim()
        && Array.isArray(item.choices) && item.choices.length === 4
        && item.choices.every(choice => typeof choice === "string")
        && typeof item.answer === "string" && item.choices.includes(item.answer));
      const seenIds = new Set();
      items = validItems.filter(item => {
        if (seenIds.has(item.id)) return false;
        seenIds.add(item.id);
        return true;
      });
      return items.length >= 10;
    },
    questions({ rnd = Math.random } = {}) {
      return items.map(item => {
        const choices = LinkChain.shuffle(item.choices, rnd);
        return { id:"history:"+item.id, subject:"history", label:item.answer, tags:tagsOf(item.answer), prompt:item.question, choices, answer:choices.indexOf(item.answer), explain:item.point };
      });
    },
    weak() { return new Set(); },
    bridge(q, from, via) {
      const tag = via && LINK_TAGS[via];
      return tag ? `🔗 テーマ「${tag.label}」：「${from.label}」から歴史へ` : "";
    },
  });
})();
