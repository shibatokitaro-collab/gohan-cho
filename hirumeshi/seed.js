/* 最初に入れる候補（食べログ・aumo の記事から。値段・屋内・営業は未確認） 店名|方面|場所|ジャンル|値段|屋内|持ち帰り|値段のメモ|食べログ */
const SEED = `今よし|大手町|東京サンケイビル B2F|寿司・海鮮|1500|maybe|none||https://tabelog.com/tokyo/A1302/A130201/13025089/
やきとり宮川 大手町店|大手町|大手町フィナンシャルシティ サウスタワー B1F|焼き鳥・から揚げ|1500|maybe|none||https://tabelog.com/tokyo/A1302/A130201/13147681/
そば処 鞍手茶屋 大手町店|大手町|大手町センタービル B1F|そば・うどん||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13006207/
かつ進 神田鎌倉橋店|神田|内神田2-6-4|とんかつ|1300||none||https://tabelog.com/tokyo/A1310/A131002/13036050/
魚料理 渋谷 吉成本店 丸の内店|丸の内|丸の内ブリックスクエア B1F|魚|1600|maybe|none||https://tabelog.com/tokyo/A1302/A130201/13242275/
中国菜厨 エスサワダ 新丸ビル店|丸の内|新丸ビル 5F|中華|1700|maybe|none||https://tabelog.com/tokyo/A1302/A130201/13300550/
タンメン トナリ 丸の内店|丸の内|東京ビルTOKIA B1F|麺|840|maybe|none||https://tabelog.com/tokyo/A1302/A130201/13111899/
酢重ダイニング 新丸の内ビル|丸の内|新丸ビル 5F|和食||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13038480/
ザ・パントリー 丸の内|有楽町|新東京ビル 1F|サンドイッチ|1450||none||https://tabelog.com/tokyo/A1301/A130102/13018904/
目白 旬香亭 丸の内店|丸の内|二重橋スクエア B1F|洋食|1600|maybe|none||https://tabelog.com/tokyo/A1301/A130102/13297328/
イタリアンバール オッタ|有楽町|有楽町1-3-8 2F|パスタ|1280||none||https://tabelog.com/tokyo/A1301/A130102/13203046/
いわさき|有楽町|有楽町1-6-9|食堂・かつ丼|1000||none||https://tabelog.com/tokyo/A1301/A130102/13051139/
ポワンエリーニュ|丸の内|新丸ビル B1F|パン・ビストロ||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13038468/
四川豆花飯荘 東京店|丸の内|新丸ビル 6F|中華||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13038505/
サイアムヘリテイジ東京|丸の内|新丸ビル 6F|タイ料理||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13038504/
VIRON 丸の内店|丸の内|東京ビルTOKIA 1F|パン・カフェ||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13043904/
筑紫樓 丸の内店|丸の内|丸ビル 5F|中華||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13005656/
dancyu食堂|駅ナカ|グランスタ八重北 1F|定食||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13271151/
Noodle House Laundry 東京|駅ナカ|グランスタ八重北 B1F|麺・アジア||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13270970/
SHUTTERS 東京駅八重洲北|駅ナカ|グランスタ八重北 1F|イタリアン||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13275096/
玉丁本店 八重洲店|八重洲|八重洲地下街|味噌煮込みうどん|950|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130201/13015841/
ねぎし 八重洲店|八重洲|八重洲地下街|牛たん|1000|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130201/13011536/
卵と私 八重洲店|八重洲|八重洲地下街|オムライス||maybe|none||https://tabelog.com/tokyo/A1302/A130201/13040235/
銀座ライオン 八重洲地下街店|八重洲|八重洲地下街|洋食|950|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130201/13113246/
バビーズ ヤエチカ|八重洲|八重洲地下街|ハンバーガー|1950|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130201/13141697/
エリックサウス 八重洲店|八重洲|八重洲地下街|カレー|950|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130202/13130363/
ザ・カーブ・ド・オイスター|八重洲|八重洲地下街|海鮮・カキフライ|1000|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130201/13175550/
サイアム オーキッド 八重洲地下街南口店|八重洲|八重洲地下街|タイ料理|910|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130201/13019077/
海人酒房 八重洲地下街|八重洲|八重洲地下街|沖縄料理|1010|maybe|none|2020年の記事の値段|https://tabelog.com/tokyo/A1302/A130202/13045386/
ミート矢澤&ブラッカウズ 大丸東京|八重洲|大丸東京|肉の弁当||maybe|only||
日本橋 天丼 金子半之助 本店|日本橋|日本橋室町1-11-15|天丼|1200||none||https://tabelog.com/tokyo/A1302/A130202/13118694/
天ぷらめし 金子半之助 日本橋店|日本橋|日本橋本町1-4-3|天ぷら|1430||none||https://tabelog.com/tokyo/A1302/A130202/13166596/
日本橋海鮮丼 つじ半 日本橋本店|日本橋|日本橋3-1-15|海鮮丼|1250||none||https://tabelog.com/tokyo/A1302/A130202/13146590/
小洞天 日本橋店|日本橋|日本橋駅 徒歩約3分|中華|880||none||https://tabelog.com/tokyo/A1302/A130202/13011487
日本橋だし場|日本橋|コレド室町1 1F|和食・弁当|510||none||https://tabelog.com/tokyo/A1302/A130202/13118073/
日本橋 お多幸本店|日本橋|日本橋2-2-3|とうめし弁当|750||only|2023年の記事の値段|https://tabelog.com/tokyo/A1302/A130202/13000323/
TOYO（東洋）|日本橋|日本橋1-2-10 2F|洋食|1100||none||https://tabelog.com/tokyo/A1302/A130202/13011456/
日本橋 とんかつ 一 HAJIME|日本橋|日本橋室町1-13-9|とんかつ|1580||none||https://tabelog.com/tokyo/A1302/A130202/13272021/
日本橋 やぶ久|日本橋|日本橋2-1-19|そば|850||none||https://tabelog.com/tokyo/A1302/A130202/13011459/
鰻はし本|日本橋|日本橋駅 徒歩約3分|うなぎ|2200||none||https://tabelog.com/tokyo/A1302/A130201/13278450/
玉ゐ 本店|日本橋|日本橋2-9-9|あなご|2500||none|2,000〜3,999円のうちのめやす|https://tabelog.com/tokyo/A1302/A130202/13019904/
伊勢廣 京橋本店|京橋|京橋1-4-9|焼き鳥|3000||none|2,000〜5,999円のうちのめやす|https://tabelog.com/tokyo/A1302/A130202/13251802/
ボンディ 神保町本店|神保町|神保町|カレー|1500||none|値段の時期は不明|
共栄堂|神保町|神保町|カレー|||none||
カリーライス専門店エチオピア 本店|神保町|神保町|カレー|||none||
キッチン南海 本店|神保町|神保町|カツカレー|||none||
はちまき|神保町|神保町|天ぷら・天丼|||none||`.split("\n").map((l) => { const [name, area, place, genre, price, indoor, takeout, price_note, url] = l.split("|"); return { name, area, place, genre, kind: guessKind(genre), price: +price || null, indoor: indoor || null, takeout, price_note: price_note || null, url: url || null }; });
