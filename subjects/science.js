// 理科：独立した問題データを読み込み、LinkChain の問題形式に変換する
// 読むもの：data/science.js の scienceQuestions
(() => {
  "use strict";
  const SRC = "data/science.js";
  let items = [];
  LinkChain.addSubject({
    id:"science", name:"理科", color:"#1677b8",
    async load() {
      if (typeof scienceQuestions === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      if (typeof scienceQuestions === "undefined" || !Array.isArray(scienceQuestions)) return false;
      items = LinkChain.validUniqueChoiceItems(scienceQuestions);
      return items.length >= 10;
    },
    questions({ rnd = Math.random } = {}) {
      return items.map(item => {
        const choices = LinkChain.shuffle(item.choices, rnd);
        return { id:"science:"+item.id, subject:"science", label:item.answer, prompt:item.question, choices, answer:choices.indexOf(item.answer), explain:item.point, unit:item.unit || "" };
      });
    },
  });
})();
