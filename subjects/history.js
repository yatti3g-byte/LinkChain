// 歴史：独立した問題データを読み込み、LinkChain の問題形式に変換する
// 読むもの：data/history.js の historyQuestions
(() => {
  "use strict";
  const SRC = "data/history.js";
  let items = [];
  LinkChain.addSubject({
    id:"history", name:"歴史", color:"#b7791f", group:"social", groupName:"社会",
    async load() {
      if (typeof historyQuestions === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      if (typeof historyQuestions === "undefined" || !Array.isArray(historyQuestions)) return false;
      items = LinkChain.validUniqueChoiceItems(historyQuestions);
      return items.length >= 10;
    },
    questions({ rnd = Math.random } = {}) {
      return items.map(item => {
        const choices = LinkChain.shuffle(item.choices, rnd);
        return { id:"history:"+item.id, subject:"history", label:item.label || item.answer, prompt:item.question, choices, answer:choices.indexOf(item.answer), explain:item.point };
      });
    },
  });
})();
