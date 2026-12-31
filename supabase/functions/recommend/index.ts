// おみせ帖：おすすめを探す
// ・毎朝7時ごろに自動で5軒（Supabase の予約実行から呼ばれる）
// ・おすすめ画面の「もっと探す」でその場で追加（ログイン中のふたりだけ）
// 鍵は Supabase の Secrets：GOOGLE_PLACES_KEY / GEMINI_API_KEY
// 合言葉を使わないかわりに 自動の分は1日1回だけ動くように関数の中で止める

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const PLACES_KEY = Deno.env.get('GOOGLE_PLACES_KEY') ?? '';
const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

const MORE_PER_DAY = 6;   // 「もっと探す」は1日6回まで
const PICK = 5;           // 1回に届ける数
const KEEP_DAYS = 7;      // 見ないまま7日たったおすすめは片づける

const AREAS: Record<string, { label: string; lat: number; lng: number; r: number; w: number; words: string[] }> = {
  yurakucho: { label: '有楽町・東京駅', lat: 35.6768, lng: 139.7650, r: 1500, w: 3, words: ['有楽町', '東京駅', '丸の内', '日比谷'] },
  ginza: { label: '銀座・日本橋', lat: 35.6780, lng: 139.7720, r: 1800, w: 1.5, words: ['銀座', '日本橋', '京橋'] },
  tokyo: { label: '東京', lat: 35.6900, lng: 139.7400, r: 6000, w: 1, words: ['神田', '神楽坂', '人形町', '浅草', '恵比寿', '四ツ谷', '門前仲町'] },
  ichikawa: { label: '市川', lat: 35.7219, lng: 139.9310, r: 3000, w: 2, words: ['市川', '本八幡', '市川真間'] },
  omiya: { label: '大宮', lat: 35.9064, lng: 139.6237, r: 2500, w: 1, words: ['大宮'] },
};
const GENRES = ['和食', '寿司', '焼肉', 'ラーメン', '中華', 'イタリアン', 'フレンチ', '洋食', 'カフェ', '居酒屋', 'カレー', 'アジア', 'スイーツ', 'バー'];
const STYLE_WORDS = ['人気', '名店', '隠れ家', '老舗', 'おいしい', 'デート'];

// ---------- データベース ----------
async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(SB_URL + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: SB_KEY, authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error('db ' + r.status + ': ' + (await r.text()).slice(0, 300));
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[\s　・\-‐－()（）「」【】]/g, '').replace(/店$/, '');
const pickW = <T>(items: T[], w: (x: T) => number) => {
  const total = items.reduce((a, x) => a + w(x), 0); let n = Math.random() * total;
  for (const x of items) { n -= w(x); if (n <= 0) return x; }
  return items[items.length - 1];
};
const shuffle = <T>(a: T[]) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const distM = (a: number, b: number, c: number, d: number) => {
  const R = 6371000, t = Math.PI / 180;
  const x = (d - b) * t * Math.cos(((a + c) / 2) * t), y = (c - a) * t;
  return Math.sqrt(x * x + y * y) * R;
};
const jstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

// ---------- ふたりの好み ----------
function profileOf(places: any[]) {
  const went = places.filter((p) => p.status === 'went');
  const count: Record<string, number> = {};
  for (const p of places) {
    if (!p.genre) continue;
    const w = p.status === 'went' ? (p.score ?? 60) / 50 + (p.again ? 1 : 0) + (p.hall_at ? 1 : 0) : 0.8;
    count[p.genre] = (count[p.genre] ?? 0) + w;
  }
  const genres = Object.entries(count).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const best = went.filter((p) => p.score != null).sort((a, b) => b.score - a.score).slice(0, 12)
    .map((p) => p.name + '（' + (p.genre ?? '') + ' ' + p.score + '点）');
  const low = went.filter((p) => p.score != null && p.score < 50).slice(0, 6).map((p) => p.name + '（' + (p.genre ?? '') + '）');
  const wants = places.filter((p) => p.status === 'want').slice(0, 12).map((p) => p.name + '（' + (p.genre ?? '') + '）');
  const budgets = went.map((p) => p.budget).filter(Boolean);
  const budget = budgets.length ? Math.round(budgets.reduce((a, b) => a + b, 0) / budgets.length) : 2;
  const tags = [...new Set(places.flatMap((p) => p.tags ?? []))].slice(0, 15);
  return { genres, best, low, wants, budget, tags };
}

// ---------- Google で候補を集める ----------
async function searchPlaces(q: string, area: { lat: number; lng: number; r: number }) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': PLACES_KEY,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName,places.businessStatus,places.rating,places.userRatingCount,places.priceLevel,places.priceRange,places.photos',
    },
    body: JSON.stringify({
      textQuery: q, languageCode: 'ja', regionCode: 'JP', pageSize: 20, includedType: 'restaurant', strictTypeFiltering: false,
      locationBias: { circle: { center: { latitude: area.lat, longitude: area.lng }, radius: Math.min(area.r * 1.5, 50000) } },
    }),
  });
  if (!r.ok) {
    // includedType が合わない語のときは外してもう一度
    const r2 = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': PLACES_KEY,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName,places.businessStatus,places.rating,places.userRatingCount,places.priceLevel,places.priceRange,places.photos',
      },
      body: JSON.stringify({ textQuery: q, languageCode: 'ja', regionCode: 'JP', pageSize: 20, locationBias: { circle: { center: { latitude: area.lat, longitude: area.lng }, radius: Math.min(area.r * 1.5, 50000) } } }),
    });
    if (!r2.ok) throw new Error('places ' + r2.status + ': ' + (await r2.text()).slice(0, 300));
    return (await r2.json()).places ?? [];
  }
  return (await r.json()).places ?? [];
}

function budgetOf(p: any) {
  const end = Number(p.priceRange?.endPrice?.units ?? p.priceRange?.startPrice?.units ?? 0);
  if (end) return end <= 1500 ? 1 : end <= 3000 ? 2 : end <= 5000 ? 3 : 4;
  const m: Record<string, number> = { PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4 };
  return m[p.priceLevel] ?? null;
}

// ---------- Gemini に選んでもらう ----------
async function choose(cands: any[], prof: any, n: number) {
  if (!GEMINI_KEY) return null;
  const prompt = [
    'あなたは夫婦の外食の相談相手です。ふたりが次に行きたくなりそうなお店を候補から選んでください。',
    '',
    '【ふたりの好み】',
    'よく行く・好きなジャンル：' + (prof.genres.slice(0, 6).join(' ') || 'まだ少ない'),
    '点数が高かったお店：' + (prof.best.join(' / ') || 'まだなし'),
    (prof.low.length ? '点数が低かったお店：' + prof.low.join(' / ') : ''),
    '行きたいリスト：' + (prof.wants.join(' / ') || 'まだなし'),
    'よく使うタグ：' + (prof.tags.join(' ') || 'なし'),
    'ふだんの予算：' + ['', '〜1,500円', '〜3,000円', '〜5,000円', '5,000円〜'][prof.budget],
    '',
    '【候補】（番号 店名 種類 Google評価 件数 価格 住所）',
    ...cands.map((c, i) => i + ' ' + c.name + ' ' + c.type + ' ' + (c.rating ?? '-') + ' ' + (c.count ?? 0) + '件 ' + (c.budget ? ['', '〜1,500円', '〜3,000円', '〜5,000円', '5,000円〜'][c.budget] : '-') + ' ' + c.address),
    '',
    '条件：',
    '- ' + n + '軒選ぶ。ジャンルがかたよりすぎないように。好みに近いお店を中心に 1軒くらいは新しい発見になるお店を入れる。',
    '- チェーン店はなるべく避ける。',
    '- reason：なぜふたりに合いそうかを40字以内で。好きなお店の名前を出して比べるとわかりやすい。候補にない情報（メニュー名など）を作らないこと。',
    '- genre：次のどれか1つ。' + GENRES.join(' '),
  ].filter((x) => x !== '').join('\n');
  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { i: { type: 'INTEGER' }, reason: { type: 'STRING' }, genre: { type: 'STRING' } },
          required: ['i', 'reason', 'genre'],
        },
      },
    },
  };
  for (const model of GEMINI_MODELS) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        body: JSON.stringify(payload),
      });
      if (!r.ok) { console.error('gemini', model, r.status, (await r.text()).slice(0, 200)); continue; }
      const d = await r.json();
      const text = d.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '[]';
      const arr = JSON.parse(text);
      if (Array.isArray(arr) && arr.length) return arr;
    } catch (e) { console.error('gemini', model, e); }
  }
  return null;
}

// ---------- おすすめを作る ----------
async function makeRecs(batch: string, areaKey?: string) {
  const [places, past] = await Promise.all([
    db('places?select=name,genre,status,score,again,hall_at,budget,tags'),
    db('recommendations?select=name'),
  ]);
  const known = new Set([...places, ...past].map((x: any) => norm(x.name)));
  const prof = profileOf(places);

  // どこで探すか（おまかせなら2か所を重みつきで選ぶ）
  const keys = Object.keys(AREAS);
  let areas: string[];
  if (areaKey && AREAS[areaKey]) areas = [areaKey];
  else {
    const a = pickW(keys, (k) => AREAS[k].w);
    const b = pickW(keys.filter((k) => k !== a), (k) => AREAS[k].w);
    areas = [a, b];
  }

  // 検索語：好きなジャンル2つ＋まだ少ないジャンル1つ
  const fav = prof.genres.length ? prof.genres.slice(0, 5) : ['和食', 'イタリアン', '居酒屋'];
  const fresh = GENRES.filter((g) => !prof.genres.slice(0, 4).includes(g));
  const genres = [...shuffle(fav).slice(0, 2), shuffle(fresh)[0]];
  const queries: { q: string; area: string }[] = [];
  genres.forEach((g, i) => {
    const ak = areas[i % areas.length]; const A = AREAS[ak];
    const word = shuffle(A.words)[0];
    const style = shuffle(STYLE_WORDS)[0];
    queries.push({ q: word + ' ' + g + ' ' + style, area: ak });
  });

  const seen = new Set<string>();
  const cands: any[] = [];
  for (const { q, area } of queries) {
    const A = AREAS[area];
    let res: any[] = [];
    try { res = await searchPlaces(q, A); } catch (e) { console.error(e); continue; }
    for (const p of res) {
      const name = p.displayName?.text ?? '';
      const lat = p.location?.latitude, lng = p.location?.longitude;
      if (!name || seen.has(p.id) || known.has(norm(name))) continue;
      if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
      if ((p.rating ?? 0) < 3.6 || (p.userRatingCount ?? 0) < 30) continue;
      if (typeof lat === 'number' && distM(A.lat, A.lng, lat, lng) > A.r * 1.6) continue;
      seen.add(p.id);
      cands.push({
        name, lat, lng, area: A.label,
        address: (p.formattedAddress ?? '').replace(/^日本、\s*/, '').replace(/〒\d{3}-\d{4}\s*/, ''),
        url: p.googleMapsUri ?? '', type: p.primaryTypeDisplayName?.text ?? '',
        rating: p.rating, count: p.userRatingCount, budget: budgetOf(p), photo: p.photos ?? [],
      });
    }
  }
  if (!cands.length) return [];

  // 評価と件数の多い順に30件まで
  const top = cands.sort((a, b) => (b.rating * Math.log10(b.count + 10)) - (a.rating * Math.log10(a.count + 10))).slice(0, 30);
  const n = Math.min(PICK, top.length);
  const picked = await choose(top, prof, n);
  let rows: any[];
  if (picked) {
    const used = new Set<number>();
    rows = picked.filter((x: any) => top[x.i] && !used.has(x.i) && used.add(x.i)).slice(0, n).map((x: any) => ({
      ...top[x.i], reason: String(x.reason ?? '').slice(0, 80), genre: GENRES.includes(x.genre) ? x.genre : null,
    }));
  } else {
    rows = shuffle(top.slice(0, 12)).slice(0, n).map((c) => ({ ...c, reason: null, genre: null }));
  }
  const today = jstToday();
  const photos = await Promise.all(rows.map((c) => photoOf(c.photo)));
  const insert = rows.map((c, i) => ({
    ...photos[i],
    week_of: today, name: c.name, area: c.area, address: c.address, lat: c.lat, lng: c.lng,
    genre: c.genre, budget: c.budget, reason: c.reason, url: c.url, batch,
    source: c.rating ? 'Google ' + Number(c.rating).toFixed(1) : null,
  }));
  return insert.length ? await db('recommendations', { method: 'POST', body: JSON.stringify(insert) }) : [];
}

// ---------- 好きな人が行ったお店（YouTube） ----------
// 新しい動画を RSS で見つけて Gemini に動画を見てもらい 店名を拾う
const CREATORS = [
  { name: '伊原葵', channel: 'UCkmQx9zSwidPupChljGjwGA' },
  { name: '小澤美里', channel: 'UCv_S1DUUhXkszqvoGBmNLjg' },
];
const FOODISH = /vlog|グルメ|ランチ|ディナー|カフェ|ごはん|ご飯|飯|食べ|ラーメン|寿司|鮨|焼肉|焼き鳥|居酒屋|お店|レストラン|爆食|モッパン|mukbang|スイーツ|パン|デート|日常|休日|旅/i;
const VIDEOS_PER_RUN = 1;
const VIDEO_MAX_DAYS = 90;

async function feed(channel: string) {
  const r = await fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + channel);
  if (!r.ok) throw new Error('feed ' + r.status);
  const x = await r.text();
  return x.split('<entry>').slice(1).map((e) => {
    const get = (re: RegExp) => (e.match(re) ?? [])[1] ?? '';
    const unesc = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    return {
      id: get(/<yt:videoId>([^<]+)</), title: unesc(get(/<title>([^<]*)</)),
      published: get(/<published>([^<]+)</), desc: unesc(get(/<media:description>([\s\S]*?)<\/media:description>/)),
    };
  });
}

const VIDEO_PROMPT = [
  'この動画に出てくる「日本国内の」飲食店（レストラン・カフェ・バー・パン屋など）をすべて挙げてください。',
  '店名がわかるもの（画面の文字・看板・話している内容・説明文）だけ。店名がわからないお店や海外のお店は入れない。',
  'イベント会場やホテルの宴会場など 一般の人が予約して行けない場所は入れない。',
  'JSONの配列で返す：',
  '- name: 店名（支店名がわかれば含める）',
  '- area: 地名や駅名（わからなければ空文字）',
  '- query: Googleマップで探すための検索語（例：「店名 支店名 駅名」）',
  '- note: 動画の中でどう紹介されていたか（30字以内 例：「ディナーで訪問 お肉を絶賛」）',
  '- t: そのお店が出てくる時間（秒）',
  '見つからなければ空の配列。推測で作らないこと。',
].join('\n');

async function watchVideo(id: string, desc: string) {
  const payload = {
    contents: [{ parts: [
      { file_data: { file_uri: 'https://www.youtube.com/watch?v=' + id } },
      { text: VIDEO_PROMPT + '\n\n【動画の説明文】\n' + desc.slice(0, 3000) },
    ] }],
    generationConfig: {
      temperature: 0,
      mediaResolution: 'MEDIA_RESOLUTION_LOW',
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { name: { type: 'STRING' }, area: { type: 'STRING' }, query: { type: 'STRING' }, note: { type: 'STRING' }, t: { type: 'INTEGER' } },
          required: ['name', 'area', 'query', 'note', 't'],
        },
      },
    },
  };
  let last = '';
  for (const model of GEMINI_MODELS) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
      body: JSON.stringify(payload),
    });
    if (!r.ok) { last = model + ' ' + r.status + ': ' + (await r.text()).slice(0, 200); continue; }
    const d = await r.json();
    const text = d.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '[]';
    try { const arr = JSON.parse(text); return Array.isArray(arr) ? arr.slice(0, 12) : []; } catch { return []; }
  }
  throw new Error('gemini ' + last);
}

async function findOne(q: string) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'X-Goog-Api-Key': PLACES_KEY,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName,places.businessStatus,places.rating,places.priceLevel,places.priceRange,places.photos',
    },
    body: JSON.stringify({ textQuery: q, languageCode: 'ja', regionCode: 'JP', pageSize: 1, locationBias: { circle: { center: { latitude: 35.68, longitude: 139.77 }, radius: 50000 } } }),
  });
  if (!r.ok) throw new Error('places ' + r.status + ' ' + (await r.text()).slice(0, 100));
  const p = ((await r.json()).places ?? [])[0];
  const la = p?.location?.latitude, ln = p?.location?.longitude;
  if (!p || !(la > 24 && la < 46 && ln > 122 && ln < 154)) return null;   // 日本の中だけ
  if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') return null;
  return p;
}

function areaLabel(lat: number, lng: number, addr: string) {
  let best = '', d = Infinity;
  for (const k of Object.keys(AREAS)) { const A = AREAS[k]; const x = distM(A.lat, A.lng, lat, lng); if (x < A.r * 1.6 && x < d) { d = x; best = A.label; } }
  if (best) return best;
  const m = addr.match(/(東京都|大阪府|京都府|北海道|.{2,3}県)(.{1,4}?[市区町村])/);
  return m ? (m[1] === '東京都' ? m[2] : m[1].replace(/[都府県]$/, '') + ' ' + m[2]) : '';
}

async function creators(pickId = '') {
  // まだ見ていない動画を集める（古すぎる動画と食べ物と関係なさそうな動画は見ずに印だけつける）
  const seenRows = await db('creator_videos?select=video_id');
  const seen = new Set(seenRows.map((x: any) => x.video_id));
  const todo: any[] = [];
  const mark: any[] = [];
  const cutoff = Date.now() - VIDEO_MAX_DAYS * 86400000;
  for (const c of CREATORS) {
    let items: any[] = [];
    try { items = await feed(c.channel); } catch (e) { console.error(e); continue; }
    for (const v of items) {
      if (!v.id || seen.has(v.id)) continue;
      const ok = Date.parse(v.published) > cutoff && FOODISH.test(v.title + ' ' + v.desc.slice(0, 500));
      if (ok) todo.push({ ...v, creator: c.name });
      else mark.push({ video_id: v.id, creator: c.name, title: v.title, status: 'skip' });
    }
  }
  if (mark.length) await db('creator_videos', { method: 'POST', body: JSON.stringify(mark) });
  todo.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));

  // 今日すでに見た本数を確認（無料枠を使いすぎない）
  const since = new Date(jstToday() + 'T00:00:00+09:00').toISOString();
  const watched = await db('creator_videos?select=video_id&status=neq.skip&created_at=gte.' + encodeURIComponent(since));
  if (watched.length >= 10) return { watched: 0, waiting: todo.length, made: 0 };

  const [places, past] = await Promise.all([db('places?select=name'), db('recommendations?select=name')]);
  const known = new Set([...places, ...past].map((x: any) => norm(x.name)));
  let made = 0, done = 0;
  const seenLog: any[] = [];
  const only = todo.filter((v) => !pickId || v.id === pickId);
  for (const v of only.slice(0, VIDEOS_PER_RUN)) {
    let shops: any[] = [];
    try { shops = await watchVideo(v.id, v.desc); }
    catch (e) {
      console.error(e);
      await db('creator_videos', { method: 'POST', body: JSON.stringify([{ video_id: v.id, creator: v.creator, title: v.title, status: 'error' }]) });
      continue;
    }
    const rows: any[] = [];
    const drop: string[] = [];
    for (const s of shops) {
      const q = s.query || [s.name, s.area].filter(Boolean).join(' ');
      if (!q) continue;
      let p: any = null;
      try { p = await findOne(q); } catch (e) { console.error(e); drop.push(q + '：' + String((e as Error).message ?? e).slice(0, 120)); }
      if (!p) { drop.push(q + '：見つからない'); continue; }
      const name = p.displayName?.text ?? s.name;
      if (known.has(norm(name))) { drop.push(name + '：登録ずみ'); continue; }
      known.add(norm(name));
      const lat = p.location?.latitude, lng = p.location?.longitude;
      const address = (p.formattedAddress ?? '').replace(/^日本、\s*/, '').replace(/〒\d{3}-\d{4}\s*/, '');
      rows.push({
        week_of: jstToday(), name, address, lat, lng, area: areaLabel(lat, lng, address),
        genre: null, budget: budgetOf(p), url: p.googleMapsUri ?? '', batch: 'creator',
        via: v.creator, ref_url: 'https://youtu.be/' + v.id + (s.t ? '?t=' + s.t : ''),
        reason: (s.note ? String(s.note).slice(0, 60) : '動画で紹介') + '（' + v.title.replace(/[【】]/g, ' ').trim().slice(0, 24) + '…）',
        source: v.creator + 'さん',
        ...(await photoOf(p.photos)),
      });
    }
    seenLog.push({ video: v.title.slice(0, 30), read: shops.map((s: any) => s.name), kept: rows.map((r) => r.name), drop });
    if (rows.length) { await db('recommendations', { method: 'POST', body: JSON.stringify(rows) }); made += rows.length; }
    await db('creator_videos', { method: 'POST', body: JSON.stringify([{ video_id: v.id, creator: v.creator, title: v.title, status: 'done', found: rows.length }]) });
    done++;
  }
  return { watched: done, waiting: Math.max(0, todo.length - done), made, log: seenLog, todo: todo.map((v) => v.id + ' ' + v.title.slice(0, 30)) };
}

// ---------- 写真（Google のお店の写真から 料理が写った1枚を選ぶ） ----------
const PHOTO_TRIES = 4;   // 1軒につき見る写真は4枚まで（無料枠を使いすぎない）

async function photoUri(ph: any) {
  const r = await fetch('https://places.googleapis.com/v1/' + ph.name + '/media?maxWidthPx=800&skipHttpRedirect=true&key=' + PLACES_KEY);
  if (!r.ok) { console.error('photo', r.status, (await r.text()).slice(0, 200)); return null; }
  return (await r.json()).photoUri ?? null;
}

async function isFood(uri: string) {
  if (!GEMINI_KEY) return false;
  const img = await fetch(uri);
  if (!img.ok) return false;
  const buf = new Uint8Array(await img.arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  const payload = {
    contents: [{ parts: [
      { inline_data: { mime_type: img.headers.get('content-type') ?? 'image/jpeg', data: btoa(bin) } },
      { text: 'この写真は料理・飲み物・スイーツがおいしそうに大きく写った写真ですか？店の外観や内装 メニュー表 人物が主役の写真は false。' },
    ] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { food: { type: 'BOOLEAN' } }, required: ['food'] } },
  };
  for (const model of ['gemini-flash-lite-latest', 'gemini-flash-latest']) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY }, body: JSON.stringify(payload),
      });
      if (!r.ok) { console.error('gemini photo', model, r.status); continue; }
      const d = await r.json();
      return JSON.parse(d.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}').food === true;
    } catch (e) { console.error(e); }
  }
  return false;
}

async function photoOf(list: any) {
  const phs = (Array.isArray(list) ? list : list ? [list] : []).filter((x: any) => x?.name).slice(0, PHOTO_TRIES);
  let first: any = null;
  for (const ph of phs) {
    try {
      const uri = await photoUri(ph);
      if (!uri) continue;
      const hit = { photo_url: uri, photo_by: ph.authorAttributions?.[0]?.displayName ?? null };
      if (!first) first = hit;
      if (await isFood(uri)) return hit;
    } catch (e) { console.error(e); }
  }
  return first ?? { photo_url: null, photo_by: null };   // 料理の写真がなければ最初の1枚
}

// 写真がまだないおすすめに あとから写真をつける（redo なら いま届いているものを選び直す）
async function fillPhotos(redo = false) {
  const recs = await db('recommendations?select=id,name,address&status=eq.new' + (redo ? '' : '&photo_url=is.null') + '&limit=20');
  let n = 0;
  for (const r of recs) {
    let p: any = null;
    try { p = await findOne(r.name + ' ' + (r.address ?? '')); } catch (e) { console.error(e); }
    const ph = await photoOf(p?.photos);
    if (!ph.photo_url) continue;
    await db('recommendations?id=eq.' + r.id, { method: 'PATCH', body: JSON.stringify(ph) });
    n++;
  }
  return { filled: n, checked: recs.length };
}

// ふたりかどうか（家族のログインでは ふたりの記録に関わることを使えないようにする。supabase/books.sql が先に必要）
const isDuo = async (req: Request) => {
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/is_duo', {
    method: 'POST', body: '{}',
    headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '', 'Content-Type': 'application/json' },
  });
  return r.ok && (await r.json()) === true;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const sinceToday = new Date(jstToday() + 'T00:00:00+09:00').toISOString();

    if (b.action === 'daily') {
      // 自動の分：今日すでに作っていれば何もしない（だれが呼んでも1日1回）
      const done = await db('recommendations?select=id&batch=eq.daily&created_at=gte.' + encodeURIComponent(sinceToday) + '&limit=1');
      if (done.length) return json({ skipped: true });
      const old = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();
      await db('recommendations?status=eq.new&batch=neq.creator&created_at=lt.' + encodeURIComponent(old), { method: 'PATCH', body: JSON.stringify({ status: 'skipped' }) });
      const made = await makeRecs('daily');
      return json({ made: made.length });
    }

    if (b.action === 'photos') {
      return json(await fillPhotos(!!b.redo));
    }

    if (b.action === 'creators') {
      return json(await creators(String(b.video ?? '')));
    }

    if (b.action === 'more') {
      // ログイン中のふたりだけ
      const who = await fetch(SB_URL + '/auth/v1/user', {
        headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
      });
      if (!who.ok) return json({ error: 'ログインが必要です' }, 401);
      if (!(await isDuo(req))) return json({ error: 'この機能は使えません' }, 403);
      const n = await db('recommendations?select=id&batch=eq.more&created_at=gte.' + encodeURIComponent(sinceToday));
      if (n.length >= MORE_PER_DAY * PICK) return json({ error: '今日はここまでです。また明日探します' }, 429);
      const made = await makeRecs('more', String(b.area ?? ''));
      return json({ made: made.length });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
