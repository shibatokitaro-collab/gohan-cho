/* 街のうごき：空と光、電車、車、人、噴水 */
const Life = (() => {
  const T = THREE;
  /* ---- 空と時刻 ---- */
  function sky(scene, renderer, W, low) {
    const u = { sun: { value: new T.Vector3() }, top: { value: new T.Color() }, hor: { value: new T.Color() }, glow: { value: new T.Color() }, night: W.U.night, time: W.U.time };
    const mat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: u,
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 sun,top,hor,glow;uniform float night,time;varying vec3 d;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(dot(v,sun),0.);
          vec3 c=mix(hor,top,pow(y,.48));c+=glow*(pow(s,6.)*.35+pow(s,48.)*.5)*(1.-y*.6);c+=vec3(1.,.95,.85)*smoothstep(.9994,.9998,s)*(1.-night)*6.;
          if(v.y>.015){vec2 p=v.xz/(v.y+.12)*1.5+time*.004;float f=n(p)*.5+n(p*2.1)*.27+n(p*4.3)*.15+n(p*8.7)*.08;f=smoothstep(.52,.8,f)*smoothstep(.015,.2,v.y);
            c=mix(c,mix(vec3(1.),hor*1.15+glow*.35,.45)*mix(1.,.16,night),f*.72);
            vec2 q=floor(v.xz/(v.y+.3)*260.);c+=step(.9975,h(q))*night*(1.-f)*.6*h(q+3.);}
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const dome = new T.Mesh(new T.SphereGeometry(3400, 32, 20), mat); dome.renderOrder = -1; dome.frustumCulled = false; scene.add(dome);
    const envScene = new T.Scene(), em = mat.clone(); em.uniforms = u; envScene.add(new T.Mesh(new T.SphereGeometry(50, 24, 16), em));
    const fl = new T.Mesh(new T.CircleGeometry(49, 24), new T.MeshBasicMaterial({ color: 0x777777 })); fl.rotation.x = -Math.PI / 2; fl.position.y = -3; envScene.add(fl);
    const pm = new T.PMREMGenerator(renderer); let env = null;
    scene.fog = new T.FogExp2(0xffffff, .00042);
    const sun = new T.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .35; scene.add(sun, sun.target);
    const hemi = new T.HemisphereLight(0xffffff, 0x8a8070, 1); scene.add(hemi);
    // 太陽の高さ → 上空, 地平線, 光のにじみ, 太陽の色, 強さ, 天空光, 夜
    const K = [[-14, '#070d1f', '#1d2740', '#000000', '#8fa8e0', .3, .6, 1], [-5, '#16244a', '#6b5872', '#7a3d30', '#8fa8e0', .25, .6, .9], [1.5, '#3f5f96', '#e8a478', '#ff8a45', '#ff9a58', 1.3, .7, .5], [9, '#4d82bd', '#f1cfa4', '#ffb870', '#ffc48c', 2.7, .85, .06], [26, '#3f86cf', '#c9dfee', '#ffe9c4', '#fff0d8', 3.3, 1, 0], [60, '#3a80cd', '#c6def0', '#fff3da', '#fff6e8', 3.5, 1.05, 0]];
    const A = new T.Color(), B = new T.Color(), mix = (a, b, t) => A.set(a).lerp(B.set(b), t), dir = new T.Vector3();
    let last = null;
    function set(h) {
      const el = Math.sin((h - 6) / 12 * Math.PI) * 56, i = Math.max(0, Math.min(K.length - 2, K.findIndex((k) => k[0] > el) - 1 < 0 ? (el < K[0][0] ? 0 : K.length - 2) : K.findIndex((k) => k[0] > el) - 1));
      const a = K[i], b = K[i + 1], t = Math.max(0, Math.min(1, (el - a[0]) / (b[0] - a[0]))), az = (h - 12) / 12 * Math.PI * 1.05;
      const e = Math.max(el, -20) * Math.PI / 180; u.sun.value.set(-Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)).normalize();
      u.top.value.copy(mix(a[1], b[1], t)); u.hor.value.copy(mix(a[2], b[2], t)); u.glow.value.copy(mix(a[3], b[3], t));
      sun.color.copy(mix(a[4], b[4], t)); sun.intensity = a[5] + (b[5] - a[5]) * t; hemi.intensity = (a[6] + (b[6] - a[6]) * t) * 2; W.U.night.value = a[7] + (b[7] - a[7]) * t;
      hemi.color.copy(u.top.value).lerp(u.hor.value, .55).lerp(B.set('#ffffff'), .55);
      if (el < -1) dir.set(.5, .75, .3).normalize(); else dir.copy(u.sun.value).setY(Math.max(.09, u.sun.value.y)).normalize();
      scene.fog.color.copy(u.hor.value); renderer.toneMappingExposure = .82 + .25 * W.U.night.value; W.lampMat.color.set('#cfc9bb').lerp(B.set('#ffd9a0'), W.U.night.value).multiplyScalar(1 + W.U.night.value * 1.5);
      if (last === null || Math.abs(last - h) > .12) { fl.material.color.copy(u.hor.value).multiplyScalar(.32); const old = env; env = pm.fromScene(envScene, .01); scene.environment = env.texture; if (old) old.dispose(); last = h; }
      sun.shadow.needsUpdate = true;
    }
    let size = 0;
    function follow(p, high) {
      dome.position.set(p.x, 0, p.z);
      const s = high ? 420 : 170; if (s !== size) { size = s; const c = sun.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.near = 10; c.far = 1600; c.updateProjectionMatrix(); }
      const g = s / 24, x = Math.round(p.x / g) * g, z = Math.round(p.z / g) * g; sun.target.position.set(x, 0, z); sun.position.set(x, 0, z).addScaledVector(dir, 800);
    }
    return { set, follow };
  }

  /* 線の上を距離でたどる */
  function path(pts) { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, L, len: L[L.length - 1] }; }
  function on(p, s, o) { let i = o.i | 0; if (i >= p.L.length - 1 || p.L[i] > s) i = 0; while (i < p.L.length - 2 && p.L[i + 1] < s) i++; const a = p.pts[i], b = p.pts[i + 1], l = p.L[i + 1] - p.L[i] || 1, t = (s - p.L[i]) / l; o.i = i; o.x = a[0] + (b[0] - a[0]) * t; o.z = a[1] + (b[1] - a[1]) * t; o.dx = (b[0] - a[0]) / l; o.dz = (b[1] - a[1]) / l; return o; }

  function create(scene, W, low) {
    const { boxes, plain, ring, rnd, city } = W, R = rnd(77), M = new T.Matrix4(), ZERO = new T.Matrix4().makeScale(0, 0, 0), col = new T.Color();
    const inst = (g, n, m = plain, cast = true) => { const o = new T.InstancedMesh(g, m, n); o.frustumCulled = false; o.castShadow = cast; o.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(o); return o; };
    const put = (m, i, x, y, z, a) => { const c = Math.cos(a), s = Math.sin(a), e = M.elements; e[0] = c; e[1] = 0; e[2] = -s; e[3] = 0; e[4] = 0; e[5] = 1; e[6] = 0; e[7] = 0; e[8] = s; e[9] = 0; e[10] = c; e[11] = 0; e[12] = x; e[13] = y; e[14] = z; e[15] = 1; m.setMatrixAt(i, M); };
    const glowOf = (geo) => { const g = geo, m = new T.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0 }); return [g, m]; };

    /* 電車 */
    const car = (body, band, white) => boxes([[0, .35, 0, 2.6, .6, 19, '#3a3d40'], [0, .95, 0, 2.9, 2.75, 19.4, body], [0, 3.7, 0, 2.5, .22, 18.6, white ? '#e9ebec' : '#8b9092'], [0, 2, 0, 2.94, .95, 18.4, '#1d262d'], ...(band ? [[0, 1.45, 0, 2.95, .3, 19.42, band], [0, 3.1, 0, 2.95, .22, 19.42, band]] : []), ...[-7.2, -2.4, 2.4, 7.2].map((z) => [0, 1.1, z, 2.96, 1.95, .12, '#9aa0a2'])]);
    const TY = { yamanote: ['#c9cdcf', '#8fbf2f', 11], keihin: ['#c9cdcf', '#2fa8dc', 10], tokaido: ['#cfd2d3', '#ea6f1e', 12], chuo: ['#cfd2d3', '#ee5a24', 10], 'tokaido-s': ['#f2f3f3', '#1f4e9e', 16, 1], 'tohoku-s': ['#1f7f6e', '#d94f8c', 10, 1] };
    const trains = city.tracks.filter((t) => TY[t[0]] && t[2].length > 8).map(([tag, y, f], k) => {
      const [body, band, n, w] = TY[tag], pts = ring(f); if (k % 2) pts.reverse(); const p = path(pts); if (p.len < 500) return null;
      let stop = 0, best = 1e9; const o = {}; for (let s = 0; s < p.len; s += 10) { on(p, s, o); const d = Math.hypot(o.x - 200, o.z); if (d < best) { best = d; stop = s; } }
      const m = inst(car(body, band, w), n), lm = new T.MeshBasicMaterial({ color: 0xffe9bf }), l = inst(boxes([[0, 2.05, 0, 2.97, .8, 17.6, '#fff']]), n, lm, false);
      return { m, l, p, n, y: y * .1 + .2, stop, s: R() * p.len, v: 14, wait: 0, o: {}, done: false };
    }).filter(Boolean);

    /* 車 */
    const segs = [], ends = new Map(), key = (p) => Math.round(p[0]) + ',' + Math.round(p[1]);
    for (const [w, one, big, , f] of city.cars) { const p = ring(f), add = (pts, back) => { const s = { ...path(pts), w: w * .1, one, big, back }; segs.push(s); const k = key(pts[0]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(s); return s; }; const a = add(p); if (!one) { const b = add(p.slice().reverse()); a.rev = b; b.rev = a; } }
    const main = segs.filter((s) => s.big && s.len > 25), N = low ? 60 : 130, nb = 8;
    const wheel = (z) => [[-.78, 0, z, .22, .62, .62, '#1b1c1e'], [.78, 0, z, .22, .62, .62, '#1b1c1e']];
    const carG = boxes([[0, .2, 0, 1.72, .2, 4.3, '#3a3c3e'], [0, .36, 0, 1.76, .5, 4.4, '#fff'], [0, .86, .3, 1.62, .3, 2.7, '#2b3942'], [0, 1.14, .35, 1.5, .26, 2.2, '#2b3942'], [0, 1.4, .35, 1.42, .06, 2, '#fff'], [-.6, .55, -2.2, .34, .16, .05, '#f4f2ea'], [.6, .55, -2.2, .34, .16, .05, '#f4f2ea'], [0, .42, -2.2, .7, .2, .05, '#1c1d1f'], [-.62, .62, 2.2, .32, .14, .05, '#a5281e'], [.62, .62, 2.2, .32, .14, .05, '#a5281e'], ...wheel(-1.35), ...wheel(1.4)]);
    const busG = boxes([[0, .35, 0, 2.45, 2.6, 10.4, '#e9e6dc'], [0, 1.4, 0, 2.5, 1, 10, '#27323a'], [0, .7, 0, 2.5, .35, 10.42, '#3f8f5a'], ...[-3.4, 3.2].flatMap((z) => [[-1.1, 0, z, .3, .95, .95, '#1b1c1e'], [1.1, 0, z, .3, .95, .95, '#1b1c1e']])]);
    const carM = inst(carG, N), busM = inst(busG, nb), hl = new T.MeshBasicMaterial({ color: 0xfff1cf }), tl = new T.MeshBasicMaterial({ color: 0xff2a1a });
    const headM = inst(boxes([[-.6, .55, -2.2, .32, .16, .06, '#fff'], [.6, .55, -2.2, .32, .16, .06, '#fff']]), N, hl, false), tailM = inst(boxes([[-.62, .62, 2.2, .32, .13, .06, '#fff'], [.62, .62, 2.2, .32, .13, .06, '#fff']]), N, tl, false);
    const paint = ['#f2f2f0', '#f2f2f0', '#1c1d20', '#1c1d20', '#8c9196', '#1f2a4d', '#1f2a4d', '#7a1f1c', '#c9ccce', '#3a5a4a'];
    const cars = Array.from({ length: N + nb }, (_, i) => { const s = main[Math.floor(R() * main.length)]; if (i < N) carM.setColorAt(i, col.set(paint[Math.floor(R() * paint.length)])); return { s, d: R() * s.len, v: 0, max: 8 + R() * 5, lane: R(), o: {}, x: 0, z: 0, a: 0, bus: i >= N }; });
    const lay = (c) => { on(c.s, Math.min(c.d, c.s.len - .01), c.o); const n = Math.max(1, Math.round(c.s.w / (c.s.one ? 3.3 : 6.6))), k = Math.min(n - 1, Math.floor(c.lane * n)), off = c.s.one ? -c.s.w / 2 + c.s.w / n * (k + .5) : c.s.w / 2 / n * (k + .5); const x = c.o.x + c.o.dz * off, z = c.o.z - c.o.dx * off; if (!c.x) { c.x = x; c.z = z; } c.x += (x - c.x) * c.k; c.z += (z - c.z) * c.k; const t = Math.atan2(-c.o.dx, -c.o.dz); let d = t - c.a; d = Math.atan2(Math.sin(d), Math.cos(d)); c.a += d * c.k; };
    cars.forEach((c) => { c.k = 1; lay(c); });

    /* 人 */
    const NP = low ? 90 : 240, ways = city.walks.map((f) => path(ring(f))).filter((p) => p.len > 50), tot = ways.reduce((s, p) => s + p.len, 0);
    const pick = () => { let r = R() * tot; for (const p of ways) if ((r -= p.len) < 0) return p; return ways[0]; };
    const torso = inst(boxes([[0, .82, 0, .42, .62, .24, '#fff'], [-.26, .84, 0, .1, .56, .13, '#e8e8e8'], [.26, .84, 0, .1, .56, .13, '#e8e8e8']]), NP), head = inst(boxes([[0, 1.48, 0, .2, .22, .21, '#e3b798'], [0, 1.6, .02, .23, .14, .24, '#2a2220'], [0, 1.46, .09, .22, .2, .08, '#2a2220']]), NP), leg = inst(boxes([[0, -.82, 0, .15, .84, .17, '#fff']]), NP * 2);
    const cloth = ['#23262d', '#2f3a52', '#5a5f66', '#d9d4c8', '#8a6a4a', '#7a2f2c', '#ece9e2', '#3f5548', '#a9b4c2'], pants = ['#1f2126', '#2b3142', '#4a4743', '#6d6455'];
    const men = Array.from({ length: NP }, (_, i) => { torso.setColorAt(i, col.set(cloth[Math.floor(R() * cloth.length)])); const c = col.set(pants[Math.floor(R() * pants.length)]); leg.setColorAt(i * 2, c); leg.setColorAt(i * 2 + 1, c); const p = pick(); return { p, s: R() * p.len, dir: R() < .5 ? 1 : -1, v: 1.05 + R() * .55, off: (R() - .5) * 1.8, ph: R() * 6, o: {} }; });
    const legM = (i, x, y, z, a, sw) => { const c = Math.cos(a), s = Math.sin(a), cs = Math.cos(sw), sn = Math.sin(sw); M.set(c, s * sn, s * cs, x, 0, cs, -sn, y, -s, c * sn, c * cs, z, 0, 0, 0, 1); leg.setMatrixAt(i, M); };

    /* 灯り・航空障害灯・噴水 */
    const tx = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#ffffff'); r.addColorStop(.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
    const pts = (a, color, size) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(a, 3)); const m = new T.Points(g, new T.PointsMaterial({ map: tx, color, size, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })); m.frustumCulled = false; scene.add(m); return m; };
    const glow = pts(W.lamps.flatMap(([x, z]) => [x, 5.5, z]), 0xffc070, 5), red = pts(W.blink, 0xff3020, 7);
    const poolG = new T.PlaneGeometry(17, 17); poolG.rotateX(-Math.PI / 2); const poolMat = new T.MeshBasicMaterial({ map: tx, color: new T.Color(0xffb468).multiplyScalar(1.5), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), pool = W.place(poolG, poolMat, W.lamps.map(([x, z]) => [x, z, .19]), 0, false);
    const JN = 46, wadakura = [[-386.1, -217.1], [-376.3, -214.5], [-395.7, -219.7]], jets = [...wadakura.map((p) => [...p, 7]), [-363, -275.1, 4], [-279.7, -601.9, 2.5]], drops = pts(new Float32Array(jets.length * JN * 3), 0xe8f4ff, .8); drops.material.blending = T.NormalBlending; drops.material.opacity = .75;

    let clock = 0;
    function step(dt, cam) {
      clock += dt; W.U.time.value = clock; const night = W.U.night.value;
      for (const t of trains) {
        const total = t.n * 20, c = t.s - total / 2; if (t.wait > 0) { t.wait -= dt; t.v = 0; } else { const gap = t.stop - c, lim = !t.done && gap > 0 ? Math.sqrt(2 * .9 * gap) + .15 : 19; t.v += Math.max(-3 * dt, Math.min(.8 * dt, lim - t.v)); if (!t.done && gap > 0 && gap < .6) { t.wait = 9 + R() * 9; t.done = true; } }
        t.s += t.v * dt; if (c - total / 2 > t.p.len) { t.s = -R() * 260; t.done = false; t.v = 15; }
        for (let i = 0; i < t.n; i++) { const s = t.s - i * 20 - 10; if (s < 9 || s > t.p.len - 9) { t.m.setMatrixAt(i, ZERO); t.l.setMatrixAt(i, ZERO); } else { on(t.p, s, t.o); const a = Math.atan2(-t.o.dx, -t.o.dz); put(t.m, i, t.o.x, t.y, t.o.z, a); put(t.l, i, t.o.x, t.y, t.o.z, a); } }
        t.m.instanceMatrix.needsUpdate = true; t.l.visible = night > .25; if (t.l.visible) t.l.instanceMatrix.needsUpdate = true;
      }
      cars.forEach((c, i) => {
        let lim = c.max; const fx = -Math.sin(c.a), fz = -Math.cos(c.a);
        for (let j = 0; j < cars.length; j++) { if (j === i) continue; const q = cars[j], dx = q.x - c.x, dz = q.z - c.z; if (dx > 18 || dx < -18 || dz > 18 || dz < -18) continue; const f = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); if (f > 0 && f < 17 && s < 1.7 && Math.cos(q.a - c.a) > .3) lim = Math.min(lim, Math.max(0, (f - (q.bus || c.bus ? 9.5 : 6.2)) * .9)); }
        { const dx = cam.x - c.x, dz = cam.z - c.z, f = dx * fx + dz * fz; if (cam.y < 4 && f > 0 && f < 12 && Math.abs(dx * fz - dz * fx) < 2) lim = Math.min(lim, Math.max(0, f - 5)); }
        c.v += Math.max(-9 * dt, Math.min(2.4 * dt, lim - c.v)); c.d += c.v * dt;
        if (c.d >= c.s.len) { const nx = (ends.get(key(c.s.pts[c.s.pts.length - 1])) || []).filter((s) => s !== c.s.rev), bg = nx.filter((s) => s.big), L = bg.length ? bg : nx; if (L.length) { const o = c.o, sc = L.map((s) => { const p = s.pts, l = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1; return ((p[1][0] - p[0][0]) * o.dx + (p[1][1] - p[0][1]) * o.dz) / l + R() * .9; }); c.d -= c.s.len; c.s = L[sc.indexOf(Math.max(...sc))]; } else { c.s = main[Math.floor(R() * main.length)]; c.d = 0; c.x = 0; } c.o.i = 0; }
        c.k = Math.min(1, dt * Math.max(1.2, c.v) * .55); if (!c.x) c.k = 1; lay(c);
        if (c.bus) put(busM, i - N, c.x, .02, c.z, c.a); else { put(carM, i, c.x, .02, c.z, c.a); if (night > .2) { put(headM, i, c.x, .02, c.z, c.a); put(tailM, i, c.x, .02, c.z, c.a); } }
      });
      carM.instanceMatrix.needsUpdate = busM.instanceMatrix.needsUpdate = true; headM.visible = tailM.visible = night > .2; headM.instanceMatrix.needsUpdate = tailM.instanceMatrix.needsUpdate = true;
      men.forEach((m, i) => {
        m.s += m.dir * m.v * dt; if (m.s < 0 || m.s > m.p.len) { m.dir *= -1; m.s = Math.max(0, Math.min(m.p.len, m.s)); } on(m.p, m.s, m.o);
        const x = m.o.x + m.o.dz * m.off, z = m.o.z - m.o.dx * m.off, a = Math.atan2(-m.o.dx * m.dir, -m.o.dz * m.dir), g = W.at(x, z), y = (g === 0 ? 0 : .15) + Math.abs(Math.sin(clock * m.v * 4.2 + m.ph)) * .03;
        put(torso, i, x, y, z, a); put(head, i, x, y, z, a); const sw = Math.sin(clock * m.v * 4.2 + m.ph) * .5, c = Math.cos(a) * .1, s = -Math.sin(a) * .1; legM(i * 2, x + c, y + .84, z + s, a, sw); legM(i * 2 + 1, x - c, y + .84, z - s, a, -sw);
      });
      torso.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = leg.instanceMatrix.needsUpdate = true;
      glow.material.opacity = night * .75; pool.material.opacity = night * .7; pool.visible = glow.visible = night > .05; red.material.opacity = night * (.35 + .65 * Math.pow(.5 + .5 * Math.sin(clock * 2.4), 2));
      const dp = drops.geometry.attributes.position; jets.forEach(([x, z, h], j) => { for (let i = 0; i < JN; i++) { const q = i / JN, t = (clock * .55 + q * 7.31) % 1, a = i * 2.4, r = t * h * .22; dp.setXYZ(j * JN + i, x + Math.cos(a) * r, .3 + 4 * h * t * (1 - t), z + Math.sin(a) * r); } }); dp.needsUpdate = true;
    }
    return { step, trains, cars };
  }
  return { sky, create };
})();
