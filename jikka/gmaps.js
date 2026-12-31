/* Googleマップに保存したお店を まとめて登録する
   Google の「データ エクスポート」で取り出したファイル（zip のままでも、中の csv / json でも）を読む。
   ファイルは端末の中だけで読み、送るのは お店を確かめるための店名と場所だけ */
const GM = { items: [], groups: [], stop: false };
const GM_MAX = 300;   // 1回に確かめる軒数

/* ---------- ファイルを読む ---------- */
// zip の中から csv と json だけを取り出す
async function unzip(file) {
  const u8 = new Uint8Array(await file.arrayBuffer()), v = new DataView(u8.buffer), out = [];
  let e = u8.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('このファイルは読めませんでした');
  let at = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && at + 46 <= u8.length && v.getUint32(at, true) === 0x02014b50; n--) {
    const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), full = v.getUint32(at + 24, true), nl = v.getUint16(at + 28, true), off = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(u8.subarray(at + 46, at + 46 + nl)); at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (!/\.(csv|json)$/i.test(name) || full > 2e7 || (how !== 0 && how !== 8)) continue;
    const s = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = u8.subarray(s, s + size);
    out.push({ name, text: how ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(raw) });
  }
  return out;
}
function csvRows(t) {
  const rows = []; let row = [], c = '', q = false; t = t.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; }
    else if (x === '"') q = true; else if (x === ',') { row.push(c); c = ''; }
    else if (x === '\n' || x === '\r') { if (x === '\r' && t[i + 1] === '\n') i++; row.push(c); rows.push(row); row = []; c = ''; }
    else c += x;
  }
  if (c || row.length) { row.push(c); rows.push(row); }
  return rows;
}
// 地図のリンクに入っている お店の番号（同じ名前の別のお店と取りちがえないため）
function cidOf(url) {
  const a = /[?&]cid=(\d+)/.exec(url || ''); if (a) return a[1];
  const b = /0x[0-9a-f]+:0x([0-9a-f]+)/i.exec(decodeURIComponent((url || '').replace(/%(?![0-9a-f]{2})/gi, ''))); return b ? BigInt('0x' + b[1]).toString() : '';
}
const isMap = (u) => /^https?:\/\/((www\.|maps\.)?google\.[a-z.]+\/(maps|\?)|maps\.app\.goo\.gl\/)/.test(u || '');
function parseSaved({ name, text }) {
  const group = name.split('/').pop().replace(/\.(csv|json)$/i, '');
  if (/\.json$/i.test(name)) {
    let d; try { d = JSON.parse(text); } catch { return []; }
    return (Array.isArray(d?.features) ? d.features : []).map((f) => {
      const p = f.properties || {}, l = p.location || p.Location || {}, [lng, lat] = f.geometry?.coordinates || [], url = p.google_maps_url || p['Google Maps URL'] || '';
      if (p.five_star_rating_published != null) return null;   // 口コミの一覧は 保存したお店ではない
      return { group: 'スター付き', name: String(l.name || l['Business Name'] || p.Title || '').trim(), address: String(l.address || l.Address || ''), lat: lat || null, lng: lng || null, cid: cidOf(url), memo: '' };
    }).filter((x) => x?.name);
  }
  const rows = csvRows(text), hi = rows.findIndex((r) => r.some((x) => /^url$/i.test(x.trim()))); if (hi < 0) return [];
  const h = rows[hi].map((x) => x.trim().toLowerCase()), at = (...k) => h.findIndex((x) => k.includes(x)), T = at('title', 'タイトル'), N = at('note', 'メモ'), U = at('url'), C = at('comment', 'コメント');
  return rows.slice(hi + 1).filter((r) => isMap(r[U]) && r[T]?.trim()).map((r) => ({ group, name: r[T].trim(), address: '', lat: null, lng: null, cid: cidOf(r[U]), memo: [r[N], r[C]].filter((x) => x?.trim()).join(' ').trim().slice(0, 200) }));
}
async function readSaved(files) {
  const out = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) out.push(...(await unzip(f)).flatMap(parseSaved)); else out.push(...parseSaved({ name: f.name, text: await f.text() }));
  }
  const seen = new Set();   // 同じお店が いくつかのリストに入っているときは 1つにする
  return out.filter((x) => { const k = x.cid || x.name + x.address; return !seen.has(k) && seen.add(k); });
}

/* ---------- 画面 ---------- */
function openGmaps() {
  openSheet(`<div class="sheet-title"><h2>Googleマップから追加</h2>${closeBtn}</div>
    <p>Googleマップに保存したお店を、まとめて入れられます。最初に、保存したお店の一覧を Google から受け取ります。</p>
    <ol class="gm-steps"><li><a href="https://takeout.google.com/" target="_blank" rel="noopener">Google のデータの受け取りページ</a>をひらき、マップを使っている Google アカウントで入る</li>
      <li>「選択をすべて解除」を押してから、<b>「Saved」</b>（「保存済み」と出ることもあります）と<b>「マップ（マイプレイス）」</b>の2つだけに印をつける</li><li>「次のステップ」→「エクスポートを作成」を押す<small>ほかの項目は、そのままで大丈夫です（1回のみ・.zip）</small></li><li>しばらくすると Google からメールが届くので、ダウンロードする<small>zip は、ひらかずにそのままで大丈夫です</small></li><li>下のボタンで、そのファイルを選ぶ</li></ol>
    <label class="btn primary block"><i class="ti ti-file-import"></i>受け取ったファイルを選ぶ<input type="file" id="gmF" accept=".zip,.json,.csv,application/zip,application/json,text/csv" multiple hidden></label>
    <p class="hint">ファイルはこの端末の中だけで読みます。お店を確かめるために、店名と場所だけを Google で調べます。</p>`);
  $('#gmF').onchange = async (e) => {
    const fs = [...e.target.files]; if (!fs.length) return;
    try {
      GM.items = await readSaved(fs);
      if (!GM.items.length) { toast('保存したお店が見つかりませんでした。「Saved」と「マップ（マイプレイス）」のファイルか確かめてください', null, null, 6000); return; }
      pickGroups();
    } catch (x) { console.warn('gmaps', x); toast('このファイルは読めませんでした。届いた zip ファイルを選んでください', null, null, 5000); }
  };
}
function pickGroups() {
  const n = {}; GM.items.forEach((x) => { n[x.group] = (n[x.group] || 0) + 1; }); const on = new Set(Object.keys(n));
  openSheet(`<div class="sheet-title"><h2>どのリストから入れる？</h2>${closeBtn}</div><div class="gm-list">${Object.entries(n).map(([g, c]) => `<label><input type="checkbox" data-g="${esc(g)}" checked><span><b>${esc(g)}</b><small>${c}か所</small></span></label>`).join('')}</div>
    <button class="btn primary block" id="gmG">お店を確かめる</button><p class="hint">お寺や駅など、食べる所ではない場所は、次の画面で分けて出します。</p>`);
  $$('#sheetBody [data-g]').forEach((b) => { b.onchange = () => { b.checked ? on.add(b.dataset.g) : on.delete(b.dataset.g); $('#gmG').disabled = !on.size; }; });
  $('#gmG').onclick = () => checkSaved(GM.items.filter((x) => on.has(x.group)));
}
const EAT = /レストラン|料理|和食|食堂|カフェ|喫茶|居酒屋|バー$|酒場|ダイニング|グリル|ビストロ|菓子|スイーツ|デザート|ベーカリー|コーヒー|ファスト ?フード|フードコート|惣菜|弁当|アイス/;
const inBook = (s) => S.places.find((p) => (s.id && p.place_id === s.id) || (p.name === s.name && (p.lat == null || s.lat == null || distM(p, s) < 200)));
async function lookSaved(x) {
  const had = x.cid && S.places.find((p) => (KEPT(p) || LISTED(p)) && cidOf(p.gmaps_url) === x.cid); if (had) return { ...x, s: had, how: 'have' };   // もう帖にあるお店は 調べない
  const c = x.lat != null ? x : { lat: 35.0037, lng: 135.769 };
  const d = await DB.find({ action: 'search', q: `${x.name} ${x.address}`.trim().slice(0, 110), lat: c.lat, lng: c.lng, deep: false }), ps = d.places || [];
  const hit = (x.cid && ps.find((p) => cidOf(p.gmaps_url) === x.cid)) || ps.find((p) => plain(p.name) === plain(x.name) && x.lat != null && distM(p, x) < 300);
  const maybe = hit || ps.find((p) => alike(p.name, x.name) && (x.lat == null || distM(p, x) < 300));
  const s = maybe; if (!s) return { ...x, how: 'none' };
  const old = inBook(s); return { ...x, s, how: old && (KEPT(old) || LISTED(old)) ? 'have' : !(genreOf(`${s.type || ''} ${s.name}`) || EAT.test(s.type || '')) ? 'other' : hit ? 'ok' : 'maybe' };
}
// 決めた数ずつ並べて進める
async function inTurn(xs, k, fn) { let i = 0; await Promise.all(Array.from({ length: k }, async () => { while (i < xs.length && !GM.stop) { const j = i++; await fn(xs[j], j); } })); }
async function checkSaved(all) {
  const xs = all.slice(0, GM_MAX), out = []; let n = 0, bad = 0; GM.stop = false;
  openSheet(`<div class="sheet-title"><h2>お店を確かめています</h2>${closeBtn}</div><p id="gmN" aria-live="polite">0／${xs.length}</p><div class="gm-bar"><i id="gmB"></i></div><p class="hint">この画面をひらいたまま、少しお待ちください。</p>`);
  const mark = $('#gmN');
  await inTurn(xs, 3, async (x, j) => {
    if (!mark.isConnected) { GM.stop = true; return; }   // 閉じたら やめる
    try { out[j] = await lookSaved(x); bad = 0; } catch (e) { console.warn('gmaps', e); if (++bad >= 6) GM.stop = true; }
    n++; if (mark.isConnected) { mark.textContent = `${n}／${xs.length}`; $('#gmB').style.width = `${(n / xs.length) * 100}%`; }
  });
  if (!mark.isConnected) return;
  // 調べられなかった分と 300か所より後ろの分は「続き」にする。同じお店は1つだけ残す
  const rest = [...xs.filter((x, j) => !out[j]), ...all.slice(GM_MAX)], seen = new Set();
  if (rest.length === all.length) { closeSheet(); return toast('通信がうまくいきませんでした。少し待ってから、もう一度ファイルを選んでください', null, null, 6000); }
  chooseSaved(out.filter((x) => { if (!x) return false; const k = x.s?.id || (x.s && x.s.name + x.s.address); return !k || (!seen.has(k) && seen.add(k)); }), rest);
}
function chooseSaved(xs, rest) {
  const of = (h) => xs.map((x, i) => ({ ...x, i })).filter((x) => x.how === h), ok = of('ok'), may = of('maybe'), other = of('other'), have = of('have').length, none = of('none'); let st = 'want';
  const row = (x, on) => `<label><input type="checkbox" data-i="${x.i}"${on ? ' checked' : ''}><span><b>${esc(x.s.name)}</b><small>${esc([genreOf(`${x.s.type || ''} ${x.s.name}`) || x.s.type, x.s.address].filter(Boolean).join(' · '))}</small></span></label>`;
  const more = (t, ys, open) => (ys.length ? `<details class="gm-more"${open ? ' open' : ''}><summary>${t}（${ys.length}）</summary><div class="gm-list">${ys.map((x) => row(x, false)).join('')}</div></details>` : '');
  openSheet(`<div class="sheet-title"><h2>入れるお店を選ぶ</h2>${closeBtn}</div><div id="gmP">
    <div class="field"><span>どのリストに入れる？</span><div class="choice coral" id="gmS"><button data-v="want" class="on">行きたいリスト</button><button data-v="went">行った</button><button data-v="guest">お客様向けリスト</button></div></div>
    ${ok.length ? `<div class="gm-list">${ok.map((x) => row(x, true)).join('')}</div>` : `<p>${may.length ? '同じお店かどうか、確かめて選んでください。' : '新しく入れられるお店は、見つかりませんでした。'}</p>`}
    ${more('同じお店か、確かめてほしいもの', may, !ok.length)}${more('食べる所ではなさそうな場所', other)}
    ${have ? `<p class="hint">${have}軒は、もう帖に入っています</p>` : ''}${none.length ? `<details class="gm-more"><summary>見つからなかったもの（${none.length}）</summary><p class="small muted">${none.map((x) => esc(x.name)).join('、')}</p></details>` : ''}${rest.length ? `<p class="hint">まだ確かめていない場所が${rest.length}か所あります。このあと続けて確かめます</p>` : ''}
    <div class="gm-foot"><button class="btn primary block" id="gmOk"></button></div></div>`);
  const picked = () => $$('#sheetBody [data-i]').filter((b) => b.checked).map((b) => xs[b.dataset.i]), paint = () => { const n = picked().length; $('#gmOk').textContent = n ? `${n}軒を入れる` : rest.length ? '入れずに、続きを確かめる' : 'お店を選んでください'; $('#gmOk').disabled = !n && !rest.length; };
  paint(); $('#gmP').onchange = paint;
  $('#gmS').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st = b.dataset.v; $$('#gmS button').forEach((x) => x.classList.toggle('on', x === b)); };
  $('#gmOk').onclick = () => { const ys = picked(); if (ys.length) saveSaved(ys, st, rest); else checkSaved(rest); };
}
async function saveSaved(xs, st, rest) {
  const b = $('#gmOk'); b.disabled = true; $$('#sheetBody input,#gmS button').forEach((x) => { x.disabled = true; }); let n = 0, ng = 0; GM.stop = false;
  const put = { ...(st === 'guest' ? { guest: 'yes', status: 'pool' } : { status: st }) };
  await inTurn(xs, 3, async (x) => {
    try {
      const old = inBook(x.s);   // おすすめや候補に出ていたお店は 新しく作らず そのリストへ移す
      if (old) await DB.savePlace(put, old.id); else await DB.savePlace({ ...shopRow(x.s), source: 'own', ...put, memo: x.memo || null });
      n++;
    } catch (e) { console.warn('gmaps', e); if (++ng >= 5) GM.stop = true; }
    b.textContent = `入れています… ${n}／${xs.length}`;
  });
  await reload().catch(fail); const go = b.isConnected; if (go) closeSheet();
  toast(ng ? `${n}軒を入れました。${xs.length - n}軒は入れられなかったので、もう一度ファイルを選んでください` : `${n}軒を入れました。写真や点数は、少しずつ入ります`, null, null, 6000);
  if (go && rest.length && !ng) checkSaved(rest);
}
