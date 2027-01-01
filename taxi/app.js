'use strict';
/* 記録はこの端末の localStorage に置く（共有を始めたときだけ sync.js が預ける）。?demo=1 は架空データで、本物とは別の場所に保存する。 */
const DEMO = new URLSearchParams(location.search).get('demo') === '1';
const KEY = DEMO ? 'taxi-kiroku-demo4' : 'taxi-kiroku';
const NEW = true;   // 整理した画面。ver. 42 から本番も
const TRY = DEMO;   // 試作：配車マップを1画面にまとめ、分析を短くした形。了承を得たら本番へ
if (NEW) document.body.classList.add('tidy');
if (DEMO) localStorage.removeItem('taxi-kiroku-demo3');   // 前の版の架空データ
const WD = '日月火水木金土';
const HOW = ['流し', '駅付け', 'ホテル・病院', 'GO', 'DiDi', '無線・電話', 'その他'];
const BUSY = ['閑散', '普通', '繁忙'];
const TAGS = ['催事', '事故', '故障・修理', '代車', 'アプリ不調', '集会', '早退'];
const RTAGS = ['ロング', '貸切'];
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const p2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const toDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = toDate(k); d.setDate(d.getDate() + n); return ymd(d); };
const hm = d => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const span = (a, b) => (mins(b) - mins(a) + 1440) % 1440;   // 日付をまたいでもよい
const showT = t => t ? t.replace(/^0/, '') : '';
const yen = n => Math.round(n).toLocaleString('ja-JP');
const dur = m => m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? m % 60 + '分' : ''}`;
const label = k => { const d = toDate(k); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
const parseNum = (s, dec) => {
  s = String(s ?? '').normalize('NFKC').replace(/[,\s円¥]/g, '');
  if (!s) return null;
  return (dec ? /^\d+(\.\d+)?$/ : /^\d+$/).test(s) ? Number(s) : NaN;
};

const blank = () => ({ v: 1, days: {}, rides: [], goals: {}, notes: {}, set: { close: 20, work: [1, 2, 3, 4, 5], place: 'name' } });
const isDay = k => /^\d{4}-\d{2}-\d{2}$/.test(k) && ymd(toDate(k)) === k;
const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
/* 読みこんだ控えは、形の合うものだけを通す */
function clean(o) {
  if (!o || o.v !== 1 || typeof o.days !== 'object' || !Array.isArray(o.rides)) return null;
  const s = blank(), n = v => typeof v === 'number' && isFinite(v) && v >= 0 ? v : null, t = v => isTime(v) ? v : '';
  const some = (a, all) => Array.isArray(a) ? all.filter(x => a.includes(x)) : [];
  for (const [k, d] of Object.entries(o.days || {})) if (isDay(k) && d) s.days[k] = {
    kind: ['off', 'paid'].includes(d.kind) ? d.kind : 'work', start: t(d.start), end: t(d.end), rest: n(d.rest),
    sales: n(d.sales), km: n(d.km), occ: n(d.occ), memo: String(d.memo ?? ''),
    car: String(d.car ?? ''), busy: BUSY.includes(d.busy) ? d.busy : '', tags: some(d.tags, TAGS), tip: n(d.tip), ...(d.auto ? { auto: true } : {}) };   // auto は、出庫の時刻を自動で補った日
  const pos = q => q && isFinite(q.lat) && isFinite(q.lng) ? { lat: +q.lat, lng: +q.lng, ...(q.done ? { done: true } : {}) } : null;
  for (const r of o.rides) if (r && isDay(r.day) && isTime(r.on)) s.rides.push({
    id: String(r.id), day: r.day, on: r.on, off: t(r.off), amt: n(r.amt), how: HOW.includes(r.how) ? r.how : '',
    memo: String(r.memo ?? ''), from: String(r.from ?? ''), to: String(r.to ?? ''), tags: some(r.tags, RTAGS), tip: n(r.tip), onPos: pos(r.onPos), offPos: pos(r.offPos) });
  if (Array.isArray(o.calls)) s.calls = o.calls.filter(c => c && isDay(c.day) && isTime(c.at) && Calls.APPS.includes(c.app)).map(c => ({ id: String(c.id), day: c.day, at: c.at, app: c.app, pos: pos(c.pos), area: String(c.area ?? '') }));      // 配車通知の記録。一度も使っていなければ項目ごと省く
  for (const [k, g] of Object.entries(o.goals || {})) if (/^\d{4}-\d{2}$/.test(k) && n(g)) s.goals[k] = g;
  for (const [k, v] of Object.entries(o.notes || {})) if (/^\d{4}-\d{2}$/.test(k) && v) s.notes[k] = String(v);
  const q = o.set || {};
  if ([0, 10, 15, 20, 25].includes(q.close)) s.set.close = q.close;
  if (Array.isArray(q.work)) s.set.work = q.work.filter(x => x >= 0 && x < 7);
  s.set.place = q.place === true ? 'name' : ['name', 'pos'].includes(q.place) ? q.place : '';
  return s;
}

let broken = false;
function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return DEMO ? sample() : blank();
  try { const s = clean(JSON.parse(raw)); if (s) return s; } catch { /* 下で扱う */ }
  localStorage.setItem(`${KEY}-broken-${Date.now()}`, raw);   // 読めない記録も消さずに残す
  broken = true;
  return blank();
}
let S = blank(), tab = 'today', shown = null, lastPress = 0;
function save(quiet) {
  try { localStorage.setItem(KEY, JSON.stringify(S)); if (!quiet && typeof Sync !== 'undefined') Sync.later(); return true; }
  catch { toast('保存できませんでした。端末の空き容量を確認してください'); return false; }
}

/* ---- 計算 ---- */
const NODAY = { kind: 'work', start: '', end: '', rest: null, sales: null, km: null, occ: null, memo: '', car: '', busy: '', tags: [], tip: null };
const day = k => ({ ...NODAY, ...S.days[k] });
const isEmpty = k => { const { kind, ...d } = day(k); return !S.rides.some(r => r.day === k) && Object.values(d).every(v => v == null || v.length === 0); };
const setDay = (k, o) => { S.days[k] = { ...day(k), ...o }; };
function ridesOf(k) {
  const st = day(k).start, at = r => mins(r.on) + (st && mins(r.on) < mins(st) - 60 ? 1440 : 0);
  return S.rides.filter(r => r.day === k).sort((a, b) => at(a) - at(b));
}
const rideSum = k => { const a = S.rides.filter(r => r.day === k && r.amt != null); return a.length ? a.reduce((s, r) => s + r.amt, 0) : null; };
const tipOf = k => { const a = S.rides.filter(r => r.day === k && r.tip); return day(k).tip ?? (a.length ? a.reduce((s, r) => s + r.tip, 0) : null); };
const salesOf = k => day(k).sales ?? rideSum(k);     // 1日の合計があればそちらを優先
function workMin(d) { return d.start && d.end ? Math.max(0, span(d.start, d.end) - Math.round((d.rest || 0) * 60)) : null; }
const openRide = () => S.rides.find(r => !r.off);
/* 出庫したまま日付をまたいだら、締めるまでは前日の営業として扱う */
function today(now = new Date()) {
  const t = ymd(now), y = addDays(t, -1), d = day(y);
  if (d.start && !d.end && !day(t).start) {
    const h = (now - toDate(y)) / 36e5 - mins(d.start) / 60;
    if (h < 18) return y;
  }
  return t;
}
function monthOf(k) {
  const d = toDate(k), c = S.set.close;
  const m = new Date(d.getFullYear(), d.getMonth() + (c && d.getDate() > c ? 1 : 0), 1);
  return `${m.getFullYear()}-${p2(m.getMonth() + 1)}`;
}
const shiftMonth = (m, n) => { const [y, a] = m.split('-').map(Number); const d = new Date(y, a - 1 + n, 1); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`; };
function daysIn(m) {
  const [y, a] = m.split('-').map(Number), c = S.set.close;
  let k = ymd(c ? new Date(y, a - 2, c + 1) : new Date(y, a - 1, 1));
  const end = ymd(c ? new Date(y, a - 1, c) : new Date(y, a, 0)), out = [];
  for (; k <= end; k = addDays(k, 1)) out.push(k);
  return out;
}
function goalOf(m) {
  if (S.goals[m]) return { yen: S.goals[m], own: true };
  const prev = Object.keys(S.goals).filter(k => k < m).sort().pop();
  return prev ? { yen: S.goals[prev], own: false, from: prev } : null;
}
function summary(m) {
  const t = today(), ks = daysIn(m), r = { ks, sales: 0, n: 0, km: 0, occ: 0, min: 0, minSales: 0, full: 0, fullN: 0, rest: 0, off: 0, paid: 0, tip: 0, rides: 0, amtN: 0, amt: 0 };
  for (const k of ks) {
    const d = day(k), y = salesOf(k), w = workMin(d);
    if (y != null) { r.sales += y; if (d.kind === 'work') { r.n++; if (k !== t || d.end) { r.fullN++; r.full += y; } } }   // 日平均に営業途中の日は入れない
    if (d.km && d.occ != null) { r.km += d.km; r.occ += d.occ; }
    r.brk = (r.brk || 0) + (d.rest || 0); r.tip += tipOf(k) || 0;
    if (S.days[k] && d.kind !== 'work') r[d.kind]++;
    if (w) { r.min += w; if (y != null) r.minSales += y; }
  }
  for (const x of S.rides) if (x.off && x.day >= ks[0] && x.day <= ks[ks.length - 1]) { r.rides++; if (x.amt != null) { r.amtN++; r.amt += x.amt; } }
  const g = goalOf(m), live = ks.includes(t) && !day(t).end;
  const left = ks.filter(k => (k > t || (k === t && live)) && day(k).kind === 'work' && (S.set.work.includes(toDate(k).getDay()) || S.days[k])).length;
  const before = r.sales - (live ? salesOf(t) || 0 : 0);
  Object.assign(r, { left, before });
  if (g) {
    Object.assign(r, { goal: g, rest: g.yen - r.sales, pace: left ? Math.max(0, g.yen - before) / left : null });
  }
  return r;
}

/* 見出しだけ並べ、押すと開く欄。開いたかどうかは端末ごとに覚える */
const FK = DEMO ? 'taxi-folds-demo' : 'taxi-folds';
let folds = new Set(); try { folds = new Set(JSON.parse(localStorage.getItem(FK)) || []); } catch { /* 閉じた状態で始める */ }
const fold = (id, title, note, body, force) => `<details class="fold" data-fold="${id}" ${force || folds.has(id) ? 'open' : ''}><summary><h2>${title}</h2><span class="sub">${note}</span></summary><div>${body}</div></details>`;
const foldBox = (id, html, note = '') => { const m = html.match(/^\s*<section class="panel"><h2>(.*?)<\/h2>([\s\S]*)<\/section>\s*$/); return m ? fold(id, m[1], note, m[2]) : html; };
document.addEventListener('click', e => {
  const s = e.target.closest('.fold>summary'); if (!s) return; const d = s.parentNode, id = d.dataset.fold;
  d.open ? folds.delete(id) : folds.add(id);      // 押した時点では、まだ切り替わる前
  try { localStorage.setItem(FK, JSON.stringify([...folds])); } catch { /* 覚えなくても使える */ }
});

/* ---- 画面 ---- */
function render() {
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('#view').innerHTML = (DEMO ? '<p class="demo">試用画面、数値はすべて架空</p>' : '')
    + (broken ? '<p class="warn">前の記録を読みこめませんでした。元のデータは端末に残してあります。バックアップがあれば「設定」から復元できます。</p>' : '')
    + { today: vToday, dash: vDash, month: vMonth, settings: vSettings }[tab]();
  Calls.mount();
}
const MIC = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const BIN = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 11v5M13.8 11v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const amount = r => r.amt != null ? `<strong>${yen(r.amt)}円</strong>` : '<strong class="none">－</strong>';
const rideRow = r => `<li><button data-ride="${esc(r.id)}"><span>${showT(r.on)}〜${showT(r.off)}</span><span class="sub">${r.off ? esc([r.from || r.to ? `${r.from || '－'}→${r.to || '－'}` : '', dur(span(r.on, r.off)), r.how, ...(r.tags || []), r.memo].filter(Boolean).join('、')) : '乗車中'}</span>${r.off ? amount(r) : '<strong></strong>'}</button><button type="button" class="trash" data-del="${esc(r.id)}" aria-label="${showT(r.on)}の乗車を削除">${BIN}</button></li>`;

const howPick = r => `<div class="hows" role="group" aria-label="乗車方法">${HOW.map(h => `<button type="button" data-how="${h}" data-rid="${esc(r.id)}" aria-pressed="${r.how === h}">${h}</button>`).join('')}</div>`;
function vToday() {
  const k = today(), d = day(k), cur = openRide(), rs = ridesOf(k), last = rs.filter(r => r.off).pop(), s = summary(monthOf(k));
  const y = salesOf(k), prev = Object.keys(S.days).filter(x => x < k && x >= addDays(k, -7) && S.days[x].start && !S.days[x].end).sort().pop();
  const min = cur ? span(cur.on, hm(new Date())) : 0;
  const noAmt = rs.filter(r => r.off && r.amt == null).length;
  const late = cur && (cur.day !== k || min >= 180) ? `<div class="warn">降車の押し忘れの場合は、時刻を修正できます。<button class="link" data-ride="${esc(cur.id)}">時刻修正</button></div>` : '';
  const note = `<button class="btn wide voicebtn" data-act="note">${MIC}音声メモ</button>`;
  /* 整理した画面では、乗車から降車までに使うものを1枚に収める。状態と経過時間は大ボタンの中に出す */
  const top = NEW ? `<header class="row topline"><h1>${label(k)}</h1><span class="sub">${Wx.text(k)}</span>${d.start ? `<button class="link" data-day="${k}">出庫 ${showT(d.start)}${d.auto ? '（自動）' : ''}</button>` : '<button class="btn" data-act="start">出庫</button>'}</header>` : '';
  const stage = NEW ? `${late}<div class="stage ${cur ? 'on' : ''}">${cur ? '' : Calls.bar()}<button class="press" data-act="press">${cur ? '降車' : '乗車'}<small>${cur ? `乗車中　${showT(cur.on)}から <b>${dur(min)}</b>` : `待機中　本日 ${rs.filter(r => r.off).length}回`}</small></button>
  ${cur ? `${typeof Nav === 'undefined' ? '' : Nav.box(cur)}<div class="howbox"><h2>乗車方法 <span class="sub">任意</span></h2>${howPick(cur)}</div><div class="duo">${note}<button class="btn quiet" data-del="${esc(cur.id)}">乗車を取消</button></div>` : ''}</div>` : '';
  return `${NEW ? top : `<header class="row"><h1>${label(k)}</h1>${d.start ? `<button class="link" data-day="${k}">出庫 ${showT(d.start)}${d.auto ? '（自動）' : ''}</button>` : '<button class="btn" data-act="start">出庫</button>'}</header>${Wx.now(k)}`}
  ${prev ? `<div class="warn">${label(prev)} 終了時刻が未入力<button class="link" data-day="${prev}">入力</button></div>` : ''}
  <div class="cols"><div>${NEW ? stage : `<div class="stage ${cur ? 'on' : ''}"><div class="row"><b>${cur ? '乗車中' : '待機中'}</b><span>${cur ? `${showT(cur.on)}から <strong>${dur(min)}</strong>` : `本日 ${rs.filter(r => r.off).length}回`}</span></div>
  <button class="press" data-act="press">${cur ? '降車' : '乗車'}<small>${cur ? '押して降車を記録' : '押して乗車を記録'}</small></button>
  ${cur ? `${typeof Nav === 'undefined' ? '' : Nav.box(cur)}<div class="howbox"><h2>乗車方法 <span class="sub">任意</span></h2>${howPick(cur)}</div><button class="link" data-del="${esc(cur.id)}">この乗車を取消</button>` : ''}</div>`}
  ${!cur && last && !last.how ? `<div class="quick after"><p>${showT(last.on)}〜${showT(last.off)} の乗車方法 <span class="sub">任意</span></p>${howPick(last)}</div>` : ''}
  ${NEW ? '' : late}
  ${!cur && last && last.amt == null && d.sales == null ? `<details class="quick"><summary>${showT(last.on)}〜${showT(last.off)} の金額を入力 <span class="sub">任意</span></summary><form data-form="quick" data-id="${esc(last.id)}"><input name="amt" aria-label="金額" inputmode="numeric" autocomplete="off" placeholder="円"><button class="btn main">登録</button></form></details>` : ''}
  ${NEW && cur ? '' : note}
  <section class="row"><div><h2>本日売上</h2>${y == null ? `<p class="sub later">${d.end ? '未入力' : '営業終了時に入力'}</p>` : `<p class="num">${yen(y)}<small>円</small></p>`}${d.sales == null && y != null && noAmt ? '<p class="sub">入力済みの乗車のみの合計</p>' : ''}</div>
  ${s.pace ? `<div style="text-align:right"><p class="sub">${d.end ? '翌日以降の目安' : '本日目安'}</p><p class="num" style="font-size:23px">${yen(s.pace)}<small>円</small></p></div>` : ''}</section>
  <section class="stack" style="margin-top:14px"><button class="btn main wide" data-act="close">${!d.end ? '営業終了・売上入力' : y == null ? '本日の売上を入力' : '本日の記録を修正'}</button>${d.end && y != null && d.kind === 'work' ? `<button class="link" data-wrap="${k}">本日のまとめ</button>` : ''}</section></div>
  <div><section>${goalBox(monthOf(k), s)}</section>
  ${edgeBox(monthOf(k), s)}
  <section><div class="row"><h2>乗車履歴</h2><span><button class="link" data-addride="${today()}">手入力</button>　<button class="link" data-act="map">動線地図</button></span></div>${rs.length ? `<ul class="list rides">${rs.slice().reverse().map(rideRow).join('')}</ul>` : '<p class="sub">記録なし</p>'}</section></div></div>`;
}
function goalBox(m, s) {
  const name = `${+m.slice(5)}月目標`;
  if (!s.goal) return `<div class="row"><h2>${name}</h2><button class="btn" data-goal="${m}">目標設定</button></div>`;
  const pct = Math.min(100, s.sales / s.goal.yen * 100);
  return `<div class="row"><h2>${name} ${s.rest > 0 ? '残額' : '達成'}</h2><button class="link" data-goal="${m}">${s.goal.own ? '目標変更' : '目標設定'}</button></div>
  <p class="num">${s.rest > 0 ? '' : '+'}${yen(Math.abs(s.rest))}<small>円</small></p>
  <div class="gauge" role="img" aria-label="達成率${Math.floor(pct)}%"><span style="width:${pct}%"></span></div>
  <p class="row sub"><span>${yen(s.sales)}円 / ${yen(s.goal.yen)}円</span><span>${s.rest > 0 && s.left ? `残${s.left}日` : ''}</span></p>
  ${s.goal.own ? '' : `<p class="sub">目標未設定のため、${+s.goal.from.slice(5)}月の目標で計算</p>`}`;
}
const md = k => `${+k.slice(5, 7)}/${+k.slice(8)}`;
function monthNav(m, s) {
  return `<header class="row monthnav"><button data-move="-1" aria-label="前月">‹</button><div><h1>${m.slice(0, 4)}年${+m.slice(5)}月</h1><p class="sub">${md(s.ks[0])}〜${md(s.ks[s.ks.length - 1])}</p></div><button data-move="1" aria-label="翌月">›</button></header>`;
}

/* ---- ダッシュボード ---- */
const rate = s => s.km ? s.occ / s.km * 100 : null, perDay = s => s.fullN ? s.full / s.fullN : null;
const perHour = s => s.min ? s.minSales / s.min * 60 : null, perRide = s => s.amtN ? s.amt / s.amtN : null;
let metric = 'sales';
const METRICS = {
  sales: ['売上', s => s.sales || null, v => (v / 10000).toFixed(1), '万円'],
  rate: ['実車率', rate, v => v.toFixed(1), '%'],
  hour: ['時間売上', perHour, v => yen(v), '円'],
  pay: ['支給額', s => s.sales ? payOf(s.sales).yen : null, v => (v / 10000).toFixed(1), '万円']
};
/* 1車2人制の歩合率。[月間売上の下限, 率%]。該当する率を売上全体に掛ける */
const RATES = [[0, 40], [370000, 41], [380000, 42], [390000, 43], [400000, 44], [410000, 45], [420000, 46], [430000, 47],
  ...Array.from({ length: 18 }, (_, i) => [460000 + i * 30000, 48 + i])];
function payOf(sales) {
  const i = RATES.findLastIndex(r => sales >= r[0]), n = RATES[i + 1];
  return { rate: RATES[i][1], yen: Math.floor(sales * RATES[i][1] / 100), next: n && { gap: n[0] - sales, rate: n[1], yen: Math.floor(n[0] * n[1] / 100) } };
}
/* 締め日の売上の予測。直近の調子（40出勤日で重みが半分）を出発点に、今月の実績が増えるほど今月の平均へ寄せる。
   過去の実績で比べ、単純な今月平均より月初の外れが小さかった方法。曜日・天気・前年比は、足しても良くならなかった */
function level(h, m) {
  let a = 0, b = 0, sum = 0, n = 0; const p = [];
  for (const [k, v] of h) if (monthOf(k) === m) { sum += v; n++; } else p.push(v);
  p.forEach((v, i) => { const w = .5 ** ((p.length - 1 - i) / 40); a += w * v; b += w; });
  return b ? (sum + 2 * a / b) / (n + 2) : n ? sum / n : null;
}
/* 同じ残り日数から過去の月を予測したときの、平均の外れ幅。3か月分なければ出さない */
function spread(h, m, left) {
  const g = {}, e = []; h.forEach(x => (g[monthOf(x[0])] ||= []).push(x));
  for (const [q, a] of Object.entries(g)) {
    if (q >= m || a.length <= left) continue;
    const rest = a.slice(-left), before = h.filter(x => x[0] < rest[0][0]); if (before.length < 20) continue;
    e.push(Math.abs(level(before, q) * left - rest.reduce((s, x) => s + x[1], 0)));
  }
  return e.length >= 3 ? mean(e) : null;
}
function edge(m, s) {
  const t = today(), h = [...new Set([...Object.keys(S.days), ...S.rides.map(r => r.day)])].filter(k => (k < t || (k === t && day(t).end)) && day(k).kind === 'work' && salesOf(k) != null).sort().map(k => [k, salesOf(k)]);
  const lv = level(h, m); if (lv == null && s.left) return null;
  const sales = Math.round(Math.max(s.sales, s.before + (lv || 0) * s.left)), off = s.left ? spread(h, m, s.left) : null, p = payOf(sales);
  return { sales, p, off, lo: off && Math.max(s.sales, sales - off), hi: off && sales + off, gain: p.next ? p.next.yen - p.yen : 0, need: p.next && s.left ? Math.ceil((sales + p.next.gap - s.before) / s.left) : null };
}
function edgeBox(m, s) {
  const e = edge(m, s); if (!e || !e.sales) return '';
  const man = v => (v / 10000).toFixed(1), a = e.off && payOf(e.lo).rate, b = e.off && payOf(e.hi).rate, goal = e.sales + (e.p.next ? e.p.next.gap : 0);
  const body = `<p>${s.left ? '締め日の予測' : '今月の売上'} <b>${s.left ? `約${man(e.sales)}万円` : `${yen(e.sales)}円`}</b>${e.off ? ` <span class="sub">${man(e.lo)}〜${man(e.hi)}万円</span>` : ''}<br>歩合率 <b>${e.p.rate}%</b>${e.off && a !== b ? ` <span class="sub">${a}〜${b}%</span>` : ''}　支給額 <b>${s.left ? `約${man(e.p.yen)}万円` : `${yen(e.p.yen)}円`}</b></p>
  ${e.p.next ? `<div class="up"><p><b>${yen(goal)}円</b> で <b>${e.p.next.rate}%</b>　<span class="nb">支給額 ${yen(e.p.next.yen)}円</span></p><p>${s.left ? `残り${s.left}日、1日平均 <b>${yen(e.need)}円</b> で到達` : `あと <b>${yen(e.p.next.gap)}円</b>　支給額 ＋${yen(e.gain)}円`}</p></div>` : '<p class="sub">最も高い歩合率です</p>'}
  <p class="sub">${e.off ? '予測は直近の実績から計算。幅は過去の外れ方の平均' : s.left ? '予測は直近の実績から計算' : ''}${s.paid ? `${s.left ? '。' : ''}有給${s.paid}日分の手当は含みません` : ''}</p>
  <button class="link" data-planm="${m}">休日・有給の予定を入れる</button>`;
  if (NEW) return `<section class="panel edge">${fold('edge', '歩合の境目', e.p.next ? s.left ? `1日 <b>${yen(e.need)}円</b> で${e.p.next.rate}%` : `あと <b>${yen(e.p.next.gap)}円</b> で${e.p.next.rate}%` : `歩合率 ${e.p.rate}%`, body)}</section>`;
  return `<section class="panel edge"><div class="row"><h2>歩合の境目</h2><span class="sub">${md(s.ks[s.ks.length - 1])}締め　残${s.left}日</span></div>
  ${body}</section>`;
}

function payBox(s) {
  const p = payOf(s.sales), done = s.ks[s.ks.length - 1] < today(), g = s.goal && s.rest > 0 && !done ? payOf(s.goal.yen) : null;
  return `<section class="panel pay"><div class="row"><h2>${done ? '支給額' : '支給額 現時点'}</h2><span class="sub">歩合率 ${p.rate}%</span></div>
  <p class="big">${yen(p.yen)}<small>円</small></p>
  ${!done && p.next ? `<p class="pill">あと ${yen(p.next.gap)}円の売上で ${p.next.rate}%</p>` : ''}
  ${g ? `<p class="row goalpay"><span>目標達成時（${g.rate}%）</span><b>${yen(g.yen)}円</b></p>` : ''}
  <p class="sub">1車2人制、控除前。売上×歩合率で計算</p></section>`;
}
const hint = t => `<p class="hint sub" data-base="${esc(t)}">${esc(t)}</p>`;
/* 日別売上の棒（左目盛り）と、累計・目標ペースの線（右目盛り）。
   棒は下半分に収め、桁の違う2つの目盛りを読み違えにくくする */
function burnup(s) {
  const W = 340, H = 180, L = 26, R = 306, t = today(), n = s.ks.length, step = (R - L) / n;
  const work = s.ks.map(k => day(k).kind === 'work' && (S.set.work.includes(toDate(k).getDay()) || salesOf(k) != null));
  const total = work.filter(Boolean).length || 1, goal = s.goal ? s.goal.yen : 0;
  const nice = v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(x => x * p >= v) * p; };
  const dTop = nice(Math.max(10000, ...s.ks.map(k => salesOf(k) || 0))), cTop = nice(Math.max(goal, s.sales, 100000) * 1.02);
  const x = i => L + (i + 1) * step, yd = v => H - v / dTop * H * .5, yc = v => H - v / cTop * H, man = v => `${+(v / 10000).toFixed(1)}`;
  let sum = 0, c = 0; const act = [[L, H]], plan = [[L, H]], hits = [], bars = [];
  s.ks.forEach((k, i) => {
    const v = salesOf(k) || 0; if (work[i]) c++; sum += v;
    const p = goal * c / total; plan.push([x(i), yc(p)]); if (k <= t) act.push([x(i), yc(sum)]);
    if (v) bars.push(`<rect x="${(x(i) - step + 1).toFixed(1)}" y="${yd(v).toFixed(1)}" width="${(step - 2).toFixed(1)}" height="${(H - yd(v)).toFixed(1)}" rx="1.5"/>`);
    hits.push(`<rect x="${x(i) - step}" width="${step}" height="${H}" data-goto="${k}" data-tip="${label(k)}　${v ? `${yen(v)}円` : '売上なし'}${k <= t ? `　累計 ${yen(sum)}円` : ''}"/>`);
  });
  const pts = a => a.map(p => p.map(v => v.toFixed(1)).join()).join(' '), e = act[act.length - 1];
  return `<svg class="burn" viewBox="0 -14 ${W} ${H + 34}" role="img" aria-label="日別売上の棒グラフと累計売上の折れ線グラフ">
  ${[.5, 1].map(q => `<line x1="${L}" x2="${R}" y1="${H - H * q}" y2="${H - H * q}" class="grid"/><text x="${R + 5}" y="${H - H * q + 4}" class="tline">${man(cTop * q)}</text>`).join('')}
  ${[.5, 1].map(q => `<text x="${L - 5}" y="${yd(dTop * q) + 4}" text-anchor="end" class="tbar">${man(dTop * q)}</text>`).join('')}
  <g class="bars">${bars.join('')}</g><line x1="${L}" y1="${H}" x2="${R}" y2="${H}" class="base"/>
  ${goal ? `<polyline points="${pts(plan)}" class="plan"/>` : ''}${act.length > 1 ? `<polyline points="${pts(act)}" class="act"/><circle cx="${e[0]}" cy="${e[1]}" r="4.5" class="dot"/>` : ''}
  <text x="${L}" y="${H + 16}">${md(s.ks[0])}</text><text x="${R}" y="${H + 16}" text-anchor="end">${md(s.ks[n - 1])}</text><g class="hits">${hits.join('')}</g></svg>
  <p class="legend"><span><i class="k0"></i>日別（左・万円）</span><span><i class="k1"></i>累計（右・万円）</span>${goal ? '<span><i class="k2"></i>目標ペース（右）</span>' : ''}</p>`;
}
/* ---- 示唆。メモの言葉がある日と、その月の平均との差を見る。端末の中だけで計算 ---- */
const TROUBLE = ['事故', '故障・修理', '早退'], SKIP = new Set(['閑散', '繁忙', '普通', '午前', '午後', '最後', '時間', '出庫', '出勤', '乗車', '降車', '売上', '今日', '本日', '全部', '結構', '修理', '故障', '事故', 'から', 'その後']);
function words(k) {
  const d = day(k), rs = S.rides.filter(r => r.day === k), t = [d.memo, ...rs.flatMap(r => [r.memo, r.from, r.to])].join(' ').normalize('NFKC');
  const w = (t.match(/[一-龠々ヶ]{2,}|[ァ-ヴー]{3,}|[A-Za-z]{2,}/g) || []).map(x => /^(dd|didi)$/i.test(x) ? 'DiDi' : /^go$/i.test(x) ? 'GO' : x);
  return new Set([...w.filter(x => !SKIP.has(x)), ...d.tags.filter(x => !TROUBLE.includes(x))]);
}
function insights() {
  const t = today(), ks = Object.keys(S.days).filter(k => day(k).kind === 'work' && salesOf(k) != null && (k !== t || day(k).end) && !day(k).tags.some(x => TROUBLE.includes(x)));
  const mon = {}; ks.forEach(k => { const m = mon[monthOf(k)] ||= [0, 0]; m[0] += salesOf(k); m[1]++; });
  const by = new Map();
  ks.forEach(k => { const m = mon[monthOf(k)]; if (m[1] < 5) return; const v = salesOf(k) / (m[0] / m[1]) - 1; words(k).forEach(w => { if (!by.has(w)) by.set(w, []); by.get(w).push(v); }); });
  const tr = [...by].filter(([, a]) => a.length >= 3).map(([w, a]) => ({ w, n: a.length, v: a.reduce((x, y) => x + y, 0) / a.length * 100, same: Math.max(a.filter(x => x > 0).length, a.filter(x => x < 0).length) / a.length }))
    .filter(x => Math.abs(x.v) >= 7 && x.same >= .66).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 6);
  const past = [];
  for (let i = 0; i <= 14; i++) { const d = toDate(addDays(t, i)); d.setFullYear(d.getFullYear() - 1); const k = ymd(d), x = day(k); const s = [x.busy === '普通' ? '' : x.busy, ...x.tags, x.memo].filter(Boolean); if (s.length) past.push([k, [...new Set(s)].join('、')]); }
  return { tr, past };
}
function insightBox() {
  const { tr, past } = insights();
  return `<section class="panel"><h2>示唆</h2>
  ${tr.length ? `<p class="sub">メモにある語句と、その月の平均売上との差</p><ul class="list tips">${tr.map(x => `<li><button data-find="${esc(x.w)}"><span>${esc(x.w)}</span><span class="sub">${x.n}日</span><strong>${x.v > 0 ? '▲' : '▼'}${Math.abs(x.v).toFixed(0)}%</strong></button></li>`).join('')}</ul><p class="sub">日数が少ないため参考値。原因とは限りません。</p>` : '<p class="sub">同じ語句のメモが3日分以上になると、売上との傾向を表示</p>'}
  ${past.length ? `<h3>昨年の同時期</h3><ul class="list days">${past.map(([k, s]) => `<li><button data-day="${k}"><span>${md(k)}</span><span class="sub wrap">${esc(s)}</span><strong>${salesOf(k) != null ? yen(salesOf(k)) + '円' : ''}</strong></button></li>`).join('')}</ul>` : ''}
  <div class="stack"><a class="btn main wide ask" target="_blank" rel="noopener" data-ask href="${esc(askURL())}">ChatGPTに聞く</a></div>
  <p class="sub">押すと、売上・メモ・乗車地域（市区町村と、金閣寺・嵐山）の要約がChatGPTに送られます。<button class="link" data-act="ai">送る内容・詳細版</button></p></section>`;
}
/* 乗車ごとの時間と前後の空車時間。90分を超える空きは、休憩とみて平均に入れない */
function rideFacts(from, to) {
  const by = {}, out = [], gap = (a, b) => { const g = a && b ? mins(b.on) - mins(a.off) : null, v = g == null ? null : g < -720 ? g + 1440 : g; return v != null && v >= 0 && v <= 90 ? v : null; };
  for (const r of S.rides) if (r.off && r.day >= from && r.day <= to) (by[r.day] ||= []).push(r);
  for (const k of Object.keys(by)) { const a = ridesOf(k).filter(r => r.off); a.forEach((r, i) => { const t = span(r.on, r.off); out.push({ r, min: t <= 180 ? t : null, before: gap(a[i - 1], r), after: gap(r, a[i + 1]) }); }); }
  return out;
}
const mean = a => { a = a.filter(v => v != null); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
function groups(a, key) {
  const g = {}; for (const f of a) { const k = key(f); if (k) (g[k] ||= []).push(f); }
  return Object.entries(g).map(([k, v]) => ({ k, n: v.length, min: mean(v.map(f => f.min)), before: mean(v.map(f => f.before)), after: mean(v.map(f => f.after)), amt: mean(v.map(f => f.r.amt)), sum: v.reduce((q, f) => q + (f.r.amt || 0), 0) })).sort((x, y) => y.n - x.n);
}
function wayBox(a) {
  if (!a.length) return '<p class="sub">乗車・降車を記録すると表示されます。</p>';
  return `<div class="ways">${groups(a, f => f.r.how || '未選択').map(g => `<div><div class="row"><b>${esc(g.k)}</b><span><b>${g.n}回</b> <span class="sub">${Math.round(g.n / a.length * 100)}%</span></span></div><i style="width:${g.n / a.length * 100}%"></i>
  <p class="sub">${[g.min != null ? `平均乗車 ${Math.round(g.min)}分` : '', g.before != null ? `乗車までの空車 ${Math.round(g.before)}分` : '', g.sum ? `売上 ${yen(g.sum)}円` : ''].filter(Boolean).join('、')}</p></div>`).join('')}</div>`;
}
/* 効率 ＝ 乗車と、その後の次の乗車までの空車を合わせた時間あたりの売上。距離は2地点の直線の1.3倍を目安にする */
const SPOT = [['金閣寺', 35.0394, 135.7292, .8], ['嵐山', 35.0135, 135.6770, 1.3]];
const km2 = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 6371; };
const spotOf = p => p ? (SPOT.find(s => km2(p, { lat: s[1], lng: s[2] }) <= s[3]) || [''])[0] : '';
const bandOf = f => { const r = f.r, k = r.onPos && r.offPos ? km2(r.onPos, r.offPos) * 1.3 : null; return k == null ? '' : k < 3 ? '3km未満' : k < 6 ? '3〜6km' : '6km以上'; };
function perH(a) { a = a.filter(f => f.r.amt != null && f.min != null && f.after != null); const m = a.reduce((q, f) => q + f.min + f.after, 0); return a.length >= 5 && m ? a.reduce((q, f) => q + f.r.amt, 0) / m * 60 : null; }
function effRows(a) {
  const row = (k, v, spot) => { const back = spot ? v.filter(f => spotOf(f.r.offPos) === k).length : 0; return { k, n: v.length, min: mean(v.map(f => f.min)), before: mean(v.map(f => f.before)), after: mean(v.map(f => f.after)), h: perH(v), back }; };
  // 観光地へ送ったあと、同じ場所で次の客を乗せた割合（往復になったか）
  const stay = k => { let n = 0, y = 0; const by = {}; for (const f of a) (by[f.r.day] ||= []).push(f); for (const v of Object.values(by)) v.forEach((f, i) => { if (spotOf(f.r.offPos) === k && v[i + 1] && f.after != null) { n++; if (spotOf(v[i + 1].r.onPos) === k) y++; } }); return { n, y }; };
  return { all: row('全体', a), band: ['3km未満', '3〜6km', '6km以上'].map(k => row(k, a.filter(f => bandOf(f) === k))).filter(r => r.n),
    spot: SPOT.map(([k]) => ({ ...row(k, a.filter(f => spotOf(f.r.onPos) === k)), stay: stay(k) })).filter(r => r.n || r.stay.n) };
}
function effBox() {
  const a = rideFacts(addDays(today(), -90), today()), e = effRows(a), r0 = v => v == null ? '－' : `${Math.round(v)}分`;
  if (!e.band.length && !e.spot.length) return '<section class="panel"><h2>効率</h2><p class="sub">乗車・降車をボタンで記録すると、距離帯や金閣寺・嵐山ごとの効率を表示します。</p></section>';
  const paid = !NEW || [e.all, ...e.band, ...e.spot].some(r => r.h != null);   // 1回ごとの金額がなければ、時間あたりの売上の列は出さない
  const tr = (r, w) => `<tr><th>${r.k}<small>${r.n}回${r.n < 5 ? ' 参考' : ''}</small></th><td>${r0(r.min)}</td><td>${r0(w ? r.before : r.after)}</td>${paid ? `<td>${r.h == null ? '－' : `<b>${yen(r.h)}</b>`}</td>` : ''}</tr>`;
  const table = (t, w, rows) => `<table class="eff"><tr><th>${t}</th><td>乗車</td><td>${w ? '乗るまで' : '次まで'}</td>${paid ? '<td>円/時</td>' : ''}</tr>${rows.map(r => tr(r, w)).join('')}</table>`;
  return `<section class="panel"><h2>効率</h2><p class="sub">${paid ? '直近90日。円/時は、乗車と次の乗車までの空車を合わせた時間あたりの売上' : '直近90日の平均。乗車時間と、前後の空車時間'}</p>
  ${table('距離の目安', false, [...e.band, e.all])}${e.spot.some(r => r.n) ? table('乗車した場所', true, [...e.spot.filter(r => r.n), e.all]) : ''}
  ${e.spot.filter(r => r.stay.n).map(r => `<p class="sub">${r.k}で降車後、同じ場所で次を乗せた割合 ${r.stay.y}/${r.stay.n}回</p>`).join('')}
  ${paid ? '<p class="sub">円/時は、1回ごとの金額が5回分たまると表示</p>' : ''}</section>`;
}
function effText(a) {
  const e = effRows(a), m = v => v == null ? '-' : Math.round(v); if (!e.band.length && !e.spot.length) return '';
  return `効率 回数/平均乗車分/乗車前の空車分/降車後の空車分/時間売上円\n${[...e.band, ...e.spot.filter(r => r.n), e.all].map(r => `${r.k} ${r.n}/${m(r.min)}/${m(r.before)}/${m(r.after)}/${m(r.h)}`).join('\n')}${e.spot.filter(r => r.stay.n).map(r => `\n${r.k}で降車後に同じ場所で乗車 ${r.stay.y}/${r.stay.n}`).join('')}`;
}
/* ChatGPTへ渡す集計。場所は市区町村名と SPOT の観光地だけを使い、手入力の施設名などは含めない */
const ward = s => { const w = String(s || '').split(' ')[0]; return /^[^\s\d]{1,6}[市区町村]$/.test(w) ? w : ''; };
function rideText(most) {
  const t = today(), a = rideFacts(addDays(t, -90), t); if (a.length < 5) return '';
  const m = v => v == null ? '-' : Math.round(v), y = g => g.amt == null ? '' : `/${Math.round(g.amt)}円`, rows = (g, n, f) => g.slice(0, n).map(f).join('\n');
  const area = groups(a, f => ward(f.r.from) && `${+f.r.on.slice(0, 2)}時台 ${ward(f.r.from)}`), drop = groups(a, f => ward(f.r.to)), way = groups(a, f => f.r.how), mix = groups(a, f => f.r.how && ward(f.r.from) && `${f.r.how} ${ward(f.r.from)}`);
  return [`乗車の集計(直近90日 全${a.length}回。金額は記録がある乗車の平均)`,
    effText(a),
    way.length ? `方法 回数/平均乗車分/乗車までの空車分\n${rows(way, 7, g => `${g.k} ${g.n}/${m(g.min)}/${m(g.before)}${y(g)}`)}` : '',
    area.length ? `時間帯と乗車地 回数/平均乗車分\n${rows(area, most, g => `${g.k} ${g.n}/${m(g.min)}${y(g)}`)}` : '',
    drop.length ? `降車地 回数/次の乗車までの空車分\n${rows(drop, Math.ceil(most * .7), g => `${g.k} ${g.n}/${m(g.after)}`)}` : '',
    most > 10 && mix.length ? `方法と乗車地 回数\n${rows(mix, Math.ceil(most * .6), g => `${g.k} ${g.n}`)}` : ''].filter(Boolean).join('\n\n');
}
const askHead = has => has ? `タクシー運転手の営業記録です。根拠の数字や日付を添えて、簡潔に教えてください。
1. どの時間帯に、どの地域・方法で待つとよいか
2. 降車した地域ごとに、次はどこへ向かうとよいか
3. 売上が良い日・悪い日の傾向と、メモから次に試すとよいこと
4. 仮説「4〜5km・2000円前後、金閣寺の付け待ち、嵐山の往復は効率がよい」は、この記録で確かめられるか
5回未満の区分は「まだ判断できない」としてください。` : `タクシー運転手の営業記録です。売上が良い日・悪い日の傾向、メモから分かること、次に試すとよいことを、根拠の日付を添えて簡潔に教えてください。`;
/* 文章を入れた状態でChatGPTを開くURL。長すぎると開けないので、日別はメモのある日を優先して入る分だけにする */
function shortText() {
  const t = today(), m = monthOf(t), ms = [-5, -4, -3, -2, -1, 0].map(i => shiftMonth(m, i)).map(k => [k, summary(k)]).filter(([, s]) => s.sales);
  const all = Object.keys(S.days).filter(k => k <= t && (k !== t || day(t).end) && k >= addDays(t, -380) && salesOf(k) != null && day(k).kind === 'work').sort().reverse();
  const near = all.filter(k => k >= addDays(t, -180)), wd = [1, 2, 3, 4, 5, 6, 0].map(i => { const a = near.filter(k => toDate(k).getDay() === i); return a.length ? `${WD[i]}${yen(Math.round(a.reduce((q, k) => q + salesOf(k), 0) / a.length))}` : ''; }).filter(Boolean).join(' ');
  const noted = k => day(k).memo || day(k).busy || day(k).tags.length, line = k => { const d = day(k); return [`${md(k)}${WD[toDate(k).getDay()]}`, salesOf(k), Wx.text(k).replace(' ', ''), d.km && d.occ != null ? `${Math.round(d.occ / d.km * 100)}%` : '', d.busy, ...d.tags, d.memo].filter(Boolean).join(' '); };
  const rides = rideText(10);
  const make = ks => `${askHead(rides)}

月別(売上円/出勤日数/実車率)
${ms.map(([k, s]) => `${k} ${s.sales}/${s.n}/${rate(s) ? rate(s).toFixed(1) + '%' : '-'}${k === m ? ' 月の途中' : ''}`).join('\n')}

曜日別の日平均(円)
${wd}

${Wx.ask()}${rides ? `\n${rides}\n` : ''}
主な日(売上円 天気と最高気温 実車率 メモ)
${ks.slice().sort().reverse().map(line).join('\n')}`;
  const pick = []; for (const k of [...all.filter(noted), ...all.filter(k => !noted(k))]) { if (encodeURIComponent(make([...pick, k])).length > 7500) break; pick.push(k); }
  return make(pick);
}
const askURL = () => `https://chatgpt.com/?q=${encodeURIComponent(shortText())}`;
function aiText() {
  const t = today(), m = monthOf(t), ms = [-5, -4, -3, -2, -1, 0].map(i => shiftMonth(m, i)).map(k => [k, summary(k)]).filter(([, s]) => s.sales);
  const noted = k => day(k).memo || day(k).busy || day(k).tags.length;   // 直近90日と、1年以内のメモがある日
  const ks = Object.keys(S.days).filter(k => k <= t && salesOf(k) != null && (k >= addDays(t, -90) || (k >= addDays(t, -380) && noted(k)))).sort();
  const rides = rideText(40);
  return `${askHead(rides)}

${rides ? `【${rides.replace('\n', '】\n')}\n\n` : ''}
【月別】
${ms.map(([k, s]) => `${k} 売上${yen(s.sales)}円 出勤${s.n}日 日平均${yen(perDay(s) || 0)}円 実車率${rate(s) ? rate(s).toFixed(1) + '%' : '不明'}${s.goal && s.goal.own ? ` 目標${yen(s.goal.yen)}円` : ''}`).join('\n')}

【日別 直近90日と、過去1年のメモがある日】
${ks.map(k => { const d = day(k); return [`${k}(${WD[toDate(k).getDay()]})`, Wx.full(k), d.start && `${d.start}-${d.end}`, `${yen(salesOf(k))}円`, d.km && d.occ != null ? `実車率${Math.round(d.occ / d.km * 100)}%` : '', d.busy, ...d.tags, d.memo].filter(Boolean).join(' '); }).join('\n')}`;
}
function openAI() {
  open(`<form data-form="ai">${head('ChatGPTに送る内容')}<label class="field"><span>「ChatGPTに聞く」で送る要約</span><textarea class="tall" readonly>${esc(shortText())}</textarea></label>
  <p class="sub" style="margin-top:16px">詳細版は長いため、共有かコピーで渡します。人名などは、送る前に削除できます。</p>
  <label class="field"><span>詳細版</span><textarea name="text" class="tall">${esc(aiText())}</textarea></label><div class="stack"><button class="btn main wide">詳細版を共有</button></div></form>`);
}
function ring(pct) {
  const c = 2 * Math.PI * 50, v = Math.min(100, Math.max(0, pct)) / 100 * c;
  return `<svg class="ring" viewBox="0 0 120 120" role="img" aria-label="達成率${Math.floor(pct)}%"><circle cx="60" cy="60" r="50"/>${v ? `<circle cx="60" cy="60" r="50" class="on" stroke-dasharray="${v} ${c}" transform="rotate(-90 60 60)"/>` : ''}<text x="60" y="66" text-anchor="middle" class="v">${Math.floor(pct)}<tspan font-size="16">%</tspan></text><text x="60" y="84" text-anchor="middle" class="t">達成率</text></svg>`;
}
/* 出勤日で均等に割った目標と、終わった日までの売上の差 */
function paceNote(s) {
  if (s.rest <= 0) return '<p class="pill">目標達成</p>';
  const t = today(), work = s.ks.filter(k => day(k).kind === 'work' && (S.set.work.includes(toDate(k).getDay()) || salesOf(k) != null));
  if (s.ks[s.ks.length - 1] < t) return '<p class="pill late">目標未達</p>';
  const past = work.filter(k => k < t || (k === t && day(k).end)); if (!past.length) return '';
  const d = past.reduce((a, k) => a + (salesOf(k) || 0), 0) - s.goal.yen * past.length / work.length;
  return Math.abs(d) < s.goal.yen * .01 ? '<p class="pill">目標ペースどおり</p>' : `<p class="pill ${d < 0 ? 'late' : ''}">ペースより ${yen(Math.abs(d))}円 ${d < 0 ? '遅れ' : '先行'}</p>`;
}
function spark(vals) {
  const a = vals.map((v, i) => [i, v]).filter(x => x[1] != null); if (a.length < 2) return '';
  const vs = a.map(x => x[1]), lo = Math.min(...vs), hi = Math.max(...vs), p = a.map(([i, v]) => [4 + i * 12, 22 - (hi === lo ? .5 : (v - lo) / (hi - lo)) * 18]), e = p[p.length - 1];
  return `<svg class="spark" viewBox="0 0 70 26" aria-hidden="true"><polyline points="${p.map(q => q.map(v => v.toFixed(1)).join()).join(' ')}"/><circle cx="${e[0]}" cy="${e[1]}" r="3"/></svg>`;
}
function hbars(rows, fmt) {
  const max = Math.max(...rows.map(r => r[1] || 0), 1);
  return `<div class="hbars ${rows.every(r => r[0].length < 2) ? 'short' : ''}">${rows.map(([a, v, b]) => `<div><span>${esc(a)}</span><div><i style="width:${(v || 0) / max * 100}%"></i></div><b>${v ? fmt(v) : '－'}</b>${b ? `<small class="sub">${b}</small>` : ''}</div>`).join('')}</div>`;
}
function vDash() {
  const m = shown || monthOf(today()), s = summary(m), pm = shiftMonth(m, -1), p = summary(pm);
  const pct = s.goal ? s.sales / s.goal.yen * 100 : null;
  const six = [-5, -4, -3, -2, -1, 0].map(i => { const k = shiftMonth(m, i); return [k, summary(k)]; });
  const tile = (t, fn, fmt, unit, pt) => {
    const a = fn(s), b = fn(p); let c = '前月記録なし';
    if (a != null && b) { const v = pt ? a - b : (a / b - 1) * 100; c = `前月比 ${v >= 0 ? '▲' : '▼'}${Math.abs(v).toFixed(1)}${pt ? 'pt' : '%'}`; }
    return `<div><p class="sub row">${t}${spark(six.map(([, q]) => fn(q)))}</p><p class="num">${a == null ? '－' : fmt(a)}<small>${a == null ? '' : unit}</small></p><p class="sub">${a == null ? '' : c}</p></div>`;
  };
  const [mt, mf, mfmt, unit] = METRICS[metric], vals = six.map(([, q]) => mf(q)), top = Math.max(1, ...vals.map(v => v || 0), ...(metric === 'sales' ? six.map(([, q]) => q.goal ? q.goal.yen : 0) : []));
  const from = six[0][1].ks[0], to = s.ks[s.ks.length - 1], inR = k => k >= from && k <= to;
  const ds = [...new Set([...Object.keys(S.days), ...S.rides.map(r => r.day)])].filter(k => inR(k) && day(k).kind === 'work' && salesOf(k) != null && k !== (day(today()).end ? '' : today()));
  const wd = [1, 2, 3, 4, 5, 6, 0].map(i => { const a = ds.filter(k => toDate(k).getDay() === i); return [WD[i], a.length ? a.reduce((q, k) => q + salesOf(k), 0) / a.length : 0, a.length ? `${a.length}日` : '']; }).filter(r => r[1]);
  const mine = S.rides.filter(r => r.off && r.day >= s.ks[0] && r.day <= to), withAmt = mine.filter(r => r.amt != null);
  const priced = !NEW || (withAmt.length > 0 && withAmt.length * 2 >= mine.length), rs = priced ? withAmt : mine, val = r => priced ? r.amt : 1;   // 金額のない乗車が多ければ、回数で見せる
  const hr = Array(24).fill(0), hc = Array(24).fill(0); rs.forEach(r => { const h = parseInt(r.on, 10); hr[h] += val(r); hc[h]++; });
  const used = hr.map((v, i) => hc[i] ? i : -1).filter(i => i >= 0), h0 = used[0], h1 = used[used.length - 1], hm2 = Math.max(1, ...hr);
  const ar = {}; rs.forEach(r => { if (r.from) { const a = ar[r.from.split(' ')[0]] ||= [0, 0]; a[0] += val(r); a[1]++; } });
  const area = Object.entries(ar).map(([a, v]) => [a, v[0], priced ? `${v[1]}回` : '']).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const perDayRides = q => { const t = today(), a = S.rides.filter(r => r.off && r.day >= q.ks[0] && r.day <= q.ks[q.ks.length - 1] && (r.day !== t || day(t).end)); return a.length ? a.length / new Set(a.map(r => r.day)).size : null; };
  const top1 = a => a.slice().sort((x, y) => y[1] - x[1])[0], unit1 = v => priced ? yen(v) + '円' : v + '回';
  const wayRows = rideFacts(s.ks[0], to), way1 = groups(wayRows, f => f.r.how || '未選択')[0], sky1 = top1(Wx.sky()), peak = hr.indexOf(Math.max(...hr));
  const pWeek = `<section class="panel"><h2>曜日別 日平均</h2><p class="sub">直近6か月</p>${wd.length ? hbars(wd, v => yen(v) + '円') : '<p class="sub">記録なし</p>'}</section>`;
  const pHour = `<section class="panel"><h2>時間帯別${priced ? '売上' : ' 回数'}</h2>${used.length ? `<figure><div class="hours">${Array.from({ length: h1 - h0 + 1 }, (_, i) => i + h0).map(h => `<div data-tip="${h}時台　${priced ? `${yen(hr[h])}円　` : ''}${hc[h]}回"><i style="height:${Math.round(hr[h] / hm2 * 112)}px"></i><span>${h}</span></div>`).join('')}</div>${hint(`乗車時刻で集計、棒を押すと${priced ? '金額' : '回数'}を表示`)}</figure>` : `<p class="sub">${NEW ? '乗車・降車を記録すると表示されます。' : '1回ごとの金額を登録すると表示されます。'}</p>`}</section>`;
  const pArea = area.length ? `<section class="panel"><h2>乗車地別${priced ? '売上' : ' 回数'}</h2>${hbars(area, unit1)}</section>` : '', pWay = `<section class="panel"><h2>乗車方法別</h2>${wayBox(wayRows)}</section>`;
  const pSix = `<section class="panel"><h2>6か月推移</h2><fieldset class="seg tight${NEW ? ' four' : ''}">${Object.entries(METRICS).map(([k, [t]]) => `<label><input type="radio" name="mt" data-metric="${k}" ${k === metric ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
  <div class="months" role="img" aria-label="${mt}の6か月推移">${six.map(([k, q], i) => `<div class="${k === m ? 'now' : ''}"><div class="col">${metric === 'sales' && q.goal && vals[i] ? `<u style="bottom:${q.goal.yen / top * 100}%"></u>` : ''}${vals[i] ? `<b style="bottom:${vals[i] / top * 100}%">${mfmt(vals[i])}</b><i style="height:${vals[i] / top * 100}%"></i>` : ''}</div><span>${+k.slice(5)}月</span></div>`).join('')}</div>
  <p class="sub">単位 ${unit}${metric === 'sales' && six.some(([, q]) => q.goal) ? '、横線は目標' : ''}</p></section>`;
  return `${TRY ? '' : Calls.box()}${monthNav(m, s)}
  <div class="cols"><div><div class="hero light"><div class="row"><h2>売上</h2><button class="link" data-goal="${m}">${s.goal && s.goal.own ? '目標変更' : '目標設定'}</button></div>
  <div class="lead">${pct == null ? '' : ring(pct)}<div><p class="big">${yen(s.sales)}<small>円</small></p>${s.goal ? `<p class="sub">目標 ${yen(s.goal.yen)}円</p>${paceNote(s)}` : ''}</div></div>
  ${s.goal ? `<div class="trio"><div><p class="sub">${s.rest > 0 ? '残額' : '超過'}</p><b>${yen(Math.abs(s.rest))}<small>円</small></b></div><div><p class="sub">残日数</p><b>${s.left}<small>日</small></b></div><div><p class="sub">必要日額</p><b>${s.pace ? `${yen(s.pace)}<small>円</small>` : '－'}</b></div></div>` : '<p class="sub">目標を設定すると、達成率と必要日額を表示</p>'}
  <figure>${burnup(s)}${hint('グラフの日付を押すと、その日を表示')}</figure></div>
  ${payBox(s)}
  <div class="tiles">${tile('日平均', perDay, yen, '円')}${tile('実車率', rate, v => v.toFixed(1), '%', true)}${tile('時間売上', perHour, yen, '円')}${priced ? tile('回単価', perRide, yen, '円') : tile('1日の乗車', perDayRides, v => v.toFixed(1), '回')}</div>
  <button class="btn wide mapbtn" data-act="map">動線地図</button></div>
  <div>${TRY ? '' : insightBox() + pSix}
  ${NEW ? `<section class="panel folds">${TRY ? foldBox('six', pSix, '売上・実車率など') + foldBox('tips', insightBox(), 'ChatGPTに聞く') : ''}${foldBox('week', pWeek, wd.length ? `${top1(wd)[0]}曜が高い` : '')}${foldBox('sky', Wx.box(), sky1 ? `${sky1[0]}が高い` : '')}${foldBox('hour', pHour, used.length ? `${peak}時台が多い` : '')}${foldBox('area', pArea, area.length ? area[0][0] : '')}${foldBox('way', pWay, way1 ? `${esc(way1.k)} ${Math.round(way1.n / wayRows.length * 100)}%` : '')}${foldBox('eff', effBox(), '距離・観光地')}</section></div></div>` : `${pWeek}
  ${Wx.box()}
  ${pHour}
  ${pArea}
  ${pWay}
  ${effBox()}</div></div>`}`;
}
function vMonth() {
  const m = shown || monthOf(today()), s = summary(m);
  const item = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
  const rows = s.ks.filter(k => S.days[k] || S.rides.some(r => r.day === k)).reverse().map(k => {
    const d = day(k), y = salesOf(k), w = toDate(k).getDay(), kind = { off: '休日', paid: '有給' }[d.kind];
    const info = [kind || (isEmpty(k) ? '出勤予定' : ''), Wx.text(k), d.busy === '普通' ? '' : d.busy, ...d.tags, d.km && d.occ != null ? `実車率${Math.round(d.occ / d.km * 100)}%` : '', d.memo].filter(Boolean).join('、');
    return `<li><button data-day="${k}"><span class="${w === 0 ? 'sun' : w === 6 ? 'sat' : ''}">${md(k)}（${WD[w]}）</span><span class="sub">${esc(info)}</span>${y != null ? `<strong>${yen(y)}円</strong>` : '<strong class="none">－</strong>'}</button></li>`;
  }).join('');
  return `${monthNav(m, s)}
  <div class="cols"><div>${NEW ? '' : `<section class="panel light"><h2>売上</h2><figure>${burnup(s)}${hint("グラフの日付を押すと、その日を表示")}</figure></section>`}
  <section><h2>月計</h2><dl>${item('売上', yen(s.sales) + '円')}${item('支給額', yen(payOf(s.sales).yen) + '円')}${item('歩合率', payOf(s.sales).rate + '%')}${item('出勤', s.n + '日')}${item('走行', yen(s.km) + 'km')}${item('実車', yen(s.occ) + 'km')}${item('営業時間', s.min ? (s.min / 60).toFixed(1) + '時間' : '－')}${item('休憩', +s.brk.toFixed(1) + '時間')}${item('乗車', s.rides + '回')}${item('チップ', yen(s.tip) + '円')}${item('休日', s.off + '日')}${item('有給', s.paid + '日')}</dl>
  <div class="row" style="margin-top:12px"><p class="sub monthmemo">${esc(S.notes[m] || '月メモなし')}</p><button class="link" data-act="monthnote">月メモ</button></div></section>
  <section class="stack two" style="margin-top:14px"><button class="btn" data-act="plan">出勤予定</button><button class="btn" data-act="search">記録検索</button></section></div>
  <div><section><div class="row"><h2>日別記録</h2><button class="link" data-act="pick">日付指定</button></div>${rows ? `<ul class="list days">${rows}</ul>` : '<p class="sub">記録なし</p>'}</section></div></div>`;
}
function vSettings() {
  const c = S.set.close;
  return `<h1>設定</h1>
  <section><label class="field"><span>締め日</span><select data-set="close">${[[0, '月末'], [10, '10日'], [15, '15日'], [20, '20日'], [25, '25日']].map(([v, t]) => `<option value="${v}" ${v === c ? 'selected' : ''}>${t}</option>`).join('')}</select></label></section>
  <section><h2>基本出勤日</h2><p class="sub">目標までの残日数の計算に使用。個別の休日は、日別記録で設定。</p><fieldset class="seg tight" style="margin-top:8px">${[1, 2, 3, 4, 5, 6, 0].map(i => `<label><input type="checkbox" data-work="${i}" ${S.set.work.includes(i) ? 'checked' : ''}><span>${WD[i]}</span></label>`).join('')}</fieldset></section>
  <section><h2>位置記録</h2><p class="sub">乗車・降車・配車通知を押した位置を保存し、地名を自動入力。地名の取得時は国土地理院に、動線地図の表示時はGoogleに、座標だけを送信。</p><fieldset class="seg" style="margin-top:8px">${[['name', '地名まで'], ['pos', '位置のみ'], ['', '無効']].map(([v, t]) => `<label><input type="radio" name="pl" data-place="${v}" ${S.set.place === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset></section>
  ${DEMO ? '<section><h2>朝の画面を試す</h2><p class="sub">本日の架空の記録を消し、出庫前の画面に戻す。</p><button class="btn wide" data-act="morning" style="margin-top:8px">朝の画面にする</button></section>' : ''}
  ${Nav.setting()}
  ${typeof Sync === 'undefined' ? '' : Sync.box()}
  <section><h2>バックアップ</h2><p class="sub">機種変更や故障に備え、定期的に保存。</p><div class="stack" style="margin-top:12px"><button class="btn main wide" data-act="backup">バックアップ保存</button><button class="btn wide" data-act="csv">CSV出力（表計算用）</button><button class="btn wide" data-act="restore">バックアップ復元</button></div><input type="file" id="file" accept=".json,application/json" hidden></section>
  <section><p class="sub">天気は京都市の推定値で、自動で付きます。<a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a></p><p class="sub">開くたびに自動で最新版に更新${version ? `（現在 ver. ${version}）` : ''}</p><button class="link" data-act="news">更新内容を見る</button></section>`;
}

/* ---- 入力画面 ---- */
const sheet = $('#sheet');
function open(html) { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
const head = t => `<div class="row"><h1 tabindex="-1" autofocus>${t}</h1><button type="button" class="link x" data-act="cancel" aria-label="閉じる">×</button></div>`;
const field = (t, name, v, attr = '', unit = '') => `<label class="field"><span>${t}</span><div class="unit"><input name="${name}" value="${esc(v ?? '')}" autocomplete="off" ${attr}>${unit ? `<em>${unit}</em>` : ''}</div></label>`;
const chips = (t, name, all, v, type) => `<fieldset class="seg field"><legend>${t}</legend>${all.map(x => `<label><input type="${type}" name="${name}" value="${x}" ${v.includes(x) && v.length ? 'checked' : ''}><span>${x}</span></label>`).join('')}</fieldset>`;
const memoField = (v, ph) => `<div class="field"><div class="row"><label for="memo"><b>メモ</b></label><button type="button" class="btn voicebtn" data-voice aria-pressed="false">${MIC}<span>音声入力</span></button></div><textarea id="memo" name="memo" placeholder="${ph}">${esc(v)}</textarea><p class="sub" id="voicemsg" role="status"></p></div>`;

/* ---- 音声入力。押すと聞き取り、話し終えるか、もう一度押すと止まる ----
   iPhone・iPad では、地図のアプリへ切り替えて戻るとブラウザのマイクに音が入らなくなる（聞き取りも録音も。開き直しても戻らないことがある）。
   そのため、入力欄を開いてキーボードのマイクに任せる */
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canHear = () => !!Speech && !iOS, KEYMIC = 'キーボードのマイクを押して話す';
/* onText(文) は聞き取るたび、onSay(知らせ) は途中、onDone(知らせ) は終わりに1回だけ。返り値の stop() は手で止める、drop() は知らせずに手放す */
function hear(onText, onSay, onDone) {
  const r = new Speech(); let quiet = false, over = false, bad = '', t;
  const finish = m => { if (over) return; over = true; clearTimeout(t); r.onresult = r.onerror = r.onend = null; if (!quiet) onDone(m); };
  const cut = () => { try { r.stop(); } catch { /* もう止まっている */ } };
  r.lang = 'ja-JP'; r.interimResults = true; r.continuous = false;
  r.onresult = e => onText(Array.from(e.results, x => x[0].transcript).join('').trim());
  r.onerror = e => { bad = { 'not-allowed': 'マイクが許可されていません。端末の設定で許可してください', 'service-not-allowed': '音声入力が使えません', network: '通信できず、聞き取れませんでした', 'audio-capture': 'マイクが見つかりません', aborted: '' }[e.error] ?? '聞き取れませんでした。もう一度押してください'; };
  r.onend = () => finish(bad);
  onSay('聞き取り中');
  try { r.start(); } catch { setTimeout(() => finish('音声入力を始められませんでした')); }
  return { stop() { cut(); t = setTimeout(() => finish(bad), 1000); }, drop() { quiet = true; cut(); finish(''); } };
}
/* キーボードのマイクの場所を示す帯。メモと行き先の欄を押してキーボードが出ている間、そのすぐ上に出し、文字が入ったら消す。
   矢印は右下にマイクがある iPhone（ホームボタンなし）向け。ほかの端末では位置が違うので、言葉だけにする */
const micBar = (() => {
  const vv = window.visualViewport; if (!iOS || !vv) return { show() {} };
  const notch = /iPhone/.test(navigator.userAgent) && Math.max(screen.width, screen.height) / Math.min(screen.width, screen.height) > 2;
  const bar = document.createElement('div'); bar.className = 'micbar'; bar.setAttribute('aria-hidden', 'true');
  let box = null;
  const place = () => {
    const up = box && innerHeight - vv.height > 150, arrow = notch && vv.width < vv.height * 1.6;   // 外付けキーボードのときは出さない
    bar.classList.toggle('show', !!up); if (!up) return;
    bar.innerHTML = `<div>${arrow ? `<span>右下の</span>${MIC}<span>を押して話す</span><svg class="to" viewBox="0 0 24 24" width="30" height="30"><path d="M12 3v17M5 13l7 7 7-7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>` : `<span>キーボードの</span>${MIC}<span>を押して話す</span>`}</div>`; bar.classList.toggle('tail', arrow);
    const y = vv.offsetTop + vv.height - bar.offsetHeight; bar.style.top = `${y}px`;
    const over = box.getBoundingClientRect().bottom + 8 - y; if (over > 0) (box.closest('dialog') || window).scrollBy(0, over);
  };
  const show = x => { box = x; (x.closest('dialog') || document.body).append(bar); place(); };
  const hide = () => { box = null; bar.remove(); };
  const mine = e => ['memo', 'navto'].includes(e.target.id);
  addEventListener('focusin', e => { if (mine(e)) show(e.target); });
  addEventListener('focusout', e => { if (mine(e)) hide(); });
  addEventListener('input', e => { if (mine(e) && e.isTrusted) hide(); });
  vv.addEventListener('resize', place); vv.addEventListener('scroll', place);
  return { show };
})();
let ear = null;
function stopVoice() { const e = ear; ear = null; if (e) e.drop(); }
function voice() {
  const box = $('#memo'), btn = $('[data-voice]'), msg = $('#voicemsg');
  if (ear) { ear.stop(); return; }
  if (!canHear()) { box.focus(); micBar.show(box); msg.textContent = KEYMIC; return; }
  const base = box.value.trim(); btn.setAttribute('aria-pressed', 'true'); $('span', btn).textContent = '停止';
  ear = hear(t => { box.value = base && t ? `${base}、${t}` : base || t; box.dispatchEvent(new Event('input', { bubbles: true })); },
    t => { msg.textContent = t; },
    t => { ear = null; btn.setAttribute('aria-pressed', 'false'); $('span', btn).textContent = '音声入力'; msg.textContent = t; });
}
/* 本日画面からの音声メモ。開いたらすぐ聞き取る */
function openNote() {
  const k = today(), r = openRide() || ridesOf(k).filter(x => x.off).pop();
  open(`<form data-form="note" data-k="${k}" data-ride="${r ? esc(r.id) : ''}">${head('メモ')}
  ${r ? `<fieldset class="seg field"><label><input type="radio" name="to" value="day" ${openRide() ? '' : 'checked'}><span>本日</span></label><label><input type="radio" name="to" value="ride" ${openRide() ? 'checked' : ''}><span>${showT(r.on)}の乗車</span></label></fieldset>` : ''}
  ${memoField('', '')}<p class="err" role="alert"></p><div class="stack"><button class="btn main wide">保存</button></div></form>`);
  voice();
}
/* 締め期間の予定表。押すたびに 出勤→休日→有給 */
function openPlan(m) {
  const ks = daysIn(m), t = today(), pad = (toDate(ks[0]).getDay() + 6) % 7;
  const state = k => S.days[k] ? day(k).kind : S.set.work.includes(toDate(k).getDay()) ? 'work' : 'off';
  const n = ks.filter(k => state(k) === 'work').length;
  const cnt = x => ks.filter(k => state(k) === x).length;
  open(`${head('出勤予定')}<div class="row monthnav"><button type="button" data-planm="${shiftMonth(m, -1)}" aria-label="前月" ${m <= monthOf(t) ? 'disabled' : ''}>‹</button><div><b>${+m.slice(5)}月分</b><p class="sub">${md(ks[0])}〜${md(ks[ks.length - 1])}</p></div><button type="button" data-planm="${shiftMonth(m, 1)}" aria-label="翌月">›</button></div>
  <p class="sub">日付を押すたびに、出勤→休日→有給と切替。出勤 ${n}日、有給 ${cnt('paid')}日</p>
  <div class="cal" data-m="${m}">${['月', '火', '水', '木', '金', '土', '日'].map(x => `<b>${x}</b>`).join('')}${'<span></span>'.repeat(pad)}${ks.map(k => { const s = state(k); return `<button type="button" class="${s}" data-plan="${k}" ${k < t || !isEmpty(k) ? 'disabled' : ''}>${toDate(k).getDate()}<small>${{ work: '出勤', off: '休日', paid: '有給' }[s]}</small></button>`; }).join('')}</div>
  <p class="sub">記録のある日と過去の日は、日別記録で変更</p>`);
}
function cyclePlan(k) {
  const base = S.set.work.includes(toDate(k).getDay()) ? 'work' : 'off', now = S.days[k] ? day(k).kind : base;
  const next = { work: 'off', off: 'paid', paid: 'work' }[now];
  if (next === base) delete S.days[k]; else S.days[k] = { ...NODAY, tags: [], kind: next };
  save(); const y = sheet.scrollTop; openPlan(monthOf(k)); sheet.scrollTop = y; $(`[data-plan="${k}"]`).focus();
}
function openSearch(q = '') {
  open(`<form data-form="search">${head('記録検索')}${field('語句', 'q', q, 'type="search" enterkeyhint="search" placeholder="例 京都駅、雨、事故"')}</form><div id="found"></div>`);
  if (q) $('#found').innerHTML = find(q); else $('[name=q]', sheet).focus();
}
function find(q) {
  const ws = q.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean), hit = a => { const t = a.filter(Boolean).join(' ').normalize('NFKC').toLowerCase(); return ws.every(w => t.includes(w) || (w === 'didi' && /\bdd|dd(?=[^a-z]|$)/.test(t))); };
  if (!ws.length) return '';
  const out = [];
  for (const k of Object.keys(S.days)) { const d = day(k); if (hit([d.memo, d.car, d.busy, ...d.tags, { off: '休日', paid: '有給' }[d.kind]])) out.push([k, `<li><button data-day="${k}"><span>${k.slice(2, 4)}/${md(k)}</span><span class="sub wrap">${esc([d.busy, ...d.tags, d.car, d.memo].filter(Boolean).join('、'))}</span><strong>${salesOf(k) != null ? yen(salesOf(k)) + '円' : ''}</strong></button></li>`]); }
  for (const r of S.rides) if (hit([r.memo, r.how, r.from, r.to, ...(r.tags || [])])) out.push([r.day, `<li><button data-ride="${esc(r.id)}"><span>${r.day.slice(2, 4)}/${md(r.day)}</span><span class="sub wrap">${esc([r.on.replace(/^0/, ''), r.from || r.to ? `${r.from || '－'}→${r.to || '－'}` : '', r.how, ...(r.tags || []), r.memo].filter(Boolean).join('、'))}</span><strong>${r.amt != null ? yen(r.amt) + '円' : ''}</strong></button></li>`]);
  out.sort((a, b) => a[0] < b[0] ? 1 : -1);
  return `<p class="sub">${out.length}件${out.length > 100 ? '、新しい100件を表示' : ''}</p><ul class="list days">${out.slice(0, 100).map(x => x[1]).join('')}</ul>`;
}
function openMonthNote(m) {
  open(`<form data-form="monthnote" data-m="${m}">${head(`${+m.slice(5)}月 メモ`)}${memoField(S.notes[m] || '', '')}<div class="stack"><button class="btn main wide">保存</button></div></form>`);
}
/* 終業時のまとめ。比べる相手は、その日より前の実績だけ */
const isWork = k => S.days[k] ? day(k).kind === 'work' : S.set.work.includes(toDate(k).getDay());
const pastWork = (k, n) => Object.keys(S.days).filter(x => x < k && x >= addDays(k, -n) && day(x).kind === 'work' && salesOf(x) != null).sort();
function dayFacts(k) {
  const d = day(k), y = salesOf(k), w = workMin(d);
  return { sales: y, rate: d.km && d.occ != null ? d.occ / d.km * 100 : null, start: d.start ? mins(d.start) : null, work: w || null, hour: w && y != null ? y / w * 60 : null };
}
/* ふだんとの違いがいちばん大きいものを1つ。ばらつきの範囲内なら何も出さない */
function notice(k) {
  const me = dayFacts(k), near = pastWork(k, 90), past = near.slice(-30).map(dayFacts), c = [];
  if (near.length >= 20) { const n = near.filter(x => salesOf(x) >= me.sales).length; if (n < 3) return `この3か月で${n ? `${n + 1}番目に` : 'いちばん'}高い売上でした`; }
  const add = (v, a, least, text) => {
    a = a.filter(x => x != null); if (v == null || a.length < 8) return;
    const m = mean(a), sd = Math.sqrt(mean(a.map(x => (x - m) ** 2))), diff = v - m;
    if (sd && Math.abs(diff) >= least && Math.abs(diff) >= sd) c.push([Math.abs(diff) / sd, text(Math.abs(diff), diff > 0)]);
  };
  const m5 = v => dur(Math.round(v / 5) * 5);
  add(me.rate, past.map(x => x.rate), 3, (v, up) => `実車率が、直近の平均より${Math.round(v)}ポイント${up ? '高い' : '低い'}日でした`);
  add(me.start, past.map(x => x.start), 20, (v, up) => `開始が、直近の平均より${m5(v)}${up ? '遅い' : '早い'}日でした`);
  add(me.work, past.map(x => x.work), 30, (v, up) => `営業時間が、直近の平均より${m5(v)}${up ? '長い' : '短い'}日でした`);
  add(me.hour, past.map(x => x.hour), 200, (v, up) => `1時間あたりの売上が、直近の平均より${yen(v)}円${up ? '高い' : '低い'}日でした`);
  const wx = Wx.of(k); if (wx) add(me.sales, pastWork(k, 365).filter(x => (Wx.of(x) || [])[0] === wx[0]).map(salesOf), 1000, (v, up) => `${wx[0]}の日の平均より${yen(v)}円${up ? '高い' : '低い'}売上でした`);
  const g = {}; for (const f of rideFacts(addDays(k, -60), k)) if (f.after != null) (g[f.r.day] ||= []).push(f.after);
  const gap = x => g[x] && g[x].length >= 4 ? mean(g[x]) : null;
  add(gap(k), Object.keys(g).filter(x => x < k).map(gap), 3, (v, up) => `降車から次の乗車までが、直近の平均より${Math.round(v)}分${up ? '長い' : '短い'}日でした`);
  return c.length ? c.sort((a, b) => b[0] - a[0])[0][1] : '';
}
function openWrap(k) {
  const me = dayFacts(k), now = k === today(), m = monthOf(k), s = summary(m), wd = toDate(k).getDay();
  const past = pastWork(k, 90), same = past.filter(x => toDate(x).getDay() === wd), base = same.length >= 3 ? same : past.length >= 5 ? past : [];
  const diff = base.length ? Math.round(me.sales - mean(base.map(salesOf))) : null, note = notice(k), e = now && edge(m, s);
  const line = (a, b) => `<p class="row"><span>${a}</span><b>${b}</b></p>`;
  let month = '', next = '';
  if (now) {
    const g = s.goal && s.goal.yen, up = e && e.p.next;
    month = `<section><h2>今月 ${yen(s.sales)}円</h2>
    ${g ? s.rest <= 0 ? line(`目標 ${yen(g)}円`, '達成') : line(`目標 ${yen(g)}円まで`, s.left ? `1日 ${yen(s.pace)}円` : `あと ${yen(s.rest)}円`) : ''}
    ${up ? line(`${up.rate}%（${yen(e.sales + up.gap)}円）まで`, s.left ? `1日 ${yen(e.need)}円` : `あと ${yen(up.gap)}円`) : ''}
    <p class="sub">${s.left ? `${md(s.ks[s.ks.length - 1])}締め　残り${s.left}日` : '今月分の出勤予定は終了'}</p></section>`;
    const t = addDays(k, 1); let w = t; for (let i = 0; i < 31 && !isWork(w); i++) w = addDays(w, 1);
    next = `<section><h2>明日</h2>${line(isWork(t) ? '出勤予定' : day(t).kind === 'paid' && S.days[t] ? '有給' : '休日', Wx.full(t))}${w !== t && isWork(w) ? `<p class="sub">次の出勤 ${label(w)}</p>` : ''}</section>`;
  }
  open(`<div class="wrap">${head(now ? 'お疲れさまでした' : 'この日のまとめ')}<p class="sub">${label(k)}${Wx.of(k) ? `　${Wx.full(k)}` : ''}</p>
  <p class="num big">${yen(me.sales)}<small>円</small></p>
  ${diff == null ? '' : `<p>${base === same ? `${WD[wd]}曜` : '出勤日'}の平均より <b>${diff < 0 ? '−' : '＋'}${yen(Math.abs(diff))}円</b> <span class="sub">直近3か月</span></p>`}
  ${me.hour || me.rate != null ? `<p class="sub">${[me.hour ? `1時間あたり ${yen(me.hour)}円` : '', me.rate != null ? `実車率 ${Math.round(me.rate)}%` : ''].filter(Boolean).join('　')}</p>` : ''}
  ${note ? `<p class="notice">${note}</p>` : ''}${month}${next}
  <div class="stack"><button type="button" class="btn main wide" data-act="cancel">閉じる</button>${now ? '<button type="button" class="btn wide" data-act="note">メモを残す</button>' : ''}</div></div>`);
  $('h1', sheet).focus();
}
function openDay(k, closing) {
  const d = day(k), sum = rideSum(k), rs = ridesOf(k);
  const cars = [...new Set(Object.keys(S.days).sort().reverse().map(x => S.days[x].car).filter(Boolean))].slice(0, 4);
  const lastRest = Object.keys(S.days).filter(x => x < k && S.days[x].rest != null).sort().pop();
  const miss = rs.filter(r => r.off && r.amt == null).length;
  const sales = field('日計売上', 'sales', d.sales, `inputmode="numeric" placeholder="${sum != null && !miss ? yen(sum) : ''}"`, '円') + (sum == null ? '' : `<p class="sub">${miss ? `金額のない乗車が${miss}回あります。1日の合計を入力してください` : `未入力の場合、乗車ごとの合計 ${yen(sum)}円 を使用`}</p>`);
  const kinds = `<fieldset class="seg field">${[['work', '出勤'], ['off', '休日'], ['paid', '有給']].map(([v, t]) => `<label><input type="radio" name="kind" value="${v}" ${d.kind === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`;
  const start = field('開始', 'start', d.start, 'type="time"'), end = field('終了', 'end', d.end || (closing ? hm(new Date()) : ''), 'type="time"');
  const rest = field('休憩', 'rest', d.rest, `inputmode="decimal" placeholder="${lastRest ? `前回 ${S.days[lastRest].rest}` : '例 1.5'}"`, '時間');
  const dist = `<div class="two">${field('走行距離', 'km', d.km, 'inputmode="decimal"', 'km')}${field('実車距離', 'occ', d.occ, 'inputmode="decimal"', 'km')}</div><p class="calc" id="calc"></p>`;
  const more = `${chips('繁閑', 'busy', BUSY, d.busy, 'radio')}
  ${chips('出来事', 'tags', TAGS, d.tags, 'checkbox')}
  <div class="two">${field('車両番号', 'car', d.car, 'inputmode="numeric"')}${field('チップ', 'tip', d.tip, `inputmode="numeric" placeholder="${tipOf(k) ? yen(tipOf(k)) : ''}"`, '円')}</div>
  ${cars.length ? `<p class="cars">${cars.map(c => `<button type="button" class="btn" data-car="${esc(c)}">${esc(c)}</button>`).join('')}</p>` : ''}`;
  const memo = memoField(d.memo, '例 駅前が混雑、午後から閑散'), short = NEW && closing;   // 営業終了では毎日入れるものだけを上に出す
  open(`<form data-form="day" data-k="${k}">${head(label(k))}${Wx.of(k) ? `<p class="wx">京都 ${Wx.full(k)}</p>` : ''}
  ${closing ? `<div class="first">${sales}</div>` : ''}
  ${short ? `<div class="two">${end}${rest}</div>${dist}${memo}<div class="more">${fold('more', 'その他', '開始・繁閑・出来事・車両・チップ', `${kinds}${start}${more}`, d.kind !== 'work' || !d.start)}</div>`
    : `${kinds}<div class="two">${start}${end}</div>${rest}${closing ? '' : sales}${dist}${more}${memo}`}
  <p class="err" role="alert"></p><div class="stack"><button class="btn main wide">保存</button></div>
  ${!closing && d.kind === 'work' && salesOf(k) != null ? `<p><button type="button" class="link" data-wrap="${k}">この日のまとめ</button></p>` : ''}
  <section><div class="row"><h2>乗車履歴</h2><span>${rs.some(r => r.onPos) ? `<button type="button" class="link" data-mapday="${k}">地図</button>　` : ''}<button type="button" class="link" data-addride="${k}">乗車追加</button></span></div>${rs.length ? `<ul class="list rides">${rs.map(rideRow).join('')}</ul>` : ''}</section>
  ${S.days[k] || rs.length ? `<section class="stack"><button type="button" class="btn bad wide" data-delday="${k}">この日の記録を削除</button></section>` : ''}</form>`);
  calc();
}
function calc() {
  const f = $('form[data-form=day]', sheet); if (!f) return;
  const w = f.start.value && f.end.value ? workMin({ start: f.start.value, end: f.end.value, rest: parseNum(f.rest.value, true) || 0 }) : null;
  const a = parseNum(f.km.value, true), b = parseNum(f.occ.value, true);
  $('#calc').textContent = `営業時間 ${w == null ? '－' : dur(w)}　実車率 ${a && b != null && b <= a ? (b / a * 100).toFixed(1) + '%' : '－'}`;
}
const gmap = r => r.onPos ? `<a class="link" target="_blank" rel="noopener" href="https://www.google.com/maps/${r.offPos ? `dir/?api=1&travelmode=driving&origin=${r.onPos.lat},${r.onPos.lng}&destination=${r.offPos.lat},${r.offPos.lng}` : `search/?api=1&query=${r.onPos.lat},${r.onPos.lng}`}">Googleマップで${r.offPos ? '道順' : '場所'}を表示</a>` : '';
/* ---- 動線地図 ---- */
const PAL = ['#00A0DC', '#1557FF', '#C2188F'];
const COLORS = {
  amt: ['金額', [['〜1,500円', r => r.amt != null && r.amt <= 1500], ['〜3,000円', r => r.amt != null && r.amt <= 3000], ['3,000円超', r => r.amt > 3000]]],
  time: ['時間帯', [['〜9時台', r => +r.on.slice(0, 2) < 10], ['10〜13時台', r => +r.on.slice(0, 2) < 14], ['14時台〜', () => true]]]
};
let mapBy = NEW ? 'time' : 'amt', mapSpan = 'day', mapDay = null;
function openMap(k) {
  if (k) { mapSpan = 'day'; mapDay = k; }
  const dk = mapDay || today(), m = shown || monthOf(today()), ks = daysIn(m), a6 = daysIn(shiftMonth(m, -5))[0];
  const inS = { day: r => r.day === dk, month: r => r.day >= ks[0] && r.day <= ks[ks.length - 1], half: r => r.day >= a6 && r.day <= ks[ks.length - 1] }[mapSpan];
  const all = S.rides.filter(r => r.off && inS(r)), rs = all.filter(r => r.onPos).sort((a, b) => a.day + a.on < b.day + b.on ? 1 : -1), use = rs.slice(0, 400), bins = COLORS[mapBy][1];
  const bin = r => bins.findIndex(b => b[1](r)), pick = (n, opts, v) => `<fieldset class="seg tight">${opts.map(([x, t]) => `<label><input type="radio" name="${n}" data-map="${n}" value="${x}" ${x === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`;
  open(`${head('動線地図')}<div class="mapctl">${pick('span', [['day', dk === today() ? '本日' : md(dk)], ['month', `${+m.slice(5)}月`], ['half', '6か月']], mapSpan)}${pick('by', Object.entries(COLORS).map(([x, [t]]) => [x, t]), mapBy)}</div>
  <p class="legend">${bins.map(([t], i) => `<span><i style="border-color:${PAL[i]}"></i>${t}</span>`).join('')}</p>
  <div class="map" id="map"><p class="sub">${use.length ? '地図を読込中' : '位置つきの乗車記録がまだありません。'}</p></div>
  <p class="sub">●乗車　○降車　<span id="mapnote">${mapSpan !== 'half' ? '' : '線は2地点を結んだもので、実際の道順ではありません。'}</span>${rs.length > 400 ? '新しい400回を表示。' : ''}${all.length > rs.length ? `位置なし ${all.length - rs.length}回。` : ''}</p>`);
  /* 道路に沿った線。回数が多い6か月は2地点の線のまま。乗車から降車までだけ。次の乗車までは流して走るので描かない */
  const near = (a, b) => km2(a, b) < .15, asc = use.slice().reverse(), one = mapSpan === 'day';
  const wayOf = r => mapSpan !== 'half' ? { road: !!r.offPos && !near(r.onPos, r.offPos), ...(one ? { no: asc.indexOf(r) + 1 } : {}) } : {};
  const told = x => { const e = $('#mapnote'); if (!e) return;
    e.textContent = x.ng ? (x.ok ? '一部の道順を取得できず、直線で表示しています。' : '道順を取得できないため、2地点を結んだ線で表示しています。')
      : `線は道路に沿った推定の道順。乗車の合計 約${(x.m / 1000).toFixed(1)}km`; };
  if (use.length) RideMap.draw($('#map'), use.map(r => ({ ...wayOf(r), a: { lat: r.onPos.lat, lng: r.onPos.lng }, b: r.offPos && { lat: r.offPos.lat, lng: r.offPos.lng }, color: PAL[bin(r)] || '#66758A',
    html: `<div class="pop"><b>${md(r.day)} ${showT(r.on)}〜${showT(r.off)}</b><br>${esc(r.from || '－')}→${esc(r.to || '－')}<br>${r.amt != null ? yen(r.amt) + '円' : '金額未入力'}${r.how ? `、${esc(r.how)}` : ''}<br>${gmap(r)}</div>` })), told)
    .catch(() => { const e = $('#map'); if (e) e.innerHTML = '<p class="sub">地図を読み込めませんでした。通信状態を確認して、開き直してください。</p>'; });
}
function openRideSheet(r, isNew) {

  open(`<form data-form="ride" data-id="${esc(r.id)}" data-k="${r.day}">${head('乗車記録')}<p class="sub">${label(r.day)}</p>
  <div class="two">${field('乗車', 'on', r.on, 'type="time" required')}${field('降車', 'off', r.off, 'type="time"')}</div>
  ${field('金額', 'amt', r.amt, 'inputmode="numeric"', '円')}
  <fieldset class="seg field">${HOW.map(h => `<label><input type="radio" name="how" value="${h}" ${r.how === h ? 'checked' : ''}><span>${h}</span></label>`).join('')}</fieldset>
  <div class="two">${field('乗車地', 'from', r.from)}${field('降車地', 'to', r.to)}</div>
  ${chips('種別', 'tags', RTAGS, r.tags || [], 'checkbox')}
  ${field('チップ', 'tip', r.tip, 'inputmode="numeric"', '円')}
  ${memoField(r.memo, '')}
  ${gmap(r)}
  <p class="err" role="alert"></p><div class="stack"><button class="btn main wide">保存</button>${r.off && !isNew && !openRide() && ridesOf(today()).pop() === r ? `<button type="button" class="btn wide" data-reopen="${esc(r.id)}">降車を取消（乗車中に戻す）</button>` : ''}${isNew ? '' : `<button type="button" class="btn bad wide" data-del="${esc(r.id)}">この乗車を削除</button>`}</div></form>`);
}
function openGoal(m) {
  const g = goalOf(m);
  open(`<form data-form="goal" data-m="${m}">${head(`${+m.slice(5)}月目標`)}
  ${field('目標売上', 'goal', g && g.own ? g.yen : '', `inputmode="numeric" placeholder="${g && !g.own ? yen(g.yen) : ''}"`, '円')}
  ${g && !g.own ? `<p class="sub">未入力の場合、${+g.from.slice(5)}月と同額の${yen(g.yen)}円で設定</p>` : ''}
  <p class="err" role="alert"></p><div class="stack"><button class="btn main wide">設定</button></div></form>`);
}

let timer, undo;
function toast(text, back) {
  clearTimeout(timer); undo = back;
  const t = $('#toast');
  t.innerHTML = `<span>${esc(text)}</span>${back ? '<button class="link" data-act="undo">取消</button>' : ''}`;
  t.classList.add('show');
  timer = setTimeout(() => { t.classList.remove('show'); undo = null; }, back ? 5000 : text.length > 14 ? 4000 : 2500);
}
function withUndo(text) { const before = JSON.stringify(S); return () => { save(); render(); toast(text, () => { S = JSON.parse(before); save(); render(); toast('取消済み'); }); }; }

/* 位置から地名を引く（国土地理院）。圏外なら、つながったときに続きをする */
const CITY = { 26101: '北区', 26102: '上京区', 26103: '左京区', 26104: '中京区', 26105: '東山区', 26106: '下京区', 26107: '南区', 26108: '右京区', 26109: '伏見区', 26110: '山科区', 26111: '西京区', 26204: '宇治市', 26206: '亀岡市', 26207: '城陽市', 26208: '向日市', 26209: '長岡京市', 26210: '八幡市', 26211: '京田辺市', 26303: '大山崎町', 26322: '久御山町', 25201: '大津市', 25206: '草津市', 25207: '守山市', 25208: '栗東市', 25210: '野洲市', 27207: '高槻市', 27210: '枚方市', 28207: '伊丹市' };
let posWarned = false, naming_ = false, more = false;
async function naming() {
  if (naming_) { more = true; return; }
  if (!navigator.onLine || S.set.place !== 'name') return;
  naming_ = true;
  try {
    const from = addDays(ymd(new Date()), -30), todo = [];
    for (const r of S.rides) if (r.day >= from) for (const [p, n] of [['onPos', 'from'], ['offPos', 'to']]) if (r[p] && !r[p].done) todo.push([r.id, p, n, r[p]]);
    for (const c of S.calls || []) if (c.day >= from && c.pos && !c.pos.done) todo.push([c.id, 'pos', 'area', c.pos]);
    for (const [id, p, n, q] of todo.slice(0, 8)) {
      const res = await fetch(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${q.lat.toFixed(4)}&lon=${q.lng.toFixed(4)}`, { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer' });
      if (!res.ok) break;
      const x = (await res.json()).results, r = (p === 'pos' ? S.calls || [] : S.rides).find(y => y.id === id);
      if (!r || !r[p]) continue;
      r[p].done = true;
      if (x && !r[n]) r[n] = [CITY[x.muniCd], x.lv01Nm === '－' ? '' : x.lv01Nm].filter(Boolean).join(' ');
      save();
    }
    if (todo.length) tick();
  } catch { /* 次の機会にもう一度 */ } finally { naming_ = false; if (more) { more = false; naming(); } }
}
/* 手で直していない欄は、入力中に届いた地名を消さない */
const kept = (input, now) => input.value === input.defaultValue && now ? now : input.value.trim();

/* 出庫を押さずに最初の乗車を押したときに付ける時刻。いつもの時刻（直近30回の真ん中）から3時間以内ならその時刻、ほかは今の時刻 */
function autoStart(now) {
  const a = Object.keys(S.days).filter(k => k < today() && S.days[k].start).sort().slice(-30).map(k => S.days[k].start).sort();
  const u = a.length < 5 ? '' : a[a.length >> 1], late = u ? mins(now) - mins(u) : -1;
  return late >= 0 && late <= 180 ? u : now;
}
function press() {
  if (Date.now() - lastPress < 1200) return;      // 二度押しよけ
  lastPress = Date.now();
  const cur = openRide(), t = hm(new Date());
  const auto = !cur && !day(today()).start && day(today()).kind !== 'paid' && !ridesOf(today()).length ? autoStart(t) : '';
  const done = withUndo(cur ? `${showT(t)} 降車` : `${showT(t)} 乗車${auto ? `、出庫 ${showT(auto)}` : ''}`);
  let id;
  if (cur) { cur.off = t; id = cur.id; }
  else { if (day(today()).kind === 'off') setDay(today(), { kind: 'work' }); if (auto) setDay(today(), { start: auto, auto: true }); id = `${Date.now()}`; S.rides.push({ id, day: today(), on: t, off: '', amt: null, how: '', memo: '', onPos: null, offPos: null }); }
  done();
  if (S.set.place && navigator.geolocation) navigator.geolocation.getCurrentPosition(p => {
    const r = S.rides.find(x => x.id === id); if (!r || (cur && !r.off)) return;
    r[cur ? 'offPos' : 'onPos'] = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) }; save(); naming();
  }, x => { if (x.code === 1 && !posWarned) { posWarned = true; toast('位置情報が許可されていないため、場所は記録されません'); } }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
}
async function give(name, type, text) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function csv() {
  // 先頭が = などのメモを、表計算ソフトが式として動かさないようにする
  const q = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v)) v = `'${v}`; return `"${v.replace(/"/g, '""')}"`; };
  const ks = [...new Set([...Object.keys(S.days), ...S.rides.map(r => r.day)])].sort();
  const rows = [['日付', '曜日', '区分', '開始時間', '終了時間', '休憩時間', '営業時間', '個人売上', '走行距離', '実車距離', '実車率', '乗車回数', '車両番号', '繁閑', '出来事', 'チップ', 'メモ', '天気', '最高気温', '最低気温']];
  for (const k of ks) { const d = day(k), w = workMin(d);
    rows.push([k, WD[toDate(k).getDay()], { work: '出勤', off: '休日', paid: '有給' }[d.kind], d.start, d.end, d.rest, w == null ? '' : (w / 60).toFixed(2), salesOf(k), d.km, d.occ, d.km && d.occ != null ? (d.occ / d.km).toFixed(4) : '', ridesOf(k).filter(r => r.off).length, d.car, d.busy, d.tags.join('・'), tipOf(k), d.memo, ...(Wx.of(k) || ['', '', ''])]); }
  return '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n');
}

/* ---- 操作 ---- */
const acts = {
  press,
  start() { const done = withUndo(`${showT(hm(new Date()))} 出庫`); setDay(today(), { start: hm(new Date()), kind: 'work' }); done(); },
  close() { if (openRide()) return toast('先に「降車」を押してください'); openDay(today(), true); },
  cancel() { if (leaveOk()) sheet.close(); },
  note: openNote,
  plan() { openPlan(shown || monthOf(today())); },
  search() { openSearch(); },
  map() { mapDay = null; mapSpan = tab === 'today' ? 'day' : 'month'; openMap(); },
  ai: openAI, news: showNews,
  morning() { const k = today(), done = withUndo('朝の画面にしました'); S.rides = S.rides.filter(r => r.day !== k); delete S.days[k]; tab = 'today'; done(); },
  syncstart: () => Sync.start(), synclink: () => Sync.send(), syncnow: () => Sync.run(), syncstop: () => Sync.stop(),
  monthnote() { openMonthNote(shown || monthOf(today())); },
  undo() { const f = undo; undo = null; if (f) f(); },
  backup() { give(`営業記録-${ymd(new Date())}.json`, 'application/json', JSON.stringify(S)); },
  csv() { give(`営業記録-${ymd(new Date())}.csv`, 'text/csv', csv()); },
  restore() { $('#file').click(); },
  pick() { const k = today(); open(`<form data-form="pick">${head('日付指定')}${field('日付', 'd', k, 'type="date" required')}<div class="stack"><button class="btn main wide">開く</button></div></form>`); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.tab) { tab = d.tab; shown = null; render(); scrollTo(0, 0); }
  else if (d.act) acts[d.act]();
  else if ('voice' in d) voice();
  else if (d.find) openSearch(d.find);
  else if (d.mapday) { if (leaveOk()) openMap(d.mapday); }
  else if (d.car) { const i = $('[name=car]', sheet); i.value = d.car; i.dispatchEvent(new Event('input', { bubbles: true })); }
  else if (d.plan) cyclePlan(d.plan);
  else if (d.planm) openPlan(d.planm);
  else if (d.wrap) { if (leaveOk()) openWrap(d.wrap); }
  else if (d.day) openDay(d.day);
  else if (d.goal) openGoal(d.goal);
  else if (d.move) { shown = shiftMonth(shown || monthOf(today()), +d.move); render(); }
  else if (d.ride) { const r = S.rides.find(x => x.id === d.ride); if (r && leaveOk()) openRideSheet(r); }
  else if (d.how) { const r = S.rides.find(x => x.id === d.rid); if (r) { const on = r.how !== d.how, done = withUndo(on ? `${d.how} を記録` : '乗車方法を取消'); r.how = on ? d.how : ''; done(); } }
  else if (d.addride) { if (leaveOk()) openRideSheet({ id: `${Date.now()}`, day: d.addride, on: '', off: '', amt: null, how: '', memo: '' }, true); }
  else if (d.del) { if (!b.closest('[data-form=ride]') && !leaveOk()) return; const done = withUndo('乗車を削除しました'); S.rides = S.rides.filter(r => r.id !== d.del); sheet.close(); done(); }
  else if (d.reopen) { const done = withUndo('乗車中に戻しました'), r = S.rides.find(x => x.id === d.reopen); Object.assign(r, { off: '', offPos: null, to: '' }); sheet.close(); done(); }
  else if (d.delday) {
    const k = d.delday, n = S.rides.filter(r => r.day === k).length;
    if (!confirm(`${label(k)}の記録${n ? `と乗車${n}回` : ''}を削除しますか？`)) return;
    const done = withUndo(`${label(k)}の記録を削除しました`); delete S.days[k]; S.rides = S.rides.filter(r => r.day !== k); sheet.close(); done();
  }
});
/* 書きかけの日の記録から乗車へ移るとき、黙って捨てない */
let dirty = false, version = 0;
const leaveOk = () => !sheet.open || !dirty || confirm('入力中の内容を破棄しますか？');
sheet.addEventListener('input', e => { if (e.target.name === 'q') { $('#found').innerHTML = find(e.target.value); return; } dirty = true; calc(); });
sheet.addEventListener('cancel', e => { if (!leaveOk()) e.preventDefault(); });
sheet.addEventListener('close', () => { stopVoice(); dirty = false; render(); });
new MutationObserver(() => { dirty = false; }).observe(sheet, { childList: true });

document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, kind = f.dataset.form, bad = t => { const x = $('.err', f); x ? x.textContent = t : toast(t); };
  const num = (n, dec) => parseNum(f[n].value, dec);
  if (kind === 'quick') {
    const v = num('amt'); if (v == null || isNaN(v)) return bad('金額は数字で入れてください');
    S.rides.find(r => r.id === f.dataset.id).amt = v; if (save()) toast(`${yen(v)}円 登録`); document.activeElement.blur(); return render();
  }
  const checked = n => [...f.querySelectorAll(`[name=${n}]:checked`)].map(x => x.value);
  if (kind === 'pick') return openDay(f.d.value);
  if (kind === 'search') return document.activeElement.blur();
  if (kind === 'syncjoin') { document.activeElement.blur(); return Sync.join(f.url.value); }
  if (kind === 'ai') {
    const text = f.text.value, copy = () => navigator.clipboard.writeText(text).then(() => { dirty = false; sheet.close(); toast('文章をコピーしました'); }, () => alert('コピーできませんでした。文章を選んでコピーしてください'));
    if (navigator.share) navigator.share({ text }).catch(x => { if (x.name !== 'AbortError') copy(); }); else copy();
    return;
  }
  if (kind === 'monthnote') { const v = f.memo.value.trim(); if (v) S.notes[f.dataset.m] = v; else delete S.notes[f.dataset.m]; }
  if (kind === 'note') {
    const v = f.memo.value.trim(), r = checked('to')[0] === 'ride' && S.rides.find(x => x.id === f.dataset.ride);
    if (!v) return bad('メモが空です');
    const add = a => a ? `${a}、${v}` : v;
    if (r) r.memo = add(r.memo); else setDay(f.dataset.k, { memo: add(day(f.dataset.k).memo) });
  }
  if (kind === 'goal') {
    let v = num('goal'); const g = goalOf(f.dataset.m);
    if (v == null && g) v = g.yen;
    if (!v) return bad('目標は1円以上の数字で入れてください');
    S.goals[f.dataset.m] = v;
  }
  if (kind === 'ride') {
    const v = num('amt'), old = S.rides.find(r => r.id === f.dataset.id);
    if (isNaN(v ?? 0)) return bad('金額は数字で入れてください');
    const tip = num('tip'); if (isNaN(tip ?? 0)) return bad('チップは数字で入れてください');
    if (!f.off.value && !(old && !old.off)) return bad('降車の時刻を入れてください');
    const o = { id: f.dataset.id, day: f.dataset.k, on: f.on.value, off: f.off.value, amt: v, how: f.how.value, memo: f.memo.value.trim(), from: kept(f.from, old && old.from), to: kept(f.to, old && old.to), tags: checked('tags'), tip };
    old ? Object.assign(old, o) : S.rides.push({ onPos: null, offPos: null, ...o });
  }
  if (kind === 'day') {
    const o = { rest: num('rest', true), sales: num('sales'), km: num('km', true), occ: num('occ', true), tip: num('tip') };
    for (const [n, t] of [['rest', '休憩'], ['sales', '日計売上'], ['km', '走行距離'], ['occ', '実車距離'], ['tip', 'チップ']]) if (Number.isNaN(o[n])) return bad(`${t}は数字で入れてください`);
    if (o.km != null && o.occ != null && o.occ > o.km) return bad('実車距離が走行距離より大きくなっています');
    const a = f.start.value, b = f.end.value;
    if (a && b && (o.rest || 0) * 60 > span(a, b)) return bad('休憩が、開始から終了までより長くなっています');
    const was = day(f.dataset.k); setDay(f.dataset.k, { ...o, auto: was.auto && a === was.start ? true : undefined, kind: f.kind.value, start: a, end: b, memo: f.memo.value.trim(), car: f.car.value.trim(), busy: checked('busy')[0] || '', tags: checked('tags') });
  }
  if (!save()) return;
  const k = f.dataset.k;
  if (kind === 'day' && k === today() && f.end.value && f.kind.value === 'work' && salesOf(k) != null) { document.activeElement.blur(); render(); return openWrap(k); }
  sheet.close(); render(); toast('保存しました');
});
document.addEventListener('change', async e => {
  const d = e.target.dataset;
  if (d.map) { if (d.map === 'by') mapBy = e.target.value; else mapSpan = e.target.value; dirty = false; return openMap(); }
  if (d.set === 'close') S.set.close = +e.target.value;
  else if (d.work) { const i = +d.work; S.set.work = e.target.checked ? [...S.set.work, i] : S.set.work.filter(x => x !== i); }
  else if (d.metric) { metric = d.metric; const y = scrollY; render(); scrollTo(0, y); return; }
  else if ('place' in d) S.set.place = d.place;
  else if (e.target.id === 'file') {
    const file = e.target.files[0]; if (!file) return; let o = null;
    try { o = clean(JSON.parse(await file.text())); } catch { /* 下で知らせる */ }
    e.target.value = '';
    if (!o) return toast('バックアップとして読めないファイルです');
    if (!confirm(`現在の記録をバックアップ（${Object.keys(o.days).length}日分、乗車${o.rides.length}回）に置きかえますか？${typeof Sync !== 'undefined' && Sync.on() ? ' 共有中のほかの端末も置きかわります。' : ''}`)) return;
    const done = withUndo('復元しました'); S = o; broken = false; return done();
  } else return;
  save();
});
/* 図の上を押す・なぞると、その位置の数値を下の一行に出す */
for (const ev of ['pointerover', 'click']) document.addEventListener(ev, e => {
  const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) return;
  const f = t.closest('figure'), h = $('.hint', f), k = t.dataset.goto;
  h.innerHTML = k ? `<button class="go" data-day="${k}"><span>${esc(t.dataset.tip)}</span><b>開く</b></button>` : esc(t.dataset.tip);
  f.querySelectorAll('.pick').forEach(x => x.classList.remove('pick')); t.classList.add('pick');
});
/* 画面に戻ったときと1分ごとに、経過時間と日付を合わせる。入力中は触らない */
addEventListener('online', () => { naming(); Wx.load(); });
const tick = () => { naming(); Wx.load(); if (!document.hidden && !sheet.open && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && tab === 'today') render(); };
document.addEventListener('visibilitychange', tick); setInterval(tick, 30000);

/* ---- バージョンアップのお知らせ ----
   使い方が変わった更新のときだけ NEWS を書き換える。3つまで、説明は1行。端末ごとに1回、乗車中を避けて出す */
const NEWS = { v: 51, items: [['配車通知の記録', '待機中にGO・DiDiが鳴ったら押す'], ['鳴りやすい場所と時間帯', '「分析」の一番上の地図で確認'], ['出庫の押し忘れを補う', '最初の乗車のとき、自動で記録']] };
const NK = DEMO ? 'taxi-news-demo' : 'taxi-news';
function showNews() {
  if ($('#news')) return;
  const n = document.createElement('dialog'); n.id = 'news';
  n.innerHTML = `<div class="row"><h1 tabindex="-1" autofocus>バージョンアップしました</h1><span class="sub nb">ver. ${NEWS.v}</span></div><ul>${NEWS.items.map(([a, b]) => `<li><b>${a}</b><span class="sub">${b}</span></li>`).join('')}</ul><button class="btn main wide">確認</button>`;
  const seen = () => { try { localStorage.setItem(NK, NEWS.v); } catch { /* 次に開いたときにも出る */ } };
  $('button', n).onclick = () => { seen(); n.close(); };
  n.onclose = () => { seen(); n.remove(); };
  document.body.append(n); n.showModal();
}
function news() {
  if (document.hidden || sheet.open || openRide() || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  let seen = NEWS.v; try { seen = +localStorage.getItem(NK) || 0; } catch { /* 覚えられない端末では出さない */ }
  if (!seen && !Object.keys(S.days).length && !S.rides.length) return;      // 使い始める前の端末には出さない
  if (seen < NEWS.v) showNews();
}
document.addEventListener('visibilitychange', news);

/* ---- お試し用の架空データ ---- */
const SPOTS = [['下京区 東塩小路町', 34.9858, 135.7588], ['東山区 祇園町南側', 35.0037, 135.7751], ['西京区 嵐山元録山町', 35.0094, 135.6668], ['中京区 烏丸御池', 35.0109, 135.7596], ['伏見区 深草', 34.9671, 135.7727], ['左京区 岡崎', 35.0142, 135.7835], ['南区 上鳥羽', 34.9641, 135.7448], ['山科区 竹鼻', 34.9925, 135.8172], ['右京区 西院', 35.0030, 135.7317], ['上京区 今出川', 35.0300, 135.7600], ['北区 金閣寺町', 35.0394, 135.7292]];
function places(r, rnd) {
  const a = SPOTS[Math.floor(rnd() ** 1.7 * SPOTS.length)]; let b = a; while (b === a) b = SPOTS[Math.floor(rnd() * SPOTS.length)];
  const p = s => ({ lat: +(s[1] + (rnd() - .5) * .012).toFixed(5), lng: +(s[2] + (rnd() - .5) * .012).toFixed(5), done: true });
  return { ...r, from: a[0], to: b[0], onPos: p(a), offPos: p(b) };
}
function sample() {
  const s = blank(), t = ymd(new Date()); S = s; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 200; i >= 1; i--) {
    const k = addDays(t, -i), w = toDate(k).getDay(); if (w === 0 || w === 6) continue;
    const season = 1 + .16 * Math.sin(i / 28), n = 9 + Math.floor(rnd() * 6); let at = 335, sum = 0;
    const clock = m => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
    for (let j = 0; j < n && at < 900; j++) {
      const len = 9 + Math.floor(rnd() * 26), amt = Math.round((700 + len * 88 * season) / 10) * 10, p = rnd();
      s.rides.push(places({ id: `h${i}-${j}`, day: k, on: clock(at), off: clock(at + len), amt: null, how: HOW[p < .3 ? 0 : p < .55 ? 1 : p < .8 ? 3 : 4], memo: '' }, rnd));
      sum += amt; at += len + 8 + Math.floor(rnd() * 38);
    }
    const occ = Math.round(sum / 520), km = Math.round(occ / (.36 + rnd() * .1 + (season - 1) * .4));
    s.days[k] = { kind: 'work', start: `05:${p2(20 + Math.floor(rnd() * 12))}`, end: `15:${p2(Math.floor(rnd() * 59))}`, rest: 2, sales: sum, km, occ, memo: i % 9 === 0 ? '雨、駅の列が短い' : '' };
  }
  [550000, 550000, 600000, 600000, 600000, 600000].forEach((g, i) => { s.goals[shiftMonth(monthOf(t), i - 6)] = g; });
  s.days[t] = { ...day(t), start: '05:30' };
  [['05:52', '06:10', 'GO'], ['06:31', '06:44', '流し'], ['07:15', '07:52', 'DiDi']].forEach(([on, off, how], i) => s.rides.push(places({ id: `s${i}`, day: t, on, off, amt: null, how, memo: '' }, rnd)));
  return s;
}

S = load();
if (DEMO && !S.calls) S.calls = Calls.sample();
render(); Wx.load(); addEventListener('DOMContentLoaded', () => { if (openRide()) render(); news(); });
if (!DEMO && navigator.storage && navigator.storage.persist) navigator.storage.persist();
/* 開いたとき・画面に戻ったときに最新版を確かめ、届いたら読み直す。
   入力中と、操作から20秒（位置の取得は最長15秒）は待つ。記録は localStorage にあるので消えない */
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller; let reg, ready = false, asked = Date.now(), touched = 0;
  const swap = () => {
    if (!ready || sheet.open || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || Date.now() - touched < 20000) return;
    ready = false; try { sessionStorage.setItem('taxi-updated', '1'); } catch { /* 知らせを省く */ } location.reload();
  };
  const ask = gap => { if (reg && !document.hidden && navigator.onLine && Date.now() - asked > gap) { asked = Date.now(); reg.update().catch(() => {}); } };
  for (const n of ['pointerdown', 'keydown', 'input']) addEventListener(n, () => { touched = Date.now(); }, true);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { ready = true; swap(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { reg = r; }).catch(() => {});
  document.addEventListener('visibilitychange', () => { swap(); ask(10000); });
  addEventListener('online', () => ask(10000));
  setInterval(() => { swap(); ask(1800e3); }, 5000);
  caches.keys().then(a => { version = Math.max(0, ...a.map(k => +(k.match(/^taxi-kiroku-(\d+)$/) || [])[1] || 0)); if (tab === 'settings') render(); }).catch(() => {});
  try { if (sessionStorage.getItem('taxi-updated')) { sessionStorage.removeItem('taxi-updated'); toast('最新版に更新しました'); } } catch { /* 知らせを省く */ }
}
