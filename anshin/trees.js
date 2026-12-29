/* 木：幹と枝に、葉のかたまりの絵（その場で描く）を何十枚も重ねる。遠くは丸い形だけにする */
const Trees = (() => {
  const T = THREE, { rnd, rgb, Buf } = Kit;
  let tex = null;
  function leaf() {
    if (tex) return tex; const c = document.createElement('canvas'), S = 256, g = c.getContext('2d'), r = rnd(77); c.width = c.height = S;
    for (let i = 0; i < 150; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 104, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, l = 150 + i * .7 * (.4 + r() * .6); g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = `rgb(${l},${l},${l * .93})`; g.beginPath(); g.moveTo(-17, 0); g.quadraticCurveTo(-3, -11, 17, 0); g.quadraticCurveTo(-3, 11, -17, 0); g.fill(); g.strokeStyle = 'rgba(60,60,50,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.stroke(); g.restore(); }
    tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4; return tex;
  }
  /* 種類: [かたまり[x,y,z,半径,つぶれ,色]], 幹の高さ, 太さ, 色, 葉の枚数 */
  const KINDS = [
    { b: [[0, 4.6, 0, 1.9, .9, '#7f9c4c'], [1.1, 4.0, .6, 1.4, .85, '#6f8f44'], [-1.0, 4.2, -.5, 1.4, .85, '#88a552'], [.1, 5.7, .1, 1.3, .9, '#92ad58']], h: 3.9, t: .16, c: '#6b5a4a', n: 190 },
    { b: [[0, 6, 0, 3.6, 1.05, '#5d7d40']], h: 4, t: .3, c: '#54483b', n: 0 },
    { b: [[0, 4.4, 0, 1.9, .8, '#f0c3cb'], [1.5, 3.8, .5, 1.5, .8, '#ebb4be'], [-1.4, 3.9, -.4, 1.5, .8, '#f4d0d6'], [.2, 5.1, -.9, 1.3, .8, '#eebcc6']], h: 3.3, t: .2, c: '#5f4d44', n: 210 },
    { b: [[0, 2.2, 0, 1.0, 1.25, '#72924a'], [.3, 1.6, .2, .8, 1, '#668640']], h: 1.5, t: .07, c: '#6b5a4a', n: 90 },
    { b: [[0, 5.3, 0, 1.7, 1.25, '#6d8c46'], [.7, 4.3, .5, 1.3, 1, '#7a984e'], [-.7, 4.5, -.4, 1.3, 1, '#648240'], [0, 6.9, 0, 1.1, 1.1, '#86a254']], h: 4.2, t: .15, c: '#75685a', n: 190 },
  ];
  function limb(b, p, q, r0, r1, c, n = 6) { const d = q.map((v, i) => v - p[i]), l = Math.hypot(...d), u = Math.abs(d[1] / l) > .9 ? [1, 0, 0] : [0, 1, 0], x = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], xl = Math.hypot(...x), X = x.map((v) => v / xl), Z = [(d[1] * X[2] - d[2] * X[1]) / l, (d[2] * X[0] - d[0] * X[2]) / l, (d[0] * X[1] - d[1] * X[0]) / l], id = []; for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, N = [0, 1, 2].map((k) => X[k] * Math.cos(a) + Z[k] * Math.sin(a)); id.push(b.v(p[0] + N[0] * r0, p[1] + N[1] * r0, p[2] + N[2] * r0, ...N, c, [-1, -1, 0, 0]), b.v(q[0] + N[0] * r1, q[1] + N[1] * r1, q[2] + N[2] * r1, ...N, c, [-1, -1, 0, 0])); } for (let i = 0; i < n; i++) { const a = id[i * 2], e = id[i * 2 + 1], f = id[i * 2 + 2], g = id[i * 2 + 3]; b.i.push(a, f, e, f, g, e); } }
  function geo(kind, lo) {
    const K = KINDS[kind], b = new Buf(), r = rnd(kind * 31 + 5), top = [.08, K.h, .05]; limb(b, [0, 0, 0], top, K.t, K.t * .55, rgb(K.c), lo ? 5 : 8);
    if (!lo) K.b.forEach(([x, y, z, q]) => limb(b, [.05, K.h * .72, .03], [x * .7, y - q * .1, z * .7], K.t * .5, K.t * .16, rgb(K.c), 5));
    const V = K.b.reduce((s, q) => s + q[3] ** 2, 0);
    for (const [x, y, z, R, sy, col] of K.b) {
      const c = rgb(col), tint = (h, k) => c.map((v) => v * (.62 + .5 * h) * k);
      if (lo || !K.n) { const g = new T.IcosahedronGeometry(1, kind === 1 ? 2 : K.b.findIndex((q) => q[0] === x && q[1] === y) < 2 ? 1 : 0), p = g.attributes.position; const j = (X, Y, Z) => 1 + .13 * Math.sin(X * 5.1 + x + kind) * Math.sin(Y * 4.3 + y) + .1 * Math.sin(Z * 6.7 + X * 3); for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), k = j(X, Y, Z) * (K.n ? 1.08 : 1); b.i.push(b.v(x + X * R * k, y + Y * R * sy * k, z + Z * R * k, X, Y * .8 + .25, Z, tint((Y + 1) / 2, .84), [-1, -1, 1, 0])); } continue; }
      const n = Math.round(K.n * R * R / V); for (let i = 0; i < n; i++) {
        const u = 1 - 2 * (i + .5) / n, a = i * 2.39996 + r(), s = Math.sqrt(1 - u * u), d = [Math.cos(a) * s, u, Math.sin(a) * s], q = R * (.66 + .36 * r()), P = [x + d[0] * q, y + d[1] * q * sy, z + d[2] * q], w = (.52 + .34 * r()) * Math.min(1, .55 + R * .28), e = [d[0] + (r() - .5) * 1.1, d[1] + (r() - .5) * 1.1, d[2] + (r() - .5) * 1.1], l = Math.hypot(...e), E = e.map((v) => v / l), A = Math.abs(E[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let X = [A[1] * E[2] - A[2] * E[1], A[2] * E[0] - A[0] * E[2], A[0] * E[1] - A[1] * E[0]]; const xl = Math.hypot(...X); X = X.map((v) => v / xl); const Y = [E[1] * X[2] - E[2] * X[1], E[2] * X[0] - E[0] * X[2], E[0] * X[1] - E[1] * X[0]], ro = r() * 6.28, co = Math.cos(ro) * w, si = Math.sin(ro) * w, C = tint((d[1] + 1) / 2, .82 + .34 * r()), id = [];
        for (const [g, h] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const m = g * co - h * si, o = g * si + h * co, N = [d[0], d[1] * .8 + .3, d[2]], nl = Math.hypot(...N); id.push(b.v(P[0] + X[0] * m + Y[0] * o, P[1] + X[1] * m + Y[1] * o, P[2] + X[2] * m + Y[2] * o, N[0] / nl, N[1] / nl, N[2] / nl, C, [(g + 1) / 2, (h + 1) / 2, 2, 0])); } b.i.push(id[0], id[1], id[2], id[0], id[2], id[3]);
      }
    } return b.mesh(null).geometry;
  }
  let m = null, dm = null;
  const vs = (s, dep) => { s.uniforms.uLeaf = { value: leaf() }; s.uniforms.uTime = Kit.U.time; s.vertexShader = `attribute vec4 aux;varying vec4 vA;uniform float uTime;${dep ? '' : 'varying vec3 vL;'}
    ${dep ? '' : '#ifdef USE_INSTANCING\nattribute vec3 iW;\n#endif'}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvA=aux;${dep ? '' : 'vL=position;'}
    #ifdef USE_INSTANCING
    {float ph=instanceMatrix[3].x*.3+instanceMatrix[3].z*.2;transformed.xz+=sin(uTime*1.1+ph+position.y)*.018*max(0.,position.y-1.)*vec2(1.,.6);if(aux.z>1.5)transformed+=normal*.03*sin(uTime*2.3+ph+position.x*3.+position.y*2.);}
    ${dep ? '' : 'if(aux.z>.5)vColor*=iW;'}
    #endif`); };
  function mat() {
    if (m) return m; m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .95, envMapIntensity: .45, side: T.DoubleSide });
    m.onBeforeCompile = (s) => { vs(s); s.fragmentShader = 'varying vec4 vA;varying vec3 vL;uniform sampler2D uLeaf;\n' + Kit.NOISE + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if(vA.z>1.5){vec4 t=texture2D(uLeaf,vA.xy);if(t.a<.45)discard;diffuseColor.rgb*=.35+.95*t.rgb;}else if(vA.z>.5){vec3 q=vL*3.4;float n=(vn(q.xy+3.)+vn(q.yz+7.)+vn(q.zx+11.))/3.;n=n*.6+.4*(vn(q.xy*2.7)+vn(q.zy*2.7)+vn(q.xz*2.7))/3.;diffuseColor.rgb*=.12+1.7*n;}else diffuseColor.rgb*=.75+.5*vn(vL.xy*vec2(14.,3.));`).replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); }; m.customProgramCacheKey = () => 'tree'; return m;
  }
  function depth() { if (dm) return dm; dm = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); dm.onBeforeCompile = (s) => { vs(s, true); s.fragmentShader = 'varying vec4 vA;uniform sampler2D uLeaf;\n' + s.fragmentShader.replace('#include <map_fragment>', 'if(vA.z>1.5&&texture2D(uLeaf,vA.xy).a<.45)discard;'); }; dm.customProgramCacheKey = () => 'tree-d'; return dm; }
  return { KINDS, geo, mat, depth };
})();
