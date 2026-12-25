// 問題文に出てきた日本語の言葉から、対応する英単語へつなぐ。
// 問題データには LinkChain 専用タグを入れず、このファイルで問題 id と表現を管理する。
// 1つの元問題には1組だけ登録する。
const WORD_LINK_PAIRS = [
  { id: "history:h003", term: "初めごろ", word: "early" },
  { id: "history:h014", term: "近代的な", word: "modern" },
  { id: "history:h068", term: "文化", word: "culture" },
  { id: "jgeo:jp034", term: "特に", word: "especially" },
  { id: "jgeo:jp047", term: "自然に", word: "naturally" },
  { id: "kokugo:k030", term: "静かな", word: "quiet" },
  { id: "civics:c001", term: "決める", word: "decide" },
  { id: "civics:c003", term: "平和", word: "peace" },
  { id: "civics:c006", term: "生活", word: "life" },
  { id: "civics:c007", term: "健康", word: "health" },
  { id: "civics:c023", term: "地域の", word: "local" },
  { id: "civics:c026", term: "話し合って", word: "discuss" },
  { id: "civics:c029", term: "選ぶ", word: "choose" },
  { id: "civics:c040", term: "届ける", word: "deliver" },
  { id: "civics:c047", term: "目的", word: "purpose" },
  { id: "civics:c048", term: "安全", word: "safety" },
  { id: "science:s003", term: "晴れた", word: "fair" },
  { id: "science:s021", term: "続ける", word: "continue" },
  { id: "science:s041", term: "圧力", word: "pressure" },
  { id: "science:s055", term: "方向", word: "direction" },
  // 国語・漢字：テーマにつながっていない問題の文中の言葉から英単語へつなぐ。
  { id: "kokugo:k006", term: "導入する", word: "introduce" },
  { id: "kokugo:k007", term: "説明する", word: "explain" },
  { id: "kokugo:k008", term: "意見", word: "opinion" },
  { id: "kokugo:k009", term: "成果", word: "achievement" },
  { id: "kokugo:kj101", term: "研究", word: "research" },
  { id: "kokugo:kj107", term: "努力", word: "effort" },
  { id: "kokugo:kj108", term: "促す", word: "encourage" },
  { id: "kokugo:kj109", term: "貢献する", word: "contribute" },
  { id: "kokugo:kj156", term: "世代", word: "generation" },
  { id: "kokugo:kj168", term: "準備する", word: "prepare" },
];
if (typeof module !== "undefined") module.exports = WORD_LINK_PAIRS;
