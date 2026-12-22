// 教科と教科をつなぐ「つながり」
// id ごとに、各教科のどの言葉がそのつながりに入るかを書く。
//   label  画面に出す名前
//   terms  教科 id ごとのキーワード（新しい教科はキーを追加する）
// 問題文と解説を読み、テーマとの関係がはっきりしている言葉だけを登録する。
// 答えの言葉だけではテーマが分からない地理の問題は、GEO_TAGS の問題 id で補う。
const GEO_TAGS = {
  E1: ["season"],
  E2: ["snow"],
  E5: ["farm", "rain"],
  OC3: ["japan"],
  OC5: ["heat", "sea", "island"],
  SA6: ["people"],
  NA6: ["heat"],
  NA7: ["people"],
  SA10: ["people"],
  NA8: ["farm"],
  A4: ["river", "farm"],
  SA2: ["river", "rain", "heat", "forest"],
  E7: ["sea", "snow"],
  OC10: ["sea", "island"],
  T2: ["japan"],
};

const LINK_TAGS = {
  wind:     { label: "風",       terms: { geography: ["風"],                         english: ["wind", "weather", "cold", "warm"], science: ["季節風", "偏西風", "海風", "陸風"] } },
  rain:     { label: "雨",       terms: { geography: ["雨", "降水"],                 english: ["rain", "weather", "water", "umbrella", "cloudy", "rainy"], science: ["温暖前線", "寒冷前線", "停滞前線", "上昇気流", "水蒸気", "凝結", "雲"] } },
  snow:     { label: "雪・寒さ", terms: { geography: ["雪", "冷帯", "寒帯", "氷河", "北極"], english: ["snow", "cold", "winter", "ice", "mountain", "weather"], science: ["シベリア気団", "雪雲"] } },
  heat:     { label: "暑さ",     terms: { geography: ["熱帯", "赤道"],               english: ["hot", "warm", "summer", "sun", "weather"] } },
  season:   { label: "季節",     terms: { geography: ["季節", "夏", "冬"],            english: ["season", "summer", "winter", "spring", "autumn", "month", "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], science: ["地軸", "公転", "南中高度"], kokugo: ["春", "夏", "冬"] } },
  sea:      { label: "海",       terms: { geography: ["太平洋", "大西洋", "インド洋", "北極海", "湾"], english: ["sea", "ocean", "beach", "fish", "island", "ship", "boat", "water", "swim"], history: ["遣唐使", "勘合貿易", "朱印船貿易", "南蛮貿易", "倭寇", "長崎", "元寇"], science: ["黒潮", "親潮", "海流"] } },
  river:    { label: "川",       terms: { geography: ["川", "河川"],                 english: ["river", "water", "fish", "boat", "bridge"], science: ["侵食", "運搬", "堆積", "扇状地"], kokugo: ["水魚の交わり", "河童の川流れ", "山紫水明", "さんずい"] } },
  mountain: { label: "山",       terms: { geography: ["山脈", "山", "高原"],          english: ["mountain"], history: ["比叡山", "高野山", "富士山"], science: ["火山灰", "成層火山", "溶岩ドーム"], kokugo: ["山紫水明", "枯れ木も山の賑わい"] } },
  island:   { label: "島",       terms: { geography: ["島"],                         english: ["island", "sea", "ocean", "beach", "boat", "ship"], history: ["出島", "佐渡島", "種子島"] } },
  forest:   { label: "森",       terms: { geography: ["森林", "熱帯雨林", "森林帯"],   english: ["forest", "tree", "bird", "animal", "bear", "flower", "nature", "lion", "monkey", "tiger", "rabbit", "horse", "zoo"], science: ["光合成", "蒸散", "分解者", "生産者", "食物連鎖"], kokugo: ["木を見て森を見ず", "枯れ木も山の賑わい"] } },
  farm:     { label: "農業・食べ物", terms: { geography: ["稲作", "農業", "栽培", "放牧", "小麦", "農作物"], english: ["rice", "bread", "meat", "vegetable", "milk", "apple", "banana", "cake", "cheese", "chicken", "egg", "fish", "grape", "lemon", "orange", "peach", "pizza", "salad", "soup", "breakfast", "dinner", "lunch"], history: ["稲作", "二毛作", "荘園", "太閤検地", "新田開発", "石高", "備中ぐわ", "屯田兵", "農地改革"], science: ["光合成", "デンプン", "受粉"] } },
  people:   { label: "人々・言葉", terms: { geography: ["人口", "人々", "言語"],       english: ["people", "language", "english", "family", "friend", "student", "teacher", "boy", "girl", "man", "woman", "child", "brother", "sister", "father", "mother", "uncle", "cousin", "nurse", "doctor", "guest", "customer", "neighbor", "citizen", "community", "member", "leader", "player", "singer", "artist", "audience", "passenger", "volunteer"], history: ["アイヌ民族", "琉球王国", "朝鮮通信使"], kokugo: ["切磋琢磨", "尊敬語", "謙譲語"] } },
  japan:    { label: "日本",     terms: { geography: [],                              english: ["japan", "country", "city", "town", "village", "language", "history", "culture", "traditional", "ancient", "modern", "international", "local", "foreign", "abroad"], history: ["大日本帝国憲法", "日本国憲法", "廃藩置県", "学制", "五箇条の御誓文", "版籍奉還", "大化の改新"], kokugo: ["枕草子", "方丈記", "徒然草", "おくのほそ道", "源氏物語", "平家物語"] } },
};
if (typeof module !== "undefined") module.exports = LINK_TAGS;
