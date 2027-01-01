/* ===== 書き出し：形と素材の名前を取り出す（光の計算は bake.py） ===== */
window.__gen=(route,mode)=>{
 const line=Object.values(LN).find(l=>l.route==route&&(!l.k||1));const W=WALK[route][mode],b=buildRoute(W,line);
 const texName=new Map;for(const k in TH)for(const p of['f','w','cm'])if(TH[k][p])texName.set(TH[k][p],p+':'+k);for(const k in Tc)texName.set(Tc[k],'t:'+k);POST.forEach((t,i)=>texName.set(t,'p:'+i));
 const G={},imgs={},v=new T.Vector3,X=new T.Matrix4,Y=new T.Matrix4;let ni=0;
 const g_=(k,o)=>G[k]=G[k]||{...o,p:[],uv:[],c:[],o:[]};
 for(const side of['inn','out']){const root=b[side];root.updateMatrixWorld(true);root.traverse(m=>{
  if(!m.isMesh||m.material===propMat||m.material.isShaderMaterial)return;const mt=m.material,g=m.geometry;if(!mt||Array.isArray(mt)){ // 看板：表だけ絵
  }
  const ms=Array.isArray(mt)?mt:[mt],P=g.attributes.position,U=g.attributes.uv,C=g.attributes.color,I=g.index?g.index.array:null,N=I?I.length:P.count;
  const grp=g.groups.length&&ms.length>1?g.groups:[{start:0,count:N,materialIndex:0}];
  const orient=g.type=='BufferGeometry'||g.type=='ShapeGeometry'||g.type=='CircleGeometry'?1:0;
  const mats=[];if(m.isInstancedMesh)for(let i=0;i<m.count;i++){const a=new T.Matrix4;m.getMatrixAt(i,a);mats.push(a.premultiply(m.matrixWorld))}else mats.push(m.matrixWorld);
  for(const gr of grp){const M0=ms[gr.materialIndex];let k,o={side,orient};if(M0.map){let n=texName.get(M0.map);if(!n){n='i:'+(m.userData.sign||'x')+(ni++);const c=M0.map.image;imgs[n]=c.toDataURL('image/png');texName.set(M0.map,n)}k=n;o.map=n}else k='flat';
   if(M0.vertexColors&&M0.transparent&&!M0.map&&M0.color.getHexString()=='ffffff'&&!M0.opacity<1){ // 光と影の板
    if(!M0.depthWrite&&C){for(let q=0;q<P.count;q+=4){const al=[0,1,2,3].map(j=>C.getW(q+j)),r=C.getX(q);if(al.every(a=>a>.99)&&r>.9){const e=g_(side+'|light',{side,orient:1,light:1});for(const j of[0,1,2,0,2,3]){v.fromBufferAttribute(P,q+j).applyMatrix4(m.matrixWorld);e.p.push(+v.x.toFixed(3),+v.y.toFixed(3),+v.z.toFixed(3));e.uv.push(0,0);e.c.push(1,1,1)}}}return}}
   const col=M0.color,tr=M0.transparent&&M0.opacity<1?M0.opacity:0;const e=g_(side+'|'+k+'|'+orient+(tr?'|tr':'')+(M0.transparent&&M0.map?'|a':'')+(m.isInstancedMesh?'|n':''),{...o,tr,inst:m.isInstancedMesh?1:0,alpha:!!(M0.transparent&&M0.map)});
   for(const a of mats)for(let q=gr.start;q<gr.start+gr.count;q++){const i=I?I[q]:q;v.fromBufferAttribute(P,i).applyMatrix4(a);e.p.push(+v.x.toFixed(3),+v.y.toFixed(3),+v.z.toFixed(3));if(U)e.uv.push(+U.getX(i).toFixed(3),+U.getY(i).toFixed(3));else e.uv.push(0,0);
    e.c.push(+col.r.toFixed(3),+col.g.toFixed(3),+col.b.toFixed(3))}}
 })}
 const pi=o=>{const r={};for(const k in o)r[k]=o[k].map(a=>[+a.x.toFixed(2),+a.y.toFixed(2),+a.z.toFixed(2),+(a.r||0).toFixed(3),a.c||'',+(a.s||1).toFixed(2)]);return r};
 return{G,imgs,inn:pi(b.A),out:pi(b.addO),path:W.path,legs:W.legs}};
window.__tex=()=>{const o={};for(const k in TH)for(const p of['f','w','cm'])if(TH[k][p])o[p+'_'+k]=TH[k][p].image.toDataURL('image/png');POST.forEach((t,i)=>o['p_'+i]=t.image.toDataURL('image/png'));for(const k of['brick','black','kpillar','kfloor',...Object.keys(FS)])o['t_'+k]=front(k).image.toDataURL('image/png');o.t_win=winT().image.toDataURL();o.t_ev=evSign().image.toDataURL('image/png');if(Tc.ring)o.t_ring=Tc.ring.image.toDataURL();return o};
window.__props=()=>{const o={};for(const k in PG){const g=PG[k];o[k]={p:[...g.attributes.position.array].map(a=>+a.toFixed(3)),i:[...g.index.array],c:[...g.attributes.col.array]}}return o};
