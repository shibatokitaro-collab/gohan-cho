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

// 外への問い合わせは かならず時間切れを付ける。返事が来ないまま待ち続けると 関数ごと 150秒で強制終了される
// （2026-12-28：料理の写真が入らなかった原因）。AI の読み取りだけ少し長め
const fetch = (url: string, init: RequestInit = {}) =>
  globalThis.fetch(url, { signal: AbortSignal.timeout(url.includes('generativelanguage') ? 25000 : 10000), ...init });
// 記録や画面に出すエラーから 鍵を消す
const errOf = (e: unknown) => String((e as Error)?.message ?? e).replace(/key=[^&\s)"']+/gi, 'key=…').slice(0, 120);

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

const UA = 'Mozilla/5.0 (compatible)';   // iPhone を名乗ると 食べログの検索が 404 になる（2026-12 に確認）
const dec = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

// 曜日ごとの営業時間 → 「火〜日 17:00–23:00」のような短いメモ（曜日は 0=日 … 6=土）
const WD = ['日', '月', '火', '水', '木', '金', '土'];
function hoursMemo(byDay: Record<number, string>) {
  const groups = new Map<string, number[]>();
  for (const d of [1, 2, 3, 4, 5, 6, 0]) if (byDay[d]) groups.set(byDay[d], [...(groups.get(byDay[d]) ?? []), d]);
  return [...groups].map(([h, ds]) => (groups.size === 1 && ds.length === 7 ? '' : ds.map((d) => WD[d]).join('') + ' ') + h).join(' / ').slice(0, 120);
}

// 食べログの「営業時間・定休日」の文章を読む：[月] 定休日 [火・水] 17:00 - 23:00 [月～金] … など
function tabelogHours(text: string) {
  const t = text.replace(/<[^>]+>/g, '\n').replace(/（L\.O\.[^）]*）|\(L\.O\.[^)]*\)/g, '').replace(/[ 　]+/g, ' ');
  const closed = new Set<number>(), byDay: Record<number, string> = {};
  for (const blk of t.split(/(?=\[[^\]]+\])/)) {
    const head = blk.match(/^\[([^\]]+)\]/); if (!head) continue;
    const h = head[1]; if (/祝/.test(h) && !/[月火水木金土日]/.test(h.replace(/祝.*/, ''))) continue;
    const days = new Set<number>();
    const rng = h.match(/([月火水木金土日])\s*[～〜~\-ー]\s*([月火水木金土日])/);
    if (rng) { let i = WD.indexOf(rng[1]); const j = WD.indexOf(rng[2]); for (let k = 0; k < 7; k++) { days.add(i); if (i === j) break; i = (i + 1) % 7; } }
    for (const ch of h.replace(/祝.*/, '')) if (WD.includes(ch)) days.add(WD.indexOf(ch));
    const body = blk.slice(head[0].length).trim();
    const times = [...body.matchAll(/(\d{1,2}:\d{2})\s*[-－～〜~]\s*(翌?\d{1,2}:\d{2})/g)].map((m) => m[1] + '–' + m[2]);
    for (const d of days) {
      if (/定休日/.test(body) && !times.length) closed.add(d);
      else if (times.length) byDay[d] = times.join(', ');
    }
  }
  // 「■ 定休日 水曜日」のような書き方
  const mc = t.match(/定休日\s*\n?\s*([^\n\[]{1,40})/);
  if (mc) for (const m of mc[1].matchAll(/(第\s*\d\s*)?([月火水木金土日])曜/g)) if (!m[1]) closed.add(WD.indexOf(m[2]));   // 「第3火曜」は毎週ではないので入れない
  for (const d of closed) delete byDay[d];
  if (!closed.size && !Object.keys(byDay).length) return null;
  return { closed_days: [...closed].sort(), hours: hoursMemo(byDay) };
}

// 食べログなどのページに入っている お店のデータ（店名・住所・緯度経度・定休日）を読む
function shopFromHtml(html: string) {
  let shop: any = null, faq = '';
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let d: any; try { d = JSON.parse(m[1]); } catch { continue; }
    const list = [d, ...(Array.isArray(d) ? d : []), ...(Array.isArray(d?.['@graph']) ? d['@graph'] : [])];
    for (const o of list) for (const q of (o?.mainEntity && Array.isArray(o.mainEntity) ? o.mainEntity : [])) {
      if (/営業時間|定休日/.test(String(q?.name ?? ''))) faq = String(q?.acceptedAnswer?.text ?? '');
    }
    const x = list.find((o) => o && /Restaurant|FoodEstablishment|CafeOrCoffeeShop|BarOrPub|Bakery/.test(String(o['@type'] ?? '')) && o.name);
    if (!x || shop) continue;
    const a = x.address ?? {};
    const lat = Number(x.geo?.latitude), lng = Number(x.geo?.longitude);
    const addr = typeof a === 'string' ? a : [a.addressRegion, a.addressLocality, a.streetAddress].filter(Boolean).join('');
    shop = {
      name: dec(String(x.name)).slice(0, 80), address: dec(addr).slice(0, 120),
      lat: Number.isFinite(lat) ? lat : null, lng: Number.isFinite(lng) ? lng : null,
      type: dec(String(Array.isArray(x.servesCuisine) ? x.servesCuisine[0] ?? '' : x.servesCuisine ?? '')).slice(0, 30),
      gmaps_url: '',
      score: Number(x.aggregateRating?.ratingValue) || null,
    };
  }
  if (shop && faq) { const oh = tabelogHours(faq); if (oh) Object.assign(shop, oh); }
  if (shop) {
    // 予約可否：「予約可」「予約不可」「完全予約制」
    const i = html.indexOf('予約可否');
    const t = i < 0 ? '' : html.slice(i + 4, i + 600).replace(/<[^>]+>/g, ' ');
    const m = t.match(/完全予約制|予約不可|予約可/);
    if (m) { shop.reserve = m[0]; shop.reservation = m[0] === '完全予約制' ? 'required' : m[0] === '予約不可' ? 'none' : 'recommended'; }
  }
  return shop;
}

// 2点のあいだ（メートル）
const dist = (a: number, b: number, c: number, d: number) => {
  const R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const tabelogPage = async (url: string) => {
  const p = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ja' } });
  return p.ok ? shopFromHtml((await p.text()).slice(0, 1500000)) : null;
};

// Google のお店1軒の 定休日と営業時間（選んだお店だけ取る：検索のたびには取らない）
async function googleHours(id: string) {
  if (!/^[\w-]{10,}$/.test(id)) return null;
  const r = await fetch('https://places.googleapis.com/v1/places/' + id + '?languageCode=ja', {
    headers: { 'X-Goog-Api-Key': PLACES_KEY, 'X-Goog-FieldMask': 'regularOpeningHours' },
  });
  if (!r.ok) return null;
  const periods = (await r.json()).regularOpeningHours?.periods;
  if (!Array.isArray(periods) || !periods.length) return null;
  if (periods.length === 1 && !periods[0].close) return { closed_days: [], hours: '24時間' };
  const hm = (p: any) => (p.hour ?? 0) + ':' + String(p.minute ?? 0).padStart(2, '0');
  const byDay: Record<number, string> = {};
  for (const p of periods) {
    const d = p.open?.day; if (typeof d !== 'number') continue;
    const s = hm(p.open) + '–' + (p.close ? hm(p.close) : '');
    byDay[d] = byDay[d] ? byDay[d] + ', ' + s : s;
  }
  return { closed_days: [0, 1, 2, 3, 4, 5, 6].filter((d) => !byDay[d]), hours: hoursMemo(byDay) };
}

const normName = (s: string) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFKC').toLowerCase().replace(/[\s・･\-‐–—－()「」『』【】''’".,、。&＆!?]/g, '');
const sameName = (a: string, b: string) => { const x = normName(a), y = normName(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
// 名前が少し違っても（丸の内店／東京丸の内店 など）、120m 以内で 2文字ずつの重なりが6割以上なら同じお店
const alike = (a: string, b: string) => {
  const two = (s: string) => { const n = normName(s); return new Set([...n].slice(1).map((c, i) => [...n][i] + c)); };
  const x = two(a), y = two(b), hit = [...x].filter((g) => y.has(g)).length;
  return Math.min(x.size, y.size) > 1 && hit / Math.min(x.size, y.size) >= 0.6;
};

// 食べログを店名で検索して 名前が合うお店のページを読む
async function tabelogFind(name: string, lat?: number, lng?: number) {
  const near = typeof lat === 'number' && typeof lng === 'number';
  // 全角スペースだと食べログが「見つからない」を返すので半角にそろえる。だめなら空白なしでもう一度
  const clean = name.replace(/[\s　]+/g, ' ').trim().slice(0, 60);
  let links: string[] = [], read = false;
  for (const q of [...new Set([clean, clean.replace(/ /g, '')])]) {
    const r = await fetch('https://tabelog.com/rstLst/?sw=' + encodeURIComponent(q), { headers: { 'user-agent': UA, 'accept-language': 'ja' } });
    if (!r.ok) { console.error('tabelog search', r.status); continue; }
    read = true;
    const html = await r.text();
    // 場所が分かっているときは チェーン店の別の店舗をよけるため 少し多めに見る
    links = [...new Set([...html.matchAll(/https:\/\/(?:s\.)?tabelog\.com\/[a-z]+\/A\d{4}\/A\d{6}\/\d{8}\//g)].map((m) => m[0]))].slice(0, near ? 4 : 2);
    if (links.length) break;
  }
  if (!read) throw new Error('食べログを読めない');   // 「見つからない」とは区別する
  for (const url of links) {
    const shop = await tabelogPage(url);
    if (!shop || shop.lat == null || !sameName(shop.name, name)) continue;
    if (near && dist(lat!, lng!, shop.lat, shop.lng) > 600) continue;
    return { ...shop, url: url.replace('//s.tabelog', '//tabelog'), from: 'tabelog' };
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

// ---------- 料理の写真えらび ----------
// Gemini に写真を見せて 料理の写真の番号を聞く。料理がなければ -1、答えてもらえなければ null（理由は why に足す）
async function pickFood(name: string, imgs: { data: string; mime: string }[], why: string[]): Promise<number | null> {
  if (!GEMINI_KEY) { why.push('GEMINI_API_KEY が未設定'); return null; }
  const parts: unknown[] = [];
  imgs.forEach((g, k) => { parts.push({ text: '写真' + k }); parts.push({ inline_data: { mime_type: g.mime, data: g.data } }); });
  parts.push({ text: 'これは飲食店「' + name + '」の写真です。料理や食べ物が大きく おいしそうに写っている写真を1枚選び、その番号を答えてください。お店の外観・看板・店内・メニュー表・人がメインの写真は選ばないでください。料理の写真がなければ -1。' });
  // 軽いほうから使う（もう一方の無料枠は レシピの読み取りに残しておく）
  for (const model of [...GEMINI_MODELS].reverse()) {
    try {
      const g = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        signal: AbortSignal.timeout(18000),
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { index: { type: 'INTEGER' } }, required: ['index'] } } }),
      });
      if (!g.ok) { why.push(model + ' ' + g.status + ' ' + (await g.text()).replace(/\s+/g, ' ').slice(0, 160)); continue; }
      const d = await g.json();
      const k = JSON.parse(d.candidates?.[0]?.content?.parts?.map((x: any) => x.text ?? '').join('') || '{}').index;
      if (typeof k === 'number') return k >= 0 && k < imgs.length ? k : -1;
      why.push(model + ' 番号なし ' + (d.candidates?.[0]?.finishReason ?? ''));
    } catch (e) { why.push(model + ' ' + errOf(e)); }
  }
  return null;
}

// お店の Google の写真から 料理の1枚を選ぶ。5枚ずつ 2回まで見る（最初の数枚は外観のことが多い）
// food：true＝料理の写真 / false＝料理の写真がなかった / null＝AI が答えられなかった
async function foodPhoto(name: string, lat?: number, lng?: number) {
  const why: string[] = [];
  const here = typeof lat === 'number' && typeof lng === 'number';
  // 場所が分かっているときは そのまわり（約500m）だけから探す。「メキシコ」のような短い店名で 国の写真を拾わないため
  const body: Record<string, unknown> = { textQuery: name, languageCode: 'ja', regionCode: 'JP', pageSize: 5 };
  if (here) body.locationRestriction = { rectangle: { low: { latitude: lat - 0.005, longitude: lng - 0.006 }, high: { latitude: lat + 0.005, longitude: lng + 0.006 } } };
  const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': PLACES_KEY, 'X-Goog-FieldMask': 'places.displayName,places.location,places.photos' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('places ' + r.status + ' ' + (await r.text()).replace(/\s+/g, ' ').slice(0, 160));   // 混雑など：お店が無いのとは区別する
  const found = (await r.json()).places ?? [];
  const p = found.find((x: any) => sameName(x.displayName?.text ?? '', name))
    ?? (here ? found.find((x: any) => x.location && dist(lat, lng, x.location.latitude, x.location.longitude) < 120 && alike(x.displayName?.text ?? '', name)) : null);
  if (!p) return { why: '名前の合うお店がない：' + found.map((x: any) => x.displayName?.text).join(' / ').slice(0, 100) };
  if (!p.photos?.length) return { why: 'Google に写真がない' };
  const load = async (ph: any) => {
    try {
      const q = await fetch('https://places.googleapis.com/v1/' + ph.name + '/media?maxWidthPx=800&skipHttpRedirect=true&key=' + PLACES_KEY);
      if (!q.ok) { why.push('media ' + q.status); return null; }
      const u = (await q.json()).photoUri; if (!u) return null;
      const got = { url: u as string, by: (ph.authorAttributions?.[0]?.displayName ?? '') as string, data: '', mime: '' };
      const img = await fetch(u.replace(/=[^=\/]*$/, '') + '=w400');   // Gemini に見せる用は小さい版
      if (!img.ok) { why.push('image ' + img.status); return got; }
      const buf = new Uint8Array(await img.arrayBuffer());
      let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { ...got, data: btoa(bin), mime: img.headers.get('content-type') || 'image/jpeg' };
    } catch (e) { why.push('image ' + errOf(e)); return null; }
  };
  let first: { url: string; by: string } | null = null, none = false;
  for (const at of [0, 5]) {
    const got = (await Promise.all(p.photos.slice(at, at + 5).map(load))).filter((x: any) => x) as { url: string; by: string; data: string; mime: string }[];
    if (!got.length) break;
    first ??= got[0];
    const seen = got.filter((g) => g.data);
    const k = seen.length ? await pickFood(name, seen, why) : null;
    if (k == null) { none = false; break; }
    if (k >= 0) return { url: seen[k].url, by: seen[k].by, food: true };
    none = true;
  }
  if (why.length) console.error('photo', name, why.join(' | '));
  return first ? { url: first.url, by: first.by, food: none ? false : null, why: why.join(' | ') } : { error: why.join(' | ') || '写真を取れない' };
}

// ---------- 家族用のゲストリンク ----------
const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(SB_URL + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: SB_KEY, authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation' },
  });
  const t = await r.text();
  if (!r.ok) throw new Error('db ' + r.status + ' ' + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}
const GUEST_ADDS = 30, GUEST_SEARCHES = 150;   // 1日の上限（リンクが広まったときの歯止め）
const line = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);

// 料理の写真がまだのお店を うしろで少しずつ埋める（家族が一覧をひらいたとき）。写真のないお店・新しいお店から
let filling = false;
async function fillPhotos() {
  if (filling) return; filling = true;
  try {
    const rows = await db('places?select=id,name,lat,lng,photo_url&photo_food=is.null&order=photo_url.asc.nullsfirst,created_at.desc&limit=4');
    for (const p of rows) {
      let f: any;
      try { f = await foodPhoto(p.name, p.lat ?? undefined, p.lng ?? undefined); } catch (e) { console.error('fill', p.name, errOf(e)); continue; }
      console.log('fill', p.name, f.food ?? '-', f.why ?? f.error ?? '');
      if (f.error) continue;
      if (f.url && f.food == null) { if (!p.photo_url) await save(p.id, f); break; }   // AI が混んでいる：仮の1枚だけ入れて また今度
      await save(p.id, f.url ? f : { food: false });
    }
  } catch (e) { console.error('fill', errOf(e)); } finally { filling = false; }
}
const save = (id: string, f: any) => db('places?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ ...(f.url ? { photo_url: f.url, photo_by: f.by || null } : {}), photo_food: f.food ?? null }) });
// deno-lint-ignore no-explicit-any
const later = (job: Promise<unknown>) => (globalThis as any).EdgeRuntime?.waitUntil?.(job);

async function guest(b: any, req: Request): Promise<Response> {
  const key = String(b.key ?? '');
  const link = /^[0-9a-f]{64}$/.test(key) ? (await db('omise_guest?select=day,uses&token=eq.' + key))?.[0] : null;
  // 鍵がないとき：ログイン中の ふたりが 家族の画面を見ている
  const owner = !link && !key && await isDuo(req);
  if (!link && !owner) return json({ error: 'リンクが使えません' }, 403);

  if (b.action === 'guest-list') {
    // 渡すのは お店の情報と点数だけ。感想・メモ・行った日・行きたい度・自分たちの写真・タグは渡さない
    const rows = await db('places?select=id,name,lat,lng,address,genre,budget,hours,closed_days,reservation,gmaps_url,tabelog_url,tabelog_score,status,score,hall_at,photo_url,photo_by,guest_by&order=created_at.desc');
    later(fillPhotos());
    return json({ places: rows.map(({ hall_at, ...p }: any) => ({ ...p, hall: !!hall_at })) });
  }
  if (b.action === 'guest-search') {
    const q = line(b.q, 80); if (!q) return json({ places: [] });
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), uses = link?.day === today ? link.uses : 0;
    if (uses >= GUEST_SEARCHES) return json({ error: '今日はたくさん探したので、また明日お願いします' }, 429);
    if (link) await db('omise_guest?id=eq.1', { method: 'PATCH', body: JSON.stringify({ day: today, uses: uses + 1 }) });
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
    const places = await searchPlaces(q, num(b.lat), num(b.lng));
    const alt = places.length ? null : await notOnGoogle({ name: q }, places);
    return json({ places: alt ? [alt] : places });
  }
  if (b.action === 'guest-add') {
    const s = b.shop ?? {}, name = line(s.name, 80), by = line(b.by, 20);
    if (!name || !by || typeof s.lat !== 'number' || typeof s.lng !== 'number' || Math.abs(s.lat) > 90 || Math.abs(s.lng) > 180) return json({ error: 'お店と名前を入れてください' }, 400);
    const all = await db('places?select=id,name,lat,lng');
    const dup = all.find((p: any) => sameName(p.name, name) && p.lat != null && dist(p.lat, p.lng, s.lat, s.lng) < 200);
    if (dup) return json({ dup: true, id: dup.id });
    const since = new Date(Date.now() - 864e5).toISOString();
    if ((await db('places?select=id&guest_by=not.is.null&created_at=gte.' + since)).length >= GUEST_ADDS) return json({ error: '今日はたくさん追加されたので、また明日お願いします' }, 429);
    const hrs = s.id ? await googleHours(String(s.id)).catch(() => null) : null;
    const tb = /^https:\/\/tabelog\.com\/[a-z]+\/A\d{4}\/A\d{6}\/\d{8}\/$/.test(String(s.url ?? '')) ? String(s.url) : null;
    const row = (await db('places', { method: 'POST', body: JSON.stringify({
      name, address: line(s.address, 120) || null, lat: s.lat, lng: s.lng, genre: line(s.genre, 20) || null,
      gmaps_url: /^https:\/\/(maps|www)\.google\.(com|co\.jp)\//.test(String(s.gmaps_url ?? '')) ? String(s.gmaps_url).slice(0, 500) : null,
      url: tb, hours: hrs?.hours || null, closed_days: hrs?.closed_days ?? [],
      status: 'want', want_level: 2, memo: line(b.comment, 200) || null, guest_by: by,
    }) }))[0];
    // 写真は時間がかかるので 返事のあとに探す
    const job = foodPhoto(name, s.lat, s.lng).then((f: any) => f.url && save(row.id, f))
      .catch((e) => console.error('guest photo', name, errOf(e)));
    later(job);
    return json({ id: row.id });
  }
  if (b.action === 'guest-undo') {
    // 消せるのは ゲストが1時間以内に追加して まだ行っていないお店だけ
    const id = String(b.id ?? ''); if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: '消せませんでした' }, 400);
    if ((await db('visits?select=id&place_id=eq.' + id)).length) return json({ error: 'もう記録があるので消せません' }, 409);
    const gone = await db('places?id=eq.' + id + '&guest_by=not.is.null&status=eq.want&created_at=gte.' + new Date(Date.now() - 36e5).toISOString(), { method: 'DELETE' });
    return gone?.length ? json({ ok: true }) : json({ error: '消せませんでした' }, 409);
  }
  return json({ error: '使えない操作です' }, 400);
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
  // 家族用のゲストリンク：ログインの代わりに リンクの鍵を確かめる（できるのは guest() の中のことだけ）
  const gb = await req.clone().json().catch(() => null);
  if (String(gb?.action ?? '').startsWith('guest-')) {
    try { return await guest(gb, req); }
    catch (e) { console.error('guest', errOf(e)); return json({ error: 'うまくいきませんでした。少し待ってもう一度お願いします' }, 502); }
  }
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
    if (b.action === 'nearby') {
      // 写真の撮影場所のまわりにある 飲食店（近い順）
      if (typeof b.lat !== 'number' || typeof b.lng !== 'number') return json({ places: [] });
      const r = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': PLACES_KEY,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.primaryTypeDisplayName' },
        body: JSON.stringify({
          includedTypes: ['restaurant', 'cafe', 'bar', 'bakery', 'meal_takeaway', 'coffee_shop', 'food_court'],
          maxResultCount: 10, rankPreference: 'DISTANCE', languageCode: 'ja', regionCode: 'JP',
          locationRestriction: { circle: { center: { latitude: b.lat, longitude: b.lng }, radius: 120 } },
        }),
      });
      if (!r.ok) return json({ places: [] });
      const d = await r.json();
      return json({ places: (d.places ?? []).map((p: any) => ({
        id: p.id, name: p.displayName?.text ?? '',
        address: (p.formattedAddress ?? '').replace(/^日本、\s*/, '').replace(/〒\d{3}-\d{4}\s*/, ''),
        lat: p.location?.latitude, lng: p.location?.longitude, gmaps_url: p.googleMapsUri ?? '', type: p.primaryTypeDisplayName?.text ?? '',
      })) });
    }
    if (b.action === 'tabelog') {
      // 食べログのスコア・予約可否・営業時間（リンクが分かっていれば そのページ。なければ店名と場所で探す）
      const url = String(b.url ?? '');
      const lat = typeof b.lat === 'number' ? b.lat : undefined, lng = typeof b.lng === 'number' ? b.lng : undefined;
      let s: any = null;
      if (/^https:\/\/(s\.)?tabelog\.com\/[a-z]+\/A\d{4}\/A\d{6}\/\d{8}\/?/.test(url)) {
        const shop = await tabelogPage(url.match(/^https:\/\/(s\.)?tabelog\.com\/[a-z]+\/A\d{4}\/A\d{6}\/\d{8}\//)?.[0] ?? url);
        if (shop) s = { ...shop, url: url.replace('//s.tabelog', '//tabelog') };
      } else {
        const name = String(b.name ?? '').trim().slice(0, 80);
        if (name) { try { s = await tabelogFind(name, lat, lng); } catch (e) { console.error('tabelog', errOf(e)); return json({ error: 'いま食べログを読めません' }, 502); }   // 空で覚えさせず、また今度 }
      }
      if (!s) return json({ url: '' });
      return json({ url: s.url, score: s.score ?? null, reserve: s.reserve ?? '', reservation: s.reservation ?? null, closed_days: s.closed_days, hours: s.hours });
    }
    if (b.action === 'photo') {
      // 一覧のサムネ用：Google の写真から 料理がいちばんおいしそうに写っている1枚
      const name = String(b.name ?? '').trim().slice(0, 80);
      if (!name) return json({});
      const f: any = await foodPhoto(name, b.lat, b.lng);
      return json(f, f.error ? 502 : 200);
    }
    if (b.action === 'about') {
      // おすすめのカードを開いたときだけ：評価・営業時間・紹介文・口コミ・写真を数枚
      const name = String(b.name ?? '').trim().slice(0, 80);
      if (!name) return json({});
      const body: Record<string, unknown> = { textQuery: name, languageCode: 'ja', regionCode: 'JP', pageSize: 1 };
      if (typeof b.lat === 'number' && typeof b.lng === 'number') body.locationBias = { circle: { center: { latitude: b.lat, longitude: b.lng }, radius: 300 } };
      const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': PLACES_KEY,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.rating,places.userRatingCount,places.regularOpeningHours,places.editorialSummary,places.reviews,places.photos,places.googleMapsUri' },
        body: JSON.stringify(body),
      });
      if (!r.ok) return json({});
      const p = (await r.json()).places?.[0];
      if (!p || !sameName(p.displayName?.text ?? '', name)) return json({});
      let hours: any = null;
      const periods = p.regularOpeningHours?.periods;
      if (Array.isArray(periods) && periods.length) {
        if (periods.length === 1 && !periods[0].close) hours = { closed_days: [], hours: '24時間' };
        else {
          const hm = (x: any) => (x.hour ?? 0) + ':' + String(x.minute ?? 0).padStart(2, '0');
          const byDay: Record<number, string> = {};
          for (const x of periods) { const d = x.open?.day; if (typeof d !== 'number') continue; const s = hm(x.open) + '–' + (x.close ? hm(x.close) : ''); byDay[d] = byDay[d] ? byDay[d] + ', ' + s : s; }
          hours = { closed_days: [0, 1, 2, 3, 4, 5, 6].filter((d) => !byDay[d]), hours: hoursMemo(byDay) };
        }
      }
      const photos: { url: string; by: string }[] = [];
      for (const ph of (p.photos ?? []).slice(0, 4)) {
        try {
          const q = await fetch('https://places.googleapis.com/v1/' + ph.name + '/media?maxWidthPx=800&skipHttpRedirect=true&key=' + PLACES_KEY);
          const u = (await q.json()).photoUri; if (u) photos.push({ url: u, by: ph.authorAttributions?.[0]?.displayName ?? '' });
        } catch { /* 写真なし */ }
      }
      return json({
        id: p.id, rating: p.rating ?? null, count: p.userRatingCount ?? null, gmaps_url: p.googleMapsUri ?? '',
        summary: p.editorialSummary?.text ?? '', ...(hours ?? {}), photos,
        reviews: (p.reviews ?? []).slice(0, 3).map((v: any) => ({ rating: v.rating ?? null, when: v.relativePublishTimeDescription ?? '', text: String(v.text?.text ?? v.originalText?.text ?? '').slice(0, 220) })).filter((v: any) => v.text),
      });
    }
    if (b.action === 'hours') {
      return json((await googleHours(String(b.id ?? ''))) ?? {});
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
    return json({ error: errOf(e) }, 500);
  }
});
