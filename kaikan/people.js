// 歩く人：MakeHuman(CC0)の体と服。骨の動きは8コマの頂点の表から補間する
window.PEOPLE=async(T,L,at)=>{
 const rest=()=>new Promise(r=>setTimeout(r,0)); // 形を作る合い間に 画面を動かす
 const rd=async u=>{const r=await fetch(u);if(!r.ok)throw 0;const s=atob((await r.json()).z),u8=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u8[i]=s.charCodeAt(i);return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())};
 const b=await rd('img/people.json'),n=new DataView(b.buffer).getUint32(0,true),H=JSON.parse(new TextDecoder().decode(b.subarray(4,4+n))),o=4+n;
 const tex=L.tx(at,{flipY:false,anisotropy:4});const MAX=24;
 const mk=(q)=>{const {nv,nt}=q,P=new Int16Array(nv*27),I=new Uint16Array(nt*3),uv=new Uint16Array(nv*2);
  // 差の形から もとの数に戻す（people_slim.py の逆）
  const g2=(p,n,i)=>{const z=b[o+p+i]|b[o+p+n+i]<<8;return z>>>1^-(z&1)};
  {const n=nv*27;let i=0;for(let f=0;f<9;f++)for(let a=0;a<3;a++){let s=0;const pf=f&&f<8?f-1:0;for(let v=0;v<nv;v++){s+=g2(q.p,n,i++);P[(f*nv+v)*3+a]=s*10+(f?P[(pf*nv+v)*3+a]:0)}}}
  for(let a=0,i=0;a<2;a++){let s=0;for(let v=0;v<nv;v++){s+=g2(q.u,nv*2,i++);uv[v*2+a]=Math.min(65535,s*32)}}
  for(let i=0,h=-1;i<nt*3;i++){I[i]=h+1-g2(q.i,nt*3,i);if(I[i]>h)h=I[i]}
  const W=nv,D=new Float32Array(W*18*4);
  const N=new Float32Array(nv*3),key=new Map,rp=new Uint32Array(nv);for(let i=0;i<nv;i++){const k=P[i*3]+','+P[i*3+1]+','+P[i*3+2];if(!key.has(k))key.set(k,i);rp[i]=key.get(k)}
  for(let f=0;f<9;f++){N.fill(0);const F=f*nv*3;for(let t=0;t<I.length;t+=3){const a=F+I[t]*3,c=F+I[t+1]*3,e=F+I[t+2]*3,x=P[c]-P[a],y=P[c+1]-P[a+1],z=P[c+2]-P[a+2],X=P[e]-P[a],Y=P[e+1]-P[a+1],Z=P[e+2]-P[a+2],A=y*Z-z*Y,B=z*X-x*Z,C=x*Y-y*X;for(const v of[I[t],I[t+1],I[t+2]]){const r=rp[v]*3;N[r]+=A;N[r+1]+=B;N[r+2]+=C}}
   for(let i=0;i<nv;i++){const r=rp[i]*3,l=Math.hypot(N[r],N[r+1],N[r+2])||1,k=(f*2*W+i)*4,m=k+W*4;D[k]=P[F+i*3]/1e4;D[k+1]=P[F+i*3+1]/1e4;D[k+2]=P[F+i*3+2]/1e4;D[m]=N[r]/l;D[m+1]=N[r+1]/l;D[m+2]=N[r+2]/l}}
  const t=new T.DataTexture(D,W,18,T.RGBAFormat,T.FloatType);t.needsUpdate=true;
  const g=new T.InstancedBufferGeometry;g.setAttribute('position',new T.BufferAttribute(new Float32Array(nv*3),3));g.setAttribute('uv',new T.BufferAttribute(uv,2,true));g.setIndex(new T.BufferAttribute(I,1));
  const pa=new T.InstancedBufferAttribute(new Float32Array(MAX*4),4),pb=new T.InstancedBufferAttribute(new Float32Array(MAX*4),4),pe=new T.InstancedBufferAttribute(new Float32Array(MAX*4),4);for(const x of[pa,pb,pe])x.setUsage(T.DynamicDrawUsage);g.setAttribute('pa',pa);g.setAttribute('pb',pb);g.setAttribute('pe',pe);g.instanceCount=0;
  const m=new T.Mesh(g,new T.ShaderMaterial({side:T.DoubleSide,uniforms:{...L.U,vt:{value:t},map:{value:tex}},
   vertexShader:`uniform highp sampler2D vt;attribute vec4 pa,pb,pe;varying vec3 w,n,E;varying vec2 u;varying float vd,al;
   vec3 F(int r){return texelFetch(vt,ivec2(gl_VertexID,r),0).xyz;}
   void main(){vec3 p,k;if(pb.y<0.){p=F(16);k=F(17);p.x+=sin(pb.w)*.008*p.y;}else{float f=mod(pb.y,8.);int a=int(f),c=int(mod(float(a)+1.,8.));f=fract(f);p=mix(F(a*2),F(c*2),f);k=mix(F(a*2+1),F(c*2+1),f);}
    p*=pb.x;float c=cos(pa.w),s=sin(pa.w);w=vec3(pa.x+p.x*c+p.z*s,pa.y+p.y,pa.z-p.x*s+p.z*c);n=vec3(k.x*c+k.z*s,k.y,-k.x*s+k.z*c);E=pe.rgb;al=pe.a;u=uv;vec4 m=viewMatrix*vec4(w,1.);vd=-m.z;gl_Position=projectionMatrix*m;}`,
   fragmentShader:L.COMMON+`uniform sampler2D map;varying vec3 w,n,E;varying vec2 u;varying float vd,al;
   void main(){if(w.y<clipY)discard;if(al<.99&&fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584))))>al)discard;vec3 N=normalize(n),V=normalize(cameraPosition-w);
    vec3 b=lin(texture2D(map,u).rgb)*1.05+.006;vec3 e=inside>.5?E*(.68+.42*N.y+.13*N.x):outL(w,N,1.);float f=pow(1.-max(dot(N,V),0.),4.);vec3 c=b*e+f*.05*e;
    gl_FragColor=vec4(tone(inside>.5?mix(c,amb*.75,smoothstep(40.,170.,vd)*.55):fog(c,vd)),1.);}`}));
  m.frustumCulled=false;return{m,g,pa,pb,pe,c:0}};
 const P=[];for(const h of H){P.push({a:mk(h.a),b:mk(h.b)});await rest()}const G=new T.Group;P.forEach(p=>G.add(p.a.m,p.b.m));
 // 足もとの影
 const sg=new T.PlaneGeometry(1,1);sg.rotateX(-Math.PI/2);const sh=new T.InstancedMesh(sg,new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:L.U,vertexShader:'varying vec2 q;varying float y;void main(){q=uv*2.-1.;vec4 p=instanceMatrix*vec4(position,1.);y=p.y;gl_Position=projectionMatrix*viewMatrix*p;}',fragmentShader:'varying vec2 q;varying float y;uniform float clipY;void main(){if(y<clipY+.1)discard;float r=length(q);gl_FragColor=vec4(.04,.035,.03,.62*pow(max(1.-r,0.),1.4));}'}),160);sh.frustumCulled=false;sh.renderOrder=1;G.add(sh);
 // fo:{a,u,L,t,o,b,v,k,s,ph,z(t)} を歩かせ、近い人だけ細かい形で描く
 const X=new T.Matrix4,near=(l,x,y,z)=>{let b=null,m=1e9;for(const p of l){const q=(p[0]-x)**2+(p[2]-z)**2+4*(p[1]-y)**2;if(q<m){m=q;b=p}}return b};
 const upd=(folk,cam,time,probes,inside)=>{for(const p of P)p.a.c=p.b.c=0;let ns=0;const cx=cam.position.x,cy=cam.position.y,cz=cam.position.z,D=new T.Vector3;cam.getWorldDirection(D);const Q=[];
  for(const f of folk){let t=f.t,al=1;if(f.v){const L0=f.t1-f.t0;t=((f.t-f.t0+time*f.v*f.b)%L0+L0)%L0+f.t0;al=Math.min(1,(t-f.t0)/1.2,(f.t1-t)/1.2)}const x=f.a[0]+f.u[0]*t-f.u[1]*f.o,z=-(f.a[1]+f.u[1]*t+f.u[0]*f.o),dx=x-cx,dz=z-cz,d=Math.hypot(dx,dz);if(d>75||Math.abs(f.z+1.6-cy)>7)continue;if(d>3&&(dx*D.x+dz*D.z)/d<.1)continue;if(d<1.1)al=Math.min(al,Math.max(0,(d-.55)/.55));if(al<=0)continue;Q.push([d,f,x,z,al,t])}
  Q.sort((a,b)=>a[0]-b[0]);Q.length=Math.min(Q.length,60);
  Q.forEach(([d,f,x,z,al,t],i)=>{const q=P[f.k%P.length][i<9&&d<16?'a':'b'];if(q.c>=MAX)return;const j=q.c++;if(!f.e||f.et!=inside||f.v&&Math.random()<.05){const e=probes&&near(probes,x,f.z,z);f.e=e?e.slice(3):[.6,.6,.6];f.et=inside}
   q.pa.setXYZW(j,x,f.z,z,f.r);q.pb.setXYZW(j,f.s,f.v?(t*(1/1.42)*8*f.b+f.ph*8+800)%8:-1,0,time*.8+f.ph*6);q.pe.setXYZW(j,...f.e,al);X.makeScale(.95,1,.95);X.setPosition(x,f.z+.02,z);sh.setMatrixAt(ns++,X)});
  for(const p of P)for(const q of[p.a,p.b]){q.g.instanceCount=q.c;q.m.visible=q.c>0;q.pa.needsUpdate=q.pb.needsUpdate=q.pe.needsUpdate=true}sh.count=ns;sh.instanceMatrix.needsUpdate=true};
 return{G,upd,near}};
