// 出題バランスの目標値。データの正しさを検査する条件は tools/check.mjs に残す。
const BALANCE_TARGETS = {
  severeDeviation: { ratio: 0.05, count: 5 },
  // 教科のかたより（新しい検査なので警告だけ）。社会は地理・歴史・公民を1つのまとまりとして数える。
  subjectRunLimits: { maxStreak: 5, maxIn20: 10 },
  ranges: {
    socialCivicsShare:{min:0.20,max:1,unit:"ratio"}, historyQuestionCount:{min:30,unit:"count"},
    scienceDataCount:{min:45,unit:"count"}, civicsDataCount:{min:40,unit:"count"},
    kokugoDataCount:{min:40,unit:"count"}, kokugoQuestionPoolCount:{min:40,unit:"count"},
    kanjiThemeMatches:{min:8,unit:"count"}, kokugoThemeQuestionCount:{min:2,unit:"count"},
    englishQuestionCountPer100:{min:25,max:35,unit:"count"}, englishKinds:{min:95,unit:"count"},
    reviewShare:{min:0,max:0.20,unit:"ratio"}, reviewOrWeakShare:{min:0,max:0.025,unit:"ratio"}, linkShare:{min:0.55,max:1,unit:"ratio"},
    repeatedAnswers:{min:0,max:0.15,unit:"ratio"}, repeatedIncreaseVsMain:{min:0,max:0,unit:"ratio"}, commonEnglishWord:{min:0,max:35,unit:"count"},
    themeStreak:{min:0,max:10,unit:"count"}, themeShare100:{min:0,max:50,unit:"count"},
    themeShare300:{min:0,max:150,unit:"count"}, englishGrade3:{min:0.60,max:0.72,unit:"ratio"},
    englishGrade4:{min:0.20,max:0.30,unit:"ratio"}, englishGrade5:{min:0.10,max:0.20,unit:"ratio"},
    englishGrade3Baseline:{min:0.58,max:1,unit:"ratio"}, englishGrade3New:{min:0.60,max:0.79,unit:"ratio"}, englishGrade3Link:{min:0.55,max:1,unit:"ratio"}, englishGrade3Weak:{min:0.60,max:0.79,unit:"ratio"}, englishGrade4Mode:{min:0.15,max:0.30,unit:"ratio"}, englishGrade5New:{min:0.05,max:0.22,unit:"ratio"}, englishGrade5Weak:{min:0.05,max:0.20,unit:"ratio"}, socialQuestionsPer100:{min:25,max:35,unit:"count"},
    civicsQuestionsPer100:{min:7,unit:"count"}, scienceQuestionsPer100:{min:10,max:20,unit:"count"}, kokugoQuestionsPer100:{min:15,max:25,unit:"count"}, questionCycle:{min:400,unit:"count"}, untaggedEnglishShare:{min:0,max:0.15,unit:"ratio"},
    untaggedCoverage:{min:0.50,max:1,unit:"ratio"}, untaggedCoverageAllSubjects:{min:0.10,max:1,unit:"ratio"}, japanGeographyDataCount:{min:40,unit:"count"}, japanGeographyThemeCount:{min:2,unit:"count"}
  }
};
