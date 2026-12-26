// 問題数の目安。データの正しさを検査する条件は tools/check.mjs に残す。
const BALANCE_TARGETS = {
  severeDeviation: { ratio: 0.05, count: 5 },
  ranges: {
    historyQuestionCount: { min: 30, unit: "count" }, scienceDataCount: { min: 45, unit: "count" }, civicsDataCount: { min: 40, unit: "count" },
    kokugoDataCount: { min: 40, unit: "count" }, kokugoQuestionPoolCount: { min: 40, unit: "count" }, japanGeographyDataCount: { min: 40, unit: "count" }
  }
};
