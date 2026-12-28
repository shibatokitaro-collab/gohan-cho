/* 操作・画面・名所めぐり */
{
  const T = THREE, $ = (s) => document.querySelector(s), body = document.body;
  const touch = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const low = touch || (navigator.hardwareConcurrency || 8) <= 4;
  if (touch) body.classList.add('touch');
  $('#how').textContent = touch ? '左の丸で進む、画面をなぞって見まわす。右上の丸い地図から、名所へひとっ飛びもできます。' : 'WASDか矢印キーで進む、ドラッグで見まわす（クリックでマウス固定、Escで解除）。Shiftで走る、Fで飛ぶ、Mで地図。';

  // [名前, x, z, 建物データの名前, ひとこと]
  const SPOTS = [
    ['東京駅 丸の内駅舎', 52, -31, '東京駅丸の内駅舎', '1914年開業、辰野金吾の設計。戦災で失われた3階とドームは、2012年に元の姿へ復原されました。'],
    ['行幸通り', -108, -78, '', '東京駅と皇居をまっすぐ結ぶ通り。振り返ると、駅舎がいちばん美しく見えます。'],
    ['丸の内仲通り', -196, 95, '', '並木と石畳の通り。平日の昼と休日は、歩行者のための道になります。'],
    ['KITTE（旧東京中央郵便局）', 14, 104, 'JPタワー', '1931年に建った郵便局の白い外壁を残し、背後にJPタワーを建てました。'],
    ['三菱一号館', -178, 306, '三菱一号館', '1894年に建った丸の内最初のオフィスビルを、2009年に同じ場所へ復元。いまは美術館です。'],
    ['明治生命館', -345, 236, '明治生命館', '1934年竣工。昭和の建物として初めて、国の重要文化財に指定されました。'],
    ['和田倉噴水公園', -372, -203, '', '1961年、当時の皇太子ご夫妻のご成婚を記念してつくられた噴水です。'],
    ['皇居 大手門', -396, -548, '大手門', '江戸城の正門だった場所。ここから先は皇居東御苑です。'],
    ['東京国際フォーラム', -98, 478, 'ガラス棟', '1997年開館、ラファエル・ヴィニオリの設計。舟のかたちをした大きなガラスの棟が目印です。'],
    ['日本銀行 本店', 535, -575, '日本銀行', '石造りの本館は1896年竣工。東京駅と同じ、辰野金吾の設計です。'],
  ].map(([name, x, z, bld, text]) => ({ name, x, z, bld, text }));

  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('machi-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('machi-' + k, JSON.stringify(v)); } catch { /* 残せない環境 */ } } };
  const got = new Set(store.get('got', []));
  const fail = (t) => { const b = $('#start'); b.textContent = t; b.disabled = true; };
  const step = (label, k) => { $('#start').textContent = label; $('#bar i').style.width = k * 100 + '%'; return new Promise((r) => setTimeout(r, 0)); };

  async function load() {
    const r = await fetch('city.json'); if (!r.ok) throw new Error('city.json ' + r.status);
    const rd = r.body.getReader(), dec = new TextDecoder(); let s = '', n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; s += dec.decode(value, { stream: true }); $('#bar i').style.width = Math.min(30, n / 21500) + '%'; $('#start').textContent = `地図を読みこんでいます ${Math.round(n / 1024)}KB`; }
    return JSON.parse(s + dec.decode());
  }

  async function boot() {
    let gl; try { gl = new T.WebGLRenderer({ canvas: $('#view'), antialias: true, powerPreference: 'high-performance' }); } catch { return fail('この端末では3Dを表示できません'); }
    let ratio = Math.min(devicePixelRatio || 1, low ? 1.5 : 2);
    gl.setPixelRatio(ratio); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false; gl.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(68, 1, .25, 5000); cam.rotation.order = 'YXZ';
    const W = await World.build(await load(), scene, low, step), sky = Life.sky(scene, gl, W, low), life = Life.create(scene, W, low);
    const fit = () => { const w = innerWidth, h = innerHeight; gl.setPixelRatio(ratio); gl.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 78 : 66; cam.updateProjectionMatrix(); }; addEventListener('resize', fit); fit();

    const P = { x: -34, z: -52, y: 0, vy: 0, yaw: -1.35, pitch: .06, fly: false }, EYE = 1.65;
    const ground = (x, z) => { const v = W.at(x, z); return v >= 10 ? v - 10 : v === 2 ? -2.4 : v === 0 ? 0 : .15; };
    const open = (x, z) => { for (let i = 0; i < 9; i++) { const q = i === 8 ? 0 : 5; if (W.at(x + Math.cos(i * .785) * q, z + Math.sin(i * .785) * q) > 1) return false; } return true; };
    for (const s of SPOTS) { let k = 0; const x0 = s.x, z0 = s.z; while (!open(s.x, s.z) && k < 3000) { const a = k * 2.4, r = Math.sqrt(++k) * 1.2; s.x = x0 + Math.cos(a) * r; s.z = z0 + Math.sin(a) * r; } }

    /* ---- 時間と動きかた ---- */
    let hour = 17.1, target = hour;
    const setTime = (h, now) => { target = h; if (now || calm) { hour = h; sky.set(h); } document.querySelectorAll('#times button').forEach((b) => b.classList.toggle('on', +b.dataset.t === h)); };
    const setMode = (m) => { P.fly = m === 'fly'; P.vy = 0; if (P.fly && P.y < 25) P.lift = 38; body.classList.toggle('fly', P.fly); document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.m === m)); };
    $('#times').addEventListener('click', (e) => e.target.dataset.t && setTime(+e.target.dataset.t));
    $('#modes').addEventListener('click', (e) => e.target.dataset.m && setMode(e.target.dataset.m));
    setTime(17.35, true); setMode('walk');

    /* ---- 入力 ---- */
    const K = new Set(), mv = { x: 0, y: 0 }, view = $('#view'); let lift = 0, drag = null, moved = 0, playing = false;
    const turn = (dx, dy, k) => { P.yaw -= dx * k; P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - dy * k)); };
    addEventListener('keydown', (e) => {
      if (!playing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyM') { $('#map').open ? $('#map').close() : openMap(); return; }
      if ($('#map').open) return;
      if (e.code === 'KeyF') setMode(P.fly ? 'walk' : 'fly');
      if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!P.fly && P.vy === 0) P.vy = 4.6; }
      if (e.code.startsWith('Arrow')) e.preventDefault(); K.add(e.code);
    });
    addEventListener('keyup', (e) => K.delete(e.code)); addEventListener('blur', () => K.clear());
    view.addEventListener('pointerdown', (e) => { if (drag || !playing) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; moved = 0; view.setPointerCapture(e.pointerId); document.activeElement?.blur?.(); });
    view.addEventListener('pointermove', (e) => { if (document.pointerLockElement === view) return turn(e.movementX, e.movementY, .0022); if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy); turn(dx, dy, touch ? .006 : .0042); drag.x = e.clientX; drag.y = e.clientY; });
    const up = (e) => { if (!drag || drag.id !== e.pointerId) return; drag = null; if (e.type === 'pointerup' && e.pointerType === 'mouse' && moved < 5) { if (document.pointerLockElement) document.exitPointerLock(); else try { view.requestPointerLock()?.catch?.(() => {}); } catch { /* 固定できない環境 */ } } };
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    view.addEventListener('wheel', (e) => { if (P.fly) P.lift = (P.lift || 0) - Math.sign(e.deltaY) * 8; }, { passive: true });
    const st = $('#stick'), kn = $('#stick i'); let sid = null;
    const sm = (e) => { const b = st.getBoundingClientRect(); let x = (e.clientX - b.left - b.width / 2) / 48, y = (e.clientY - b.top - b.height / 2) / 48; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } mv.x = x; mv.y = y; kn.style.transform = `translate(${x * 36}px,${y * 36}px)`; };
    st.addEventListener('pointerdown', (e) => { sid = e.pointerId; st.setPointerCapture(sid); sm(e); }); st.addEventListener('pointermove', (e) => e.pointerId === sid && sm(e));
    const se = () => { sid = null; mv.x = mv.y = 0; kn.style.transform = ''; }; st.addEventListener('pointerup', se); st.addEventListener('pointercancel', se);
    $('#lift').addEventListener('pointerdown', (e) => { lift = +e.target.dataset.d || 0; }); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { lift = 0; });

    /* ---- 歩く・飛ぶ ---- */
    function move(dt) {
      let f = -mv.y, s = mv.x; if (K.has('KeyW') || K.has('ArrowUp')) f++; if (K.has('KeyS') || K.has('ArrowDown')) f--; if (K.has('KeyD') || K.has('ArrowRight')) s++; if (K.has('KeyA') || K.has('ArrowLeft')) s--;
      const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const run = K.has('ShiftLeft') || K.has('ShiftRight') || (touch && l > .95);
      const v = P.fly ? (run ? 75 : 30) : run ? 9 : 4, sn = Math.sin(P.yaw), cs = Math.cos(P.yaw); P.go = l * v;
      const dx = (-sn * f + cs * s) * v * dt, dz = (-cs * f - sn * s) * v * dt, r = P.fly ? 1.5 : .4, up = P.fly ? 0 : .5;
      const free = (x, z) => { for (let i = 0; i < 9; i++) { const a = i * .785, q = i === 8 ? 0 : r, vv = W.at(x + Math.cos(a) * q, z + Math.sin(a) * q); if (vv === 255) return false; if (vv === 2 && !P.fly && P.y < 3) return false; if (vv > 2 && Math.max(0, vv - 10) + (P.fly ? 1 : 0) > P.y + up) return false; } return true; };
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .4)); for (let i = 0; i < n; i++) { if (free(P.x + dx / n, P.z)) P.x += dx / n; if (free(P.x, P.z + dz / n)) P.z += dz / n; }
      const g = ground(P.x, P.z);
      if (P.fly) {
        let d = lift + (K.has('KeyE') || K.has('Space')) - (K.has('KeyQ') || K.has('KeyC')); d *= (run ? 40 : 18) * dt; if (P.lift) { const q = P.lift * Math.min(1, dt * 3); P.lift -= q; if (Math.abs(P.lift) < .1) P.lift = 0; d += q; }
        P.y = Math.min(420, Math.max(g + 1, P.y + d + Math.sin(P.pitch) * f * v * dt * .8));
      } else { if (P.y > g + .02 || P.vy > 0) { P.vy -= 14 * dt; P.y += P.vy * dt; } if (P.y <= g) { P.y += (g - P.y) * Math.min(1, dt * 14); if (g - P.y < .02) P.y = g; P.vy = 0; } }
    }

    /* ---- 名所 ---- */
    let toastT = 0; const toast = (a, b) => { const t = $('#toast'); t.replaceChildren(Object.assign(document.createElement('b'), { textContent: a }), b); t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 9000); };
    const count = () => { $('#count').textContent = got.size; }; count();
    for (const s of SPOTS) { s.tag = document.createElement('span'); s.tag.append(s.name, s.d = document.createElement('small')); $('#tags').append(s.tag); s.tag.style.display = 'none'; }
    const v3 = new T.Vector3();
    function tags() {
      const near = SPOTS.map((s) => [Math.hypot(s.x - P.x, s.z - P.z), s]).sort((a, b) => a[0] - b[0]), used = []; let n = 0;
      for (const [d, s] of near) {
        v3.set(s.x, 7 + d * .03, s.z).project(cam); const w = innerWidth, x = (v3.x + 1) / 2 * w, y = (1 - v3.y) / 2 * innerHeight;
        const hw = s.name.length * 7.5 + 44, ok = v3.z < 1 && d > 22 && d < 900 && x > hw && x < w - hw && y > 90 && y < innerHeight - 110 && n < 3 && !used.some(([a, b]) => Math.abs(a - x) < 230 && Math.abs(b - y) < 40);
        s.tag.style.display = ok ? '' : 'none'; if (!ok) continue; n++; used.push([x, y]); s.d.textContent = `${Math.round(d / 10) * 10}m`; s.tag.className = got.has(s.name) ? 'got' : ''; s.tag.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
      }
      const s = near[0][1]; if (near[0][0] < 26 && P.y < 30 && !got.has(s.name)) { got.add(s.name); store.set('got', [...got]); count(); toast(s.name, s.text + (got.size === SPOTS.length ? ' これで10か所すべてめぐりました。' : '')); }
    }
    let lookN = null;
    function look() {
      const d = cam.getWorldDirection(v3); let hit = null; for (let s = 4; s < 420; s += s < 60 ? 1.5 : 4) { const x = cam.position.x + d.x * s, y = cam.position.y + d.y * s, z = cam.position.z + d.z * s, v = W.at(x, z); if (y < 0 || v === 255 || y > 260) break; if (v >= 10 && y < v - 10) { hit = W.nameAt(x, z, y); break; } }
      const n = hit && hit.name ? hit.name : null; if (n === lookN) return; lookN = n; const e = $('#look'); e.classList.toggle('on', !!n); if (n) { const { h, est } = W.topOf(n), sm = document.createElement('small'); sm.textContent = est ? '高さは推定' : `高さ 約${Math.round(h)}m`; e.replaceChildren(n, sm); }
    }

    /* ---- 地図 ---- */
    const mini = $('#mini canvas').getContext('2d'), [X0, Z0, X1] = W.city.area, S = W.PX;
    const arrow = (g, x, y, a, k) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -13 * k); g.lineTo(9 * k, 10 * k); g.lineTo(0, 5 * k); g.lineTo(-9 * k, 10 * k); g.closePath(); g.fillStyle = '#2a1d19'; g.fill(); g.lineWidth = 3 * k; g.strokeStyle = '#f6f1ea'; g.stroke(); g.restore(); };
    const dot = (g, x, y, r, s) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = got.has(s.name) ? '#8f3a2c' : '#f6f1ea'; g.fill(); g.lineWidth = r * .45; g.strokeStyle = got.has(s.name) ? '#f6f1ea' : '#8f3a2c'; g.stroke(); };
    function drawMini() { const g = mini, z = P.fly ? .55 : 1.05; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e6dccb'; g.fillRect(0, 0, 264, 264); g.translate(132, 132); g.rotate(P.yaw); g.scale(z, z); g.translate(-(P.x - X0) * S, -(P.z - Z0) * S); g.drawImage(W.plan, 0, 0); for (const s of SPOTS) dot(g, (s.x - X0) * S, (s.z - Z0) * S, 9 / z, s); g.setTransform(1, 0, 0, 1, 0, 0); arrow(g, 132, 132, 0, 1.5); }
    const list = $('#spots'); SPOTS.forEach((s, i) => { const li = document.createElement('li'), b = document.createElement('button'); b.append(`${i + 1}　${s.name}`, s.st = document.createElement('small')); b.onclick = () => go(s); li.append(b); list.append(li); });
    function openMap() {
      const c = $('#plan'), g = c.getContext('2d'), k = c.width / (X1 - X0); g.drawImage(W.plan, 0, 0, c.width, c.height);
      const F = '"Zen Kaku Gothic New",sans-serif', small = innerWidth < 640, r = small ? 30 : 17; g.textAlign = 'center'; g.lineJoin = 'round';
      for (const s of SPOTS) { const x = (s.x - X0) * k, y = (s.z - Z0) * k; dot(g, x, y, r, s); g.font = `900 ${r * 1.2}px ${F}`; g.fillStyle = got.has(s.name) ? '#f6f1ea' : '#8f3a2c'; g.fillText(SPOTS.indexOf(s) + 1, x, y + r * .43); if (!small) { const n = s.name.replace(/（.*/, ''); g.font = `700 20px ${F}`; g.lineWidth = 6; g.strokeStyle = '#f6f1ea'; g.strokeText(n, x, y - 27); g.fillStyle = '#2a1d19'; g.fillText(n, x, y - 27); } s.st.textContent = got.has(s.name) ? '訪問済み' : 'ここへ行く'; s.st.parentNode.classList.toggle('got', got.has(s.name)); }
      arrow(g, (P.x - X0) * k, (P.z - Z0) * k, -P.yaw, 1.5); if (document.pointerLockElement) document.exitPointerLock(); K.clear(); $('#map').showModal();
    }
    const land = (x, z) => { P.x = x; P.z = z; P.vy = 0; P.lift = 0; P.y = ground(x, z) + (P.fly ? 38 : 0); sky.follow(P, P.fly); };
    function go(s) { // 少し離れて、建物のほうを向いて立つ
      const b = W.named.filter((n) => n.name === s.bld && s.bld); land(s.x, s.z);
      if (b.length) { const t = b.reduce((m, n) => (n.h > m.h ? n : m)), cx = b.reduce((q, n) => q + (n.b[0] + n.b[2]) / 2, 0) / b.length, cz = b.reduce((q, n) => q + (n.b[1] + n.b[3]) / 2, 0) / b.length; P.yaw = Math.atan2(-(cx - s.x), -(cz - s.z)); P.pitch = P.fly ? -.15 : t.h > 60 ? .3 : .12; } else { const q = s.name === '行幸通り' ? [96, -20] : s.name === '和田倉噴水公園' ? [-388, -218] : [-170, 200]; P.yaw = Math.atan2(-(q[0] - s.x), -(q[1] - s.z)); P.pitch = .06; }
      $('#map').close();
    }
    $('#plan').addEventListener('click', (e) => { const c = e.target.getBoundingClientRect(); let x = X0 + (e.clientX - c.left) / c.width * (X1 - X0), z = Z0 + (e.clientY - c.top) / c.width * (X1 - X0); for (let k = 0; k < 900 && W.at(x, z) > 1; k++) { const a = k * 2.4, r = Math.sqrt(k) * 1.5, u = x + Math.cos(a) * r, w = z + Math.sin(a) * r; if (W.at(u, w) <= 1) { x = u; z = w; } } land(x, z); $('#map').close(); });
    $('#mini').onclick = $('#stamps').onclick = openMap; $('#close').onclick = () => $('#map').close(); $('#map').addEventListener('click', (e) => e.target === $('#map') && $('#map').close());

    /* ---- まいフレーム ---- */
    let last = performance.now(), fr = 0, acc = 0, cnt = 0, bob = 0, orbit = 0;
    function frame(now) {
      const raw = (now - last) / 1000, dt = Math.min(.06, raw); last = now; fr++;
      if (Math.abs(target - hour) > .01) { hour += (target - hour) * Math.min(1, dt * 1.6); if (Math.abs(target - hour) < .02) hour = target; sky.set(hour); }
      if (playing) {
        if (!$('#map').open) move(dt); bob += P.go * dt * 1.5; cam.position.set(P.x, P.y + EYE + (P.fly || calm ? 0 : Math.sin(bob) * .025 * Math.min(1, P.go / 4)), P.z); cam.rotation.set(P.pitch, P.yaw, 0);
      } else { if (!calm) orbit += dt * .03; const a = Math.sin(orbit) * .5; cam.position.set(-105 + Math.sin(a) * 30, 34, -78 + Math.sin(a) * 120); const wide = innerWidth > 900; cam.lookAt(wide ? 60 : 85, wide ? -16 : -48, wide ? 12 : -22); }
      life.step(dt, cam.position); sky.follow(cam.position, cam.position.y > 25);
      if (fr % (low ? 3 : 2) === 0) gl.shadowMap.needsUpdate = true;
      if (fr % 20 === 1) for (const t of W.lodTrees) { const d = Math.hypot(t.c.x - cam.position.x, t.c.z - cam.position.z) - t.r; t.hi.visible = d < (low ? 60 : 170); t.lo.visible = !t.hi.visible; }
      if (playing) { if (fr % 2 === 0) tags(); if (fr % 12 === 0) look(); if (fr % 3 === 0) drawMini(); if (fr % 240 === 0) store.set('at', [P.x, P.z, P.yaw]); }
      gl.render(scene, cam);
      if (raw < .5) { acc += raw; if (++cnt === 50) { const f = cnt / acc; if (f < 30 && ratio > .7) { ratio = Math.max(.7, ratio * .82); fit(); } acc = cnt = 0; } }
      requestAnimationFrame(frame);
    }
    await step('歩きはじめる', 1); $('#bar').style.visibility = 'hidden'; const b = $('#start'); b.disabled = false;
    b.onclick = () => { body.classList.remove('intro'); playing = true; b.blur(); sky.follow(P, false); };
    const at = store.get('at', null); if (at && W.at(at[0], at[1]) <= 1) [P.x, P.z, P.yaw] = at; land(P.x, P.z);
    window.machi = { P, W, life, setTime, setMode, go: (i) => go(SPOTS[i]), openMap, SPOTS, info: gl.info };
    requestAnimationFrame(frame);
  }
  boot().catch((e) => { console.error(e); fail('読みこめませんでした。ページをひらき直してください'); });
}
