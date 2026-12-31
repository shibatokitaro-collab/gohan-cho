/* 実家の帖：外国のお客様に見せることば。通信も AI も使わず、決まった文だけを出す（電波がなくても使える） */
'use strict';

const LANGS = [['', '日本語'], ['en', 'English'], ['zh', '简体中文'], ['tw', '繁體中文'], ['ko', '한국어']];
const LANG_TAG = { '': 'ja', en: 'en', zh: 'zh-Hans', tw: 'zh-Hant', ko: 'ko' };
const WORDS = {
  en: { ours: 'Driver\'s picks', others: 'Other recommendations', wide: 'More types', far: (s, k) => `About ${k} km from ${s}`, which: 'Recommended places', map: 'Get map', where: 'Where are you going?', here: 'Around here', anywhere: 'Anywhere', ask: 'What would you like to eat?', any: 'Anything you recommend', near: (s, m) => `About ${m} min walk from ${s}`, until: (t) => `Scheduled to be open until ${t}`, reserve: 'Reservation needed', qr: 'Scan with your phone camera to open the map' },
  zh: { ours: '司机推荐', others: '其他推荐', wide: '更多种类', far: (s, k) => `距${s}约${k}公里`, which: '推荐餐厅', map: '获取地图', where: '您要去哪里？', here: '就在附近', anywhere: '哪里都可以', ask: '您想吃什么？', any: '请帮我推荐', near: (s, m) => `从${s}步行约${m}分钟`, until: (t) => `预计营业至 ${t}`, reserve: '需要预约', qr: '用手机相机扫描即可打开地图' },
  tw: { ours: '司機推薦', others: '其他推薦', wide: '更多種類', far: (s, k) => `距${s}約${k}公里`, which: '推薦餐廳', map: '取得地圖', where: '您要去哪裡？', here: '就在附近', anywhere: '哪裡都可以', ask: '您想吃什麼？', any: '請幫我推薦', near: (s, m) => `從${s}步行約${m}分鐘`, until: (t) => `預計營業至 ${t}`, reserve: '需要預約', qr: '用手機相機掃描即可開啟地圖' },
  ko: { ours: '기사님 추천', others: '다른 추천', wide: '다른 종류', far: (s, k) => `${s}에서 약 ${k}km`, which: '추천 맛집', map: '지도 받기', where: '어디로 가시나요?', here: '이 근처', anywhere: '어디든 좋아요', ask: '무엇을 드시고 싶으세요?', any: '추천해 주세요', near: (s, m) => `${s}에서 걸어서 약 ${m}분`, until: (t) => `${t}까지 영업 예정`, reserve: '예약 필요', qr: '휴대폰 카메라로 스캔하면 지도가 열립니다' },
};
// 名前と、どんな食べものかの短い説明
const FOOD = {
  'おばんざい': { en: ['Obanzai', 'Kyoto-style home cooking, served as small dishes'], zh: ['京都家常菜', '京都传统的家常小菜'], tw: ['京都家常菜', '京都傳統的家常小菜'], ko: ['오반자이', '교토식 가정 요리를 작은 접시에 담아냅니다'] },
  '湯豆腐・湯葉': { en: ['Tofu & yuba', 'Hot tofu, and yuba (delicate tofu skin)'], zh: ['汤豆腐・豆皮', '热豆腐和京都豆皮（汤叶）'], tw: ['湯豆腐・豆皮', '熱豆腐和京都豆皮（湯葉）'], ko: ['두부・유바', '따뜻한 두부와 유바(두유 막) 요리'] },
  'にしんそば': { en: ['Herring soba', 'Buckwheat noodle soup with sweet simmered herring, a Kyoto specialty'], zh: ['鲱鱼荞麦面', '配甜煮鲱鱼的荞麦面，京都名产'], tw: ['鯡魚蕎麥麵', '搭配甜煮鯡魚的蕎麥麵，京都名產'], ko: ['청어 소바', '달콤하게 조린 청어를 올린 교토 명물 메밀국수'] },
  '抹茶・甘味': { en: ['Matcha & sweets', 'Matcha green tea and Japanese desserts'], zh: ['抹茶・甜点', '抹茶和日式甜点'], tw: ['抹茶・甜點', '抹茶和日式甜點'], ko: ['말차・디저트', '말차와 일본식 디저트'] },
  '京料理': { en: ['Kyoto cuisine', 'Traditional seasonal Kyoto cuisine'], zh: ['京都料理', '讲究时令的传统京都料理'], tw: ['京都料理', '講究時令的傳統京都料理'], ko: ['교토 요리', '제철 재료로 만드는 전통 교토 요리'] },
  'ラーメン': { en: ['Ramen', 'Noodles in a rich soup'], zh: ['拉面', '日式汤面'], tw: ['拉麵', '日式湯麵'], ko: ['라멘', '진한 국물의 일본식 면 요리'] },
  'うどん・そば': { en: ['Udon & soba', 'Thick wheat noodles, or buckwheat noodles'], zh: ['乌冬・荞麦面', '日式乌冬面和荞麦面'], tw: ['烏龍麵・蕎麥麵', '日式烏龍麵和蕎麥麵'], ko: ['우동・소바', '우동과 메밀국수'] },
  '寿司': { en: ['Sushi', 'Vinegared rice with seafood'], zh: ['寿司', '醋饭配海鲜'], tw: ['壽司', '醋飯配海鮮'], ko: ['초밥', '초밥과 해산물'] },
  '焼肉': { en: ['Yakiniku', 'Beef and other meat grilled at your table'], zh: ['烤肉', '在桌上烤的日式烤肉'], tw: ['燒肉', '在桌上烤的日式燒肉'], ko: ['야키니쿠', '테이블에서 구워 먹는 고기'] },
  'すき焼き・しゃぶしゃぶ': { en: ['Sukiyaki & shabu-shabu', 'Thin-sliced beef hot pot'], zh: ['寿喜烧・涮锅', '薄切牛肉火锅'], tw: ['壽喜燒・涮涮鍋', '薄切牛肉火鍋'], ko: ['스키야키・샤부샤부', '얇게 썬 소고기 전골'] },
  '京寿司・鯖寿司': { en: ['Kyoto-style sushi', 'Pressed sushi, such as mackerel sushi'], zh: ['京都寿司', '鲭鱼寿司等压制寿司'], tw: ['京都壽司', '鯖魚壽司等押壽司'], ko: ['교토식 초밥', '고등어 초밥 등 눌러 만든 초밥'] },
  'うなぎ・川魚': { en: ['Eel & river fish', 'Grilled eel and freshwater fish'], zh: ['鳗鱼・河鱼', '烤鳗鱼和淡水鱼'], tw: ['鰻魚・河魚', '烤鰻魚和淡水魚'], ko: ['장어・민물고기', '장어구이와 민물고기 요리'] },
  '鶏料理・水炊き': { en: ['Chicken dishes', 'Chicken hot pot and other chicken dishes'], zh: ['鸡肉料理', '鸡肉火锅等鸡肉料理'], tw: ['雞肉料理', '雞肉火鍋等雞肉料理'], ko: ['닭 요리', '닭 전골 등 닭 요리'] },
  '精進料理': { en: ['Buddhist temple cuisine', 'Traditional plant-based temple food'], zh: ['精进料理', '寺院传统素食'], tw: ['精進料理', '寺院傳統素食'], ko: ['사찰 음식', '전통 채식 사찰 요리'] },
  '定食・丼': { en: ['Set meals & rice bowls', 'Rice with a main dish, or a topped rice bowl'], zh: ['套餐・盖饭', '日式套餐和盖饭'], tw: ['定食・丼飯', '日式定食和丼飯'], ko: ['정식・덮밥', '일본식 정식과 덮밥'] },
  'フレンチ': { en: ['French', 'French dishes'], zh: ['法国菜', '法国料理'], tw: ['法國菜', '法國料理'], ko: ['프렌치', '프랑스 요리'] },
  'とんかつ・揚げ物': { en: ['Tonkatsu & fried food', 'Deep-fried pork cutlet and more'], zh: ['炸猪排・炸物', '日式炸猪排等炸物'], tw: ['炸豬排・炸物', '日式炸豬排等炸物'], ko: ['돈가스・튀김', '돈가스 등 튀김 요리'] },
  '天ぷら': { en: ['Tempura', 'Lightly battered, fried seafood and vegetables'], zh: ['天妇罗', '裹薄面衣油炸的海鲜和蔬菜'], tw: ['天婦羅', '裹薄麵衣油炸的海鮮和蔬菜'], ko: ['덴푸라', '해산물과 채소를 얇게 입혀 튀긴 요리'] },
  'カレー': { en: ['Curry', 'Curry with rice'], zh: ['咖喱', '咖喱饭'], tw: ['咖哩', '咖哩飯'], ko: ['카레', '카레라이스'] },
  'お好み焼き・鉄板焼き': { en: ['Okonomiyaki & teppanyaki', 'Savory pancakes and dishes cooked on an iron griddle'], zh: ['大阪烧・铁板烧', '日式煎饼和铁板料理'], tw: ['大阪燒・鐵板燒', '日式煎餅和鐵板料理'], ko: ['오코노미야키・철판구이', '일본식 부침개와 철판 요리'] },
  'パン': { en: ['Bakery', 'Fresh bread and sandwiches'], zh: ['面包店', '面包和三明治'], tw: ['麵包店', '麵包和三明治'], ko: ['빵집', '빵과 샌드위치'] },
  'ハンバーガー': { en: ['Burgers', 'Hamburgers'], zh: ['汉堡', '汉堡包'], tw: ['漢堡', '漢堡'], ko: ['햄버거', '햄버거'] },
  'アジア・韓国料理': { en: ['Asian & Korean', 'Korean, Thai and other Asian dishes'], zh: ['亚洲・韩国料理', '韩国、泰国等亚洲料理'], tw: ['亞洲・韓國料理', '韓國、泰國等亞洲料理'], ko: ['아시아・한국 요리', '한국, 태국 등 아시아 요리'] },
  '洋食': { en: ['Yoshoku', 'Japanese-style Western dishes, such as omelette rice'], zh: ['日式西餐', '蛋包饭等日式西餐'], tw: ['日式西餐', '蛋包飯等日式西餐'], ko: ['일본식 양식', '오므라이스 등 일본식 양식'] },
  '喫茶・カフェ': { en: ['Cafe', 'Coffee, tea and light meals'], zh: ['咖啡馆', '咖啡、茶和简餐'], tw: ['咖啡廳', '咖啡、茶和輕食'], ko: ['카페', '커피와 차, 가벼운 식사'] },
  '居酒屋・焼き鳥': { en: ['Izakaya & yakitori', 'Japanese-style pub with shared dishes'], zh: ['居酒屋', '日式酒馆，适合分享小菜'], tw: ['居酒屋', '日式酒館，適合分享小菜'], ko: ['이자카야', '여러 요리를 나눠 먹는 일본식 주점'] },
  '中華': { en: ['Chinese food', 'Chinese dishes'], zh: ['中餐', '中式料理'], tw: ['中餐', '中式料理'], ko: ['중화요리', '중국식 요리'] },
  'イタリアン': { en: ['Italian', 'Italian dishes'], zh: ['意大利菜', '意大利料理'], tw: ['義大利菜', '義大利料理'], ko: ['이탈리안', '이탈리아 요리'] },
};
const PLACES = {
  '清水寺': ['Kiyomizu-dera Temple', '清水寺', '清水寺', '기요미즈데라'], '八坂神社': ['Yasaka Shrine', '八坂神社', '八坂神社', '야사카 신사'], '京都駅': ['Kyoto Station', '京都站', '京都車站', '교토역'],
  '渡月橋': ['Togetsukyo Bridge', '渡月桥', '渡月橋', '도게쓰교'], '金閣寺': ['Kinkaku-ji (Golden Pavilion)', '金阁寺', '金閣寺', '금각사'], '銀閣寺': ['Ginkaku-ji (Silver Pavilion)', '银阁寺', '銀閣寺', '은각사'],
  '二条城': ['Nijo Castle', '二条城', '二條城', '니조성'], '伏見稲荷大社': ['Fushimi Inari Shrine', '伏见稻荷大社', '伏見稻荷大社', '후시미 이나리 신사'], '錦市場': ['Nishiki Market', '锦市场', '錦市場', '니시키 시장'],
};
const AREA_NAMES = {
  '清水寺': ['Kiyomizu-dera Temple', '清水寺', '清水寺', '기요미즈데라'], '祇園・八坂神社': ['Gion & Yasaka Shrine', '祇园・八坂神社', '祇園・八坂神社', '기온・야사카 신사'],
  '祇園・清水': ['Gion & Kiyomizu', '祇园・清水寺', '祇園・清水寺', '기온・기요미즈'], '河原町': ['Kawaramachi (downtown)', '河原町（市中心）', '河原町（市中心）', '가와라마치 (시내)'], '京都駅': ['Kyoto Station', '京都站', '京都車站', '교토역'],
  '嵐山': ['Arashiyama', '岚山', '嵐山', '아라시야마'], '金閣寺': ['Kinkaku-ji', '金阁寺', '金閣寺', '금각사'], '銀閣寺': ['Ginkaku-ji', '银阁寺', '銀閣寺', '은각사'], '二条城': ['Nijo Castle', '二条城', '二條城', '니조성'], '伏見稲荷': ['Fushimi Inari', '伏见稻荷', '伏見稻荷', '후시미 이나리'],
};
const LI = { en: 0, zh: 1, tw: 2, ko: 3 };
const foodName = (g, l) => (l && FOOD[g] ? FOOD[g][l][0] : '');
// ふだんは「外国語」ボタンだけ。押すと ことばの列がひらき、日本語を選ぶと閉じる
const langBar = (id, on) => (!G.abroad ? `<button class="abroad" id="${id}"><i class="ti ti-language"></i>外国語</button>`
  : `<div class="scroll-x lang" id="${id}" aria-label="お客様のことば">${LANGS.map(([k, t]) => `<button class="chip ${k === on ? 'on' : ''}" data-l="${k}" lang="${LANG_TAG[k]}">${t}</button>`).join('')}</div>`);
function pickLang(e) {
  const b = e.target.closest('button'); if (!b) return false;
  if (!G.abroad) { G.abroad = true; G.lang = 'en'; } else { G.lang = b.dataset.l; G.abroad = !!G.lang; }
  return true;
}
