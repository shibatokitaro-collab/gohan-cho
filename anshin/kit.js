/* 3Dの部品：面・壁・屋根・外壁や地面の質感（machi/world.js の部品をもとにしたもの）
   座標は x=東 / y=上 / z=南（m） */
const Kit = (() => {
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
      vec2 sz=st<.5?vec2(.95,.80):st<1.5?vec2(.76,.56):st<2.5?vec2(.60,.84):st<3.5?vec2(.40,.62):st<4.5?vec2(.42,.60):st<5.5?vec2(.72,.50):st<6.5?vec2(.46,.44):vec2(.72,.74);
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
      else if(st>5.5){base=mix(base,vec3(.42,.40,.37),step(g.y,.1));}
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

  return { U, rnd, rgb, Buf, orient, cap, walls, ribbon, slab, boxes, facade, ground, water, plain, decal, lampMat, NOISE };
})();
