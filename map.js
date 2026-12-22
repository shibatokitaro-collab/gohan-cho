/* おみせ帖：地図の部品
   config.js に googleMapsKey があれば Google マップ、なければ（または読み込みに失敗したら）OpenStreetMap で表示する。
   app.js からはどちらでも同じ書き方で使えるようにしてある。 */
'use strict';

const MapKit = (() => {
  const cfg = window.GOHAN_CONFIG || {};
  let kind = 'leaflet';

  /* ---------- 読み込み ---------- */
  const loadScript = (src) => new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
  const ready = (async () => {
    if (!cfg.googleMapsKey) return kind;
    try {
      await new Promise((res, rej) => {
        window.__gmReady = res;
        window.gm_authFailure = () => rej(new Error('Google Maps のキーが使えません'));
        loadScript('https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(cfg.googleMapsKey)
          + '&v=weekly&language=ja&region=JP&libraries=marker&loading=async&callback=__gmReady').catch(rej);
        setTimeout(() => rej(new Error('Google Maps の読み込みが時間切れ')), 10000);
      });
      await loadScript('https://unpkg.com/@googlemaps/markerclusterer@2.5.3/dist/index.min.js');
      kind = 'google';
    } catch (e) {
      console.warn('Google マップを使えないので OpenStreetMap で表示します', e);
      kind = 'leaflet';
    }
    return kind;
  })();

  const ll = (c) => (Array.isArray(c) ? { lat: c[0], lng: c[1] } : { lat: c.lat, lng: c.lng });
  const htmlEl = (html, cls) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

  /* ---------- Google マップ ---------- */
  function googleMap(el, o) {
    const g = google.maps;
    const map = new g.Map(el, {
      center: ll(o.center), zoom: o.zoom || 14,
      mapId: cfg.googleMapId || 'DEMO_MAP_ID',
      disableDefaultUI: true, clickableIcons: false, gestureHandling: 'greedy', keyboardShortcuts: false,
    });
    const own = []; // この地図に置いたもの（remove で片付ける）
    let cluster = null; let meMk = null;

    const marker = (pos, content, opt = {}) => {
      const m = new g.marker.AdvancedMarkerElement({ map, position: ll(pos), content, zIndex: opt.z ?? null, title: opt.title || '', gmpClickable: !!opt.onClick });
      if (opt.onClick) m.addEventListener('gmp-click', opt.onClick);
      return m;
    };
    const api = {
      kind: 'google',
      setView(c, z) { map.setCenter(ll(c)); if (z != null) map.setZoom(z); },
      getCenter() { const c = map.getCenter(); return { lat: c.lat(), lng: c.lng() }; },
      getZoom() { return map.getZoom(); },
      getBounds() { const b = map.getBounds(); if (!b) return null; const ne = b.getNorthEast(), sw = b.getSouthWest(); return { n: ne.lat(), e: ne.lng(), s: sw.lat(), w: sw.lng() }; },
      fit(points, opt = {}) {
        if (!points.length) return;
        if (points.length === 1) { api.setView(points[0], opt.maxZoom || 15); return; }
        const b = new g.LatLngBounds(); points.forEach((p) => b.extend(ll(p)));
        map.fitBounds(b, opt.padding ?? 40);
        if (opt.maxZoom) g.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > opt.maxZoom) map.setZoom(opt.maxZoom); });
      },
      fitCircle(c, r, pad = 8) {
        const circle = new g.Circle({ center: ll(c), radius: r });
        map.fitBounds(circle.getBounds(), pad);
      },
      pin(pos, html, opt = {}) {
        const m = marker(pos, htmlEl(html, 'gpin'), opt); own.push(m);
        return { move(p) { m.position = ll(p); }, setHtml(h) { m.content = htmlEl(h, 'gpin'); }, remove() { m.map = null; } };
      },
      circle(c, r) {
        own.push(new g.Circle({ map, center: ll(c), radius: r, strokeColor: '#E8466A', strokeWeight: 1.5, strokeOpacity: 0.9, fillColor: '#E8466A', fillOpacity: 0.05, clickable: false }));
      },
      me(c) {
        if (meMk) meMk.position = ll(c);
        else { meMk = marker(c, htmlEl('<div class="me-dot"></div>', 'gme'), { z: 9999 }); own.push(meMk); }
      },
      setPins(list) {
        const ms = list.map((x) => {
          const m = new g.marker.AdvancedMarkerElement({ position: ll(x), content: htmlEl(x.html, 'gpin'), title: x.title || '', gmpClickable: true });
          m.status = x.status;
          m.addEventListener('gmp-click', x.onClick);
          return m;
        });
        if (!cluster) {
          cluster = new markerClusterer.MarkerClusterer({
            map,
            algorithmOptions: { radius: 60, maxZoom: 16 },
            // まとまりを押したら その範囲へ寄る（寄りすぎない）
            onClusterClick: (_e, c) => {
              map.fitBounds(c.bounds, 60);
              g.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > 18) map.setZoom(18); });
            },
            renderer: { render: ({ count, position, markers }) => new g.marker.AdvancedMarkerElement({ position, content: htmlEl(clusterHtml(markers.filter((m) => m.status === 'went').length, count), 'gclu'), zIndex: 1000 + count }) },
          });
        }
        cluster.clearMarkers(); cluster.addMarkers(ms);
      },
      onClick(cb) { map.addListener('click', (e) => cb(e.latLng.lat(), e.latLng.lng())); },
      resize() { /* Google マップは自動で大きさを合わせる */ },
      remove() { own.forEach((x) => { x.map = null; if (x.setMap) x.setMap(null); }); if (cluster) cluster.clearMarkers(); el.innerHTML = ''; },
    };
    return api;
  }

  /* ---------- OpenStreetMap（予備） ---------- */
  function leafletMap(el, o) {
    const map = L.map(el, { zoomControl: false, attributionControl: !!o.credit }).setView(ll(o.center), o.zoom || 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      maxNativeZoom: 19, maxZoom: 20,
    }).addTo(map);
    let cluster = null; let meMk = null;
    const icon = (html) => L.divIcon({ html, className: 'pin-wrap', iconSize: [38, 38], iconAnchor: [19, 46] });
    const api = {
      kind: 'leaflet',
      setView(c, z) { map.setView(ll(c), z ?? map.getZoom()); },
      getCenter() { const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; },
      getZoom() { return map.getZoom(); },
      getBounds() { const b = map.getBounds(); return { n: b.getNorth(), e: b.getEast(), s: b.getSouth(), w: b.getWest() }; },
      fit(points, opt = {}) {
        if (!points.length) return;
        if (points.length === 1) { map.setView(ll(points[0]), opt.maxZoom || 15); return; }
        map.fitBounds(L.latLngBounds(points.map((p) => { const q = ll(p); return [q.lat, q.lng]; })), { padding: [opt.padding ?? 40, opt.padding ?? 40], maxZoom: opt.maxZoom });
      },
      fitCircle(c, r, pad = 8) { map.fitBounds(L.latLng(ll(c)).toBounds(r * 2), { padding: [pad, pad] }); },
      pin(pos, html, opt = {}) {
        const m = L.marker(ll(pos), { icon: icon(html), title: opt.title || '', zIndexOffset: opt.z || 0 }).addTo(map);
        if (opt.onClick) m.on('click', opt.onClick);
        return { move(p) { m.setLatLng(ll(p)); }, setHtml(h) { m.setIcon(icon(h)); }, remove() { m.remove(); } };
      },
      circle(c, r) { L.circle(ll(c), { radius: r, color: '#E8466A', weight: 1.5, fillOpacity: 0.05, interactive: false }).addTo(map); },
      me(c) {
        if (meMk) meMk.setLatLng(ll(c));
        else meMk = L.marker(ll(c), { icon: L.divIcon({ html: '<div class="me-dot"></div>', className: 'pin-wrap', iconSize: [18, 18] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
      },
      setPins(list) {
        if (!cluster) {
          cluster = L.markerClusterGroup({
            showCoverageOnHover: false, maxClusterRadius: 44,
            iconCreateFunction(c) {
              const ms = c.getAllChildMarkers();
              return L.divIcon({ html: clusterHtml(ms.filter((m) => m.options.status === 'went').length, ms.length), className: 'pin-wrap', iconSize: [44, 44] });
            },
          });
          map.addLayer(cluster);
        }
        cluster.clearLayers();
        list.forEach((x) => {
          const m = L.marker(ll(x), { icon: icon(x.html), status: x.status, title: x.title || '' });
          m.on('click', x.onClick); cluster.addLayer(m);
        });
      },
      onClick(cb) { map.on('click', (e) => cb(e.latlng.lat, e.latlng.lng)); },
      resize() { map.invalidateSize(); },
      remove() { map.remove(); },
    };
    setTimeout(() => map.invalidateSize(), 250);
    return api;
  }

  function clusterHtml(went, n) {
    const deg = Math.round((went / n) * 360);
    const bg = went && went < n ? `conic-gradient(var(--coral) 0 ${deg}deg, var(--honey) 0)` : went ? 'var(--coral)' : 'var(--honey)';
    return `<div class="cluster" style="background:${bg}">${n}</div>`;
  }

  // 地図を出せないとき（圏外など）の空の地図。ほかの画面がそのまま動くように 同じ形にしておく
  function stubMap(el, o = {}) {
    if (el) el.innerHTML = '<p class="map-off">地図は電波があるときに出ます</p>';
    const c = ll(o.center || [35.6749, 139.7628]), no = () => {};
    return { kind: 'none', setView: no, getCenter: () => c, getZoom: () => o.zoom || 14, getBounds: () => null, fit: no, fitCircle: no,
      pin: () => ({ move: no, setHtml: no, remove: no }), circle: no, me: no, setPins: no, onClick: no, resize: no, remove() { if (el) el.innerHTML = ''; } };
  }

  return {
    ready,
    stub: stubMap,
    get kind() { return kind; },
    create(el, o) { return kind === 'google' ? googleMap(el, o) : window.L ? leafletMap(el, o) : stubMap(el, o); },
  };
})();
