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
  wind:     { label: "風",       terms: { geography: ["風", "北西の季節風", "やませ"],                         english: ["wind", "weather", "windy"], science: ["季節風", "偏西風", "海風", "陸風"], kokugo: [] } },
  rain:     { label: "雨",       terms: { geography: ["雨", "降水", "梅雨前線", "台風", "年間を通して降水量が少ない"],                 english: ["rain", "weather", "water", "umbrella", "cloudy", "rainy"], science: ["温暖前線", "寒冷前線", "停滞前線", "上昇気流", "水蒸気", "凝結", "雲"], kokugo: ["蒸発","浸水"] } },
  snow:     { label: "雪・寒さ", terms: { geography: ["雪", "冷帯", "寒帯", "氷河", "北極", "雪や雨の日が多い", "豪雪"], english: ["snow", "cold", "winter", "ice", "weather", "snowy"], science: ["シベリア気団", "雪雲"], kokugo: [], history: ["天明の飢饉", "天保の飢饉"] } },
  heat:     { label: "暑さ",     terms: { geography: ["熱帯", "赤道", "一年を通して温暖で、台風の影響も受けやすい", "促成栽培"],               english: ["hot", "warm", "summer", "sun", "weather", "heat", "sunny"], science: ["小笠原気団", "蒸し暑い晴天", "伝導", "対流", "放射"], kokugo: [] } },
  season:   { label: "季節",     terms: { geography: ["季節", "夏", "冬", "北西の季節風", "梅雨前線"],            english: ["season", "summer", "winter", "spring", "autumn", "month", "heat", "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], science: ["地軸", "公転", "南中高度"], kokugo: ["春","夏","冬"] } },
  sea:      { label: "海",       terms: { geography: ["太平洋", "大西洋", "インド洋", "北極海", "湾", "リアス海岸", "潮目", "養殖", "真珠養殖", "オホーツク海"], english: ["sea", "ocean", "beach", "fish", "island", "ship", "boat", "water", "swim", "pollution"], history: ["遣唐使", "勘合貿易", "朱印船貿易", "南蛮貿易", "倭寇", "長崎", "元寇"], science: ["黒潮", "親潮", "海流"], kokugo: [], civics: ["領海", "排他的経済水域"] } },
  river:    { label: "川",       terms: { geography: ["川", "河川", "信濃川", "利根川", "扇状地", "三角州"],                 english: ["river", "water", "fish", "boat", "bridge", "pollution"], science: ["侵食", "運搬", "堆積", "扇状地"], kokugo: ["河童の川流れ","山紫水明","侵食","堆積","浸水"], history: ["ナイル川", "チグリス川・ユーフラテス川", "インダス川", "黄河"] } },
  mountain: { label: "山",       terms: { geography: ["山脈", "山", "高原", "日本アルプス", "火山", "四国山地"],          english: ["mountain"], history: ["比叡山", "高野山", "富士山"], science: ["火山灰", "成層火山", "溶岩ドーム"], kokugo: ["山紫水明","枯れ木も山の賑わい"] } },
  island:   { label: "島",       terms: { geography: ["島", "南西諸島", "沖縄県"],                         english: ["island", "sea", "ocean", "beach", "boat", "ship"], history: ["出島", "佐渡島", "種子島"], kokugo: [] } },
  forest:   { label: "森",       terms: { geography: ["森林", "熱帯雨林", "森林帯", "人工林", "天然林", "林業"],   english: ["forest", "tree", "bird", "animal", "bear", "flower", "nature"], science: ["光合成", "蒸散", "分解者", "生産者", "食物連鎖", "葉緑体", "気孔"], kokugo: ["木を見て森を見ず","枯れ木も山の賑わい"], history: ["木の実", "クリ"] } },
  farm:     { label: "農業・食べ物", terms: { geography: ["稲作", "農業", "栽培", "放牧", "小麦", "農作物", "てんさい", "茶", "ぶどう・もも", "近郊農業", "促成栽培", "抑制栽培", "畜産", "みかん", "シラス台地", "ため池", "りんご", "広い土地を生かした畑作や酪農"], english: ["rice", "bread", "meat", "vegetable", "milk", "apple", "banana", "cake", "cheese", "chicken", "egg", "fish", "grape", "lemon", "orange", "peach", "pizza", "salad", "soup", "gardener"], history: ["稲作", "二毛作", "荘園", "太閤検地", "新田開発", "石高", "備中ぐわ", "屯田兵", "農地改革"], science: ["光合成", "デンプン", "受粉"], kokugo: ["栽培","酪農"] } },
  people:   { label: "人々・言葉", terms: { geography: ["人口", "人々", "言語", "過密", "過疎", "三大都市圏", "働く世代の減少と地域の担い手不足"],       english: ["people", "language", "english", "family", "friend", "student", "teacher", "boy", "girl", "man", "woman", "child", "brother", "sister", "father", "mother", "uncle", "cousin", "nurse", "doctor", "citizen", "community", "youth", "volunteer", "audience", "artist", "author", "designer", "inventor", "librarian", "owner", "reader", "listener", "reporter", "user", "friendship", "neighbor", "passenger", "patient", "scientist", "judge", "behavior", "opinion", "thought", "speech", "attention", "patience", "ability", "achievement", "agreement", "disagree", "childhood", "neighborhood", "importance", "invitation", "medical", "popularity", "challenge", "creative", "announce", "invention", "invent", "imagination", "interest", "opportunity", "peaceful", "peace", "freedom"], history: ["アイヌ民族", "琉球王国", "朝鮮通信使"], civics: ["基本的人権の尊重", "平等権", "自由権", "社会権", "生存権", "参政権", "請求権", "公共の福祉", "消費者"], kokugo: ["切磋琢磨","尊敬語","謙譲語"] } },
  japan:    { label: "日本",     terms: { geography: [],                              english: ["japan", "history", "culture", "traditional", "tradition", "cultural"], history: ["大日本帝国憲法", "日本国憲法", "廃藩置県", "学制", "五箇条の御誓文", "版籍奉還", "大化の改新"], science: ["日本列島", "太平洋プレート"], civics: ["国民主権", "基本的人権の尊重", "平和主義", "三権分立", "立法権", "行政権", "司法権", "国会", "二院制", "内閣総理大臣", "議院内閣制", "国政調査権", "違憲審査権", "最高裁判所", "日本銀行"], kokugo: ["枕草子","方丈記","徒然草","おくのほそ道","源氏物語","平家物語"] } },
  life: { label: "くらし", terms: { kokugo: ["需要","融資"], geography: ["近郊農業", "太平洋ベルト", "中京工業地帯", "京浜工業地帯", "阪神工業地帯", "瀬戸内工業地域"], english: ["money", "price", "shop", "job", "work", "industry", "product", "customer", "service", "choice", "value", "experience", "habit", "health", "future", "goal", "necessary", "important", "decision", "improvement", "quality", "research", "solution", "strategy", "valuable", "active", "healthy", "successful", "practical", "purpose", "pressure", "effort", "support", "success"], civics: ["需要", "供給", "需要と供給", "市場経済", "価格", "消費者", "株式会社", "企業", "直接税", "間接税", "国税", "地方税", "日本銀行", "消費"] } },
  society: { label: "社会のしくみ", terms: { kokugo: ["憲法","裁判","侵害","義務","選挙"], geography: ["過密", "過疎", "三大都市圏", "働く世代の減少と地域の担い手不足"], english: ["society", "peace", "freedom", "citizen", "community", "volunteer", "youth", "education", "development", "progress", "contest", "competition", "tournament", "performance", "stage", "information", "pollution", "international", "movement", "action", "act"], history: ["大正デモクラシー", "普通選挙法"], civics: ["平和主義", "地方自治", "地方公共団体", "直接請求", "地方議会", "国際連合", "安全保障理事会", "普通選挙", "参政権", "秘密選挙", "小選挙区制", "比例代表制"] } },
  earthquakeVolcano: { label: "地震・火山", terms: { geography: ["火山"], english: ["earthquake", "danger", "dangerous", "safety", "safely", "safe", "sudden", "protect", "protection", "serious"], history: ["浅間山", "関東大震災"], science: ["P波", "S波", "震度", "マグニチュード", "火山灰", "成層火山"], kokugo: ["噴火","震源","噴出"] } },

  industry: { label: "工業・ものづくり", terms: {
    geography: ["太平洋ベルト", "中京工業地帯", "京浜工業地帯", "阪神工業地帯", "瀬戸内工業地域", "シリコンバレー", "経済特区"],
    history: ["殖産興業", "富岡製糸場", "生糸"],
    civics: ["生産", "生産要素"],
    kokugo: ["貿易","繊維"],
    english: ["industry", "product", "develop", "technology", "machine", "engine"]
  } },
  environment: { label: "環境", terms: { kokugo: ["汚染","循環","排出"],
    geography: ["林業", "人工林", "天然林"],
    science: ["地球温暖化", "温室効果ガス", "リサイクル", "光合成"],
    civics: ["水俣病", "循環型社会"],
    english: ["environment", "pollution", "recycle", "reduce", "reuse", "waste"]
  } },
  energy: { label: "電気・エネルギー", terms: {
    geography: ["山地を流れる川", "高低差を利用しやすいから", "レアメタル", "鉄鉱石と石炭", "バイオエタノール"], kokugo: ["資源","排出"],
    science: ["化石燃料", "再生可能エネルギー", "太陽光発電", "電力"],
    english: ["energy", "power", "engine", "resource", "sun", "wind"]
  } },
  pastPresent: { label: "昔と今", terms: {
    history: ["学制", "五箇条の御誓文", "文明開化"],
    english: ["ancient", "modern", "village", "invent", "invention", "progress"]
  } },
  information: { label: "情報・伝える", terms: { kokugo: ["でんたつ","新聞や放送などで、社会の出来事を広く伝えること","情報を伝えるための手段や仲立ちとなるもの","離れた場所にいる相手と情報をやり取りすること","媒体"],
    civics: ["個人情報", "情報化社会"],
    english: ["information", "message", "report", "article", "internet", "explain"]
  } },
  time: { label: "時差と時間", terms: {
    geography: ["本初子午線", "15度", "1月1日午前0時", "14時間", "日付を1日遅らせる", "1月1日午後3時"],
    english: ["time", "minute", "date", "calendar", "earth"]
  } },
  world: { label: "世界とのつながり", terms: {
    geography: ["ASEAN", "AU（アフリカ連合）", "ユーロ"],
    history: ["日清戦争", "下関条約", "三国干渉", "ポーツマス条約", "領事裁判権の撤廃", "小村寿太郎"],
    civics: ["国際連合", "安全保障理事会", "政府開発援助（ODA）", "非政府組織（NGO）", "国連児童基金（UNICEF）"]
  } },
};
if (typeof module !== "undefined") module.exports = LINK_TAGS;
