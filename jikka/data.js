/* 実家の帖：データの出し入れ
   ?demo=1 … 架空の見本。端末の中だけに保存し、サーバーとはやりとりしない
   それ以外 … Supabase（supabase/books.sql を実行してから） */
'use strict';

const DEMO = new URLSearchParams(location.search).has('demo');
const cfg = window.GOHAN_CONFIG;
// お父さん・お母さん用のリンク（#k=鍵）。鍵は URL に残しておく：ホーム画面のアイコンから開いたときも、控えが消えたときも、開くだけで入り直せる
const LINK = DEMO ? '' : (location.hash.match(/k=([0-9a-f]{64})/) || [])[1] || '';
if (new URLSearchParams(location.search).has('me')) document.querySelector('meta[name="apple-mobile-web-app-title"]').content = '実家の帖';   // 自分たちの入り口：お店帖と並べても見分けられる名前にする
// リンクのときは控えの置き場所を分ける。ふたりの端末でためしに開いても、ふたりのログインを上書きしない
const sb = DEMO ? null : supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, LINK ? { auth: { storageKey: 'jikka-' + LINK.slice(0, 12), detectSessionInUrl: false } } : {});
async function enterByLink() {
  const { data, error } = await sb.functions.invoke('jikka-recs', { body: { action: 'enter', key: LINK } });
  if (error) { const e = new Error(error.context?.status === 403 ? 'dead' : 'net'); throw e; }
  const r = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' }); if (r.error) throw r.error;
}

// more：選ぶ画面では「もっと見る」の中 up：その大きな分類を選んだときにも出す
const GENRES = [
  { k: 'おばんざい', e: '🍲', kyo: true, re: /おばんざい|お番菜|家庭料理/ },
  { k: '湯豆腐・湯葉', e: '♨️', kyo: true, re: /湯豆腐|豆腐|湯葉|ゆば/ },
  { k: 'にしんそば', e: '🐟', kyo: true, up: 'うどん・そば', re: /にしん|ニシン|鰊/ },
  { k: '抹茶・甘味', e: '🍵', kyo: true, re: /抹茶|甘味|甘いもの|パフェ|和菓子|スイーツ|デザート|かき氷/ },
  { k: '京料理', e: '🍱', kyo: true, re: /京料理|懐石|会席|割烹/ },
  { k: 'すき焼き・しゃぶしゃぶ', e: '🥘', kyo: true, re: /すき焼き|すきやき|しゃぶ/ },
  { k: '京寿司・鯖寿司', e: '🍙', kyo: true, more: true, up: '寿司', re: /京寿司|京寿し|京鮨|(鯖|さば|棒)(寿|ず|す|鮨)/ },
  { k: 'うなぎ・川魚', e: '🐠', kyo: true, more: true, re: /うなぎ|鰻|川魚|鮎/ },
  { k: '鶏料理・水炊き', e: '🐔', kyo: true, more: true, re: /水炊き|鶏料理|鳥料理|とり料理|親子丼|地鶏/ },
  { k: '精進料理', e: '🥬', kyo: true, more: true, up: '京料理', re: /精進/ },
  { k: 'ラーメン', e: '🍜', re: /ラーメン|らーめん|拉麺|つけ麺|中華そば/ },
  { k: 'うどん・そば', e: '🥢', re: /うどん|そば|蕎麦|麺類/ },
  { k: '寿司', e: '🍣', re: /寿司|すし|鮨/ },
  { k: '焼肉', e: '🥩', re: /焼肉|焼き肉|ホルモン|お肉|肉料理/ },
  { k: '洋食', e: '🍳', re: /洋食|ハンバーグ|オムライス|ステーキ/ },
  { k: '喫茶・カフェ', e: '☕️', re: /喫茶|カフェ|コーヒー|珈琲|お茶/ },
  { k: '定食・丼', e: '🍚', more: true, re: /定食|食堂|丼|海鮮/ },
  { k: '居酒屋・焼き鳥', e: '🏮', more: true, re: /居酒屋|焼き鳥|焼鳥|酒場|立ち飲み/ },
  { k: '中華', e: '🥟', more: true, re: /中華|中国料理|餃子|チャイニーズ/ },
  { k: 'イタリアン', e: '🍝', more: true, re: /イタリア|パスタ|ピザ|ピッツァ/ },
  { k: 'フレンチ', e: '🍷', more: true, re: /フレンチ|フランス料理|ビストロ/ },
  { k: 'とんかつ・揚げ物', e: '🍖', more: true, re: /とんかつ|トンカツ|豚カツ|串カツ|串かつ|串揚げ|揚げ物|フライ(?!パン)/ },
  { k: '天ぷら', e: '🍤', more: true, re: /天ぷら|天麩羅|てんぷら|天丼/ },
  { k: 'カレー', e: '🍛', more: true, re: /カレー/ },
  { k: 'お好み焼き・鉄板焼き', e: '🍥', more: true, re: /お好み焼|鉄板|たこ焼|焼きそば/ },
  { k: 'パン', e: '🥐', more: true, re: /パン(?!ダ)|ベーカリー|ブーランジ|サンドイッチ/ },
  { k: 'ハンバーガー', e: '🍔', more: true, re: /バーガー/ },
  { k: 'アジア・韓国料理', e: '🌶️', more: true, re: /韓国|タイ料理|ベトナム|インド料理|アジア|エスニック|台湾/ },
];
const ALLG = [...GENRES, { k: 'その他', e: '🍽️', re: /$^/ }];
// 言葉から分類を決める。「鯖寿司」や「焼きそば」のような こまかい分類を先に見る
const FIRST = ['にしんそば', '京寿司・鯖寿司', 'うなぎ・川魚', '精進料理', '湯豆腐・湯葉', 'ラーメン', 'お好み焼き・鉄板焼き', 'うどん・そば', '天ぷら', 'とんかつ・揚げ物', 'カレー', 'ハンバーガー', 'すき焼き・しゃぶしゃぶ', '鶏料理・水炊き', '居酒屋・焼き鳥', 'フレンチ', 'イタリアン', '中華', 'アジア・韓国料理'];
const BYWORD = [...FIRST.map((k) => GENRES.find((g) => g.k === k)), ...GENRES.filter((g) => !FIRST.includes(g.k))];
const genreOf = (t) => BYWORD.find((g) => g.re.test(t || ''))?.k || '';
// 前の大きな分類で入っているお店を、店名と名物から いまの分類に読みかえる（帖のデータはそのまま）
const SPLIT = { '焼肉・すき焼き': [['すき焼き・しゃぶしゃぶ'], '焼肉'], '喫茶・パン': [['パン'], '喫茶・カフェ'], '居酒屋': [[], '居酒屋・焼き鳥'], '洋食': [['とんかつ・揚げ物', 'カレー', 'ハンバーガー'], '洋食'], '寿司': [['京寿司・鯖寿司'], '寿司'] };
function genreNow(p) {
  const t = `${p.name} ${p.dish || ''}`, s = SPLIT[p.genre];
  if (s) return s[0].find((k) => GENRES.find((g) => g.k === k).re.test(t)) || s[1];
  return (!p.genre || p.genre === 'その他') && genreOf(t) ? genreOf(t) : p.genre;
}
const genreOpts = (on = '') => [['京都らしいもの', (g) => g.kyo], ['普通においしいもの', (g) => !g.kyo]].map(([t, f]) => `<optgroup label="${t}">${ALLG.filter(f).map((g) => `<option${g.k === on ? ' selected' : ''}>${g.k}</option>`).join('')}</optgroup>`).join('');
const emoji = (g) => ALLG.find((x) => x.k === g)?.e || '🍽️';

// お客様の行き先（だいたいの中心）
const AREAS = [
  { k: '祇園・清水', lat: 35.0005, lng: 135.779 },
  { k: '河原町', lat: 35.0037, lng: 135.769 },
  { k: '京都駅', lat: 34.9858, lng: 135.7588 },
  { k: '嵐山', lat: 35.013, lng: 135.6778 },
  { k: '金閣寺', lat: 35.0394, lng: 135.7292 },
  { k: '銀閣寺', lat: 35.027, lng: 135.7982 },
  { k: '二条城', lat: 35.0142, lng: 135.7482 },
  { k: '伏見稲荷', lat: 34.9671, lng: 135.7727 },
];
const SPOTS = [
  ['清水寺', 34.9949, 135.785], ['八坂神社', 35.0037, 135.7785], ['京都駅', 34.9858, 135.7588], ['渡月橋', 35.0129, 135.6777], ['金閣寺', 35.0394, 135.7292],
  ['銀閣寺', 35.027, 135.7982], ['二条城', 35.0142, 135.7482], ['伏見稲荷大社', 34.9671, 135.7727], ['錦市場', 35.005, 135.7649],
].map(([k, lat, lng]) => ({ k, lat, lng }));

const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
function distM(a, b) {
  const t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

// 架空のお店（実在しない）
const REC0 = [
  { name: '見本おばんざい 小路', genre: 'おばんざい', lat: 35.0049, lng: 135.7672, rating: 4.4, rating_count: 320, tabelog_score: 3.52, reason: '点数が高かった「見本おばんざい まる」と同じおばんざいです', pitch: '京都の家庭料理、おばんざいのお店です' },
  { name: '見本茶寮 みどり', genre: '抹茶・甘味', lat: 34.9992, lng: 135.7802, rating: 4.3, rating_count: 510, reason: '清水寺の帰りに寄りやすい場所です', pitch: '抹茶の甘いものでひと休みできるお店です' },
  { name: '見本らーめん 一番星', genre: 'ラーメン', lat: 35.0125, lng: 135.7502, rating: 4.1, rating_count: 890, tabelog_score: 3.61, reason: 'ラーメンの記録がまだ少ないので、新しい発見になりそうです', pitch: '二条城の近くの、ラーメンのお店です' },
];
// 補充の動きを見るための在庫
REC0.push(...[['ふじ', '京料理'], ['もみじ', 'うどん・そば'], ['すみれ', '喫茶・カフェ'], ['かえで', '洋食'], ['まつ', 'にしんそば'], ['うめ', '寿司'], ['さくら', 'すき焼き・しゃぶしゃぶ'], ['たけ', '湯豆腐・湯葉'], ['きく', 'おばんざい'], ['はぎ', '抹茶・甘味'], ['ゆず', 'ラーメン'], ['しだれ', '京料理'], ['あおい', '喫茶・カフェ']]
  .map(([n, genre], i) => ({ name: `見本${n}`, genre, lat: 35.001 + (i % 4) * 0.004, lng: 135.755 + i * 0.002, rating: 4 + (i % 6) / 10, rating_count: 100 + i * 37, reason: '見本の理由です', pitch: `${genre}のお店です（見本）` })));
REC0[0].dish = '九条ねぎのおばんざい'; REC0[1].dish = '抹茶パフェ';
const REC1 = [
  { name: '見本湯葉 しらゆき', genre: '湯豆腐・湯葉', lat: 35.0138, lng: 135.679, rating: 4.5, rating_count: 260, tabelog_score: 3.48, reason: '嵐山で車でも寄りやすい場所です', pitch: '湯葉は、豆乳を温めてできる膜をすくった、京都らしい食べものです' },
  { name: '見本鮨 はなれ', genre: '寿司', lat: 35.0059, lng: 135.7705, rating: 4.2, rating_count: 140, reason: '寿司の記録がまだないので選びました', pitch: '河原町の近くの、お寿司屋さんです' },
];
let sampleOf;
const sample = () => {
  const p = (id, name, genre, lat, lng, status, score, hours, parking, pitch, x = {}) => ({ id, name, genre, lat, lng, status, score, hours, closed_days: [], parking, pitch, address: '京都市（見本）', created_at: '2026-12-01', source: 'instagram', ...x });
  const all = '7:00–23:30';
  return {
    places: [
      p('s1', '見本そば 川ばた', 'にしんそば', 34.9985, 135.7805, 'went', 88, all, 'near', '甘く炊いたにしんがのった、京都名物のおそばです', { phone: '000-000-0000', rating: 4.3, rating_count: 210 }),
      p('s2', '見本おばんざい まる', 'おばんざい', 35.0032, 135.7702, 'went', 92, all, 'no', '京野菜のおかずを、少しずつ選べます', { reserve: true }),
      p('s3', '見本甘味 よつば', '抹茶・甘味', 35.0022, 135.7768, 'want', null, all, 'no', '抹茶パフェが名物の甘味処です', { closed_days: [new Date().getDay()], checked_at: '2026-12-28T00:00:00Z' }),
      p('s4', '見本湯豆腐 竹のにわ', '湯豆腐・湯葉', 35.0145, 135.676, 'went', 81, '11:00–16:00', 'yes', 'お庭を見ながら、湯豆腐を食べられます'),
      p('s5', '見本ラーメン 駅うら', 'ラーメン', 34.9846, 135.7612, 'went', 76, '11:00–26:00', 'near', '濃いめのしょうゆ味で、夜おそくまで開いています', { biz: 'closed', checked_at: '2026-12-28T00:00:00Z' }),
      p('s6', '見本洋食 レンガ亭', '洋食', 35.0061, 135.7668, 'pool', null, all, 'no', '昔ながらのオムライスが人気です'),
      p('s7', '見本うどん きつね屋', 'うどん・そば', 34.9684, 135.7705, 'pool', null, all, 'yes', 'だしのきいた、きつねうどんのお店です'),
      p('s8', '見本喫茶 ふくろう', '喫茶・カフェ', 35.0262, 135.795, 'pool', null, all, 'yes', '厚切りトーストと、深煎りのコーヒーが人気です'),
      p('s9', '見本京料理 つき', '京料理', 35.0051, 135.7741, 'pool', null, '17:00–22:00', 'no', '季節の京料理を、コースで楽しめます', { reserve: true }),
      p('s10', '見本すき焼き 牛の蔵', 'すき焼き・しゃぶしゃぶ', 35.0066, 135.7695, 'want', null, all, 'near', '仲居さんが焼いてくれる、すき焼きのお店です'),
      ...REC0.map((r, i) => ({ id: 'r' + i, status: 'new', photo_food: true, closed_days: [], source: 'google', score: null, address: '京都市（見本）', created_at: '2026-12-31', hours: all, ...r })),
    ],
    visits: [{ id: 'v1', place_id: 's1', visited_on: '2026-12-14', score: 88, comment: '昼どきは少し並んだ', photos: [], created_by: 'me' }],
    home: null,
  };
};
const EXTRA = [   // 見本の「検索」と「写真の場所」で出るお店
  { name: '見本寿司 うお市', genre: '寿司', lat: 35.0046, lng: 135.7655, address: '京都市（見本）' },
  { name: '見本パン 朝日堂', genre: '喫茶・カフェ', lat: 35.0129, lng: 135.7497, address: '京都市（見本）' },
  { name: '見本中華 龍の間', genre: '中華', lat: 34.9871, lng: 135.7571, address: '京都市（見本）' },
];

{ const add = { s1: { guest: 'yes', guided: 2 }, s2: { guest: 'yes', awards: [{ g: '日本料理', y: [2023, 2021] }] }, s4: { guest: 'yes' }, s6: { guest: 'yes', awards: [{ g: '洋食', y: [2026, 2025, 2024, 2022, 2020] }] }, r0: { kind: 'hidden', fit: 'both', awards: [{ g: '日本料理', y: [2025] }] }, r1: { kind: 'classic', fit: 'guest' }, r2: { fit: 'own' } }, base = sample; sampleOf = () => { const d = base(); d.places.forEach((p) => Object.assign(p, add[p.id])); return d; }; }
const KEY = 'jikka-demo-v9';
const uid = () => crypto.randomUUID();
const DB = DEMO ? {
  d: null,
  put() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch { throw new Error('端末の空きが足りません'); } },
  async load() {
    try { this.d = JSON.parse(localStorage.getItem(KEY)); } catch { /* こわれていたら作り直す */ }
    this.d ||= sampleOf();
    return { ...this.d, edit: !/[?&]view=1/.test(location.search), members: { me: 'お父さん' }, me: 'me' };
  },
  async savePlace(row, id) {
    if (id) Object.assign(this.d.places.find((p) => p.id === id), row);
    else { id = uid(); this.d.places.unshift({ id, closed_days: [], created_at: new Date().toISOString(), created_by: 'me', ...row }); }
    this.put(); return id;
  },
  async delPlace(id) { this.d.places = this.d.places.filter((p) => p.id !== id); this.d.visits = this.d.visits.filter((v) => v.place_id !== id); this.put(); },
  async saveVisit(row, blobs = []) {
    const photos = await Promise.all(blobs.map((b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); })));
    this.d.visits.unshift({ id: uid(), created_by: 'me', ...row, photos }); this.put();
  },
  async menu(id) {   // 見本：少し待って 決まった中身を出す
    const p = this.d.places.find((x) => x.id === id), m = { 'にしんそば': [{ n: 'にしんそば', p: 1500 }, { n: '天ざる', p: 1800 }], '洋食': [{ n: 'オムライス', p: 1200 }, { n: 'ハンバーグ' }] }[p.genre] || [];
    await new Promise((r) => setTimeout(r, 900)); Object.assign(p, { menu: m, budget: '1,000〜2,000円', menu_at: new Date().toISOString() }); this.put(); return { menu: p.menu, budget: p.budget, menu_at: p.menu_at };
  },
  async more({ area, genre }) {
    const near = (r) => { const a = AREAS.find((x) => x.k === area); return !a || distM(a, r) < 2500; };
    const xs = REC1.filter((r) => !this.d.places.some((p) => p.name === r.name) && near(r) && (!genre || r.genre === genre));
    xs.forEach((r) => this.d.places.unshift({ id: uid(), status: 'new', photo_food: true, closed_days: [], source: 'google', score: null, address: '京都市（見本）', created_at: new Date().toISOString(), hours: '7:00–23:30', ...r }));
    this.put(); return xs.length;
  },
  async guide({ area, genre }) { const n = await this.more({ area, genre }); this.d.places.slice(0, n).forEach((p) => { p.status = 'pool'; }); this.put(); return n; },
  async setHome(h) { this.d.home = h; this.put(); },
  async setTaste(t) { this.d.taste = t; this.put(); },
  async find(b) {
    const pool = [...EXTRA, ...sample().places];
    if (b.action === 'nearby') return { places: pool.filter((p) => distM(p, b) < 400) };
    if (b.action === 'search') return { places: pool.filter((p) => (p.name + p.genre).includes(b.q)) };
    if (b.action === 'peek') return /tabelog/.test(b.url) ? { final: b.url, place: { ...EXTRA[0], score: 3.55, hours: '月火水木金 17:00–22:00', closed_days: [0, 6] } } : { final: 'https://www.google.com/maps/place/' + encodeURIComponent(EXTRA[1].name) + '/@35.0129,135.7497,17z' };
    if (b.action === 'screenshot' || b.action === 'post') return { found: [{ name: EXTRA[0].name, by: '見本の投稿者' }], places: [EXTRA[0]] };
    return {};
  },
} : {
  book: null, me: null, urls: {},
  memo() { return { book: this.book, me: this.me, urls: this.urls }; },
  recall(m, d) {
    Object.assign(this, m); const ok = new Set(Object.values(m.urls).filter((x) => x.t > Date.now() - 72e6).map((x) => x.u));
    d.visits.forEach((v) => { v.photos = (v.photos || []).filter((u) => ok.has(u)); });
  },
  async load() {
    const { data: { session } } = await sb.auth.getSession(); if (!session) throw new Error('ログインが切れました');   // 見られるかどうかは サーバーの決まり（RLS）が確かめる
    const user = session.user; this.me = user.id;
    // 一度に読めるのは1000軒まで。それより多いときは 続きを読む
    const places = async () => { const out = []; for (let i = 0; ; i += 1000) { const x = await sb.from('book_places').select('*').eq('book_id', this.book).order('created_at', { ascending: false }).order('id').range(i, i + 999); if (x.error) return x; out.push(...x.data); if (x.data.length < 1000) return { data: out, error: null }; } };
    const get = () => Promise.all([
      sb.from('books').select('home_lat,home_lng,taste_own,taste_guest').eq('id', this.book).single(),
      places(),
      sb.from('book_visits').select('*').eq('book_id', this.book).order('visited_on', { ascending: false, nullsFirst: false }),
    ]);
    const guess = this.book, ahead = guess ? get() : null;   // 前にひらいた帖が分かっていれば 待たずに同時に読む
    ahead?.catch(() => {});
    const mb = await sb.from('book_members').select('book_id,user_id,label,can_edit');
    if (mb.error) throw mb.error;
    const mine = mb.data.filter((m) => m.user_id === user.id).sort((a, b) => b.can_edit - a.can_edit)[0];
    if (!mine) throw new Error('この帖のメンバーではありません');
    this.book = mine.book_id;
    const [bk, p, v] = await (ahead && guess === mine.book_id ? ahead : get());
    for (const r of [bk, p, v]) if (r.error) throw r.error;
    // 同じお店が2つ入ってしまったときは、まだだれも触っていない方を出さない
    const twin = new Set(), first = new Map(), used = (x) => x.status !== 'pool' || x.guest || x.guided || v.data.some((y) => y.place_id === x.id);
    [...p.data].reverse().forEach((x) => { if (!x.place_id) return; const o = first.get(x.place_id); if (!o) first.set(x.place_id, x); else if (!used(x)) twin.add(x.id); else if (!used(o)) { twin.add(o.id); first.set(x.place_id, x); } });
    // 写真の期限つきURLは 20時間使い回す（毎回作り直すと 同じ写真をまた読みこむことになる）
    const now = Date.now(), url = this.urls, all = v.data.flatMap((x) => x.photos || []), paths = all.filter((k) => !(url[k]?.t > now - 72e6));
    for (let i = 0; i < paths.length; i += 100) {
      const { data } = await sb.storage.from('book-photos').createSignedUrls(paths.slice(i, i + 100), 86400);
      (data || []).forEach((x) => { if (x.signedUrl) url[x.path] = { u: x.signedUrl, t: now }; });
    }
    return {
      places: p.data.filter((x) => !twin.has(x.id)), visits: v.data.map((x) => ({ ...x, photos: (x.photos || []).map((k) => url[k]?.u).filter(Boolean) })), edit: mine.can_edit, me: user.id,
      members: Object.fromEntries(mb.data.filter((m) => m.book_id === this.book).map((m) => [m.user_id, m.label])),
      taste: { own: bk.data.taste_own || '', guest: bk.data.taste_guest || '' },
      home: bk.data.home_lat != null ? { lat: bk.data.home_lat, lng: bk.data.home_lng } : null,
    };
  },
  async savePlace(row, id) {
    const q = id ? sb.from('book_places').update(row).eq('id', id) : sb.from('book_places').insert({ ...row, book_id: this.book });
    const { data, error } = await q.select('id').single(); if (error) throw error; return data.id;
  },
  async delPlace(id) { const { error } = await sb.from('book_places').delete().eq('id', id); if (error) throw error; },
  async saveVisit(row, blobs = []) {
    const photos = [];
    for (const b of blobs) {
      const path = `${this.book}/${row.place_id}/${uid()}.jpg`;
      const { error } = await sb.storage.from('book-photos').upload(path, b, { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (error) throw error; photos.push(path);
    }
    const { error } = await sb.from('book_visits').insert({ ...row, photos, book_id: this.book }); if (error) throw error;
  },
  async more({ area, genre, auto }) {
    const { data, error } = await sb.functions.invoke('jikka-recs', { body: { action: auto ? 'auto' : 'more', book: this.book, area, genre } });
    if (error) { let m = ''; try { m = (await error.context.json()).error; } catch { /* 返事が読めない */ } throw new Error(m || '探せませんでした'); }
    return data.made;
  },
  async guide(q) { const { data, error } = await sb.functions.invoke('jikka-recs', { body: { action: 'guide', book: this.book, ...q } }); if (error) throw error; return data.made; },
  async menu(id) { const { data, error } = await sb.functions.invoke('jikka-recs', { body: { action: 'menu', place: id } }); if (error) throw error; return data; },
  async look(id) { const { data, error } = await sb.functions.invoke('jikka-recs', { body: { action: 'look', place: id } }); if (error) throw error; return data; },
  async setHome(h) { const { error } = await sb.from('books').update({ home_lat: h.lat, home_lng: h.lng }).eq('id', this.book); if (error) throw error; },
  async setTaste(t) { const { error } = await sb.from('books').update({ taste_own: t.own || null, taste_guest: t.guest || null }).eq('id', this.book); if (error) throw error; },
  async find(body) { const { data, error } = await sb.functions.invoke('find-place', { body }); if (error) throw error; if (data?.error) throw new Error(data.error); return data; },
};

/* ---------- 今日休み・閉店 ---------- */
// 今日は一度も開かないお店か（営業時間外なだけのお店は入れない）。営業時間が分からないときは false
function offToday(p) {
  const o = openState(p); if (!o || o.open) return false;
  const d = new Date(); d.setHours(5, 0, 0, 0);
  const m = openState(p, d); return !!m && !m.open && !m.next;
}
const isGone = (p) => p.biz === 'closed' || p.biz === 'temp';
const stateMark = (p) => (p.biz === 'closed' ? '<span class="badge gone">閉店</span>' : p.biz === 'temp' ? '<span class="badge gone">しばらく休業</span>' : offToday(p) ? '<span class="badge off"><i class="ti ti-calendar-off"></i>今日は定休日</span>' : '');
const stateBadge = (p) => stateMark(p) || openBadge(p);
const telOf = (p) => (/^[\d+][\d\-() ]{7,19}$/.test(p.phone || '') ? 'tel:' + p.phone.replace(/[^\d+]/g, '') : '');
