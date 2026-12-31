/* 実家の帖：外国のお客様に見せることば。通信も AI も使わず、決まった文だけを出す（電波がなくても使える） */
'use strict';

const LANGS = [['', '日本語'], ['en', 'English'], ['zh', '简体中文'], ['tw', '繁體中文'], ['ko', '한국어']];
const LANG_TAG = { '': 'ja', en: 'en', zh: 'zh-Hans', tw: 'zh-Hant', ko: 'ko' };
const WORDS = {
  en: { far: (s, k) => `About ${k} km from ${s}`, which: 'Which looks good to you?', map: 'Get map', where: 'Where are you going?', here: 'Around here', anywhere: 'Anywhere', ask: 'What would you like to eat?', any: 'Anything you recommend', near: (s, m) => `About ${m} min walk from ${s}`, until: (t) => `Scheduled to be open until ${t}`, reserve: 'Reservation needed', qr: 'Scan with your phone camera to open the map' },
  zh: { far: (s, k) => `距${s}约${k}公里`, which: '您想去哪一家？', map: '获取地图', where: '您要去哪里？', here: '就在附近', anywhere: '哪里都可以', ask: '您想吃什么？', any: '请帮我推荐', near: (s, m) => `从${s}步行约${m}分钟`, until: (t) => `预计营业至 ${t}`, reserve: '需要预约', qr: '用手机相机扫描即可打开地图' },
  tw: { far: (s, k) => `距${s}約${k}公里`, which: '您想去哪一家？', map: '取得地圖', where: '您要去哪裡？', here: '就在附近', anywhere: '哪裡都可以', ask: '您想吃什麼？', any: '請幫我推薦', near: (s, m) => `從${s}步行約${m}分鐘`, until: (t) => `預計營業至 ${t}`, reserve: '需要預約', qr: '用手機相機掃描即可開啟地圖' },
  ko: { far: (s, k) => `${s}에서 약 ${k}km`, which: '어느 쪽이 좋으세요?', map: '지도 받기', where: '어디로 가시나요?', here: '이 근처', anywhere: '어디든 좋아요', ask: '무엇을 드시고 싶으세요?', any: '추천해 주세요', near: (s, m) => `${s}에서 걸어서 약 ${m}분`, until: (t) => `${t}까지 영업 예정`, reserve: '예약 필요', qr: '휴대폰 카메라로 스캔하면 지도가 열립니다' },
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
  '焼肉・すき焼き': { en: ['Beef: yakiniku & sukiyaki', 'Grilled meat, or beef hot pot'], zh: ['烤肉・寿喜烧', '日式烤肉和牛肉寿喜锅'], tw: ['燒肉・壽喜燒', '日式燒肉和牛肉壽喜鍋'], ko: ['야키니쿠・스키야키', '구운 고기와 소고기 전골'] },
  '洋食': { en: ['Yoshoku', 'Japanese-style Western dishes, such as omelette rice and curry'], zh: ['日式西餐', '蛋包饭、咖喱等日式西餐'], tw: ['日式西餐', '蛋包飯、咖哩等日式西餐'], ko: ['일본식 양식', '오므라이스, 카레 등 일본식 양식'] },
  '喫茶・パン': { en: ['Cafe & bakery', 'Coffee, tea and bread'], zh: ['咖啡馆・面包', '咖啡、茶和面包'], tw: ['咖啡廳・麵包', '咖啡、茶和麵包'], ko: ['카페・빵', '커피와 차, 빵'] },
  '居酒屋': { en: ['Izakaya', 'Japanese-style pub with shared dishes'], zh: ['居酒屋', '日式酒馆，适合分享小菜'], tw: ['居酒屋', '日式酒館，適合分享小菜'], ko: ['이자카야', '여러 요리를 나눠 먹는 일본식 주점'] },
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
