// レシピ帖：AI の係（Gemini）
// ・import   ：YouTube・インスタ・レシピサイトのリンクや スクショから レシピを書き出す
//              レシピ動画でなければ（食べ歩きなど）動画で食べていたものを「家で作るなら」のレシピにする
// ・fridge   ：冷蔵庫の写真から 食材を読み取る
// ・suggest  ：家にあるものから 保存したレシピを選び 新しい案も出す
// ・chat     ：レシピを見ながらの相談
// ・creators ：推しの料理人の新しい動画をチェック（Supabase の予約実行から呼ばれる。ログイン不要だが1日の本数で止める）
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

// 推しの料理人（kind：recipe＝レシピ動画 / eat＝食べ歩きなど。食べていたものを家で作るなら に直す）。上ほど先に見る
const CREATORS = [
  { name: 'だれウマ', channel: 'UCmMFrO9hjeAg9RLuTSF4A2A', kind: 'recipe' },
  { name: 'リュウジ', channel: 'UCW01sMEVYQdhcvkrhbxdBpw', kind: 'recipe' },
  { name: 'ツナボーイ', channel: 'UCD-8FUA2E1FrNYxdA2QUP7Q', kind: 'recipe' },
  { name: '小澤美里', channel: 'UCv_S1DUUhXkszqvoGBmNLjg', kind: 'eat' },
];
const VIDEOS_PER_RUN = 1;
const VIDEOS_PER_DAY = 8;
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
  for (const model of GEMINI_MODELS) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
      body: JSON.stringify(payload),
    });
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
      thumb_url: 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg', recipes: (res.recipes ?? []).map(cleanRecipe).slice(0, 3),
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
  const mood = String(b.mood ?? '').slice(0, 200);
  const res = await gemini([{ text: [
    'ふたり暮らしの夜ごはんの相談です。家にある食材をなるべく使い、買い足しが少ないものを選んでください。',
    '【家にあるもの】' + (have.join('、') || '（未入力）'),
    mood ? '【きょうの気分】' + mood : '',
    '【保存してあるレシピ】（id, 料理名, 材料, 点数）',
    JSON.stringify(saved),
    '',
    'picks：保存してあるレシピから合うものを最大3つ。id と、選んだ理由（20字以内、足りない材料があれば「〇〇を買えば」）。',
    'ideas：保存していない新しい料理の案を2つ。家にあるものでほぼ作れるもの。' + RECIPE_RULES + '\nwhy は「家の〇〇と△△で」のように20字以内。',
  ].join('\n') }], {
    schema: {
      type: 'OBJECT',
      properties: {
        picks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, why: { type: 'STRING' } }, required: ['id', 'why'] } },
        ideas: { type: 'ARRAY', items: RECIPE },
      },
      required: ['picks', 'ideas'],
    },
    temp: 0.7,
  });
  const ids = new Set(saved.map((r: any) => r.id));
  return {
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
  const system = [
    'あなたは家庭料理にくわしい相談相手です。ふたり暮らしの夫婦が、YouTube やインスタで見たレシピを家で作るときの相談にのります。',
    '答えは短く、すぐ台所で使える形で。分量を変えたときは材料と分量を一覧で。代用は「できる／できない」を先に言い、味がどう変わるかも一言。',
    '見出しや太字の記号（#、**）は使わない。箇条書きは「・」で。日本語で。',
    r ? '【いま見ているレシピ】\n' + JSON.stringify(r) : '',
    have.length ? '【家にあるもの】' + have.join('、') : '',
    b.saved ? '【ふたりが保存しているレシピ】' + String(b.saved).slice(0, 2000) : '',
    b.voice ? [
      '【いまは料理中で、答えは声で読み上げます】手がふさがっているので、2〜3文の話し言葉で短く答える。記号・箇条書き・かっこは使わない。分量は「大さじ1」のように読みやすく。',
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

// ---------- 推しの料理人の新着 ----------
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

async function creators(pickId = '') {
  const seen = new Set((await db('recipe_videos?select=video_id')).map((x: any) => x.video_id));
  const todo: any[] = [], mark: any[] = [];
  const cutoff = Date.now() - VIDEO_MAX_DAYS * 86400000;
  for (const [rank, c] of CREATORS.entries()) {
    let items: any[] = [];
    try { items = await feed(c.channel); } catch (e) { console.error(e); continue; }
    for (const v of items) {
      if (!v.id || seen.has(v.id)) continue;
      const ok = Date.parse(v.published) > cutoff && (c.kind === 'recipe' || EATISH.test(v.title + ' ' + v.desc.slice(0, 500)));
      if (ok || v.id === pickId) todo.push({ ...v, creator: c.name, kind: c.kind, rank });
      else mark.push({ video_id: v.id, creator: c.name, title: v.title.slice(0, 200), status: 'skip' });
    }
  }
  if (mark.length) await db('recipe_videos', { method: 'POST', body: JSON.stringify(mark) });
  // 新しい順。同じ日なら だれウマ を先に
  todo.sort((a, b) => b.published.slice(0, 10).localeCompare(a.published.slice(0, 10)) || a.rank - b.rank);

  const since = new Date(jstToday() + 'T00:00:00+09:00').toISOString();
  const watched = await db('recipe_videos?select=video_id&status=neq.skip&created_at=gte.' + encodeURIComponent(since));
  if (!pickId && watched.length >= VIDEOS_PER_DAY) return { watched: 0, waiting: todo.length, made: 0 };

  const known = new Set((await db('recipes?select=title')).map((x: any) => norm(x.title)));
  let made = 0, done = 0;
  const log: any[] = [];
  const list = pickId ? todo.filter((v) => v.id === pickId) : todo;
  for (const v of list.slice(0, VIDEOS_PER_RUN)) {
    let res: any;
    try { res = await watchVideo(v.id, v.title, v.desc); }
    catch (e) {
      console.error(e);
      await db('recipe_videos', { method: 'POST', body: JSON.stringify([{ video_id: v.id, creator: v.creator, title: v.title.slice(0, 200), status: 'error' }]) });
      continue;
    }
    const rows = (res.recipes ?? []).map(cleanRecipe)
      .filter((r: any) => res.kind !== 'none' && r.ingredients.length && r.steps.length && !known.has(norm(r.title)))
      .slice(0, v.kind === 'eat' ? 2 : 2)
      .map((r: any) => {
        known.add(norm(r.title));
        return {
          ...r, status: 'inbox', source: 'youtube', source_url: 'https://youtu.be/' + v.id, video_id: v.id, creator: v.creator,
          thumb_url: 'https://i.ytimg.com/vi/' + v.id + '/hqdefault.jpg',
          why: res.kind === 'eat' ? (r.why || v.creator + 'さんが食べていたものを家で') : (r.why && r.why !== '動画のとおり' ? r.why : v.creator + 'さんの新しい動画'),
        };
      });
    if (rows.length) { await db('recipes', { method: 'POST', body: JSON.stringify(rows) }); made += rows.length; }
    await db('recipe_videos', { method: 'POST', body: JSON.stringify([{ video_id: v.id, creator: v.creator, title: v.title.slice(0, 200), status: 'done', found: rows.length }]) });
    log.push({ video: v.title.slice(0, 40), kind: res.kind, made: rows.map((r: any) => r.title) });
    done++;
  }
  return { watched: done, waiting: Math.max(0, todo.length - done), made, log };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b: any = {};
  try { b = await req.json(); } catch { /* 空 */ }
  try {
    if (b.action === 'creators') return json(await creators(String(b.pick ?? '')));
    // ここから先はログイン中のふたりだけ
    const who = await fetch(SB_URL + '/auth/v1/user', {
      headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
    });
    if (!who.ok) return json({ error: 'ログインが必要です' }, 401);
    if (b.action === 'import') return json(await importRecipe(b));
    if (b.action === 'fridge') return json(await fridge(b));
    if (b.action === 'suggest') return json(await suggest(b));
    if (b.action === 'chat') return json(await chat(b));
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
