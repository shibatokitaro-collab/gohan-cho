// レシピ帖：AI の係（Gemini）
// ・import   ：YouTube・インスタ・レシピサイトのリンクや スクショから レシピを書き出す
//              レシピ動画でなければ（食べ歩きなど）動画で食べていたものを「家で作るなら」のレシピにする
// ・thumb    ：元の投稿の画像を 写真置き場に写す（インスタの画像のリンクは切れるため）
// ・fridge   ：冷蔵庫の写真から 食材を読み取る
// ・suggest  ：家にあるものから 保存したレシピを選び 新しい案も出す
// ・chat     ：レシピを見ながらの相談
// ・guest    ：ゲスト用リンクの人に見せる分だけを渡す（見るだけ。リンクの鍵が合っているときだけ）
// ・creators ：おすすめ探し。だれウマの新着は必ず、ほかは目安の人の新着と YouTube 検索から好みで1本選ぶ（予約実行から。合言葉 x-cron-key か ログインが必要。1日の本数でも止める）
// 鍵は Supabase の Secrets：GEMINI_API_KEY（おみせ帖と共通）

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const GEMINI_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// 好みの目安になる人（kind：recipe＝レシピ動画 / eat＝食べ歩きなど。食べていたものを家で作るなら に直す）
// must：新しい動画は必ずレシピにする（だれウマ）。ほかの人の新着と YouTube で探した似た動画は 候補の中から好みに合うものだけ選ぶ
const CREATORS = [
  { name: 'だれウマ', channel: 'UCmMFrO9hjeAg9RLuTSF4A2A', kind: 'recipe', must: true },
  { name: 'リュウジ', channel: 'UCW01sMEVYQdhcvkrhbxdBpw', kind: 'recipe', must: false },
  { name: 'ツナボーイ', channel: 'UCD-8FUA2E1FrNYxdA2QUP7Q', kind: 'recipe', must: false },
  { name: '小澤美里', channel: 'UCv_S1DUUhXkszqvoGBmNLjg', kind: 'eat', must: false },
];
const VIDEOS_PER_RUN = 1;
const VIDEOS_PER_DAY = 6;
const VIDEO_MAX_DAYS = 30;
const EATISH = /vlog|グルメ|ランチ|ディナー|カフェ|ごはん|ご飯|飯|食べ|ラーメン|寿司|焼肉|居酒屋|お店|スイーツ|パン|爆食|モッパン|旅|日常|休日|料理|作/i;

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
const jstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[\s　・\-‐－()（）「」『』【】!！?？]/g, '');

// ---------- Gemini ----------
async function gemini(parts: unknown[], opt: { schema?: unknown; temp?: number; system?: string; video?: boolean } = {}) {
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY が未設定です');
  const payload: any = {
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: opt.temp ?? 0.2 },
  };
  if (opt.system) payload.systemInstruction = { parts: [{ text: opt.system }] };
  if (opt.schema) { payload.generationConfig.responseMimeType = 'application/json'; payload.generationConfig.responseSchema = opt.schema; }
  if (opt.video) payload.generationConfig.mediaResolution = 'MEDIA_RESOLUTION_LOW';
  let last = '';
  // サーバーは150秒で強制終了されるので、その前に自分であきらめて エラーとして返す
  const until = Date.now() + 125000;
  for (const [n, model] of GEMINI_MODELS.entries()) {
    // 混んでいるモデルに時間を使い切られないよう、次のモデルの分（50秒）を残しておく
    const left = until - Date.now() - (n < GEMINI_MODELS.length - 1 ? 50000 : 0);
    if (left < 10000) break;
    let r: Response;
    try {
      r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(left),
      });
    } catch (e) { last = model + ' 時間切れか通信エラー'; console.error(last, e); continue; }
    if (!r.ok) { last = model + ' ' + r.status + ': ' + (await r.text()).slice(0, 300); console.error(last); continue; }
    const d = await r.json();
    const text = d.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
    if (!opt.schema) return text.trim();
    try { return JSON.parse(text); } catch { last = model + ' JSON が読めない'; continue; }
  }
  throw new Error('AI が答えられませんでした（' + last.slice(0, 120) + '）');
}

// 1つのレシピの形
const RECIPE = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    servings: { type: 'STRING' },
    minutes: { type: 'INTEGER' },
    ingredients: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, qty: { type: 'STRING' }, group: { type: 'STRING' } }, required: ['name', 'qty'] },
    },
    steps: { type: 'ARRAY', items: { type: 'STRING' } },
    step_times: { type: 'ARRAY', items: { type: 'INTEGER' } },
    tips: { type: 'STRING' },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
    why: { type: 'STRING' },
  },
  required: ['title', 'servings', 'minutes', 'ingredients', 'steps', 'tips', 'tags', 'why'],
};
const IMPORT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    kind: { type: 'STRING', enum: ['recipe', 'eat', 'none'] },
    recipes: { type: 'ARRAY', items: RECIPE },
  },
  required: ['kind', 'recipes'],
};

const RECIPE_RULES = [
  '書き方のきまり：',
  '- title：料理名（短く。動画のタイトルの煽り文句は入れない）',
  '- servings：「2人分」のように。わからなければ「2人分」として分量を合わせる',
  '- minutes：だいたいの調理時間（分）',
  '- ingredients：name は材料名だけ（「鶏もも肉」「キャベツ」）、qty は分量（「300g」「大さじ1」「適量」）。合わせ調味料などのまとまりは group に「A」「タレ」のように',
  '- steps：手順を順番に。1つの手順は1〜2文。火加減と時間は書く',
  '- tips：おいしく作るコツ（1〜2文。なければ空）',
  '- tags：「鶏肉」「レンジ」「15分」「おつまみ」などの短いタグを3〜5個',
  '- 日本語で。家の台所で作れる分量と道具にする',
].join('\n');

const VIDEO_PROMPT = (desc: string, title: string) => [
  'この動画を見て、家で作れるレシピにしてください。',
  '・料理を作っている動画（レシピ動画）なら kind="recipe"。動画で作っている料理を、動画と説明文のとおりに書き出す（分量は説明文があればそれを優先）。why には「動画のとおり」と書く。',
  '・お店で食べている動画（食べ歩き・vlog など）なら kind="eat"。食べていた料理のうち、家でも作れそうでおいしそうなものを1〜3品選び、家で作るためのレシピを考える。why には「〇〇（お店の名前がわかれば）で食べていた△△を家で」のように30字以内で。',
  '・食べ物と関係ない動画なら kind="none"、recipes は空。',
  '・kind="recipe" のときは step_times に、それぞれの手順を動画の中でやっている場面が始まる秒数（動画の先頭からの秒、整数）を steps と同じ数だけ入れる。',
  RECIPE_RULES,
  '',
  '【動画のタイトル】' + title,
  '【動画の説明文】',
  desc.slice(0, 4000),
].join('\n');

function videoIdOf(url: string) {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}
async function videoInfo(id: string) {
  let title = '', author = '', desc = '';
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (r.ok) { const d = await r.json(); title = d.title ?? ''; author = d.author_name ?? ''; }
  } catch { /* なくても動画は見られる */ }
  try {
    const r = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=ja', { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'ja' } });
    const h = await r.text();
    const m = h.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
    if (m) desc = JSON.parse('"' + m[1] + '"');
  } catch { /* 説明文なしでも動画は見られる */ }
  return { title, author, desc };
}
async function watchVideo(id: string, title: string, desc: string) {
  return await gemini([
    { file_data: { file_uri: 'https://www.youtube.com/watch?v=' + id } },
    { text: VIDEO_PROMPT(desc, title) },
  ], { schema: IMPORT_SCHEMA, temp: 0.2, video: true });
}

const unesc = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'");
function meta(h: string, prop: string) {
  const m = h.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + prop + '["\'][^>]*content=["\']([^"\']*)', 'i'))
    ?? h.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + prop + '["\']', 'i'));
  return m ? unesc(m[1]) : '';
}
// レシピサイトやインスタのページから 中身を取ってくる
async function readPage(url: string) {
  const insta = /instagram\.com/.test(url);
  const r = await fetch(url, { headers: { 'User-Agent': insta ? 'facebookexternalhit/1.1' : UA, 'Accept-Language': 'ja' }, redirect: 'follow' });
  if (!r.ok) return { text: '', image: '', title: '' };
  const h = (await r.text()).slice(0, 1_500_000);
  const image = meta(h, 'og:image');
  const title = meta(h, 'og:title') || (h.match(/<title>([^<]*)/i)?.[1] ?? '');
  // レシピサイトの多くは JSON-LD にレシピが入っている
  const ld: string[] = [];
  for (const m of h.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) if (/Recipe/.test(m[1])) ld.push(m[1].slice(0, 20000));
  let text = ld.join('\n');
  if (!text) {
    text = [meta(h, 'og:description'), meta(h, 'description'),
      h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')]
      .join('\n').slice(0, 20000);
  }
  return { text: unesc(text), image, title: unesc(title) };
}

// 元の投稿の画像を 写真置き場に写しておく（インスタの画像のリンクは数日で切れる）
// recipes.thumb_url には 'photos:' + path と入れる。YouTube のサムネは切れないので写さない
async function fetchImage(url: string) {
  if (!/^https:\/\//.test(url)) return null;
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  const mime = (r.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(mime) || Number(r.headers.get('content-length') ?? 0) > 8_000_000) { await r.body?.cancel(); return null; }
  const bytes = new Uint8Array(await r.arrayBuffer());
  return bytes.length > 500 && bytes.length <= 8_000_000 ? { bytes, mime } : null;
}
async function keepThumb(b: any) {
  const id = String(b.id ?? '');
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return { error: 'no id' };
  const r = (await db('recipes?select=id,thumb_url,source_url&id=eq.' + id))?.[0];
  if (!r?.thumb_url) return { error: 'no thumb' };
  if (!/^https?:/.test(r.thumb_url) || /ytimg\.com/.test(r.thumb_url)) return { thumb_url: r.thumb_url };
  let img = await fetchImage(r.thumb_url).catch(() => null);
  // もう切れていたら、元の投稿を開き直して 新しい画像のリンクをもらう
  // （インスタは たまに空の返事をするので、少し待って3回まで）
  for (let n = 0; !img && n < 3 && /^https?:\/\//.test(r.source_url ?? ''); n++) {
    if (n) await new Promise((ok) => setTimeout(ok, 1500 * n));
    const page = await readPage(r.source_url).catch((e) => { console.error('thumb page', String(e)); return null; });
    img = page?.image ? await fetchImage(page.image).catch((e) => { console.error('thumb image', String(e)); return null; }) : null;
    if (!img) console.error('thumb', id, n + 1, page ? (page.image ? '画像を開けない' : 'ページに画像がない') : 'ページを開けない');
  }
  if (!img) return { error: '画像を取れませんでした' };
  const path = 'recipes/' + id + '/thumb';
  const up = await fetch(SB_URL + '/storage/v1/object/photos/' + path, {
    method: 'POST', headers: { apikey: SB_KEY, authorization: 'Bearer ' + SB_KEY, 'Content-Type': img.mime, 'x-upsert': 'true' }, body: img.bytes,
  });
  if (!up.ok) throw new Error('画像を保存できませんでした（' + up.status + '）');
  const thumb_url = 'photos:' + path;
  await db('recipes?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ thumb_url }) });
  return { thumb_url };
}

// 手順ごとの動画の場面（秒）。手順の中身が変わったら使わないよう 手順のハッシュ h を一緒に持つ（アプリ側と同じ計算）
function stepsHash(list: string[]) { let h = 0; for (const c of list.join('\n')) h = (h * 31 + c.codePointAt(0)!) | 0; return String(h); }
function withTimes(r: any, raw: any, ok: boolean) {
  const t = Array.isArray(raw?.step_times) ? raw.step_times.map((n: any) => Math.max(0, Math.round(Number(n) || 0))) : [];
  if (ok && t.length === r.steps.length && t.some((n: number) => n > 0)) r.step_times = { h: stepsHash(r.steps), t };
  return r;
}
async function stepTimes(b: any) {
  const id = String(b.video_id ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 11);
  const steps = (Array.isArray(b.steps) ? b.steps : []).map((x: any) => String(x).slice(0, 300)).slice(0, 30);
  if (id.length !== 11 || !steps.length) return { error: 'no video' };
  // 秒の数字より「分:秒」のほうが動画の位置を正しく言えるので、分:秒と「その場面に映っているもの」を一緒に答えてもらう
  const res = await gemini([
    { file_data: { file_uri: 'https://www.youtube.com/watch?v=' + id }, video_metadata: { fps: 1 } },
    { text: [
      'この料理動画を最初から最後まで見て、下の手順の一覧のそれぞれが、動画のどこで行われているかを探してください。',
      '・start は、その手順の作業（切る・入れる・炒める・混ぜる など）を手元で始めた瞬間の位置を「分:秒」（例 3:05）で。話しているだけの場面や、完成品を見せる場面、タイトルや前置きは含めない。',
      '・seen には、その位置で実際に画面に映っているもの（食材・道具・手の動き）を短く書く。手順の文と合っていなければ探し直す。',
      '・手順は動画の中でも基本的に同じ順で出てくる。start は前の手順より後ろになる（同じ作業を一度にまとめてやっている場合だけ同じでよい）。',
      '・動画の中に見つからない手順は、found を false にして、start は直前の手順と同じに。',
      '手順の一覧（この順・この数で答える）：',
      ...steps.map((s: string, i: number) => `${i + 1}. ${s}`),
    ].join('\n') },
  ], {
    schema: { type: 'ARRAY', items: { type: 'OBJECT', properties: { n: { type: 'INTEGER' }, start: { type: 'STRING' }, seen: { type: 'STRING' }, found: { type: 'BOOLEAN' } }, required: ['n', 'start', 'found'] } },
    temp: 0,
  });
  const sec = (v: unknown) => { const m = String(v ?? '').trim().match(/^(?:(\d+):)?(\d+):(\d{1,2})$/); if (m) return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]); const n = Number(v); return Number.isFinite(n) ? Math.round(n) : NaN; };
  const arr = Array.isArray(res) ? res : [];
  if (arr.length !== steps.length) return { error: 'mismatch' };
  const t: number[] = [];
  arr.forEach((x: any, i: number) => { let v = sec(x?.start); if (!Number.isFinite(v) || v < 0) v = t[i - 1] ?? 0; if (i && v < t[i - 1]) v = t[i - 1]; t.push(v); });
  // 少しだけ前から再生する（作業を始める瞬間を見逃さない）
  return { h: stepsHash(steps), t: t.map((v) => Math.max(0, v - 1)), v: 2 };
}
// 手順のイメージイラスト（Google の画像 AI）。描いた絵は photos バケットの recipes/<id>/steps/ に置く
// 絵のトーン（アプリで選ぶ）
const ART_STYLES: Record<string, string> = {
  soft: 'やわらかい手描き風のフラットイラスト。クリーム色の背景、緑とはちみつ色をアクセントに。輪郭はやさしく、影は少なめ。',
  watercolor: '水彩の絵本のようなイラスト。にじみと紙の質感があり、あたたかく明るい色。白っぽい背景。',
  line: '料理本の挿絵のような、細いペンの線画に淡い色をのせたイラスト。シンプルで説明的。白い背景。',
  photo: '料理雑誌のような自然光のリアルな写真風。明るい木のまな板やコンロの上。背景はぼかす。',
};
const IMAGE_MODELS =['gemini-2.5-flash-image', 'gemini-3-pro-image-preview', 'gemini-2.0-flash-preview-image-generation'];
async function stepImage(b: any) {
  const rid = String(b.recipe_id ?? '').replace(/[^0-9a-f-]/gi, '').slice(0, 36);
  const i = Math.max(0, Math.min(29, Number(b.i) || 0));
  const step = String(b.step ?? '').slice(0, 300), title = String(b.title ?? '').slice(0, 60);
  const ing = (Array.isArray(b.ingredients) ? b.ingredients : []).map(String).slice(0, 15).join('、');
  if (!rid || !step) return { error: 'no step' };
  const prompt = [
    '家庭料理のレシピの「ひとつの工程」をあらわす、やさしいイラストを1枚描いてください。',
    '絵柄：' + (ART_STYLES[String(b.style)] ?? ART_STYLES.soft),
    '家庭の台所で、手元をななめ上から見た構図。人の顔は描かない（手だけ）。',
    '文字・数字・ロゴ・吹き出しは入れない。食材や道具の形と、いまやっている動作（切る・炒める・混ぜる・煮るなど）がひと目でわかるように。正方形。',
    '【料理】' + title, '【材料】' + ing, '【この工程】' + step,
  ].join('\n');
  let last = '', quota = false;
  for (const model of IMAGE_MODELS) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'] } }),
    });
    if (!r.ok) { last = model + ' ' + r.status + ': ' + (await r.text()).slice(0, 200); if (r.status === 429 || r.status === 403) quota = true; console.error(last); continue; }
    const d = await r.json();
    const img = (d.candidates?.[0]?.content?.parts ?? []).find((p: any) => p.inlineData?.data || p.inline_data?.data);
    const data = img?.inlineData?.data ?? img?.inline_data?.data;
    if (!data) { last = model + ' 絵が返ってこない'; continue; }
    const mime = img.inlineData?.mimeType ?? img.inline_data?.mime_type ?? 'image/png';
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const path = `recipes/${rid}/steps/${Date.now()}-${i}-${String(b.style || 'soft').replace(/\W/g, '')}.${mime.includes('jpeg') ? 'jpg' : 'png'}`;
    const up = await fetch(SB_URL + '/storage/v1/object/photos/' + path, {
      method: 'POST', headers: { apikey: SB_KEY, authorization: 'Bearer ' + SB_KEY, 'Content-Type': mime, 'x-upsert': 'true' }, body: bytes,
    });
    if (!up.ok) throw new Error('絵を保存できませんでした（' + up.status + '）');
    return { path };
  }
  return { error: quota ? 'Google の画像AIは無料では使えませんでした（支払いの設定が必要です）' : '絵を描けませんでした', detail: last.slice(0, 200) };
}
function cleanRecipe(x: any) {
  const ing = (Array.isArray(x?.ingredients) ? x.ingredients : []).map((i: any) => ({
    name: String(i?.name ?? '').trim().slice(0, 40), qty: String(i?.qty ?? '').trim().slice(0, 30), group: String(i?.group ?? '').trim().slice(0, 12),
  })).filter((i: any) => i.name).slice(0, 40);
  return {
    title: String(x?.title ?? '').trim().slice(0, 60) || 'レシピ',
    servings: String(x?.servings ?? '').slice(0, 20),
    minutes: Number.isFinite(x?.minutes) && x.minutes > 0 ? Math.min(600, Math.round(x.minutes)) : null,
    ingredients: ing,
    steps: (Array.isArray(x?.steps) ? x.steps : []).map((s: any) => String(s).trim().replace(/^\d+[.．、)]\s*/, '')).filter(Boolean).slice(0, 30),
    tips: String(x?.tips ?? '').trim().slice(0, 400),
    tags: (Array.isArray(x?.tags) ? x.tags : []).map((t: any) => String(t).trim().slice(0, 12)).filter(Boolean).slice(0, 6),
    why: String(x?.why ?? '').trim().slice(0, 80),
  };
}

// ---------- 取り込み ----------
async function importRecipe(b: any) {
  const url = String(b.url ?? '').trim().slice(0, 1000);
  const note = String(b.text ?? '').trim().slice(0, 6000);
  const images = (Array.isArray(b.images) ? b.images : []).slice(0, 4);
  const vid = videoIdOf(url);
  if (vid) {
    const v = await videoInfo(vid);
    const res = await watchVideo(vid, v.title, v.desc + (note ? '\n' + note : ''));
    return {
      kind: res.kind, source: 'youtube', source_url: 'https://youtu.be/' + vid, video_id: vid, creator: v.author.replace(/【[^】]*】/g, '').trim(),
      thumb_url: 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg', recipes: (res.recipes ?? []).map((x: any) => withTimes(cleanRecipe(x), x, res.kind === 'recipe')).slice(0, 3),
    };
  }
  let page = { text: '', image: '', title: '' };
  if (/^https?:\/\//.test(url)) { try { page = await readPage(url); } catch (e) { console.error(e); } }
  const parts: any[] = images.map((im: any) => ({ inline_data: { mime_type: im.mime || 'image/jpeg', data: String(im.data ?? '') } }));
  const material = [page.title && '【ページのタイトル】' + page.title, page.text && '【ページの中身】\n' + page.text, note && '【メモ・貼り付けた文】\n' + note].filter(Boolean).join('\n\n');
  if (!parts.length && material.replace(/\s/g, '').length < 30) {
    return { kind: 'none', error: /instagram/.test(url) ? 'インスタの投稿は中身を読めませんでした。投稿のスクショ（材料と作り方が写ったもの）を選んでください。' : 'ページの中身を読めませんでした。スクショか文章で試してください。', recipes: [] };
  }
  parts.push({ text: [
    'これはレシピの投稿・ページ・スクショです。家で作れるレシピとして書き出してください。',
    '・材料と作り方が書いてあれば kind="recipe"。書いてあるとおりに。why は「投稿のとおり」。',
    '・料理の写真や紹介だけで作り方がなければ kind="eat"。その料理を家で作るためのレシピを考え、why に「写真の〇〇を家で」のように。',
    '・食べ物と関係なければ kind="none"。',
    RECIPE_RULES, '', material,
  ].join('\n') });
  const res = await gemini(parts, { schema: IMPORT_SCHEMA, temp: 0.2 });
  const source = /instagram/.test(url) ? 'instagram' : url ? 'web' : 'own';
  const creator = (page.title.match(/^(.+?)(?:\s*on Instagram|さんのInstagram|\(@)/)?.[1] ?? '').trim().slice(0, 30);
  return { kind: res.kind, source, source_url: url || null, creator, thumb_url: page.image || null, recipes: (res.recipes ?? []).map(cleanRecipe).slice(0, 3) };
}

// ---------- 冷蔵庫の写真 ----------
async function fridge(b: any) {
  const im = b.image ?? {};
  const arr = await gemini([
    { inline_data: { mime_type: im.mime || 'image/jpeg', data: String(im.data ?? '') } },
    { text: '冷蔵庫・食材の写真です。写っている食材を、料理に使う名前で挙げてください（例：鶏もも肉、キャベツ、卵、牛乳、豆腐、しめじ）。調味料（醤油、マヨネーズなど）や飲み物は入れない。はっきり見えるものだけ。' },
  ], { schema: { type: 'ARRAY', items: { type: 'STRING' } }, temp: 0 });
  return { items: [...new Set((Array.isArray(arr) ? arr : []).map((s: any) => String(s).trim().slice(0, 20)).filter(Boolean))].slice(0, 30) };
}

// ---------- 家にあるものから提案 ----------
async function suggest(b: any) {
  const have = (Array.isArray(b.have) ? b.have : []).map(String).slice(0, 60);
  const saved = (Array.isArray(b.recipes) ? b.recipes : []).slice(0, 120).map((r: any) => ({ id: String(r.id), t: String(r.title).slice(0, 40), i: (r.ing ?? []).slice(0, 15), s: r.score ?? null }));
  const mood = String(b.mood ?? '').slice(0, 600);
  const recent = await recentMeals();
  const res = await gemini([{ text: [
    'ふたり暮らしのごはんの相談です。家にある食材をなるべく使い、買い足しが少ないものを選んでください。',
    '【きょうの条件】に書かれた方向（ヘルシー・ガッツリなど）や、お昼に食べたもの・夜の予定は いちばん大事にする。',
    '最近食べたものと同じような料理が続かないように。外食で重いものを食べた翌日は軽め、野菜が少なければ野菜多め、のようにバランスも考える。',
    '【家にあるもの】' + (have.join('、') || '（未入力）'),
    '【最近1週間に食べたもの】' + (recent.join(' / ') || '記録なし'),
    mood ? '【きょうの条件】' + mood : '',
    '【保存してあるレシピ】（id, 料理名, 材料, 点数）',
    JSON.stringify(saved),
    '',
    'plan：どう考えたかを ひとこと（30字以内。例「お昼がラーメンだったので夜は野菜と魚であっさり」）。',
    'picks：保存してあるレシピから合うものを最大3つ。id と、選んだ理由（20字以内、足りない材料があれば「〇〇を買えば」）。',
    'ideas：保存していない新しい料理の案を2つ。家にあるものでほぼ作れるもの。' + RECIPE_RULES + '\nwhy は「家の〇〇と△△で」のように20字以内。',
  ].join('\n') }], {
    schema: {
      type: 'OBJECT',
      properties: {
        plan: { type: 'STRING' },
        picks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, why: { type: 'STRING' } }, required: ['id', 'why'] } },
        ideas: { type: 'ARRAY', items: RECIPE },
      },
      required: ['picks', 'ideas'],
    },
    temp: 0.7,
  });
  const ids = new Set(saved.map((r: any) => r.id));
  return {
    plan: String(res.plan ?? '').slice(0, 60),
    picks: (res.picks ?? []).filter((p: any) => ids.has(String(p.id))).slice(0, 3).map((p: any) => ({ id: String(p.id), why: String(p.why ?? '').slice(0, 40) })),
    ideas: (res.ideas ?? []).map(cleanRecipe).slice(0, 3),
  };
}

// ---------- 相談 ----------
async function chat(b: any) {
  const r = b.recipe ? cleanRecipe(b.recipe) : null;
  const have = (Array.isArray(b.have) ? b.have : []).map(String).slice(0, 60);
  const hist = (Array.isArray(b.history) ? b.history : []).slice(-16);
  const msg = String(b.message ?? '').trim().slice(0, 1500);
  if (!msg) return { reply: '' };
  const recent = b.voice ? [] : await recentMeals();
  const system = [
    'あなたは家庭料理にくわしい相談相手です。ふたり暮らしの夫婦が、YouTube やインスタで見たレシピを家で作るときの相談にのります。',
    '答えは短く、すぐ台所で使える形で。分量を変えたときは材料と分量を一覧で。代用は「できる／できない」を先に言い、味がどう変わるかも一言。',
    '見出しや太字の記号（#、**）は使わない。箇条書きは「・」で。日本語で。',
    r ? '【いま見ているレシピ】\n' + JSON.stringify(r) : '',
    have.length ? '【家にあるもの】' + have.join('、') : '',
    b.saved ? '【ふたりが保存しているレシピ】' + String(b.saved).slice(0, 2000) : '',
    recent.length ? '【最近1週間に食べたもの】' + recent.join(' / ') + '（献立の相談では、同じものが続かないように）' : '',
    b.voice ? [
      '【いまは料理中で、答えは声で読み上げます】手がふさがっているので、2〜3文の話し言葉で短く答える。記号・箇条書き・かっこは使わない。分量は「大さじ1」のように読みやすく。',
      '読み上げソフトが読み間違えやすい漢字の言葉（長ネギ、生姜、一味、白だし、中火 など）は ひらがなで書く（ながねぎ、しょうが、いちみ、しろだし、ちゅうび）。',
      '相手は台所にいる仲間のつもりで、やさしく、でも要点から。危ないこと（火・油・生焼け）には一言そえる。',
      typeof b.step === 'number' && r ? '【いま作っているところ】手順' + (b.step + 1) + '：' + (r.steps[b.step] ?? '') : '',
    ].join('\n') : '',
  ].filter(Boolean).join('\n');
  const contents = hist.map((h: any) => ({ role: h.role === 'ai' ? 'model' : 'user', parts: [{ text: String(h.text ?? '').slice(0, 3000) }] }));
  contents.push({ role: 'user', parts: [{ text: msg }] });
  if (!GEMINI_KEY) throw new Error('GEMINI_API_KEY が未設定です');
  let last = '';
  for (const model of GEMINI_MODELS) {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.5 } }),
    });
    if (!res.ok) { last = model + ' ' + res.status; continue; }
    const d = await res.json();
    const text = d.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('').trim() ?? '';
    if (text) return { reply: text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '') };
  }
  throw new Error('AI が答えられませんでした（' + last + '）');
}

// ---------- おすすめ（だれウマの新着は必ず。ほかは 目安の人の新着と YouTube で探した似た動画から 好みに合うものを選ぶ） ----------
async function feed(channel: string) {
  const r = await fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + channel);
  if (!r.ok) throw new Error('feed ' + r.status);
  const x = await r.text();
  return x.split('<entry>').slice(1).map((e) => {
    const get = (re: RegExp) => (e.match(re) ?? [])[1] ?? '';
    return {
      id: get(/<yt:videoId>([^<]+)</), title: unesc(get(/<title>([^<]*)</)),
      published: get(/<published>([^<]+)</), desc: unesc(get(/<media:description>([\s\S]*?)<\/media:description>/)),
    };
  });
}

// YouTube の検索結果（今月アップロードされた動画）
async function ytSearch(q: string) {
  const r = await fetch('https://www.youtube.com/results?hl=ja&gl=JP&sp=EgIIBA%253D%253D&search_query=' + encodeURIComponent(q), {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'ja' },
  });
  if (!r.ok) return [];
  const h = await r.text();
  const m = h.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) return [];
  let data: any; try { data = JSON.parse(m[1]); } catch { return []; }
  const out: any[] = [];
  const walk = (o: any) => {
    if (!o || typeof o !== 'object' || out.length >= 20) return;
    if (o.videoRenderer) {
      const v = o.videoRenderer;
      out.push({
        id: v.videoId, title: (v.title?.runs ?? []).map((x: any) => x.text).join(''), creator: v.ownerText?.runs?.[0]?.text ?? '',
        views: v.viewCountText?.simpleText ?? '', when: v.publishedTimeText?.simpleText ?? '', len: v.lengthText?.simpleText ?? '',
        desc: (v.detailedMetadataSnippets?.[0]?.snippetText?.runs ?? []).map((x: any) => x.text).join(''), kind: 'recipe', from: 'search',
      });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(data);
  return out.filter((v) => v.id && v.title);
}

// ふたりの好み（点数・作りたい・見送った）
async function taste() {
  const rs = await db('recipes?select=title,score,status,hall_at,want_stars&order=updated_at.desc&limit=300');
  const liked = rs.filter((r: any) => r.hall_at || (r.status === 'made' && (r.score ?? 0) >= 70)).slice(0, 25).map((r: any) => r.title + (r.score != null ? '（' + r.score + '点）' : ''));
  // 食べたいレベル（星）が高いものを先に、星を書き添える
  const stars = (r: any) => { const v = Object.values(r.want_stars || {}).map(Number).filter((n) => n > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  const want = rs.filter((r: any) => r.status === 'want').sort((a: any, b: any) => stars(b) - stars(a)).slice(0, 15).map((r: any) => r.title + (stars(r) ? '（食べたい★' + Math.round(stars(r) * 10) / 10 + '）' : ''));
  const no = rs.filter((r: any) => r.status === 'skipped' || (r.score != null && r.score < 40)).slice(0, 25).map((r: any) => r.title);
  return { liked, want, no, recent: await recentMeals() };
}
// 最近1週間に食べたもの（家で作った記録＋おみせ帖の外食）
async function recentMeals(days = 7) {
  const from = new Date(Date.now() + 9 * 3600 * 1000 - days * 86400000).toISOString().slice(0, 10);
  const out: string[] = [];
  try {
    const cooks = await db('cooks?select=cooked_on,recipes(title)&cooked_on=gte.' + from + '&order=cooked_on.desc&limit=30');
    for (const c of cooks) out.push(c.cooked_on.slice(5) + ' 家：' + (c.recipes?.title ?? ''));
  } catch (e) { console.error(e); }
  try {
    const vs = await db('visits?select=visited_on,dishes,places(name,genre)&visited_on=gte.' + from + '&order=visited_on.desc&limit=30');
    for (const v of vs) out.push(v.visited_on.slice(5) + ' 外食：' + [v.places?.name, v.places?.genre, (v.dishes ?? []).join('・')].filter(Boolean).join(' '));
  } catch (e) { console.error(e); }
  return out.sort().reverse();
}
const TASTE_TEXT = (t: any) => [
  '好きな料理人（作風の目安）：だれウマ（簡単・ガッツリ・ヘルシーな工夫）、リュウジ（バズレシピ。手軽でおいしい）、ツナボーイ（本格的・ちょっと挑戦的）、小澤美里（食べ歩き。食べていたものを家でも食べたい）',
  '【よく作って点数が高い】' + (t.liked.join('、') || 'まだなし'),
  '【作りたいに入れている】' + (t.want.join('、') || 'まだなし'),
  '【見送った・いまいちだった】' + (t.no.join('、') || 'まだなし'),
  '【最近1週間に食べたもの】' + (t.recent?.join(' / ') || '記録なし') + '（同じような料理が続かないように。外食が重い日のあとは軽めなど、バランスも考える）',
].join('\n');

async function searchWords(t: any) {
  const month = Number(jstToday().slice(5, 7));
  const arr = await gemini([{ text: [
    'ふたり暮らしの夫婦が家で作るレシピ動画を YouTube で探します。検索語を2つ考えてください。',
    'ここに挙げた料理人だけでなく、作風が近い別の料理人の動画も見つかるように。いまは' + month + '月なので季節も少し意識。',
    TASTE_TEXT(t),
    '検索語は「鶏むね レンジ 簡単」「無限 キャベツ おつまみ」のように短く。毎回ちがう方向で。',
  ].join('\n') }], { schema: { type: 'ARRAY', items: { type: 'STRING' } }, temp: 1.0 });
  return (Array.isArray(arr) ? arr : []).map(String).map((s) => s.trim()).filter(Boolean).slice(0, 2);
}

async function pickOne(cands: any[], t: any) {
  const list = cands.slice(0, 40).map((c, i) => ({ i, title: c.title, by: c.creator, views: c.views || '', when: c.when || String(c.published ?? '').slice(0, 10), len: c.len || '', eat: c.kind === 'eat' }));
  const res = await gemini([{ text: [
    'ふたり暮らしの夫婦におすすめするレシピ動画を、候補から1つ選んでください。',
    TASTE_TEXT(t),
    '【候補】（eat=true は食べ歩きなどの動画。家で作れそうな料理が出てくるものだけ選んでよい）',
    JSON.stringify(list),
    '選び方：家で作れる料理の動画で、ふたりの好みに合いそうなもの。見送った料理に似たものは避ける。レシピがはっきりしていそうなものを優先し、料理と関係ない企画やショート動画のまとめは避ける。',
    'i に番号、why に「〇〇（点数が高かった料理）が好きなふたりに」のような理由を25字以内で。合うものがなければ i=-1。',
  ].join('\n') }], { schema: { type: 'OBJECT', properties: { i: { type: 'INTEGER' }, why: { type: 'STRING' } }, required: ['i', 'why'] }, temp: 0.3 });
  const i = Number(res?.i);
  return i >= 0 && i < list.length ? { v: cands[i], why: String(res.why ?? '').slice(0, 40) } : null;
}

async function creators(pickId = '') {
  const seen = new Set((await db('recipe_videos?select=video_id')).map((x: any) => x.video_id));
  const must: any[] = [], pool: any[] = [], mark: any[] = [];
  const cutoff = Date.now() - VIDEO_MAX_DAYS * 86400000;
  for (const c of CREATORS) {
    let items: any[] = [];
    try { items = await feed(c.channel); } catch (e) { console.error(e); continue; }
    for (const v of items) {
      if (!v.id || seen.has(v.id)) continue;
      const ok = Date.parse(v.published) > cutoff && (c.kind === 'recipe' || EATISH.test(v.title + ' ' + v.desc.slice(0, 500)));
      const item = { ...v, creator: c.name, kind: c.kind, from: 'feed' };
      if (v.id === pickId || (ok && c.must)) must.push(item);
      else if (ok) pool.push(item);
      else mark.push({ video_id: v.id, creator: c.name, title: v.title.slice(0, 200), status: 'skip' });
    }
  }
  if (mark.length) await db('recipe_videos', { method: 'POST', body: JSON.stringify(mark) });
  must.sort((a, b) => b.published.localeCompare(a.published));

  const since = new Date(jstToday() + 'T00:00:00+09:00').toISOString();
  const watched = await db('recipe_videos?select=video_id&status=neq.skip&created_at=gte.' + encodeURIComponent(since));
  if (watched.length >= VIDEOS_PER_DAY) return { watched: 0, waiting: must.length, made: 0 };

  // 見る動画を1本決める：だれウマの新着があればそれ。なければ 候補（目安の人の新着＋検索）から好みで選ぶ
  // だれウマの新着がたまっていても、きょう見た本数が奇数の回は 似た動画探しにまわす（両方が少しずつ届くように）
  const turnToFind = !pickId && must.length > 0 && watched.length % 2 === 1;
  let v: any = turnToFind ? null : (must[0] ?? null), why = '', words: string[] = [];
  if (!v) {
    const t = await taste();
    try {
      words = await searchWords(t);
      for (const w of words) for (const x of await ytSearch(w + ' レシピ')) if (!seen.has(x.id) && !pool.some((p) => p.id === x.id)) pool.push(x);
    } catch (e) { console.error(e); }
    const p = pool.length ? await pickOne(pool, t) : null;
    if (p) { v = p.v; why = p.why; }
    else if (must[0]) v = must[0];   // 合うものがなければ だれウマの新着に戻る
    else return { watched: 0, made: 0, words, pool: pool.length, note: pool.length ? '合うものなし' : '候補なし' };
  }

  const known = new Set((await db('recipes?select=title')).map((x: any) => norm(x.title)));
  // 先に error として記録しておく（途中で強制終了されても、次の回が同じ動画でつまずき続けないように）
  await db('recipe_videos', { method: 'POST', body: JSON.stringify([{ video_id: v.id, creator: v.creator, title: v.title.slice(0, 200), status: 'error' }]) });
  const info = await videoInfo(v.id);
  let res: any;
  try { res = await watchVideo(v.id, v.title, info.desc || v.desc || ''); }
  catch (e) {
    console.error(e);
    return { watched: 0, made: 0, error: String((e as Error).message ?? e) };
  }
  const creator = String(v.creator || info.author || '').replace(/【[^】]*】/g, '').trim();
  const rows = (res.recipes ?? []).map((x: any) => withTimes(cleanRecipe(x), x, res.kind === 'recipe'))
    .filter((r: any) => res.kind !== 'none' && r.ingredients.length && r.steps.length && !known.has(norm(r.title)))
    .slice(0, 2)
    .map((r: any) => {
      known.add(norm(r.title));
      return {
        ...r, status: 'inbox', source: 'youtube', source_url: 'https://youtu.be/' + v.id, video_id: v.id, creator,
        thumb_url: 'https://i.ytimg.com/vi/' + v.id + '/hqdefault.jpg',
        why: res.kind === 'eat' ? (r.why || '動画で食べていたものを家で') : (why || (v.from === 'feed' && CREATORS.some((c) => c.must && c.name === v.creator) ? '新しい動画' : r.why !== '動画のとおり' ? r.why : '')),
      };
    });
  if (rows.length) await db('recipes', { method: 'POST', body: JSON.stringify(rows) });
  await db('recipe_videos?video_id=eq.' + encodeURIComponent(v.id), { method: 'PATCH', body: JSON.stringify({ creator, status: 'done', found: rows.length }) });
  return { watched: 1, made: rows.length, video: v.title.slice(0, 50), by: creator, kind: res.kind, words, recipes: rows.map((r: any) => r.title), waitingMust: Math.max(0, must.length - 1) };
}

// 読み上げ用の読みがな：読み間違えやすい漢字の言葉だけ ひらがなにした文を返す（料理モードで使う）
async function yomi(b: any) {
  const texts = (Array.isArray(b.texts) ? b.texts : []).map((x: any) => String(x ?? '').slice(0, 400)).slice(0, 80);
  if (!texts.length) return { texts: [] };
  const res = await gemini([{ text: [
    'これは料理のレシピの文です。音声読み上げソフト（iPhone）で読ませると、漢字の読みを間違えることがあります（例：長ネギ→ちょうねぎ）。',
    '読み間違えそうな漢字の言葉だけを ひらがなに直して、それ以外は一字も変えずに返してください。',
    '例：長ネギ→ながねぎ、生姜→しょうが、一味→いちみ、白だし→しろだし、中火→ちゅうび、強火→つよび、弱火→よわび、大さじ→おおさじ、小さじ→こさじ、1片→ひとかけ、適量→てきりょう、少々→しょうしょう、油揚げ→あぶらあげ、生クリーム→なまくりーむ、薄力粉→はくりきこ、片栗粉→かたくりこ、合わせ調味料→あわせちょうみりょう、上新粉→じょうしんこ、粗挽き→あらびき、水溶き→みずどき、溶き卵→ときたまご、細切り→ほそぎり、乱切り→らんぎり、小口切り→こぐちぎり。',
    '数字と単位（g、ml、分）はそのまま。入力と同じ数・同じ順番の配列で返す。',
    JSON.stringify(texts),
  ].join('\n') }], { schema: { type: 'ARRAY', items: { type: 'STRING' } }, temp: 0 });
  const out = Array.isArray(res) ? res.map(String) : [];
  return { texts: texts.map((t: string, i: number) => out[i] && out[i].length < t.length * 3 + 20 ? out[i] : t) };
}

// 予約実行の合言葉（SQL が作った乱数。app_secrets はサーバーからしか読めない）
async function isCron(req: Request) {
  const key = req.headers.get('x-cron-key') ?? '';
  if (key.length < 32) return false;
  const rows = await db('app_secrets?select=value&name=eq.recipe-cron');
  return rows?.[0]?.value === key;
}

// ---------- ゲスト用リンク ----------
// 渡すのは ここに書いた項目だけ。感想・メモ・食べた日・星・おすすめ などは渡さない
async function guest(b: any) {
  const key = String(b.key ?? '');
  if (!/^[0-9a-f]{64}$/.test(key)) return null;
  if (!(await db('guest_link?select=id&token=eq.' + key))?.length) return null;
  const [recipes, photos] = await Promise.all([
    db('recipes?select=id,title,status,source,source_url,creator,video_id,thumb_url,servings,minutes,ingredients,steps,tips,tags,score,hall_at,cover,art_cover,step_images,step_times,yomi&status=in.(want,made)&order=created_at.desc'),
    db('recipe_photos?select=recipe_id,path&order=created_at.asc'),
  ]);
  const art = (r: any): string[] => { const x = r.step_images; return x && x.h === stepsHash((r.steps ?? []).map(String)) ? x.p ?? [] : []; };
  // 手順ごとの動画の場面（秒）。アプリの stepTime と同じ条件で、手順を書き換えたあとの古いものは渡さない
  const times = (r: any) => { const x = r.step_times; return x && x.v >= 2 && x.h === stepsHash((r.steps ?? []).map(String)) ? (x.t ?? []).map((t: any) => Number.isFinite(t) ? t : null) : []; };
  // 読み上げ用の読みがな（手順、材料名の順）。文が変わったあとの古いものは渡さない
  const yomiOf = (r: any): string[] => { const x = r.yomi, src = [...(r.steps ?? []), ...(r.ingredients ?? []).map((i: any) => i.name)].map(String); return x && x.h === stepsHash(src) ? x.texts ?? [] : []; };
  // 表紙の選び方は アプリの coverUrl と同じ。写真置き場のものは path、外のものは url
  const own = (u: string | null): { path?: string; url?: string } => u?.startsWith('photos:') ? { path: u.slice(7) } : { url: u ?? '' };
  const cover = (r: any): { path?: string; url?: string } => {
    const mine = photos.filter((p: any) => p.recipe_id === r.id).map((p: any) => p.path);
    if (r.cover === 'video' && r.thumb_url) return own(r.thumb_url);
    if (r.cover === 'art' && r.art_cover) return { path: r.art_cover };
    if (r.cover?.startsWith('yt:') && r.video_id) return { url: 'https://i.ytimg.com/vi/' + r.video_id + '/' + r.cover.slice(3) + '.jpg' };
    if (r.cover && mine.includes(r.cover)) return { path: r.cover };
    const path = mine[mine.length - 1] ?? r.art_cover;
    return path ? { path } : own(r.thumb_url);
  };
  const paths = [...new Set(recipes.flatMap((r: any) => [cover(r).path, ...art(r)]).filter(Boolean))];
  const urls: Record<string, string> = {};
  for (let i = 0; i < paths.length; i += 100) {
    const s = await fetch(SB_URL + '/storage/v1/object/sign/photos', {
      method: 'POST',
      headers: { apikey: SB_KEY, authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 86400, paths: paths.slice(i, i + 100) }),
    });
    if (!s.ok) { console.error('sign', s.status, (await s.text()).slice(0, 200)); continue; }
    for (const x of await s.json()) if (x.signedURL) urls[x.path] = SB_URL + '/storage/v1' + x.signedURL;
  }
  return recipes.map((r: any) => {
    const c = cover(r);
    return {
      id: r.id, title: r.title, made: r.status === 'made', source: r.source, source_url: r.source_url, creator: r.creator,
      servings: r.servings, minutes: r.minutes, tips: r.tips, tags: r.tags ?? [], score: r.score, hall: !!r.hall_at,
      ingredients: (r.ingredients ?? []).map((i: any) => ({ name: i.name, qty: i.qty, group: i.group })),
      steps: (r.steps ?? []).map(String),
      cover: (c.path ? urls[c.path] : c.url) || own(r.thumb_url).url || '',
      step_images: art(r).map((p) => urls[p] ?? ''),
      step_times: times(r),
      yomi: yomiOf(r),
    };
  });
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
  let b: any = {};
  try { b = await req.json(); } catch { /* 空 */ }
  try {
    if (b.action === 'creators' && await isCron(req)) return json(await creators());
    if (b.action === 'guest') { const recipes = await guest(b); return recipes ? json({ recipes }) : json({ error: 'リンクが使えません' }, 403); }
    // ここから先はログイン中のふたりだけ
    const who = await fetch(SB_URL + '/auth/v1/user', {
      headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
    });
    if (!who.ok) return json({ error: 'ログインが必要です' }, 401);
    if (!(await isDuo(req))) return json({ error: 'この機能は使えません' }, 403);
    if (b.action === 'creators') return json(await creators(String(b.pick ?? '')));
    if (b.action === 'import') return json(await importRecipe(b));
    if (b.action === 'thumb') return json(await keepThumb(b));
    if (b.action === 'fridge') return json(await fridge(b));
    if (b.action === 'suggest') return json(await suggest(b));
    if (b.action === 'chat') return json(await chat(b));
    if (b.action === 'yomi') return json(await yomi(b));
    if (b.action === 'times') return json(await stepTimes(b));
    if (b.action === 'stepimg') return json(await stepImage(b));
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
