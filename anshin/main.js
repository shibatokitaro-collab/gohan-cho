/* 見せ方：場面の案内、施設カード、歩ける範囲、カメラ、人と車の動き */
{
  const T = THREE, $ = (s) => document.querySelector(s), body = document.body;
  const touch = matchMedia('(pointer:coarse)').matches, calm = matchMedia('(prefers-reduced-motion:reduce)').matches, low = touch || (navigator.hardwareConcurrency || 8) <= 4;
  if (touch) body.classList.add('touch');
  const el = (t, o = {}, ...k) => { const e = Object.assign(document.createElement(t), o); e.append(...k); return e; };

  function boot() {
    const view = $('#view'), stage = $('#stage'); let gl; try { gl = new T.WebGLRenderer({ canvas: view, antialias: true }); } catch { $('#load').textContent = 'この端末では3Dを表示できません'; return; }
    let ratio = Math.min(devicePixelRatio || 1, low ? 1.5 : 2); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false; gl.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .4, 7000); cam.rotation.order = 'YXZ';
    const W = Town.build(scene, low), sky = Sky.sky(scene, gl, W, low), R = Kit.rnd(9); scene.fog.density = .00022;
    let vw = 1, vh = 1; const fit = () => { vw = view.clientWidth; vh = view.clientHeight; gl.setPixelRatio(ratio); gl.setSize(vw, vh, false); cam.aspect = vw / vh; cam.updateProjectionMatrix(); }; new ResizeObserver(fit).observe(view); fit();

    /* ---- 家と道のり ---- */
    const near = (x, z) => W.houses.reduce((a, h) => (Math.hypot(h.x - x, h.z - z) < Math.hypot(a.x - x, a.z - z) ? h : a));
    let home = near(...W.pos(4.4, 3.4)), moved = false;
    const folkHome = PEOPLE.map((p) => (p.home === 'home' ? null : typeof p.home === 'string' ? p.home : near(...W.pos(...p.home)))), homeOf = (i) => { const h = folkHome[i]; return h === null ? home : typeof h === 'string' ? homeOf(PEOPLE.findIndex((p) => p.id === h)) : h; };
    const spot = (k) => W.extra[k] || (k === 'home' ? home : W.places[k]), nameOf = (k) => (k === 'home' ? (moved ? 'えらんだ家' : HOME.name) : k === 'station' ? '駅' : PLACES[k].name);
    const mins = (l) => Math.max(1, Math.ceil(l / WALK)), metres = (l) => Math.round(l / 10) * 10;
    const strip = (order, op) => { const m = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order * 6, fog: false, toneMapped: false }), o = new T.Mesh(new T.BufferGeometry(), m); o.renderOrder = order; o.frustumCulled = false; scene.add(o); return o; };
    const isoM = strip(7, .72); isoM.visible = false; const lineM = strip(9, 1), fill = (m, b) => { m.geometry.dispose(); m.geometry = b.mesh(null).geometry; };
    const COL = ['#f08a00', '#ffc33d', '#fff0b0'].map(Kit.rgb), WAYS = { out: ['#2468c8', '出かける道'], visit: ['#0f8a55', '家に来てくれる道'], back: ['#2468c8', '家へ帰る道'], sos: ['#d2402a', '救急車の道'], link: ['#e06a00', '相談・連絡'] };
    function reach() { // 道のりで測った、歩ける範囲
      const b = new Kit.Buf(), { D } = W.dist(home); let k = 0;
      for (const e of W.edges) { const n = Math.ceil(e.len / 6); for (let i = 0; i < n; i++) { const s0 = e.len * i / n, s1 = e.len * (i + 1) / n, s = (s0 + s1) / 2; let d = Math.min(D[e.a] + s, D[e.b] + e.len - s); if (e === home.e) d = Math.min(d, Math.abs(s - home.s)); const c = d <= WALK * 5 ? 0 : d <= WALK * 10 ? 1 : d <= WALK * 15 ? 2 : -1; if (c < 0) continue; const p = W.on(e, s0), q = W.on(e, s1); Kit.ribbon(b, [[p.x, p.z], [q.x, q.z]], e.w * .82, .14 + (k++ % 2) * .001, COL[c], [0, 0, 0, 0]); } } fill(isoM, b);
    }

    /* ---- 動くもの ---- */
    const mover = {}; for (const [k, name] of [['car', 'kei'], ['van', 'care'], ['ambulance', 'ambulance']]) { const m = Cars.one(name); m.visible = false; scene.add(m); mover[k] = m; }
    let run = null;
    const pathOf = (pts) => { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, L, len: L[L.length - 1] }; };
    const along = (p, s) => { let i = 0; while (i < p.L.length - 2 && p.L[i + 1] < s) i++; const a = p.pts[i], b = p.pts[i + 1], l = p.L[i + 1] - p.L[i] || 1, t = Math.min(1, (s - p.L[i]) / l); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    let mode = 'people', ti = 0, tt = 0, paused = false, circled = 0, who = 0, speed = 1, hourSec = 20;   // speed: 早さ（ゆっくり .6・ふつう 1・早く 3）　hourSec: 1時間を何秒で見せるか
    /* ふだんの人・車・電車 */
    const M = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), P3 = new T.Vector3(), S1 = new T.Vector3(1, 1, 1), NP = low ? 45 : 110, NC = low ? 14 : 26;
    const inst = (g, n) => { const m = new T.InstancedMesh(g, Kit.plain, n); m.frustumCulled = false; m.castShadow = true; scene.add(m); return m; }, put = (m, i, x, y, z, a) => { M.compose(P3.set(x, y, z), Q.setFromAxisAngle(UP, a), S1); m.setMatrixAt(i, M); };
    const train = inst(Kit.boxes([[0, .5, 0, 2.8, 2.9, 19.4, '#ece6d8'], [0, 1.1, 0, 2.84, .4, 19.42, '#d2402a'], [0, 1.9, 0, 2.84, .9, 18.2, '#2b3942'], [0, 3.4, 0, 2.4, .2, 18.6, '#b9b5ab']]), 4), col = new T.Color();
    const flows = ['kei', 'compact', 'minivan', 'sedan'].map((k, j) => ({ j, m: new Parts.Many(scene, Cars.geo(k, 0), Cars.geo(k, 1), Cars.mat(k), Array.from({ length: Math.ceil((NC - j) / 4) }, (_, i) => ({ x: 0, z: 0, W: Kit.rgb(Cars.PAINT[(i * 3 + j) % Cars.PAINT.length]) })), low ? 40 : 65) }));
    const big = () => (walking ? 1 : Math.max(1, Math.min(2.4, 1 + (C.d - 24) / 75)));   // 遠くから見るときだけ、人を大きく描く
    const agent = (v) => { const e = W.edges[Math.floor(R() * W.edges.length)]; return { e, s: R() * e.len, d: R() < .5 ? 1 : -1, v, k: R() < .5 ? 1 : -1 }; }, ped = Array.from({ length: NP }, () => agent(.75 + R() * .5)), drv = Array.from({ length: NC }, () => agent(4.5 + R() * 2.5));
    const go = (a, dt) => { a.s += a.v * a.d * dt * Math.min(1.6, speed); if (a.s < 0 || a.s > a.e.len) { const n = a.s < 0 ? a.e.a : a.e.b, o = W.adj[n].filter(([, e]) => e !== a.e), [, e] = o[Math.floor(R() * o.length)]; a.e = e; a.d = e.a === n ? 1 : -1; a.s = a.d > 0 ? 0 : e.len; } return W.on(a.e, a.s); };
    const tx = (() => { const c = el('canvas', { width: 64, height: 64 }), g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.3, 'rgba(255,255,255,.4)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
    const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(W.lamps.flatMap(([x, z, y]) => [x, y, z]), 3)); const glow = new T.Points(gg, new T.PointsMaterial({ map: tx, color: 0xffc070, size: 9, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); glow.frustumCulled = false; scene.add(glow);

    /* ---- 街の人：予定表どおりに暮らす ---- */
    let walkers = []; Folk.crowd(['c1', 'c2', 'c3', 'c4', 'c5']).then((L) => { walkers = L.map((c) => ({ dur: c.dur, frames: c.frames.map((parts) => parts.map(([g, mat]) => { const m = new T.InstancedMesh(g, mat, NP); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; scene.add(m); return m; })) })); }).catch(console.error);
    const guests = [['yakuzai', '薬剤師'], ['megumi', 'めぐみさん']].map(([id, name]) => { const f = Folk.figure({ id, look: { body: 'f', size: .95 } }); f.visible = false; scene.add(f); return { p: { id, name, look: { top: '#4a5058' } }, f, i: -1, x: 0, z: 0, a: 0 }; }), someone = (id) => [...folk, ...guests].find((q) => q.p.id === id);   // 場面にだけ出る人
    const actor = (id) => someone(id || 'sakura').f;
    const TRIP = .6, PACE = 1.5, folk = PEOPLE.map((p, i) => { const f = Folk.figure(p); f.userData.ready.catch(console.error); scene.add(f); return { p, f, i, x: 0, z: 0, a: 0, key: '', path: null }; });
    const where = (q, k) => (k === 'home' ? homeOf(q.i) : k.startsWith('home:') ? homeOf(PEOPLE.findIndex((p) => p.id === k.slice(5))) : spot(k));
    const placeName = (q, k) => (k === 'home' ? '自宅' : k.startsWith('home:') ? `${PEOPLE.find((p) => p.id === k.slice(5)).name}の家` : { school: '小学校', station: '駅（街の外へ）' }[k] || PLACES[k].name);
    function live(q, h, dt) { // 予定の時刻になったら、道をたどって次の場所へ
      const D = q.p.day; let i = D.length - 1; while (i > 0 && D[i][0] > h) i--; q.now = i; const B = where(q, D[i][1]), prev = i ? where(q, D[i - 1][1]) : B, t = (h - D[i][0]) / TRIP; let x, z, a, moving = i > 0 && t >= 0 && t < 1 && prev !== B;
      /* 移動：追いかけている人は、時計のほうを合わせてゆっくり歩かせる（下の pace）。ほかの人は出発と到着だけを自然な速さで見せる */
      if (moving || q.go) {
        const key = i + ':' + prev.x + ':' + B.x; if (moving && q.key !== key) { q.key = key; q.path = pathOf(W.route(prev, B).pts); q.go = true; q.s = 0; q.late = false; }
        const L = q.path.len, cap = PACE * 1.25 * speed, jump = dt >= .5 || Math.abs(h - (q.h ?? h)) > .1; if (q.i === who || L <= cap * TRIP * hourSec) { q.s = L * Math.min(1, Math.max(0, t)); if (!moving) q.go = false; }
        else if (jump) { q.s = L * Math.min(1, Math.max(0, t)); q.late = t > .5; if (!moving) q.go = false; } else { if (!q.late && t > .5) { q.late = true; q.s = Math.max(q.s, L - cap * TRIP * .5 * hourSec); } q.s = Math.min(L, q.s + cap * dt); if (!moving && q.s >= L - .1) q.go = false; if (!moving && !q.late) q.go = false; }
        moving = q.go; if (moving) { const [px, pz, dx, dz] = along(q.path, q.s); const side = 3.7 * Math.min(1, q.s / 9, (L - q.s) / 9); x = px - dz * side; z = pz + dx * side; a = Math.atan2(-dx, -dz); }
      } q.h = h;
      if (!moving) { const here = folk.filter((o) => o.spot === B && !o.moving).sort((m, n) => m.i - n.i), n = Math.max(1, here.length), j = Math.max(0, here.indexOf(q)), th = (j + (n > 2 ? .5 : .06)) / n * 6.283, r = n > 1 ? .72 * q.f.scale.x * (n > 2 ? 1.35 : 1) : 0, ahead = B.key ? 7.6 : B.house ? 3.4 : 4, cx = B.door[0] + B.F[0] * ahead, cz = B.door[1] + B.F[1] * ahead; x = cx + (B.X[0] * Math.cos(th) + B.F[0] * Math.sin(th)) * r; z = cz + (B.X[1] * Math.cos(th) + B.F[1] * Math.sin(th)) * r; a = n > 1 ? Math.atan2(x - cx, z - cz) : Math.atan2(-B.F[0], -B.F[1]); q.talk = n > 1; }
      q.spot = B;
      const m = Math.hypot(x - q.x, z - q.z) > 60 || calm ? 1 : Math.min(1, dt * 8); q.x += (x - q.x) * m; q.z += (z - q.z) * m; q.a += Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a)) * m;
      const v = dt > 0 && dt < .5 ? Math.hypot(x - q.px, z - q.pz) / dt / q.f.scale.x : 0; q.px = x; q.pz = z; q.f.position.set(q.x, .12, q.z); q.f.rotation.y = q.a; q.moving = moving; if (dt < .5) q.f.userData.step(moving ? 'walk' : q.talk && (Math.floor(clock / 5) + q.i) % 2 ? 'talk' : 'idle', dt, moving ? Math.min(3, v || 1.2) : 0);
    }

    /* ---- カメラ ---- */
    const C = { x: 0, z: 0, d: 900, yaw: .5, pitch: .75 }, G = { ...C }; let walking = false, spin = 0; const me = { x: 0, z: 0, yaw: 0, pitch: 0 };
    const aim = (x, z, d, yaw = G.yaw, pitch = .62) => { Object.assign(G, { x, z, d: d * Math.max(1, 1.15 / Math.min(1.15, vw / vh)), yaw, pitch }); if (calm) Object.assign(C, G); }; const whole = () => aim(0, -10, 800, .35, .78);

    /* ---- 場面とカード ---- */
    let playing = !calm, day = 8.6; let story = 0, step = 0, open = null, hour = 10, target = 10; const card = $('#card');
    const facts = (k, a, b, foot = true) => { const l = W.route(spot(a), spot(b)).len, dl = el('dl'); dl.append(el('div', {}, el('dt', { textContent: k }), el('dd', {}, String(metres(l)), el('small', { textContent: 'm' })))); if (foot) dl.append(el('div', {}, el('dt', { textContent: '歩いて' }), el('dd', {}, String(mins(l)), el('small', { textContent: '分' })))); return dl; };
    const wayOf = (st) => (st.by === 'ambulance' ? 'sos' : st.from === 'home' ? 'out' : st.to !== 'home' ? 'out' : st.from === 'hospital' ? 'back' : 'visit'), key = (...k) => el('ul', { className: 'ways' }, ...k.map((q) => { const li = el('li', {}, el('i'), WAYS[q][1]); li.style.setProperty('--c', WAYS[q][0]); if (q === 'link') li.className = 'dot'; return li; }));
    /* 道：色と矢印で向きを見せる。相談や連絡は、家と施設を結ぶ点の列にする */
    function way(b, pts, kind, w = 3.4) {
      const c = Kit.rgb(WAYS[kind][0]), p = pathOf(pts), W1 = [1, 1, 1], y = .3; Kit.ribbon(b, pts, w, y, c, [0, 0, 0, 0]); for (const [x, z] of pts) Kit.cap(b, [Array.from({ length: 10 }, (_, i) => [x + Math.cos(i * .6283) * w / 2, z + Math.sin(i * .6283) * w / 2])], y, c, [0, 0, 0, 0]);
      for (let s = 9; s < p.len - 4; s += 17) { const [x, z, dx, dz] = along(p, s), q = (f, g) => [x + dx * f - dz * g, z + dz * f + dx * g], h = w * .34; for (const k of [1, -1]) Kit.cap(b, [Kit.orient([[q(1.5, 0), q(-.3, h * k), q(-1.4, h * k), q(.4, 0)]])[0]], y, W1, [0, 0, 0, 0]); }
    }
    const NL = 480, dots = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), new T.MeshBasicMaterial({ color: WAYS.link[0], toneMapped: false, fog: false }), NL); dots.frustumCulled = false; dots.count = 0; scene.add(dots); let links = [];
    const ends = (k) => { const o = PEOPLE.some((p) => p.id === k) ? homeOf(PEOPLE.findIndex((p) => p.id === k)) : spot(k); return [o.x, o.h + 1, o.z]; }, link = (a, b, age = 0) => links.push({ a: ends(a), b: ends(b), t: -age });
    function drawLinks(dt) { let n = 0; const s = Math.max(.35, Math.min(2.4, C.d / 170)); for (const l of links) { l.t += dt; const D = Math.hypot(l.a[0] - l.b[0], l.a[2] - l.b[2]), k = Math.min(1, Math.max(0, l.t / 1.4)), m = Math.max(6, Math.round(D / (s * 5))); for (let i = 0; i < m && n < NL; i++) { const u = (i + (calm ? 0 : l.t * .5 % 1)) / m; if (u > k) continue; M.compose(P3.set(l.a[0] + (l.b[0] - l.a[0]) * u, l.a[1] + (l.b[1] - l.a[1]) * u + D * .55 * u * (1 - u), l.a[2] + (l.b[2] - l.a[2]) * u), Q.identity(), S2.setScalar(s)); dots.setMatrixAt(n++, M); } } dots.count = n; dots.visible = n > 0; if (n) dots.instanceMatrix.needsUpdate = true; } const S2 = new T.Vector3();
    const hush = () => { links = []; circled = 0; cast = []; for (const m of Object.values(mover)) m.visible = false; run = null; visit = null; genkan.g.visible = false; bell.hidden = true; guests.forEach((q) => { q.f.visible = false; }); folk.forEach((q) => { q.f.visible = mode === 'people'; }); };
    const go1 = (st, r) => { const foot = st.by === 'walk'; run = { p: pathOf(foot ? r.pts : r.pts.slice(1, -1)), m: foot ? actor(st.who) : mover[st.by], s: 0, wait: 0, foot, v: foot ? 3 : 11 }; run.m.visible = true; };
    const box = (L, yaw, pitch = .66, min = 130) => { const X = L.map((p) => p[0]), Z = L.map((p) => p[1]), w = Math.max(...X) - Math.min(...X), h = Math.max(...Z) - Math.min(...Z); aim((Math.max(...X) + Math.min(...X)) / 2, (Math.max(...Z) + Math.min(...Z)) / 2, Math.max(min, Math.max(w, h) * 1.25 + 70), yaw, pitch); }, frameRoute = (r, yaw) => box(r.pts, yaw);

    /* ---- 安心圏：家を中心に、支えが順に浮かび上がる ---- */
    let circleB = null;
    function circle(n) { // n 番目までを見せる
      while (circled < n) { const g = CIRCLE[circled++]; for (const k of g.keys || []) { const p = W.route(home, spot(k)).pts; way(circleB, g.kind === 'visit' ? [...p].reverse() : p, g.kind, g.kind === 'visit' ? 4.6 : 8); } for (const [a, b] of g.pairs || []) link(a, b); if (g.keys) fill(lineM, circleB); document.querySelectorAll('.groups li').forEach((l, i) => l.classList.toggle('on', i < circled)); hot(); }
    }
    const groups = () => el('ol', { className: 'groups' }, ...CIRCLE.map((g) => { const li = el('li', { textContent: g.name }); li.style.setProperty('--c', WAYS[g.kind][0]); return li; }));
    const circleStart = () => { circleB = new Kit.Buf(); circleT = calm ? 99 : 0; box([[home.x, home.z], ...CIRCLE.flatMap((g) => (g.keys || g.pairs.flat()).filter((k) => k !== 'hospital').map((k) => { const e = ends(k); return [e[0], e[2]]; }))], .35, .74); G.d *= .95; if (calm) C.d = G.d; }; let circleT = -1;
    function circleOn() { stopWalk(); if (mode === 'people') playing = false, playBtn(); open = 'circle'; hush(); folk.forEach((q) => { q.f.visible = false; }); fill(lineM, new Kit.Buf()); target = 18.6; card.replaceChildren(el('h2', { textContent: '安心圏' }), el('p', { textContent: `${nameOf('home')}を、街ぜんぶが支えています。` }), groups(), key('out', 'visit', 'link')); circleStart(); hot(); $('#circle').setAttribute('aria-pressed', true); }
    const circleOff = () => { if (open !== 'circle') return; open = null; mode === 'people' ? person(who) : show(); };

    /* ---- 3分の案内 ---- */
    const genkan = Genkan.build(scene), bell = el('div', { className: 'bell', textContent: 'ピンポーン', hidden: true }); $('#tags').append(bell);
    let visit = null, cast = [], back = 'people'; const total = GUIDE.reduce((a, g) => a + g.sec, 0);
    const gather = (st) => { const B = spot(st.at), L = st.meet.map((id) => someone(id)), n = L.length, ahead = B.key ? 7.6 : 3.4, cx = B.door[0] + B.F[0] * ahead, cz = B.door[1] + B.F[1] * ahead; cast = L; L.forEach((q, j) => { const th = (j - (n - 1) / 2) * 1.05, r = n > 1 ? 1.15 : 0; q.x = cx - B.F[0] * Math.cos(th) * r * .8 + B.X[0] * Math.sin(th) * r * 1.2; q.z = cz - B.F[1] * Math.cos(th) * r * .8 + B.X[1] * Math.sin(th) * r * 1.2; const tx = cx + B.F[0] * 1.4 - q.x, tz = cz + B.F[1] * 1.4 - q.z; q.a = Math.atan2(-tx, -tz); q.f.scale.setScalar(1); q.f.position.set(q.x, .12, q.z); q.f.rotation.y = q.a; q.f.visible = true; q.moving = false; q.spot = B; q.key = ''; q.go = false; }); const y0 = Math.atan2(B.F[0], B.F[1]), D = n > 2 ? 6.4 : n > 1 ? 5.4 : 6.2, me0 = { x: cx, z: cz }; let best = [y0 + .3, .14], bs = -1e9; for (const o of [.3, -.3, .1, -.1, .55, -.55, .8, -.8]) for (const p of [.14, .3]) { const c = sight(me0, y0 + o, p, D) - Math.abs(o) - p; if (c > bs) { bs = c; best = [y0 + o, p]; } } aim(cx, cz, D, ...best); };
    /* 訪ねてきた人を、玄関で迎える（動きは genkan.js） */
    const arrive = (st) => { const L = st.arrive.map(someone); cast = L; genkan.place(home); visit = { t: 0 }; L.forEach((q) => { q.moving = false; q.spot = home; q.key = ''; q.go = false; q.f.scale.setScalar(1); }); const y0 = Math.atan2(home.F[0], home.F[1]), [x, , z] = genkan.at(-.05, 0, 1.0); let best = [y0 + genkan.view, .13], bs = -1e9; for (const o of [.42, .25, .12, .08, .55, .7, 0]) for (const p of [.13, .26]) { const c = sight({ x, z }, y0 + o, p, 6.2) - Math.abs(o - genkan.view) * 3 - p; if (c > bs) { bs = c; best = [y0 + o, p]; } } aim(x, z, 6.2, ...best); };
    const greet = (dt) => { visit.t = calm ? 10 : (visit.t + dt) % genkan.LOOP; const S = genkan.play(visit.t); cast.forEach((q, i) => { const s = S.who[i], [x, y, z] = genkan.at(s.x, s.y, s.z); q.x = x; q.z = z; q.f.visible = s.on; q.f.position.set(x, y, z); q.f.rotation.y = genkan.yaw + s.a; q.f.userData.act = { bow: s.bow, reach: s.reach || 0, to: genkan.bell }; q.f.userData.step(s.go > .12 ? 'walk' : s.talk ? 'talk' : 'idle', dt, s.go); q.f.userData.act = null; }); v3.set(...genkan.at(-.1, 2.05, .1)).project(cam); bell.hidden = !S.ring; bell.style.transform = `translate(${(v3.x + 1) / 2 * vw}px,${(1 - v3.y) / 2 * vh}px) translate(0,-50%)`; };
    const frameLinks = (st) => { const o = spot(st.at), L = st.link.flat().map((k) => { const e = ends(k); return [e[0], e[2]]; }); st.wide ? box(L, .5) : box(L, Math.atan2(o.F[0], o.F[1]) + .4, .6, 90); }, call = (st) => { for (const [i, [x, y]] of (st.link || []).entries()) link(x, y, 1.5 + i * 1.6); };
    function tourShow() {
      const st = GUIDE[ti]; tt = 0; open = null; stopWalk(); hush(); target = st.hour; const b = new Kit.Buf(); let ks = [];
      if (st.from) { const r = W.route(spot(st.from), spot(st.to)), w = wayOf(st); way(b, r.pts, w); ks.push(w); go1(st, r); run.once = true; run.v = st.close ? 1.7 : Math.max(9, run.p.len / (st.sec - 5)); run.s = Math.max(0, run.p.len - run.v * (st.sec - 4)); if (st.close) { const [x, z, dx, dz] = along(run.p, run.s); aim(x, z, st.close, Math.atan2(dx, dz) + .5, .5); } else frameRoute(r, .5); }
      else if (st.meet) gather(st);
      else if (st.arrive) arrive(st);
      else if (st.circle) { circleStart(); ks = ['out', 'visit', 'link']; }
      else { const o = spot(st.at); if (st.link) frameLinks(st); else aim(o.x, o.z, 70, Math.atan2(o.F[0], o.F[1]) + .5, .4); if (st.big) Object.assign(C, G, { d: st.big, pitch: .8, yaw: G.yaw - .7 }); }
      call(st); if (st.link) ks.push('link');
      fill(lineM, b); $('#capT').textContent = st.title; $('#capP').textContent = st.text; $('#capK').replaceChildren(...(ks.length ? [key(...ks)] : [])); $('#capPrev').disabled = !ti; $('#capNext').textContent = ti < GUIDE.length - 1 ? '次へ' : '最初から'; tourBtn(); hot();
    }
    const tourBtn = () => { const end = ti === GUIDE.length - 1 && tt >= GUIDE[ti].sec; $('#capPlay').textContent = end ? 'もう一度' : paused ? '再生' : 'とめる'; };
    const tourGo = (d) => { ti = d > 0 && ti === GUIDE.length - 1 ? 0 : Math.max(0, ti + d); if (d) { tourShow(); } }, tourPlay = () => { if (ti === GUIDE.length - 1 && tt >= GUIDE[ti].sec) { ti = 0; paused = false; tourShow(); return; } paused = !paused; tourBtn(); };
    function tourStart() { back = mode; isoM.visible = false; $('#key').hidden = true; $('#iso').setAttribute('aria-pressed', false); open = null; mode = 'tour'; ti = 0; paused = false; body.classList.add('m-tour'); $('#capPlay').focus({ preventScroll: true }); tourShow(); }
    function tourEnd() { body.classList.remove('m-tour'); setMode(back); $('#tour').focus({ preventScroll: true }); }
    $('#tour').onclick = tourStart; $('#capEnd').onclick = tourEnd; $('#capPlay').onclick = tourPlay; $('#capNext').onclick = () => tourGo(1); $('#capPrev').onclick = () => tourGo(-1); $('#circle').onclick = () => (open === 'circle' ? circleOff() : circleOn());
    function show() {
      const st = STORIES[story].steps[step]; open = null; stopWalk(); target = st.hour;
      document.querySelectorAll('#stories button').forEach((b, i) => { b.classList.toggle('on', i === story); b.setAttribute('aria-current', i === story); if (i === story) b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - 16; });
      card.replaceChildren(el('h2', { textContent: st.title }), el('p', { textContent: st.text }));
      $('#dots').replaceChildren(...STORIES[story].steps.map((_, i) => el('li', { className: i === step ? 'on' : '' }))); $('#prev').disabled = !story && !step; $('#next').textContent = step < STORIES[story].steps.length - 1 ? '次へ' : story < STORIES.length - 1 ? `次の場面：${STORIES[story + 1].name}` : '最初から見る';
      hush(); const b = new Kit.Buf();
      if (st.from) {
        const A = spot(st.from), B = spot(st.to), r = W.route(A, B); way(b, r.pts, wayOf(st));
        go1(st, r); frameRoute(r, .3 + step * .22);
        card.append(key(wayOf(st)));
        card.append(facts(`${nameOf(st.from)}から`, st.from, st.to, st.by === 'walk'));
      } else if (st.meet) gather(st); else if (st.arrive) arrive(st); else if (st.link) { frameLinks(st); call(st); card.append(key('link')); }
      else { const o = spot(st.at); aim(o.x, o.z, st.at === 'hospital' ? 190 : 110, Math.atan2(o.F[0], o.F[1]) + .5, .42); }
      fill(lineM, b); hot();
    }
    function place(k) {
      open = k; stopWalk(); const o = spot(k), p = PLACES[k]; aim(o.x, o.z, k === 'hospital' ? 210 : 125, Math.atan2(o.F[0], o.F[1]) + .45, .45); hush(); fill(lineM, new Kit.Buf());
      card.replaceChildren(el('h2', { textContent: nameOf(k) })); if (p) card.append(el('p', { className: 'who', textContent: p.who })); card.append(el('p', { textContent: p ? p.text : HOME.text })); if (p) card.append(facts(`${nameOf('home')}から`, 'home', k)); hot();
    }
    const hot = () => { const st = mode === 'tour' ? GUIDE[ti] : STORIES[story].steps[step], round = open === 'circle' || (mode === 'tour' && st.circle), s = new Set(round ? CIRCLE.slice(0, circled).flatMap((g) => g.keys || g.pairs.flat()) : open ? [open] : mode === 'people' ? [] : [st.at, st.from, st.to, ...(st.link || []).flat()]); $('#circle').setAttribute('aria-pressed', open === 'circle'); for (const t of tags) { t.off = (mode === 'tour' && (!!(st.meet || st.arrive) || (!s.has(t.k) && t.k !== 'home'))) || (round && !s.has(t.k) && t.k !== 'home') || (t.k === 'station' && !s.has(t.k)) || (mode === 'story' && !open && !!(st.meet || st.arrive)); if (t.q) { t.off = false; if (mode !== 'people' || round) { t.hot = false; t.show = cast.includes(t.q); continue; } t.hot = mode === 'people' && t.q.i === who && !open; t.show = mode === 'people' && (t.hot || folk[who].p.ties.includes(t.q.p.id)); continue; } t.hot = s.has(t.k); t.e.classList.toggle('hot', t.hot && t.k !== 'home'); } };
    /* 街灯・木・建物・ほかの人に隠れない向きを探して近づく */
    const inside = (x, y, z) => W.solids.some((o) => { if (!o.w || y > o.h + 1.5) return false; const a = x - o.x, b = z - o.z; return Math.abs(a * o.X[0] + b * o.X[1]) < o.w / 2 + 1 && Math.abs(a * o.F[0] + b * o.F[1]) < o.d / 2 + 1; });
    const sight = (q, yaw, pitch, D) => { let c = 3; for (let s = 1.5; s <= D + 1; s += .8) { const x = q.x + Math.sin(yaw) * Math.cos(pitch) * s, z = q.z + Math.cos(yaw) * Math.cos(pitch) * s, y = 1.2 + Math.sin(pitch) * s; if (inside(x, y, z)) return -9; if (y < 5) for (const [a, b] of W.lamps) c = Math.min(c, Math.hypot(a - x, b - z) * 2); if (y < 8) for (const [a, b, k] of W.trees) if (k !== 1) c = Math.min(c, Math.hypot(a - x, b - z) - (k === 3 ? .9 : k === 4 ? 1.8 : 2.2)); if (y < 4) for (const f of folk) if (f !== q && f.f.visible) c = Math.min(c, Math.hypot(f.x - x, f.z - z) * 1.5); } return c; };
    const near1 = (q) => { const B = q.spot, D = q.moving ? 10.5 : 7.6, y0 = q.moving ? q.a + Math.PI : Math.atan2(B.F[0], B.F[1]); let best = [y0, .9], bs = -1e9; for (const p of q.moving ? [.4, .7, 1] : [.17, .5]) for (const o of [.45, -.45, .2, -.2, .8, -.8, 0, 1.2, -1.2, 2, -2, 2.7, -2.7]) { const c = sight(q, y0 + o, p, D) - Math.abs(o) * .8 - p * 2; if (c > bs) { bs = c; best = [y0 + o, p]; } } aim(q.x, q.z, D, best[0], best[1]); q.look = clock; };
    function person(i, fly = true) {
      who = i; open = null; stopWalk(); clearRoute(); const q = folk[i], p = q.p; for (let k = 0; k < 2; k++) folk.forEach((o) => live(o, day, 1)); if (fly) near1(q);
      card.replaceChildren(el('h2', { textContent: `${p.name}（${p.age}歳）` }), el('p', { className: 'who', textContent: p.role }), el('p', { textContent: p.text }), el('ol', { id: 'day' }, ...p.day.map(([h, k, note]) => el('li', {}, el('b', { textContent: clockText(h) }), `${placeName(q, k)}${note ? `：${note}` : ''}`))), el('p', { className: 'ties', textContent: 'つながり：' + p.ties.map((t) => PEOPLE.find((x) => x.id === t).name).join('、') }));
      [...$('#folk').children].forEach((b, j) => b.classList.toggle('on', j === i)); hot(); q.shown = -1;
    }
    const clockText = (h) => `${Math.floor(h + 1e-6)}:${String(Math.floor((h + 1e-6) % 1 * 60)).padStart(2, '0')}`;
    const clearRoute = () => { hush(); fill(lineM, new Kit.Buf()); };
    function setMode(m) { mode = m; open = null; body.classList.toggle('m-people', m === 'people'); body.classList.toggle('m-story', m === 'story'); document.querySelectorAll('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === m)); m === 'people' ? person(who) : show(); }
    $('#mode').onclick = (e) => e.target.dataset.m && setMode(e.target.dataset.m);
    $('#folk').append(...PEOPLE.map((p, i) => { const b = el('button', { onclick: () => person(i) }, el('i'), p.name); b.style.setProperty('--c', p.look.top); return b; }));
    const playBtn = () => { $('#play').textContent = playing ? 'とめる' : 'うごかす'; }; playBtn(); $('#play').onclick = () => { playing = !playing; playBtn(); }; const PACES = [['ゆっくり', .6], ['ふつう', 1], ['はやい', 3]]; $('#speed').onclick = () => { const p = PACES[(PACES.findIndex((q) => q[1] === speed) + 1) % 3]; speed = p[1]; $('#speed').replaceChildren(el('small', { textContent: 'はやさ' }), p[0]); $('#speed').setAttribute('aria-label', 'はやさ：' + p[0]); }; $('#time').oninput = (e) => { day = +e.target.value; playing = false; playBtn(); };
    const next = () => { if (open) { show(); return; } if (step < STORIES[story].steps.length - 1) step++; else { story = (story + 1) % STORIES.length; step = 0; } show(); }, prev = () => { if (open) { show(); return; } if (step) step--; else if (story) { story--; step = STORIES[story].steps.length - 1; } show(); };
    $('#stories').append(...STORIES.map((s, i) => el('button', { textContent: s.name, onclick: () => { story = i; step = 0; show(); } }))); $('#next').onclick = next; $('#prev').onclick = prev;
    const tags = ['home', ...Object.keys(PLACES)].map((k) => { const e = el('button', { textContent: nameOf(k), onclick: () => place(k), className: k === 'home' ? 'home' : '' }); e.style.setProperty('--c', k === 'home' ? '#d2402a' : PLACES[k].color); $('#tags').append(e); return { k, e }; });
    { const e = el('button', { textContent: '駅（電車で街の外へ）' }); e.style.setProperty('--c', '#5b4438'); $('#tags').append(e); tags.push({ k: 'station', e }); }
    for (const q of [...folk, ...guests]) { const e = el('button', { textContent: q.p.name, className: 'person', onclick: () => q.i >= 0 && person(q.i) }); e.style.setProperty('--c', q.p.look.top); $('#tags').append(e); tags.push({ k: 'p' + q.p.id, e, q }); }
    const setHome = (h) => { home = h; moved = true; tags[0].e.textContent = nameOf('home'); pin(); reach(); place('home'); };
    const ringG = new T.Mesh(new T.CylinderGeometry(9, 9, 7, 40, 1, true), new T.MeshBasicMaterial({ color: 0xd2402a, transparent: true, opacity: .32, side: T.DoubleSide, depthWrite: false })); scene.add(ringG); const pin = () => ringG.position.set(home.x, 3.5, home.z);
    $('#iso').onclick = (e) => { isoM.visible = !isoM.visible; $('#key').hidden = !isoM.visible; e.target.setAttribute('aria-pressed', isoM.visible); };
    $('#all').onclick = () => { stopWalk(); whole(); };
    function stopWalk() { if (!walking) return; walking = false; body.classList.remove('walking'); $('#walk').setAttribute('aria-pressed', false); cam.fov = 42; cam.updateProjectionMatrix(); }
    $('#walk').onclick = () => { if (walking) { stopWalk(); return mode === 'people' ? person(who) : show(); } const q = W.on(home.e, home.s); Object.assign(me, { x: q.x, z: q.z, yaw: Math.atan2(-q.dx, -q.dz), pitch: .03 }); walking = true; body.classList.add('walking'); $('#walk').setAttribute('aria-pressed', true); cam.fov = 62; cam.updateProjectionMatrix(); card.replaceChildren(el('h2', { textContent: '街を歩く' }), el('p', { textContent: touch ? '左下の丸で進み、画面をなぞって見まわします。もう一度「街を歩く」を押すと、案内に戻ります。' : '矢印キーかWASDで進み、ドラッグで見まわします。Shiftで早歩き。もう一度「街を歩く」を押すと、案内に戻ります。' })); };

    /* ---- 操作 ---- */
    const K = new Set(), pt = new Map(); let mvx = 0, mvy = 0, trav = 0, pinch = 0;
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (mode === 'tour') { if (e.code === 'Escape') tourEnd(); else if (e.code === 'ArrowRight') tourGo(1); else if (e.code === 'ArrowLeft') tourGo(-1); else if (e.code === 'Space' && e.target.tagName !== 'BUTTON') tourPlay(); else return; e.preventDefault(); return; } if (e.code.startsWith('Arrow')) { if (e.target.type === 'range') return; e.preventDefault(); if (!walking && !e.repeat && mode === 'story' && e.target.type !== 'range') { if (e.code === 'ArrowRight') next(); if (e.code === 'ArrowLeft') prev(); } } K.add(e.code); }); addEventListener('keyup', (e) => K.delete(e.code)); addEventListener('blur', () => K.clear());
    view.addEventListener('pointerdown', (e) => { view.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 1) trav = 0; pinch = 0; });
    view.addEventListener('pointermove', (e) => {
      const p = pt.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; trav += Math.abs(dx) + Math.abs(dy); p[0] = e.clientX; p[1] = e.clientY;
      if (walking) { me.yaw += dx * .005; me.pitch = Math.max(-1, Math.min(1, me.pitch + dy * .004)); return; }
      const pan = () => { const k = C.d / vh * .75, s = Math.sin(G.yaw), c = Math.cos(G.yaw); G.x -= (dx * c + dy * s) * k; G.z -= (-dx * s + dy * c) * k; };
      if (pt.size === 2) { const [a, b] = [...pt.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) G.d = Math.max(4, Math.min(1500, G.d * pinch / d)); pinch = d; pan(); } else if (e.buttons & 2 || e.shiftKey) pan(); else { G.yaw -= dx * .006; G.pitch = Math.max(.12, Math.min(1.45, G.pitch + dy * .005)); }
    });
    view.addEventListener('contextmenu', (e) => e.preventDefault()); view.addEventListener('wheel', (e) => { if (e.target.type === 'range') return; e.preventDefault(); if (!walking) G.d = Math.max(4, Math.min(1500, G.d * Math.exp(Math.sign(e.deltaY) * .12))); }, { passive: false });
    const up = (e) => { pt.delete(e.pointerId); pinch = 0; if (e.type !== 'pointerup' || trav > 8 || walking || mode === 'tour') return; const r = view.getBoundingClientRect(), v = new T.Vector3((e.clientX - r.left) / vw * 2 - 1, 1 - (e.clientY - r.top) / vh * 2, .5).unproject(cam).sub(cam.position).normalize(); let best = null, bt = 1e9;
      for (const o of W.solids) { if (!o.w) continue; const px = cam.position.x - o.x, pz = cam.position.z - o.z, O = [px * o.X[0] + pz * o.X[1], cam.position.y - o.h / 2, px * o.F[0] + pz * o.F[1]], D = [v.x * o.X[0] + v.z * o.X[1], v.y, v.x * o.F[0] + v.z * o.F[1]], h = [o.w / 2, o.h / 2, o.d / 2]; let a = -1e9, b = 1e9; for (let i = 0; i < 3; i++) { const t0 = (-h[i] - O[i]) / D[i], t1 = (h[i] - O[i]) / D[i]; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); } if (a <= b && a > 0 && a < bt) { bt = a; best = o; } }
      if (best?.key) place(best.key); else if (best?.house) setHome(best); }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    const sk = $('#stick'), kn = $('#stick i'), sm = (e) => { const b = sk.getBoundingClientRect(); let x = (e.clientX - b.left - 55) / 46, y = (e.clientY - b.top - 55) / 46; const l = Math.max(1, Math.hypot(x, y)); mvx = x / l; mvy = y / l; kn.style.transform = `translate(${mvx * 34}px,${mvy * 34}px)`; }; let sid = null; sk.addEventListener('pointerdown', (e) => { sid = e.pointerId; sk.setPointerCapture(sid); sm(e); }); sk.addEventListener('pointermove', (e) => e.pointerId === sid && sm(e)); for (const t of ['pointerup', 'pointercancel']) sk.addEventListener(t, () => { sid = null; mvx = mvy = 0; kn.style.transform = ''; });
    const blocked = (x, z) => Math.abs(x) > 660 || z < -470 || z > 428 || W.solids.some((o) => { const a = x - o.x, b = z - o.z; return Math.abs(a * o.X[0] + b * o.X[1]) < o.w / 2 + .4 && Math.abs(a * o.F[0] + b * o.F[1]) < o.d / 2 + .4; });

    /* ---- まいフレーム ---- */
    const v3 = new T.Vector3(); let last = performance.now(), fr = 0, acc = 0, n = 0, clock = 0;
    function labels() {
      const used = [], L = tags.map((t) => { const o = t.q ? { x: t.q.x, z: t.q.z, h: t.q.f.scale.x * (t.q.p.look.prop === 'wheelchair' ? 1.5 : t.q.p.id === 'haruto' ? 1.62 : 1.92) - 3.7 } : spot(t.k); v3.set(o.x, o.h + (walking ? 2 : 4), o.z); const d = v3.distanceTo(cam.position); v3.project(cam); return { t, d, x: (v3.x + 1) / 2 * vw, y: (1 - v3.y) / 2 * vh, ok: v3.z < 1 && (!t.q || (t.show && t.q.f.visible)) }; }).sort((a, b) => b.t.hot - a.t.hot || (b.t.k === 'home') - (a.t.k === 'home') || !!b.t.q - !!a.t.q || a.d - b.d);
      for (const q of L) { const w = q.t.w || (q.t.w = q.t.e.offsetWidth || 120), hw = (q.t.hot ? 1.2 : 1) * w / 2 + 4; const x = Math.max(hw + 4, Math.min(vw - hw - 4, q.x)); if (q.t.q && cast.includes(q.t.q) && used.some(([a, b, c]) => Math.abs(a - x) < c + hw && Math.abs(b - q.y) < 38)) q.y -= 40; const ok = q.ok && !q.t.off && Math.abs(q.x - x) < 60 && q.y > 74 && q.y < vh - 14 && (!walking || q.d < 260) && !used.some(([a, b, c]) => Math.abs(a - x) < c + hw && Math.abs(b - q.y) < 38); q.t.e.style.visibility = ok ? '' : 'hidden'; if (ok) { used.push([x, q.y, hw]); q.t.e.style.transform = `translate(${x}px,${q.y}px) translate(-50%,-100%)`; } }
    }
    function frame(now) {
      const raw = (now - last) / 1000, dt = Math.max(0, Math.min(.06, raw)); last = now; fr++; clock += dt; W.U.time.value = clock; const night = W.U.night.value;
      if (Math.abs(target - hour) > .04) { hour += (target - hour) * Math.min(1, calm ? 1 : dt * 2.2); if (Math.abs(target - hour) < .02) hour = target; sky.set(hour); }
      if (mode === 'people') { if (playing && !walking) { const q = folk[who], H = q.moving && !open ? Math.max(20, q.path.len / TRIP / PACE) : 20; hourSec = H / speed; day += dt / hourSec; if (day >= 21.9) day = 6.2; } $('#time').value = day; $('#now').textContent = clockText(day); if (!open) target = day; folk.forEach((q) => { const s = big(); if (q.f.scale.x !== s) q.f.scale.setScalar(s); live(q, day, dt); }); const q = folk[who]; if (!open && !walking && !pt.size && fr > 5) { G.x += (q.x - G.x) * Math.min(1, dt * 2); G.z += (q.z - G.z) * Math.min(1, dt * 2); } if (!open && !walking && (q.was !== q.moving || (!q.moving && q.at !== q.spot)) && fr > 5) { if (q.was !== undefined) near1(q); q.was = q.moving; q.at = q.spot; } if (q.moving && !open && !walking && !pt.size && clock - (q.look || 0) > 1.2) { q.look = clock; if (sight(q, G.yaw, G.pitch, G.d) < -.5 && G.d < 26) near1(q); } if (!open && q.shown !== q.now) { q.shown = q.now; document.querySelectorAll('#day li').forEach((l, i) => l.classList.toggle('now', i === q.now)); } }
      if (visit) greet(mode === 'tour' ? (paused ? 0 : dt) : dt * Math.min(1.6, Math.max(.8, speed))); else cast.forEach((q, i) => q.f.userData.step(cast.length > 1 && Math.floor(clock / 3.5) % cast.length === i ? 'talk' : 'idle', dt, 0));
      if (mode === 'tour') {
        const g = GUIDE[ti]; if (!paused && document.visibilityState === 'visible') { tt += Math.min(.25, Math.max(0, raw)); if (tt >= g.sec) { if (ti < GUIDE.length - 1) tourGo(1); else tourBtn(); } }
        const done = GUIDE.slice(0, ti).reduce((a, q) => a + q.sec, 0) + Math.min(tt, GUIDE[ti].sec); $('#capBar').style.transform = `scaleX(${done / total})`;
        if (GUIDE[ti].circle && !paused) circleT += dt;
      } else if (open === 'circle') circleT += dt;
      if (open === 'circle' || (mode === 'tour' && GUIDE[ti].circle)) circle(Math.min(CIRCLE.length, Math.floor((circleT - 1.2) / 2.8) + 1)); drawLinks(paused && mode === 'tour' ? 0 : dt);
      if (walking) { let f = -mvy, s = mvx; if (K.has('KeyW') || K.has('ArrowUp')) f++; if (K.has('KeyS') || K.has('ArrowDown')) f--; if (K.has('KeyD') || K.has('ArrowRight')) s++; if (K.has('KeyA') || K.has('ArrowLeft')) s--; const l = Math.max(1, Math.hypot(f, s)), v = (K.has('ShiftLeft') || K.has('ShiftRight') ? 6 : 2.6) * dt / l, a = Math.sin(me.yaw), c = Math.cos(me.yaw), dx = (-a * f + c * s) * v, dz = (-c * f - a * s) * v; if (!blocked(me.x + dx, me.z)) me.x += dx; if (!blocked(me.x, me.z + dz)) me.z += dz; cam.position.set(me.x, 1.7, me.z); cam.rotation.set(me.pitch, me.yaw, 0); }
      else { const k = Math.min(1, dt * (mode === 'tour' && GUIDE[ti].big ? .55 : mode === 'tour' ? 1.5 : 2.6)), dy = Math.atan2(Math.sin(G.yaw - C.yaw), Math.cos(G.yaw - C.yaw)); for (const q of ['x', 'z', 'd', 'pitch']) C[q] += (G[q] - C[q]) * k; C.yaw += dy * k; if (!calm && !pt.size) spin += dt; const fly = Math.min(260, Math.max(0, Math.hypot(G.x - C.x, G.z - C.z) - 14) * .8), cd = C.d + fly, cp = C.pitch + (Math.max(.75, C.pitch) - C.pitch) * Math.min(1, fly / 25); const y = C.yaw + (calm ? 0 : Math.sin(spin * .12) * .1); cam.position.set(C.x + Math.sin(y) * Math.cos(cp) * cd, Math.max(1.2, Math.sin(cp) * cd + (cd < 60 ? .9 : 0)), C.z + Math.cos(y) * Math.cos(cp) * cd); cam.lookAt(C.x, C.d < 60 ? 1.15 + Math.min(1.8, C.d * .03) : 3, C.z); }
      if (run && !(mode === 'tour' && paused)) { if (run.wait > 0) { if (!run.once) { run.wait -= dt; if (run.wait <= 0) run.s = 0; } } else { run.s += run.v * (mode === 'tour' ? 1 : speed) * dt; if (run.s >= run.p.len) { run.s = run.p.len; run.wait = 1.6; } } const [x, z, dx, dz] = along(run.p, run.s); run.m.position.set(x, .12, z); run.m.rotation.y = Math.atan2(-dx, -dz); run.m.scale.setScalar(big()); if (run.foot) { run.m.userData.step(run.wait > 0 ? 'idle' : 'walk', dt, 1.5 * Math.min(1.6, speed)); if (!pt.size) { const f = Math.min(1, dt * (mode === 'tour' ? 3 : 1)); G.x += (x - G.x) * f; G.z += (z - G.z) * f; } } }
      const BG = big(); for (const c of walkers) for (const F of c.frames) for (const m of F) m.count = 0;
      ped.forEach((a, i) => { const q = go(a, dt), w = (a.e.w / 2 + 1.2) * a.k; if (!walkers.length || (night > .5 && i % 4)) return; const c = walkers[i % walkers.length], F = c.frames[Math.floor(((clock * a.v / 1.3 + i * .37) / c.dur % 1) * c.frames.length)]; S1.setScalar(BG); for (const m of F) put(m, m.count++, q.x - q.dz * w, .08, q.z + q.dx * w, Math.atan2(-q.dx * a.d, -q.dz * a.d)); S1.setScalar(1); }); for (const c of walkers) for (const F of c.frames) for (const m of F) if ((m.visible = m.count > 0)) m.instanceMatrix.needsUpdate = true;
      drv.forEach((a, i) => { const q = go(a, dt), w = -a.e.w * .24 * a.d; flows[i % 4].m.place(Math.floor(i / 4), q.x - q.dz * w, .12, q.z + q.dx * w, Math.atan2(-q.dx * a.d, -q.dz * a.d), walking ? 1 : Math.min(1.5, big())); }); for (const f of flows) f.m.update(cam.position);
      if (fr % 8 === 1) { W.update(cam.position); W.extra.wires.material.opacity = .75 * Math.max(.18, Math.min(1, 70 / cam.position.y)); }
      { const t = (clock * 22) % 4200 - 2100; for (let i = 0; i < 4; i++) put(train, i, t - i * 20, .1, W.RZ + 2.6, Math.PI / 2); train.instanceMatrix.needsUpdate = true; }
      glow.material.opacity = night * .8; W.signMat.emissiveIntensity = .04 + night * .55; glow.visible = night > .05; ringG.material.opacity = .24 + .1 * Math.sin(clock * 2.2); ringG.visible = !walking && C.d > 45; ringG.scale.y = open === 'circle' || (mode === 'tour' && GUIDE[ti].circle) ? 2.4 : 1;
      const c = walking ? cam.position : C; sky.follow(c, true); if (fr % (low ? 3 : 2) === 0) gl.shadowMap.needsUpdate = true; labels(); gl.render(scene, cam);
      if (raw < .5) { acc += raw; if (++n === 50) { if (n / acc < 28 && ratio > .75) { ratio = Math.max(.75, ratio * .82); fit(); } acc = n = 0; } }
      requestAnimationFrame(frame);
    }
    $('#load').remove(); pin(); reach(); hour = target = day; sky.set(hour); folk.forEach((q) => live(q, day, 1)); setMode('people'); Object.assign(C, G, { d: 620, pitch: .7 });
    window.town = { tour: (i) => { if (mode !== 'tour') tourStart(); ti = i; tourShow(); }, skip: (s) => { tt += s; circleT += s; if (visit) visit.t = s; for (const l of links) l.t += s; if (run) run.s = Math.min(run.p.len, run.s + run.v * s); Object.assign(C, G); }, tourInfo: () => ({ mode, ti, tt, paused, circled }), scene, folk, person, setMode, day: (h) => { day = h; playing = false; playBtn(); }, W, place, show, G, C, me, setHome, set: (a, b) => { story = a; step = b; show(); }, route: (a, b) => W.route(spot(a), spot(b)).len, info: gl.info, get home() { return home; } };
    requestAnimationFrame(frame);
  }
  setTimeout(() => { try { boot(); } catch (e) { console.error(e); const l = $('#load'); if (l) l.textContent = '街を表示できませんでした。ページをひらき直してください'; } }, 30);
}
