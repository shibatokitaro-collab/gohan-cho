/* 車：横から見た輪郭をなめらかな曲面にふくらませ、窓・ドア・灯火はシェーダーで描く。前は -z、単位はm
   輪郭 P は [前後, 高さ] の点。窓 G、ドアの線 doors、車輪の位置 ax。形を変えたいときはここの数字を直す */
const Cars = (() => {
  const T = THREE, { rgb, Buf } = Kit;
  const KINDS = {
    kei: { L: 3.4, W: 1.48, H: 1.78, ax: 1.24, r: .29, belt: .98, tb: .13, plate: '#e8c435', R: .3, P: [[-1.66, .24], [-1.7, .5], [-1.66, .84], [-1.5, 1.0], [-1.13, 1.1], [-.8, 1.5], [-.5, 1.72], [-.1, 1.78], [.8, 1.78], [1.4, 1.74], [1.6, 1.62], [1.68, 1.1], [1.7, .6], [1.66, .24]], G: [[[-.92, 1.05], [-.42, 1.58], [-.02, 1.6], [-.02, 1.05]], [[.06, 1.05], [.06, 1.6], [.9, 1.59], [.92, 1.05]], [[1.0, 1.05], [.99, 1.59], [1.36, 1.56], [1.48, 1.05]]], doors: [-.98, .02, .96], slide: 1, lamp: [.46, .72, .9], tail: [.56, .85, 1.35] },
    compact: { L: 3.95, W: 1.69, H: 1.5, ax: 1.27, r: .31, belt: .93, tb: .17, R: .36, P: [[-1.9, .22], [-1.97, .45], [-1.93, .7], [-1.7, .86], [-1.05, .98], [-.45, 1.36], [-.1, 1.48], [.5, 1.5], [1.1, 1.45], [1.55, 1.3], [1.86, .98], [1.97, .72], [1.95, .42], [1.88, .24]], G: [[[-.78, .98], [-.2, 1.36], [.16, 1.38], [.16, .98]], [[.24, .98], [.24, 1.385], [.85, 1.36], [1.1, 1.0]], [[1.17, 1.02], [.96, 1.345], [1.2, 1.29], [1.42, 1.08]]], doors: [-.86, .2, 1.06], lamp: [.5, .64, .8], tail: [.55, .78, .98] },
    minivan: { L: 4.7, W: 1.74, H: 1.88, ax: 1.42, r: .33, belt: 1.02, tb: .13, R: .34, P: [[-2.28, .26], [-2.35, .55], [-2.3, .88], [-2.05, 1.04], [-1.5, 1.16], [-.98, 1.6], [-.6, 1.82], [-.1, 1.88], [1.2, 1.88], [1.95, 1.83], [2.18, 1.7], [2.3, 1.1], [2.35, .62], [2.3, .26]], G: [[[-1.26, 1.1], [-.62, 1.66], [-.26, 1.7], [-.26, 1.1]], [[-.18, 1.1], [-.18, 1.7], [.95, 1.7], [.95, 1.1]], [[1.04, 1.1], [1.04, 1.7], [1.9, 1.66], [2.04, 1.12]]], doors: [-1.32, -.22, 1.0], slide: 1, lamp: [.5, .74, .92], tail: [.62, .85, 1.4], grille: 1 },
    sedan: { L: 4.55, W: 1.77, H: 1.46, ax: 1.35, r: .32, belt: .92, tb: .2, R: .4, P: [[-2.2, .22], [-2.27, .45], [-2.2, .68], [-1.9, .82], [-1.1, .95], [-.5, 1.3], [-.05, 1.44], [.5, 1.46], [1.05, 1.36], [1.65, 1.1], [2.12, .98], [2.26, .76], [2.24, .42], [2.16, .24]], G: [[[-.82, .97], [-.24, 1.32], [.1, 1.35], [.1, .97]], [[.18, .97], [.18, 1.35], [.62, 1.33], [1.05, 1.0]], [[1.13, 1.0], [.75, 1.3], [.95, 1.26], [1.35, 1.03]]], doors: [-.9, .14, 1.02], lamp: [.5, .6, .74], tail: [.5, .74, .9] },
    care: { L: 4.85, W: 1.88, H: 2.24, ax: 1.45, r: .34, belt: 1.12, tb: .08, R: .3, P: [[-2.32, .3], [-2.42, .6], [-2.38, .95], [-2.18, 1.18], [-1.75, 1.55], [-1.42, 2.02], [-1.05, 2.2], [-.5, 2.24], [1.6, 2.24], [2.2, 2.18], [2.36, 2.0], [2.41, 1.2], [2.42, .7], [2.38, .3]], G: [[[-1.85, 1.2], [-1.36, 1.78], [-.98, 1.8], [-.98, 1.2]], [[-.88, 1.2], [-.88, 1.84], [.55, 1.84], [.55, 1.2]], [[.65, 1.2], [.65, 1.84], [2.12, 1.82], [2.14, 1.2]]], doors: [-1.9, -.93, .6], slide: 1, lamp: [.56, .78, .98], tail: [.7, .85, 1.35], stripe: ['#e58f3c', .8, .95] },
    ambulance: { L: 5.3, W: 1.92, H: 2.42, ax: 1.6, r: .35, belt: 1.12, tb: .06, R: .28, P: [[-2.55, .3], [-2.64, .6], [-2.6, .95], [-2.4, 1.18], [-1.98, 1.55], [-1.65, 2.02], [-1.3, 2.34], [-.8, 2.42], [1.9, 2.42], [2.48, 2.38], [2.6, 2.2], [2.63, 1.2], [2.64, .7], [2.6, .3]], G: [[[-2.08, 1.2], [-1.6, 1.78], [-1.2, 1.8], [-1.2, 1.2]], [[-1.08, 1.25], [-1.08, 1.8], [-.1, 1.8], [-.1, 1.25]]], frost: [[[.7, 1.32], [.7, 1.78], [2.1, 1.78], [2.1, 1.32]]], doors: [-2.12, -1.14, .05], slide: 1, lamp: [.58, .78, .98], tail: [.72, .85, 1.5], stripe: ['#c9281e', .86, 1.06], beacon: 1 },
  };
  function outline(K, n) { const c = new T.CatmullRomCurve3([...K.P, [K.P[K.P.length - 1][0] - .25, .2], [K.P[0][0] + .25, .2]].map(([z, y]) => new T.Vector3(z, y, 0)), true, 'catmullrom', .28); return c.getSpacedPoints(n).slice(0, n).map((p) => [p.x, p.y]); }
  const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  function geo(name, lo) {
    const K = KINDS[name], N = lo ? 22 : 120, W = K.W / 2, h = K.L / 2, O = outline(K, N), ks = lo ? [0, .05, .4] : [0, .003, .015, .05, .12, .24, .42, .68, 1], b = new Buf(), V = [], ym = K.belt * .82; const P = [], ix = [];
    const push = (x, y, z) => { P.push(x, y, z); return P.length / 3 - 1; };
    const wide = (x, y, z) => { let w = 1 - K.tb * sm(K.belt, K.H, y) - .05 * sm(.55, .2, y) - .075 * Math.abs(z / h) ** 5; let e = 0; for (const s of [-1, 1]) { const q = Math.hypot(z - s * K.ax, y - K.r) - K.r - .06; e = Math.max(e, .03 * Math.exp(-((q / .07) ** 2))); } e += .012 * Math.exp(-(((y - K.belt + .1) / .05) ** 2)); return x * (w + e * (x / W)); };
    const M = O.map(([z, y]) => [Math.max(-h + 1.0, Math.min(h - .8, z * .82)), ym]), R = [];   // 輪郭から中心の線へ
    for (const s of [1, -1]) R.push(ks.concat(lo ? [] : [1.35, 1.8]).map((q, j) => O.map(([z, y], i) => { const [mz, my] = M[i], L = Math.hypot(mz - z, my - y), d = q <= 1 ? q * K.R : K.R + (L - K.R) * (q - 1) * 1.1, t = Math.min(1, d / L), zz = z + (mz - z) * t, yy = y + (my - y) * t, x = W * Math.pow(1 - Math.pow(1 - Math.min(1, d / K.R), 3.3), 1 / 3.3); return j === 0 && s < 0 ? null : push(s * wide(x, yy, zz), yy, zz); })));
    R[1][0] = R[0][0]; R.forEach((L, side) => { for (let j = 0; j + 1 < L.length; j++) for (let i = 0; i < N; i++) { const k = (i + 1) % N, a = L[j][i], c = L[j][k], d = L[j + 1][k], e = L[j + 1][i]; side ? ix.push(a, d, c, a, e, d) : ix.push(a, c, d, a, d, e); } const Z = L[L.length - 1], mid = []; for (let i = 0; i < N; i++) mid.push(push((side ? -1 : 1) * wide(W, M[i][1], M[i][0]), M[i][1], M[i][0])); for (let i = 0; i < N; i++) { const k = (i + 1) % N; side ? ix.push(Z[i], mid[k], Z[k], Z[i], mid[i], mid[k]) : ix.push(Z[i], Z[k], mid[k], Z[i], mid[k], mid[i]); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); const nn = g.attributes.normal; let flip = 0; for (let i = 0; i < nn.count; i += 7) flip += nn.getX(i) * P[i * 3]; const f = flip < 0 ? -1 : 1; for (let i = 0; i < nn.count; i++) b.v(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nn.getX(i) * f, nn.getY(i) * f, nn.getZ(i) * f, [1, 1, 1], [0, 0, 0, 1]); for (let i = 0; i < ix.length; i += 3) f < 0 ? b.i.push(ix[i], ix[i + 2], ix[i + 1]) : b.i.push(ix[i], ix[i + 1], ix[i + 2]);
    const put = (q, c, x = 0, y = 0, z = 0, kind = 1, t = 0) => { q = q.index ? q.toNonIndexed() : q; const p = q.attributes.position, n = q.attributes.normal, u = q.attributes.uv, cc = rgb(c); for (let i = 0; i < p.count; i++) b.i.push(b.v(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z, n.getX(i), n.getY(i), n.getZ(i), cc, [kind === 2 ? p.getZ(i) : u.getX(i), kind === 2 ? p.getY(i) : u.getY(i), kind, t])); }, box = (w, hh, d, x, y, z, c, kind, t) => put(new T.BoxGeometry(w, hh, d), c, x, y, z, kind, t);
    box(K.W - .42, .42, K.L - .55, 0, .42, 0, '#0c0d0e');   // 床下とタイヤハウスの内側
    const r = K.r, tw = .19, prof = [[r * .66, -tw / 2], [r * .93, -tw / 2], [r, -tw / 2 + .035], [r, tw / 2 - .035], [r * .93, tw / 2], [r * .66, tw / 2]].map(([a, c]) => new T.Vector2(a, c));
    for (const s of [-1, 1]) for (const z of [-K.ax, K.ax]) { const x = s * (W - .125); put(new T.LatheGeometry(lo ? [prof[0], prof[2], prof[3], prof[5]] : prof, lo ? 7 : 24).rotateZ(Math.PI / 2), '#16171a', x, r + .01, z); put(new T.CircleGeometry(r * .68, lo ? 7 : 24).rotateY(s * Math.PI / 2), '#c4c8cb', x + s * tw * .36, r + .01, z, 2, r * .68); }
    if (lo) { if (K.beacon) box(1.4, .16, .3, 0, K.H + .05, -1.1, '#ff2d1c', 3); return b.mesh(null).geometry; }
    for (const s of [-1, 1]) { put(new T.SphereGeometry(1, 12, 8).scale(.075, .075, .1), '#ffffff', s * (W + .06), K.belt + .1, K.G[0][0][0] + .12, 1, 1); put(new T.BoxGeometry(.12, .03, .05), '#15171a', s * (W - .01), K.belt + .05, K.G[0][0][0] + .13); }
    for (const [z, a] of [[-h - .012, Math.PI], [h + .012, 0]]) { const y = a ? .47 : K.belt - .22; put(new T.BoxGeometry(.33, .165, .02), K.plate || '#f4f4f0', 0, y, z + (a ? .012 : 0), 4, 0); }
    const wy = K.belt + .06; for (const x of [-.32, .28]) put(new T.BoxGeometry(.5, .012, .014).rotateZ(.05), '#101113', x, wy + .02, K.P[4][0] - .02);
    if (K.beacon) { box(1.45, .1, .34, 0, K.H + .02, -1.15, '#e8e8e6'); box(1.4, .13, .28, 0, K.H + .12, -1.15, '#ff2d1c', 3); box(1.2, .1, .2, 0, K.H + .02, 2.1, '#ff2d1c', 3); }
    return b.mesh(null).geometry;
  }
  const f = (v) => (v < 0 ? `(${(+v).toFixed(4)})` : (+v).toFixed(4)), poly = (G) => G.map((g) => `pg(p,vec2[4](${g.map((q) => `vec2(${f(q[0])},${f(q[1])})`).join(',')}))`).reduce((a, b) => `min(${a},${b})`);
  const mats = {};
  function mat(name) {
    if (mats[name]) return mats[name]; const K = KINDS[name], m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: 0, envMapIntensity: 1 }), h = K.L / 2, W = K.W / 2, cowl = K.P.find((q) => q[1] > K.belt + .02), roofF = K.P.find((q) => q[1] > K.H - .1), rear = [...K.P].reverse().find((q) => q[1] > K.H - .18);
    m.onBeforeCompile = (s) => {
      s.uniforms.uNight = Kit.U.night; s.uniforms.uTime = Kit.U.time;
      s.vertexShader = `attribute vec4 aux;varying vec4 vA;varying vec3 vL;varying vec3 vM;varying float vOn;
        #ifdef USE_INSTANCING
        attribute vec3 iW;attribute vec3 iR;
        #endif\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vA=aux;vL=position;vM=normal;vOn=1.;
        #ifdef USE_INSTANCING
        vOn=iR.x;if(aux.w>.5&&aux.z<1.5)vColor*=iW;
        #endif`);
      s.fragmentShader = `uniform float uNight;uniform float uTime;varying vec4 vA;varying vec3 vL;varying vec3 vM;varying float vOn;
        float pg(vec2 p,vec2 v[4]){float d=dot(p-v[0],p-v[0]),s=1.;for(int i=0,j=3;i<4;j=i,i++){vec2 e=v[j]-v[i],w=p-v[i],b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,dot(b,b));bvec3 c=bvec3(p.y>=v[i].y,p.y<v[j].y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s*=-1.;}return s*sqrt(d);}
        float rb(vec2 p,vec2 c,vec2 b,float r){vec2 q=abs(p-c)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
        float on(float d){float a=fwidth(d);return 1.-smoothstep(-a*.5,a*.5,d);}\n` + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        float rgh=.32,mtl=0.;vec3 glow=vec3(0);float kd=floor(vA.z+.5);vec3 n0=normalize(vM);
        if(kd<.5){
          vec2 p=vec2(vL.z,vL.y);float ax=abs(vL.x),sd=step(.42,abs(n0.x)),paint=1.;vec3 col=diffuseColor.rgb;
          float wh=min(length(p-vec2(-${f(K.ax)},${f(K.r)})),length(p-vec2(${f(K.ax)},${f(K.r)})))-${f(K.r + .055)};if(wh<0.&&ax>${f(W - .36)})discard;
          ${K.stripe ? `{vec3 sc=vec3(${rgb(K.stripe[0]).map(f)});float b=on(rb(vec2(0.,p.y),vec2(0.,${f((K.stripe[1] + K.stripe[2]) / 2)}),vec2(1.,${f((K.stripe[2] - K.stripe[1]) / 2)}),.0));col=mix(col,sc,b*step(p.x,${f(h - .1)})*step(${f(-h + .35)},p.x));}` : ''}
          col=mix(col,vec3(.03),on(p.y-.3)*.92);                                  // 下まわり
          col=mix(col,vec3(.05),on(abs(wh-.012)-.014)*.75);
          float gap=1e3;${K.doors.map((z) => `gap=min(gap,abs(p.x-${f(z)}-(p.y-${f(K.belt)})*.03));`).join('')}gap=max(gap,-(p.y-.36));gap=max(gap,p.y-${f(K.belt + .08)});gap=min(gap,max(abs(p.y-.36),max(${f(K.doors[0])}-p.x,p.x-${f(K.doors[2])})));${K.slide ? `gap=min(gap,max(abs(p.y-${f(K.belt - .06)}),max(${f(K.doors[2])}-p.x,p.x-${f(h - .25)})));` : ''}
          float hood=max(abs(p.x-${f(cowl[0] + .02)}),0.);col*=1.-.8*on(gap-.006)*sd;col*=1.-.75*on(hood-.007)*step(.4,n0.y);
          ${[0, 1].map((i) => `{float d=rb(p,vec2(${f(K.doors[i + 1] - (K.slide && i ? K.doors[2] - K.doors[1] - .16 : .16))},${f(K.belt - .13)}),vec2(.085,.016),.014);col=mix(col,col*.55,on(abs(d)-.006)*sd);col=mix(col,mix(col,vec3(.8),.35),on(d)*sd);}`).join('')}
          // 窓
          float gl=0.,bl=0.;{float d=${poly(K.G)};d=d-.03;gl=on(d+.022)*sd;bl=on(d)*sd;}
          ${K.frost ? `{float d=${poly(K.frost)}-.02;float q=on(d)*sd;col=mix(col,vec3(.55,.6,.62),q);glow+=vec3(1.,.95,.85)*q*.6;}` : ''}
          float ww=${f(W)}*(1.-${f(K.tb)}*smoothstep(${f(K.belt)},${f(K.H)},p.y));
          float ty=(p.y-${f(cowl[1])})/${f(roofF[1] - cowl[1])};float fr=step(p.x,${f(roofF[0] + .1)})*step(.15,-n0.z)*step(.12,n0.y);
          {vec2 q=vec2(ax,p.y);float d=max(max(${f(cowl[1] - .015)}-p.y,p.y-${f(roofF[1] - .045)}),ax-ww+.13);float g2=on(d+.02)*fr;gl=max(gl,g2);bl=max(bl,on(d)*fr);}
          {float d=rb(vec2(ax,p.y),vec2(0.,${f((K.belt + .1 + rear[1] - .06) / 2)}),vec2(${f(W * (1 - K.tb) - .13)},${f((rear[1] - .06 - K.belt - .1) / 2)}),.05);float b=step(${f(h * .25)},p.x)*step(.12,n0.z);gl=max(gl,on(d+.02)*b);bl=max(bl,on(d)*b);}
          // 灯火と口もと
          float front=step(p.x,${f(-h + .5)}),back=step(${f(h - .42)},p.x);
          {float d=rb(vec2(ax,p.y+(ax-${f(K.lamp[0])})*-.12),vec2(${f(K.lamp[0] + .19)},${f((K.lamp[1] + K.lamp[2]) / 2)}),vec2(.19,${f((K.lamp[2] - K.lamp[1]) / 2)}),.05);float q=on(d)*front;float in1=length(vec2(ax-${f(K.lamp[0] + .1)},p.y-${f((K.lamp[1] + K.lamp[2]) / 2)}))-.055;vec3 lm=mix(vec3(.42,.45,.47),vec3(.95),on(in1));lm=mix(lm,vec3(.75,.42,.12),step(${f(K.lamp[0] + .3)},ax));col=mix(col,lm,q);col=mix(col,vec3(.06),on(abs(d)-.008)*front);rgh=mix(rgh,.08,q);glow+=vec3(1.,.93,.78)*on(in1-.03)*q*2.6;}
          {float d=rb(vec2(ax,p.y),vec2(${f(K.tail[0] + .14)},${f((K.tail[1] + K.tail[2]) / 2)}),vec2(.14,${f((K.tail[2] - K.tail[1]) / 2)}),.05);float q=on(d)*back;vec3 lm=mix(vec3(.42,.02,.015),vec3(.5,.16,.02),step(abs(p.y-${f(K.tail[1] + (K.tail[2] - K.tail[1]) * .3)}),.045));lm=mix(lm,vec3(.6),step(p.y,${f(K.tail[1] + (K.tail[2] - K.tail[1]) * .16)}));col=mix(col,lm,q);col=mix(col,vec3(.06),on(abs(d)-.007)*back);rgh=mix(rgh,.12,q);glow+=vec3(1.,.05,.03)*q*.9;}
          float nf=step(.3,-n0.z);{float d=rb(vec2(ax,p.y),vec2(0.,.33),vec2(${f(W * .68)},.075),.04);float q=on(d)*front*nf;col=mix(col,vec3(.025)+.03*step(.5,fract(p.y*38.)),q);}
          ${K.grille ? `{float d=rb(vec2(ax,p.y),vec2(0.,${f((K.lamp[1] + K.lamp[2]) / 2 - .05)}),vec2(${f(K.lamp[0] - .04)},.12),.03);float q=on(d)*front;col=mix(col,mix(vec3(.55),vec3(.04),step(.32,fract(p.y*17.))),q);}` : `{float d=rb(vec2(ax,p.y),vec2(0.,${f((K.lamp[1] + K.lamp[2]) / 2)}),vec2(${f(K.lamp[0] - .05)},.035),.02);col=mix(col,vec3(.05),on(d)*front);}`}
          {float d=length(vec2(ax,p.y-${f((K.lamp[1] + K.lamp[2]) / 2 + .015)}))-.045;col=mix(col,vec3(.75),on(d)*front);}
          col=mix(col,vec3(.018),bl);col=mix(col,vec3(.028,.036,.04),gl);rgh=mix(rgh,.03,gl);mtl=gl*.35;paint=1.-bl;
          float shade=smoothstep(.15,.6,p.y);col*=mix(.7,1.,shade);diffuseColor.rgb=col;glow*=uNight*vOn;
        }else if(kd<1.5){rgh=.7;}
        else if(kd<2.5){float r=length(vA.xy)/vA.w,a=atan(vA.y,vA.x);float sp=smoothstep(.1,.2,abs(sin(a*2.5))-.35*r);float hole=sp*smoothstep(.24,.28,r)*(1.-smoothstep(.84,.88,r));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03),hole);diffuseColor.rgb*=1.-.6*smoothstep(.93,.97,r);diffuseColor.rgb*=1.-.4*(1.-smoothstep(.09,.12,abs(r-.08)));rgh=.35;mtl=.55*(1.-hole);}
        else if(kd<3.5){glow=vec3(1.,.08,.04)*(.35+.9*step(.5,fract(uTime*1.6+step(0.,vL.x)*.5)));rgh=.2;}
        else {vec2 u=vA.xy;float t=0.;float c=floor(u.x*7.),e=fract(sin(c*12.9+vL.x)*43758.);t=step(.16,fract(u.x*5.))*step(abs(u.y-.36),.2)*step(.12,u.x)*step(u.x,.9)*step(.3,fract(u.x*11.+u.y*3.));t=max(t,step(abs(u.y-.8),.08)*step(abs(u.x-.5),.22)*step(.35,fract(u.x*13.)));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.13,.08),t*.85);rgh=.6;}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mtl;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glow;');
    }; m.customProgramCacheKey = () => 'car-' + name; return (mats[name] = m);
  }
  const PAINT = ['#f3f3f0', '#f3f3f0', '#c4c8ca', '#7d8388', '#1d1f22', '#22324f', '#7c1f22', '#d9cdb4', '#8fa9b5', '#5a6a55'];
  /* 1台だけの車（場面で走らせる） */
  const one = (name) => { const m = new T.Mesh(geo(name, 0), mat(name)); m.castShadow = m.receiveShadow = true; return m; };
  return { KINDS, geo, mat, one, PAINT };
})();
