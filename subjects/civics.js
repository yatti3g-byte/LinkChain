// 公民：独立した問題データを読み込み、LinkChain の問題形式に変換する
// 読むもの：data/civics.js の civicsQuestions
(() => {
  "use strict";
  const SRC = "data/civics.js";
  let items = [];
  // 答えの完全一致だけでテーマを付ける。LinkChain 専用タグは問題データに含めない。
  const tagsOf = answer => Object.keys(LINK_TAGS).filter(tag => (LINK_TAGS[tag].terms.civics || []).includes(answer));
  LinkChain.addSubject({
    id:"civics", name:"公民", color:"#c2415d", group:"social", groupWeight: 0.8, groupMemberWeight: 2.0,
    async load() {
      if (typeof civicsQuestions === "undefined" && !(await LinkChain.loadScript(SRC))) return false;
      if (typeof civicsQuestions === "undefined" || !Array.isArray(civicsQuestions)) return false;
      items = LinkChain.validUniqueChoiceItems(civicsQuestions);
      return items.length >= 10;
    },
    questions({ rnd = Math.random } = {}) {
      return items.map(item => {
        const choices = LinkChain.shuffle(item.choices, rnd);
        return { id:"civics:"+item.id, subject:"civics", label:item.label || item.answer, tags:tagsOf(item.answer), prompt:item.question, choices, answer:choices.indexOf(item.answer), explain:item.point, unit:item.unit || "" };
      });
    },
    weak() { return new Set(); },
    bridge(q, from, via) {
      const tag = via && LINK_TAGS[via];
      return tag ? `🔗 テーマ「${tag.label}」：「${from.label}」から公民へ` : "";
    },
  });
})();
