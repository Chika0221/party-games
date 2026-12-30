/**
 * 内蔵の問題。正解が入っているので、画面のコードから読み込まない（配ったファイルから見えてしまう）。
 * source は、正解を2026年12月に確かめた資料。変わらない事実か、年を書いた事実だけを入れる。
 * 小数の桁は正解に合わせる。measure の初めは diff（差）。
 */
const RATIO = { measure: "ratio" };

/** @type {[string, string, string, string, number, string, string, object?][]} */
const FACTS = [
  // ---- 自然・動物 ----
  ["n-sun", "nature", "太陽の光が地球に届くまで、約何秒？", "秒", 500, "約8分20秒。今見えている太陽は、8分前のすがたです。", "https://web.mit.edu/yenjie/www/lm/Space/q10.htm"],
  ["n-kitadake", "nature", "日本で2番目に高い山、北岳の高さは？", "m", 3193, "山梨県にあります。1番は富士山です。", "https://www.gsi.go.jp/kihonjohochousa/kihonjohochousa41139.html"],
  ["n-biwako", "nature", "琵琶湖のいちばん深いところは、約何m？", "m", 104, "平均の深さは、約41mです。", "https://www.pref.shiga.lg.jp/ippan/kankyoshizen/biwako/gaiyou.html"],
  ["n-asahikawa", "nature", "1902年に北海道の旭川で記録した、日本でいちばん低い気温は？", "℃", -41, "1902年1月25日の記録です。", "https://www.data.jma.go.jp/stats/etrn/view/rankall.php", { negative: true }],
  ["n-vostok", "nature", "1983年に南極で記録した、世界でいちばん低い気温は？", "℃", -89.2, "ボストーク基地で、1983年7月21日に測りました。", "https://wmo.int/asu-map?map=Temp_020", { negative: true }],
  ["n-venus", "nature", "金星が自分で1回まわるのに、地球の日数で約何日かかる？", "日", 243, "太陽のまわりを1周する約225日より長くかかります。", "https://www.universetoday.com/articles/rotation-of-venus"],
  ["n-neptune", "nature", "海王星が太陽のまわりを1周するのに、約何年かかる？", "年", 165, "太陽からいちばん遠い惑星です。", "https://www.universetoday.com/articles/years-of-the-planets"],
  ["n-mashuko", "nature", "1931年、北海道の摩周湖で水の中が見えた深さ（透明度）は？", "m", 41.6, "同じころのバイカル湖は40.5mでした。", "https://tabi-mag.jp/masyuko/"],
  ["n-panda", "nature", "2017年に上野動物園で生まれたパンダのシャンシャン。生まれたころの体重は？", "g", 147, "半年後には12kgを超えました。", "https://www.metro.tokyo.lg.jp/governor/action/katsudo/2017/12/18"],
  ["n-kegon", "nature", "栃木県の日光にある、華厳の滝の高さは？", "m", 97, "中禅寺湖の水が流れ落ちています。", "https://www.mlit.go.jp/tagengo-db/H30-00337.html"],
  ["n-giraffe", "nature", "キリンの首の骨は何個？", "個", 7, "人間と同じ数です。1個がとても長いのです。", "https://www.u-tokyo.ac.jp/focus/ja/articles/a_00462.html"],
  ["n-octopus", "nature", "タコの心臓はいくつ？", "個", 3, "全身に送るのが1つ、えらに送るのが2つです。", "https://blog.padi.com/jp/10-curious-facts-about-octopi/"],

  // ---- からだ ----
  ["b-bones", "body", "大人のからだの骨は、ふつう何個？", "個", 206, "人によって、少し多いこともあります。", "https://medlineplus.gov/ency/imagepages/9065.htm"],
  ["b-milk-teeth", "body", "子どもの歯（乳歯）は、全部生えると何本？", "本", 20, "上に10本、下に10本です。", "https://www.msdmanuals.com/ja-jp/home/18-口と歯の病気/口と歯の生物学/歯の生物学"],
  ["b-chromosome", "body", "人の細胞にある染色体は、ふつう何本？", "本", 46, "2本ずつ、23組になっています。", "https://www.genome.gov/genetics-glossary/chromosome"],
  ["b-tallest", "body", "記録に残る、世界でいちばん背が高かった男性の身長は？", "cm", 272, "アメリカのロバート・ワドローさん。1940年に測りました。", "https://www.guinnessworldrecords.com/world-records/tallest-man-ever"],
  ["b-oldest", "body", "1997年に亡くなった、世界一長生きと認められた女性は何歳まで生きた？", "歳", 122, "フランスのジャンヌ・カルマンさんです。", "https://www.guinnessworldrecords.com/records/icons/jeanne-calment-the-oldest-person-ever"],
  ["b-hiccup", "body", "しゃっくりが止まらなかった世界記録は、何年間？", "年", 68, "アメリカの男性が、1922年から1990年まで続けました。", "https://guinnessworldrecords.com/world-records/67619-longest-attack-of-hiccups"],
  ["b-sneeze", "body", "1983年まで、くしゃみが続いた世界記録は何日間？", "日", 976, "イギリスの女の子の記録。2年半より長く続きました。", "https://www.guinnessworldrecords.com/world-records/67595-longest-sneezing-fit", RATIO],
  ["b-hair", "body", "2004年に測った、世界一長いかみの毛は何cm？", "cm", 562.7, "中国の女性の記録。13歳からのばしました。", "https://www.guinnessworldrecords.com/world-records/longest-hair-(female)"],
  ["b-breath", "body", "2021年の「水の中で息を止める」世界記録は、何秒？", "秒", 1477, "24分37秒。先に酸素を吸ってからいどむ記録です。まねしないでね。", "https://www.guinnessworldrecords.com/news/2023/8/freediver-who-can-hold-breath-for-24-minutes-shares-three-crucial-bits-of-advice-756341", RATIO],
  ["b-redcell", "body", "血の中の赤血球は、約何日生きる？", "日", 120, "役目を終えると、おもに脾臓でこわされます。", "https://www.kango-roo.com/learning/2192/"],
  ["b-highjump", "body", "1993年に生まれた、男子走り高跳びの世界記録は？", "cm", 245, "キューバのソトマヨル選手がスペインで跳びました。", "https://www.guinnessworldrecords.com/world-records/highest-high-jump-(male)"],

  // ---- 食べもの ----
  ["f-rice", "food", "白いごはん100gは、何キロカロリー？", "kcal", 156, "たいたあとの、白米のごはんです。", "https://fooddb.mext.go.jp/details/details.pl?ITEM_NO=1_01088_7"],
  ["f-cucumber", "food", "生のきゅうりは、重さの何%が水分？", "%", 95.4, "100gで13キロカロリーしかありません。", "https://fooddb.mext.go.jp/details/details.pl?ITEM_NO=6_06065_7", { percent: true }],
  ["f-banana", "food", "皮をむいたバナナ100gは、何キロカロリー？", "kcal", 93, "重さの約75%は水分です。", "https://fooddb.mext.go.jp/details/details.pl?ITEM_NO=7_07107_7"],
  ["f-cupnoodle", "food", "1971年にカップヌードルが発売されたときの値段は？", "円", 100, "袋のめんが25〜30円くらいの時代でした。", "https://gendai.media/articles/-/75592"],
  ["f-chicken", "food", "1958年にチキンラーメンが発売されたときの値段は？", "円", 35, "うどん1玉が6円の時代でした。", "https://bunshun.jp/articles/-/8741"],
  ["f-pumpkin", "food", "2023年に世界一になったカボチャの重さは、約何kg？", "kg", 1247, "アメリカの大会での記録。牛2頭ぶんくらいです。", "https://guinnessworldrecords.com/news/2023/10/good-gourd-american-pumpkin-as-heavy-as-two-cows-squashes-all-past-rivals-759626", RATIO],
  ["f-daikon", "food", "ギネス記録に認められた、鹿児島の桜島大根の重さは？", "kg", 31.1, "胴まわりは119cmありました。", "https://www.city.kagoshima.lg.jp/seisanryutu/sangyo/norin/recipe/daikon/index.html"],
  ["f-hotdog", "food", "2021年のアメリカの大会。優勝者は10分で何個のホットドッグを食べた？", "個", 76, "ジョーイ・チェスナットさん。前の年は75個でした。", "https://www.guinnessworldrecords.com/world-records/546576-most-hot-dogs-eaten-at-a-nathans-hot-dog-eating-contest-male"],
  ["f-rice-year", "food", "1962年度、日本人1人が1年間に食べたお米の量は？", "kg", 118.3, "これまででいちばん多い年。2023年度は約51kgでした。", "https://www.maff.go.jp/j/council/seisaku/syokuryo/250131/attach/pdf/250131-101.pdf"],
  ["f-noodles", "food", "2024年に世界で食べられたインスタントラーメンは、約何食？", "食", 123_070_000_000, "世界の1人あたりにすると、1年に約15食です。", "https://kyodonewsprwire.jp/release/202505028328", RATIO],
  ["f-pepper", "food", "2023年に世界一からいと認められたトウガラシのからさは？", "スコヴィル", 2_693_000, "「ペッパーX」です。その前の1位は約164万でした。", "https://guinnessworldrecords.com/news/2023/10/pepper-x-dethrones-carolina-reaper-as-worlds-hottest-chilli-pepper-759706", RATIO],

  // ---- 世界と日本 ----
  ["w-un", "world", "2025年、国際連合に入っている国の数は？", "か国", 193, "2011年に南スーダンが入ってから、同じ数です。", "https://www.mofa.go.jp/mofaj/area/world.html"],
  ["w-islands", "world", "2023年の国の発表で、日本の島の数は？", "島", 14_125, "地図がくわしくなり、前の6,852から倍になりました。", "https://www.gsi.go.jp/kihonjohochousa/pressrelease20230228.html", RATIO],
  ["w-route", "world", "日本一短い国道、神戸の国道174号の長さは？", "m", 187.1, "歩いて2〜3分で終わります。", "https://trafficnews.jp/post/131246"],
  ["w-tenpozan", "world", "大阪の低い山、天保山の高さは？", "m", 4.53, "江戸時代に、川の底をほった土で作られました。", "https://www.city.osaka.lg.jp/minato/cmsfiles/contents/0000568/568555/P12-15.pdf"],
  ["w-akashi", "world", "兵庫県の明石海峡大橋の長さは？", "m", 3911, "工事中の1995年の地震で、1mのびました。", "https://www.mlit.go.jp/road/toukei_chousa/road_db/pdf/2024/6-2-1.pdf"],
  ["w-seikan", "world", "青森と北海道をつなぐ、青函トンネルの長さは？", "km", 53.85, "そのうち23.3kmが海の底です。", "https://www.jrhokkaido.co.jp/network/seikan/02.html"],
  ["w-burj", "world", "ドバイにある超高層ビル、ブルジュ・ハリファの高さは？", "m", 828, "2010年に完成しました。", "https://www.skyscrapercenter.com/building/burj-khalifa/3"],
  ["w-daibutsu", "world", "奈良の大仏の高さは？（台座は入れない）", "m", 14.98, "台座の高さは3.05mです。", "https://tabi-mag.jp/na0110/"],
  ["w-tottori", "world", "2020年の国勢調査で、鳥取県の人口は？", "人", 553_407, "5年前から約2万人へりました。", "https://www.pref.tottori.lg.jp/secure/1266770/census_R2_kihon_summary.pdf", RATIO],
  ["w-vending", "world", "2023年末、日本にある自動販売機の数は？（両替機なども入れる）", "台", 3_931_900, "そのうち約222万台が飲みものです。", "https://news.nissyoku.co.jp/flash/1033194", RATIO],
  ["w-shinano", "world", "日本一長い川、信濃川の長さは？", "km", 367, "長野県では、千曲川とよばれています。", "https://www.mlit.go.jp/river/toukei_chousa/kasen/jiten/nihon_kawa/0405_shinano/0405_shinano_00.html"],
  ["w-ushiku", "world", "茨城県の牛久大仏の高さは？（台座も入れる）", "m", 120, "青銅でできた大仏で、ギネス記録になりました。", "https://www.asoview.com/note/1835/"],
  ["w-diet", "world", "国会議事堂の、まん中の塔の高さは？", "m", 65.45, "1936年に完成したときは、日本一高い建物でした。", "https://www.sangiin.go.jp/japanese/taiken/gijidou/3.html"],

  // ---- くらしと道具 ----
  ["l-piano", "life", "ふつうのピアノの鍵盤は、白と黒を合わせて何鍵？", "鍵", 88, "7オクターブと少しの音が出ます。", "https://jp.yamaha.com/files/download/brochure/8/2574278/01_piano_202509.pdf"],
  ["l-bill", "life", "一万円札の横の長さは、何mm？", "mm", 160, "縦は76mm。2024年の新しいお札も同じ大きさです。", "https://www.boj.or.jp/note_tfjgs/note/valid/issue.htm"],
  ["l-goal", "life", "大人のサッカーゴールの、内がわの横はばは？", "m", 7.32, "8ヤードを、メートルに直した長さです。", "https://www.jfa.jp/laws/soccer/2024_25/"],
  ["l-golf", "life", "ゴルフの穴（カップ）の直径は、何mm？", "mm", 108, "1891年の決まりから、変わっていません。", "https://www.usga.org/etc/designs/usga/content/rule-book/rule-14253.html"],
  ["l-pingpong", "life", "卓球のボール（直径40mm）の重さは？", "g", 2.7, "2000年までは、直径38mmでした。", "https://www.tv-tokyo.co.jp/tabletennis/tournament/guide/index.html"],
  ["l-kanji", "life", "2010年に決まった常用漢字は、何字？", "字", 2136, "196字をふやし、5字をへらしました。", "https://imidas.jp/genre/detail/L-105-0068.html"],
  ["l-famicom", "life", "1983年にファミコンが発売されたときの値段は？", "円", 14_800, "1年間で300万台以上が売れました。", "https://gendai.media/articles/-/56230"],
  ["l-phone", "life", "1985年に出た、肩にかける電話「ショルダーホン」の重さは約何kg？", "kg", 3, "通話料は、1分で100円でした。", "https://www.soumu.go.jp/johotsusintokei/whitepaper/ja/r04/html/nd111200.html"],
  ["l-tv", "life", "1953年に出た、国産で初めてのテレビの値段は？", "円", 175_000, "高校を出た公務員の初めての給料が、月5,400円でした。", "https://corporate.jp.sharp/100th/pdf/chapter03.pdf", RATIO],
  ["l-disney", "life", "1983年に東京ディズニーランドが開園したとき、大人のパスポートの値段は？", "円", 3900, "1983年4月15日に開園しました。", "https://report.iko-yo.net/articles/12864"],
  ["l-dome", "life", "「東京ドーム1個ぶん」の広さは、何平方メートル？", "㎡", 46_755, "1辺が約216mの正方形と、同じ広さです。", "https://www.tokyo-dome.co.jp/dome/about/", RATIO],
  ["l-shogi", "life", "将棋の駒は、2人ぶんで全部で何枚？", "枚", 40, "1人20枚ずつ。歩がいちばん多くて、9枚ずつです。", "https://ja.wikibooks.org/wiki/将棋"],
  // 24×60×60 の計算
  ["l-day", "life", "1日は、全部で何秒？", "秒", 86_400, "24時間×60分×60秒です。", "計算（24×60×60）", RATIO],
];

/** 会場の人について答える問題。[id, 自分への質問, 割合の予想] 軽く答えられることだけにする。 */
const POLLS = [
  ["h-breakfast", "今日、朝ごはんを食べた？", "今日、朝ごはんを食べた人"],
  ["h-pet", "今、家で動物を飼っている？", "今、家で動物を飼っている人"],
  ["h-abroad", "海外に行ったことがある？", "海外に行ったことがある人"],
  ["h-dog", "犬と猫なら、犬のほうが好き？", "「猫より犬が好き」という人"],
  ["h-sky", "空を飛ぶより、透明になってみたい？", "「空を飛ぶより、透明になりたい」という人"],
  ["h-morning", "朝は得意？", "「朝は得意」という人"],
  ["h-battery", "今、スマホの電池は50%より多い？", "今、スマホの電池が50%より多い人"],
  ["h-bone", "骨を折ったことがある？", "骨を折ったことがある人"],
  ["h-ghost", "おばけは、いると思う？", "「おばけはいる」と思う人"],
  ["h-choco", "きのこ型とたけのこ型のチョコなら、たけのこ型が好き？", "「きのこ型より、たけのこ型のチョコが好き」という人"],
  ["h-cook", "この1週間に、料理をした？", "この1週間に、料理をした人"],
  ["h-fuji", "富士山を、自分の目で見たことがある？", "富士山を、自分の目で見たことがある人"],
];

export const QUESTIONS = [
  ...FACTS.map(([id, category, text, unit, answer, note, source, options]) => ({
    id, category, text, unit, answer, note, source, measure: "diff", negative: false, percent: false, ...options,
  })),
  ...POLLS.map(([id, pollText, who]) => ({
    id, category: "here", pollText, text: `この中で、${who}は何%？`, unit: "%", answer: null, note: "", measure: "diff", negative: false, percent: true,
  })),
];
