/* 実家の帖：お客様への「ご案内」と 運転モード（声） */
'use strict';

const G = { area: '', genre: null, list: [], busy: false, asked: new Set() };
// お客様の反応から、よく喜ばれるジャンルを少し上に
const guestLike = (g) => Math.max(-3, Math.min(3, S.places.filter((p) => p.genre === g).reduce((a, p) => a + (LISTED(p) ? 1 : p.guest === 'no' ? -1 : 0) + 2 * ((p.guest_good || 0) - (p.guest_bad || 0)), 0)));
const untilOf = (p) => { const o = openState(p); return o?.open ? o.until : ''; };

// 条件に合うお店を選ぶ。閉まっていそうなお店と、家族の点数が低いお店は出さない
function suggest({ genre = '', area = '' } = {}, n = 8) {
  const a = AREAS.find((x) => x.k === area), base = a || S.here;
  const fit = (p) => !genre || p.genre === genre || (genre === 'うどん・そば' && p.genre === 'にしんそば');
  let xs = S.places.filter((p) => p.lat != null && !isGone(p) && (LISTED(p) || (p.guest !== 'no' && !KEPT(p) && p.status !== 'skipped' && (DEMO || photoOf(p)))) && fit(p) && !(p.status === 'went' && p.score != null && p.score < 40))
    .map((p) => ({ p, o: openState(p), d: base ? distM(base, p) : null })).filter((x) => !x.o || x.o.open);
  // おすすめが3軒そろうまで 範囲を広げる
  const wide = [1500, 3000, 6000].find((r) => xs.filter((x) => x.d <= r && !LISTED(x.p)).length >= 3) || 6000;
  if (base) xs = xs.filter((x) => x.d <= wide);
  const pt = (x) => (LISTED(x.p) ? 20 : 15) + 6 * Math.min(5, x.p.guest_good || 0) - 10 * (x.p.guest_bad || 0) + (x.p.status === 'went' ? (x.p.score ?? 60) / 5 : 0) + 4 * guestLike(x.p.genre) - (x.p.fit === 'own' ? 12 : 0) + ((x.p.rating || 4) - 4) * 10 + (x.o ? 10 : 0) + (photoOf(x.p) ? 8 : 0) - (x.p.reserve ? 15 : 0)
    + (!genre && GENRES.find((g) => g.k === x.p.genre)?.kyo ? 20 : 0) - (x.d || 0) / 150;
  xs.sort((x, y) => pt(y) - pt(x));
  if (!genre) { const seen = new Set(), a1 = [], a2 = []; xs.forEach((x) => { (seen.has(x.p.genre) ? a2 : a1).push(x); seen.add(x.p.genre); }); xs = [...a1, ...a2]; }   // おまかせは いろいろなジャンルから
  // ご案内リストのお店1軒 → おすすめ2軒 の順に混ぜる
  const own = xs.filter((x) => LISTED(x.p)), rec = xs.filter((x) => !LISTED(x.p)), out = [];
  while (out.length < n && (own.length || rec.length)) out.push(...own.splice(0, 1), ...rec.splice(0, 2));
  return out.slice(0, n).map((x) => x.p);
}
// おすすめが少ないときに その場で京都のお店を探して足す。同じ探し方は ひらいているあいだ1回だけ
async function seek(q) {
  const at = q.area ? {} : S.here ? { lat: +S.here.lat.toFixed(3), lng: +S.here.lng.toFixed(3) } : null, key = [q.genre, q.area || `${at?.lat},${at?.lng}`].join('/');
  if (!S.edit || !at || G.asked.has(key) || suggest(q).filter((p) => !LISTED(p)).length >= 3) return false;
  G.asked.add(key);
  try { const n = await DB.guide({ genre: q.genre || '', area: q.area || '', ...at }); if (n) await reload(); return n > 0; } catch (e) { G.asked.delete(key); console.warn('guide', e); return false; }
}
// いちばん近い観光地から歩いて何分くらいか（直線距離を1.3倍して計算）
function nearSpot(p, area) {
  const s = SPOTS.map((x) => ({ k: x.k, d: distM(x, p) })).sort((a, b) => a.d - b.d)[0];
  const m = Math.max(1, Math.round((s.d * 1.3) / 80)); return m <= 25 ? `${s.k}から歩いて約${m}分` : area || '';
}

/* ---------- 画面 ---------- */
function renderGuide() {
  const v = $('#view-guide');
  const chips = `<div class="scroll-x" id="gA"><button class="chip ${G.area ? '' : 'on'}" data-v=""><i class="ti ti-current-location"></i>今いる場所</button>${AREAS.map((a) => `<button class="chip ${G.area === a.k ? 'on' : ''}" data-v="${a.k}">${a.k}</button>`).join('')}</div>`;
  const grid = (kyo) => `<div class="g-grid">${GENRES.filter((g) => !!g.kyo === kyo).map((g) => `<button data-g="${g.k}"><span>${g.e}</span>${g.k}</button>`).join('')}</div>`;
  const body = G.genre == null
    ? `<button class="big-any" data-g=""><i class="ti ti-sparkles"></i>おまかせ</button><h3>京都らしいもの</h3>${grid(true)}<h3>普通においしいもの</h3>${grid(false)}`
    : `<button class="btn line" id="gB"><i class="ti ti-chevron-left"></i>${G.genre || 'おまかせ'}を選び直す</button><div style="height:12px"></div>
      ${G.list.map((p) => placeById(p.id) || p).map(sugCard).join('') || (G.busy ? '' : '<div class="empty"><i class="ti ti-mood-puzzled"></i>近くに、いま開いていそうな候補がありません。<br>場所かジャンルを変えてみてください</div>')}${G.busy ? '<div class="empty"><i class="ti ti-loader-2 spin"></i>ほかのおすすめも探しています</div>' : ''}`;
  v.innerHTML = `<div class="guide"><button class="drive-btn" id="gD"><i class="ti ti-steering-wheel"></i>運転モード（声で使う）</button>
    <h2>お客様へのご案内</h2>${chips}${body}</div>`;
  $('#gD').onclick = () => Drive.start();
  $('#gA').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; G.area = b.dataset.v; if (G.genre != null) pickGenre(G.genre); else renderGuide(); };
  $$('[data-g]', v).forEach((b) => { b.onclick = () => pickGenre(b.dataset.g); });
  if ($('#gB')) $('#gB').onclick = () => { G.genre = null; renderGuide(); };
  $$('[data-show]', v).forEach((b) => { b.onclick = () => showGuest(placeById(b.dataset.show)); });
  $$('[data-fb]', v).forEach((b) => { b.onclick = () => feedback(placeById(b.dataset.id), b.dataset.fb); });
  $$('[data-want]', v).forEach((b) => { b.onclick = () => addWant(placeById(b.dataset.want)); });
}
async function pickGenre(g) {
  if (!G.area && !S.here && !(await locate())) { toast('今いる場所が分からないので、上から行き先を選んでください', null, null, 4500); return; }
  const q = { genre: g, area: G.area }, mine = () => G.genre === g && G.area === q.area;
  G.genre = g; G.list = suggest(q); G.busy = true; renderGuide(); $('#view-guide').scrollTop = 0;
  const got = await seek(q); if (!mine()) return;
  // 見ている順番は変えず、見つかったお店を下に足す
  G.busy = false; if (got) { const has = new Set(G.list.map((p) => p.id)); G.list.push(...suggest(q, 12).filter((p) => !has.has(p.id))); }
  renderGuide();
  await checkPhotos(G.list.map((p) => placeById(p.id) || p).filter((p) => p.photo_url)); fillFood(); fillTabelog();
}
function sugCard(p) {
  const ph = photoOf(p), u = untilOf(p);
  return `<article class="sug"><div class="pic" style="${ph ? bg(ph) : ''}">${ph ? '' : emoji(p.genre)}</div><div class="in"><h4>${esc(p.name)}</h4>
    <div class="d-meta">${p.status === 'went' ? `<span class="badge went">家族が行った店${p.score != null ? ` ${p.score}点` : ''}</span>` : ''}${LISTED(p) ? '<span class="badge gd">ご案内リスト</span>' : '<span class="badge plain">おすすめ</span>'}${kindBadge(p)}<span class="badge ${u ? 'open' : 'plain'}">${u ? `${u}まで営業予定` : openState(p)?.open ? '営業予定' : '営業時間は未確認'}</span>${p.reserve ? '<span class="badge plain">要予約</span>' : ''}${rates(p)}</div>
    <p class="pitch">${esc(p.pitch || p.genre || '')}</p><p class="small muted">${esc(nearSpot(p, G.area))}${telOf(p) ? ` · <a href="${telOf(p)}"><i class="ti ti-phone"></i>${esc(p.phone)}</a>` : ''}</p>
    <div class="acts"><button class="btn primary" data-show="${p.id}">見せる</button>${S.edit && !KEPT(p) ? `<button class="btn line" data-want="${p.id}">行きたい</button>` : `<button class="btn line" disabled>${p.status === 'went' ? '行った' : '追加済み'}</button>`}<a class="btn line" style="text-decoration:none" href="${esc(gmapsLinks(p).page)}" target="_blank" rel="noopener">地図</a></div>${S.edit ? `<div class="fb"><span>お客様の反応</span><button data-fb="good" data-id="${p.id}"><i class="ti ti-mood-smile"></i>喜ばれた${p.guest_good ? ` ${p.guest_good}` : ''}</button><button data-fb="bad" data-id="${p.id}">合わなかった</button><button data-fb="no" data-id="${p.id}">出さない</button></div>` : ''}</div></article>`;
}
// お客様の反応を覚える。喜ばれたお店は ご案内リストに入り、次から上に出る
async function feedback(p, how) {
  if (!p || !S.edit) return;
  const back = { guest: p.guest ?? null, guest_good: p.guest_good || 0, guest_bad: p.guest_bad || 0 };
  const row = how === 'good' ? { guest: 'yes', guest_good: back.guest_good + 1 } : how === 'bad' ? { guest_bad: back.guest_bad + 1 } : { guest: 'no' };
  try {
    await DB.savePlace(row, p.id); if (how === 'no') G.list = G.list.filter((x) => x.id !== p.id); await reload();
    toast(how === 'good' ? '覚えました。ご案内リストに入れます' : how === 'bad' ? '覚えました。次から後ろに出します' : 'もう出しません', '元に戻す', () => DB.savePlace(back, p.id).then(reload).then(() => { if (how === 'no') { G.list.push(placeById(p.id)); renderGuide(); } }).catch(fail), 5000);
  } catch (e) { fail(e); }
}
async function addWant(p) { if (KEPT(p) || !S.edit) return; try { await DB.savePlace({ status: 'want' }, p.id); await reload(); toast('自分たちの「行きたい」に入れました'); } catch (e) { fail(e); } }
function showGuest(p) {
  const ph = photoOf(p), url = /^https:\/\//.test(p.gmaps_url || '') ? p.gmaps_url : `https://www.google.com/maps/search/?api=1&query=${DEMO ? `${p.lat},${p.lng}` : encodeURIComponent(`${p.name} ${p.address || ''}`)}`;
  let qr = ''; try { const q = qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { console.warn('qr', e); }
  openSheet(`<div class="sheet-title"><span></span>${closeBtn}</div><div class="show">${ph ? `<div class="sug" style="margin:0"><div class="pic" style="${bg(ph)}"></div></div>` : `<div style="font-size:72px;line-height:1.2">${emoji(p.genre)}</div>`}
    <h2>${esc(p.name)}</h2><p class="pitch">${esc(p.pitch || '')}</p><p class="muted">${esc(nearSpot(p, ''))}</p>${qr ? `<div class="qr">${qr}</div><p>カメラで読むと地図がひらきます</p>` : ''}</div>`);
}

/* ---------- 声の聞き取り（ことばだけで決める部分） ---------- */
function understand(text) {
  const t = String(text || '').normalize('NFKC').replace(/[\s、。！？!?]/g, '').replace(/の(そば|傍)(?=[でにのは]|$)/g, 'の近く');
  const area = AREAS.find((a) => a.re.test(t))?.k || '', genre = GENRES.find((g) => g.re.test(t))?.k || '';
  if (t.length <= 12) {   // 命令は短いことばのときだけ。お客様との会話に反応しないように
    if (/^(おわり|終わり|終了|ストップ|止めて|とめて)/.test(t)) return { cmd: 'end' };
    if (/^(もう一回|もういっかい|もう一度|もういちど)/.test(t)) return { cmd: 'again' };
    if (/^(次|つぎ|ほか|他)(は|の|に)?(お店|店|ある)?$/.test(t)) return { cmd: 'next' };
    if (/^(喜ばれた|よろこばれた|喜んでくれた|好評だった)/.test(t)) return { cmd: 'good' };
    if (/行きたい|いきたいに/.test(t) && !genre && !area) return { cmd: 'want' };
  }
  if (/おすすめ|オススメ|お勧め|おまかせ|お任せ/.test(t)) return { cmd: 'find', area, genre };
  if ((area || genre) && t.length <= 24) return { cmd: 'find', area, genre };
  return null;
}
const sayTime = (u) => { const [h, m] = u.split(':').map(Number); return `${h}時${m ? m + '分' : ''}`; };
function sayShop(p, i) {
  const u = untilOf(p);
  return `${i}軒目は、${p.name}。${nearSpot(p, '')}。${p.pitch || (p.genre ? p.genre + 'のお店です' : '')}。${u ? sayTime(u) + 'まで営業予定です' : '営業時間は、電話で確かめてください'}。${p.reserve ? '予約がいるお店です。' : ''}${p.status === 'went' && (p.score ?? 0) >= 70 ? '家族も行って、おいしかったお店です。' : ''}`;
}

/* ---------- 運転モード ----------
   発車前に1回押す → 声だけで使う。3分なにもなければ止まる。聞き取った文字は保存しない */
const Drive = {
  on: false, rec: null, talking: false, idle: null, lock: null, list: [], at: 0, last: '', recent: [], fails: 0,
  paint(st, sub, listen) { const d = $('#drive'); d.classList.toggle('listen', !!listen); $('.st', d).textContent = st; $('.sub', d).textContent = sub; },
  log(t) { $('#drive .log').textContent = t; },
  async start() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    const d = $('#drive'); d.hidden = false;
    d.innerHTML = '<div class="top"><div class="dot"><i class="ti ti-microphone"></i></div><div class="st"></div></div><p class="sub"></p><p class="log"></p><button class="end">おわる</button>';
    $('.end', d).onclick = () => this.stop();
    this.on = true; this.fails = 0; this.recent = []; this.list = [];
    if (!R) { this.paint('声で使えません', 'このブラウザは聞き取りに対応していません。iPhoneのSafariでひらいてみてください。'); return; }
    navigator.wakeLock?.request('screen').then((l) => { if (this.on) this.lock = l; else l.release(); }).catch(() => {});
    if (!S.here) locate();
    this.rec = new R(); Object.assign(this.rec, { lang: 'ja-JP', continuous: false, interimResults: false, maxAlternatives: 1 });
    this.rec.onresult = (e) => { this.fails = 0; const t = e.results[e.results.length - 1][0].transcript; this.log('聞こえたことば：' + t); this.hear(t); };
    this.rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.log('エラー：' + e.error);
      if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) { this.on = false; this.release(); this.paint('マイクを使えません', navigator.standalone ? 'iPhoneの設定で、マイクと音声認識を許可してください。それでも使えないときは、送られてきたリンクを Safari でひらいてください。' : 'iPhoneの設定で、マイクと音声認識を許可してください。'); } else this.fails++;
    };
    this.rec.onend = () => { if (this.on && !this.talking) setTimeout(() => this.listen(), 300); };
    this.touch();
    this.say('運転モードです。場所と、食べたいものを話してください。');
  },
  listen() {
    if (!this.on || this.talking) return;
    if (this.fails >= 5) { this.on = false; this.release(); this.paint('聞き取りが止まりました', '停車してから、もう一度始めてください。'); return; }
    this.paint('聞いています', '「清水寺の近くで、にしんそば」「おまかせ」「次」「もう一回」「行きたいに追加」「おわり」', true);
    try { this.rec.start(); } catch { /* もう始まっている */ }
  },
  say(t, then) {
    this.talking = true; this.last = t; try { this.rec?.abort(); } catch { /* まだ始まっていない */ }
    this.paint('お話し中', t);
    const u = new SpeechSynthesisUtterance(t); u.lang = 'ja-JP'; this.utt = u;   // 参照を残さないと 途中で消えることがある
    let done = false; const fin = () => { if (done) return; done = true; clearTimeout(tm); this.talking = false; if (then) then(); else this.listen(); };
    const tm = setTimeout(fin, 4000 + t.length * 350);   // 読み終わりの知らせが来ない端末のため
    u.onend = u.onerror = fin; speechSynthesis.cancel(); speechSynthesis.speak(u);
  },
  touch() { clearTimeout(this.idle); this.idle = setTimeout(() => this.say('しばらく声がなかったので、終わります。', () => this.stop()), 180000); },
  hear(text) {
    const c = understand(text); if (!c) return;   // 関係のない会話には答えない
    this.touch();
    if (c.cmd === 'end') return this.say('終わります。', () => this.stop());
    if (c.cmd === 'again') return this.say(this.last);
    if (c.cmd === 'next') return this.read();
    if (c.cmd === 'good') {
      const p = this.recent[this.recent.length - 1], q = p && placeById(p.id);
      if (!q || !S.edit) return this.say('先に、お店を探してください。');
      return void DB.savePlace({ guest: 'yes', guest_good: (q.guest_good || 0) + 1 }, q.id).then(reload).then(() => this.say(`${q.name}が喜ばれたと、覚えました。`)).catch(() => this.say('保存できませんでした。'));
    }
    if (c.cmd === 'want') {
      const p = this.recent[this.recent.length - 1];
      if (!p) return this.say('先に、お店を探してください。');
      if (!S.edit || KEPT(p)) return this.say(`${p.name}は、もう入っています。`);
      return void DB.savePlace({ status: 'want' }, p.id).then(reload).then(() => this.say(`${p.name}を、行きたいに入れました。`)).catch(() => this.say('保存できませんでした。'));
    }
    if (!c.area && !S.here) return this.say('今いる場所が分かりません。祇園、嵐山、のように、行き先も話してください。');
    G.area = c.area; const q = { genre: c.genre, area: c.area }, tell = () => { this.list = suggest(q); this.at = 0; if (!this.list.length) return this.say('近くに、いま開いていそうな候補がありません。ほかの場所か、ジャンルを話してください。');
    this.read(); };
    const have = suggest(q).length;
    if (have < 2) return this.say('お探しします。少しお待ちください。', () => { this.paint('探しています', ''); Promise.race([seek(q), new Promise((r) => setTimeout(r, 25000))]).then(() => { if (this.on) { this.touch(); tell(); } }); });
    tell(); const L = this.list; seek(q).then((ok) => { if (!ok) return; const has = new Set(L.map((p) => p.id)); L.push(...suggest(q, 12).filter((p) => !has.has(p.id))); });   // 読んでいるあいだに 続きを足す
  },
  read() {   // 2軒ずつ
    const xs = this.list.slice(this.at, this.at + 2);
    if (!xs.length) return this.say(this.list.length ? 'ほかの候補はありません。' : '先に、お店を探してください。');
    const t = xs.map((p, i) => sayShop(p, this.at + i + 1)).join(''); this.at += xs.length; this.recent.push(...xs); this.say(t);
  },
  release() { clearTimeout(this.idle); try { this.rec?.abort(); } catch { /* 止まっている */ } this.lock?.release?.().catch(() => {}); this.lock = null; },
  stop() {
    this.on = false; this.talking = false; this.release(); speechSynthesis?.cancel(); $('#drive').hidden = true;
    if (this.recent.length) { G.genre = ''; G.list = [...new Map(this.recent.map((p) => [p.id, placeById(p.id) || p])).values()].reverse(); renderGuide(); toast('さっき話したお店です', null, null, 4000); }
  },
};
document.addEventListener('visibilitychange', () => { if (document.hidden && Drive.on) Drive.stop(); });
