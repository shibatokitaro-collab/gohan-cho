/* おみせ帖：ふたりの画面と ゲストの画面で同じように使う道具 */
'use strict';

const BUDGET = { 1: '〜1,500円', 2: '〜3,000円', 3: '〜5,000円', 4: '5,000円〜' };
const DAYS = ['日', '月', '火', '水', '木', '金', '土'];
const RES = { none: '予約なしでOK', recommended: '予約がおすすめ', required: '要予約' };

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEnter = (e) => e.key === 'Enter' && !e.isComposing && e.keyCode !== 229;

const gSmall = (u, w = 240) => (/^https:\/\/[^/]*googleusercontent\.com\//.test(u || '') ? u.replace(/=[swh]\d[^/=]*$/, '') + '=w' + w : u);
/* ---------- いま開いてる？ ----------
   営業時間メモ（例：月火水 11:30–14:00, 17:00–23:00 / 土 11:00–22:00）を読む。読めなければ null */
function openState(p, now = new Date()) {
  const h = (p.hours || '').normalize('NFKC').replace(/(\d{1,2})時半/g, '$1:30').replace(/(\d{1,2})時(\d{1,2})分/g, (_, a, b) => `${a}:${b.padStart(2, '0')}`).replace(/(\d{1,2})時(?!間)/g, '$1:00');
  const closed = (p.closed_days || []).map(Number), dow = now.getDay(), prev = (dow + 6) % 7, t = now.getHours() * 60 + now.getMinutes();
  if (/24時間/.test(h)) return closed.includes(dow) ? { open: false } : { open: true, until: '' };
  const sched = [[], [], [], [], [], [], []]; let labelled = false, any = false, last = null;
  for (const seg of h.split(/\s*[/\n]\s*/)) {
    const times = [...seg.matchAll(/(\d{1,2}):(\d{2})\s*(?:[-–—−~〜]|から)\s*(?:翌日?)?\s*(\d{1,2}):(\d{2})/g)];
    let head = (times.length ? seg.slice(0, times[0].index) : seg).replace(/祝前?日?|定休日|営業日|曜日?|毎日|全日/g, '');
    const days = new Set();
    if (/平日/.test(head)) { [1, 2, 3, 4, 5].forEach((d) => days.add(d)); head = head.replace(/平日/g, ''); }
    head = head.replace(/([日月火水木金土])\s*[-–~〜]\s*([日月火水木金土])/g, (_, a, b) => { let i = DAYS.indexOf(a); const e = DAYS.indexOf(b); for (let n = 0; n < 7; n++) { days.add(i); if (i === e) break; i = (i + 1) % 7; } return ''; });
    [...head].forEach((c) => { const i = DAYS.indexOf(c); if (i >= 0) days.add(i); });
    if (days.size) { labelled = true; last = [...days]; }
    if (!times.length) continue;
    any = true;
    (last || [0, 1, 2, 3, 4, 5, 6]).forEach((d) => times.forEach((m) => { const o = m[1] * 60 + +m[2]; let c = m[3] * 60 + +m[4]; if (c <= o) c += 1440; sched[d].push([o, c]); }));
  }
  if (closed.includes(dow)) sched[dow] = [];
  if (closed.includes(prev)) sched[prev] = [];
  if (!any) return closed.includes(dow) ? { open: false } : null;
  const hm = (m) => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
  const hit = sched[dow].find(([o, c]) => t >= o && t < c) || sched[prev].map(([o, c]) => [o - 1440, c - 1440]).find(([, c]) => t < c && c > 0);
  if (hit) return { open: true, until: hm((hit[1] + 1440) % 1440) };
  // メモが長くて途中で切れているときは 今日の分がないだけかもしれない
  if (labelled && !sched[dow].length && !closed.includes(dow) && (p.hours || '').length >= 118) return null;
  const nx = sched[dow].filter(([o]) => o > t).sort((a, b) => a[0] - b[0])[0];
  return { open: false, next: nx ? hm(nx[0]) : '' };
}
function openBadge(p) {
  const o = openState(p); if (!o) return '';
  return o.open ? `<span class="badge open">営業中${o.until ? ` 〜${o.until}` : ''}</span>` : `<span class="badge plain">${o.next ? `${o.next}から` : 'いまは営業時間外'}</span>`;
}

function gmapsLinks(p) {
  const dest = p.lat != null ? `${p.lat},${p.lng}` : encodeURIComponent(`${p.name} ${p.address || ''}`);
  const page = p.gmaps_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.address || ''}`.trim())}`;
  return {
    walk: `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=walking`,
    transit: `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=transit`,
    page,
  };
}

// 経路・お店のページ・食べログ のボタン
function gmRow(g, tabelogUrl) {
  return `<div class="gm-row">
      <a class="gm-btn" href="${esc(g.walk)}" target="_blank" rel="noopener"><i class="ti ti-walk"></i>徒歩で経路</a>
      <a class="gm-btn" href="${esc(g.transit)}" target="_blank" rel="noopener"><i class="ti ti-train"></i>電車で経路</a>
      <a class="gm-btn" href="${esc(g.page)}" target="_blank" rel="noopener"><i class="ti ti-${tabelogUrl ? 'map-pin' : 'building-store'}"></i>${tabelogUrl ? 'Google' : 'お店のページ'}</a>
      ${tabelogUrl ? `<a class="gm-btn tb" href="${esc(tabelogUrl)}" target="_blank" rel="noopener"><i class="ti ti-tools-kitchen-2"></i>食べログ</a>` : ''}
    </div>`;
}

let toastTimer = null, toastExpire = null;
function toast(msg, actionLabel, onAction, ms = 3000, onExpire) {
  const el = $('#toast');
  if (toastExpire) { const f = toastExpire; toastExpire = null; f(); }
  clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  el.hidden = false;
  toastExpire = onExpire || null;
  if (actionLabel) {
    el.querySelector('button').onclick = () => {
      clearTimeout(toastTimer); toastExpire = null; el.hidden = true; onAction && onAction();
    };
  }
  toastTimer = setTimeout(() => {
    el.hidden = true; const f = toastExpire; toastExpire = null; f && f();
  }, ms);
}
window.addEventListener('pagehide', () => { if (toastExpire) { const f = toastExpire; toastExpire = null; f(); } });

function pinHtml(p) {
  const inner = p.status === 'went'
    ? (p.score != null ? `<b>${p.score}</b>` : '<i class="ti ti-check"></i>')
    : '<i class="ti ti-bookmark-filled"></i>';
  return `<div class="pin ${p.status}${p.hall_at ? ' hall' : ''}">${inner}</div>`;
}

// 住所から「千代田区」「市川市」などの短い地名だけ取り出す
function shortArea(addr) {
  if (!addr) return '';
  const a = addr.replace(/^(日本、?)?(〒?\d{3}-?\d{4}\s*)?/, '').replace(/^(東京都|北海道|(京都|大阪)府|.{2,3}県)/, '');
  const m = a.match(/^(.+?[市区町村])/);
  return m ? m[1].replace(/^.+?郡/, '') : a.slice(0, 8);
}

const GENRE_HINTS = [
  ['寿司', /寿司|すし/], ['焼肉', /焼肉|焼き肉|韓国/], ['ラーメン', /ラーメン|つけ麺/], ['中華', /中華|中国/],
  ['イタリアン', /イタリア|ピザ|パスタ/], ['フレンチ', /フランス|フレンチ|ビストロ/], ['カレー', /カレー|インド/],
  ['カフェ', /カフェ|喫茶|コーヒー/], ['居酒屋', /居酒屋|焼き鳥|焼鳥/], ['スイーツ', /ケーキ|菓子|デザート|ベーカリー|パン/],
  ['バー', /バー|ワイン/], ['アジア', /タイ|ベトナム|アジア/], ['和食', /和食|日本料理|そば|うどん|天ぷら|うなぎ|とんかつ|定食/], ['洋食', /洋食|ハンバーガー|ステーキ/],
];
const guessGenre = (t) => (t ? (GENRE_HINTS.find(([, re]) => re.test(t)) || [])[0] || '' : '');

// 「お母さん」「おじいちゃん」はそのまま、「けんじ」には さん を付ける
const san = (n) => (/(さん|ちゃん|くん|君|様)$/.test(n) ? n : n + 'さん');

// iPad の横向きなど：一覧と地図を並べて出す幅か（styles.css の 1000px と同じ）
const WIDE = matchMedia('(min-width:1000px)');

/* ---------- いつも最新版にする ----------
   ホーム画面のアプリは閉じても裏に残り、古いまま動き続ける。ひらいたとき・戻ってきたとき・5分ごとに 公開中の版を見て、
   新しければ読み込み直す。idle() が false（入力中・何か開いている）のあいだは待つ */
function autoUpdate(idle) {
  const sig = (doc) => [...doc.querySelectorAll('script[src*="?v="],link[rel=stylesheet][href*="?v="]')].map((x) => x.getAttribute('src') || x.getAttribute('href')).filter((u) => !/^https?:/.test(u));
  const top = (list) => Math.max(0, ...list.map((u) => +(u.match(/\?v=(\d+)/) || [])[1] || 0));
  const mine = sig(document), key = 'omise-updated';
  let last = 0, busy = false, next = '';
  const go = () => {
    if (!next || document.hidden || !idle()) return;
    try { if (sessionStorage.getItem(key) === next) return; sessionStorage.setItem(key, next); } catch { return; }   // 同じ版で2回は読み込み直さない
    location.reload();
  };
  const check = async () => {
    if (document.hidden) return;
    if (next) return go();
    if (busy || !navigator.onLine || Date.now() - last < 60000) return;
    busy = true; last = Date.now();
    try {
      const r = await fetch(location.pathname, { cache: 'reload' });
      const now = r.ok ? sig(new DOMParser().parseFromString(await r.text(), 'text/html')) : [];
      // 配信の時間差で 古い版が返ることがあるので 前に戻る切り替えはしない
      if (now.length && now.join() !== mine.join() && top(now) >= top(mine)) { next = now.join(); go(); }
    } catch { /* つながらないときは そのまま使う */ }
    busy = false;
  };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pageshow', check);
  window.addEventListener('online', check);
  setInterval(check, 5 * 60000);
  setInterval(go, 5000);
  check();
}
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');