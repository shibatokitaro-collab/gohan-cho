/* 架空の街を組み立てる：少し曲がった碁盤目の道、家、施設、駅、川、山 */
const Town = (() => {
  const T = THREE, { rnd, rgb, Buf, orient, cap, walls, ribbon, slab, boxes } = Kit;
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
  function roof(b, o, w, d, y, h, c, hip, wall) { // 切妻・寄棟
    const long = w >= d, A = (l, s, yy) => { const [x, z] = long ? at(o, l, s) : at(o, s, l); return [x, yy, z]; }, L = Math.max(w, d) / 2, S = Math.min(w, d) / 2, e = .55, k = h / S, m = [o.x, y - .4, o.z], yl = y - e * k, r = hip ? L - S * .9 : L + e;
    for (const s of [1, -1]) face(b, [A(-L - e, s * (S + e), yl), A(L + e, s * (S + e), yl), A(r, 0, y + h), A(-r, 0, y + h)], c, m);
    for (const s of [1, -1]) hip ? face(b, [A(s * (L + e), S + e, yl), A(s * (L + e), -S - e, yl), A(s * r, 0, y + h)], c, m) : face(b, [A(s * L, S, y), A(s * L, -S, y), A(s * L, 0, y + h)], wall, m);
    const under = c.map((v) => v * .6); for (const s of [1, -1]) { const P = [A(-L - e, s * (S + e), yl), A(L + e, s * (S + e), yl), A(r, 0, y + h), A(-r, 0, y + h)].map(([x, yy, z]) => [x, yy - .12, z]); face(b, P, under, [o.x, y + h * 3, o.z]); }
  }

  function build(scene, low) {
    const U = Kit.U, fb = new Buf(), pb = new Buf(), solids = [], houses = [], places = {}, trees = [], lamps = [], parked = [], extra = {};
    const add = (o, name) => { const s = { ...o, h: o.h, name }; solids.push(s); return s; };
    const box = (o, w, d, y0, y1, c, st, seed, bay, fl, top, a = 0, bb = 0, v0 = 0) => { const r = rect(o, w, d, a, bb); walls(fb, r, y0, y1, c, st, seed, bay, fl, v0); if (top) cap(fb, r, y1, top); };
    const clear = (x, z, r) => solids.every((q) => Math.hypot(q.x - x, q.z - z) > r + q.rad);

    /* 施設：白い建物に、それぞれの色の屋根と帯 */
    const white = rgb('#f3efe6');
    for (const [k, p] of Object.entries(PLACES)) {
      const [d, u, v, t, side] = p.at, [w, dep, fl] = p.size, o = lot(findE(d, u, v), t, side, w, dep, k === 'hospital' ? 22 : 9), c = rgb(p.color), h = fl * 3.6 + .6; o.h = h; o.rad = Math.hypot(w, dep) / 2 + 3;
      box(o, w, dep, 0, h, white, 1, u * 7 + v, 3.2, fl, null, 0, 0, 1);
      if (fl === 1 || k === 'group' || k === 'shoki') { roof(fb, o, w, dep, h, Math.min(w, dep) * .28, c, k !== 'kayoi', white); }
      else { box(o, w + .5, dep + .5, h - .9, h + .7, c, -1, 0, 3, 1, rgb('#cfcac0')); cap(fb, rect(o, w + .5, dep + .5), h - .9, c, undefined, true); }
      box(o, Math.min(9, w * .42), 4, 3, 3.35, c, -1, 0, 3, 1, c, 0, dep / 2 + 2); cap(fb, rect(o, Math.min(9, w * .42), 4, 0, dep / 2 + 2), 3, c, undefined, true);
      for (const s of [-1, 1]) box(o, .22, .22, 0, 3, white, -1, 0, 3, 1, null, s * Math.min(4.1, w * .19), dep / 2 + 3.7);
      cap(pb, rect(o, w + 5, dep + (k === 'hospital' ? 40 : 14), 0, k === 'hospital' ? 9 : 4), .05, rgb('#cdbfa6'), [2, 0, 0, 0]);
      if (k === 'hospital') { box(o, 24, 18, h, h + 7.2, white, 1, 3, 3.2, 2, rgb('#cfcac0'), -8, 0, 1); box(o, 24.4, 18.4, h + 6.4, h + 7.8, c, -1, 0, 3, 1, rgb('#cfcac0'), -8, 0); box(o, 13, 13, h, h + .5, rgb('#8d9294'), -1, 0, 3, 1, rgb('#5d6b63'), 20, 0); for (let i = -4; i < 5; i++) if (Math.abs(i) > 1) parked.push([...at(o, i * 3, dep / 2 + 13), o]); }
      else { const n = Math.min(3, Math.floor(w / 7)); for (let i = 0; i < n; i++) parked.push([...at(o, w / 2 - 1.5 - i * 2.9, dep / 2 + 4.6), o]); }
      const [sx, sz] = at(o, -w / 2 + 1.5, dep / 2 + 6.5); box({ ...o, x: sx, z: sz }, 2.2, .3, 0, 3.4, c, -1, 0, 3, 1, c);   // 看板
      places[k] = add(o, p.name); places[k].key = k;
    }
    /* 学校と公園 */
    { const o = lot(findE('h', 8, 1), .5, 1, 54, 13, 34); extra.school = { ...o, h: 11, door: at(o, 0, 38) }; o.h = 11.4; o.rad = 32; box(o, 54, 13, 0, 11.4, rgb('#e6ddcb'), 1, 4, 3.3, 3, rgb('#b9b3a7'), 0, 0, 1); add(o, '小学校'); cap(pb, rect(o, 62, 30, 0, 22), .05, rgb('#d2b98d'), [3, 0, 0, 0]); for (let i = -5; i < 6; i++) trees.push([...at(o, i * 6, 38), 0]); }
    { const [x, z] = pos(2.5, 5.5); solids.push({ x, z, rad: 36, w: 0, d: 0, h: 0, X: [1, 0], F: [0, 1] }); const c = (r, n, k = 1) => orient([Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.283) * r * (1 + .1 * Math.sin(i * 1.3)), z + Math.sin(i / n * 6.283) * r * k])]); cap(pb, c(35, 26), .05, rgb('#8aa65a'), [4, 0, 0, 0]); cap(pb, c(26, 26), .09, rgb('#cdbfa6'), [3, 0, 0, 0]); cap(pb, c(22.5, 26), .13, rgb('#88a558'), [4, 0, 0, 0]); for (let i = 0; i < 26; i++) { const a = R() * 6.28, r = i < 18 ? 29 + R() * 5 : R() * 18; trees.push([x + Math.cos(a) * r, z + Math.sin(a) * r, i % 3 ? 0 : 2]); } }

    /* 家：道に面してならべる */
    const WALL = ['#efe8da', '#e6dccb', '#d9cdb9', '#f4f1ea', '#cfc4b4', '#e9dfd2', '#c9b9a2', '#dcd8cf'], ROOF = ['#4b5058', '#5b4a42', '#3f4a5a', '#6e5348', '#55595c', '#7a5f50'];
    for (const e of edges) for (const side of [-1, 1]) for (let s = 13; s < e.len - 11; s += 13.6) {
      if ((e.d === 'h' && ((e.v === 0 && side < 0) || (e.v === 7 && side > 0 && e.u > 3 && e.u < 6)))) if (R() < .35 || e.v === 7) continue;
      const main = e.w > 8, apt = main ? R() < .5 : R() < .05, w = apt ? 11 : 7.6 + R() * 2.2, d = apt ? 10 : 6.8 + R() * 1.8, o = lot(e, s / e.len, side, w, d, apt ? 1.5 : 2.6 + R() * 1.6); o.rad = apt ? 7 : 6.1;
      if (!clear(o.x, o.z, o.rad)) continue;
      const c = rgb(WALL[Math.floor(R() * WALL.length)]), fl = apt ? 2 + Math.floor(R() * 3) : R() < .16 ? 1 : 2, h = fl * 2.9 + .3; o.h = h + 1.5; const seed = Math.floor(R() * 900);
      if (apt) { box(o, w, d, 0, h, c, main ? 5 : 6, seed, 2.7, fl, rgb('#a7a299')); o.h = h; }
      else { box(o, w, d, 0, h, c, 6, seed, 2.5, fl, null); roof(fb, o, w, d, h, 1.7 + R() * .7, rgb(ROOF[Math.floor(R() * ROOF.length)]), R() < .45, c); box(o, 2, 1.1, 2.35, 2.5, rgb('#6b6259'), -1, 0, 3, 1, rgb('#6b6259'), -w * .18, d / 2 + .5); if (R() < .4) parked.push([...at(o, w / 2 - .6, d / 2 + 1.4), o]); if (R() < .55) trees.push([...at(o, -w / 2 - .2, d / 2 + 1.7), 3]); if (R() < .5) trees.push([...at(o, (R() - .5) * w, -d / 2 - 3), R() < .5 ? 3 : 0]); }
      const H = add(o, '家'); H.house = !apt; if (H.house) houses.push(H);
    }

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
    { const o = { x: sx, z: RZ - 10.5, X: [1, 0], F: [0, -1], w: 34, d: 8, rad: 20, h: 7 }; box(o, 34, 8, 0, 5.4, rgb('#e9e0cf'), 5, 8, 3, 1, null); roof(fb, o, 34, 8, 5.4, 2.2, rgb('#6e5348'), false, rgb('#e9e0cf')); add(o, '駅'); slab(fb, rect({ ...o, z: RZ + 8.2 }, 90, 4), 0, 1, rgb('#c4bfb5')); slab(fb, rect({ ...o, z: RZ + 8.2 }, 60, 4.4), 4.4, 4.7, rgb('#e3ded2')); for (let i = -4; i < 5; i++) box({ ...o, x: sx + i * 7, z: RZ + 8.6 }, .2, .2, 1, 4.4, rgb('#8b8f8e'), -1, 0, 3, 1, null); slab(fb, rect({ ...o, x: -688 + 34 * Math.sin(RZ * .005), z: RZ }, 60, 11), .5, 1.4, rgb('#8f938f')); }
    scene.add(fb.mesh(Kit.facade, { cast: true }));

    /* 丘と山 */
    const hills = new Buf(), hc = rgb('#6f8a48'); const H = [[-420, -640, 330, 95], [60, -760, 420, 130], [560, -660, 330, 90], [980, -520, 320, 80], [-900, -700, 400, 120], [-1500, -300, 420, 110], [1500, -200, 420, 120]];
    const hillY = (x, z) => { let y = 0; for (const [a, b, r, h] of H) { const q = Math.hypot(x - a, z - b) / r; if (q < 1) y += h * (1 - q * q) ** 2; } return y; };
    const G = 46; for (let x = -2000; x < 2000; x += G) for (let z = -1250; z < 220; z += G) { const P = [[x, z], [x + G, z], [x + G, z + G], [x, z + G]].map(([a, b]) => [a, hillY(a, b) - .3, b]); if (P.every((p) => p[1] < 0)) continue; hills.tri(P[0], P[2], P[1], hc, [5, 0, 0, 0]); hills.tri(P[0], P[3], P[2], hc, [5, 0, 0, 0]); }
    scene.add(hills.mesh(Kit.ground, { cast: false })); const mt = new Buf(), rr = rnd(5), M = 96; for (let ring = 0; ring < 2; ring++) { const rad = 2750 + ring * 420, hh = Array.from({ length: M }, (_, i) => 90 + ring * 110 + 110 * Math.abs(Math.sin(i * .37 + ring)) + 70 * rr()); for (let i = 0; i < M; i++) { const a = i / M * 6.2832, b = (i + 1) / M * 6.2832, h0 = hh[i], h1 = hh[(i + 1) % M], c = rgb(ring ? '#8fa3ab' : '#76908a'), p = [Math.cos(a) * rad, -5, Math.sin(a) * rad], q = [Math.cos(b) * rad, -5, Math.sin(b) * rad]; face(mt, [p, q, [q[0], h1, q[2]], [p[0], h0, p[2]]], c, [p[0] * 2, 0, p[2] * 2]); } } scene.add(mt.mesh(Kit.plain));
    for (let i = 0; i < (low ? 700 : 1700); i++) { const h = H[Math.floor(R() * 5)], a = R() * 6.283, r = Math.sqrt(R()) * h[2] * .82, x = h[0] + Math.cos(a) * r, z = h[1] + Math.sin(a) * r; if (z < -375 && clear(x, z, 3)) trees.push([x, z, 1, hillY(x, z) - .5]); }
    for (const e of edges) if (e.w > 8) for (let s = 8; s < e.len - 6; s += 12) for (const k of [-1, 1]) { const q = on(e, s), w = e.w / 2 + 1.3; trees.push([q.x - q.dz * w * k, q.z + q.dx * w * k, 3]); }
    for (const e of edges) for (let s = 14, k = 1; s < e.len - 8; s += 30, k = -k) { const q = on(e, s + (e.w > 8 ? 6 : 0)), w = e.w / 2 + 1.9; lamps.push([q.x - q.dz * w * k, q.z + q.dx * w * k]); }

    /* 木 */
    const blob = (parts, th, tw, tc) => { const b = new Buf(); for (const [x, y, z, r, sy, col] of parts) { const g = new T.IcosahedronGeometry(1, low ? 1 : 2), p = g.attributes.position, c = rgb(col), q = rnd(Math.round(x * 31 + y * 17 + 9)), jit = new Map(), P = (i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join(); if (!jit.has(k)) jit.set(k, .86 + q() * .28); const j = jit.get(k); return [x + p.getX(i) * r * j, y + p.getY(i) * r * sy * j, z + p.getZ(i) * r * j]; }; for (let i = 0; i < p.count; i += 3) { const A = P(i), B = P(i + 1), C = P(i + 2), s = .74 + .3 * ((A[1] + B[1] + C[1]) / 3 - y + r * sy) / (2 * r * sy); b.tri(A, B, C, c.map((v) => v * s)); } } walls(b, orient([Array.from({ length: 5 }, (_, i) => [Math.cos(i * 1.2566) * tw, Math.sin(i * 1.2566) * tw])]), 0, th, rgb(tc)); return b.mesh(null).geometry; };
    const TG = [blob([[0, 5.2, 0, 2.5, 1, '#86a354'], [1.2, 4.3, .6, 1.7, .9, '#789649']], 4, .17, '#6b5a4a'), blob([[0, 6, 0, 3.8, 1.05, '#5d7d40']], 4, .3, '#54483b'), blob([[0, 4.8, 0, 2.7, .95, '#e9b9bf'], [1.4, 4.1, .5, 1.8, .9, '#e3aab3']], 3.6, .2, '#5f4d44'), blob([[0, 2.3, 0, 1.15, 1.25, '#7d9b4c']], 1.6, .08, '#6b5a4a')];
    const treeMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: .35 }), m4 = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), V = (x, y, z) => new T.Vector3(x, y, z), col = new T.Color();
    TG.forEach((g, k) => { const L = trees.filter((t) => t[2] === k), m = new T.InstancedMesh(g, treeMat, L.length); L.forEach(([x, z, , y = 0], i) => { const s = .8 + R() * .45; m4.compose(V(x, y, z), Q.setFromAxisAngle(UP, R() * 6.28), V(s, s * (.9 + R() * .25), s)); m.setMatrixAt(i, m4); m.setColorAt(i, col.setHSL(0, 0, .8 + R() * .2)); }); m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); });
    const inst = (g, mat, L, cast = true) => { const m = new T.InstancedMesh(g, mat, L.length); L.forEach(([x, z, o, y = .08], i) => { m4.compose(V(x, y, z), Q.setFromAxisAngle(UP, o ? Math.atan2(-o.F[0], -o.F[1]) : 0), V(1, 1, 1)); m.setMatrixAt(i, m4); }); m.castShadow = cast; m.computeBoundingSphere(); scene.add(m); return m; };
    /* 車：横から見た形を幅方向に押し出し、角を丸める。前は -z。kind: car / van / ambulance */
    const carG = (c, band, kind = 'car') => {
      const b = new Buf(), put = (g, col, x = 0, y = 0, z = 0) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal, k = b.p.length / 3, cc = rgb(col); for (let i = 0; i < p.count; i++) { b.v(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z, n.getX(i), n.getY(i), n.getZ(i), cc, [0, 0, -1, 0]); b.i.push(k + i); } };
      const side = (P, w, col, r = .05) => { const s = new T.Shape(); P.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y))); const g = new T.ExtrudeGeometry(s, { depth: w - r * 2, bevelSize: r, bevelThickness: r, bevelSegments: low ? 1 : 2, steps: 1 }).translate(0, 0, -w / 2 + r).rotateY(-Math.PI / 2); put(g, col); };
      const wheel = (x, z, r) => { put(new T.CylinderGeometry(r, r, .22, low ? 10 : 14).rotateZ(Math.PI / 2), '#18191b', x, r, z); put(new T.CylinderGeometry(r * .62, r * .62, .235, low ? 7 : 10).rotateZ(Math.PI / 2), '#b9bdc0', x, r, z); }, box = (w, h, d, x, y, z, col) => put(new T.BoxGeometry(w, h, d), col, x, y, z);
      if (kind === 'car') {
        side([[-1.98, .3], [-2, .62], [-1.86, .78], [-1.05, .9], [1.8, .95], [1.98, .82], [1.98, .3], [1.6, .22], [-1.6, .22]], 1.68, c, .08); side([[-1, .9], [-.42, 1.4], [1.25, 1.42], [1.78, .92]], 1.46, '#26323a', .07); side([[-.38, 1.4], [-.3, 1.46], [1.15, 1.47], [1.25, 1.41]], 1.36, c, .04);
        for (const q of [-1, 1]) { for (const z of [-1.22, 1.22]) wheel(q * .76, z, .31); box(.34, .13, .06, q * .56, .66, -2.06, '#f4f3ea'); box(.3, .14, .06, q * .58, .74, 2.05, '#a3221c'); box(.05, .5, .09, q * .72, 1.16, .42, c); box(.14, .1, .08, q * .86, .98, -.62, c); }
        if (band) box(1.8, .12, 2.6, 0, .6, .1, band);
      } else {
        const L = kind === 'van' ? 2.35 : 2.6, H = kind === 'van' ? 2.05 : 2.25; side([[-L, .34], [-L - .02, .95], [-L + .3, 1.12], [-L + .85, H - .06], [-L + 1.05, H], [L - .1, H], [L, H - .15], [L, .34], [L - .3, .26], [-L + .3, .26]], 1.86, c, .09);
        side([[-L + .24, 1.13], [-L + .8, H - .2], [-L + 1.7, H - .2], [-L + 1.7, 1.13]], 1.92, '#26323a', .03); if (kind === 'van') side([[-L + 1.85, 1.13], [-L + 1.85, H - .25], [L - .3, H - .25], [L - .3, 1.13]], 1.92, '#26323a', .03);
        const f = new T.BoxGeometry(1.56, .98, .04).rotateX(.56); put(f, '#26323a', 0, 1.56, -L + .46); box(1.95, .17, L * 2 - .5, 0, .8, .12, band); for (const q of [-1, 1]) { for (const z of [-L + .85, L - .85]) wheel(q * .84, z, .35); box(.3, .16, .06, q * .66, .78, -L - .1, '#f4f3ea'); box(.12, .4, .06, q * .8, 1.05, L + .09, '#a3221c'); }
        if (kind === 'ambulance') { box(1.5, .17, .32, 0, H + .16, -L + 1.35, '#ff2d1c'); box(1.2, .12, .24, 0, H + .14, L - .3, '#ff2d1c'); }
      } return b.mesh(null).geometry; };
    const pm = inst(carG('#ffffff'), Kit.plain, parked), paint = ['#f2f2f0', '#e6e2da', '#8c9196', '#2a3350', '#7a2f2c', '#c9ccce', '#506a5a']; parked.forEach((_, i) => pm.setColorAt(i, col.set(paint[Math.floor(R() * paint.length)])));
    inst(boxes([[0, 0, 0, .12, 4.6, .12, '#5b5f60'], [0, 4.6, 0, .5, .08, .5, '#5b5f60']]), Kit.plain, lamps.map((p) => [...p, null])); inst(boxes([[0, 4.2, 0, .3, .4, .3, '#fff']]), Kit.lampMat, lamps.map((p) => [...p, null]), false);
    return { extra, U, lampMat: Kit.lampMat, solids, houses, places, lamps, trees, edges, on, route, dist, part, carG, pos, adj, RZ, sx };
  }
  return { build };
})();
