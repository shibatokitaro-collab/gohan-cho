"""通路ごとの照明を Cycles で計算して焼き込む。 python3 bake.py 作業フォルダ 出力先 route-mode ...
出力: {route}-{mode}.bin（形）, .webp（光）。明るさは sqrt(L/4) で8bitにする。"""
import bpy,json,sys,os,time,math,struct,numpy as np,colorsys
from PIL import Image
D,O=sys.argv[1:3];SMP=int(os.environ.get('SMP','64'));RES=int(os.environ.get('RES','2048'))
lin=lambda c:np.where(np.asarray(c,float)<=.04045,np.asarray(c,float)/12.92,((np.asarray(c,float)+.055)/1.055)**2.4)
PR=json.load(open(D+'/props.json'));_t={}
def avg(k,imgs):
  if k not in _t:
    if k.startswith('i:'): import io,base64;im=Image.open(io.BytesIO(base64.b64decode(imgs[k].split(',')[1])))
    else: im=Image.open(f"{D}/tex/{k.replace(':','_')}.png")
    a=np.asarray(im.convert('RGB').resize((64,64))).reshape(-1,3)/255.;_t[k]=lin(a).mean(0)
  return _t[k]
def denoise(a):
  import ctypes as C,glob
  lib=C.CDLL(next(f for q in sys.path for f in glob.glob(q+'/bpy/lib/libOpenImageDenoise.so.2')));v=C.c_void_p
  for f in('oidnNewDevice','oidnNewFilter'): getattr(lib,f).restype=v
  d=v(lib.oidnNewDevice(1));lib.oidnCommitDevice(d);f=v(lib.oidnNewFilter(d,b'RT'));a=np.ascontiguousarray(a,np.float32);o=np.zeros_like(a);h,w=a.shape[:2]
  lib.oidnSetSharedFilterImage.argtypes=[v,C.c_char_p,v,C.c_int]+[C.c_size_t]*5
  lib.oidnSetSharedFilterImage(f,b'color',a.ctypes.data,3,w,h,0,0,0);lib.oidnSetSharedFilterImage(f,b'output',o.ctypes.data,3,w,h,0,0,0)
  lib.oidnSetFilterBool.argtypes=[v,C.c_char_p,C.c_bool];lib.oidnSetFilterBool(f,b'hdr',True);lib.oidnCommitFilter(f);lib.oidnExecuteFilter(f);m=C.c_char_p();e=lib.oidnGetDeviceError(d,C.byref(m));assert not e,m.value;return o
def export(job,P,U,C,K,L,nn,lm,keys,meta,S,SL,legs):
  import gzip;R=lm.shape[0];o=np.argsort(K,kind='stable');P,U,C,K,L,nn=(x[o] for x in(P,U,C,K,L,nn))
  # 場所ごとの明るさ（人や物を照らす）
  fl=np.where(nn[:,2]>.8)[0];A,B_,C_=P[fl,0,:2],P[fl,1,:2],P[fl,2,:2];zt=P[fl,:,2].mean(1);den=(B_[:,1]-C_[:,1])*(A[:,0]-C_[:,0])+(C_[:,0]-B_[:,0])*(A[:,1]-C_[:,1]);LP=[]
  for i in range(0,len(S)):
    j=min(i+1,len(S)-1);i0=i if j>i else i-1;d=S[j][:2]-S[i0][:2];d=d/(np.linalg.norm(d)+1e-9);w=legs[SL[i]][4]
    for q in(-.36,0,.36):
      p=S[i][:2]+np.array([-d[1],d[0]])*q*w;a=((B_[:,1]-C_[:,1])*(p[0]-C_[:,0])+(C_[:,0]-B_[:,0])*(p[1]-C_[:,1]))/den;b=((C_[:,1]-A[:,1])*(p[0]-C_[:,0])+(A[:,0]-C_[:,0])*(p[1]-C_[:,1]))/den
      h=np.where((a>=0)&(b>=0)&(a+b<=1)&(np.abs(P[fl][:,:,2].min(1)-(S[i][2]-1.5))<.45))[0]
      if len(h)==0: continue
      h=h[0];uv=a[h]*L[fl[h],0]+b[h]*L[fl[h],1]+(1-a[h]-b[h])*L[fl[h],2];x,y=(uv*R).astype(int);e=lm[max(0,y-3):y+4,max(0,x-3):x+4].reshape(-1,3).mean(0);LP.append([round(float(v),2) for v in(p[0],S[i][2]-1.5,-p[1])]+[round(float(v),3) for v in e])
  X=P[:,:,[0,2,1]]*[1,1,-1];col=np.repeat(C[:,None],3,1);kk=np.concatenate([np.round(X.reshape(-1,3),3),np.round(U.reshape(-1,2),3),np.round(L.reshape(-1,2)*65535),np.round(col.reshape(-1,3)*255),np.repeat(K,3)[:,None]],1);u,inv=np.unique(kk,axis=0,return_inverse=True);inv=inv.reshape(-1)
  g=[];s=0
  for i,m in enumerate(meta):
    n=int((K==i).sum())*3
    if n: g.append(dict({k:v for k,v in m.items() if v},s=s,n=n))
    s+=n
  h=json.dumps(dict(g=g,nv=len(u),ni=len(inv),lp=LP),separators=(',',':')).encode();h+=b' '*(-len(h)%4);c4=np.zeros((len(u),4),'u1');c4[:,:3]=u[:,7:10]
  open(f'{O}/{job}.bin','wb').write(gzip.compress(struct.pack('<I',len(h))+h+u[:,:3].astype('<f4').tobytes()+u[:,3:5].astype('<f4').tobytes()+u[:,5:7].astype('<u2').tobytes()+c4.tobytes()+inv.astype('<u4').tobytes(),9))
  Image.fromarray((np.sqrt(np.clip(lm[::-1]/4,0,1))*255).round().astype('u1')).save(f'{O}/{job}.webp',quality=88,method=5)
  e=np.array(LP)[:,3:].mean(1) if LP else [0];print(job,'verts',len(u),'E',np.percentile(e,[5,50,95]).round(2),[round(os.path.getsize(f'{O}/{job}.{x}')/1e6,2) for x in('bin','webp')],flush=True)
WARM={'nb','bldg','bldg1','kaikan','dome','mstone'}
def mat(name,kind,imgs=None):
  m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree;n.nodes.clear();o=n.nodes.new('ShaderNodeOutputMaterial');a=n.nodes.new('ShaderNodeAttribute')
  a.attribute_name='em' if kind=='em' else 'al';s=n.nodes.new('ShaderNodeEmission' if kind=='em' else 'ShaderNodeBsdfDiffuse');n.links.new(a.outputs['Color'],s.inputs['Color']);n.links.new(s.outputs[0],o.inputs['Surface']);return m
def mesh(name,P,T,al,em,isem):
  me=bpy.data.meshes.new(name);me.from_pydata(P.tolist(),[],T.tolist())
  for k,v in(('al',al),('em',em)):
    a=me.attributes.new(k,'FLOAT_COLOR','FACE') if False else me.color_attributes.new(k,'FLOAT_COLOR','CORNER');c=np.ones((len(T)*3,4),np.float32);c[:,:3]=np.repeat(v,3,0);a.data.foreach_set('color',c.ravel())
  me.materials.append(mat(name+'d','d'));me.materials.append(mat(name+'e','em'));me.polygons.foreach_set('material_index',isem.astype(np.int32));ob=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(ob);return ob
for job in sys.argv[3:]:
  if os.environ.get('REPACK'):
    z=np.load(f'{D}/{job}-geo.npz');M=json.load(open(f'{D}/{job}-meta.json'));J=json.load(open(f'{D}/{job}.json'));path=np.array(J['path']);legs=J['legs'];ps=list(zip(path[:-1],path[1:]))
    S=np.concatenate([np.linspace(a,b,max(2,int(np.linalg.norm(b-a)/1.5))) for a,b in ps])+[0,0,1.5];SL=np.concatenate([[i]*max(2,int(np.linalg.norm(b-a)/1.5)) for i,(a,b) in enumerate(ps)])
    export(job,z['P'],z['U'],z['C'],z['K'],z['L'],z['N'],np.load(f'{D}/{job}-lm.npy').astype(np.float32),M['keys'],M['meta'],S,SL,legs);continue
  t0=time.time();bpy.ops.wm.read_factory_settings(use_empty=True);_t.clear();J=json.load(open(f'{D}/{job}.json'));path=np.array(J['path']);legs=J['legs']
  seg=[(path[i],path[i+1],legs[i]) for i in range(len(legs))]
  S=np.concatenate([np.linspace(a,b,max(2,int(np.linalg.norm(b-a)/1.5))) for a,b,_ in seg])+[0,0,1.5];SL=np.concatenate([[i]*max(2,int(np.linalg.norm(b-a)/1.5)) for i,(a,b,_) in enumerate(seg)])
  from scipy.spatial import cKDTree;kd=cKDTree(S);RP=[];RU=[];RC=[];RK=[];keys=[];meta=[];al=[];em=[];ie=[];OR=[]
  for k,g in J['G'].items():
    if g['side']!='inn': continue
    p=np.array(g['p'],float).reshape(-1,3,3);p=np.stack([p[...,0],-p[...,2],p[...,1]],-1)  # 地図座標(東,北,上)
    u=np.array(g['uv'],float).reshape(-1,3,2);c=np.array(g['c'],float).reshape(-1,3,3)[:,0]
    n=np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]);ok=np.linalg.norm(n,axis=1)>1e-5;p,u,c,n=p[ok],u[ok],c[ok],n[ok];ce=p.mean(1);_,ix=kd.query(ce)
    if g['orient']:
      f=((S[ix]-ce)*n).sum(1)<0;p[f]=p[f][:,::-1];u[f]=u[f][:,::-1]
    th=[legs[SL[i]][1] for i in ix];w=np.array([[1,.84,.64] if t in WARM else [1,.985,.95] for t in th]);A=lin(c);E=np.zeros((len(p),3));mk=g.get('map','')
    if g.get('light'): E=w*15
    elif mk:
      a=avg(mk,J['imgs']);A=A*a
      if mk=='t:ring': E=np.tile(a,(len(p),1))*w*17
      elif mk[:2]=='i:' : E=np.tile(a,(len(p),1))*1.4
      elif mk[:2]=='p:' : E=np.tile(a,(len(p),1))*.5
      elif mk in('t:banana','t:newdays','t:starbucks','t:seijo','t:mondo','t:win'): E=np.tile(a,(len(p),1))*2.2
      elif mk in('t:board','t:stained'): E=np.tile(a,(len(p),1))*2.
    else:
      wh=(c>.995).all(1);E[wh]=w[wh]*(50 if g['orient'] else 15)
    OR.append(np.full(len(p),bool(g['orient'])));i=len(keys);keys.append(k);meta.append({q:g.get(q) for q in('map','tr','alpha','light','inst')});RP.append(p);RU.append(u);RC.append(c);RK+=[i]*len(p);al.append(A*np.ones((len(p),1)));em.append(E);ie.append((E.sum(1)>0))
  P=np.concatenate(RP);U=np.concatenate(RU);C=np.concatenate(RC);K=np.array(RK);AL=np.concatenate(al).clip(.01,.9);EM=np.concatenate(em);IE=np.concatenate(ie)
  # 歩く位置から一度も見えない面は捨てる（光の絵の解像度をそのぶん上げる）
  from mathutils.bvhtree import BVHTree;from mathutils import Vector
  bv=BVHTree.FromPolygons(P.reshape(-1,3).tolist(),np.arange(len(P)*3).reshape(-1,3).tolist());nn=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]);nn/=np.linalg.norm(nn,axis=1,keepdims=True)
  E0=np.concatenate([S,S+[0,0,.5]]) ;ke=cKDTree(S[::2]);SS=S[::2];tr=np.array([bool(m.get('tr') or m.get('alpha')) for m in meta])[K];vis=np.zeros(len(P),bool)
  B=np.array([[1,1,1],[.9,.05,.05],[.05,.9,.05],[.05,.05,.9],[.5,.45,.05],[.05,.5,.45],[.45,.05,.5]],float);B/=B.sum(1,keepdims=True)
  OR=np.concatenate(OR);flip=np.zeros(len(P),bool)
  for i in range(len(P)):
    big=np.linalg.norm(P[i].max(0)-P[i].min(0));pt=B@P[i]
    if (tr[i] or IE[i]) and not OR[i]: vis[i]=True;continue
    if big>12: pt=np.concatenate([pt,np.random.default_rng(1).dirichlet((1,1,1),14)@P[i]])
    vote=0
    for q0 in(pt if big>.5 else pt[:4]):
      js=ke.query_ball_point(q0,34);js=sorted(js,key=lambda j:np.abs(SS[j]-q0).sum())
      for j in js[:4]+js[4:40:4]:
        d=SS[j]-q0;sd=(d*nn[i]).sum()
        if abs(sd)<1e-3 or (sd<0 and not OR[i]): continue
        q=q0+nn[i]*(.012 if sd>0 else -.012);d=SS[j]-q;l=np.linalg.norm(d);h=bv.ray_cast(Vector(q),Vector(d/l),l-.02)
        if h[0] is None or tr[h[2]]: vote+=1 if sd>0 else -1;break
      if vote and big<=.5: break
    vis[i]=bool(vote) or tr[i] or IE[i];flip[i]=vote<0
  P[flip]=P[flip][:,::-1];U[flip]=U[flip][:,::-1]
  print(job,'visible',vis.sum(),'/',len(vis),'%.0fs'%(time.time()-t0),flush=True);hidden=(P[~vis],AL[~vis]);P,U,C,K,AL,EM,IE=(x[vis] for x in(P,U,C,K,AL,EM,IE))
  # つながった面どうしは頂点を共有させる（光の境目を出さない）
  nn=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]);nn/=np.linalg.norm(nn,axis=1,keepdims=True)
  key=np.concatenate([np.round(P.reshape(-1,3),2),np.repeat(np.round(nn,1),3,0)+0.,np.repeat(K,3)[:,None]],1);_,fi,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);V=P.reshape(-1,3)[fi];T=inv.reshape(-1,3)
  good=(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2]);T,P,U,C,K,AL,EM,IE,nn=(x[good] for x in(T,P,U,C,K,AL,EM,IE,nn))
  ob=mesh('s',V,T,AL,EM,IE);me=ob.data;assert len(me.polygons)==len(T)
  if len(hidden[0]): mesh('h',hidden[0].reshape(-1,3),np.arange(len(hidden[0])*3).reshape(-1,3),hidden[1],np.zeros((len(hidden[0]),3)),np.zeros(len(hidden[0]),bool))
  # 置物は影を落とすだけ
  OP=[];OT=[];OA=[];OE=[];OI=[];o=0
  for k,l in J['inn'].items():
    if k not in PR or k in('suit','dress','casual','bag','stand','chand'): continue
    q=np.array(PR[k]['p']).reshape(-1,3);t=np.array(PR[k]['i']).reshape(-1,3);c=np.array(PR[k]['c']).reshape(-1,4)
    for x,y,z,r,col,s in l:
      a,b,cc=q.T*s;X=a*math.cos(r)+cc*math.sin(r);Z=-a*math.sin(r)+cc*math.cos(r);OP.append(np.stack([x+X,y-Z,z+b],1));OT.append(t+o);o+=len(q);fc=c[t[:,0]];OA.append(lin(fc[:,:3]/255));e=fc[:,3]>1.5;OE.append(lin(fc[:,:3]/255)*e[:,None]*2);OI.append(e)
  if OP: mesh('o',np.concatenate(OP),np.concatenate(OT),np.concatenate(OA).clip(.02,.8),np.concatenate(OE),np.concatenate(OI))
  hi=path[:,2].max()>1 or any(l[0] in('out','x') for l in legs)
  if hi:
    w=bpy.data.worlds.new('w');bpy.context.scene.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.88,1,1);w.node_tree.nodes['Background'].inputs[1].default_value=1.6
    c=path.mean(0);bpy.ops.mesh.primitive_plane_add(size=1600,location=(c[0],c[1],-.3));gp=bpy.context.object;gp.data.materials.append(mat('g','d'))
    for d in range(1): pass
    bpy.ops.mesh.primitive_cube_add(size=1,location=(c[0],c[1],-20.4));q=bpy.context.object;q.scale=(1600,1600,40);bpy.data.objects.remove(q)
  bpy.context.view_layer.objects.active=ob
  for x in bpy.context.selected_objects: x.select_set(False)
  ob.select_set(True);me.uv_layers.new(name='lm');bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(40),island_margin=.0012,area_weight=0,scale_to_bounds=False);bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.average_islands_scale();bpy.ops.object.mode_set(mode='OBJECT')
  sc=np.array([4. if m['inst'] else 1. for m in meta])[K];L=np.empty(len(T)*6);me.uv_layers['lm'].data.foreach_get('uv',L);L=(L.reshape(-1,6)*sc[:,None]);me.uv_layers['lm'].data.foreach_set('uv',L.ravel());bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.pack_islands(margin=.0012,rotate=True);bpy.ops.object.mode_set(mode='OBJECT')
  L=np.empty(len(T)*6);me.uv_layers['lm'].data.foreach_get('uv',L);L=L.reshape(-1,3,2)
  ar=np.linalg.norm(np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]),axis=1).sum();ua=np.abs(np.cross(np.c_[L[:,1]-L[:,0],np.zeros(len(L))],np.c_[L[:,2]-L[:,0],np.zeros(len(L))])[:,2]).sum();print(job,'tris',len(T),'px/m %.1f'%(RES*math.sqrt(ua/ar)),'uv %.0fs'%(time.time()-t0),flush=True)
  im=bpy.data.images.new('lm',RES,RES,float_buffer=True,is_data=True)
  for m in me.materials:
    t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=im;m.node_tree.nodes.active=t
  s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=SMP;s.cycles.max_bounces=5;s.cycles.diffuse_bounces=5;s.cycles.use_adaptive_sampling=False;s.cycles.sample_clamp_indirect=6;s.render.bake.margin=3;s.render.bake.margin_type='EXTEND'
  bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'})
  a=np.empty(RES*RES*4,np.float32);im.pixels.foreach_get(a);a=a.reshape(RES,RES,4)
  np.save(f'{D}/{job}-raw.npy',a[...,:3].astype(np.float16));rgb=a[...,:3];void=rgb.sum(-1)<=1e-6
  # 島のあいだの黒い所を近くの色で埋めてから、ざらつきを取る
  from scipy.ndimage import distance_transform_edt as edt;ii=edt(void,return_distances=False,return_indices=True);lm=denoise(rgb[ii[0],ii[1]])
  np.save(f'{D}/{job}-lm.npy',lm.astype(np.float16));np.savez(f'{D}/{job}-geo.npz',P=P,U=U,C=C,K=K,L=L,N=nn,AL=AL,IE=IE);json.dump(dict(keys=keys,meta=meta),open(f'{D}/{job}-meta.json','w'))
  export(job,P,U,C,K,L,nn,lm,keys,meta,S,SL,legs)
  print(job,'done %.0fs'%(time.time()-t0),flush=True)
