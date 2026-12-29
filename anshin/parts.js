/* 建物の部品：窓・戸・屋根・細かな金物。材質はシェーダーで描く（画像は使わない）
   材質の番号: 0塗装 1横張りの外壁 2タイル 3金属屋根 4瓦 5平板の屋根材 6木の板 7ガラス 13店や施設の素通しガラス 8ブロック塀 9コンクリート 10障子や曇りガラス 11生け垣 12シャッター 14明かり
   tint: 0そのまま 1壁の色 2屋根の色 3差し色（建物ごとに変わる） */
const Parts = (() => {
  const T = THREE, { rgb, Buf, NOISE, U } = Kit;
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, envMapIntensity: .6 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNight = U.night;
    s.vertexShader = `attribute vec4 aux;varying vec4 vA;flat varying float vS;varying vec3 vL;
      #ifdef USE_INSTANCING
      attribute vec3 iW;attribute vec3 iR;attribute vec3 iD;attribute float iS;
      #endif\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vA=aux;vL=position;vS=0.;
      #ifdef USE_INSTANCING
      vS=iS;if(aux.w>2.5)vColor*=iD;else if(aux.w>1.5)vColor*=iR;else if(aux.w>.5)vColor*=iW;
      #else
      vS=3.;
      #endif`);
    s.fragmentShader = 'uniform float uNight;varying vec4 vA;flat varying float vS;varying vec3 vL;\n' + NOISE + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      float k=floor(vA.z+.5),H=0.,gls=0.,rgh=.85,mtl=0.;vec2 g=vA.xy;vec3 glow=vec3(0);float fd=1.-smoothstep(45.,150.,length(vViewPosition));
      float grime=vn(vec2(g.x*.9+vS,g.y*.35))*.6+vn(g*3.1+vS)*.4;
      if(k<.5){diffuseColor.rgb*=.95+.09*grime;}
      else if(k<1.5){float y=g.y/.22,f=fract(y);H=min(f*6.,1.-f)*.012*fd;diffuseColor.rgb*=.94+.1*grime+.05*(h21(vec2(floor(y),vS))-.5)*fd;diffuseColor.rgb*=1.-.42*(1.-smoothstep(0.,.07+fwidth(y),f))*fd;diffuseColor.rgb*=1.-.25*line(g.x/3.,.0025)*fd;}
      else if(k<2.5){vec2 t=g/vec2(.24,.075);t.x+=.5*mod(floor(t.y),2.);float j=max(line(t.x,.03),line(t.y,.07));diffuseColor.rgb*=.9+.2*(h21(floor(t)+vS)-.4)*fd+.08*grime;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.68,j*fd);H=-j*.006*fd;}
      else if(k<3.5){float x=g.x/.42,j=line(x,.045);H=j*.03*fd;rgh=.42;mtl=.25;diffuseColor.rgb*=.93+.12*grime;diffuseColor.rgb*=1.-.3*line(x+.07,.03)*fd;}
      else if(k<4.5){vec2 t=g/vec2(.265,.235);float w=fract(t.x),r=fract(t.y);float cv=w<.68?-.35*sin(w/.68*3.1416):sin((w-.68)/.32*3.1416);H=(cv*.035+min(r*7.,1.-r)*.028)*fd;rgh=.5;diffuseColor.rgb*=.86+.28*(h21(floor(t)+vS)-.4)*fd+.12*grime;diffuseColor.rgb*=1.-.55*(smoothstep(.86,1.,r))*fd;diffuseColor.rgb*=1.+.22*cv*fd;}
      else if(k<5.5){vec2 t=g/vec2(.5,.19);t.x+=.37*mod(floor(t.y),3.);float r=fract(t.y);H=min(r*7.,1.-r)*.012*fd;rgh=.75;diffuseColor.rgb*=.88+.26*(h21(floor(t)+vS)-.4)*fd+.1*grime;diffuseColor.rgb*=1.-.4*max(smoothstep(.88,1.,r),line(t.x,.012))*fd;}
      else if(k<6.5){float x=g.x/.115,c=floor(x);diffuseColor.rgb*=.8+.34*h21(vec2(c,vS))*fd+.16*vn(vec2(g.x*42.,g.y*1.7+c*3.));diffuseColor.rgb*=1.-.55*line(x,.05)*fd;H=-line(x,.06)*.006*fd;rgh=.7;}
      else if(k<7.5){gls=1.;vec2 c=floor(g),f=fract(g);float h=h21(c+vS*1.7),h2=h21(c.yx*3.1+vS);float edge=h<.55?.16+.2*h2:.62;float cur=1.-smoothstep(edge-.03,edge+.03,min(f.x,1.-f.x)*(h<.12?.2:1.));float fold=.62+.3*sin(f.x*95.+3.*sin(f.y*3.+h*9.))*fd;vec3 cloth=mix(vec3(.62,.6,.55),vec3(.42,.47,.44),step(.7,h2))*fold*.42;
        vec3 inr=mix(vec3(.035,.042,.048),vec3(.09,.08,.07),smoothstep(.1,0.,f.y));diffuseColor.rgb=mix(inr,cloth,cur*step(h,.86));rgh=.045;mtl=.12;float lit=step(h21(c*2.3+vS*.7+.5),.52);glow=vec3(1.,.72,.42)*lit*(mix(.85,.5*fold+.25,cur)*(.65+.35*f.y));}
      else if(k<8.5){vec2 t=g/vec2(.4,.2);t.x+=.5*mod(floor(t.y),2.);float j=max(line(t.x,.018),line(t.y,.035));diffuseColor.rgb*=.86+.16*(h21(floor(t)+vS)-.4)*fd+.2*grime;diffuseColor.rgb*=1.-.35*j*fd;H=-j*.008*fd;}
      else if(k<9.5){diffuseColor.rgb*=.86+.22*grime;}
      else if(k<10.5){gls=.5;vec2 f=fract(g*vec2(3.,4.));diffuseColor.rgb*=1.-.25*max(line(g.x*3.,.03),line(g.y*4.,.03))*fd;rgh=.35;glow=vec3(1.,.76,.48)*step(h21(floor(g)+vS*1.3),.7)*.9;}
      else if(k<11.5){vec2 q=vec2(vL.x+vL.z,vL.y);float n=vn(q*9.)*.5+vn(q*23.)*.5;diffuseColor.rgb*=.45+1.05*n;H=n*.07*fd;rgh=1.;}
      else if(k<12.5){float y=g.y/.07;H=abs(fract(y)-.5)*.012*fd;diffuseColor.rgb*=.92+.1*grime;diffuseColor.rgb*=1.-.3*line(y,.12)*fd;rgh=.5;mtl=.2;}
      else if(k<13.5){gls=1.;vec2 f=fract(g);float sh=floor(f.y*5.+.15),it=h21(vec2(floor(f.x*13.+sh*3.),sh)+floor(g)+vS);vec3 room=mix(vec3(.13,.115,.095),vec3(.055,.05,.045),f.y);vec3 good=mix(vec3(.3,.22,.14),vec3(.18,.27,.2),step(.5,it))*(.35+.8*it);float on2=step(fract(f.y*5.+.15),.28+.5*it)*step(.08,fract(f.x*13.+sh*3.))*step(f.y,.62);diffuseColor.rgb=mix(room,good,on2*.75*fd);diffuseColor.rgb*=1.-.6*step(.93,fract(f.y*5.+.15))*step(f.y,.7);rgh=.045;mtl=.1;glow=vec3(1.,.8,.55)*(.55+diffuseColor.rgb*2.4);}
      else glow=diffuseColor.rgb*2.2;
      if(k!=7.&&k<13.)diffuseColor.rgb*=mix(.74,1.,smoothstep(-.1,.8,vL.y));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mtl;')
      .replace('#include <normal_fragment_maps>', `if(H!=0.){vec3 sx=dFdx(vViewPosition),sy=dFdy(vViewPosition);sx=-sx;sy=-sy;vec3 r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);vec3 gr=sign(dt)*(dFdx(H)*r1+dFdy(H)*r2);gr/=max(abs(dt),1e-9);gr*=min(1.,.55/max(length(gr),1e-4));normal=normalize(normal-gr);}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glow*uNight*(gls>.75?1.05:.8);');
  };
  mat.customProgramCacheKey = () => 'parts';

  /* 壁に向かって右=x・上=y・手前=d の枠で部品を置くペン */
  class Pen extends Buf {
    constructor(lo) { super(); this.lo = lo; this.o = [0, 0, 0]; this.r = [1, 0]; }
    /* o:原点 r:右の向き（xz）。手前の向き n=(-r.z, r.x)… 右×上 */
    frame(x, y, z, rx, rz, f) { const s = [this.o, this.r], R = this.r, X = [this.o[0] + R[0] * x - R[1] * z, this.o[1] + y, this.o[2] + R[1] * x + R[0] * z]; this.o = X; this.r = [R[0] * rx - R[1] * rz, R[1] * rx + R[0] * rz]; f(); [this.o, this.r] = s; }
    pt(x, y, d) { const [a, b] = this.r; return [this.o[0] + a * x - b * d, this.o[1] + y, this.o[2] + b * x + a * d]; }
    dn(x, y, d) { const [a, b] = this.r; return [a * x - b * d, y, b * x + a * d]; }
    /* 4点は手前から見て左下から反時計まわり */
    quad(P, c, k = 0, t = 0, uv) {
      const [a, b, e] = P, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], w = P[P.length - 1], vx = w[0] - a[0], vy = w[1] - a[1], vz = w[2] - a[2]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l); const N = this.dn(...n);
      const id = P.map((q, i) => this.v(...this.pt(...q), ...N, c, [...(uv ? uv[i] : [q[0] * Math.abs(n[2]) + q[2] * Math.abs(n[0]) + (Math.abs(n[1]) > .9 ? q[0] : 0), Math.abs(n[1]) > .9 ? q[2] : q[1]]), k, t])); for (let i = 1; i + 1 < id.length; i++) this.i.push(id[0], id[i], id[i + 1]);
    }
    box(x0, y0, d0, x1, y1, d1, c, k = 0, t = 0, skip = '') {
      if (this.lo && (x1 - x0) * (y1 - y0) + (d1 - d0) * (y1 - y0) + (x1 - x0) * (d1 - d0) < .7) return; const has = (s) => !skip.includes(s);
      if (has('f')) this.quad([[x0, y0, d1], [x1, y0, d1], [x1, y1, d1], [x0, y1, d1]], c, k, t); if (has('b')) this.quad([[x1, y0, d0], [x0, y0, d0], [x0, y1, d0], [x1, y1, d0]], c, k, t);
      if (has('r')) this.quad([[x1, y0, d1], [x1, y0, d0], [x1, y1, d0], [x1, y1, d1]], c, k, t); if (has('l')) this.quad([[x0, y0, d0], [x0, y0, d1], [x0, y1, d1], [x0, y1, d0]], c, k, t);
      if (has('t')) this.quad([[x0, y1, d1], [x1, y1, d1], [x1, y1, d0], [x0, y1, d0]], c, k, t); if (has('u')) this.quad([[x0, y0, d0], [x1, y0, d0], [x1, y0, d1], [x0, y0, d1]], c, k, t);
    }
    post(x, d, y0, y1, r, c, k = 0, t = 0) { if (this.lo) { if (r > .05) this.box(x - r, y0, d - r, x + r, y1, d + r, c, k, t); return; } const N = 8, P = (i) => [x + Math.cos(i / N * 6.2832) * r, d + Math.sin(i / N * 6.2832) * r]; for (let i = 0; i < N; i++) { const [a, b] = P(i + 1), [e, f] = P(i); this.quad([[a, y0, b], [e, y0, f], [e, y1, f], [a, y1, b]], c, k, t); } this.quad(Array.from({ length: N }, (_, i) => { const [a, b] = P(-i); return [a, y1, b]; }), c, k, t); }
    /* 開口つきの壁。holes: {x,y,w,h,type}（xは左下） */
    wall(w, h, holes, c, k, t, y0 = 0) {
      if (this.lo) { this.quad([[0, y0, 0], [w, y0, 0], [w, h, 0], [0, h, 0]], c, k, t); for (const o of holes) this.fill(o); return; }
      const xs = [...new Set([0, w, ...holes.flatMap((o) => [o.x, o.x + o.w])])].sort((a, b) => a - b), ys = [...new Set([y0, h, ...holes.flatMap((o) => [o.y, o.y + o.h])])].sort((a, b) => a - b);
      for (let j = 0; j + 1 < ys.length; j++) { let from = null; for (let i = 0; i < xs.length; i++) { const mx = (xs[i] + xs[i + 1]) / 2, my = (ys[j] + ys[j + 1]) / 2, open = i + 1 >= xs.length || holes.some((o) => mx > o.x && mx < o.x + o.w && my > o.y && my < o.y + o.h); if (!open && from === null) from = xs[i]; if (open && from !== null) { this.quad([[from, ys[j], 0], [xs[i], ys[j], 0], [xs[i], ys[j + 1], 0], [from, ys[j + 1], 0]], c, k, t); from = null; } } }
      for (const o of holes) { const D = -(o.deep || .1), { x, y } = o, X = x + o.w, Y = y + o.h, q = c.map((v) => v * .82); this.quad([[x, y, D], [X, y, D], [X, y, 0], [x, y, 0]].reverse().map((p) => p), q, 0, t); this.quad([[x, Y, 0], [X, Y, 0], [X, Y, D], [x, Y, D]].reverse(), q, 0, t); this.quad([[x, y, 0], [x, y, D], [x, Y, D], [x, Y, 0]], q, 0, t); this.quad([[X, y, D], [X, y, 0], [X, Y, 0], [X, Y, D]], q, 0, t); this.fill(o); }
    }
    /* 窓や戸の中身 */
    fill(o) {
      const { x, y, w, h } = o, D = this.lo ? .015 : -(o.deep || .1), S = o.sash || SASH, f = o.f || .045, X = x + w, Y = y + h, id = Math.round(x * 3 + y * 11 + (this.sd = (this.sd || 0) + 1)), pane = (a, b, e, g, d, i, k = 7, c = [1, 1, 1]) => this.quad([[a, b, d], [e, b, d], [e, g, d], [a, g, d]], c, k, 0, k === 7 || k === 13 || k === 10 ? [[i + .001, id], [i + .999, id], [i + .999, id + .999], [i + .001, id + .999]] : undefined), bar = (a, b, e, g, d0, d1, c = S) => this.box(a, b, d0, e, g, d1, c, 0, 0, 'b');
      if (o.type === 'door') { this.quad([[x, y, D], [X, y, D], [X, Y, D], [x, Y, D]], o.c || WOOD, 6, o.t || 0); if (this.lo) return; bar(x, y, x + .05, Y, D, D + .05); bar(X - .05, y, X, Y, D, D + .05); bar(x, Y - .05, X, Y, D, D + .05); pane(x + .16, y + .35, x + .3, Y - .3, D + .012, 0, 10, [.75, .8, .8]); this.box(X - .17, y + .85, D, X - .13, y + 1.3, D + .06, METAL); return; }
      if (o.type === 'shutter') { this.quad([[x, y, D], [X, y, D], [X, Y, D], [x, Y, D]], o.c || [.62, .63, .62], 12); return; }
      if (o.type === 'koshi') { pane(x, y, X, Y, D, 0, 10, [.7, .7, .64]); if (this.lo) return; const n = Math.round(w / .09); for (let i = 0; i <= n; i++) bar(x + w * i / n - .012, y, x + w * i / n + .012, Y, D, D + .035, WOOD); bar(x, Y - .06, X, Y, D, D + .05, WOOD); bar(x + w / 2 - .03, y, x + w / 2 + .03, Y, D, D + .05, WOOD); return; }
      const n = o.n || (w > 1.1 ? 2 : 1), slide = o.type !== 'fix'; for (let i = 0; i < n; i++) { const a = x + w * i / n, b = x + w * (i + 1) / n, d = D + (slide && i % 2 && !this.lo ? .03 : 0); pane(a, y, b, Y, d, i, o.frost ? 10 : o.clear ? 13 : 7, o.frost ? [.62, .68, .68] : undefined); if (this.lo) continue; const m = slide ? f * .7 : f * .5; if (i) bar(a - m, y, a + m, Y, d, d + .035); } if (this.lo) return;
      bar(x, y, x + f, Y, D, D + .06); bar(X - f, y, X, Y, D, D + .06); bar(x + f, Y - f, X - f, Y, D, D + .06); bar(x + f, y, X - f, y + f, D, D + .06); if (o.mid) bar(x + f, y + h * o.mid - .025, X - f, y + h * o.mid + .025, D, D + .045);
      if (o.type !== 'fix') this.box(x - .06, y - .05, 0, X + .06, y, .05, S);
      if (o.amado) { this.box(X + .02, y - .03, 0, X + .02 + w * .5, Y + .06, .13, S, 12); this.box(x - .05, Y, 0, X + .02 + w * .5, Y + .1, .16, S); } if (o.hisashi) this.box(x - .15, Y + .12, 0, X + .15, Y + .17, .42, S);
    }
    /* 切妻・寄棟・片流れ。中心(cx,cz)、w=x方向 d=z方向。軒の出 e */
    roof(cx, cz, w, d, y, rise, o = {}) {
      const { hip, k = 5, t = 2, e = .5, c = [1, 1, 1], wall = [1, 1, 1], wk = 0, along = w >= d ? 'x' : 'z', edge = SASH } = o, L = (along === 'x' ? w : d) / 2, S = (along === 'x' ? d : w) / 2, A = (l, s, yy) => (along === 'x' ? [cx + l, yy, cz + s] : [cx + s, yy, cz - l]), K = rise / S, ye = y - e * K, sl = Math.hypot(1, K), H = .15;
      if (o.mono) { const P = (x, z) => [cx + x, y + rise * (.5 - z / d), cz + z], W = w / 2 + e, Z = d / 2 + e; this.quad([P(-W, Z), P(W, Z), P(W, -Z), P(-W, -Z)], c, 3, t); this.quad([P(-W, -Z), P(W, -Z), P(W, Z), P(-W, Z)].map(([a, b, f]) => [a, b - .16, f]), [.86, .85, .82]); for (const [a, b] of [[[-W, Z], [W, Z]], [[W, Z], [W, -Z]], [[W, -Z], [-W, -Z]], [[-W, -Z], [-W, Z]]]) { const p = P(...a), q = P(...b); this.quad([[p[0], p[1] - .16, p[2]], [q[0], q[1] - .16, q[2]], q, p], edge); } for (const s of [-1, 1]) { const T0 = [[s * w / 2, d / 2], [s * w / 2, -d / 2]].map(([a, b]) => [cx + a, cz + b]), p = P(s * w / 2, d / 2), q = P(s * w / 2, -d / 2), V = [[T0[0][0], y - .02, T0[0][1]], [T0[1][0], y - .02, T0[1][1]], [q[0], q[1] - .1, q[2]], [p[0], Math.max(p[1] - .1, y), p[2]]]; this.quad(s > 0 ? V : V.reverse(), wall, wk, 1); } this.quad([[cx + w / 2, y - .02, cz - d / 2], [cx - w / 2, y - .02, cz - d / 2], [cx - w / 2, y + rise - .1, cz - d / 2], [cx + w / 2, y + rise - .1, cz - d / 2]], wall, wk, 1); return; }
      const r = hip ? Math.max(.05, L - S) : L + e * .7, le = hip ? L + e : L + e * .7;
      for (const s of [1, -1]) {
        const E = S + e, slope = E * sl, P = s > 0 ? [A(-le, E, ye), A(le, E, ye), A(r, 0, y + rise), A(-r, 0, y + rise)] : [A(le, -E, ye), A(-le, -E, ye), A(-r, 0, y + rise), A(r, 0, y + rise)]; this.quad(P.map(([a, b, f]) => [a, b + H, f]), c, k, t, [[0, 0], [le * 2, 0], [le + r, slope], [le - r, slope]]); this.quad([...P].reverse(), [.8, .77, .72], this.lo ? 0 : 6);
        const [p, q] = P; this.quad([p, q, [q[0], q[1] + H, q[2]], [p[0], p[1] + H, p[2]]], edge); if (!this.lo) { const m = along === 'x' ? [cx - le, cx + le] : null, y1 = ye + H - .02; if (m) this.box(m[0], y1 - .1, s > 0 ? cz + E : cz - E - .11, m[1], y1, s > 0 ? cz + E + .11 : cz - E, edge); else this.box(s > 0 ? cx + E : cx - E - .11, y1 - .1, cz - le, s > 0 ? cx + E + .11 : cx - E, y1, cz + le, edge); }
        if (hip) { const E2 = [A(s * le, s * E, ye), A(s * le, -s * E, ye), A(s * r, 0, y + rise)], u = Math.hypot(le - r, y + rise - ye); this.quad(E2.map(([a, b, f]) => [a, b + H, f]), c, k, t, [[0, 0], [E * 2, 0], [E, u]]); this.quad([...E2].reverse(), [.8, .77, .72]); this.quad([E2[0], E2[1], [E2[1][0], E2[1][1] + H, E2[1][2]], [E2[0][0], E2[0][1] + H, E2[0][2]]], edge); }
        else { const G = [A(s * L, s * S, y), A(s * L, -s * S, y), A(s * L, 0, y + rise - .02)]; this.quad(G, wall, wk, 1); for (const z of [1, -1]) { const a = A(s * le, z * E, ye), b = A(s * r, 0, y + rise), V = [a, b, [b[0], b[1] + H + .02, b[2]], [a[0], a[1] + H + .02, a[2]]]; this.quad(s * z > 0 ? V : [V[1], V[0], V[3], V[2]], edge); } if (!this.lo) { const g = A(s * L, 0, 0), q = .22; along === 'x' ? this.box(Math.min(g[0], g[0] + s * .04), y + rise * .5, g[2] - q, Math.max(g[0], g[0] + s * .04), y + rise * .5 + .28, g[2] + q, edge, 12) : this.box(g[0] - q, y + rise * .5, Math.min(g[2], g[2] - s * .04), g[0] + q, y + rise * .5 + .28, Math.max(g[2], g[2] - s * .04), edge, 12); } }
      }
      { const b = .13, q = y + rise + H - .05, R = k === 4 ? .22 : .07; along === 'x' ? this.box(cx - r, q, cz - b, cx + r, q + R, cz + b, c.map((v) => v * .85), 0, t) : this.box(cx - b, q, cz - r, cx + b, q + R, cz + r, c.map((v) => v * .85), 0, t); if (k === 4 && !hip && !this.lo) for (const s of [-1, 1]) along === 'x' ? this.box(cx + s * r - .06, q - .05, cz - .2, cx + s * r + .06, q + .42, cz + .2, c.map((v) => v * .8), 0, t) : this.box(cx - .2, q - .05, cz + s * r - .06, cx + .2, q + .42, cz + s * r + .06, c.map((v) => v * .8), 0, t); }
      if (hip && !this.lo) for (const s of [1, -1]) for (const z of [1, -1]) { const a = A(s * le, z * (S + e), ye + H), b = A(s * r, 0, y + rise + H), w2 = .1, V = (p, q) => [p[0] + q * (along === 'x' ? 0 : 1), p[1] + .07, p[2] + q * (along === 'x' ? 1 : 0)]; let Q = [V(a, w2), V(a, -w2), V(b, -w2), V(b, w2)]; const n = (Q[1][2] - Q[0][2]) * (Q[2][0] - Q[0][0]) - (Q[1][0] - Q[0][0]) * (Q[2][2] - Q[0][2]); if (n < 0) Q.reverse(); this.quad(Q, c.map((v) => v * .8), 0, t); }
    }
    /* エアコンの室外機と配管 */
    aircon(x, y, d, up = 1.6) { if (this.lo) return; const W = [.86, .86, .83]; this.box(x, y + .06, d, x + .78, y + .62, d + .29, W); this.box(x, y, d + .04, x + .1, y + .06, d + .26, [.3, .3, .3]); this.box(x + .68, y, d + .04, x + .78, y + .06, d + .26, [.3, .3, .3]); const N = 14, C = (r) => Array.from({ length: N }, (_, i) => [x + .3 + Math.cos(i / N * 6.2832) * r, y + .34 + Math.sin(i / N * 6.2832) * r, d + .294]); this.quad(C(.22), [.2, .21, .22], 12); this.quad(C(.05).map(([a, b, e]) => [a, b, e + .004]), W); this.box(x + .84, y + .3, 0, x + .91, y + .3 + up, .07, W); this.box(x + .7, y + .3, 0, x + .91, y + .37, .07, W); }
    geo() { return this.mesh(null).geometry; }
  }
  const SASH = rgb('#3a3d40'), SILVER = rgb('#b4b8b9'), WOOD = rgb('#5b3d28'), METAL = rgb('#9ea2a4'), WHITE = rgb('#f1efe9'), CONC = rgb('#b9b6ae');

  /* 近くは細かく、遠くは簡単な形で、同じものをまとめて描く */
  class Many {
    constructor(scene, hi, lo, m, items, near, o = {}) {
      const n = items.length; Object.assign(this, { items, near, n, far: (o.far || 1e5) ** 2 }); const M = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), P = new T.Vector3(), S = new T.Vector3(); this.mx = new Float32Array(n * 16); this.at = { iW: 3, iR: 3, iD: 3, iS: 1 }; const D = {}; for (const k in this.at) D[k] = new Float32Array(n * this.at[k]); this.D = D;
      items.forEach((q, i) => { const s = q.s || 1; M.compose(P.set(q.x, q.y || 0, q.z), Q.setFromAxisAngle(UP, q.a || 0), S.set(s * (q.mx || 1), s * (q.sy || 1), s)); this.mx.set(M.elements, i * 16); D.iW.set(q.W || [1, 1, 1], i * 3); D.iR.set(q.R || [1, 1, 1], i * 3); D.iD.set(q.D || [1, 1, 1], i * 3); D.iS[i] = q.S ?? i * 1.37 % 97; });
      this.m = [hi, lo].map((g, j) => { g = g.clone(); const q = new T.InstancedMesh(g, j && o.loMat ? o.loMat : m, n); for (const k in this.at) { const a = new T.InstancedBufferAttribute(new Float32Array(n * this.at[k]), this.at[k]); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); } q.frustumCulled = false; q.castShadow = o.cast !== false; q.receiveShadow = true; if (o.depth && !j) q.customDepthMaterial = o.depth; q.count = 0; scene.add(q); return q; }); this.key = null;
    }
    /* 動くものは位置を書きかえてから呼ぶ */
    place(i, x, y, z, a, s = 1) { const e = this.mx, o = i * 16, c = Math.cos(a) * s, d = Math.sin(a) * s; e[o] = c; e[o + 1] = 0; e[o + 2] = -d; e[o + 5] = s; e[o + 8] = d; e[o + 9] = 0; e[o + 10] = c; e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1; this.key = null; }
    update(cam, near = this.near) {
      const { mx, D } = this, side = new Uint8Array(this.n); let key = ''; for (let i = 0; i < this.n; i++) { const dx = mx[i * 16 + 12] - cam.x, dy = mx[i * 16 + 13] - cam.y, dz = mx[i * 16 + 14] - cam.z; const q = dx * dx + dy * dy + dz * dz; side[i] = q < near * near ? 0 : q < this.far ? 1 : 2; if (side[i] !== 1) key += i + (side[i] ? '-' : ','); } if (key === this.key) return; this.key = key; const c = [0, 0];
      for (let i = 0; i < this.n; i++) { if (side[i] > 1) continue; const q = this.m[side[i]], j = c[side[i]]++; q.instanceMatrix.array.set(mx.subarray(i * 16, i * 16 + 16), j * 16); for (const k in this.at) { const w = this.at[k]; q.geometry.attributes[k].array.set(D[k].subarray(i * w, i * w + w), j * w); } }
      this.m.forEach((q, j) => { q.count = c[j]; q.visible = c[j] > 0; q.instanceMatrix.needsUpdate = true; for (const k in this.at) q.geometry.attributes[k].needsUpdate = true; });
    }
  }
  return { mat, Pen, Many, SASH, SILVER, WOOD, METAL, WHITE, CONC };
})();
