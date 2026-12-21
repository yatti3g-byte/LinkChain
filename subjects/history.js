// 歴史：中学で学ぶ日本史の基本問題（このファイル内に問題を持つ）
(() => {
  "use strict";
  const DATA = [
    { id:"h001", answer:"遣唐使", prompt:"奈良時代から平安時代にかけて、唐に送られた使節は？", choices:["遣唐使","遣隋使","参勤交代","勘合貿易"], explain:"遣唐使は、唐の制度や文化を学ぶために日本から派遣された使節です。" },
    { id:"h002", answer:"勘合貿易", prompt:"室町幕府が明と行った貿易は？", choices:["勘合貿易","朱印船貿易","南蛮貿易","日宋貿易"], explain:"勘合貿易では、勘合という証明書を使って正式な貿易船を見分けました。" },
    { id:"h003", answer:"朱印船貿易", prompt:"江戸幕府の初めごろ、朱印状を持つ船が海外と行った貿易は？", choices:["朱印船貿易","勘合貿易","南蛮貿易","日宋貿易"], explain:"朱印船貿易では、幕府が出した朱印状を持つ船が東南アジアなどへ向かいました。" },
    { id:"h004", answer:"南蛮貿易", prompt:"16世紀にポルトガル人やスペイン人と行われた貿易は？", choices:["南蛮貿易","勘合貿易","朱印船貿易","日明貿易"], explain:"南蛮貿易は、主にポルトガル人やスペイン人との間で行われた貿易です。" },
    { id:"h005", answer:"稲作", prompt:"弥生時代に日本で広まった、水田で米を作る農業は？", choices:["稲作","畑作","焼畑農業","二毛作"], explain:"弥生時代には、水田で米を作る稲作が広まりました。" },
    { id:"h006", answer:"二毛作", prompt:"同じ田畑で、1年に2種類の作物を順番に育てる方法は？", choices:["二毛作","輪作","稲作","焼畑農業"], explain:"二毛作は、同じ土地で1年に2種類の作物を順番に作る方法です。" },
    { id:"h007", answer:"荘園", prompt:"平安時代ごろから広がった、貴族や寺社などが持つ私有地は？", choices:["荘園","公地","屯田","宿場"], explain:"荘園は、貴族や寺社などが持った私有地です。" },
    { id:"h008", answer:"太閤検地", prompt:"豊臣秀吉が全国の田畑の面積や土地のよさなどを調べた政策は？", choices:["太閤検地","地租改正","班田収授法","刀狩"], explain:"太閤検地によって、田畑の面積や土地のよさなどが調べられました。" },
    { id:"h009", answer:"アイヌ民族", prompt:"北海道などに古くから暮らし、独自の言葉や文化を持つ先住民族は？", choices:["アイヌ民族","渡来人","琉球王族","倭人"], explain:"アイヌ民族は、北海道などに古くから暮らし、独自の言葉や文化を受けついできました。" },
    { id:"h010", answer:"琉球王国", prompt:"現在の沖縄県を中心に栄え、独自の文化を持っていた王国は？", choices:["琉球王国","蝦夷地","大和政権","鎌倉幕府"], explain:"琉球王国は、現在の沖縄県を中心に栄え、中国や東南アジアなどとも交流しました。" },
    { id:"h011", answer:"大日本帝国憲法", prompt:"1889年に発布された憲法は？", choices:["大日本帝国憲法","日本国憲法","五箇条の御誓文","十七条の憲法"], explain:"大日本帝国憲法は1889年に発布され、1890年に施行されました。" },
    { id:"h012", answer:"日本国憲法", prompt:"1947年に施行された憲法は？", choices:["日本国憲法","大日本帝国憲法","五箇条の御誓文","十七条の憲法"], explain:"日本国憲法は1946年に公布され、1947年に施行されました。" },
    { id:"h013", answer:"明治政府", prompt:"1871年に廃藩置県を行い、中央集権を進めた政府は？", choices:["明治政府","江戸幕府","鎌倉幕府","室町幕府"], explain:"明治政府は1871年に廃藩置県を行い、藩をなくして府や県を置きました。" },
    { id:"h014", answer:"明治政府", prompt:"1872年に学制を公布し、近代的な学校制度を整え始めた政府は？", choices:["明治政府","江戸幕府","鎌倉幕府","室町幕府"], explain:"明治政府は1872年に学制を公布し、全国に学校を広げようとしました。" },
  ];
  const tagsOf = answer => Object.keys(LINK_TAGS).filter(tag => (LINK_TAGS[tag].terms.history || []).some(term => answer.includes(term)));
  LinkChain.addSubject({
    id:"history", name:"歴史", color:"#b7791f",
    async load() { return DATA.length >= 10; },
    questions({ rnd = Math.random } = {}) {
      return DATA.map(item => {
        const choices = LinkChain.shuffle(item.choices, rnd);
        return { id:"history:"+item.id, subject:"history", label:item.answer, tags:tagsOf(item.answer), prompt:item.prompt, choices, answer:choices.indexOf(item.answer), explain:item.explain };
      });
    },
    weak() { return new Set(); },
    bridge(q, from, via) {
      const tag = via && LINK_TAGS[via];
      return tag ? `🔗 テーマ「${tag.label}」：「${from.label}」から歴史へ` : "";
    },
  });
})();
