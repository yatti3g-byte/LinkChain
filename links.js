// 教科と教科をつなぐ「つながり」
// id ごとに、それぞれの教科のどの言葉がそのつながりに入るかを書く。
//   label     画面に出す名前
//   geography 地理（GeoDrill）の問題文・答えにこの言葉があれば、そのつながりに入る
//   english   英語（StudyDesk の単語リスト）のこの単語は、そのつながりに入る
// 教科を足すときは、その教科の id で同じように書き足す（例：science: ["水蒸気", "雲"]）。
const LINK_TAGS = {
  wind:     { label: "風",       geography: ["風"],                         english: ["wind", "weather"] },
  rain:     { label: "雨",       geography: ["雨", "降水", "乾燥"],          english: ["rain", "weather", "water"] },
  snow:     { label: "雪・寒さ", geography: ["雪", "寒さ", "冷帯", "寒帯", "寒い", "氷河", "北極"],       english: ["snow", "cold", "winter", "ice"] },
  heat:     { label: "暑さ",     geography: ["熱帯", "暑", "温暖", "赤道"],   english: ["hot", "warm", "summer", "sun"] },
  season:   { label: "季節",     geography: ["季節", "夏", "冬"],            english: ["season", "summer", "winter", "spring"] },
  sea:      { label: "海",       geography: ["海", "洋", "湾"],              english: ["sea", "ocean", "beach", "fish"] },
  river:    { label: "川",       geography: ["川", "河川"],                  english: ["river", "water"] },
  mountain: { label: "山",       geography: ["山脈", "山", "高原"],          english: ["mountain"] },
  island:   { label: "島",       geography: ["島"],                          english: ["island", "sea"] },
  forest:   { label: "森",       geography: ["森", "林"],                    english: ["forest", "tree"] },
  farm:     { label: "農業・食べ物", geography: ["稲作", "農業", "栽培", "放牧", "小麦", "農作物"], english: ["rice", "bread", "meat", "vegetable", "milk"] },
  city:     { label: "都市",     geography: ["都市", "首都", "工業", "産業"],                english: ["city", "town"] },
  people:   { label: "人々・言葉", geography: ["人口", "人々", "言語", "語"], english: ["people", "language", "english"] },
  japan:    { label: "日本",     geography: ["日本"],                        english: ["japan"] },
};
if (typeof module !== "undefined") module.exports = LINK_TAGS;
