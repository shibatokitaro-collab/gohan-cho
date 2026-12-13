// おみせ帖：お店さがし（店名検索・スクショ読み取り・SNS の投稿リンク読み取り）
// 鍵は Supabase の Secrets に保管：GOOGLE_PLACES_KEY / GEMINI_API_KEY
// ログイン中のふたりだけが使える（関数の中でログインを確認する）

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const PLACES_KEY = Deno.env.get('GOOGLE_PLACES_KEY') ?? '';
const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

async function searchPlaces(q: string, lat?: number, lng?: number) {
  if (!PLACES_KEY) throw new Error('GOOGLE_PLACES_KEY が未設定です');
  const body: Record<string, unknown> = { textQuery: q, languageCode: 'ja', regionCode: 'JP', pageSize: 8 };
  if (typeof lat === 'number' && typeof lng === 'number') {
    body.locationBias = { circle: { center: { latitude: lat, longitude: lng }, radius: 30000 } };
  }
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': PLACES_KEY,
      // 受け取る項目をしぼる（料金区分を抑えるため営業時間などは取らない）
      'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName',
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('places ' + r.status + ': ' + (await r.text()).slice(0, 300));
  const d = await r.json();
  return (d.places ?? []).map((p: any) => ({
    id: p.id,
    name: p.displayName?.text ?? '',
    address: (p.formattedAddress ?? '').replace(/^日本、\s*/, '').replace(/〒\d{3}-\d{4}\s*/, ''),
    lat: p.location?.latitude, lng: p.location?.longitude,
    gmaps_url: p.googleMapsUri ?? '',
    type: p.primaryTypeDisplayName?.text ?? '',
  }));
}

const PROMPT = [
  'これはInstagramやX（旧Twitter）などのスクリーンショットです。',
  '紹介されている飲食店を見つけて、Googleマップで検索するための情報をJSONで返してください。',
  '- name: 店名（支店名があれば含める。わからなければ空文字）',
  '- area: 地名・駅名・住所など場所の手がかり（なければ空文字）',
  '- address: 書かれている住所そのもの（番地やビル名・階まで。書かれていなければ空文字。推測しない）',
  '- query: Googleマップでそのお店を探すための検索語（例：「店名 支店名 駅名」）',
  '- by: 投稿した人の名前（アカウント名やチャンネル名。本名やよく知られた名前がわかればそちら。わからなければ空文字）',
  '複数のお店があれば、目立つ順に最大3件。飲食店が見当たらなければ空の配列。',
  '画像にない情報を推測で作らないこと。',
].join('\n');

// 投稿者はお店の公式とは限らない（食べ歩きの人・友だち・インフルエンサーなど）
const HINTS = [
  '投稿したのはお店の公式アカウントとは限りません。食べ歩きをしている個人の投稿のことが多いです。',
  'お店の手がかりは次のようなところにあります：本文の店名、「📍」「場所：」「店舗：」のあとの文字、位置情報タグ、',
  'お店のアカウントへのメンション（@〜）、ハッシュタグ（#店名 #駅名グルメ など）、写真に写った看板・メニュー・お箸袋・レシート。',
  '投稿者の名前（by）とお店の名前（name）を取り違えないこと。投稿者がお店でないなら、by は投稿者、name はお店。',
].join('\n');

const POST_PROMPT = [
  'これはSNS（X・TikTok など）の投稿の本文です（写真が付いていることもあります）。',
  '紹介されている飲食店を見つけて、Googleマップで検索するための情報をJSONで返してください。',
  HINTS,
  '- name: 店名（支店名があれば含める。わからなければ空文字）',
  '- area: 地名・駅名・住所など場所の手がかり（なければ空文字）',
  '- address: 書かれている住所そのもの（番地やビル名・階まで。書かれていなければ空文字。推測しない）',
  '- query: Googleマップでそのお店を探すための検索語（例：「店名 支店名 駅名」）',
  '- by: 投稿した人の名前（わからなければ空文字）',
  '複数のお店があれば、目立つ順に最大3件。飲食店が見当たらなければ空の配列。',
  '投稿にない情報を推測で作らないこと。',
].join('\n');

function readScreenshot(image: string, mime: string) {
  return gemini([{ inline_data: { mime_type: mime, data: image } }, { text: PROMPT + '\n' + HINTS }]);
}

// 投稿のリンクから本文・投稿者・写真を読む（公式の埋め込み用の窓口だけを使う）
async function readPost(url: string) {
  const u = new URL(url);
  const h = u.hostname.replace(/^(www|mobile|m|vm|vt)\./, '');
  if (/^(x|twitter)\.com$/.test(h)) {
    const r = await fetch('https://publish.twitter.com/oembed?omit_script=1&lang=ja&url=' + encodeURIComponent(u.toString()));
    if (!r.ok) return null;
    const d = await r.json();
    const text = String(d.html ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
      .replace(/&mdash;/g, '—').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    return { text: text.trim(), by: String(d.author_name ?? ''), image: '' };
  }
  if (h === 'tiktok.com') {
    const r = await fetch('https://www.tiktok.com/oembed?url=' + encodeURIComponent(u.toString()));
    if (!r.ok) return null;
    const d = await r.json();
    return { text: String(d.title ?? ''), by: String(d.author_name ?? ''), image: String(d.thumbnail_url ?? '') };
  }
  return null; // インスタなどは中身を読めない（スクショで読む）
}

async function readPostWithAI(text: string, imageUrl: string) {
  const parts: unknown[] = [];
  if (imageUrl) {
    try {
      const r = await fetch(imageUrl);
      const type = r.headers.get('content-type') ?? '';
      if (r.ok && type.startsWith('image/')) {
        const buf = new Uint8Array(await r.arrayBuffer());
        if (buf.length < 4000000) {
          let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          parts.push({ inline_data: { mime_type: type.split(';')[0], data: btoa(s) } });
        }
      }
    } catch { /* 写真なしで読む */ }
  }
  parts.push({ text: POST_PROMPT + '\n\n--- 投稿 ---\n' + text.slice(0, 4000) });
  return gemini(parts);
}

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const dec = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

// 食べログなどのページに入っている お店のデータ（店名・住所・緯度経度）を読む
function shopFromHtml(html: string) {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let d: any; try { d = JSON.parse(m[1]); } catch { continue; }
    const list = [d, ...(Array.isArray(d) ? d : []), ...(Array.isArray(d?.['@graph']) ? d['@graph'] : [])];
    const x = list.find((o) => o && /Restaurant|FoodEstablishment|CafeOrCoffeeShop|BarOrPub|Bakery/.test(String(o['@type'] ?? '')) && o.name);
    if (!x) continue;
    const a = x.address ?? {};
    const lat = Number(x.geo?.latitude), lng = Number(x.geo?.longitude);
    const addr = typeof a === 'string' ? a : [a.addressRegion, a.addressLocality, a.streetAddress].filter(Boolean).join('');
    return {
      name: dec(String(x.name)).slice(0, 80), address: dec(addr).slice(0, 120),
      lat: Number.isFinite(lat) ? lat : null, lng: Number.isFinite(lng) ? lng : null,
      type: dec(String(Array.isArray(x.servesCuisine) ? x.servesCuisine[0] ?? '' : x.servesCuisine ?? '')).slice(0, 30),
      gmaps_url: '',
    };
  }
  return null;
}

const normName = (s: string) => String(s ?? '').toLowerCase().replace(/[\s　・\-()（）]/g, '');
const sameName = (a: string, b: string) => { const x = normName(a), y = normName(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

// 食べログを店名で検索して 名前が合うお店のページを読む
async function tabelogFind(name: string) {
  const r = await fetch('https://tabelog.com/rstLst/?sw=' + encodeURIComponent(name.slice(0, 60)), { headers: { 'user-agent': UA, 'accept-language': 'ja' } });
  if (!r.ok) return null;
  const html = await r.text();
  const links = [...new Set([...html.matchAll(/https:\/\/(?:s\.)?tabelog\.com\/[a-z]+\/A\d{4}\/A\d{6}\/\d{8}\//g)].map((m) => m[0]))].slice(0, 2);
  for (const url of links) {
    const p = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ja' } });
    if (!p.ok) continue;
    const shop = shopFromHtml((await p.text()).slice(0, 1500000));
    if (shop && shop.lat != null && sameName(shop.name, name)) return { ...shop, url: url.replace('//s.tabelog', '//tabelog'), from: 'tabelog' };
  }
  return null;
}

// Google にまだ無いお店（オープンしたばかり など）：食べログで探す → だめなら 読み取った住所の場所に置く
async function notOnGoogle(f: any, places: any[]) {
  const name = String(f?.name ?? '').trim();
  if (!name || places.some((p) => sameName(p.name, name))) return null;
  try { const t = await tabelogFind(name); if (t) return t; } catch { /* 次へ */ }
  const addr = String(f?.address ?? '').trim();
  if (!addr) return null;
  try {
    const spot = (await searchPlaces(addr.replace(/\s*\d+\s*(F|階)\s*$/i, '')))[0];
    if (!spot || spot.lat == null) return null;
    return { name: name.slice(0, 80), address: addr.slice(0, 120), lat: spot.lat, lng: spot.lng, type: '', gmaps_url: '', from: 'address' };
  } catch { return null; }
}

async function gemini(parts: unknown[]) {
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY が未設定です');
  const payload = {
    contents: [{ parts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { name: { type: 'STRING' }, area: { type: 'STRING' }, address: { type: 'STRING' }, query: { type: 'STRING' }, by: { type: 'STRING' } },
          required: ['name', 'area', 'query', 'by'],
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
    if (!r.ok) { last = 'gemini ' + model + ' ' + r.status + ': ' + (await r.text()).slice(0, 300); continue; }
    const d = await r.json();
    const text = d.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '[]';
    try {
      const arr = JSON.parse(text);
      return (Array.isArray(arr) ? arr : []).filter((x: any) => x && (x.name || x.query)).slice(0, 3);
    } catch { return []; }
  }
  throw new Error(last || 'gemini failed');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  // ログイン中のユーザーか確認（ふたり以外は使えない）
  const who = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', {
    headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
  });
  if (!who.ok) return json({ error: 'ログインが必要です' }, 401);
  try {
    const b = await req.json();
    if (b.action === 'search') {
      const q = String(b.q ?? '').trim().slice(0, 120);
      if (!q) return json({ places: [] });
      const places = await searchPlaces(q, b.lat, b.lng);
      // 店名で探して Google に無ければ 食べログでも探す（「ラーメン 新宿」のような探し方では名前が合わないので出ない）
      return json({ places, alt: b.deep === false ? null : await notOnGoogle({ name: q }, places) });
    }
    if (b.action === 'peek') {
      // 共有されたリンクを開いて 行き先と題名だけ読む（決まったサイトだけ）
      const u = new URL(String(b.url ?? ''));
      const ok = /(^|\.)(goo\.gl|google\.[a-z.]+|tabelog\.com|hotpepper\.jp|retty\.me|ikyu\.com|hitosara\.com|gnavi\.co\.jp)$/.test(u.hostname);
      if (!ok || u.protocol !== 'https:') return json({ error: 'このリンクは読めません' }, 400);
      const r = await fetch(u.toString(), { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', 'accept-language': 'ja' } });
      const html = (await r.text()).slice(0, 1500000);
      const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i);
      const tt = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const place = shopFromHtml(html);
      return json({ final: r.url, title: dec((og?.[1] ?? tt?.[1] ?? '').slice(0, 200)), place });
    }
    if (b.action === 'post') {
      // SNS の投稿リンク（＋共有のときに一緒に来た文字）から お店を探す
      let post: { text: string; by: string; image: string } | null = null;
      try { post = b.url ? await readPost(String(b.url)) : null; } catch { post = null; }
      const text = [String(b.text ?? '').slice(0, 2000), post?.text ?? ''].filter(Boolean).join('\n');
      if (!text.trim()) return json({ unreadable: true, found: [], places: [] });
      const found = await readPostWithAI(text, post?.image ?? '');
      if (post?.by) found.forEach((x: any) => { if (!x.by) x.by = post!.by; });
      if (!found.length) return json({ found: [], places: [], by: post?.by ?? '' });
      const first = found[0];
      const places = await searchPlaces(first.query || [first.name, first.area].filter(Boolean).join(' '), b.lat, b.lng);
      return json({ found, places, alt: await notOnGoogle(first, places) });
    }
    if (b.action === 'screenshot') {
      const image = String(b.image ?? '');
      if (!image || image.length > 6000000) return json({ error: '画像が大きすぎるか空です' }, 400);
      const found = await readScreenshot(image, String(b.mime ?? 'image/jpeg'));
      if (!found.length) return json({ found: [], places: [] });
      const first = found[0];
      const q = first.query || [first.name, first.area].filter(Boolean).join(' ');
      const places = await searchPlaces(q, b.lat, b.lng);
      return json({ found, places, alt: await notOnGoogle(first, places) });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
