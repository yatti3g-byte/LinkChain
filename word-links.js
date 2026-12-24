// 問題文に出てきた日本語の言葉から、対応する英単語へつなぐ。
// 問題データには LinkChain 専用タグを入れず、このファイルで問題 id と表現を管理する。
// tag は出題時だけ使う一時タグ。1つの元問題には1組だけ登録する。
const WORD_LINK_PAIRS = [
  { id: "history:h003", term: "初めごろ", word: "early", tag: "wordLink:h003" },
  { id: "history:h014", term: "近代的な", word: "modern", tag: "wordLink:h014" },
  { id: "history:h068", term: "文化", word: "culture", tag: "wordLink:h068" },
  { id: "jgeo:jp034", term: "特に", word: "especially", tag: "wordLink:jp034" },
  { id: "jgeo:jp047", term: "自然に", word: "naturally", tag: "wordLink:jp047" },
  { id: "kokugo:k030", term: "静かな", word: "quiet", tag: "wordLink:k030" },
  { id: "civics:c001", term: "決める", word: "decide", tag: "wordLink:c001" },
  { id: "civics:c003", term: "平和", word: "peace", tag: "wordLink:c003" },
  { id: "civics:c006", term: "生活", word: "life", tag: "wordLink:c006" },
  { id: "civics:c007", term: "健康", word: "health", tag: "wordLink:c007" },
  { id: "civics:c023", term: "地域の", word: "local", tag: "wordLink:c023" },
  { id: "civics:c026", term: "話し合って", word: "discuss", tag: "wordLink:c026" },
  { id: "civics:c029", term: "選ぶ", word: "choose", tag: "wordLink:c029" },
  { id: "civics:c040", term: "届ける", word: "deliver", tag: "wordLink:c040" },
  { id: "civics:c047", term: "目的", word: "purpose", tag: "wordLink:c047" },
  { id: "civics:c048", term: "安全", word: "safety", tag: "wordLink:c048" },
  { id: "science:s003", term: "晴れた", word: "fair", tag: "wordLink:s003" },
  { id: "science:s021", term: "続ける", word: "continue", tag: "wordLink:s021" },
  { id: "science:s041", term: "圧力", word: "pressure", tag: "wordLink:s041" },
  { id: "science:s055", term: "方向", word: "direction", tag: "wordLink:s055" },
  { id: "science:s058", term: "大きさ", word: "size", tag: "wordLink:s058" },
];
if (typeof module !== "undefined") module.exports = WORD_LINK_PAIRS;
