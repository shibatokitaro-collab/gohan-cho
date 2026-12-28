/* 丸の内昼めし帖：おすすめの計算だけ（画面やデータの読み書きはしない） */
'use strict';
const LUX = 2000;                       // これを超えたら贅沢
const WDJ = ['日', '月', '火', '水', '木', '金', '土'];
const FAR_MIN = 20;                     // 片道がこれを超えたら遠征
const isLux = (s) => (s.price || 0) > LUX;
const hhmm = (m) => `${Math.floor(m / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`;
const toMin = (t) => { const m = String(t).match(/(翌)?(\d{1,2}):(\d{2})/); return m ? (m[1] ? 1440 : 0) + +m[2] * 60 + +m[3] : null; };
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// 料理の種類（店の説明から大まかに）
function guessKind(t) {
  t = String(t || '');
  const R = [['カレー', /カレー|curry/i], ['弁当', /弁当|惣菜/], ['麺', /そば|うどん|ラーメン|麺|パスタ|イタリア|ピザ/], ['揚げ物', /天ぷら|天丼|とんかつ|かつ|フライ/],
    ['魚', /魚|寿司|鮨|海鮮|うなぎ|あなご|鰻/], ['肉', /焼肉|牛たん|牛タン|ステーキ|焼き鳥|焼鳥|ハンバーグ|から揚げ|肉/], ['中華', /中華|中国|四川|広東|餃子/],
    ['アジア', /タイ|ベトナム|韓国|インド|アジア|エスニック|沖縄/], ['パン', /パン|サンド|ハンバーガー|バーガー|カフェ|喫茶|ベーカリー/], ['洋食', /洋食|オムライス|フレンチ|フランス|ビストロ|スペイン/], ['和食', /和食|定食|食堂|日本料理|おでん|懐石/]];
  return (R.find(([, re]) => re.test(t)) || ['その他'])[0];
}
const KINDS = ['和食', '魚', '肉', '揚げ物', '麺', 'カレー', '中華', '洋食', 'アジア', 'パン', '弁当', 'その他'];

// 料理（そばとラーメンは別のもの）。続きすぎを避けるために使う
const DISHES = [['ラーメン', /ラーメン|らーめん|中華そば|つけ麺|担々|坦々|タンメン|油そば|まぜそば/], ['カレー', /カレー|カリー/], ['焼きそば', /焼きそば/], ['そば・うどん', /そば|蕎麦|うどん/], ['パスタ', /パスタ|スパゲ|イタリア/], ['寿司・海鮮', /寿司|鮨|すし|海鮮|刺身/], ['うなぎ', /うなぎ|鰻/], ['とんかつ', /とんかつ|カツ|かつ/], ['天ぷら', /天ぷら|天丼/], ['ハンバーグ', /ハンバーグ/], ['焼き鳥', /焼き鳥|焼鳥|やきとり|親子丼/], ['焼肉・ステーキ', /焼肉|ステーキ|牛タン|牛たん/], ['ハンバーガー', /バーガー/], ['サンド・パン', /サンド|パン|ベーカリー/]];
const dishIn = (t) => DISHES.find(([, r]) => r.test(t || ''))?.[0] || null;
const dishOf = (s) => dishIn(s.genre) || dishIn(s.name) || s.kind || 'その他';
// 食べたものが書いてあれば、それを優先する
const ateDish = (l, s) => dishIn((l.dishes || []).join(' ')) || dishOf(s);
// 前の日と同じ料理か（続いてもよい料理は除く）。同じなら料理名を返す
function repeated(s, shops, o) {
  const d = dishOf(s); if (d === 'その他' || (o.again || ['ラーメン']).includes(d)) return null;
  return o.logs.some((l) => dayDiff(l.ate_on, o.today) === 1 && shops.some((x) => x.id === l.shop_id && ateDish(l, x) === d)) ? d : null;
}

// 2点の間（m）と、会社からの片道（分）。道は直線より長いので 1.3倍、ビルの出入りに 3分
function meters(a, b) {
  const r = Math.PI / 180, x = (b.lat - a.lat) * r, y = (b.lng - a.lng) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(y / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
function tripMin(s, home) {
  if (s.walk_min) return { min: s.walk_min, by: s.walk_min > FAR_MIN ? 'ride' : 'walk', sure: true };
  if (s.lat == null || !home) return { min: { 神保町: 25, 神田: 18, 日本橋: 15, 京橋: 15, 有楽町: 13, 銀座: 20 }[s.area] || 9, by: s.area === '神保町' ? 'ride' : 'walk', sure: false };
  const d = meters(home, s), walk = Math.round(d * 1.3 / 80) + 3, ride = Math.round(13 + d / 350);
  return walk <= FAR_MIN || walk <= ride ? { min: walk, by: 'walk', sure: false } : { min: ride, by: 'ride', sure: false };
}

// 「月火水木金 11:00–14:30, 17:00–22:00 / 土 11:00–15:00」→ その曜日の時間帯。わからなければ null
function openRanges(s, wd) {
  if ((s.closed_days || []).includes(wd)) return [];
  if (!s.hours) return null;
  if (/24時間/.test(s.hours)) return [[0, 1440]];
  let any = null;
  for (const part of s.hours.split(' / ')) {
    const m = part.trim().match(/^([日月火水木金土]+)\s+(.*)$/);
    if (m && !m[1].includes(WDJ[wd])) { any = any || []; continue; }
    const rs = (m ? m[2] : part).split(',').map((x) => x.split(/[–\-〜~]/).map(toMin)).filter((x) => x[0] != null && x[1] != null)
      .map(([a, b]) => [a, b <= a ? b + 1440 : b]);
    if (rs.length) return rs;
  }
  return any;
}
const slotOf = (m) => Math.max(660, Math.min(810, Math.floor(m / 30) * 30));     // 11:00〜13:30 の30分刻み
const wentAt = (l) => l.left_at ?? l.ate_at ?? null;
// お店の点数＝点数のある いちばん新しい記録
const scoreIn = (logs, id) => logs.filter((l) => l.shop_id === id && l.score != null).sort((a, b) => b.ate_on.localeCompare(a.ate_on) || String(b.created_at).localeCompare(String(a.created_at)))[0]?.score ?? null;
function waitMin(s, arrive, logs) {
  const mine = logs.filter((l) => l.shop_id === s.id && l.wait_min != null && wentAt(l) != null);
  const near = mine.filter((l) => Math.abs(slotOf(wentAt(l)) - slotOf(arrive)) <= 30);
  if (near.length) return { min: Math.round(near.reduce((a, l) => a + l.wait_min, 0) / near.length), known: true };
  return { min: s.takeout === "only" ? 4 : arrive >= 700 && arrive < 770 ? 10 : 3, known: false };
}
const EAT = { 麺: 20, カレー: 20, 弁当: 20, パン: 25, 揚げ物: 25 };

// この店に いま出たら どうなるか
function plan(s, o) {
  const trip = tripMin(s, o.home), arrive = o.now + trip.min;
  const togo = s.takeout === 'only' || (o.takeout && s.takeout === 'both');
  const w = waitMin(s, arrive, o.logs || []);
  const eat = togo ? 5 : isLux(s) ? 45 : (EAT[s.kind] || 30);
  const leave = arrive + w.min + eat;
  return { trip, arrive, togo, wait: w, eat, leave, ret: leave + trip.min, spare: o.back - leave - trip.min };
}

// 会社で働いた日の記録（新しい順）。今日の分は除く
const pastLogs = (logs, today) => logs.filter((l) => l.ate_on < today).sort((a, b) => b.ate_on.localeCompare(a.ate_on) || String(b.created_at).localeCompare(String(a.created_at)));

function hash(t) { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; }

/* o: {now, back, today:'YYYY-MM-DD', wd, home, logs, indoor, takeout, luxury, people, skip:Set} */
function rate(s, shops, o) {
  if (o.skip?.has(s.id)) return null;
  if (o.luxury ? !isLux(s) : isLux(s)) return null;
  if (o.indoor && !['yes', 'maybe'].includes(s.indoor)) return null;
  if (o.takeout && !['both', 'only'].includes(s.takeout)) return null;
  const p = plan(s, o);
  if (p.ret > o.back) return null;
  const rs = openRanges(s, o.wd);
  if (rs && !rs.some(([a, b]) => p.arrive >= a && p.arrive + p.wait.min <= b - (p.togo ? 5 : 20))) return null;
  const past = pastLogs(o.logs, o.today), mine = past.filter((l) => l.shop_id === s.id);
  const pref = o.pref?.(s.name); if (mine[0]?.verdict === 'no' || pref === 'no') return null;

  if (repeated(s, shops, o)) return null;
  const byId = new Map(shops.map((x) => [x.id, x])), okAgain = o.again || ['ラーメン'], dish = dishOf(s);
  const recent = past.filter((l) => dayDiff(l.ate_on, o.today) <= 7 && byId.has(l.shop_id)), week = recent.map((l) => byId.get(l.shop_id));
  const runArea = week[0]?.area; let run = 0; for (const x of week) { if (x.area !== runArea) break; run++; }
  const top = {}; recent.forEach((l) => { const d = ateDish(l, byId.get(l.shop_id)); if (d !== 'その他' && !okAgain.includes(d)) top[d] = (top[d] || 0) + 1; });
  const [mk, mn] = Object.entries(top).sort((a, b) => b[1] - a[1])[0] || ['', 0];

  let score = 50 + hash(o.today + s.id) * 14;
  const why = [];
  if (pref === 'want') { score += 18; why.push([27, '行きたいに入れた店', 'w']); }
  score += o.taste?.[s.kind] || 0;
  const since = mine[0] ? dayDiff(mine[0].ate_on, o.today) : null;
  if (since != null) { if (since <= 7) score -= 45; else if (since <= 14) score -= 18; }
  // 食べた日が近いほど、同じ料理は下げる（2日前は大きく、1週間前は少し）
  if (!okAgain.includes(dish)) recent.forEach((l) => { if (ateDish(l, byId.get(l.shop_id)) === dish) score -= Math.max(8, 34 - dayDiff(l.ate_on, o.today) * 5); });
  if (mn >= 2 && dish !== mk) { score += 6; why.push([30 + mn, `最近は${mk}が${mn}回。${dish === 'その他' ? '違うもの' : dish}の日に`, "k"]); }
  // きのうの流れ：贅沢した次の日は手ごろに、揚げ物の次の日は軽めに
  const y = recent.find((l) => dayDiff(l.ate_on, o.today) === 1), ys = y && byId.get(y.shop_id);
  if (ys && isLux(ys) && s.price && s.price <= 1200) { score += 12; why.push([32, '前の日は贅沢したので、手ごろに', 'y']); }
  if (ys?.kind === '揚げ物') { if (s.kind === '揚げ物') score -= 20; else if (['和食', '魚'].includes(s.kind) || dish === 'そば・うどん') { score += 8; why.push([29, '前の日は揚げ物だったので、軽めに', 'y']); } }
  if (run >= 2) { if (s.area === runArea) score -= 9 * run; else { score += 8; why.push([31 + run, `${runArea}が${run}回続いたので、${s.area}へ`, "a"]); } }
  if (mine.length && mine[0].verdict === 'again') { score += 12; if (since > 14) why.push([25, `「また行く」の店。前回は${since}日前`]); }
  const pt = scoreIn(o.logs, s.id);
  if (pt != null) { score += pt >= 70 ? 12 + (pt - 70) / 3 : pt >= 40 ? 2 : -40; if (pt >= 70 && since > 7) why.push([26, `${pt}点の店。前回は${since}日前`]); }
  if (!mine.length) {
    score += 4; why.push([12, 'まだ行っていない店']);
    const last = past.slice(0, 3);
    if (last.length === 3 && last.every((l) => past.some((q) => q.shop_id === l.shop_id && q.ate_on < l.ate_on))) { score += 16; why.push([33, '定番が続いたので、初めての店を']); }
  }
  if (p.wait.known && p.wait.min <= 3) { score += 6; why.push([20, 'この時間は、すぐ入れた店']); }
  if (o.now < 690 && mine.some((l) => l.wait_min >= 15)) { score += 14; why.push([34, '普段は並ぶ店。早い今日がねらい目']); }
  if (p.trip.min > FAR_MIN) { const free = o.back - o.now; if (free >= 75) { score += 10; why.push([28, `時間があるので、${s.area}まで遠征`]); } else score -= 15; }
  if (p.spare < 5) score -= 8;
  if (o.people >= 3 && s.small) score -= 25;
  if (isLux(s)) why.push([15, 'ちょっと贅沢の日に']);
  if (p.togo) why.push([14, '持ち帰りで、席で食べる']);
  why.push([1, `${p.spare}分の余裕で戻れる`]);
  why.sort((a, b) => b[0] - a[0]);
  return { shop: s, plan: p, score, why: why.map((x) => ({ t: x[1], k: x[2] || x[1] })), hoursKnown: !!rs };
}

// 3軒：種類と方面がなるべく重ならないように。遠征は1軒まで
function pick3(shops, o, n = 3) {
  let c = shops.map((s) => rate(s, shops, o)).filter(Boolean); const out = [];
  while (out.length < n && c.length) {
    const val = (x) => x.score - out.filter((y) => y.shop.kind === x.shop.kind).length * 22 - out.filter((y) => y.shop.area === x.shop.area).length * 9;
    c.sort((a, b) => val(b) - val(a) || String(a.shop.id).localeCompare(String(b.shop.id)));
    const x = c.shift(); out.push(x);
    if (x.plan.trip.min > FAR_MIN) c = c.filter((y) => y.plan.trip.min <= FAR_MIN);
  }
  // 理由が3軒とも同じ文にならないようにする
  const used = new Set();
  return out.map((x) => { const r = x.why.find((w) => !used.has(w.k)) || x.why[0]; used.add(r.k); return { ...x, reason: r.t }; });
}
