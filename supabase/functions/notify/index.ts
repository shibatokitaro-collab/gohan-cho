// おみせ帖：通知係
// ・お店や思い出が増えたら 相手の iPhone に知らせる（データベースから呼ばれる）
// ・おすすめが届いたら ふたりに知らせる
// ・設定画面の「試しに送る」
// 通知用の鍵は 最初に呼ばれたとき自分で作って push_keys 表にしまう（Secrets はいらない）
import webpush from 'npm:web-push@3.6.7';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const APP_URL = 'https://shibatokitaro-collab.github.io/gohan-cho/';
const FRESH_MS = 3 * 60 * 1000; // 3分より前のものは通知しない（同じ通知を何度も送らせないため）

async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(SB_URL + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: SB_KEY, authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error('db ' + r.status + ' ' + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}

let keys: { public_key: string; private_key: string } | null = null;
async function vapid() {
  if (keys) return keys;
  const rows = await db('push_keys?select=public_key,private_key&id=eq.1');
  if (rows.length) keys = rows[0];
  else {
    const k = webpush.generateVAPIDKeys();
    await db('push_keys', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ id: 1, public_key: k.publicKey, private_key: k.privateKey }) });
    const again = await db('push_keys?select=public_key,private_key&id=eq.1');
    keys = again[0];
  }
  webpush.setVapidDetails(APP_URL, keys!.public_key, keys!.private_key);
  return keys!;
}

async function nameOf(uid: string) {
  const p = await db('profiles?select=display_name&id=eq.' + uid);
  return (p[0]?.display_name || '').trim() || '相手';
}

const fresh = (t: string) => Date.now() - new Date(t).getTime() < FRESH_MS;

// filter：'all' か 'not.<uid>'（その人以外）か 'only.<uid>'
async function send(filter: string, msg: { title: string; body: string; tag?: string }) {
  await vapid();
  let q = 'push_subs?select=endpoint,p256dh,auth,user_id';
  if (filter.startsWith('not.')) q += '&user_id=neq.' + filter.slice(4);
  if (filter.startsWith('only.')) q += '&user_id=eq.' + filter.slice(5);
  const subs = await db(q);
  const payload = JSON.stringify({ ...msg, url: APP_URL });
  let ok = 0;
  await Promise.all(subs.map(async (s: { endpoint: string; p256dh: string; auth: string }) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 12 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // もう使われていない宛先は片づける
      if (code === 404 || code === 410) await db('push_subs?endpoint=eq.' + encodeURIComponent(s.endpoint), { method: 'DELETE' });
      else console.error('push', code, String((e as Error).message ?? e));
    }
  }));
  return { subs: subs.length, ok };
}

async function onEvent(b: { type?: string; id?: string }) {
  if (b.type === 'places') {
    const p = (await db('places?select=name,status,created_by,created_at,guest_by&id=eq.' + b.id))[0];
    if (p?.guest_by && fresh(p.created_at)) {
      const by = p.guest_by + (/(さん|ちゃん|くん|君|様)$/.test(p.guest_by) ? '' : 'さん');
      return send('all', { title: by + 'がお店を追加', body: '行きたいに「' + p.name + '」', tag: 'place-' + b.id });
    }
    if (!p || !p.created_by || !fresh(p.created_at)) return { skipped: true };
    const who = await nameOf(p.created_by);
    const what = p.status === 'went' ? '行ったお店' : '行きたいお店';
    return send('not.' + p.created_by, { title: who + 'さんがお店を追加', body: what + 'に「' + p.name + '」', tag: 'place-' + b.id });
  }
  if (b.type === 'visits') {
    const v = (await db('visits?select=created_by,created_at,score,places(name,created_at)&id=eq.' + b.id))[0];
    if (!v || !v.created_by || !fresh(v.created_at)) return { skipped: true };
    // お店を追加したのと同時の記録なら「お店を追加」の通知だけで足りる
    if (v.places?.created_at && fresh(v.places.created_at)) return { skipped: true };
    const who = await nameOf(v.created_by);
    const score = v.score != null ? '（' + v.score + '点）' : '';
    return send('not.' + v.created_by, { title: who + 'さんが思い出を記録', body: '「' + (v.places?.name ?? 'お店') + '」に行きました' + score, tag: 'visit-' + b.id });
  }
  if (b.type === 'recs') {
    const since = new Date(Date.now() - FRESH_MS).toISOString();
    const rs = await db('recommendations?select=name,batch,via&created_at=gte.' + encodeURIComponent(since) + '&order=created_at.desc&limit=10');
    if (!rs.length) return { skipped: true };
    const batch = rs[0].batch;
    if (batch === 'more') return { skipped: true }; // 自分で「もっと探す」を押したときは知らせない
    const same = rs.filter((r: { batch: string }) => r.batch === batch);
    const names = same.slice(0, 3).map((r: { name: string }) => r.name).join('・');
    if (batch === 'creator') {
      return send('all', { title: (same[0].via ? same[0].via + 'さんが' : '') + '行ったお店が届きました', body: names, tag: 'recs-creator' });
    }
    return send('all', { title: '今日のおすすめが届きました', body: names + (same.length > 3 ? ' ほか' : ''), tag: 'recs-daily' });
  }
  return { error: 'unknown type' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const b = await req.json().catch(() => ({}));

    if (b.action === 'event') return json(await onEvent(b));

    // ここから下はログイン中のふたりだけ
    const who = await fetch(SB_URL + '/auth/v1/user', {
      headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
    });
    if (!who.ok) return json({ error: 'ログインが必要です' }, 401);
    const user = await who.json();

    if (b.action === 'key') return json({ key: (await vapid()).public_key });
    if (b.action === 'test') {
      return json(await send('only.' + user.id, { title: 'おみせ帖', body: '通知が届きました', tag: 'test' }));
    }
    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
