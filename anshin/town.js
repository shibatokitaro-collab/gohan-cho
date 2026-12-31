/* 架空の街を組み立てる：少し曲がった碁盤目の道、家、施設、駅、川、山 */
const Town = (() => {
  const T = THREE, { rnd, rgb, Buf, orient, cap, ribbon, boxes } = Kit, { Pen, Many } = Parts;
  const NU = 11, NV = 8, R = rnd(2024);
  const pos = (u, v) => [(u - 5) * 105 + 24 * Math.sin(v * .9 + .4) + 10 * Math.sin(u * 1.3), (v - 3.5) * 92 + 24 * Math.sin(u * .62) + 7 * Math.sin(v * 1.7 + u * .3)];
  const width = (d, u, v) => ((d === 'h' ? v === 4 : u === 5) ? 9 : 5.4), SIDE = 2.4;

  /* ---- 道のつながり ---- */
  const edges = [], id = (u, v) => v * NU + u, adj = Array.from({ length: NU * NV }, () => []);
  function edge(d, u, v) {
    const p = []; for (let i = 0; i <= 10; i++) p.push(d === 'h' ? pos(u + i / 10, v) : pos(u, v + i / 10));
    const L = [0]; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const e = { i: edges.length, d, u, v, p, L, len: L[10], a: id(u, v), b: d === 'h' ? id(u + 1, v) : id(u, v + 1), w: width(d, u, v) }; edges.push(e); adj[e.a].push([e.b, e]); adj[e.b].push([e.a, e]);
  }
  for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { if (u < NU - 1) edge('h', u, v); if (v < NV - 1) edge('v', u, v); }
  const findE = (d, u, v) => edges.find((e) => e.d === d && e.u === u && e.v === v);
  function on(e, s) { s = Math.max(0, Math.min(e.len, s)); let i = 0; while (i < 9 && e.L[i + 1] < s) i++; const a = e.p[i], b = e.p[i + 1], l = e.L[i + 1] - e.L[i], t = (s - e.L[i]) / l; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }; }
  const part = (e, s0, s1) => { const o = [on(e, s0)], up = s1 > s0; const k = e.L.map((l, i) => i).filter((i) => (up ? e.L[i] > s0 && e.L[i] < s1 : e.L[i] < s0 && e.L[i] > s1)); if (!up) k.reverse(); for (const i of k) o.push({ x: e.p[i][0], z: e.p[i][1] }); o.push(on(e, s1)); return o.map((q) => [q.x, q.z]); };
  function dist(P) { // P={e,s} から各交差点まで
    const D = new Float64Array(NU * NV).fill(1e9), from = [], open = new Set([P.e.a, P.e.b]); D[P.e.a] = P.s; D[P.e.b] = P.e.len - P.s;
    while (open.size) { let n = -1; for (const k of open) if (n < 0 || D[k] < D[n]) n = k; open.delete(n); for (const [m, e] of adj[n]) if (D[n] + e.len < D[m] - 1e-6) { D[m] = D[n] + e.len; from[m] = [n, e]; open.add(m); } }
    return { D, from };
  }
  function route(A, B) {
    let pts, len; const { D, from } = dist(A), va = D[B.e.a] + B.s, vb = D[B.e.b] + B.e.len - B.s;
    if (A.e === B.e) { pts = part(A.e, A.s, B.s); len = Math.abs(A.s - B.s); }
    else { let n = va < vb ? B.e.a : B.e.b; len = Math.min(va, vb); const segs = [part(B.e, n === B.e.a ? 0 : B.e.len, B.s)]; while (from[n]) { const [m, e] = from[n]; segs.unshift(part(e, m === e.a ? 0 : e.len, m === e.a ? e.len : 0)); n = m; } segs.unshift(part(A.e, A.s, n === A.e.a ? 0 : A.e.len)); pts = segs.flat(); }
    return { pts: [A.door, ...pts, B.door].filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > .05), len: len + 2 * 6 };
  }

  /* ---- 敷地 ---- */
  function lot(e, t, side, w, d, back) { const s = e.len * t, q = on(e, s), nx = -q.dz * side, nz = q.dx * side, k = e.w / 2 + SIDE + back + d / 2, f = k - d / 2; return { e, s, x: q.x + nx * k, z: q.z + nz * k, X: [q.dx, q.dz], F: [-nx, -nz], w, d, door: [q.x + nx * f, q.z + nz * f] }; }
  const at = (o, a, b) => [o.x + o.X[0] * a + o.F[0] * b, o.z + o.X[1] * a + o.F[1] * b];
  const rect = (o, w, d, a = 0, b = 0) => orient([[at(o, a - w / 2, b - d / 2), at(o, a + w / 2, b - d / 2), at(o, a + w / 2, b + d / 2), at(o, a - w / 2, b + d / 2)]]);
  function face(b, pts, c, m) { // 外向きになるように張る
    const [p, q, r] = pts, n = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])];
    const L = n[0] * (p[0] - m[0]) + n[1] * (p[1] - m[1]) + n[2] * (p[2] - m[2]) < 0 ? pts.slice().reverse() : pts; for (let i = 1; i + 1 < L.length; i++) b.tri(L[0], L[i], L[i + 1], c);
  }
  /* 看板の文字：1枚の絵にまとめて描き、建物に貼る */
  class Signs {
    constructor() { this.L = []; this.b = new Buf(); }
    add(pen, text, x, y, d, w, h, c) { const key = text + c, i = this.L.findIndex((q) => q.key === key), n = i < 0 ? this.L.push({ key, text, c }) - 1 : i, u = n % 2 / 2, v = 1 - Math.floor(n / 2) / 20, N = pen.dn(0, 0, 1), id = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, q]) => this.b.v(...pen.pt(x + a * w, y + q * h, d), ...N, [1, 1, 1], [u + (a * .996 + .002) / 2, v - (1 - q) / 20, 0, 0])); this.b.i.push(id[0], id[1], id[2], id[0], id[2], id[3]); }
    build(scene) {
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 1920; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
      const draw = () => { this.L.forEach((q, n) => { const x = n % 2 * 512, y = Math.floor(n / 2) * 96; g.fillStyle = q.c; g.fillRect(x, y, 512, 96); g.fillStyle = '#fffdf6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 62px "Zen Maru Gothic","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif'; const w = g.measureText(q.text).width; g.save(); g.translate(x + 256, y + 51); g.scale(Math.min(1, 480 / w), 1); g.fillText(q.text, 0, 0); g.restore(); }); t.needsUpdate = true; }; draw(); document.fonts?.load('700 62px "Zen Maru Gothic"', this.L.map((q) => q.text).join('')).then(draw, () => {});
      const G = this.b.mesh(null).geometry, A = G.attributes.aux, uv = new Float32Array(A.count * 2); for (let i = 0; i < A.count; i++) { uv[i * 2] = A.getX(i); uv[i * 2 + 1] = A.getY(i); } G.setAttribute('uv', new T.BufferAttribute(uv, 2)); const m = new T.MeshStandardMaterial({ map: t, roughness: .55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .05 }); scene.add(new T.Mesh(G, m)); return m;
    }
  }
  function build(scene, low) {
    const U = Kit.U, fp = new Pen(), pb = new Buf(), solids = [], houses = [], places = {}, trees = [], lamps = [], poles = [], parked = [], extra = {}, sets = [], signs = new Signs();
    const add = (o, name) => { const s = { ...o, h: o.h, name }; solids.push(s); return s; };
    const clear = (x, z, r) => solids.every((q) => Math.hypot(q.x - x, q.z - z) > r + q.rad);
    /* 建物の正面（+z）を道に向ける。m は敷地の右と建物の右が同じ向きなら1 */
    const face3 = (o) => { o.m = o.F[1] * o.X[0] - o.F[0] * o.X[1] > 0 ? 1 : -1; return o; }, stand = (o, f) => fp.frame(o.x, 0, o.z, o.F[1], -o.F[0], f), turn = (o) => Math.atan2(o.F[0], o.F[1]);

    /* 施設：入口の上に名前。医療と介護の場所 */
    const board = (o, text, x, y, d, h, c) => { const w = h * 5.33; stand(o, () => { fp.box(x - w / 2 - .06, y - .06, d - .12, x + w / 2 + .06, y + h + .06, d, rgb(c)); signs.add(fp, text, x - w / 2, y, d + .012, w, h, c); }); };
    for (const [k, p] of Object.entries(PLACES)) {
      const [d, u, v, t, side] = p.at, [w, dep, fl] = p.size, o = face3(lot(findE(d, u, v), t, side, w, dep, k === 'hospital' ? 22 : 9)), c = rgb(p.color); let f; const tiled = fl === 1 || k === 'group' || k === 'shoki'; stand(o, () => { f = Houses.facility(fp, w, dep, fl, c, { roof: tiled && (k === 'kayoi' ? 'gable' : 'hip'), big: !['group', 'hospital'].includes(k), wall: { group: '#eadfc9', shoki: '#efe3cf', kayoi: '#efe6d2' }[k] }); });
      o.h = f.H + (tiled ? 3 : .6); o.rad = Math.hypot(w, dep) / 2 + 3; board(o, p.name, 0, 3.4, dep / 2 + 2.95, k === 'hospital' ? 1.1 : .72, p.color);
      cap(pb, rect(o, w + 5, dep + (k === 'hospital' ? 40 : 14), 0, k === 'hospital' ? 9 : 4), .05, rgb('#cdbfa6'), [2, 0, 0, 0]);
      if (k === 'hospital') { stand(o, () => { fp.frame(0, f.H, 0, 1, 0, () => { Houses.body(fp, -8, 0, 24, 14, 0, 6.6, { f: Array.from({ length: 6 }, (_, i) => ({ x: 1.2 + i * 3.8, y: 1.2, w: 2.6, h: 1.6, type: 'win' })), b: [], l: [], r: [] }, 0, 0, rgb('#f1ece1')); fp.box(-20.2, 6.2, -7.2, 4.2, 7.4, 7.2, c, 0, 0, 'u'); fp.box(14, .1, -6.5, 27, .9, 6.5, Parts.CONC, 9); }); }); board(o, p.name, -8, f.H + 3.6, 7.05, 1.9, p.color); for (let i = -4; i < 5; i++) if (Math.abs(i) > 1) parked.push([...at(o, i * 3, dep / 2 + 13), o]); }
      else { const n = Math.min(3, Math.floor(w / 7)); for (let i = 0; i < n; i++) if (w / 2 - 1.5 - i * 2.9 > f.cw / 2 + 1.3) parked.push([...at(o, w / 2 - 1.5 - i * 2.9, dep / 2 + 4.4), o]); }
      { const [sx, sz] = at(o, -w / 2 + 1.5, dep / 2 + 6.8), q = { ...o, x: sx, z: sz }; stand(q, () => { fp.box(-.9, 0, -.12, .9, 3.0, .12, rgb('#efeadf')); fp.box(-.9, 2.2, -.13, .9, 3.0, .13, c); fp.box(-1, 0, -.25, 1, .18, .25, Parts.CONC, 9); }); }
      places[k] = add(o, p.name); places[k].key = k;
    }
    /* 学校と公園 */
    { const o = face3(lot(findE('h', 8, 1), .5, 1, 54, 13, 34)); extra.school = { ...o, h: 11, door: at(o, 0, 38) }; o.h = 11.4; o.rad = 32; stand(o, () => Houses.facility(fp, 54, 13, 3, rgb('#8d7b62'), { wall: '#e6ddcb' })); board(o, '小学校', 0, 3.4, 9.45, .9, '#6d5f4c'); add(o, '小学校'); cap(pb, rect(o, 62, 30, 0, 22), .05, rgb('#d2b98d'), [3, 0, 0, 0]); for (let i = -5; i < 6; i++) trees.push([...at(o, i * 6, 38), i % 2 ? 0 : 2]); }
    { const [x, z] = pos(2.5, 5.5); solids.push({ x, z, rad: 36, w: 0, d: 0, h: 0, X: [1, 0], F: [0, 1] }); const c = (r, n, k = 1) => orient([Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.283) * r * (1 + .1 * Math.sin(i * 1.3)), z + Math.sin(i / n * 6.283) * r * k])]); cap(pb, c(35, 26), .05, rgb('#8aa65a'), [4, 0, 0, 0]); cap(pb, c(26, 26), .09, rgb('#cdbfa6'), [3, 0, 0, 0]); cap(pb, c(22.5, 26), .13, rgb('#88a558'), [4, 0, 0, 0]); for (let i = 0; i < 26; i++) { const a = R() * 6.28, r = i < 18 ? 29 + R() * 5 : R() * 18; trees.push([x + Math.cos(a) * r, z + Math.sin(a) * r, i % 3 ? 0 : 2]); } }

    /* 家：道に面してならべる。形は houses.js の6種、色はここから選ぶ */
    const WALL = ['#efe8da', '#e6dccb', '#d9cdb9', '#f4f1ea', '#cfc4b4', '#e9dfd2', '#c9b9a2', '#dcd8cf'], WALL2 = ['#8e979c', '#5c6468', '#f1efe9', '#a59885', '#746a60'], ROOF = ['#4b5058', '#5b4a42', '#3f4a5a', '#6e5348', '#55595c', '#7a5f50'], TILE = ['#4d565e', '#555b60', '#464d57', '#6b5348'], ACC = ['#6f4a34', '#8a6a50', '#b08a68', '#54453a', '#9a7450'], SHOP = ['#2f6b4f', '#a33d3a', '#2f4f7a', '#c9743a', '#6b4a7a', '#4a5a3a'], NAMES = ['青果', 'クリーニング', '理容', 'パン', '生花', '文具', 'そば処', '喫茶', '電器', '酒店', '書店', '和菓子'];
    const pick = (L) => L[Math.floor(R() * L.length)], TY = Houses.TYPES, byType = TY.map(() => []), flats = {}, ports = [], GX = [-2.7, -2.7, 1.6, -2.4, 2.95, 2.4]; let shopN = 0;
    for (const e of edges) for (const side of [-1, 1]) for (let s = 13; s < e.len - 11; s += 13.6) {
      if ((e.d === 'h' && ((e.v === 0 && side < 0) || (e.v === 7 && side > 0 && e.u > 3 && e.u < 6)))) if (R() < .35 || e.v === 7) continue;
      const main = e.w > 8, apt = main ? R() < .5 : R() < .05, ty = [0, 1, 2, 3, 4, 5, 0, 1, 2, 4][Math.floor(R() * 10)], K = TY[ty], w = apt ? 11 : K.w, d = apt ? 10 : K.d, o = face3(lot(e, s / e.len, side, w, d, apt ? 1.9 : 2.9 + R() * 1.2)); o.rad = apt ? 7 : 6.4;
      if (!clear(o.x, o.z, o.rad)) continue;
      const it = { x: o.x, z: o.z, a: turn(o), S: Math.floor(R() * 90) }; o.s = s;
      if (apt) { const n = 2 + Math.floor(R() * 3), k = n + (main ? 's' : 'a'), c = pick(SHOP); it.W = rgb(pick(WALL)); it.D = rgb(c); (flats[k] ||= []).push(it); o.h = 3.6 + (n - 1) * 2.95; if (main) stand(o, () => signs.add(fp, NAMES[shopN++ % NAMES.length], -4.9, 2.99, 5.3, 2.4, .45, c)); }
      else { o.h = K.h; it.W = rgb(ty === 3 || ty === 5 ? pick(WALL2) : pick(WALL)); it.R = rgb(ty === 1 || ty === 4 ? pick(TILE) : pick(ROOF)); it.D = rgb(ty === 5 ? pick(['#a07a55', '#e9e4d8', '#6b7276']) : pick(ACC)); byType[ty].push(it); o.door = at(o, GX[ty] * o.m, d / 2 + .9); o.ty = ty; o.dc = it.D; cap(pb, rect(o, w + 3.4, d + 5.2, 0, .4), .045, rgb(pick(['#b9ad94', '#aeb083', '#c0b7a4'])), [R() < .5 ? 3 : 4, 0, 0, 0]); }
      const H = add(o, '家'); H.house = !apt; if (H.house) houses.push(H);
    }
    for (const o of houses) { // 家の横に車、裏に木
      const c = o.s + o.m * (o.w / 2 + 1.5), [x, z] = at(o, o.m * (o.w / 2 + 1.5), -.2), free = (x, z, r) => solids.every((q) => { if (q === o || !q.w) return true; const a = x - q.x, b = z - q.z; return Math.abs(a * q.X[0] + b * q.X[1]) > q.w / 2 + r || Math.abs(a * q.F[0] + b * q.F[1]) > q.d / 2 + r; });
      if (c > 9.6 && c < o.e.len - 9.6 && free(x, z, 2.4) && R() < .72) { parked.push([...at(o, o.m * (o.w / 2 + 1.5), .3 + R() * .6), o]); if (R() < .45) ports.push({ x, z, a: turn(o) }); }
      if (R() < .5) { const [a, b] = at(o, -o.m * (o.w / 2 + 1.1), -o.d / 2 + 1.2); if (free(a, b, 1.2)) trees.push([a, b, 3]); } if (R() < .5) { const [a, b] = at(o, (R() - .5) * o.w, -o.d / 2 - 3); if (free(a, b, 2)) trees.push([a, b, R() < .5 ? 3 : 0]); }
    }
    const many = (hi, lo, m, L, near, o) => { if (L.length) sets.push(new Many(scene, hi, lo, m, L, low ? near * .7 : near, o)); };
    TY.forEach((t, i) => many(t.make(new Pen(false)), t.make(new Pen(true)), Parts.mat, byType[i], 110)); for (const [k, L] of Object.entries(flats)) many(Houses.flats(+k[0], k[1] === 's', false), Houses.flats(+k[0], k[1] === 's', true), Parts.mat, L, 95); many(Houses.port(false), Houses.port(true), Parts.mat, ports, 110);

    /* 街区の内側：庭と畑 */
    const garden = []; for (let u = 0; u < NU - 1; u++) for (let v = 0; v < NV - 1; v++) for (let i = 0; i < 7; i++) {
      const [x, z] = pos(u + .27 + R() * .46, v + .27 + R() * .46); if (!clear(x, z, 3)) continue; const r = R();
      if (r < .4) { const a = R() < .5 ? 0 : .3, w = 7 + R() * 7, d = 5 + R() * 5; if (clear(x, z, w * .6)) garden.push([x, z, a, w, d]); } else trees.push([x, z, r < .6 ? 0 : 3]); }

    /* 地面 */
    const E = 3600, base = new Buf(); cap(base, [[[-E, -E], [E, -E], [E, E], [-E, E]]], 0, rgb('#9aa873'), [4, 0, 0, 0]); scene.add(base.mesh(Kit.ground));
    const flat = (n) => { const m = Kit.ground.clone(); m.onBeforeCompile = Kit.ground.onBeforeCompile; m.customProgramCacheKey = Kit.ground.customProgramCacheKey; m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -n * 6; return m; };
    const layer = (b, n) => { const m = b.mesh(flat(n)); m.renderOrder = n; scene.add(m); return m; };
    const lb = new Buf(), blk = []; for (let u = 0; u < NU; u++) blk.push(pos(u, 0)); for (let v = 1; v < NV; v++) blk.push(pos(NU - 1, v)); for (let u = NU - 2; u >= 0; u--) blk.push(pos(u, NV - 1)); for (let v = NV - 2; v > 0; v--) blk.push(pos(0, v));
    cap(lb, orient([blk]), .02, rgb('#a9ab7e'), [4, 0, 0, 0]);
    const paddy = ['#a9b763', '#94a955', '#b9b46a', '#8a9f58', '#a08d62']; for (let i = -13; i < 14; i++) for (let j = 0; j < 7; j++) if (R() < .8) { const x = i * 74, z = 500 + j * 62; cap(lb, orient([[[x, z], [x + 70, z], [x + 70, z + 58], [x, z + 58]]]), .02, rgb(paddy[Math.floor(R() * 5)]), [4, 0, 0, 0]); }
    for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = -6; j < 7; j++) if (R() < .75) { const x = sx * (770 + i * 78) - (sx < 0 ? 72 : 0), z = j * 60; cap(lb, orient([[[x, z], [x + 72, z], [x + 72, z + 56], [x, z + 56]]]), .02, rgb(paddy[Math.floor(R() * 5)]), [4, 0, 0, 0]); }
    for (const [x, z, a, w, d] of garden) { const o = { x, z, X: [Math.cos(a), Math.sin(a)], F: [-Math.sin(a), Math.cos(a)] }; cap(pb, rect(o, w, d), .04, rgb('#94a765'), [4, 0, 0, 0]); for (let k = -d / 2 + 1; k < d / 2; k += 1.5) cap(pb, rect(o, w - 1, .7, 0, k), .09, rgb('#7b6146'), [3, 0, 0, 0]); }
    layer(lb, 1); layer(pb, 2);
    const wb = new Buf(), rb = new Buf(), mb = new Buf(), round = (b, x, z, r, y, c, k) => cap(b, [Array.from({ length: 14 }, (_, i) => [x + Math.cos(i / 14 * 6.283) * r, z + Math.sin(i / 14 * 6.283) * r])], y, c, k);
    for (const e of edges) { ribbon(wb, e.p, e.w + SIDE * 2, .06, rgb('#c3b7a2'), [1, 0, 0, 0]); ribbon(rb, e.p, e.w, .1, rgb('#5d5e60'), [0, 0, 0, 0]); if (e.w > 8) { for (let s = 9; s < e.len - 11; s += 8) ribbon(mb, part(e, s, s + 4), .16, .12, rgb('#e6e2d6'), [0, 0, 0, 0]); } }
    adj.forEach((a, n) => { const [x, z] = pos(n % NU, Math.floor(n / NU)), w = Math.max(...a.map(([, e]) => e.w)); round(wb, x, z, w / 2 + SIDE, .06, rgb('#c3b7a2'), [1, 0, 0, 0]); round(rb, x, z, w / 2, .1, rgb('#5d5e60'), [0, 0, 0, 0]); for (const [, e] of a) if (e.w > 8 || w > 8) { const s = e.a === n ? w / 2 + 3 : e.len - w / 2 - 3; for (let q = -e.w / 2 + .5; q < e.w / 2; q += .95) { const A = on(e, s - 1.5), B = on(e, s + 1.5); ribbon(mb, [[A.x - A.dz * q, A.z + A.dx * q], [B.x - B.dz * q, B.z + B.dx * q]], .45, .12, rgb('#e6e2d6'), [0, 0, 0, 0]); } } });
    /* 駅と線路、川 */
    const [sx] = pos(5, 7), RZ = 440, [px, pz] = pos(5, 7); { const e = findE('v', 5, 6); extra.station = { e, s: e.len, x: sx, z: RZ - 12, X: [1, 0], F: [0, -1], w: 34, d: 8, h: 7, door: [sx, RZ - 20] }; } ribbon(wb, [[px, pz], [px, RZ - 26]], 16, .06, rgb('#c3b7a2'), [1, 0, 0, 0]); cap(wb, orient([[[sx - 42, RZ - 52], [sx + 42, RZ - 52], [sx + 42, RZ - 14], [sx - 42, RZ - 14]]]), .06, rgb('#cdbfa6'), [2, 0, 0, 0]); ribbon(rb, [[px, pz], [px, RZ - 38]], 8, .1, rgb('#5d5e60'), [0, 0, 0, 0]); round(rb, sx, RZ - 38, 11, .1, rgb('#5d5e60'), [0, 0, 0, 0]); round(mb, sx, RZ - 38, 4.5, .14, rgb('#88a558'), [4, 0, 0, 0]);
    ribbon(wb, [[-E, RZ], [E, RZ]], 11, .06, rgb('#8d8274'), [3, 0, 0, 0]); for (const k of [-2.6, 2.6]) for (const r of [-.7, .7]) ribbon(rb, [[-1800, RZ + k + r], [1800, RZ + k + r]], .14, .2, rgb('#c9c6c0'), [2, 0, 0, 0]);
    const river = Array.from({ length: 41 }, (_, i) => { const z = -1500 + i * 75; return [-690 + 34 * Math.sin(z * .005) - Math.max(0, z - 700) * .1, z]; }); ribbon(wb, river, 52, .05, rgb('#8ba05a'), [4, 0, 0, 0]);
    layer(wb, 3); layer(rb, 4); layer(mb, 5); const vb = new Buf(); ribbon(vb, river, 32, .12, [1, 1, 1], [0, 0, -1, 0]); const wm = Kit.water.clone(); wm.onBeforeCompile = Kit.water.onBeforeCompile; wm.customProgramCacheKey = () => 'river'; wm.polygonOffset = true; wm.polygonOffsetFactor = -5; wm.polygonOffsetUnits = -30; const rm = vb.mesh(wm); rm.renderOrder = 5; scene.add(rm);
    { const o = face3({ x: sx, z: RZ - 10.5, X: [1, 0], F: [0, -1], w: 34, d: 8, rad: 20, h: 7 }); stand(o, () => Houses.facility(fp, 34, 8, 1, rgb('#6e5348'), { roof: 'gable', big: 1, wall: '#e9e0cf' })); board(o, '駅', 0, 3.4, 6.95, .85, '#5b4438'); add(o, '駅'); fp.frame(sx, 0, RZ + 8.2, 1, 0, () => { fp.box(-45, 0, -2, 45, 1, 2, Parts.CONC, 9); fp.box(-45, 1, -2, 45, 1.02, -1.6, rgb('#e2b93b')); fp.box(-30, 4.3, -2.3, 30, 4.45, 2.2, rgb('#dfe0dc'), 3); for (let i = -4; i < 5; i++) { fp.box(i * 7 - .1, 1, .3, i * 7 + .1, 4.3, .5, rgb('#8b8f8e')); if (i % 2) fp.box(i * 7 - 1, 1.4, .9, i * 7 + 1, 1.48, 1.4, rgb('#b98d5f'), 6); } }); fp.frame(-688 + 34 * Math.sin(RZ * .005), 0, RZ, 1, 0, () => fp.box(-30, .5, -5.5, 30, 1.4, 5.5, rgb('#8f938f'), 9)); }
    scene.add(fp.mesh(Parts.mat, { cast: true })); const signMat = signs.build(scene);

    /* 丘と山 */
    const hills = new Buf(), hc = rgb('#6f8a48'); const H = [[-420, -640, 330, 95], [60, -760, 420, 130], [560, -660, 330, 90], [980, -520, 320, 80], [-900, -700, 400, 120], [-1500, -300, 420, 110], [1500, -200, 420, 120]];
    const hillY = (x, z) => { let y = 0; for (const [a, b, r, h] of H) { const q = Math.hypot(x - a, z - b) / r; if (q < 1) y += h * (1 - q * q) ** 2; } return y; };
    const G = 46; for (let x = -2000; x < 2000; x += G) for (let z = -1250; z < 220; z += G) { const P = [[x, z], [x + G, z], [x + G, z + G], [x, z + G]].map(([a, b]) => [a, hillY(a, b) - .3, b]); if (P.every((p) => p[1] < 0)) continue; hills.tri(P[0], P[2], P[1], hc, [5, 0, 0, 0]); hills.tri(P[0], P[3], P[2], hc, [5, 0, 0, 0]); }
    scene.add(hills.mesh(Kit.ground, { cast: false })); const mt = new Buf(), rr = rnd(5), M = 96; for (let ring = 0; ring < 2; ring++) { const rad = 2750 + ring * 420, hh = Array.from({ length: M }, (_, i) => 90 + ring * 110 + 110 * Math.abs(Math.sin(i * .37 + ring)) + 70 * rr()); for (let i = 0; i < M; i++) { const a = i / M * 6.2832, b = (i + 1) / M * 6.2832, h0 = hh[i], h1 = hh[(i + 1) % M], c = rgb(ring ? '#8fa3ab' : '#76908a'), p = [Math.cos(a) * rad, -5, Math.sin(a) * rad], q = [Math.cos(b) * rad, -5, Math.sin(b) * rad]; face(mt, [p, q, [q[0], h1, q[2]], [p[0], h0, p[2]]], c, [p[0] * 2, 0, p[2] * 2]); } } scene.add(mt.mesh(Kit.plain));
    for (let i = 0; i < (low ? 700 : 1700); i++) { const h = H[Math.floor(R() * 5)], a = R() * 6.283, r = Math.sqrt(R()) * h[2] * .82, x = h[0] + Math.cos(a) * r, z = h[1] + Math.sin(a) * r; if (z < -375 && clear(x, z, 3)) trees.push([x, z, 1, hillY(x, z) - .5]); }
    for (const e of edges) if (e.w > 8) for (let s = 13; s < e.len - 10; s += 13) for (const k of [-1, 1]) { const q = on(e, s), w = e.w / 2 + 1.0; trees.push([q.x - q.dz * w * k, q.z + q.dx * w * k, 4]); }
    /* 大通りは街灯、住宅地は電柱（街灯つき）と電線 */
    const posts = []; for (const e of edges) if (e.w > 8) for (let s = 19.5, k = 1; s < e.len - 8; s += 26, k = -k) { const q = on(e, s), w = e.w / 2 + .5, nx = -q.dz * k, nz = q.dx * k; posts.push({ x: q.x + nx * w, z: q.z + nz * w, a: Math.atan2(-nx, -nz) }); lamps.push([q.x + nx * w, q.z + nz * w, 5.6]); }
    const wires = []; const lines = {}; for (const e of edges) if (e.w < 8) for (let s = 14; s < e.len - 12; s += 31) { const q = on(e, s), w = e.w / 2 + 2.05, p = { x: q.x - q.dz * w, z: q.z + q.dx * w, a: Math.atan2(q.dz, -q.dx), dx: q.dx, dz: q.dz }; poles.push(p); lamps.push([p.x, p.z, 4.9]); (lines[e.d + (e.d === 'h' ? e.v : e.u)] ||= []).push(p); }
    for (const L of Object.values(lines)) for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1], l = Math.hypot(a.x - b.x, a.z - b.z); if (l > 62) continue; for (const [f, y] of [[-.75, 8.62], [0, 8.62], [.75, 8.62], [.18, 6.5], [.18, 6.2]]) { const P = (p) => [p.x - p.dz * f, y, p.z + p.dx * f], A = P(a), B = P(b), n = 7; for (let j = 0; j < n; j++) for (const t of [j / n, (j + 1) / n]) wires.push(A[0] + (B[0] - A[0]) * t, y - l * .018 * 4 * t * (1 - t), A[2] + (B[2] - A[2]) * t); } }
    { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(wires, 3)); const w = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0x2a2c2e, transparent: true, opacity: .75 })); w.frustumCulled = false; scene.add(w); extra.wires = w; }
    const pole = (lo) => { const p = new Pen(lo), c = rgb('#a8a69f'), m = rgb('#6d7072'); p.post(0, 0, 0, 9.1, .15, c, 9); p.box(-1, 8.35, -.05, 1, 8.45, .05, m); p.box(-.6, 7.6, -.05, .6, 7.68, .05, m); if (!lo) for (const x of [-.75, 0, .75]) p.post(x, 0, 8.45, 8.62, .05, rgb('#e8e6df')); p.post(.38, .1, 7.0, 7.85, .24, rgb('#b9bcbb')); p.box(-.03, 5.05, 0, .03, 5.1, .95, m); p.box(-.12, 4.93, .6, .12, 5.03, 1.1, m); p.box(-.1, 4.9, .65, .1, 4.94, 1.05, rgb('#ffe2b0'), 14); if (!lo) { p.box(-.16, 1.2, -.16, .16, 1.9, .16, rgb('#d9b23a'), 0); p.box(-.165, 1.35, -.165, .165, 1.5, .165, rgb('#222')); p.box(-.165, 1.65, -.165, .165, 1.8, .165, rgb('#222')); } return p.geo(); };
    const post = (lo) => { const p = new Pen(lo), m = rgb('#4a4f52'); p.post(0, 0, 0, 5.8, .07, m); p.post(0, 0, 0, .5, .12, m); p.box(-.03, 5.7, 0, .03, 5.77, 1.3, m); p.box(-.14, 5.66, .7, .14, 5.75, 1.45, m); p.box(-.11, 5.63, .75, .11, 5.665, 1.4, rgb('#ffe2b0'), 14); return p.geo(); };
    many(pole(false), pole(true), Parts.mat, poles, 90); many(post(false), post(true), Parts.mat, posts, 90);

    /* 木 */
    const TL = Trees.KINDS.map(() => []); for (const [x, z, k, y = 0] of trees) { const g = .8 + R() * .25; TL[k].push({ x, y, z, a: R() * 6.28, s: .85 + R() * .4, sy: .9 + R() * .25, W: [g * (.95 + R() * .12), g, g * (.9 + R() * .1)] }); }
    TL.forEach((L, k) => many(Trees.geo(k, k === 1), Trees.geo(k, true), Trees.mat(), L, k === 1 ? 0 : k === 3 ? 70 : 95, k === 1 ? {} : { depth: Trees.depth() }));
    /* とめてある車 */
    const KS = ['kei', 'compact', 'minivan', 'sedan'], CL = KS.map(() => []); parked.forEach(([x, z, o]) => { const k = [0, 0, 0, 1, 1, 2, 2, 3][Math.floor(R() * 8)]; CL[k].push({ x, z, y: .1, a: Math.atan2(-o.F[0], -o.F[1]), W: rgb(pick(Cars.PAINT)), R: [0, 0, 0] }); }); KS.forEach((k, i) => many(Cars.geo(k, 0), Cars.geo(k, 1), Cars.mat(k), CL[i], 62, { far: 420 }));
    const update = (cam) => { for (const s of sets) if (s.near || !s.done) { s.update(cam); s.done = 1; } };
    return { extra, U, lampMat: Kit.lampMat, solids, houses, places, lamps, trees, edges, on, route, dist, part, signMat, update, poles, pos, adj, RZ, sx };
  }
  return { build };
})();
