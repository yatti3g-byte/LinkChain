// 地理：GeoDrill の世界地理と LinkChain 内の独立した日本地理を、1教科にまとめて出す
// 読むもの（約束。GeoDrill 側で変えるときは、ここも直す）：
//   /GeoDrill/data/<単元>.js と data/japan-geography.js の問題配列（後者は japanGeoQuestions）
// 地図を見ないと答えられない問題（「地図で示した」「地図上に」など）と、選択式でない問題は使わない。
(() => {
  "use strict";
  const BASE = "/GeoDrill/data/";
  // [ファイル名, 問題の配列の変数名]
  const FILES = [["basics", "basics"], ["asia", "asia"], ["europe", "europe"], ["africa", "africa"],
    ["northAmerica", "northAmerica"], ["southAmerica", "southAmerica"], ["oceania", "oceania"], ["timeProjection", "timeProjection"]];
  const NEEDS_MAP = /地図で示|地図上|この雨温図|図の|下の図/;
  let items = [];
  let japanItems = [];
  // 変数名からその配列を取り出す（GeoDrill のデータは const で書かれているので、window からは見えない）
  const arrayOf = name => { try { return Function(`return typeof ${name} !== "undefined" ? ${name} : null`)(); } catch (e) { return null; } };

  LinkChain.addSubject({
    id: "geography", name: "地理", color: "#0e9f6e", group: "social", groupName: "社会",
    async load() {
      const got = [];
      for (const [file, name] of FILES) {
        if (!arrayOf(name)) await LinkChain.loadScript(`${BASE}${file}.js`);
        const arr = arrayOf(name);
        if (Array.isArray(arr)) got.push(...arr);
      }
      items = got.filter(q => q && q.type === "choice" && q.id && q.question && Array.isArray(q.choices) && q.choices.length >= 2
        && q.choices.includes(q.answer) && !NEEDS_MAP.test(q.question));
      if (typeof japanGeoQuestions === "undefined") await LinkChain.loadScript("data/japan-geography.js");
      japanItems = typeof japanGeoQuestions !== "undefined" && Array.isArray(japanGeoQuestions)
        ? LinkChain.validUniqueChoiceItems(japanGeoQuestions) : [];
      return items.length + japanItems.length > 0;
    },
    questions() {
      const world = items.map(q => {
        const prompt = q.question.replace(/（[青赤]線）/g, "");
        const choices = [q.answer, ...q.choices.filter(c => c !== q.answer)].slice(0, 4);
        return {
          id: "geo:" + q.id, subject: "geography", label: q.answer.replace(/（.*?）/g, ""),
          prompt, choices, answer: 0,
          explain: q.point || ("答えは「" + q.answer + "」です。"),
          unit: q.unitName || "",
        };
      });
      const japan = japanItems.map(q => {
        const choices = [q.answer, ...q.choices.filter(c => c !== q.answer)].slice(0, 4);
        return {
          id: "jgeo:" + q.id, subject: "geography", label: q.answer,
          prompt: q.question, choices, answer: 0,
          explain: q.point, unit: q.unit || "",
        };
      });
      return [...world, ...japan];
    },
    // まちがえた世界地理の問題と同じ単元を、GeoDrill で開く（日本地理は GeoDrill にないので案内しない）
    practice(q) {
      const item = q.id.startsWith("geo:") && items.find(x => "geo:" + x.id === q.id);
      if (!item || !item.unit || !item.unitName) return null;
      return { url: "/GeoDrill/?unit=" + encodeURIComponent(item.unit), text: `GeoDrill で「${item.unitName}」を練習する` };
    },
  });
})();
