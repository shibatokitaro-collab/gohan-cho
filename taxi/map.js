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
  function drawGoogle(el, lines) {
    const g = google.maps, box = new g.LatLngBounds(), info = new g.InfoWindow();
    const map = new g.Map(el, { center: lines[0].a, zoom: 13, gestureHandling: 'greedy', mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
    const many = lines.length > 30;      // 多いときは線を細く薄くして、重なりの濃さで見せる
    const dot = (p, color, open) => new g.Marker({ map, position: p, icon: { path: g.SymbolPath.CIRCLE, scale: many ? 3.5 : open ? 5 : 6, fillColor: open ? '#fff' : color, fillOpacity: 1, strokeColor: open ? color : '#fff', strokeWeight: open ? (many ? 2 : 3) : 1 } });
    for (const l of lines) {
      const show = e => { info.setContent(l.html); info.setPosition(e.latLng); info.open(map); };
      box.extend(l.a); dot(l.a, l.color).addListener('click', show);
      if (!l.b) continue;
      box.extend(l.b);
      new g.Polyline({ map, path: arc(l.a, l.b), strokeColor: l.color, strokeOpacity: many ? .4 : .8, strokeWeight: many ? 2 : 4, icons: many ? [] : [{ icon: { path: g.SymbolPath.FORWARD_CLOSED_ARROW, scale: 2.6, strokeColor: l.color, fillColor: l.color, fillOpacity: 1 }, offset: '55%' }] }).addListener('click', show);
      dot(l.b, l.color, true).addListener('click', show);
    }
    map.fitBounds(box, 36);
    g.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 16) map.setZoom(16); });
  }
  function drawGsi(el, lines) {
    const map = L.map(el), all = [], many = lines.length > 30;
    L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院</a>' }).addTo(map);
    for (const l of lines) {
      all.push(l.a);
      if (l.b) { all.push(l.b); L.polyline(arc(l.a, l.b), { color: l.color, weight: many ? 2 : 4, opacity: many ? .4 : .8 }).bindPopup(l.html).addTo(map); }
      L.circleMarker(l.a, { radius: many ? 3.5 : 6, color: '#fff', weight: 1, fillColor: l.color, fillOpacity: 1 }).bindPopup(l.html).addTo(map);
      if (l.b) L.circleMarker(l.b, { radius: many ? 3 : 5, color: l.color, weight: many ? 2 : 3, fillColor: '#fff', fillOpacity: 1 }).bindPopup(l.html).addTo(map);
    }
    map.fitBounds(L.latLngBounds(all), { padding: [30, 30], maxZoom: 16 });
  }
  async function draw(host, lines) {
    const mine = ++token;
    await ready();
    if (mine !== token || !host.isConnected) return;      // 待つ間に閉じた・条件を変えた
    const el = document.createElement('div'); el.className = 'mapcanvas'; host.replaceChildren(el);
    if (kind === 'google') {
      // 鍵が使えないと分かったら、国土地理院の地図に描き直す
      window.gm_authFailure = () => { loading = gsi(); draw(host, lines); };
      drawGoogle(el, lines);
    } else drawGsi(el, lines);
  }
  return { draw };
})();
