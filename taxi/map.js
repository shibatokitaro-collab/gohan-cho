'use strict';
/* 動線の地図。lines = [{a:{lat,lng}, b:{lat,lng}|null, color, html}]。app.js からは RideMap.draw だけを使う */
const RideMap = (() => {
  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
  let kind = null, loading = null, token = 0;
  const script = (src, sri) => new Promise((ok, ng) => { const s = document.createElement('script'); s.src = src; if (sri) { s.integrity = sri; s.crossOrigin = 'anonymous'; } s.onload = ok; s.onerror = ng; document.head.appendChild(s); });
  async function google_(key) {
    await new Promise((ok, ng) => {
      window.__mapReady = ok;
      script(`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&language=ja&region=JP&loading=async&callback=__mapReady`).catch(ng);
      setTimeout(() => ng(new Error('timeout')), 10000);
    });
    kind = 'google';
  }
  async function gsi() {
    if (!window.L) {
      const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = `${CDN}leaflet.min.css`; c.crossOrigin = 'anonymous';
      c.integrity = 'sha512-h9FcoyWjHcOcmEVkxOfTLnmZFWIH0iZhZT1H2TbOq55xssQGEJHEaIm+PgoUaZbRvQTNTluNOEfb1ZRy6D3BOw==';
      const css = new Promise((ok, ng) => { c.onload = ok; c.onerror = ng; }); document.head.appendChild(c);
      await Promise.all([css, script(`${CDN}leaflet.min.js`, 'sha512-puJW3E/qXDqYp9IfhAI54BJEaWIfloJ7JWs7OeD5i6ruC9JZL1gERT1wjtwXFlh7CjE7ZJ+/vcRZRkIYIb6p4g==')]);
    }
    kind = 'gsi';
  }
  function ready() {
    const key = (window.TAXI_CONFIG || {}).googleMapsKey;
    return loading ||= (key ? google_(key).catch(gsi) : gsi()).catch(e => { loading = null; throw e; });
  }
  /* 行きと帰りの線が重ならないよう、進行方向の左へ少しふくらませる。実際の道順ではない */
  function arc(a, b) {
    const k = Math.cos(a.lat * Math.PI / 180), dx = (b.lng - a.lng) * k, dy = b.lat - a.lat, c = { lat: (a.lat + b.lat) / 2 + dx * .16, lng: (a.lng + b.lng) / 2 - dy * .16 / k };
    return Array.from({ length: 21 }, (_, i) => { const t = i / 20, u = 1 - t; return { lat: u * u * a.lat + 2 * u * t * c.lat + t * t * b.lat, lng: u * u * a.lng + 2 * u * t * c.lng + t * t * b.lng }; });
  }
  /* ---- 道路に沿った線（Google Routes）。同じ区間は端末に座標だけ30日まで覚える（規約の上限）。Google の地図の上だけで使う ---- */
  const RK = 'taxi-routes', DAY30 = 30 * 864e5, R = Math.PI / 180;
  const metres = (a, b) => Math.hypot((b.lng - a.lng) * R * Math.cos((a.lat + b.lat) / 2 * R), (b.lat - a.lat) * R) * 6371000;
  const length = p => p.reduce((s, q, i) => i ? s + metres(p[i - 1], q) : 0, 0);
  let memo = null;
  function book() {
    if (memo) return memo;
    try { memo = JSON.parse(localStorage.getItem(RK)) || {}; } catch { memo = {}; }
    for (const k in memo) if (!(Date.now() - memo[k].t < DAY30)) delete memo[k];
    return memo;
  }
  function keep() {       // 記録の保存場所を圧迫しないよう、新しい500区間まで
    const ks = Object.keys(memo).sort((a, b) => memo[b].t - memo[a].t); for (const k of ks.slice(500)) delete memo[k];
    try { localStorage.setItem(RK, JSON.stringify(memo)); } catch { try { localStorage.removeItem(RK); } catch { /* 覚えずに続ける */ } }
  }
  /* 見た目が変わらない範囲（約8m）で点を間引く */
  function thin(p) {
    const on = new Set([0, p.length - 1]), todo = [[0, p.length - 1]];
    while (todo.length) {
      const [i, j] = todo.pop(), a = p[i], b = p[j], k = Math.cos(a.lat * R), dx = (b.lng - a.lng) * k, dy = b.lat - a.lat, d2 = dx * dx + dy * dy; let far = 0, at = 0;
      for (let n = i + 1; n < j; n++) { const x = (p[n].lng - a.lng) * k, y = p[n].lat - a.lat, t = d2 ? Math.max(0, Math.min(1, (x * dx + y * dy) / d2)) : 0, d = Math.hypot(x - t * dx, y - t * dy); if (d > far) { far = d; at = n; } }
      if (far > .00007) { on.add(at); todo.push([i, at], [at, j]); }
    }
    return p.filter((_, i) => on.has(i));
  }
  async function road(a, b) {
    const k = [a.lat, a.lng, b.lat, b.lng].join(), m = book()[k];
    if (m) return m.p.reduce((o, v, i) => (i % 2 ? o[o.length - 1].lng = v / 1e5 : o.push({ lat: v / 1e5 }), o), []);
    const { Route } = await google.maps.importLibrary('routes');
    const { routes } = await Route.computeRoutes({ origin: a, destination: b, travelMode: 'DRIVING', fields: ['path'] });
    const p = thin(routes[0].path.map(q => ({ lat: +q.lat, lng: +q.lng })));
    memo[k] = { t: Date.now(), p: p.flatMap(q => [Math.round(q.lat * 1e5), Math.round(q.lng * 1e5)]) };
    return p;
  }
  /* jobs = [{l, set}]。6本ずつ取り、届いた線から差し替える。許可がないときは残りを止める */
  async function roads(jobs, live, told) {
    const r = { ok: 0, ng: 0, m: 0 }, rest = jobs.slice(); let stop = false;
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let j; !stop && live() && (j = rest.shift());) {
        try { const p = await road(j.l.a, j.l.b); r.ok++; r.m += length(p); if (live()) j.set(p); }
        catch (e) { r.ng++; if (/DENIED|NOT_ALLOWED|RESOURCE_EXHAUSTED|OVER_/i.test(`${e && e.code} ${e && e.message}`)) stop = true; }
      }
    }));
    r.ng += rest.length; if (r.ok) keep(); if (live() && told) told(r);
  }
  /* inline = { frame, page }。frame は常に収める地点の一覧（絞り込んでも範囲が動かない）。page は画面の途中に置く地図で、1本指の操作はページの移動に残す */
  function drawGoogle(el, lines, live, told, inline) {
    const g = google.maps, box = new g.LatLngBounds(), info = new g.InfoWindow();
    const map = new g.Map(el, { center: lines[0].a, zoom: 13, gestureHandling: inline && inline.page ? 'cooperative' : 'greedy', mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
    const many = lines.length > 30;      // 多いときは線を細く薄くして、重なりの濃さで見せる
    const dot = (p, color, open) => new g.Marker({ map, position: p, icon: { path: g.SymbolPath.CIRCLE, scale: many ? 3.5 : open ? 5 : 6, fillColor: open ? '#fff' : color, fillOpacity: 1, strokeColor: open ? color : '#fff', strokeWeight: open ? (many ? 2 : 3) : 1 } });
    const jobs = [];
    for (const l of lines) {
      const show = e => { info.setContent(l.html); info.setPosition(e.latLng); info.open(map); };
      box.extend(l.a); const on = dot(l.a, l.color); on.addListener('click', show);
      if (l.r) on.setIcon({ ...on.getIcon(), scale: l.r, fillOpacity: .7 });
      if (l.no) { on.setIcon({ ...on.getIcon(), scale: 11 }); on.setLabel({ text: String(l.no), color: '#fff', fontSize: '13px', fontWeight: '700' }); on.setZIndex(500 - l.no); }
      if (!l.b) continue;
      box.extend(l.b);
      const way = new g.Polyline({ map, zIndex: 2, path: arc(l.a, l.b), strokeColor: l.color, strokeOpacity: many ? .4 : .8, strokeWeight: many ? 2 : 4, icons: many ? [] : [{ icon: { path: g.SymbolPath.FORWARD_CLOSED_ARROW, scale: 2.6, strokeColor: l.color, fillColor: l.color, fillOpacity: 1 }, offset: '55%' }] });
      way.addListener('click', show); if (l.road) jobs.push({ l, set: p => way.setPath(p) });
      dot(l.b, l.color, true).addListener('click', show);
    }
    for (const p of inline ? inline.frame : []) box.extend(p);
    map.fitBounds(box, 36);
    g.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 16) map.setZoom(16); });
    if (jobs.length) roads(jobs, live, told);
  }
  function drawGsi(el, lines, inline) {
    const map = L.map(el, inline && inline.page ? { dragging: !L.Browser.mobile, scrollWheelZoom: false } : {}), all = [], many = lines.length > 30;
    L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院</a>' }).addTo(map);
    for (const l of lines) {
      all.push(l.a);
      if (l.b) { all.push(l.b); L.polyline(arc(l.a, l.b), { color: l.color, weight: many ? 2 : 4, opacity: many ? .4 : .8 }).bindPopup(l.html).addTo(map); }
      L.circleMarker(l.a, { radius: l.r || (many ? 3.5 : 6), color: '#fff', weight: 1, fillColor: l.color, fillOpacity: l.r ? .7 : 1 }).bindPopup(l.html).addTo(map);
      if (l.b) L.circleMarker(l.b, { radius: many ? 3 : 5, color: l.color, weight: many ? 2 : 3, fillColor: '#fff', fillOpacity: 1 }).bindPopup(l.html).addTo(map);
    }
    map.fitBounds(L.latLngBounds(all.concat(inline ? inline.frame : [])), { padding: [30, 30], maxZoom: 16 });
  }
  async function draw(host, lines, told, inline) {
    const mine = ++token;
    await ready();
    if (mine !== token || !host.isConnected) return;      // 待つ間に閉じた・条件を変えた
    const el = document.createElement('div'); el.className = 'mapcanvas'; host.replaceChildren(el);
    if (kind === 'google') {
      // 鍵が使えないと分かったら、国土地理院の地図に描き直す
      window.gm_authFailure = () => { loading = gsi(); draw(host, lines, told, inline); };
      drawGoogle(el, lines, () => mine === token && host.isConnected, told, inline);
    } else drawGsi(el, lines, inline);
  }
  return { draw };
})();
