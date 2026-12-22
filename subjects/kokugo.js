// 国語：独立した問題データを読み込み、LinkChain の問題形式に変換する
// 読むもの：data/kokugo.js の kokugoQuestions
(() => {
  "use strict";
  const SRC = "data/kokugo.js";
  let items = [];
  const tagsOf = answer => Object.keys(LINK_TAGS).filter(tag => (LINK_TAGS[tag].terms.kokugo || []).includes(answer));
  LinkChain.addSubject({
    id:"kokugo", name:"国語", color:"#8b5cf6",
    async load() {
      if (typeof kokugoQuestions === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      if (typeof kokugoQuestions === "undefined" || !Array.isArray(kokugoQuestions)) return false;
      items = LinkChain.validUniqueChoiceItems(kokugoQuestions);
      return items.length >= 10;
    },
    questions({ rnd = Math.random } = {}) {
      return items.map(item => {
        const choices = LinkChain.shuffle(item.choices, rnd);
        return { id:"kokugo:"+item.id, subject:"kokugo", label:item.label || item.answer, tags:tagsOf(item.answer), prompt:item.question, choices, answer:choices.indexOf(item.answer), explain:item.point, unit:item.unit || "" };
      });
    },
    weak() { return new Set(); },
    bridge(q, from, via) {
      const tag = via && LINK_TAGS[via];
      return tag ? `🔗 テーマ「${tag.label}」：「${from.label}」から国語へ` : "";
    },
  });
})();
