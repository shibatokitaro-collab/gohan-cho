// ごはん帖：おすすめを探す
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
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName,places.businessStatus,places.rating,places.userRatingCount,places.priceLevel,places.priceRange',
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
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName,places.businessStatus,places.rating,places.userRatingCount,places.priceLevel,places.priceRange',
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
        rating: p.rating, count: p.userRatingCount, budget: budgetOf(p),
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
  const insert = rows.map((c) => ({
    week_of: today, name: c.name, area: c.area, address: c.address, lat: c.lat, lng: c.lng,
    genre: c.genre, budget: c.budget, reason: c.reason, url: c.url, batch,
    source: c.rating ? 'Google ' + Number(c.rating).toFixed(1) : null,
  }));
  return insert.length ? await db('recommendations', { method: 'POST', body: JSON.stringify(insert) }) : [];
}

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
      await db('recommendations?status=eq.new&created_at=lt.' + encodeURIComponent(old), { method: 'PATCH', body: JSON.stringify({ status: 'skipped' }) });
      const made = await makeRecs('daily');
      return json({ made: made.length });
    }

    if (b.action === 'more') {
      // ログイン中のふたりだけ
      const who = await fetch(SB_URL + '/auth/v1/user', {
        headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
      });
      if (!who.ok) return json({ error: 'ログインが必要です' }, 401);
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
