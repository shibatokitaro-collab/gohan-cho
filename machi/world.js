/* 街のかたち：city.json から建物・地面・線路・木などを組み立てる
   座標は x=東 / y=上 / z=南（m）。データの整数は 0.1m 単位 */
const World = (() => {
  const T = THREE, D = 0.1;
  const U = { night: { value: 0 }, time: { value: 0 } };
  const rnd = (s) => { let a = (s * 2654435761) >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const rgb = (h) => new T.Color(h).toArray();
  const GRID = 0.275;           // 丸の内の街区のかたむき

  /* ---- 頂点をためる入れ物 ---- */
  class Buf {
    constructor() { this.p = []; this.n = []; this.c = []; this.a = []; this.i = []; }
    v(x, y, z, nx, ny, nz, c, a) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.a.push(a[0], a[1], a[2], a[3]); return this.p.length / 3 - 1; }
    tri(p, q, r, c, a = [0, 0, -1, 0]) {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      this.i.push(this.v(...p, nx, ny, nz, c, a), this.v(...q, nx, ny, nz, c, a), this.v(...r, nx, ny, nz, c, a));
    }
    mesh(mat, o = {}) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setAttribute('aux', new T.Float32BufferAttribute(this.a, 4)); g.setIndex(this.i);
      const m = new T.Mesh(g, mat); m.castShadow = !!o.cast; m.receiveShadow = o.recv !== false; m.matrixAutoUpdate = false; return m;
    }
  }
  const ring = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i] * D, f[i + 1] * D]); return o; };
  const area = (r) => { let s = 0; for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const orient = (rs) => rs.map((r, i) => ((area(r) > 0) === (i === 0) ? r : r.slice().reverse()));

  function cap(b, rs, y, c, a = [0, 0, -1, 0], down = false) {
    const V = rs.map((r) => r.map((p) => new T.Vector2(p[0], p[1])));
    const f = T.ShapeUtils.triangulateShape(V[0], V.slice(1)), all = V.flat(), base = b.p.length / 3;
    for (const p of all) b.v(p.x, y, p.y, 0, down ? -1 : 1, 0, c, a);
    for (const t of f) {
      const [p, q, r] = t.map((k) => all[k]), up = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) < 0;
      b.i.push(base + t[0], base + t[up !== down ? 1 : 2], base + t[up !== down ? 2 : 1]);
    }
  }
  /* 壁。aux = 横の窓の数え, 縦の階の数え, 外壁の種類, たね */
  function walls(b, rs, y0, y1, c, st = -1, seed = 0, bay = 3, floors = 1, v0 = 0) {
    rs.forEach((r) => r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz); if (l < .02) return;
      const nx = dz / l, nz = -dx / l, n = l < bay * .6 ? 0 : Math.max(1, Math.round(l / bay)), s = st < 0 ? st : n ? st : st + .5, e = seed + i * 3;
      const k = b.v(p[0], y0, p[1], nx, 0, nz, c, [0, v0, s, e]); b.v(q[0], y0, q[1], nx, 0, nz, c, [n, v0, s, e]);
      b.v(q[0], y1, q[1], nx, 0, nz, c, [n, v0 + floors, s, e]); b.v(p[0], y1, p[1], nx, 0, nz, c, [0, v0 + floors, s, e]);
      b.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }));
  }
  function slab(b, rs, y0, y1, c) { walls(b, rs, y0, y1, c); cap(b, rs, y1, c); cap(b, rs, y0, c, undefined, true); }
  function ribbon(b, pts, w, y, c, a, off = 0) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < .01) continue;
      const nx = (z1 - z0) / l, nz = -(x1 - x0) / l, p = off - w / 2, q = off + w / 2;
      const k = b.v(x0 + nx * p, y, z0 + nz * p, 0, 1, 0, c, a); b.v(x0 + nx * q, y, z0 + nz * q, 0, 1, 0, c, a);
      b.v(x1 + nx * q, y, z1 + nz * q, 0, 1, 0, c, a); b.v(x1 + nx * p, y, z1 + nz * p, 0, 1, 0, c, a);
      b.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
  }
  /* 箱の寄せ集め [中心x, 底y, 中心z, 幅, 高さ, 奥行, 色] */
  function boxes(list) {
    const b = new Buf();
    for (const [x, y, z, w, h, d, col] of list) {
      const c = rgb(col), r = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
      walls(b, orient([r]), y, y + h, c); cap(b, [r], y + h, c); cap(b, [r], y, c, undefined, true);
    }
    return b.mesh(null).geometry;
  }

  /* ---- 材質 ---- */
  const NOISE = `
    float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
    float line(float x,float w){float a=fwidth(x);float d=abs(fract(x-.5)-.5);return (1.-smoothstep(w,w+a,d))*clamp(1.4-a*2.,0.,1.);}\n`;
  function patch(mat, head, col, rough = '', emis = '') {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uNight = U.night; s.uniforms.uTime = U.time;
      s.vertexShader = 'attribute vec4 aux;varying vec4 vA;varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvA=aux;vW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = 'uniform float uNight;uniform float uTime;varying vec4 vA;varying vec3 vW;\n' + NOISE + head + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + col)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + rough)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + emis);
    };
    mat.customProgramCacheKey = () => col;   // これがないと外壁と地面のシェーダーが混ざる
    return mat;
  }
  const facade = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), '', `
    float sd=floor(vA.w+.5),st=floor(vA.z+.01),blank=step(.3,vA.z-st),win=0.,lit=0.,shop=0.;vec3 wcol=vec3(.075,.1,.125);vec3 glow=vec3(0),flood=vec3(0);
    if(vA.z>-.5){
      vec2 g=vA.xy,cell=floor(g),f=fract(g),aa=clamp(fwidth(g),.0005,1.);
      vec2 sz=st<.5?vec2(.95,.80):st<1.5?vec2(.76,.56):st<2.5?vec2(.60,.84):st<3.5?vec2(.40,.62):st<4.5?vec2(.42,.60):st<5.5?vec2(.72,.50):st<6.5?vec2(.40,.36):vec2(.72,.74);
      float gf=(1.-step(1.,g.y))*step(st,5.5)*(1.-step(2.5,st)*step(st,4.5));
      sz=mix(sz,vec2(.88,.76),gf);
      vec2 d=abs(f-vec2(.5,gf>.5?.42:.48))-sz*.5;
      if((st>2.5&&st<3.5)||st>6.5){float r=sz.x*.5;vec2 q=vec2(abs(f.x-.5),f.y-(.48+sz.y*.5)+r*1.1);if(q.y>0.)d.y=max(d.y,(length(q*vec2(1.,.9))-r));}
      vec2 m=1.-smoothstep(-aa*.6,aa*.6,d);
      float near=m.x*m.y,avg=sz.x*sz.y,bl=smoothstep(.45,1.1,max(aa.x,aa.y));
      win=mix(near,avg,bl)*(1.-blank);
      float mull=st<.5?line(g.x*1.,.02)*.5+line(g.y+.5,.03)*.3:0.;
      float hs=h21(cell+sd*1.37),fl=h21(vec2(cell.y*3.1,sd));
      lit=step(hs,mix(.16,.62,step(.42,fl)));lit=mix(lit,.42,bl);
      shop=gf;lit=max(lit,gf*step(.15,hs));
      vec3 warm=mix(vec3(1.,.72,.42),vec3(.86,.93,1.),step(.55,h21(vec2(sd*.7,cell.y*.13))));
      if(gf>.5||st>2.5)warm=vec3(1.,.74,.44);
      glow=warm*win*lit*(.55+.45*h21(cell*1.7+3.));
      float v=vW.y;vec3 base=diffuseColor.rgb;
      base*=.93+.1*vn(vW.xz*.21+v*.13);
      if(st>2.5&&st<3.5){
        float band=max(line(g.y,.045),max(line(g.y+.52,.02),line(g.y+.36,.014)));
        float frame=(1.-smoothstep(.0,.05,max(d.x,d.y)))*(1.-near)*(1.-blank);
        float br=line(v*8.,.09)*.18+line(vA.x*13.+floor(v*8.)*.5,.05)*.12;
        base=mix(base*(1.-br*(1.-bl)),vec3(.86,.82,.75),clamp(band+frame,0.,1.));
      }else if(st>6.5){base*=1.-.18*line(v*6.,.08);wcol=vec3(.05,.045,.04);lit=step(.45,hs);glow=vec3(1.,.66,.34)*win*lit;}
      else if(st>3.5&&st<4.5){base*=1.-.14*line(v*1.6,.03);base=mix(base,base*.8,line(g.y,.03));}
      else if(st>5.5){base=mix(vec3(.93,.92,.88),vec3(.33,.31,.29),step(g.y,.28));}
      else base*=1.-.16*line(g.y,.025);
      if(st>2.5&&st<4.5)flood=base*vec3(1.,.74,.48)*(.5+.5*smoothstep(26.,0.,v));
      {float sh=step(.12,abs(fract(f.y*4.)-.5))*.35+.4,it=h21(floor(vec2(g.x*9.,g.y*4.))+sd);glow*=mix(1.,mix(.6,mix(.3+.5*it*sh*2.,1.,smoothstep(.5,.75,f.y)),1.-smoothstep(.1,.5,aa.x*9.)),gf);}
      float refl=st<.5?.55:.3;
      wcol=mix(wcol,diffuseColor.rgb*.45,refl);wcol*=.75+.5*hs*(1.-bl)+.25*bl;
      wcol=mix(wcol,vec3(.5),mull*.35);
      diffuseColor.rgb=mix(base,wcol,win);
      diffuseColor.rgb*=mix(.62,1.,smoothstep(0.,2.4,v));
    }`, 'roughnessFactor=mix(roughnessFactor,vA.z<.5?.06:.16,win);metalnessFactor=mix(0.,vA.z<.9?.72:.4,win);',
    'totalEmissiveRadiance+=glow*uNight*1.15+glow*shop*.1+flood*uNight*.5*(1.-win);');
  const ground = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: .95, envMapIntensity: .35 }), '', `
    float k=vA.x;vec2 w=vW.xz;float ca=.9624,sa=.2715;vec2 r=vec2(w.x*ca-w.y*sa,w.x*sa+w.y*ca);
    float fd=1.-smoothstep(60.,240.,length(vW-cameraPosition));
    float n=vn(w*.35)*.6+vn(w*2.3)*.4;
    if(k<.5)diffuseColor.rgb*=.86+.2*n+.12*(h21(floor(w*28.))-.5)*fd;
    else if(k<1.5){vec2 t=r/vec2(.9,.45);t.x+=.5*mod(floor(t.y),2.);diffuseColor.rgb*=.9+.13*n+(h21(floor(t))-.5)*.18*fd;diffuseColor.rgb*=1.-.32*max(line(t.x,.012),line(t.y,.022))*fd;}
    else if(k<2.5){vec2 t=r/vec2(1.2,.6);t.x+=.5*mod(floor(t.y),2.);diffuseColor.rgb*=.93+.08*n+(h21(floor(t))-.5)*.16*fd;diffuseColor.rgb*=1.-.35*max(line(t.x,.012),line(t.y,.022))*fd;}
    else if(k<3.5)diffuseColor.rgb*=.86+.2*n+.2*(h21(floor(w*14.))-.5)*fd;
    else diffuseColor.rgb*=.8+.4*n+.3*(vn(w*vec2(9.,11.))-.5)*fd;`);
  const water = new T.MeshStandardMaterial({ color: 0x21392f, roughness: .06, metalness: .35 });
  water.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.time;
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = 'uniform float uTime;varying vec3 vW;\n' + NOISE + s.fragmentShader.replace('#include <normal_fragment_maps>', `
      {vec2 p=vW.xz*.55;float t=uTime*.35,q=1.-smoothstep(40.,420.,length(vW-cameraPosition));
      float a=vn(p+t)+.5*vn(p*2.7-t),b=vn(p+vec2(.25,0)+t)+.5*vn((p+vec2(.25,0))*2.7-t),c=vn(p+vec2(0,.25)+t)+.5*vn((p+vec2(0,.25))*2.7-t);
      vec3 wn=normalize(vec3((a-b)*(.05+.22*q),1.,(a-c)*(.05+.22*q)));normal=normalize((viewMatrix*vec4(wn,0.)).xyz);}`);
  };
  const plain = new T.MeshStandardMaterial({ vertexColors: true, roughness: .8, envMapIntensity: .6 });
  const decal = new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const lampMat = new T.MeshBasicMaterial({ color: 0xffdba0 });

  const PAL = [['#8fa3ad', '#9db0b8', '#7d929c', '#a7b3b5', '#8a9a9f'], ['#cfc8bb', '#d9d4ca', '#b9b2a6', '#c6b9a4', '#aba59c'], ['#b9a68c', '#cfc3ae', '#9c8a76', '#c9c5bd', '#8c8178'],
    ['#a65a42'], ['#cbbfa9', '#c3baa8'], ['#d6cfc4', '#bdb6ab', '#a98f7c', '#e3dfd7', '#8f8780', '#b77f66', '#9aa0a0', '#cbb79a'], ['#eeeae0'], ['#8e5140']];
  const BAY = [1.6, 3.3, 1.9, 3.4, 4.2, 2.7, 4, 7.5], FLR = [4.2, 3.9, 4.1, 5.4, 4.8, 3.5, 4.5, 6];
  const TINT = { '丸の内ビルディング': '#c2a27e', '新丸の内ビルディング': '#b5a48c', 'JPタワー': '#a9b8bd', '明治生命館': '#c9bda6' };

  const inset = (r, d) => r.map((p, i) => {   // 屋根の内側の線
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length];
    let ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1]; const l = Math.hypot(ux, uz) || 1, m = Math.hypot(vx, vz) || 1; ux /= l; uz /= l; vx /= m; vz /= m;
    const nx = -uz - vz, nz = ux + vx, k = d / Math.max(.45, 1 + ux * vx + uz * vz); return [p[0] + nx * k, p[1] + nz * k];
  });
  function skirt(b, r0, y0, r1, y1, c) { for (let i = 0, n = r0.length; i < n; i++) { const j = (i + 1) % n, p = r0[i], q = r0[j], s = r1[j], t = r1[i]; b.tri([p[0], y0, p[1]], [s[0], y1, s[1]], [q[0], y0, q[1]], c); b.tri([p[0], y0, p[1]], [t[0], y1, t[1]], [s[0], y1, s[1]], c); } }
  const mid = (r) => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; };
  const toward = (r, m, k) => r.map((p) => [m[0] + (p[0] - m[0]) * k, m[1] + (p[1] - m[1]) * k]);
  const inside = (x, z, r) => { let s = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) s = !s; return s; };

  async function build(city, scene, low, step) {
    const [X0, Z0, X1, Z1] = city.area, out = { U, city, boxes, plain, ring, rnd, GRID, lampMat, inside, blink: [], lodTrees: [] };
    const cells = new Map(), CS = 270, cellOf = (x, z) => { const k = Math.floor(x / CS) + ',' + Math.floor(z / CS); if (!cells.has(k)) cells.set(k, new Buf()); return cells.get(k); };

    /* ---- 建物 ---- */
    await step('建物を建てています', .35);
    const slate = rgb('#3d4249'), named = [];
    for (const [h, mn, st0, seed, name, rs, rh, ...f] of city.buildings) {
      const kitte = name === 'JPタワー' && h < 400, st = kitte ? 1 : st0, R = orient(f.map(ring)), r = rnd(seed + f[0][0]), pal = PAL[st], c = rgb(kitte ? '#e9e6de' : TINT[name] || pal[Math.floor(r() * pal.length)]);
      const y0 = mn * D, y1 = h * D, m = mid(R[0]), b = cellOf(...m), eave = rs ? y1 - rh * D : y1, fl = Math.max(1, Math.round((eave - y0) / FLR[st]));
      walls(b, R, y0, eave, c, st, seed % 1000, BAY[st], fl, y0 > 3 ? 1 : 0);
      named.push({ name, h: y1, est: seed >= 1000, r: R[0], b: R[0].reduce((q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])], [1e9, 1e9, -1e9, -1e9]) });
      if (rs === 1) { skirt(b, R[0], eave, toward(R[0], m, .55), y1 - 1.5, slate); }
      else if (rs === 2) {                    // 駅舎のドーム
        let a = R[0], y = eave; const H = rh * D; walls(b, orient([toward(R[0], m, 1.03)]), eave - .8, eave, rgb('#e2dccf')); cap(b, [toward(R[0], m, 1.03)], eave, rgb('#e2dccf'));
        for (let i = 1; i <= 7; i++) { const t = i / 7 * 1.42, n = toward(R[0], m, Math.cos(t) * .96), yy = eave + Math.sin(t) * H; skirt(b, a, y, n, yy, slate); a = n; y = yy; }
        walls(b, orient([toward(R[0], m, .14)]), y, y + 2.2, rgb('#dcd5c6')); skirt(b, toward(R[0], m, .18), y + 2.2, toward(R[0], m, .01), y + 5.5, slate);
      } else if (rs) {                        // 腰折れ屋根と屋根窓
        const q = inset(R[0], 3.4), q2 = inset(R[0], 7.5); walls(b, orient([inset(R[0], -.4)]), eave - .5, eave + .1, rgb('#e2dccf')); skirt(b, inset(R[0], -.4), eave + .1, q, eave + 4.2, slate); skirt(b, q, eave + 4.2, q2, y1 + .6, slate); cap(b, [q2], y1 + .6, slate);
        R[0].forEach((p, i) => { const e = R[0][(i + 1) % R[0].length], l = Math.hypot(e[0] - p[0], e[1] - p[1]); if (l < 18) return; const ux = (e[0] - p[0]) / l, uz = (e[1] - p[1]) / l, nx = -uz, nz = ux;
          for (let d = 7; d < l - 5; d += 10.2) { const cx = p[0] + ux * d, cz = p[1] + uz * d, w = 1.5, box = [[-w, .3], [w, .3], [w, 3], [-w, 3]].map(([a, k]) => [cx + ux * a + nx * k, cz + uz * a + nz * k]); walls(b, orient([box]), eave, eave + 2.6, rgb('#d9d0c0'), 3.9, 0, 3, 1); const t = [cx + nx * .1, cz + nz * .1], s = [cx + nx * 3.4, cz + nz * 3.4];
            const A = [box[0][0], eave + 2.6, box[0][1]], B = [box[1][0], eave + 2.6, box[1][1]], C = [box[2][0], eave + 2.6, box[2][1]], E = [box[3][0], eave + 2.6, box[3][1]], P = [t[0], eave + 3.9, t[1]], Q = [s[0], eave + 3.9, s[1]];
            b.tri(A, P, B, rgb('#d9d0c0')); b.tri(A, E, Q, slate); b.tri(A, Q, P, slate); b.tri(B, P, Q, slate); b.tri(B, Q, C, slate); } });
      } else {
        const g = .3 + r() * .22, roof = st === 6 ? rgb('#4a5350') : st === 4 ? rgb('#8f8a7f') : [g, g, g * .98], a = Math.abs(area(R[0]));
        if (st === 6 && R.length === 1 && a < 2600) { const w = Math.min(4, Math.sqrt(a) * .2); skirt(b, inset(R[0], -.9), y1 - .2, inset(R[0], w), y1 + w * .75, roof); cap(b, [inset(R[0], w)], y1 + w * .75, roof); cap(b, [inset(R[0], -.9)], y1 - .2, roof, undefined, true); }
        else {
          cap(b, R, y1, roof);
          if (a > 90) { walls(b, R, y1, y1 + 1.1, c); walls(b, R.map((q) => q.slice().reverse()), y1, y1 + 1.1, c); }
          if (a > 260 && inside(m[0], m[1], R[0])) { const k = .26 + r() * .2, bx = orient([toward(R[0], [m[0] + (r() - .5) * 4, m[1] + (r() - .5) * 4], k)]), hh = 2.5 + r() * (y1 > 60 ? 6 : 3); walls(b, bx, y1, y1 + hh, [g + .2, g + .2, g + .2]); cap(b, bx, y1 + hh, roof); }
          if (y1 > 75 && a > 300) R[0].forEach((p, i) => { if (i % Math.ceil(R[0].length / 4) === 0) out.blink.push(p[0], y1 + 1.8, p[1]); });
        }
      }
    }
    out.named = named;
    await step('線路をひいています', .5);
    /* ---- 高架・線路・上屋 ---- */
    const con = rgb('#a9a59d'), S = (rs) => orient(rs.map(ring));
    for (const rs of city.vbase) { const R = S(rs); walls(cellOf(...mid(R[0])), R, 0, 5.4, rgb(PAL[7][0]), 7, 40, BAY[7], 1); }
    const vb = new Buf();
    for (const [t, u, L] of city.decks) for (const rs of L) { const R = S(rs); slab(vb, R, u * D, t * D, con); walls(vb, R, t * D, t * D + 1, con); walls(vb, R.map((q) => q.slice().reverse()), t * D, t * D + 1, con); }
    for (const [x, z, t] of city.pillars) { const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x * D + a, z * D + b]); walls(vb, orient([p]), 0, t * D, con); }
    for (const [, y, f] of city.tracks) { const p = ring(f); ribbon(vb, p, 2.5, y * D + .06, rgb('#5c5148'), [0, 0, -1, 0]); for (const o of [-.72, .72]) ribbon(vb, p, .09, y * D + .2, rgb('#b9b6b0'), [0, 0, -1, 0], o); }
    for (const [y, ...rs] of city.platforms) slab(vb, S(rs), y * D, y * D + 1.1, rgb('#c4bfb5'));
    for (const [y, onDeck, ...rs] of city.roofs) {
      const R = S(rs), Y = y * D, r = R[0], b0 = onDeck ? (Y > 15 ? 14 : 7.5) : 0; slab(vb, R, Y, Y + .35, rgb(onDeck ? '#d5d6d3' : '#e6e6e2'));
      let k = 0, best = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > best) { best = l; k = i; } });
      const p = r[k], q = r[(k + 1) % r.length], ux = (q[0] - p[0]) / best, uz = (q[1] - p[1]) / best, w = Math.min(onDeck ? 4 : 1, Math.abs(area(r)) / best / 2);
      for (let d = 2; d < best - 1; d += onDeck ? 14 : 8) { const cx = p[0] + ux * d - uz * w, cz = p[1] + uz * d + ux * w; walls(vb, orient([[[cx - .18, cz - .18], [cx + .18, cz - .18], [cx + .18, cz + .18], [cx - .18, cz + .18]]]), b0, Y, rgb('#8b8f8e')); }
    }
    scene.add(vb.mesh(plain, { cast: true }));
    for (const b of cells.values()) scene.add(b.mesh(facade, { cast: true }));

    /* ---- 地面 ---- */
    await step('道をしいています', .62);
    const gb = new Buf(), GC = { walk: ['#a39c92', 1], stone: ['#b9b1a4', 2], gravel: ['#b3a68e', 3], grass: ['#6f8a45', 4], wood: ['#4f6135', 5] };
    const base = [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]];
    for (const rs of city.ground.road) cap(gb, S(rs), 0, rgb('#4b4c4e'), [0, 0, 0, 0]);
    for (const rs of city.ground.pave) cap(gb, S(rs), 0, rgb('#b3a08c'), [2, 0, 0, 0]);
    for (const [k, [col, kind]] of Object.entries(GC)) for (const rs of city.ground[k]) { const R = S(rs), c = rgb(col); cap(gb, R, .15, c, [kind, 0, 0, 0]); walls(gb, R, -.05, .15, rgb('#b5b1a9'), -1); }
    { const n = gb.a.length; void n; }
    const wb = new Buf();
    for (const rs of city.ground.water) { const R = S(rs); cap(wb, R, -2.4, [1, 1, 1]); const s = gb.a.length; walls(gb, R.map((q) => q.slice().reverse()), -3, .15, rgb('#8b8577')); for (let i = s; i < gb.a.length; i += 4) gb.a[i] = 3; }
    // 建物の足もとと地面のすきまを埋める下敷き
    const holes = city.ground.water.map((rs) => S(rs)[0].map((p) => [Math.min(X1 - .1, Math.max(X0 + .1, p[0])), Math.min(Z1 - .1, Math.max(Z0 + .1, p[1]))]));
    cap(gb, [base, ...holes], -.04, rgb('#8d8880'), [2, 0, 0, 0]);
    for (const rs of city.hedge) { const R = S(rs); walls(gb, R, .15, 1, rgb('#4b6a35')); cap(gb, R, 1, rgb('#5a7a3e'), [4, 0, 0, 0]); }
    scene.add(gb.mesh(ground)); const wm = wb.mesh(water); scene.add(wm);

    const mk = new Buf(), white = rgb('#dedcd4'), yel = rgb('#d9a83a');
    for (const [k, f] of city.marks) {
      const p = ring(f);
      if (k) { ribbon(mk, p, .16, .02, yel, [0, 0, 0, 0]); continue; }
      for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d + 3 < l + 1.5; d += 8) { const e = Math.min(l, d + 5), q = (t) => [a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]; ribbon(mk, [q(d), q(e)], .15, .02, white, [0, 0, 0, 0]); } }
    }
    for (const f of city.zebra) { const [a, b] = ring(f), l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; for (let d = .5; d < l - .3; d += .95) { const x = a[0] + ux * d, z = a[1] + uz * d; ribbon(mk, [[x - uz * 2, z + ux * 2], [x + uz * 2, z - ux * 2]], .46, .02, white, [0, 0, 0, 0]); } }
    scene.add(mk.mesh(decal));

    /* ---- 遠景 ---- */
    await step('遠くの街並みをならべています', .72);
    const fb = new Buf(), F = new Buf(), E = 2600;
    cap(fb, [[[-E, -E], [E, -E], [E, E], [-E, E]], base.slice().reverse()], -.06, rgb('#87857f'), [2, 0, 0, 0]);
    for (const rs of city.farGreen) cap(fb, S(rs), .1, rgb('#4f6638'), [5, 0, 0, 0]);
    scene.add(fb.mesh(ground)); const fw = new Buf(); for (const rs of city.farWater) cap(fw, S(rs), .16, [1, 1, 1]); scene.add(fw.mesh(water));
    city.far.forEach(([x, z, a, b, d, h], i) => {
      const r = rnd(i + 5), t = d * Math.PI / 180, cx = Math.cos(t), sx = Math.sin(t), st = h > 75 ? 0 : r() < .5 ? 5 : 1, pal = PAL[st], c = rgb(pal[Math.floor(r() * pal.length)]);
      const R = orient([[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [x + p * a / 2 * cx - q * b / 2 * sx, z + p * a / 2 * sx + q * b / 2 * cx])]);
      walls(F, R, 0, h, c, st, i, BAY[st], Math.max(1, Math.round(h / FLR[st]))); cap(F, R, h, [.45, .45, .44]);
    });
    scene.add(F.mesh(facade));

    /* ---- 木 ---- */
    await step('木を植えています', .8);
    const blob = (det, parts) => {
      const b = new Buf();
      for (const [x, y, z, r, sy, col] of parts) {
        const g = new T.IcosahedronGeometry(1, det), p = g.attributes.position, c = rgb(col), rr = rnd(Math.round(x * 31 + y * 17 + 9)), jit = new Map();
        const P = (i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join(); if (!jit.has(k)) jit.set(k, .86 + rr() * .28); const j = jit.get(k); return [x + p.getX(i) * r * j, y + p.getY(i) * r * sy * j, z + p.getZ(i) * r * j]; };
        for (let i = 0; i < p.count; i += 3) { const A = P(i), B = P(i + 1), C = P(i + 2), s = .74 + .3 * ((A[1] + B[1] + C[1]) / 3 - y + r * sy) / (2 * r * sy); b.tri(A, B, C, c.map((v) => v * s)); }
      }
      return b;
    };
    const trunk = (b, h, w, col) => { const c = rgb(col), n = 5, r0 = [], r1 = []; for (let i = 0; i < n; i++) { const a = i / n * 6.283; r0.push([Math.cos(a) * w, -Math.sin(a) * w]); r1.push([Math.cos(a) * w * .6, -Math.sin(a) * w * .6]); } skirt(b, orient([r0])[0], 0, orient([r1])[0], h, c); return b; };
    const HI = low ? 1 : 2, G = [
      [trunk(blob(HI, [[0, 6.4, 0, 2.5, 1.05, '#7d9a4b'], [1.3, 5.3, .7, 1.7, .9, '#6f8d43'], [-1.2, 5.5, -.8, 1.8, .95, '#87a355']]), 5, .17, '#6b5a4a'), trunk(blob(0, [[0, 6, 0, 2.9, 1.05, '#7a9748']]), 5, .17, '#6b5a4a')],
      [trunk(blob(HI, [[0, 7, 0, 3.6, .9, '#4f7035'], [2, 5.6, 1, 2.5, .85, '#466530'], [-1.8, 5.8, -1.4, 2.6, .85, '#587a3b']]), 5, .3, '#54483b'), trunk(blob(0, [[0, 6.6, 0, 4.1, .85, '#4d6d34']]), 5, .3, '#54483b')],
      [trunk(blob(HI, [[.3, 6.8, 0, 2.2, .42, '#3f6040'], [1.7, 5.2, .6, 1.8, .4, '#38573a'], [-1.6, 4.5, -.7, 1.9, .4, '#446646']]), 6.6, .2, '#6e5140'), trunk(blob(0, [[0, 5.6, 0, 2.8, .5, '#3d5d3e']]), 6.6, .2, '#6e5140')]].map((g) => g.map((b) => b.mesh(null).geometry));
    const tc = new Map(), M = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), V = (x, y, z) => new T.Vector3(x, y, z), col = new T.Color();
    city.trees.forEach(([x, z, k], i) => { if (low && k === 1 && i % 2) return; const key = k + ':' + Math.floor(x * D / CS) + ',' + Math.floor(z * D / CS); if (!tc.has(key)) tc.set(key, []); tc.get(key).push([x * D, z * D, i]); });
    const treeMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: .35 });
    treeMat.onBeforeCompile = (s) => {   // 葉のざわざわ
      s.vertexShader = 'varying vec3 vL;varying float vG;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=(instanceMatrix*vec4(position,1.)).xyz;vG=step(color.r,color.g);');
      s.fragmentShader = 'varying vec3 vL;varying float vG;\n' + NOISE + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{float q=1.-smoothstep(25.,130.,length(vViewPosition));float a=vn(vL.xy*5.+vL.z*3.),b=vn(vL.zy*11.+vL.x*7.);diffuseColor.rgb*=1.+vG*q*((a-.5)*.7+(b-.5)*.8);}');
    };
    for (const [key, L] of tc) {
      const k = +key[0], pair = G[k].map((g, lod) => {
        const m = new T.InstancedMesh(g, treeMat, L.length); m.castShadow = lod === 0; m.receiveShadow = lod === 0;
        L.forEach(([x, z, i], j) => { const r = rnd(i + 11), s = (k === 1 ? .8 : .78) + r() * .5; M.compose(V(x, .1, z), Q.setFromAxisAngle(UP, r() * 6.28), V(s, s * (.9 + r() * .25), s)); m.setMatrixAt(j, M); m.setColorAt(j, col.setHSL(0, 0, .8 + r() * .2)); });
        m.computeBoundingSphere(); m.visible = lod === 1; scene.add(m); return m;
      });
      out.lodTrees.push({ hi: pair[0], lo: pair[1], c: pair[0].boundingSphere.center, r: pair[0].boundingSphere.radius });
    }

    /* ---- 街灯・ベンチ・自販機など ---- */
    const place = (geo, mat, pts, ang = GRID, cast = true) => { if (!pts.length) return null; const m = new T.InstancedMesh(geo, mat, pts.length); pts.forEach(([x, z, y = .15, a = ang], i) => { M.compose(V(x, y, z), Q.setFromAxisAngle(UP, a), V(1, 1, 1)); m.setMatrixAt(i, M); }); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m; };
    out.place = place;
    const lamps = city.lamps.map(([x, z]) => [x * D, z * D]); out.lamps = lamps;
    place(boxes([[0, 0, 0, .3, .5, .3, '#33383a'], [0, .5, 0, .12, 4.6, .12, '#33383a'], [0, 5.7, 0, .5, .1, .5, '#33383a']]), plain, lamps);
    place(boxes([[0, 5.1, 0, .36, .6, .36, '#fff']]), lampMat, lamps, GRID, false);
    const fu = [[], [], [], [], [], []]; for (const [k, x, z] of city.furn) fu[k].push([x * D, z * D]);
    place(boxes([[0, .4, 0, 1.7, .08, .5, '#8a6440'], [-.6, 0, 0, .1, .4, .4, '#444'], [.6, 0, 0, .1, .4, .4, '#444']]), plain, fu[0]);
    place(boxes([[0, 0, 0, 1.1, 1.85, .75, '#d8dcdf'], [0, .75, .36, .95, .95, .06, '#8fb7cf'], [0, .12, .36, .95, .5, .06, '#c0392b']]), plain, fu[1]);
    place(boxes([[0, 0, 0, .18, .5, .18, '#a8201a'], [0, .5, 0, .5, .8, .45, '#c62a20'], [0, 1.1, .22, .34, .06, .04, '#222']]), plain, fu[2]);
    place(boxes([[0, 0, 0, .4, .12, .4, '#555'], [0, .1, 0, .07, 2, .07, '#777'], [0, 2, 0, .6, .6, .08, '#2f6f9f'], [0, .9, 0, .5, .75, .06, '#f3f1ea']]), plain, fu[3]);
    place(boxes([[0, 0, 0, .16, 5.4, .16, '#8d9294'], [.9, 5, 0, 1.8, .1, .1, '#8d9294'], [1.6, 4.75, 0, 1.25, .42, .2, '#4d5254'], [1.2, 4.83, .1, .27, .27, .06, '#27b08b'], [1.6, 4.83, .1, .27, .27, .06, '#5c4a1c'], [2, 4.83, .1, .27, .27, .06, '#4c1b18']]), plain, fu[4]);
    out.fountains = fu[5];

    /* ---- あるく判定の地図：1.5px/m、0=車道 1=歩道 2=水 10以上=建物の高さ+10 ---- */
    await step('地図をかいています', .9);
    const PX = 1.5, W = Math.round((X1 - X0) * PX), H = Math.round((Z1 - Z0) * PX), cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
    const draw = (rs, v) => { g.fillStyle = typeof v === 'string' ? v : `rgb(${v},0,0)`; g.beginPath(); for (const f of rs) { for (let i = 0; i < f.length; i += 2) g[i ? 'lineTo' : 'moveTo']((f[i] * D - X0) * PX, (f[i + 1] * D - Z0) * PX); g.closePath(); } g.fill('evenodd'); };
    const plan = (col) => { // 色つきの地図
      g.fillStyle = col.walk; g.fillRect(0, 0, W, H);
      for (const k of ['stone', 'gravel', 'grass', 'wood', 'road', 'pave', 'water']) for (const rs of city.ground[k]) draw(rs, col[k]);
      for (const [h, , st, , name, , , ...rs] of city.buildings) draw(rs, name === '東京駅丸の内駅舎' ? col.brick : h > 900 ? col.tall : col.house);
      for (const d of city.decks) for (const rs of d[2]) draw(rs, col.rail);
      const o = Object.assign(document.createElement('canvas'), { width: W, height: H }); o.getContext('2d').drawImage(cv, 0, 0); return o;
    };
    out.plan = plan({ walk: '#efe7db', stone: '#e6dccb', gravel: '#e8dfc8', grass: '#cbd8a6', wood: '#a9c088', road: '#ffffff', pave: '#f8ead2', water: '#8fb8c4', brick: '#8f3a2c', tall: '#bfae9c', house: '#d6c9ba', rail: '#75706b99' });
    g.fillStyle = 'rgb(1,0,0)'; g.fillRect(0, 0, W, H);
    for (const k of ['road', 'pave']) for (const rs of city.ground[k]) draw(rs, 0); for (const rs of city.ground.water) draw(rs, 2);
    for (const rs of city.vbase) draw(rs, 16);
    for (const [h, mn, , , , , , ...rs] of city.buildings.slice().sort((a, b) => a[0] - b[0])) if (mn < 30) draw(rs, Math.min(255, Math.round(h * D + 10)));
    const px = g.getImageData(0, 0, W, H).data, hm = new Uint8Array(W * H); for (let i = 0; i < hm.length; i++) hm[i] = px[i * 4];
    out.at = (x, z) => { const i = Math.floor((x - X0) * PX), j = Math.floor((z - Z0) * PX); return i < 0 || j < 0 || i >= W || j >= H ? 255 : hm[j * W + i]; };
    out.PX = PX; out.nameAt = (x, z, y) => { let best = null; for (const b of named) if (x > b.b[0] && x < b.b[2] && z > b.b[1] && z < b.b[3] && b.h > y - 2 && inside(x, z, b.r) && (!best || b.h > best.h)) best = b; return best; };
    out.topOf = (name) => { let h = 0, est = false; for (const b of named) if (b.name === name && b.h > h) { h = b.h; est = b.est; } return { h, est }; };
    return out;
  }
  return { build };
})();
