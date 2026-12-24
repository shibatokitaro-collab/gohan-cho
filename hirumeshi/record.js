/* 丸の内昼めし帖：記録（写真から日時と場所を読む・点数・写真） */
'use strict';

/* ---------- 写真を読む ---------- */
// 撮影日・時刻・場所 { date, at, lat, lng }（無いものは null）。写真の中のデータを読むだけで、どこにも送らない
async function photoExif(file) {
  const out = { date: null, at: null, lat: null, lng: null, acc: null };
  try {
    let b = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    if (b.getUint16(0) !== 0xFFD8) {
      // iPhone の HEIC：「Exif」の目印を探す
      if (b.getUint32(4) !== 0x66747970) return out;
      const a = new Uint8Array(await file.slice(0, 12 * 1024 * 1024).arrayBuffer()); b = new DataView(a.buffer);
      for (let i = a.indexOf(0x45); i >= 0 && i < a.length - 14; i = a.indexOf(0x45, i + 1)) {
        if (b.getUint32(i) === 0x45786966 && !b.getUint16(i + 4) && [0x49492A00, 0x4D4D002A].includes(b.getUint32(i + 6))) return readTiff(b, i + 6, out);
      }
      return out;
    }
    let o = 2;
    while (o + 4 < b.byteLength) {
      const mk = b.getUint16(o), len = b.getUint16(o + 2);
      if (mk === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {
        return readTiff(b, o + 10, out);
      }
      if ((mk & 0xFF00) !== 0xFF00) return out;
      o += 2 + len;
    }
  } catch { /* 読めない写真 */ }
  return out;
}
function readTiff(b, t, out) {
  const le = b.getUint16(t) === 0x4949;
  const u16 = (x) => b.getUint16(t + x, le), u32 = (x) => b.getUint32(t + x, le);
  const tags = (ifd) => { const n = u16(ifd), m = {}; for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; m[u16(e)] = e; } return m; };
  const str = (e) => { const off = u32(e + 8); let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(b.getUint8(t + off + i)); return s; };
  const ifd0 = tags(u32(4)); let s = '';
  if (ifd0[0x8769]) { const ex = tags(u32(ifd0[0x8769] + 8)); if (ex[0x9003]) s = str(ex[0x9003]); }
  if (!s && ifd0[0x0132]) s = str(ifd0[0x0132]);
  const m = s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/);
  if (m && m[1] !== '0000') { out.date = `${m[1]}-${m[2]}-${m[3]}`; out.at = +m[4] * 60 + +m[5]; }
  if (ifd0[0x8825]) {
    const g = tags(u32(ifd0[0x8825] + 8));
    const dms = (e) => { const off = u32(e + 8); let v = 0; for (let i = 0; i < 3; i++) { const n = u32(off + i * 8), d = u32(off + i * 8 + 4); v += (d ? n / d : 0) / [1, 60, 3600][i]; } return v; };
    const ref = (e) => String.fromCharCode(b.getUint8(t + e + 8));
    if (g[2] && g[4]) {
      const lat = dms(g[2]) * (g[1] && ref(g[1]) === 'S' ? -1 : 1), lng = dms(g[4]) * (g[3] && ref(g[3]) === 'W' ? -1 : 1);
      if (lat || lng) { out.lat = lat; out.lng = lng; if (g[0x1F]) { const p = u32(g[0x1F] + 8), n = u32(p), d = u32(p + 4); if (d) out.acc = n / d; } }
    }
  }
  return out;
}
// 小さくして保存する。描き直すので、写真に入っていた撮影場所などは残らない
async function compress(file, max = 1600, q = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); if (!blob) throw new Error('compress'); return blob;
  } finally { URL.revokeObjectURL(url); }
}
const thumbPath = (p) => p.replace(/\.jpg$/, '-s.jpg');
async function uploadPhoto(file) {
  const big = await compress(file), path = `lunch/${S.user.id}/${crypto.randomUUID()}.jpg`;
  if (DEMO) { S.urls[path] = URL.createObjectURL(big); return path; }
  const box = sb.storage.from('photos'), o = { contentType: 'image/jpeg', cacheControl: '31536000' };
  const { error } = await box.upload(path, big, o); if (error) throw error;
  try { await box.upload(thumbPath(path), await compress(big, 480, 0.78), o); } catch { /* 小さい版がなければ大きい版を使う */ }
  return path;
}
function dropPhotos(paths) { if (paths.length && !DEMO) sb.storage.from('photos').remove(paths.flatMap((p) => [p, thumbPath(p)])).catch(() => {}); }

/* ---------- 「＋」 ---------- */
const photoInput = '<input type="file" accept="image/*" multiple hidden data-pics>';
function openPlus() {
  openSheet(title('記録する') + `<div class="add-opts">
    <label class="add-opt main"><i class="ti ti-camera-plus"></i><span><b>写真から記録</b><span>日時と近くのお店を読み取ります</span></span>${photoInput}</label>
    <label class="add-opt"><i class="ti ti-photo-plus"></i><span><b>あとからまとめて登録</b><span>前の写真から、日ごとにお店を当てます</span></span><input type="file" accept="image/*" multiple hidden data-many></label>
    <button class="add-opt" id="plusPick"><i class="ti ti-pencil"></i><span><b>お店を選んで記録</b><span>写真がないとき、前の日の分も</span></span></button>
    <button class="add-opt" id="plusShop"><i class="ti ti-building-store"></i><span><b>気になるお店を足す</b><span>まだ行っていないお店を候補に入れる</span></span></button></div>`);
  $('[data-pics]').onchange = (e) => { const f = [...e.target.files]; if (f.length) fromPhotos(f); };
  $('[data-many]').onchange = (e) => { const f = [...e.target.files]; if (f.length) fromPhotos(f, {}, true); };
  $('#plusPick').onclick = () => openPlaces(draft());
  $('#plusShop').onclick = () => openAdd();
}

/* ---------- 下書き ---------- */
const draft = (x = {}) => ({ id: null, shop_id: null, newShop: null, ate_on: today(), ate_at: nowMin(), people: S.people, togo: false, wait_min: null, score: null, verdict: null, dishes: '', comment: '', keep: [], files: [], geo: null, note: '', touched: false, ...x });
const draftOf = (l) => draft({ id: l.id, shop_id: l.shop_id, ate_on: l.ate_on, ate_at: l.ate_at ?? null, people: l.people, togo: l.togo, wait_min: l.wait_min, score: l.score ?? null, verdict: l.verdict, dishes: (l.dishes || []).join(' '), comment: l.comment || '', keep: [...pics(l)], touched: true });
const whenText = (R) => `${md(R.ate_on)}（${WDJ[wdOf(R.ate_on)]}）${R.ate_at != null ? ' ' + hhmm(R.ate_at) : ''}`;

// 写真を下書きに足す。日時を自分で変えていなければ、いちばん古い撮影日時にする
async function addFiles(R, files, xs = null) {
  xs ||= await Promise.all(files.map(photoExif));
  files.forEach((file) => R.files.push({ file, preview: URL.createObjectURL(file) }));
  S.dirty = true;
  const key = (x) => x.date + String(x.at).padStart(4, '0');
  const ds = xs.filter((x) => x.date && x.date <= today()).sort((a, b) => key(a).localeCompare(key(b)));
  R.geo = R.geo || xs.find((x) => x.lat != null) || null;
  if (ds[0] && !R.touched) {
    R.ate_on = ds[0].date; R.ate_at = ds[0].at; R.fromPhoto = true;
    R.note = ds.some((x) => x.date !== ds[0].date) ? '日付のちがう写真が混ざっています。いちばん古い日にしました' : '写真の撮影日時を入れました';
  } else if (!ds[0] && !R.touched && !R.fromPhoto) R.note = '写真に撮影日時が入っていませんでした。日付を確かめてください';
}
async function fromPhotos(files, base = {}, many = false) {
  openSheet(title('写真から記録') + '<p class="loading"><i class="ti ti-loader-2 spin"></i>写真を読んでいます…</p>', { input: true });
  const xs = []; for (const f of files) xs.push(await photoExif(f)); if ($('#sheet').hidden) return;
  // ちがう日の写真が混ざっていたら、日ごとに分けて登録する
  const ps = files.map((file, i) => ({ file, x: xs[i] })); if (!base.shop_id && (many || groupPhotos(ps.filter((p) => p.x.date)).length > 1)) return openBatch(ps);
  const R = draft(base); await addFiles(R, files, xs);
  if (R.shop_id) openRecord(R); else openPlaces(R);
}

/* ---------- どのお店？ ---------- */
const nameEq = (a, b) => { const x = nn(a), y = nn(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)))); };
const distText = (m) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);
const fromPlace = (p) => ({ name: p.name, takeout: "none", address: p.address || null, lat: p.lat ?? null, lng: p.lng ?? null, gmaps_url: p.gmaps_url || null, genre: p.type || null, kind: guessKind(p.type + p.name), area: guessArea(p.address), url: p.from === 'tabelog' ? p.url : null });
// from: まとめて登録から開いたとき { back, pick, join }
function openPlaces(R, from = null) {
  const hasPics = R.files.length + R.keep.length > 0;
  const same = !R.id && hasPics && R.ate_on ? S.logs.filter((l) => l.ate_on === R.ate_on && shop(l.shop_id)) : [];
  openSheet(title('どのお店？') + (from ? '<button class="btn soft" id="plBack"><i class="ti ti-chevron-left"></i>一覧に戻る</button>' : '') + (R.files.length ? `<div class="strip">${R.files.map((x) => `<img src="${x.preview}" alt="">`).join('')}</div>` : '') +
    `${hasPics && R.ate_on ? `<p class="small muted"><i class="ti ti-clock"></i> ${whenText(R)}${R.fromPhoto ? 'に撮影' : ''}</p>` : ''}
    ${same.map((l) => `<button class="card srow join" data-join="${l.id}">${ph(shop(l.shop_id))}<span class="grow"><b>${esc(shop(l.shop_id).name)}</b><span class="meta">この日の記録に写真を足す</span></span><i class="ti ti-chevron-right"></i></button>`).join('')}
    <form class="search" id="plF"><i class="ti ti-search"></i><input id="plQ" type="search" enterkeyhint="search" placeholder="店名で探す" aria-label="店名で探す" autocomplete="off"></form>
    <div id="plLead" class="small muted"></div><div class="stack" id="plRows"></div>
    <button class="btn ghost" id="plManual">見つからないので手で入れる</button>`, { input: true });
  let google = [], no = 0;
  if (from) $('#plBack').onclick = from.back;
  const choose = (s) => { if (from) return from.pick(s); if (s.id && shop(s.id)) { R.shop_id = s.id; R.newShop = null; } else { R.shop_id = null; R.newShop = s; } S.dirty = true; openRecord(R); };
  const draw = (lead) => {
    const box = $('#plRows'); if (!box) return;
    const q = nn($('#plQ').value), c = R.geo;
    let own = S.shops.map((s) => ({ s, d: c && s.lat != null ? meters(c, s) : null }));
    if (q) own = own.filter(({ s }) => nn([s.name, s.kind, s.place, s.area].join(' ')).includes(q)).slice(0, 12);
    else if (c) own = own.filter((x) => x.d != null && x.d < 250);
    else own = own.map((x) => ({ ...x, l: logsOf(x.s.id)[0]?.ate_on || '' })).sort((a, b) => b.l.localeCompare(a.l)).slice(0, 12);
    const more = google.filter((p) => !own.some(({ s }) => nameEq(s.name, p.name))).map((p) => { const had = S.shops.find((s) => nn(s.name) === nn(p.name)); return had ? { s: had, d: c && p.lat != null ? meters(c, p) : null } : { p, d: c && p.lat != null ? meters(c, p) : null }; });
    const all = [...own, ...more]; if (c) all.sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
    $('#plLead').innerHTML = lead || '';
    box.innerHTML = all.map((x, i) => (x.s
      ? `<button class="card srow" data-i="${i}">${ph(x.s)}<span class="grow"><b>${esc(x.s.name)}</b><span class="meta">${esc(x.s.area)}・${esc(x.s.kind)}${logsOf(x.s.id).length ? `・${logsOf(x.s.id).length}回` : ''}</span></span>${x.d != null ? `<span class="dist">${distText(x.d)}</span>` : ''}</button>`
      : `<button class="card srow" data-i="${i}"><div class="ph"><i class="ti ti-map-pin"></i></div><span class="grow"><b>${esc(x.p.name)}</b><span class="meta">${esc([x.p.type, x.p.address].filter(Boolean).join('・'))}</span></span>${x.d != null ? `<span class="dist">${distText(x.d)}</span>` : ''}</button>`)).join('')
      || (lead && /探しています/.test(lead) ? '' : '<p class="empty">見つかりませんでした。店名を入れて「検索」を押してください</p>');
    $$('[data-i]', box).forEach((b) => b.onclick = () => { const x = all[+b.dataset.i]; choose(x.s || fromPlace(x.p)); });
  };
  const nearby = async () => {
    const my = ++no, lead = '<i class="ti ti-map-pin"></i> 撮った場所に近い順です。ビルの中では少しずれます';
    draw('<i class="ti ti-loader-2 spin"></i> 近くのお店を探しています…');
    try { const d = await nearbyAt(R.geo); if (my !== no) return; google = d; draw(lead); }
    catch (e) { console.warn(e); if (my === no) draw('保存したお店だけ出しています。ほかのお店は店名で探せます'); }
  };
  $$('[data-join]').forEach((b) => b.onclick = () => { if (from) return from.join(b.dataset.join); const J = draftOf(S.logs.find((l) => l.id === b.dataset.join)); J.files = R.files; J.note = '写真を足しました'; if (J.ate_at == null) J.ate_at = R.ate_at; S.dirty = true; openRecord(J); });
  $('#plQ').oninput = () => { no++; google = []; draw($('#plQ').value.trim() ? '保存したお店から。ほかは「検索」で探せます' : ''); };
  $('#plF').onsubmit = async (e) => {
    e.preventDefault(); const q = $('#plQ').value.trim(); if (!q) return; $('#plQ').blur(); const my = ++no, c = R.geo || S.home || STATION;
    draw('<i class="ti ti-loader-2 spin"></i> 探しています…');
    try { const d = await fn({ action: 'search', q, lat: c.lat, lng: c.lng }); if (my !== no) return; google = [...(d.places || []), ...(d.alt ? [d.alt] : [])]; draw(' '); }
    catch { if (my === no) draw('いまは探せませんでした。電波を確かめるか、手で入れてください'); }
  };
  $('#plManual').onclick = () => { const name = $('#plQ').value.trim(); if (!name) { $('#plQ').focus(); return toast('店名を入れてから押してください'); } choose({ name, takeout: "none", area: 'その他', kind: guessKind(name) }); };
  if (R.geo) nearby();
  else {
    draw(R.files.length ? 'この写真には撮影場所が入っていません。<button class="link" id="plHere">いまいる場所から探す</button>' : '');
    if ($('#plHere')) $('#plHere').onclick = async () => { const me = await locate(); if (me && $('#plRows')) { R.geo = me; nearby(); } };
  }
}

/* ---------- 記録の画面 ---------- */
const BUCKETS = { top: { min: 70, max: 100, label: '最高', icon: 'mood-heart' }, mid: { min: 40, max: 69, label: 'よかった', icon: 'mood-smile' }, low: { min: 0, max: 39, label: 'いまいち', icon: 'mood-empty' } };
const WAITS = [['すぐ', 0], ['10分くらい', 10], ['もっと', 20]];
function openRecord(R) {
  const s = R.shop_id ? shop(R.shop_id) : R.newShop;
  const pic = (style, attr) => `<div class="pg" style="background-image:url('${style}')"><button type="button" ${attr} aria-label="写真を外す"><i class="ti ti-x"></i></button></div>`;
  openSheet(title(R.id ? '記録をなおす' : '記録する') + `
    <button class="card srow" id="rcShop">${R.shop_id ? ph(s) : '<div class="ph"><i class="ti ti-map-pin"></i></div>'}<span class="grow"><b>${esc(s.name)}</b><span class="meta">${R.shop_id ? esc(s.area + '・' + s.kind) : '新しいお店として足します'}</span></span><span class="change">変える</span></button>
    <div class="pick-grid">${R.keep.map((p, i) => pic(esc(smallUrl(p)), `data-rmk="${i}"`)).join('')}${R.files.map((x, i) => pic(x.preview, `data-rmf="${i}"`)).join('')}<label class="pick-add"><i class="ti ti-camera-plus"></i><span>写真</span>${photoInput}</label></div>
    <div><div class="two"><label class="field"><span>日付</span><input type="date" id="rcD" max="${today()}" value="${R.ate_on}"></label><label class="field"><span>食べた時刻</span><input type="time" id="rcT" value="${R.ate_at != null ? hhmm(R.ate_at).padStart(5, '0') : ''}"></label></div>${R.note ? `<p class="hint"><i class="ti ti-camera"></i> ${esc(R.note)}</p>` : ''}</div>
    ${R.score != null ? `<div class="field"><span>点数</span><div class="row"><input type="range" min="0" max="100" value="${R.score}" id="rcS" class="grow" aria-label="点数"><b class="score"><span id="rcSV">${R.score}</span><small>点</small></b></div></div>` : ''}
    <div class="field"><span>${R.score != null ? 'くらべてつけ直す' : 'どうだった？（くらべて点数が決まります）'}</span><div class="three">${Object.entries(BUCKETS).map(([k, b]) => `<button type="button" class="bk ${k}" data-b="${k}"><i class="ti ti-${b.icon}"></i>${b.label}</button>`).join('')}</div></div>
    <label class="field"><span>食べたもの</span><input id="rcF" value="${esc(R.dishes)}" placeholder="例：カツ丼 味噌汁"></label>
    <label class="field"><span>ひとこと</span><textarea id="rcC" rows="2" placeholder="どうだった？">${esc(R.comment)}</textarea></label>
    <div class="field"><span>並んだ？</span><div class="three">${WAITS.map(([t, v]) => `<button type="button" class="chip ${R.wait_min === v ? 'on' : ''}" aria-pressed="${R.wait_min === v}" data-k="wait_min" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="field"><span>人数</span><div class="three">${[1, 2, 3].map((k) => `<button type="button" class="chip ${R.people === k ? 'on' : ''}" aria-pressed="${R.people === k}" data-k="people" data-v="${k}">${k === 3 ? '3人以上' : k + '人'}</button>`).join('')}</div></div>
    <div class="three"><button type="button" class="chip ${R.togo ? 'on' : ''}" aria-pressed="${R.togo}" data-k="togo" data-v="1">持ち帰り</button><button type="button" class="chip honey ${R.verdict === 'again' ? 'on' : ''}" aria-pressed="${R.verdict === 'again'}" data-k="verdict" data-v="again">また行く</button><button type="button" class="chip ${R.verdict === 'no' ? 'on' : ''}" aria-pressed="${R.verdict === 'no'}" data-k="verdict" data-v="no">もういい</button></div>
    ${R.id ? '<button class="btn danger" id="rcDel"><i class="ti ti-trash"></i>この記録を消す</button>' : ''}
    <div class="actions one"><button class="btn primary" id="rcSave"><i class="ti ti-check"></i>${R.score != null ? `<span>${R.score}点で保存</span>` : '<span>点数なしで保存</span>'}</button></div>`, { input: true });
  const keep = () => { R.ate_on = $('#rcD').value || R.ate_on; R.ate_at = $('#rcT').value ? toMin($('#rcT').value) : null; R.dishes = $('#rcF').value; R.comment = $('#rcC').value; };
  const again = () => { const y = $('#sheetBody').scrollTop; openRecord(R); $('#sheetBody').scrollTop = y; };
  $('#rcShop').onclick = () => { keep(); openPlaces(R); };
  $('#rcD').onchange = $('#rcT').onchange = () => { R.touched = true; };
  $('[data-pics]').onchange = async (e) => { const f = [...e.target.files]; if (!f.length) return; keep(); await addFiles(R, f); again(); };
  $$('[data-rmk]').forEach((b) => b.onclick = () => { keep(); S.dirty = true; R.keep.splice(+b.dataset.rmk, 1); again(); });
  $$('[data-rmf]').forEach((b) => b.onclick = () => { keep(); S.dirty = true; URL.revokeObjectURL(R.files.splice(+b.dataset.rmf, 1)[0].preview); again(); });
  $$('[data-k]').forEach((b) => b.onclick = () => {
    const k = b.dataset.k, v = k === 'verdict' ? b.dataset.v : +b.dataset.v; S.dirty = true;
    if (k === 'togo') R.togo = !R.togo; else R[k] = R[k] === v && k !== 'people' ? null : v;
    $$(`[data-k="${k}"]`).forEach((x) => { const on = k === 'togo' ? R.togo : String(R[k]) === x.dataset.v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  });
  if ($('#rcS')) $('#rcS').oninput = (e) => { R.score = +e.target.value; $('#rcSV').textContent = R.score; $('#rcSave span').textContent = `${R.score}点で保存`; };
  $$('[data-b]').forEach((b) => b.onclick = () => { keep(); S.dirty = true; compare(R, b.dataset.b); });
  $('#rcSave').onclick = (e) => { keep(); saveRecord(R, e.currentTarget); };
  if ($('#rcDel')) $('#rcDel').onclick = () => deleteLog(R.id);
}

// お店・記録・写真を保存する
async function storeRecord(R, say) {
  let fresh = false, failed = 0;
  if (!R.shop_id) { const had = S.shops.find((s) => nn(s.name) === nn(R.newShop.name)); if (had) R.shop_id = had.id; }
  if (!R.shop_id) { const [n] = await db.insert('shops', [R.newShop]); R.shop_id = n.id; R.newShop = null; fresh = true; }
  const v = { shop_id: R.shop_id, ate_on: R.ate_on, ate_at: R.ate_at, people: R.people, togo: R.togo, wait_min: R.wait_min, score: R.score, verdict: R.verdict, dishes: R.dishes.split(/[、,，\s]+/).filter(Boolean), comment: R.comment.trim() || null };
  // 途中で失敗して押し直しても、記録が2つにならないように id を覚えておく
  if (R.id) await db.update('logs', R.id, v); else R.id = (await db.insert('logs', [{ ...v, photos: [] }]))[0].id;
  const old = pics(S.logs.find((l) => l.id === R.id)), n = R.files.length;
  for (let i = 0; i < n; i++) { say(`写真を保存中… ${i + 1}/${n}`); try { R.keep.push(await uploadPhoto(R.files[i].file)); } catch (e) { console.warn(e); failed++; } }
  R.files = [];
  if (n || old.join() !== R.keep.join()) { await db.update('logs', R.id, { photos: R.keep, photo: null }); dropPhotos(old.filter((p) => !R.keep.includes(p))); }
  return { fresh, failed };
}
async function saveRecord(R, btn) {
  if (btn.disabled) return; btn.disabled = true; const label = btn.innerHTML, say = (t) => { btn.innerHTML = `<i class="ti ti-loader-2 spin"></i><span>${t}</span>`; };
  say('保存中…'); let fresh, failed;
  try { ({ fresh, failed } = await storeRecord(R, say)); } catch (e) { console.warn(e); btn.disabled = false; btn.innerHTML = label; return toast('保存できませんでした。電波を確かめて、もう一度押してください'); }
  await signPhotos().catch(() => {}); S.dirty = false; render(); if (R.after) R.after(); else openShop(R.shop_id);
  toast(failed ? `記録しました（写真${failed}枚は保存できませんでした）` : R.score != null ? `${R.score}点で記録しました` : '記録しました');
  if (fresh && !DEMO) lookUp(shop(R.shop_id)).then(() => { if ($('#sheet').hidden) render(); }).catch(() => {});
}
const deleteLog = (id) => removeLater('logs', id, '記録を消しました');

/* ---------- くらべて点数（おみせ帖と同じ） ---------- */
function compare(R, key) {
  const b = BUCKETS[key], me = R.shop_id ? shop(R.shop_id) : R.newShop;
  const list = S.shops.filter((x) => x.id !== R.shop_id).map((s) => ({ s, p: scoreIn(S.logs, s.id) })).filter((x) => x.p != null && x.p >= b.min && x.p <= b.max).sort((x, y) => y.p - x.p);
  const total = Math.max(1, Math.ceil(Math.log2(list.length + 1))); let lo = 0, hi = list.length, steps = 0, tie = null;
  const top = (t) => `<div class="sheet-title"><button class="icon-btn" id="cBack" aria-label="戻る"><i class="ti ti-chevron-left"></i></button><h2 class="grow">${t}</h2><button class="icon-btn" data-close aria-label="閉じる"><i class="ti ti-x"></i></button></div>`;
  const mine = R.files[0]?.preview || (R.keep[0] && smallUrl(R.keep[0])) || (R.shop_id ? photoOf(me) : '');
  const next = () => {
    if (tie == null && lo < hi) {
      const mid = (lo + hi) >> 1, o = list[mid];
      openSheet(top('どっちが良かった？') + `<div class="progress"><div style="width:${steps / total * 100}%"></div></div>
        <div class="vs"><button class="vs-card new" id="cNew">${ph(me, mine)}<b>${esc(me.name)}</b><span class="tag navy">今回</span></button><span class="vs-mid">VS</span><button class="vs-card" id="cOld">${ph(o.s)}<b>${esc(o.s.name)}</b><span class="small muted">${o.p}点</span></button></div>
        <button class="btn ghost" id="cTie">同じくらい</button>`, { input: true });
      $('#cNew').onclick = () => { hi = mid; steps++; next(); }; $('#cOld').onclick = () => { lo = mid + 1; steps++; next(); }; $('#cTie').onclick = () => { tie = o.p; next(); };
    } else {
      const up = lo > 0 ? list[lo - 1] : null, dn = lo < list.length ? list[lo] : null;
      let v = tie ?? Math.round(((up?.p ?? b.max) + (dn?.p ?? b.min)) / 2); v = Math.max(b.min, Math.min(b.max, v));
      const nb = tie != null ? '同じくらいのお店と同じ点数' : up && dn ? `「${esc(up.s.name)}」（${up.p}）と「${esc(dn.s.name)}」（${dn.p}）のあいだ` : up ? `「${esc(up.s.name)}」（${up.p}）のすぐ下` : dn ? `「${esc(dn.s.name)}」（${dn.p}）より上` : 'くらべるお店がまだないので、真ん中の点数';
      openSheet(top('点数') + `<div class="big-score"><span id="cVal">${v}</span><small>点</small></div><p class="neighbors">${nb}</p><input type="range" min="0" max="100" value="${v}" id="cRange" aria-label="点数の微調整"><p class="hint" style="text-align:center">スライダーで微調整できます</p><button class="btn primary block" id="cSave"><i class="ti ti-check"></i>この点数で保存</button>`, { input: true });
      $('#cRange').oninput = (e) => { v = +e.target.value; $('#cVal').textContent = v; };
      $('#cSave').onclick = (e) => { R.score = v; saveRecord(R, e.currentTarget); };
    }
    $('#cBack').onclick = () => (R.after ? R.after() : openRecord(R));
  };
  next();
}
