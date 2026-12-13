// ごはん帖：お店さがし（店名検索・スクショ読み取り）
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
  '- query: Googleマップでそのお店を探すための検索語（例：「店名 支店名 駅名」）',
  '- by: 投稿した人の名前（アカウント名やチャンネル名。本名やよく知られた名前がわかればそちら。わからなければ空文字）',
  '複数のお店があれば、目立つ順に最大3件。飲食店が見当たらなければ空の配列。',
  '画像にない情報を推測で作らないこと。',
].join('\n');

async function readScreenshot(image: string, mime: string) {
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY が未設定です');
  const payload = {
    contents: [{ parts: [{ inline_data: { mime_type: mime, data: image } }, { text: PROMPT }] }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { name: { type: 'STRING' }, area: { type: 'STRING' }, query: { type: 'STRING' }, by: { type: 'STRING' } },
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
      return json({ places: await searchPlaces(q, b.lat, b.lng) });
    }
    if (b.action === 'peek') {
      // 共有されたリンクを開いて 行き先と題名だけ読む（決まったサイトだけ）
      const u = new URL(String(b.url ?? ''));
      const ok = /(^|\.)(goo\.gl|google\.[a-z.]+|tabelog\.com|hotpepper\.jp|retty\.me|ikyu\.com|hitosara\.com|gnavi\.co\.jp)$/.test(u.hostname);
      if (!ok || u.protocol !== 'https:') return json({ error: 'このリンクは読めません' }, 400);
      const r = await fetch(u.toString(), { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', 'accept-language': 'ja' } });
      const html = (await r.text()).slice(0, 200000);
      const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i);
      const tt = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const dec = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
      return json({ final: r.url, title: dec((og?.[1] ?? tt?.[1] ?? '').slice(0, 200)) });
    }
    if (b.action === 'screenshot') {
      const image = String(b.image ?? '');
      if (!image || image.length > 6000000) return json({ error: '画像が大きすぎるか空です' }, 400);
      const found = await readScreenshot(image, String(b.mime ?? 'image/jpeg'));
      if (!found.length) return json({ found: [], places: [] });
      const first = found[0];
      const q = first.query || [first.name, first.area].filter(Boolean).join(' ');
      const places = await searchPlaces(q, b.lat, b.lng);
      return json({ found, places });
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
