'use strict';
/* 配車通知の記録。GO・DiDiが鳴ったときに押すと、時刻と場所を残し、場所×時間帯の傾向を見せる。
   記録は S.calls = [{ id, day, at, app, pos, area }] */
const Calls = (() => {
  const APPS = ['GO', 'DiDi'], R = .5, SPAN = 90;      // R は、同じ場所とみなす半径km
  /* どちらのアプリかひと目で分かる印。圏外でも出るよう図形で持つ */
  const LOGO = {
    GO: '<svg viewBox="0 0 48 48" aria-hidden="true"><defs><radialGradient id="gog" cx=".5" cy=".72" r=".8"><stop offset="0" stop-color="#A9C48F"/><stop offset=".45" stop-color="#5B9CC4"/><stop offset="1" stop-color="#0B4F8F"/></radialGradient></defs><rect x=".75" y=".75" width="46.5" height="46.5" rx="10.5" fill="#fff" stroke="#D5DBE5" stroke-width="1.5"/><circle cx="32" cy="24" r="10" fill="url(#gog)"/><path d="M20.1 16.9A8.2 8.2 0 1 0 24.2 24.2H17.8" fill="none" stroke="#000" stroke-width="3.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    DiDi: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="11" fill="#FF4D00"/><path fill="#fff" fill-rule="evenodd" d="M8.7 11.5H35V17.3H41.3V21.9A16.75 16.75 0 0 1 7.8 21.9V12.4A.9.9 0 0 1 8.7 11.5zM14 17.3V21.9A10.5 10.5 0 0 0 35 21.9V17.3z"/></svg>'
  };
  const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s6.5-6.2 6.5-11.2a6.5 6.5 0 0 0-13 0C5.5 14.8 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="9.8" r="2.2" fill="currentColor"/></svg>';
  const all = () => S.calls || [];
  const COL = { GO: '#1557FF', DiDi: '#FF4D00' };
  let app = '', time = -1, last = {}, held = null;      // held は、描き終えた地図。画面を描き直しても使い回す
  /* 町名は細かすぎて散らばるので、近い記録をまとめ、よく知られた場所の名前を付ける */
  const LAND = [['京都駅', 34.9858, 135.7588], ['四条烏丸', 35.0037, 135.7595], ['四条河原町', 35.0037, 135.7689], ['祇園', 35.0037, 135.7762], ['清水寺', 34.9949, 135.7820], ['烏丸御池', 35.0109, 135.7596], ['二条城', 35.0142, 135.7481], ['二条駅', 35.0106, 135.7420], ['京都御所', 35.0230, 135.7621], ['出町柳', 35.0304, 135.7727], ['銀閣寺', 35.0270, 135.7982], ['岡崎', 35.0142, 135.7835], ['金閣寺', 35.0394, 135.7292], ['北大路', 35.0446, 135.7587], ['西院', 35.0030, 135.7317], ['太秦', 35.0156, 135.7080], ['嵐山', 35.0135, 135.6770], ['桂', 34.9806, 135.7043], ['東寺', 34.9806, 135.7478], ['伏見稲荷', 34.9671, 135.7727], ['山科駅', 34.9925, 135.8172], ['竹田', 34.9567, 135.7560]];
  const nameOf = (c, v) => {
    const l = LAND.map(x => [x[0], km2(c, { lat: x[1], lng: x[2] })]).sort((a, b) => a[1] - b[1])[0]; if (l[1] <= .6) return l[0];
    const n = {}; v.forEach(x => { if (x.area) n[x.area] = (n[x.area] || 0) + 1; });
    return (Object.entries(n).sort((a, b) => b[1] - a[1])[0] || ['地名未取得'])[0];
  };
  function spots(a) {
    let rest = a.slice(); const near = new Map(a.map(x => [x, a.filter(y => km2(x.pos, y.pos) <= R)])), by = {};
    while (rest.length) {
      const left = new Set(rest); let best = null;
      for (const x of rest) { const v = near.get(x).filter(y => left.has(y)); if (!best || v.length > best.length) best = v; }
      const c = { lat: mean(best.map(x => x.pos.lat)), lng: mean(best.map(x => x.pos.lng)) };
      (by[nameOf(c, best)] ||= []).push(...best); const gone = new Set(best); rest = rest.filter(x => !gone.has(x));
    }
    return Object.entries(by).map(([k, v]) => ({ k, v })).sort((x, y) => y.v.length - x.v.length);
  }
  function stats() {
    const t = today(), both = all().filter(c => c.day > addDays(t, -SPAN)), use = both.filter(c => !app || c.app === app).sort((a, b) => a.day + a.at < b.day + b.at ? 1 : -1);
    const put = use.filter(c => c.pos).slice(0, 500), hs = both.map(c => +c.at.slice(0, 2)), lo = Math.min(...hs), hi = Math.max(...hs);
    const step = Math.max(2, Math.ceil((hi - lo + 2) / 6)), h0 = lo - lo % step, bands = []; for (let h = h0; h <= hi; h += step) bands.push(h);
    if (!bands.includes(time)) time = -1;       // time は選んだ時間帯の始まり。-1 は終日。GO・DiDiを切り替えても区切りは同じ
    const inTime = c => { const h = +c.at.slice(0, 2); return time < 0 || (h >= time && h < time + step); };
    const places = put.length ? spots(put).map(p => ({ ...p, n: bands.map(h => p.v.filter(c => { const x = +c.at.slice(0, 2); return x >= h && x < h + step; })) })) : [];
    const days = v => new Set(v.map(c => c.day)).size;
    const top = places.flatMap(p => p.n.map((v, i) => ({ k: p.k, h: bands[i], n: v.length, d: days(v), go: v.filter(c => c.app === 'GO').length }))).filter(x => x.n >= 3 && x.d >= 2).sort((a, b) => b.n - a.n || b.d - a.d).slice(0, 3);
    return { use, put, places, bands, step, top, inTime };
  }
  /* 地図の点は期間でなく数で決める。GO・DiDiと時間帯で絞ったあとの、新しい MAX 回（1年以内）。回数の比較は表（SPAN 日）で行う */
  const MAX = 100;
  const recent = s => all().filter(c => c.pos && c.day > addDays(today(), -365) && (!app || c.app === app) && s.inTime(c)).sort((a, b) => a.day + a.at < b.day + b.at ? 1 : -1).slice(0, MAX);
  const range = a => !a.length ? '' : `<p class="sub">${a.length < MAX ? `${a.length}回` : `新しい${MAX}回`}（${md(a[a.length - 1].day)}〜${md(a[0].day)}）、点を押すと日時</p>`;
  const band = (h, step) => `${h}〜${h + step}時`;

  /* ---- 本日の画面 ---- */
  function bar() {
    const k = today();
    return `<div class="calls"><div class="row"><h2>配車通知 <span class="sub">鳴ったら押す</span></h2>${TRY ? `<button type="button" class="btn mapgo" data-callmap>${PIN}配車マップ</button>` : '<button type="button" class="link" data-callmap>地図</button>'}</div><div class="pair">${APPS.map(a => `<button type="button" class="btn" data-call="${a}">${LOGO[a]}<span>${a}<small>本日 ${all().filter(c => c.day === k && c.app === a).length}回</small></span></button>`).join('')}</div></div>`;
  }
  function add(a) {
    if (Date.now() - (last[a] || 0) < 1200) return; last[a] = Date.now();      // 二度押しよけ
    const at = hm(new Date()), id = `c${Date.now()}`;
    (S.calls ||= []).push({ id, day: today(), at, app: a, pos: null, area: '' });
    save(); render(); toast(`${showT(at)} ${a}の通知を記録`, () => remove(id, '取消済み'));
    if (S.set.place && navigator.geolocation) navigator.geolocation.getCurrentPosition(p => {
      const c = all().find(x => x.id === id); if (!c) return;
      c.pos = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) }; save(); naming();
    }, x => { if (x.code === 1 && !posWarned) { posWarned = true; setTimeout(() => toast('位置情報が許可されていないため、場所は記録されません'), 5200); } }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
  }
  function remove(id, text) { S.calls = all().filter(c => c.id !== id); save(); render(); toast(text); }

  /* ---- 分析 ---- */
  const picks = () => `<fieldset class="seg tight">${[['', '両方'], ...APPS.map(a => [a, a])].map(([v, t]) => `<label><input type="radio" name="callapp" data-callapp="${v}" ${v === app ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`;
  const times = s => `<fieldset class="seg tight calltime">${[-1, ...s.bands].map(h => `<label><input type="radio" name="calltime" data-calltime="${h}" aria-label="${h < 0 ? '終日' : band(h, s.step)}" ${h === time ? 'checked' : ''}><span>${h < 0 ? '終日' : `${h}〜${h + s.step}`}</span></label>`).join('')}</fieldset>`;
  const legend = () => `<p class="legend">${APPS.filter(a => !app || a === app).map(a => `<span><i class="dot" style="background:${COL[a]}"></i>${a}</span>`).join('')}</p>`;
  const dots = a => a.map(c => ({ a: { lat: c.pos.lat, lng: c.pos.lng }, b: null, r: 6, color: COL[c.app], html: `<div class="pop"><b>${c.app}　${md(c.day)} ${showT(c.at)}</b><br>${esc(c.area || '')}</div>` }));
  const failed = '<p class="sub">地図を読み込めませんでした。通信状態を確認して、開き直してください。</p>';
  /* 分析の中の地図。欄が開いているときだけ描く */
  function mount() {
    const el = $('#callmap'); if (!el || !el.closest('details').open) return;
    const s = stats(), a = recent(s), frame = all().filter(c => c.pos && c.day > addDays(today(), -365)).map(c => ({ lat: c.pos.lat, lng: c.pos.lng })), key = JSON.stringify([app, time, a.map(c => [c.id, c.area])]);
    if (held && held.key === key && held.el.querySelector('.mapcanvas')) { if (held.el !== el) el.replaceWith(held.el); return; }
    held = null; el.innerHTML = `<p class="sub">${a.length ? '地図を読込中' : 'この時間帯の記録なし'}</p>`; if (!a.length) return;
    RideMap.draw(el, dots(a), null, { frame, page: true }).then(() => { if (el.isConnected && el.querySelector('.mapcanvas')) held = { key, el }; }, () => { el.innerHTML = failed; });
  }
  document.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.fold === 'calls') mount(); }, true);
  function box() {
    const s = stats(), none = s.use.length - s.use.filter(c => c.pos).length, max = Math.max(1, ...s.places.flatMap(p => p.n.map(v => v.length)));
    const shade = n => !n ? '' : n > max * 2 / 3 ? 'h3' : n > max / 3 ? 'h2' : 'h1';
    const body = !s.put.length ? '<p class="sub">待機中に「GO」「DiDi」を押すと、鳴りやすい場所と時間帯を表示します。</p>' : `
      ${times(s)}${legend()}<div class="map inmap" id="callmap"></div>${range(recent(s))}
      <h3>鳴りやすい組合せ <span class="sub">直近${SPAN}日</span></h3>${s.top.length ? `<ul class="list calltop">${s.top.map(x => `<li><span><b>${esc(x.k)}付近</b><small>${band(x.h, s.step)}</small></span><span><b>${x.n}回</b><small>${app ? `${x.d}日` : `GO ${x.go}、DiDi ${x.n - x.go}`}</small></span></li>`).join('')}</ul>` : '<p class="sub">同じ場所と時間帯で、2日以上・3回以上たまると、鳴りやすい組合せを表示します。</p>'}
      <table class="heat"><tr><th>場所</th>${s.bands.map(h => `<td>${h}〜</td>`).join('')}</tr>${s.places.slice(0, 7).map(p => `<tr><th>${esc(p.k)}<small>${p.v.length}回</small></th>${p.n.map(v => `<td class="${shade(v.length)}">${v.length || ''}</td>`).join('')}</tr>`).join('')}</table>
      <p class="sub">数字は鳴った回数、上の段は時刻（${s.step}時間ごと）。長く待つ場所ほど回数は多くなります。${none ? `位置なし ${none}回は含みません。` : ''}</p>`;
    /* 閉じたままでも、今の時間帯に鳴りやすい場所が分かるようにする */
    const h = new Date().getHours(), i = s.bands.findIndex(b => h >= b && h < b + s.step), now = i < 0 ? null : s.places.map(p => [p.k, p.n[i].length]).sort((a, b) => b[1] - a[1])[0];
    const note = now && now[1] >= 3 ? `この時間帯は <b>${esc(now[0])}</b>` : s.top.length ? `${esc(s.top[0].k)} ${band(s.top[0].h, s.step)}` : `${s.use.length}回`;
    return `<section class="panel folds callpanel">${fold('calls', '配車通知', note, `${picks()}${body}
      ${all().length ? '<button class="btn wide" data-callmap style="margin-top:12px">大きい地図・記録一覧</button>' : ''}`)}</section>`;
  }
  /* 配車マップ。地図を主役にし、絞り込みは時間帯の帯と、色の説明を兼ねた2つのボタンだけ */
  function openSheet(first) {
    if (first) { app = ''; const b = stats(), h = new Date().getHours(), x = b.bands.find(v => h >= v && h < v + b.step); time = x ?? -1; if (!recent(stats()).length) time = -1; }   // 開いたときは今の時間帯
    const s = stats(), put = recent(s), i = s.bands.indexOf(time), use = s.use.filter(s.inTime), y = first ? 0 : sheet.scrollTop;
    const rank = s.places.map(p => [p.k, i < 0 ? p.v.length : p.n[i].length]).filter(r => r[1]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const has = all().length;
    open(`${head('配車マップ')}${!has ? '<p class="sub" style="margin-top:12px">待機中に「GO」「DiDi」を押すと、鳴った場所がここにたまります。</p>' : `
      ${s.bands.length ? times(s) : ''}
      <div class="keys" role="group" aria-label="表示するアプリ">${APPS.map(a => `<button type="button" data-callkey="${a}" aria-pressed="${!app || app === a}"><i style="background:${COL[a]}"></i>${a}</button>`).join('')}<span class="sub">押すと表示を切替</span></div>
      <div class="map callbig" id="map"><p class="sub">${put.length ? '地図を読込中' : 'この条件の記録なし'}</p></div>
      ${range(put)}
      ${rank.length ? `<h2>${i < 0 ? '鳴った場所' : `${band(time, s.step)}に鳴った場所`} <span class="sub">直近${SPAN}日</span></h2><div class="top3">${rank.map(([k, n]) => `<div><span>${esc(k)}</span><b>${n}<small>回</small></b></div>`).join('')}</div>` : ''}
      <div class="more">${s.places.length ? fold('calltable', '時間帯ごとの回数', '表で比較', heat(s)) : ''}${fold('calllist', '記録を修正', '押し間違いの削除', rows(use))}</div>`}`);
    sheet.scrollTop = y;
    if (put.length) RideMap.draw($('#map'), dots(put), null, { frame: all().filter(c => c.pos && c.day > addDays(today(), -365)).map(c => ({ lat: c.pos.lat, lng: c.pos.lng })) }).catch(() => { const e = $('#map'); if (e) e.innerHTML = failed; });
  }
  const shadeOf = (n, max) => !n ? '' : n > max * 2 / 3 ? 'h3' : n > max / 3 ? 'h2' : 'h1';
  function heat(s) {
    const max = Math.max(1, ...s.places.flatMap(p => p.n.map(v => v.length)));
    return `<table class="heat"><tr><th>場所</th>${s.bands.map(h => `<td>${h}〜</td>`).join('')}</tr>${s.places.slice(0, 7).map(p => `<tr><th>${esc(p.k)}<small>${p.v.length}回</small></th>${p.n.map(v => `<td class="${shadeOf(v.length, max)}">${v.length || ''}</td>`).join('')}</tr>`).join('')}</table><p class="sub">直近${SPAN}日。長く待つ場所ほど回数は多くなります。</p>`;
  }
  const rows = use => use.length ? `<ul class="list rides">${use.slice(0, 30).map(c => `<li><div class="callrow"><b>${md(c.day)} ${showT(c.at)}</b><span>${c.app}</span><span class="sub">${esc(c.area || (c.pos ? '地名未取得' : '位置なし'))}</span></div><button type="button" class="trash" data-calldel="${esc(c.id)}" aria-label="${md(c.day)} ${showT(c.at)}の${c.app}の記録を削除">${BIN}</button></li>`).join('')}</ul>${use.length > 30 ? '<p class="sub">新しい30件を表示</p>' : ''}` : '<p class="sub">この条件の記録なし</p>';
  function openList(first) {
    if (TRY) return openSheet(first);
    const s = stats(), put = recent(s), use = s.use.filter(s.inTime);
    open(`${head('配車通知')}<div class="mapctl">${picks()}${s.bands.length ? times(s) : ''}</div>${legend()}
      <div class="map" id="map"><p class="sub">${put.length ? '地図を読込中' : '位置つきの記録がまだありません。'}</p></div>${range(put)}
      <h2>新しい記録</h2>${use.length ? `<ul class="list rides">${use.slice(0, 30).map(c => `<li><div class="callrow"><b>${md(c.day)} ${showT(c.at)}</b><span>${c.app}</span><span class="sub">${esc(c.area || (c.pos ? '地名未取得' : '位置なし'))}</span></div><button type="button" class="trash" data-calldel="${esc(c.id)}" aria-label="${md(c.day)} ${showT(c.at)}の${c.app}の記録を削除">${BIN}</button></li>`).join('')}</ul>` : '<p class="sub">記録なし</p>'}`);
    if (put.length) RideMap.draw($('#map'), dots(put)).catch(() => { const e = $('#map'); if (e) e.innerHTML = failed; });
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.call) add(d.call);
    else if ('callmap' in d) openList(true);
    else if (d.callkey) { const other = APPS.find(a => a !== d.callkey); app = !app ? other : app === d.callkey ? other : ''; openList(); }      // 消すと、もう片方だけになる
    else if (d.calldel) { const c = all().find(x => x.id === d.calldel); if (c && confirm(`${md(c.day)} ${showT(c.at)} ${c.app}の記録を削除しますか？`)) { const y = sheet.scrollTop; remove(c.id, '削除しました'); openList(); sheet.scrollTop = y; } }
  });
  document.addEventListener('change', e => {
    const d = e.target.dataset; if ('callapp' in d) app = d.callapp; else if (d.calltime) time = +d.calltime; else return;
    if (sheet.open) openList(); else { const y = scrollY; render(); scrollTo(0, y); }
  });
  /* 架空の記録。朝の京都駅はGO、昼の祇園はDiDiが多い、という形 */
  function sample() {
    let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, t = ymd(new Date()), out = [];
    const P = [['GO', 7, '下京区 東塩小路町', 34.9858, 135.7588, .5], ['GO', 9, '中京区 烏丸御池', 35.0109, 135.7596, .35], ['DiDi', 13, '東山区 祇園町南側', 35.0037, 135.7762, .45], ['DiDi', 11, '北区 金閣寺町', 35.0394, 135.7292, .25], ['GO', 14, '東山区 祇園町南側', 35.0037, 135.7762, .2], ['DiDi', 8, '下京区 東塩小路町', 34.9858, 135.7588, .2], ['GO', 12, '右京区 西院', 35.0030, 135.7317, .2], ['DiDi', 10, '西京区 嵐山元録山町', 35.0120, 135.6770, .15]];
    for (let i = 60; i >= 1; i--) { const k = addDays(t, -i), w = toDate(k).getDay(); if (w === 0 || w === 6) continue;
      P.forEach(([a, h, area, lat, lng, p], j) => { if (rnd() > p) return; const m = h * 60 + Math.floor(rnd() * 110);
        out.push({ id: `cs${i}-${j}`, day: k, at: `${p2(Math.floor(m / 60))}:${p2(m % 60)}`, app: a, area, pos: { lat: +(lat + (rnd() - .5) * .005).toFixed(5), lng: +(lng + (rnd() - .5) * .006).toFixed(5), done: true } }); }); }
    return out;
  }
  return { bar, box, mount, sample, APPS };
})();
