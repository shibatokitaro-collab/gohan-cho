/* 実家の帖：一覧・地図・追加・記録（shop.js / map.js / data.js のあとに読む） */
'use strict';

const S = { places: [], visits: [], members: {}, home: null, edit: false, me: null, here: null, filter: 'all', ride: '', today: false, q: '', map: null, view: 'list' };
// 自転車で行く範囲（km。0 は全部）。端末ごとに覚える
let bikeKm = (() => { const v = localStorage.getItem('jikka-km'); return ['5', '10', '20', '0'].includes(v) ? +v : 10; })();
// 自転車で何分くらいか：直線距離の1.3倍を 時速15km（信号待ちこみ）で
const bikeMin = (d) => { const m = (d * 1.3) / 250; return m < 20 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5; };
const bikeTime = (d) => { const m = bikeMin(d); return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`; };
const placeById = (id) => S.places.find((p) => p.id === id);
const LISTED = (p) => p.guest === 'yes';   // お客様向けリスト。行きたい・行った とは別の印で、両方に入っていてもよい
const kindBadge = (p) => (p.kind === 'hidden' ? '<span class="badge hid">知る人ぞ知る</span>' : p.kind === 'classic' ? '<span class="badge cls">京都の定番</span>' : '');
// 食べログ 百名店：いちばん新しい年を印に、ぜんぶの年は くわしい画面に出す
const hyakuOf = (p) => (Array.isArray(p.awards) ? p.awards : []).filter((x) => x?.g && Array.isArray(x.y) && x.y.length);
const HYAKU = { en: 'Tabelog Top 100', zh: 'Tabelog百名店', tw: 'Tabelog百名店', ko: '타베로그 백명점' };
const hyakuBadge = (p, l) => { const y = Math.max(0, ...hyakuOf(p).flatMap((x) => x.y).map(Number).filter(Boolean)); return y ? `<span class="badge hyk"><i class="ti ti-award"></i>${HYAKU[l] || '食べログ百名店'} ${y}</span>` : ''; };
const KEPT = (p) => p.status === 'want' || p.status === 'went';   // 自分たちの帖に入っているお店
const PARK = { yes: '駐車場あり', near: '近くに駐車場', no: '駐車場なし' };
const bg = (u) => `background-image:url('${esc(u)}')`;
const closeBtn = '<button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button>';
const photoOf = (p) => S.visits.find((v) => v.place_id === p.id && v.photos?.length)?.photos[0] || p.photo_url || '';
const parkBadge = (p) => (p.parking ? `<span class="badge ${p.parking === 'no' ? 'nopark' : 'park'}"><i class="ti ti-parking"></i>${PARK[p.parking]}</span>` : '');
// Google と食べログの点数を並べて出す。食べログは見つかったお店だけ
const isTb = (u) => /^https:\/\/(s\.)?tabelog\.com\//.test(u || '');
const rates = (p) => (p.rating ? `<span class="badge want">Google ${Number(p.rating).toFixed(1)}${p.rating_count ? `（${p.rating_count}件）` : ''}</span>` : '')
  + (p.tabelog_score != null ? `<${isTb(p.tabelog_url) ? `a href="${esc(p.tabelog_url)}" target="_blank" rel="noopener"` : 'span'} class="badge tb">食べログ ${Number(p.tabelog_score).toFixed(2)}</${isTb(p.tabelog_url) ? 'a' : 'span'}>` : '');
const fmtDate = (s) => { if (!s) return '日付なし'; const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
const fail = (e) => { console.error(e); toast(navigator.onLine ? 'うまくいきませんでした。もう一度お願いします' : '電波がないので保存できませんでした', null, null, 5000); };

function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').hidden = $('#backdrop').hidden = false; $('#sheetBody').scrollTop = 0; }
function closeSheet() { $('#sheet').hidden = $('#backdrop').hidden = true; $('#sheetBody').innerHTML = ''; }
$('#backdrop').onclick = closeSheet;
$('#sheetBody').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

const locate = () => new Promise((res) => {
  if (!navigator.geolocation) return res(null);
  navigator.geolocation.getCurrentPosition((g) => { S.here = { lat: g.coords.latitude, lng: g.coords.longitude }; res(S.here); }, () => res(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
});

/* ---------- はじまり ---------- */
// 前回の中身を端末に控えておき、次にひらいたときは すぐ出してから 新しい中身に入れかえる（家族のリンクのときだけ）
const SNAP = LINK ? 'jikka-snap-' + LINK.slice(0, 12) : '';
function saveSnap() { if (!SNAP) return; try { localStorage.setItem(SNAP, JSON.stringify({ v: 1, db: DB.memo(), d: { places: S.places, visits: S.visits, members: S.members, home: S.home, taste: S.taste, edit: S.edit, me: S.me } })); } catch { try { localStorage.removeItem(SNAP); } catch { /* 使えない */ } } }
function readSnap() { if (!SNAP) return false; try { const s = JSON.parse(localStorage.getItem(SNAP)); if (s?.v !== 1) return false; DB.recall(s.db, s.d); s.d.places.forEach((p) => { p.genre = genreNow(p); }); Object.assign(S, s.d); return true; } catch { return false; } }
const dropSnap = () => { try { localStorage.removeItem(SNAP); } catch { /* 使えない */ } };
// あとから始めた読みこみだけを使う（古い中身で 上書きしない）。保存の途中のものは 上から重ねる
let seq = 0, latest = null, saving = 0, chain = Promise.resolve(); const pend = new Map();
function reload() {
  const n = ++seq;
  return latest = (async () => {
    const d = await DB.load(); if (n !== seq) return latest;
    d.places.forEach((p) => { if (pend.has(p.id)) Object.assign(p, pend.get(p.id)); });
    d.places = d.places.map((p) => ({ ...p, genre: genreNow(p) }));   // 前の分類は いまの分類に読みかえて出す
    Object.assign(S, d); saveSnap(); render();
  })();
}
// 画面を先に変えて、保存はうしろで順番に。だめだったら元に戻す
function put(id, row) {
  const p = placeById(id); if (!p) return;
  const back = Object.fromEntries(Object.keys(row).map((k) => [k, p[k] ?? null]));
  Object.assign(p, row); pend.set(id, { ...pend.get(id), ...row }); saving++; render();
  chain = chain.then(() => DB.savePlace(row, id)).catch((e) => { pend.delete(id); const q = placeById(id); if (q) Object.assign(q, back); render(); fail(e); })
    .then(() => { if (!--saving) { pend.clear(); reload().catch((e) => console.warn('reload', e)); } });
}
async function begin() {
  $('#login').hidden = true; $('#app').hidden = false; $('#demoBar').hidden = !DEMO;
  try { await reload(); } catch (e) {
    console.error(e);
    if (LINK && S.quick && (!navigator.onLine || /fetch|network|load failed/i.test(e.message || ''))) { toast('電波が届かないので、前回の内容を出しています', null, null, 5000); return; }
    if (LINK) { const net = !navigator.onLine || /fetch|network|load failed/i.test(e.message || ''); if (!net) await sb.auth.signOut({ scope: 'local' }).catch(() => {}); return linkTrouble(!net); }
    $('#list').innerHTML = `<div class="empty"><i class="ti ti-lock"></i>この帖をひらけませんでした。<br>${esc(e.message || '')}</div>`; return;
  }
  $('#addBtn').hidden = !S.edit; $('#toApp').hidden = S.edit && !(LINK && Object.keys(localStorage).some((k) => /^sb-[a-z0-9]+-auth-token$/.test(k)));   // ふたりの端末でだけ「ふたりの帖へ」を出す
  const pid = new URLSearchParams(location.search).get('p'); if (!pid) welcome();
  if (pid) { openPlace(pid); history.replaceState(null, '', location.pathname + location.hash); }   // おみせ帖の地図から来たとき
  Promise.all([fillFood(), fillTabelog()]).then(keepFull);
  await MapKit.ready;
}
function linkTrouble(dead) {
  if (dead) { dropSnap(); Object.assign(S, { places: [], visits: [], edit: false }); render(); $('#tabs').hidden = true; }
  $('#addBtn').hidden = true;
  $('#list').innerHTML = `<div class="empty"><i class="ti ti-${dead ? 'link-off' : 'wifi-off'}"></i>${dead ? 'このリンクは使えなくなりました。<br>新しいリンクを送ってもらってください' : 'ひらけませんでした。<br>電波のよいところで、もう一度どうぞ'}<br><button class="btn line" id="lkR" style="margin-top:14px">もう一度ひらく</button></div>`;
  $('#lkR').onclick = () => location.reload();
}
/* ---------- はじめての案内 ---------- */
const ALONE = navigator.standalone || matchMedia('(display-mode: standalone)').matches, IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent), IN_LINE = / Line\//i.test(navigator.userAgent);
const once = (k) => { try { if (localStorage.getItem(k)) return false; localStorage.setItem(k, '1'); return true; } catch { return false; } };
// Safari で初めて → ホーム画面に置く案内。置いたアイコンで初めて → 使い方（覚えている場所が Safari とアイコンで別なので、この順なら2度見せずにすむ）
function welcome() {
  if (!S.edit || !(LINK || DEMO)) return;
  if (LINK && IN_LINE) {
    const d = document.createElement('div'); d.className = 'home-tip';
    d.innerHTML = '<b>Safari でひらくと、ホーム画面に置けます</b><p>画面のメニューから「ブラウザで開く」を押してください。</p>'; $('#demoBar').after(d); return;
  }
  if (LINK && IPHONE && !ALONE && (once('jikka-tip') || new URLSearchParams(location.search).has('home'))) return openHome(true);
  if (once('jikka-guide')) Tour.start();
}
function openHome(first) {
  const li = (n, icon, t, sub = '') => `<li><b class="n">${n}</b><i class="ti ti-${icon}"></i><span>${t}${sub ? `<small>${sub}</small>` : ''}</span></li>`;
  openSheet(`<div class="sheet-title"><h2>ホーム画面に置く</h2>${closeBtn}</div><p>一度置くと、次からはアイコンを押すだけでひらけます。</p>
    <ol class="steps">${li(1, 'share-2', '共有ボタンを押す', '画面の下か上にあります。見えないときは「…」を押して「共有」')}${li(2, 'square-plus', '「ホーム画面に追加」を選ぶ', '見えないときは、下へ動かすか「もっと見る」')}${li(3, 'check', '右上の「追加」を押す')}</ol>
    ${DEMO ? '<p class="hint">これはお試し版です。実際に置くのは、送られてきたリンクをひらいた画面からにしてください。</p>' : ALONE ? '<p class="hint">いまは、ホーム画面のアイコンからひらいています。</p>' : '<p class="hint">このあと、ホーム画面にできた「' + document.querySelector('meta[name="apple-mobile-web-app-title"]').content + '」からひらいてください。アイコンのリンクは家族専用なので、ほかの人には送らないでください。</p>'}
    ${first ? '<button class="btn ghost block" id="hL">あとにして、このまま使う</button>' : ''}`);
  if ($('#hL')) $('#hL').onclick = () => { closeSheet(); if (once('jikka-guide')) Tour.start(); };
}
async function init() {
  if (DEMO) return begin();
  if (readSnap()) { S.quick = true; $('#app').hidden = false; $('#addBtn').hidden = !S.edit; render(); }
  const { data } = await sb.auth.getSession();
  if (data.session) return begin();
  if (LINK) {
    $('#app').hidden = false; if (!S.quick) $('#list').innerHTML = '<div class="empty"><i class="ti ti-loader-2 spin"></i>ひらいています</div>';
    try { await enterByLink(); } catch (e) { console.error(e); if (e.message !== 'dead' && S.quick) return toast('電波が届かないので、前回の内容を出しています', null, null, 5000); return linkTrouble(e.message === 'dead'); }
    return begin();
  }
  $('#login').hidden = false;
}
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault(); const f = new FormData(e.target), b = $('button', e.target); b.disabled = true; $('#loginErr').hidden = true;
  const { error } = await sb.auth.signInWithPassword({ email: f.get('email').trim(), password: f.get('password') });
  b.disabled = false;
  if (error) { $('#loginErr').textContent = 'メールアドレスかパスワードが違うようです。'; $('#loginErr').hidden = false; return; }
  e.target.reset(); begin();
};

/* ---------- 一覧と地図 ---------- */
function shown() {
  let xs = S.places.filter((p) => (S.filter === 'guest' ? LISTED(p) : S.filter === 'all' ? KEPT(p) || LISTED(p) : p.status === S.filter));
  if (S.q) xs = xs.filter((p) => [p.name, p.genre, p.address, p.memo].join(' ').toLowerCase().includes(S.q.toLowerCase()));
  if (S.today) xs = xs.filter((p) => !isGone(p) && !offToday(p));   // 営業時間が分からないお店は 消さずに「未確認」と付ける
  const base = S.home || S.here;
  if (S.ride && base) {
    xs = xs.filter((p) => p.lat != null).map((p) => ({ p, d: distM(base, p) })).filter((x) => S.ride === 'car' || !bikeKm || x.d <= bikeKm * 1000).sort((a, b) => a.d - b.d).map((x) => x.p);
  }
  return xs;
}
function card(p) {
  const base = S.home || S.here, ph = photoOf(p);
  const far = S.ride && base && p.lat != null ? `<span class="badge plain">${(distM(base, p) / 1000).toFixed(1)}km${S.ride === 'bike' ? ` · 約${bikeTime(distM(base, p))}` : ''}</span>` : '';
  return `<button class="card pcard${isGone(p) ? ' is-gone' : ''}" data-id="${p.id}"><div class="thumb ${p.status}"${pho(ph, 240)}>${phoIn(ph, 240, `<span class="emo">${emoji(p.genre)}</span>`)}</div>
    <div class="info"><div class="name">${esc(p.name)}</div><div class="meta">${esc([p.genre, shortArea(p.address)].filter(Boolean).join(' · '))}</div>
    <div class="tags">${stateMark(p) || (S.today ? openBadge(p) || '<span class="badge plain">営業時間は未確認</span>' : '')}${hyakuBadge(p)}${far}${p.status === 'want' ? '<span class="badge want">行きたい</span>' : ''}${LISTED(p) ? '<span class="badge gd">お客様向け</span>' : ''}${S.ride === 'bike' ? '' : parkBadge(p)}</div></div>
    ${p.status === 'went' && p.score != null ? `<div class="score">${p.score}<small>点</small></div>` : ''}</button>`;
}
function render() {
  const xs = shown();
  $('#list').innerHTML = xs.map(card).join('') || `<div class="empty"><i class="ti ti-tools-kitchen-2"></i>${S.ride === 'bike' && bikeKm ? `${bikeKm}km以内のお店はまだありません` : S.q ? '見つかりませんでした' : S.today ? '今日営業しているお店はありません' : 'まだお店がありません。下の＋から追加できます'}</div>`;
  $('#rideNote').hidden = !S.ride; $('#rideKm').hidden = S.ride !== 'bike';
  $$('button', $('#rideKm')).forEach((b) => b.classList.toggle('on', +b.dataset.v === bikeKm));
  $('#rideNote').textContent = S.ride === 'bike' ? `${S.home ? '家' : '今いる場所'}から近い順（直線距離。時間は目安）` : `${S.home ? '家' : '今いる場所'}から近い順です（直線距離）`;
  if (S.view === 'map') drawMap();
  drawCount(); if (S.view === 'recs') renderRecs();
  if (typeof renderGuide === 'function' && S.view === 'guide') renderGuide();
}
function drawMap(fit) {
  const xs = shown().filter((p) => p.lat != null);
  if (!S.map) { S.map = MapKit.create($('#map'), { center: [35.0037, 135.769], zoom: 13, credit: true }); fit = true; }
  S.map.setPins(xs.map((p) => ({ lat: p.lat, lng: p.lng, html: pinHtml(p), status: p.status, title: p.name, onClick: () => openPlace(p.id) })));
  if (fit) S.map.fit(xs, { maxZoom: 15, padding: 60 });
}
$('#tabs').onclick = (e) => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); };
async function setView(k) {
  if (k === 'recs' && S.view !== 'recs') { R.done.clear(); R.order = []; }
  S.view = k;
  $$('.tab', $('#tabs')).forEach((x) => x.classList.toggle('on', x.dataset.view === k));
  $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + S.view; });
  if (S.view === 'map') { await MapKit.ready; drawMap(); S.map.resize(); } else render();
}
$('#locBtn').onclick = async () => { const h = await locate(); if (h) { S.map.me(h); S.map.setView(h, 15); } else toast('今いる場所を読めませんでした'); };
$('#q').oninput = (e) => { S.q = e.target.value.trim(); render(); };
$('#filter').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.filter = b.dataset.v; $$('button', $('#filter')).forEach((x) => x.classList.toggle('on', x === b)); render(); };
$('#today').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.today = !S.today; b.classList.toggle('on', S.today); b.setAttribute('aria-pressed', S.today); render(); };
$('#rideKm').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; bikeKm = +b.dataset.v; localStorage.setItem('jikka-km', b.dataset.v); render(); };
$('#ride').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const v = S.ride === b.dataset.v ? '' : b.dataset.v;
  if (v && !S.home && !S.here && !(await locate())) return toast('設定で「家の場所」を決めると使えます', null, null, 4000);
  S.ride = v; $$('button', $('#ride')).forEach((x) => x.classList.toggle('on', x.dataset.v === S.ride)); render();
};
$('#list').onclick = (e) => { const c = e.target.closest('[data-id]'); if (c) openPlace(c.dataset.id); };

/* ---------- お店 ---------- */
// 自転車と車で何分くらいか。直線距離からの目安（車は 道のりを1.4倍、街なかを時速20kmで計算して、乗り降りに3分足す）
const carMin = (d) => { const m = 3 + (d * 1.4) / 333; return m < 10 ? Math.round(m) : Math.round(m / 5) * 5; };
const minText = (m) => (m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`);
function awayOf(p) {
  if (p.lat == null) return ''; const base = S.home || S.here;
  if (!base) return '<button class="away ask" id="awB"><i class="ti ti-current-location"></i>今いる場所から何分か見る</button>';
  const d = distM(base, p);
  return `<div class="away"><span>${S.home ? '家' : '今いる場所'}から</span><b><i class="ti ti-bike"></i>自転車 約${bikeTime(d)}</b><b><i class="ti ti-car"></i>車 約${minText(carMin(d))}</b></div>`;
}
const dirLinks = (p) => {
  return `${awayOf(p)}<div class="gm-row"><a class="gm-btn" href="${esc(gmapsLinks(p).page)}" target="_blank" rel="noopener"><i class="ti ti-map-pin"></i>地図・行き方</a>${telOf(p) ? `<a class="gm-btn" href="${telOf(p)}"><i class="ti ti-phone"></i>電話</a>` : ''}</div>`;
};
/* お店のくわしい情報：持っているものだけを出す（ない項目は出さない） */
const about = (p) => { const x = `${p.pitch ? `<p>${esc(p.pitch)}</p>` : ''}${p.reason ? `<div class="reason">${esc(p.reason)}</div>` : ''}`; return x && `<div class="about">${x}</div>`; };
const dishesOf = (p) => { const m = (Array.isArray(p.menu) ? p.menu : []).filter((x) => x?.n); return [...(p.dish && !m.some((x) => x.n.includes(p.dish) || p.dish.includes(x.n)) ? [{ n: p.dish }] : []), ...m].slice(0, 5); };
const tbMenu = (p) => (/^https:\/\/tabelog\.com\/[a-z]+\/A\d+\/A\d+\/\d+\/$/.test(p.tabelog_url || '') ? p.tabelog_url + 'dtlmenu/' : '');
const asked = new Map();   // 調べているお店：busy 調べ中 / done 終わった（だめだったときも この画面のあいだは もう聞かない）
// ひらいたお店のメニューと予算を 1回だけ調べる（調べたことは帖に残り、次からはすぐ出る）
async function openFacts(p) {
  if ((p.menu_at && (p.awards_at || !p.tabelog_url)) || !S.edit || asked.has(p.id)) return; asked.set(p.id, 'busy');
  let got = null; try { got = await DB.menu(p.id); } catch (e) { console.warn('menu', e); }
  asked.set(p.id, 'done'); const now = placeById(p.id) || p; if (got?.menu_at || got?.awards_at) { Object.assign(now, got); if (hyakuOf(got).length && $('#sheetBody [data-facts]')?.dataset.facts === p.id && !$('#sheetBody .hyk')) $('#sheetBody .d-meta')?.insertAdjacentHTML('beforeend', hyakuBadge(now)); }
  const box = $('#sheetBody [data-facts]'); if (box?.dataset.facts === p.id) box.innerHTML = factsIn(now);
}
const facts = (p) => `<div data-facts="${p.id}">${factsIn(p)}</div>`;
function factsIn(p) {
  const day = '日月火水木金土', now = day[new Date().getDay()], off = (p.closed_days || []).map((d) => day[d]).filter(Boolean);
  const days = (l) => (l.match(/^[日月火水木金土]+(?= )/) || [''])[0];
  const hrs = (p.hours || '').split(/\s+\/\s+/).filter(Boolean).map((l) => { const d = days(l), t = esc(d ? l.slice(d.length + 1) : l); return `<div class="${d.includes(now) ? 'now' : ''}">${d ? `<span>${d.length === 7 ? '毎日' : [...d].join('・')}</span>` : ''}${t}</div>`; }).join('');
  const ds = dishesOf(p), wait = !p.menu_at && S.edit && asked.get(p.id) !== 'done' ? '<span class="wait">調べています…</span>' : '';
  const pair = [['メニュー', ds.map((x) => `<div>${esc(x.n)}${Number(x.p) > 0 ? `<b class="yen">${Number(x.p).toLocaleString()}円</b>` : ''}</div>`).join('') + wait + (tbMenu(p) ? `<a href="${esc(tbMenu(p))}" target="_blank" rel="noopener">食べログで品書きを見る</a>` : '')],
    ['予算', esc(p.budget || '')]].filter((x) => x[1]);   // メニューと予算は 横に並べる
  const rows = [['百名店', hyakuOf(p).map((x) => `<div>${esc(x.g)}<span class="yrs">${x.y.map(Number).filter(Boolean).join('・')}</span></div>`).join('')], ['営業時間', hrs], ['定休日', off.length && off.length < 7 ? off.join('・') : ''], ['場所', [esc(nearSpot(p, '')), esc(p.address || '')].filter(Boolean).join('<br>')]].filter((x) => x[1]);
  const note = [p.checked_at ? `${fmtDate(p.checked_at.slice(0, 10))} に Google で確認。祝日や年末年始は変わることがあります` : '', ds.length || p.budget ? 'メニューは口コミから、予算は Google の目安です。値段は変わっていることがあります' : ''].filter(Boolean);
  return rows.length || pair.length ? `${pair.length ? `<div class="pair">${pair.map(([k, v]) => `<div><h4>${k}</h4>${v}</div>`).join('')}</div>` : ''}<dl class="facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${note.length ? `<p class="hint">${note.join('。')}</p>` : ''}` : '';
}
function openPlace(id) {
  const p = placeById(id); if (!p) return;
  const vs = S.visits.filter((v) => v.place_id === id), ph = photoOf(p);
  openSheet(`<div class="d-head"><div class="grow"><h2>${esc(p.name)}</h2><div class="d-meta">${p.genre ? `<span class="badge plain">${esc(p.genre)}</span>` : ''}${p.reserve ? '<span class="badge plain">要予約</span>' : ''}${stateBadge(p)}${hyakuBadge(p)}${kindBadge(p)}${S.edit ? `<button class="badge pkb ${p.parking === 'no' ? 'nopark' : p.parking ? 'park' : 'plain'}" id="pkB" aria-expanded="false"><i class="ti ti-parking"></i>${p.parking ? PARK[p.parking] : '駐車場は？'}<i class="ti ti-pencil"></i></button>` : parkBadge(p)}${rates(p)}</div></div>
      ${p.score != null ? `<div class="d-score"><div class="score">${p.score}<small>点</small></div></div>` : ''}${closeBtn}</div>
    ${S.edit ? `<div class="choice" id="pk" hidden>${Object.entries(PARK).map(([k, l]) => `<button data-v="${k}" class="${p.parking === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
    ${ph ? `<div class="d-pic"${pho(ph)}></div>${ph === p.photo_url && p.photo_by ? `<p class="hint cr">写真：${esc(p.photo_by)}（Google）</p>` : ''}` : ''}
    ${about(p)}
    ${dirLinks(p)}
    ${facts(p)}
    ${S.edit ? `<button class="btn primary block" id="went"><i class="ti ti-check"></i>${vs.length ? 'また行った' : '行った'}</button>
    <div class="field" style="margin-top:14px"><span>入れるリスト</span><div id="ls">${into(p)}</div>${p.guided ? `<p class="hint">お客様に${p.guided}回紹介しました</p>` : ''}</div>` : ''}
    ${p.memo ? `<p>${esc(p.memo)}</p>` : ''}
    ${p.via || p.ref_url ? `<p class="small muted">${p.via ? esc(p.via) + ' の紹介 ' : ''}${/^https:\/\//.test(p.ref_url || '') ? `<a href="${esc(p.ref_url)}" target="_blank" rel="noopener">元の投稿</a>` : ''}</p>` : ''}
    ${vs.length ? `<h3 class="section-h">行った記録</h3>` : ''}
    ${vs.map((v) => `<div class="visit"><b>${fmtDate(v.visited_on)}</b>${v.score != null ? ` · ${v.score}点` : ''}${S.members[v.created_by] ? `<span class="small muted">（${esc(S.members[v.created_by])}）</span>` : ''}${v.comment ? `<div>${esc(v.comment)}</div>` : ''}${v.photos?.length ? `<div class="vpics">${v.photos.map((u) => `<div style="${bg(u)}"></div>`).join('')}</div>` : ''}</div>`).join('')}
    <a class="btn ghost block" href="${instaUrl(p)}" target="_blank" rel="noopener"><i class="ti ti-brand-instagram"></i>インスタでもっと写真を見る</a>
    ${S.edit && (KEPT(p) || LISTED(p)) ? '<button class="btn ghost block" id="del"><i class="ti ti-trash"></i>このお店を消す</button>' : ''}`);
  openFacts(p);
  if ($('#awB')) $('#awB').onclick = async () => { if (await locate()) openPlace(id); else toast('今いる場所を読めませんでした'); };
  if (!S.edit) return;
  $('#pkB').onclick = (e) => { const x = $('#pk'); x.hidden = !x.hidden; e.currentTarget.setAttribute('aria-expanded', !x.hidden); };
  $('#went').onclick = () => visitForm(p);
  $('#pk').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    try { await DB.savePlace({ parking: b.dataset.v }, id); await reload(); openPlace(id); } catch (x) { fail(x); }
  };
  if ($('#del')) $('#del').onclick = (e) => {
    const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.innerHTML = '記録ごと消えて戻せません。消しますか？'; return; }
    DB.delPlace(id).then(reload).then(() => { closeSheet(); toast('消しました'); }).catch(fail);
  };
}

/* ---------- 記録と点数（くらべて決める） ---------- */
async function shrink(file, max) {
  const u = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = u; await i.decode();
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
  } finally { URL.revokeObjectURL(u); }
}
const shrinkAll = (fs) => Promise.all(fs.map((f) => shrink(f, DEMO ? 360 : 1600)));
async function saveVisit(p, v, score) {
  await DB.saveVisit({ place_id: p.id, visited_on: v.date || null, score, comment: v.comment || null }, await shrinkAll(v.files));
  // お店の点数は いちばん新しい記録の点数
  const last = S.visits.filter((x) => x.place_id === p.id && x.score != null).map((x) => x.visited_on || '').sort().pop();
  await DB.savePlace({ status: 'went', ...(score != null && (last == null || (v.date || '') >= last) ? { score } : {}) }, p.id);
}
function visitForm(p, v = { date: today(), comment: '', files: [] }) {
  openSheet(`<div class="sheet-title"><h2>行った記録</h2>${closeBtn}</div><p class="muted">${esc(p.name)}</p><div class="form">
    <label class="field"><span>行った日</span><input type="date" id="vD" max="${today()}" value="${v.date || ''}"></label>
    <label class="field"><span>ひとこと</span><textarea id="vC" placeholder="どうだった？">${esc(v.comment)}</textarea></label>
    <label class="btn line block"><i class="ti ti-camera-plus"></i><span id="vN">${v.files.length ? `写真${v.files.length}枚` : '写真を選ぶ'}</span><input type="file" id="vF" accept="image/*" multiple hidden></label>
    <button class="btn primary block" id="vS"><i class="ti ti-arrows-left-right"></i>くらべて点数をつける</button><button class="btn ghost block" id="v0">点数なしで保存</button></div>`);
  const keep = () => { v.date = $('#vD').value; v.comment = $('#vC').value.trim(); };
  let touched = false; $('#vD').onchange = () => { touched = true; };
  $('#vF').onchange = async (e) => {
    v.files = [...e.target.files]; $('#vN').textContent = `写真${v.files.length}枚`;
    const d = (await Promise.all(v.files.map(photoExif))).map((x) => x.date).filter((x) => x && x <= today()).sort()[0];
    if (d && !touched && $('#vD')) { $('#vD').value = d; toast('写真の撮影日にしました'); }
  };
  $('#vS').onclick = () => { keep(); compare(p, v); };
  $('#v0').onclick = async (e) => { e.currentTarget.disabled = true; keep(); try { await saveVisit(p, v, null); await reload(); openPlace(p.id); toast('記録しました'); } catch (x) { fail(x); visitForm(p, v); } };
}
function compare(p, v) {
  const B = [['最高だった', 70, 100, 'ti-mood-heart'], ['よかった', 40, 69, 'ti-mood-smile'], ['いまいち', 0, 39, 'ti-mood-empty']];
  openSheet(`<div class="sheet-title"><h2>点数をつける</h2>${closeBtn}</div><p class="cmp-q">${esc(p.name)}はどうだった？</p><div class="bucket">${B.map((b, i) => `<button data-b="${i}"><i class="ti ${b[3]}"></i><span><b>${b[0]}</b><span class="small muted">${b[1]}〜${b[2]}点のあたり</span></span></button>`).join('')}</div>`);
  $$('[data-b]', $('#sheetBody')).forEach((x) => { x.onclick = () => {
    const [, min, max] = B[x.dataset.b];
    const L = S.places.filter((o) => o.id !== p.id && o.status === 'went' && o.score >= min && o.score <= max && o.score != null).sort((a, b) => b.score - a.score);
    let lo = 0, hi = L.length;
    const finish = (tie) => {
      let s = tie ?? Math.round(((lo > 0 ? L[lo - 1].score : max) + (lo < L.length ? L[lo].score : min)) / 2);
      openSheet(`<div class="sheet-title"><h2>家族の点数</h2>${closeBtn}</div><div class="big-score"><span id="cV">${s}</span><small>点</small></div><input type="range" min="0" max="100" value="${s}" id="cR" aria-label="点数の微調整"><p class="hint" style="text-align:center">スライダーで微調整できます</p><button class="btn primary block" id="cS">この点数で保存</button>`);
      $('#cR').oninput = (e) => { s = +e.target.value; $('#cV').textContent = s; };
      $('#cS').onclick = async (e) => { e.currentTarget.disabled = true; try { await saveVisit(p, v, s); await reload(); openPlace(p.id); toast(`${s}点で記録しました`); } catch (y) { fail(y); finish(s); } };
    };
    const step = () => {
      if (lo >= hi) return finish();
      const m = (lo + hi) >> 1, o = L[m], pic = (q) => { const u = photoOf(q); return `<div class="thumb went"${pho(u, 240)}>${phoIn(u, 240, emoji(q.genre))}</div>`; };
      openSheet(`<div class="sheet-title"><h2>どっちが良かった？</h2>${closeBtn}</div><div class="vs"><button class="vs-card new" id="cN">${pic(p)}<b>${esc(p.name)}</b><span class="badge went">今回</span></button><span class="vs-mid">VS</span><button class="vs-card" id="cO">${pic(o)}<b>${esc(o.name)}</b><span class="small muted">${o.score}点</span></button></div><button class="btn ghost block" id="cT" style="margin-top:12px">同じくらい</button>`);
      $('#cN').onclick = () => { hi = m; step(); }; $('#cO').onclick = () => { lo = m + 1; step(); }; $('#cT').onclick = () => finish(o.score);
    };
    step();
  }; });
}

/* ---------- 追加 ---------- */
$('#addBtn').onclick = () => {
  openSheet(`<div class="sheet-title"><h2>お店を追加</h2>${closeBtn}</div><div class="add-ways">
    <div class="search"><i class="ti ti-search"></i><input id="aQ" type="search" enterkeyhint="search" placeholder="店名で探す" aria-label="店名で探す。お店のリンクも貼れます"><button type="button" class="paste" id="aL"><i class="ti ti-clipboard"></i>リンクを貼る</button></div><p class="hint add-note">食べログ・Googleマップのお店のリンクも使えます</p><div class="geo-results" id="aR"></div>
    <label class="way"><i class="ti ti-photo-search"></i><span><b>撮った写真から、行った店を追加</b><span>日付と場所を読み取ります。前の写真もまとめて選べます</span></span><input type="file" id="aP" accept="image/*" multiple hidden></label>
    <label class="way"><i class="ti ti-brand-instagram"></i><span><b>インスタのスクショから追加</b><span>店名を読み取って、行きたい・お客様向けリストに入れます。好みの手がかりにもなります</span></span><input type="file" id="aI" accept="image/*" hidden></label>
    <button type="button" class="way" id="aG"><i class="ti ti-map-pin-plus"></i><span><b>Googleマップに保存したお店を、まとめて追加</b><span>お気に入りやスターをつけたお店を、一度に入れられます</span></span></button></div>`);
  $('#aQ').onkeydown = async (e) => {
    if (!isEnter(e)) return; const q = e.target.value.trim(); if (!q) return;
    if (/https?:\/\//.test(q)) return fromLink(q);
    $('#aR').innerHTML = '<p class="hint">探しています…</p>';
    try { const c = S.here || S.home || { lat: 35.0037, lng: 135.769 }; const d = await DB.find({ action: 'search', q, lat: c.lat, lng: c.lng }); results([...(d.alt ? [d.alt] : []), ...(d.places || [])], q, {}); } catch (x) { fail(x); results([], q, {}); }
  };
  $('#aQ').onpaste = (e) => { const t = e.clipboardData?.getData('text') || ''; if (/https?:\/\//.test(t)) { e.preventDefault(); e.target.value = t.trim(); fromLink(t); } };
  $('#aL').onclick = async () => {
    let t = ''; try { t = await navigator.clipboard.readText(); } catch { /* 許可されないときは 欄に貼ってもらう */ }
    if (/https?:\/\//.test(t)) { $('#aQ').value = t.trim(); return fromLink(t); }
    $('#aR').innerHTML = `<p class="hint">${t ? 'コピーされているのは、リンクではないようです。お店のページで「共有」→「コピー」してから、もう一度押してください' : '貼り付けられませんでした。お店のページで「共有」→「コピー」してから もう一度押すか、欄を長押しして「ペースト」を選んでください'}</p>`;
  };
  $('#aP').onchange = (e) => fromPhotos([...e.target.files]);
  $('#aI').onchange = (e) => fromInsta(e.target.files[0]);
  $('#aG').onclick = openGmaps;
};
function results(ps, q, extra) {
  const box = $('#aR'); if (!box) return;
  box.innerHTML = ps.map((p, i) => `<button data-i="${i}">${esc(p.name)}<small>${esc(p.address || '')}</small></button>`).join('') + (q ? `<button data-i="-1">「${esc(q)}」の名前だけで追加<small>場所はあとで分かります</small></button>` : '');
  $$('button', box).forEach((b) => { b.onclick = () => addForm(ps[b.dataset.i] || { name: q }, extra); });
}
const shopRow = (s) => ({ name: s.name, ...(/^[\w-]{10,}$/.test(s.id || '') ? { place_id: s.id } : {}), lat: s.lat ?? null, lng: s.lng ?? null, address: s.address || null, genre: s.genre && ALLG.some((g) => g.k === s.genre) ? s.genre : genreOf(`${s.type || ''} ${s.name}`) || null, gmaps_url: s.gmaps_url || null, hours: s.hours || null, closed_days: s.closed_days || [] });
const same = (s) => S.places.find((p) => p.name === s.name && (p.lat == null || s.lat == null || distM(p, s) < 200));
// 写真と営業時間は 保存したあとに うしろで足す
async function enrich(id, s) {
  if (DEMO || s.lat == null) return;
  try {
    const [, f] = await Promise.all([DB.look(id).catch((e) => console.warn('look', e)), DB.find({ action: 'photo', name: s.name, lat: s.lat, lng: s.lng }).catch(() => ({}))]);
    const row = { ...(f.url ? { photo_url: f.url, photo_by: f.by || null, photo_food: f.food ?? null } : {}) };
    if (Object.keys(row).length) await DB.savePlace(row, id);
    await reload();
  } catch (e) { console.warn('enrich', e); }
}
async function addPlace(s, row) { const id = await DB.savePlace({ ...shopRow(s), ...row }); enrich(id, s); return id; }
function addForm(s, extra) {
  const old = same(s); if (old && (KEPT(old) || LISTED(old))) { toast('もう入っています'); return openPlace(old.id); }
  const r = shopRow(s); let st = extra.status === 'pool' ? '' : 'want', gd = extra.status === 'pool', g = r.genre;
  openSheet(`<div class="sheet-title"><h2>${esc(s.name)}</h2>${closeBtn}</div><div class="form">
    <div class="field"><span>どのリストに入れる？（両方でもかまいません）</span><div class="choice coral" id="fS"><button data-v="want">行きたいリスト</button><button data-v="went">行った</button><button data-v="guest">お客様向けリスト</button></div></div>
    <div class="field"><span>ジャンル</span><select id="fG" class="pick" aria-label="ジャンル"><option value="">えらぶ</option>${genreOpts()}</select></div>
    <label class="field"><span>お客様に伝えるひとこと</span><input id="fP" maxlength="60" placeholder="例：だしがおいしい、うどんのお店です" value="${esc(old?.pitch || '')}"></label>
    <label class="field"><span>メモ</span><input id="fM" value="${esc(old?.memo || '')}"></label><button class="btn primary block" id="fOk">追加</button></div>`);
  const paint = () => { $$('#fS button').forEach((b) => b.classList.toggle('on', b.dataset.v === 'guest' ? gd : b.dataset.v === st)); $('#fOk').disabled = !st && !gd; $('#fG').value = g || ''; };
  paint();
  $('#fS').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.v === 'guest') gd = !gd; else st = st === b.dataset.v ? '' : b.dataset.v; paint(); };
  $('#fG').onchange = (e) => { g = e.target.value; };
  $('#fOk').onclick = async (e) => {
    e.currentTarget.disabled = true; const { status, ...src } = extra;
    const row = { source: 'own', ...src, status: st ? 'want' : 'pool', ...(gd ? { guest: 'yes' } : {}), genre: g, pitch: $('#fP').value.trim() || null, memo: $('#fM').value.trim() || null };
    try { const id = old ? await DB.savePlace(row, old.id) : await addPlace(s, row); await reload(); fillTabelog(); if (st === 'went') visitForm(placeById(id)); else { closeSheet(); toast(st && gd ? '行きたいと お客様向けリストに入れました' : gd ? 'お客様向けリストに入れました' : '行きたいに入れました'); } } catch (x) { fail(x); addForm(s, extra); }
  };
}
/* ---------- 食べログ・Googleマップのリンクから追加 ---------- */
const plain = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s・\-()「」【】'’&]/g, '');
const alike = (a, b) => { const x = plain(a), y = plain(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
// Google マップのURLから 店名と場所を読む
function readMaps(url) {
  const out = {}; let u = url; try { u = decodeURIComponent(url.replace(/\+/g, ' ')); } catch { /* そのまま読む */ }
  const n = u.match(/\/place\/([^/@?]+)/)?.[1] || u.match(/[?&](?:q|query)=([^&]+)/)?.[1];
  if (n && !/^-?\d+\.\d+,/.test(n)) out.name = n.trim();
  const d = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (d) { out.lat = +d[1]; out.lng = +d[2]; }
  return out;
}
async function fromLink(text) {
  const say = (t) => { if ($('#aR')) $('#aR').innerHTML = `<p class="hint">${t}</p>`; }, url = (text.match(/https?:\/\/[^\s"'<>、。）]+/) || [])[0]; if (!url) return;
  let host = ''; try { host = new URL(url).hostname; } catch { /* 下で断る */ }
  if (/(^|\.)(instagram|threads)\.(com|net)$/.test(host)) return say('インスタのリンクは中身を読めません。投稿の画面を写して「インスタのスクショから追加」を使ってください');
  const tb = /(^|\.)tabelog\.com$/.test(host), maps = /(^|\.)(goo\.gl|google\.(com|co\.jp))$/.test(host);
  if (!tb && !maps) return say('食べログか、Googleマップのリンクを貼ってください');
  say('リンクを読んでいます…');
  try {
    const hint = text.replace(url, '').trim().split('\n')[0].slice(0, 60);   // 共有した文に 店名がついていることがある
    let at = maps ? readMaps(url) : {}, shop = null, extra = { source: 'own' };
    if (tb || !at.name) {
      const d = await DB.find({ action: 'peek', url: url.replace(/^http:/, 'https:') });
      if (tb) {
        shop = d.place?.name ? d.place : null; at = { name: shop?.name || hint || (d.title || '').split(/\s*[（(]|\s+[-–|｜]\s+/)[0], lat: shop?.lat ?? undefined, lng: shop?.lng ?? undefined };
        const page = (`${d.final || ''} ${url}`.match(/https:\/\/(?:s\.)?tabelog\.com\/[a-z]+\/A\d{4}\/A\d{6}\/\d+\//) || [])[0];
        if (page) extra = { ...extra, tabelog_url: page.replace('//s.', '//'), tabelog_score: shop?.score ?? null, ...(shop?.reservation === 'required' ? { reserve: true } : {}) };
      } else { const m = readMaps(d.final || ''); at = { ...m, name: m.name || hint || (d.title || '').replace(/\s*[-–]?\s*Google\s*(マップ|Maps).*$/i, '').trim() }; }
    }
    if (!at.name) return say('リンクから店名を読めませんでした。上の欄に店名を入れてください');
    const c = at.lat != null ? at : S.here || S.home || { lat: 35.0037, lng: 135.769 };
    const d = await DB.find({ action: 'search', q: at.name.slice(0, 100), lat: c.lat, lng: c.lng, deep: false }), ps = d.places || [];
    if (!$('#aR')) return;
    // 名前が合い、場所も近いお店が見つかれば そのまま入れる画面へ
    const hit = ps.find((p) => alike(p.name, at.name) && (at.lat == null || p.lat == null || distM(at, p) < 300)) || (at.lat != null ? ps.find((p) => p.lat != null && distM(at, p) < 40) : null);
    if (hit) return addForm({ ...hit, ...(shop && !hit.hours && shop.hours ? { hours: shop.hours, closed_days: shop.closed_days } : {}) }, extra);
    if (shop?.lat != null) return addForm(shop, extra);   // Google にない新しいお店は 食べログの場所で入れる
    $('#aQ').value = at.name.slice(0, 60); results(ps, at.name.slice(0, 60), extra);
  } catch (e) { console.warn('link', e); say('リンクを読めませんでした。上の欄に店名を入れてください'); }
}
async function fromInsta(file) {
  if (!file) return; $('#aR').innerHTML = '<p class="hint">スクショを読んでいます…</p>';
  try {
    const blob = await shrink(file, 1600), b64 = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(blob); });
    const d = await DB.find({ action: 'screenshot', image: b64, mime: 'image/jpeg' }), f = d.found?.[0];
    const ps = [...(d.alt ? [d.alt] : []), ...(d.places || [])];
    if (!f && !ps.length) { $('#aR').innerHTML = '<p class="hint">店名を読み取れませんでした。上の欄に店名を入れてください</p>'; return; }
    results(ps, f?.name || '', { status: 'pool', source: 'instagram', via: f?.by || null });
  } catch (x) { fail(x); if ($('#aR')) $('#aR').innerHTML = ''; }
}

/* ---------- 写真から行った店を追加 ----------
   同じ日・300m以内の写真を1回分にまとめて、近くのお店を候補に出す */
function groupPhotos(xs) {
  const gs = [];
  xs.sort((a, b) => (b.date || '').localeCompare(a.date || '')).forEach((x) => {
    const g = x.date && gs.find((o) => o.date === x.date && (x.lat == null || o.lat == null || distM(o, x) < 300));
    if (g) { g.files.push(x.file); if (g.lat == null) { g.lat = x.lat; g.lng = x.lng; } } else gs.push({ date: x.date && x.date <= today() ? x.date : null, lat: x.lat, lng: x.lng, files: [x.file] });
  });
  return gs;
}
async function fromPhotos(files) {
  if (!files.length) return;
  openSheet(`<div class="sheet-title"><h2>写真から追加</h2>${closeBtn}</div><p class="hint">写真を読んでいます…</p>`);
  const xs = []; for (const f of files) xs.push({ file: f, ...(await photoExif(f)) });
  const gs = groupPhotos(xs);
  await Promise.all(gs.map(async (g) => {
    g.shops = [];
    if (g.lat == null) return;
    const mine = S.places.filter((p) => p.lat != null && distM(p, g) < 150);
    try { const d = await DB.find({ action: 'nearby', lat: g.lat, lng: g.lng }); g.shops = [...mine, ...(d.places || []).filter((s) => !mine.some((m) => m.name === s.name))].slice(0, 6); } catch (e) { console.warn(e); g.shops = mine; }
  }));
  if ($('#sheet').hidden) return;
  openSheet(`<div class="sheet-title"><h2>写真から追加</h2>${closeBtn}</div><p class="small muted">行ったお店を押すと、その日の記録に入ります。点数はあとでつけられます。</p>
    ${gs.map((g, i) => `<div class="grp" data-g="${i}"><b>${g.date ? fmtDate(g.date) : '撮影日が分かりません'}</b><div class="pics">${g.files.map((f) => `<div style="${bg(URL.createObjectURL(f))}"></div>`).join('')}</div>
      ${g.shops.length ? '' : `<p class="hint">${g.lat == null ? '撮影場所が写真に残っていません。' : '近くのお店が見つかりません。'}店名で探してください</p>`}
      <div class="choice">${g.shops.map((s, j) => `<button data-s="${j}">${esc(s.name)}</button>`).join('')}</div>
      <div class="search" style="margin-top:8px"><i class="ti ti-search"></i><input type="search" enterkeyhint="search" placeholder="ほかのお店を店名で探す" aria-label="店名で探す"></div></div>`).join('')}`);
  $$('.grp').forEach((el) => {
    const g = gs[el.dataset.g];
    const pick = async (s) => {
      if (g.busy) return; g.busy = true;
      try {
        const old = placeById(s.id) || same(s), id = old ? old.id : await addPlace(s, { status: 'want', source: 'own' });
        await reload(); await saveVisit(placeById(id), { date: g.date, comment: '', files: g.files }, null); await reload();
        el.classList.add('done'); el.innerHTML = `<b><i class="ti ti-check"></i> ${esc(s.name)}</b><div class="small">${fmtDate(g.date)} の記録に入れました</div>`;
      } catch (x) { g.busy = false; fail(x); }
    };
    const bind = () => $$('[data-s]', el).forEach((b) => { b.onclick = () => pick(g.shops[b.dataset.s]); });
    bind();
    $('input', el).onkeydown = async (e) => {
      if (!isEnter(e)) return; const q = e.target.value.trim(); if (!q) return;
      try { const d = await DB.find({ action: 'search', q, ...(g.lat != null ? { lat: g.lat, lng: g.lng } : { lat: 35.0037, lng: 135.769 }) }); g.shops = [...(d.places || []).slice(0, 6), { name: q }]; $('.choice', el).innerHTML = g.shops.map((s, j) => `<button data-s="${j}">${esc(s.name)}${s.lat == null ? '（名前だけで追加）' : ''}</button>`).join(''); bind(); } catch (x) { fail(x); }
    };
  });
}

/* ---------- 好み：自分たち用と ご案内用を別々に育てる ---------- */
const TASTE = {
  own: ['自転車で遠出したい', '静かなお店', '昔ながらのお店', '新しいお店', '魚', '肉', '麺', '甘いもの', '洋食', 'あっさり', 'しっかり食べたい', '手ごろな値段'],
  guest: ['京都らしい', '知る人ぞ知る', '外せない定番', '待たずに入れる', '手ごろな値段', 'ちょっと特別', '甘いもの', '一人でも入りやすい', '家族連れ', '車をとめやすい', '写真映え'],
};
// 1行目：選んだことば（、区切り） 2行目から：自由に書いた分
const tasteOf = (k) => { const [a, ...b] = (S.taste?.[k] || '').split('\n'); return { on: new Set(a.split('、').filter((x) => TASTE[k].includes(x))), memo: b.join('\n') }; };
const grown = () => { const n = (f) => S.places.filter(f).length; return `自分たち：行った${n((p) => p.status === 'went')}・行きたい${n((p) => p.status === 'want')}　お客様向け：リスト${n(LISTED)}・紹介した${S.places.reduce((a, p) => a + (p.guided || 0), 0)}回`; };
function openTaste() {
  const t = { own: tasteOf('own'), guest: tasteOf('guest') };
  const box = (k, title, ph) => `<div class="field"><span>${title}</span><div class="choice" data-t="${k}">${TASTE[k].map((x) => `<button data-v="${x}" class="${t[k].on.has(x) ? 'on' : ''}">${x}</button>`).join('')}</div><textarea id="t-${k}" maxlength="200" rows="2" placeholder="${ph}">${esc(t[k].memo)}</textarea></div>`;
  openSheet(`<div class="sheet-title"><h2>好みを教える</h2>${closeBtn}</div><p class="small muted">${grown()}</p><div class="form">
    ${box('own', '自分たちが行きたいお店', '例：山科のほうも開拓したい。辛いものは苦手')}${box('guest', 'お客様に紹介したいお店', '例：年配の方が多い。階段の少ないお店がいい')}
    <p class="hint">次に届くおすすめから効きます。お店を選んだり、点数や「紹介した」をつけたりするほど、好みに近づきます。</p><button class="btn primary block" id="tS">この好みで保存</button></div>`);
  $$('[data-t]').forEach((el) => { el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const s = t[el.dataset.t].on; s.has(b.dataset.v) ? s.delete(b.dataset.v) : s.add(b.dataset.v); b.classList.toggle('on'); }; });
  $('#tS').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; const out = (k) => { const a = [...t[k].on].join('、'), m = $('#t-' + k).value.trim(); return a || m ? a + (m ? '\n' + m : '') : ''; };
    try { await DB.setTaste({ own: out('own'), guest: out('guest') }); await reload(); closeSheet(); toast('好みを覚えました'); } catch (x) { fail(x); b.disabled = false; }
  };
}

/* ---------- 設定 ---------- */
$('#setBtn').onclick = () => {
  openSheet(`<div class="sheet-title"><h2>設定</h2>${closeBtn}</div><div class="form">
    ${S.edit ? `<button class="btn line block" id="sT"><i class="ti ti-heart-cog"></i>好みを教える</button><button class="btn line block" id="sH"><i class="ti ti-home"></i>${S.home ? '家の場所を、今いる場所に変える' : '今いる場所を家にする'}</button><p class="hint">自転車・車で近い順に並べるときに使います。この帖を見られる家族には見えます。</p>` : '<p class="muted">この帖は見るだけです。</p>'}
    ${S.edit ? '<button class="btn line block" id="sU"><i class="ti ti-help-circle"></i>使い方を見る</button><button class="btn line block" id="sA"><i class="ti ti-device-mobile-plus"></i>ホーム画面に置く方法</button>' : ''}
    ${LINK || DEMO ? '<button class="btn line block" id="sW"><i class="ti ti-device-watch"></i>Apple Watchで使う</button>' : ''}
    ${DEMO ? '<button class="btn ghost block" id="sR">見本を最初の状態に戻す</button>' : S.edit && !LINK ? '<button class="btn ghost block" id="sO">ログアウト</button>' : ''}</div>`);
  if ($('#sU')) { $('#sU').onclick = () => Tour.start(); $('#sA').onclick = () => openHome(); }
  if ($('#sT')) $('#sT').onclick = openTaste;
  if ($('#sW')) $('#sW').onclick = openWatch;
  if ($('#sH')) $('#sH').onclick = async () => { const h = await locate(); if (!h) return toast('今いる場所を読めませんでした'); try { await DB.setHome(h); await reload(); closeSheet(); toast('家の場所を決めました'); } catch (x) { fail(x); } };
  if ($('#sR')) $('#sR').onclick = () => { localStorage.removeItem(KEY); location.reload(); };
  if ($('#sO')) $('#sO').onclick = async () => { await sb.auth.signOut({ scope: 'local' }); location.reload(); };
};
window.addEventListener('DOMContentLoaded', init);
