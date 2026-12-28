/* 丸の内昼めし帖：写真からまとめて追っかけ登録
   選んだ写真を「1回の昼めし」ごとに分け、撮影場所からお店を当てて、確かめてから一度に保存する */
'use strict';

const LUNCH = [630, 960]; // 10:30〜16:00 を昼めしとみなす
const BATCH_MAX = 40;
// xs: [{ file, x: photoExif の結果 }] → 同じ日で、2時間以内・300m以内の写真を1回分にまとめる（新しい日が先）
function groupPhotos(xs) {
  const dated = xs.filter((p) => p.x.date && p.x.date <= today()).sort((a, b) => a.x.date.localeCompare(b.x.date) || a.x.at - b.x.at), out = [];
  for (const p of dated) {
    const g = out.at(-1), last = g?.at(-1), geo = g?.find((q) => q.x.lat != null);
    if (g && last.x.date === p.x.date && p.x.at - last.x.at <= 120 && !(geo && p.x.lat != null && meters(geo.x, p.x) > 300)) g.push(p); else out.push([p]);
  }
  out.reverse(); const none = xs.filter((p) => !dated.includes(p)); if (none.length) out.push(none);
  return out;
}
// いちばん正確な撮影場所
const bestGeo = (g) => g.map((p) => p.x).filter((x) => x.lat != null).sort((a, b) => (a.acc ?? 50) - (b.acc ?? 50))[0] || null;
const nearMemo = new Map();
function nearbyAt(c) {
  const k = `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;
  if (!nearMemo.has(k)) nearMemo.set(k, fn({ action: 'nearby', lat: c.lat, lng: c.lng }).then((d) => d.places || []).catch((e) => { nearMemo.delete(k); throw e; }));
  return nearMemo.get(k);
}
// 撮影場所の近くのお店を、当たりそうな順に。保存ずみ・よく行く店は少し優先する
function guessShops(c, places) {
  const own = S.shops.filter((s) => s.lat != null).map((s) => ({ s, d: meters(c, s) })).filter((x) => x.d < 200);
  const more = places.filter((p) => p.lat != null && !own.some(({ s }) => nameEq(s.name, p.name))).map((p) => ({ p, d: meters(c, p) }));
  return [...own, ...more].map((x) => ({ ...x, r: x.d - (x.s ? 25 + Math.min(30, logsOf(x.s.id).length * 10) : 0) })).sort((a, b) => a.r - b.r);
}
const nameOf = (x) => (x.s || x.p).name;

async function openBatch(xs) {
  const all = groupPhotos(xs), groups = all.slice(0, BATCH_MAX);
  const items = groups.map((g) => {
    const x = g[0].x, geo = bestGeo(g), dated = !!x.date && x.date <= today();
    const R = draft({ ate_on: dated ? x.date : null, ate_at: dated ? x.at : null, touched: true, fromPhoto: dated, geo, files: g.map((p) => ({ file: p.file, preview: URL.createObjectURL(p.file) })) });
    const same = dated ? S.logs.filter((l) => l.ate_on === x.date && shop(l.shop_id)) : [];
    const twin = same.find((l) => pics(l).length && l.ate_at != null && Math.abs(l.ate_at - x.at) <= 3);
    const lunch = dated && x.at >= LUNCH[0] && x.at <= LUNCH[1];
    return { R, cands: null, hit: null, join: lunch && !twin ? same[0]?.id || null : null, on: lunch && !twin, why: twin ? '登録ずみのようです' : dated && !lunch ? '昼の時間ではありません' : '', state: '' };
  });
  S.dirty = true;
  const set = (it, x) => { it.hit = x; it.join = null; it.R.shop_id = x?.s?.id || null; it.R.newShop = x && !x.s ? (x.p ? fromPlace(x.p) : x.n) : null; };
  const chosen = (it) => (it.join ? shop(S.logs.find((l) => l.id === it.join)?.shop_id) : it.R.shop_id ? shop(it.R.shop_id) : it.R.newShop);
  const ready = (it) => it.on && it.R.ate_on && chosen(it);
  let shown = false;
  const card = (it, i) => {
    const R = it.R, s = chosen(it), c = it.cands, d = it.hit?.d, sure = d != null && d <= 40 && (R.geo?.acc ?? 0) <= 65;
    const line = it.join ? 'この日の記録に写真を足す' : it.state === 'wait' ? 'お店を探しています…' : s ? (it.hit ? `${sure ? 'たぶんここ' : '近くのお店。確かめてください'}${d != null ? '・' + distText(d) : ''}` : '自分で選びました') : R.geo ? '近くに見つかりません。押して探す' : '撮影場所なし。押して選ぶ';
    const alt = it.on && !it.join && c ? c.filter((x) => nameOf(x) !== s?.name).slice(0, 6) : [];
    return `<div class="card pad stack bt ${it.on ? '' : 'off'}" data-bi="${i}">
      <button class="bt-head" data-on aria-pressed="${it.on}"><i class="ti ti-${it.on ? 'circle-check-filled' : 'circle'}"></i><span class="grow"><b>${R.ate_on ? whenText(R) : '日付がわからない写真'}</b>${it.why ? `<span class="meta">${it.why}</span>` : ''}</span><span class="small muted">${R.files.length}枚</span></button>
      <div class="strip">${R.files.map((f) => `<img src="${f.preview}" alt="">`).join('')}</div>
      ${it.on ? `${R.ate_on && R.fromPhoto ? '' : `<label class="field"><span>日付</span><input type="date" data-date max="${today()}" value="${R.ate_on || ''}"></label>`}
      <button class="srow bt-shop" data-shop-pick>${s ? ph(s) : '<div class="ph"><i class="ti ti-map-pin"></i></div>'}<span class="grow"><b>${s ? esc(s.name) : 'お店を選ぶ'}</b><span class="meta">${line}</span></span><span class="change">${s ? '変える' : '選ぶ'}</span></button>
      ${alt.length ? `<p class="small muted">ほかの候補</p><div class="alts">${alt.map((x) => `<button data-alt="${c.indexOf(x)}">${ph(x.s || fromPlace(x.p))}<b>${esc(nameOf(x))}</b><span>${distText(x.d)}</span></button>`).join('')}</div>` : ''}` : ''}</div>`;
  };
  const alive = () => shown && !!$('#btSave');
  const foot = () => { const n = items.filter(ready).length, lack = items.filter((it) => it.on && !ready(it)).length; $('#btSave span').textContent = n ? `${n}回分を記録する` : 'お店を選ぶと記録できます'; $('#btSave').disabled = !n; $('#btLack').textContent = lack ? `あと${lack}回分は、お店か日付がまだです` : ''; };
  const paint = (i) => { if (!alive()) return; const el = $(`[data-bi="${i}"]`); if (!el) return; el.outerHTML = card(items[i], i); bind(i); foot(); };
  const look = async (i) => {
    const it = items[i]; if (!it.on || it.join || it.cands || it.state || !it.R.geo) return; it.state = 'wait'; paint(i);
    let places = []; try { places = await nearbyAt(it.R.geo); } catch (e) { console.warn(e); }
    it.state = ''; it.cands = guessShops(it.R.geo, places); if (!it.join && !it.R.shop_id && !it.R.newShop && it.cands[0]?.d <= 120) set(it, it.cands[0]); paint(i);
  };
  const bind = (i) => {
    const el = $(`[data-bi="${i}"]`), it = items[i];
    $('[data-on]', el).onclick = () => { it.on = !it.on; paint(i); look(i); };
    $$('.strip img', el).forEach((m, k) => m.onclick = () => openViewer(it.R.files.map((f) => f.preview), k));
    if ($('[data-date]', el)) $('[data-date]', el).onchange = (e) => { it.R.ate_on = e.target.value || null; foot(); };
    $$('[data-alt]', el).forEach((b) => b.onclick = () => { set(it, it.cands[+b.dataset.alt]); paint(i); });
    if ($('[data-shop-pick]', el)) $('[data-shop-pick]', el).onclick = () => {
      const y = $('#sheetBody').scrollTop, home = () => { draw(); $('#sheetBody').scrollTop = y; }; shown = false;
      openPlaces(it.R, { back: home, pick: (s) => { set(it, s.id ? { s } : { n: s }); it.hit = null; home(); }, join: (id) => { set(it, null); it.join = id; home(); } });
    };
  };
  function draw() {
    openSheet(title('まとめて登録') + `<p class="small muted">写真を${items.length}回分に分けて、撮った場所からお店を当てました。違うところだけ直してください${all.length > BATCH_MAX ? `（一度に${BATCH_MAX}回分まで。残り${all.length - BATCH_MAX}回分は、もう一度選んでください）` : ''}</p>
      ${items.map(card).join('')}<div class="actions one"><p class="small muted" id="btLack"></p><button class="btn primary" id="btSave"><i class="ti ti-check"></i><span></span></button></div>`, { input: true });
    shown = true; items.forEach((_, i) => bind(i)); foot(); $('#btSave').onclick = save;
  }
  async function save() {
    const todo = items.filter(ready), btn = $('#btSave'), ids = [], fresh = new Set(); let failed = 0, n = 0; if (!todo.length) return;
    $$('.bt button, .bt input').forEach((b) => { b.disabled = true; }); btn.disabled = true; $('i', btn).className = 'ti ti-loader-2 spin';
    try {
      for (const it of todo) {
        $('span', btn).textContent = `保存中… ${++n}/${todo.length}`; let R = it.R;
        if (it.join) { R = draftOf(S.logs.find((l) => l.id === it.join)); R.files = it.R.files; if (R.ate_at == null) R.ate_at = it.R.ate_at; }
        const r = await storeRecord(R, () => {}); failed += r.failed; if (r.fresh) fresh.add(R.shop_id); ids.push(R.id); it.done = true;
      }
    } catch (e) {
      console.warn(e); for (let i = items.length; i--;) if (items[i].done) items.splice(i, 1);
      draw(); return toast(`${ids.length ? `${ids.length}回分は記録しました。` : ''}残りは保存できませんでした。電波を確かめて、もう一度押してください`);
    }
    await signPhotos().catch(() => {}); S.dirty = false; render();
    toast(`${ids.length}回分を記録しました${failed ? `（写真${failed}枚は保存できませんでした）` : ''}`); openScores(ids);
    if (!DEMO) for (const id of fresh) { try { await lookUp(shop(id)); } catch { /* あとで調べる */ } }
    if ($('#sheet').hidden) render();
  }
  draw();
  // 3件ずつ調べる
  const q = items.map((_, i) => i); await Promise.all([0, 1, 2].map(async () => { while (q.length) await look(q.shift()); }));
}

/* ---------- 点数がまだの記録に、続けて点数をつける ---------- */
const unscored = () => S.logs.filter((l) => l.score == null && shop(l.shop_id)).sort(byDate);
function openScores(ids = null) {
  const list = unscored().filter((l) => !ids || ids.includes(l.id));
  if (!list.length) { closeSheet(); return show('log'); }
  openSheet(title('点数をつける') + `<p class="small muted">どうだった？ 押すと、ほかのお店とくらべて点数が決まります。あとからでもつけられます</p>
    ${list.slice(0, 30).map((l) => { const s = shop(l.shop_id); return `<div class="card pad stack"><div class="row srow">${ph(s, logPhoto(l, s))}<span class="grow"><b>${esc(s.name)}</b><span class="meta">${whenText(l)}</span></span></div><div class="three">${Object.entries(BUCKETS).map(([k, b]) => `<button class="bk ${k}" data-sc="${l.id}" data-b="${k}"><i class="ti ti-${b.icon}"></i>${b.label}</button>`).join('')}</div></div>`; }).join('')}
    <div class="actions one"><button class="btn soft" data-close>あとでつける</button></div>`);
  $$('[data-sc]').forEach((b) => b.onclick = () => { const R = draftOf(S.logs.find((l) => l.id === b.dataset.sc)); R.after = () => openScores(ids); compare(R, b.dataset.b); });
}
