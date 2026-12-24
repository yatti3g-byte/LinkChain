// 問題文に出てきた日本語の言葉から、対応する英単語へつなぐ。
// 問題データには LinkChain 専用タグを入れず、このファイルで問題 id と表現を管理する。
// tag は出題時だけ使う一時的な共通タグ。
const WORD_LINK_PAIRS = [
  { id: "history:h003", term: "初めごろ", word: "early", tag: "wordLink:h003" },
  { id: "history:h014", term: "近代的な", word: "modern", tag: "wordLink:h014" },
  { id: "jgeo:jp034", term: "特に", word: "especially", tag: "wordLink:jp034" },
  { id: "jgeo:jp047", term: "自然に", word: "naturally", tag: "wordLink:jp047" },
  // 「静かな海」は「音がない海」より「穏やかな海」に近いため silent ではなく quiet を使う。
  { id: "kokugo:k030", term: "静かな", word: "quiet", tag: "wordLink:k030" },
];
if (typeof module !== "undefined") module.exports = WORD_LINK_PAIRS;
