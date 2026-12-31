"""MakeHuman(CC0)のデータから、服を着た人物を組み立てて歩かせる → people.bin/webp"""
import gzip,struct,json,sys,os,numpy as np,re
D='/tmp/claude-0/s/828915864059/scratchpad/hum/ara3d-data/package/assets/'
TG='/home/user/makehumancommunity/makehuman/makehuman/data/targets/'
def pack(f):
  d=gzip.open(D+f).read();o,e=json.JSONDecoder().raw_decode(d[8:].decode('latin1'))
  L=struct.unpack('<I',d[4:8])[0];b0=(8+L+3)//4*4;A={}
  for a in o['arrays']:
    t=np.dtype({'Uint32Array':'<u4','Uint16Array':'<u2','Uint8Array':'u1','Float32Array':'<f4','Int16Array':'<i2','Int8Array':'i1'}[a['type']]);A[a['name']]=np.frombuffer(d,t,a['length'],b0+a['offset'])
  return o['meta'],A

from PIL import Image
M0,B0=pack('base.pack');BASE=B0['positions'].reshape(-1,3).astype(float)
CAT=json.load(open(D+'catalog.json'))
def target(f):
  a=np.array([[float(x) for x in l.split()] for l in open(TG+f) if l.strip() and l[0]!="#"]).reshape(-1,4);return a[:,0].astype(int),a[:,1:]
W=np.zeros((len(BASE),len(M0['bones'])),np.float32)
for v in range(len(BASE)):
  a,b=B0['wOff'][v:v+2];W[v,B0['wBone'][a:b]]=B0['wVal'][a:b]
W/=np.maximum(W.sum(1,keepdims=True),1e-6)
NB=[b['name'] for b in M0['bones']];IX={n:i for i,n in enumerate(NB)}
def quads(A,sizes=None):
  fv=A['faceVerts'];fu=A['faceUVs'];sz=A['faceSizes'] if 'faceSizes' in A and len(A['faceSizes']) else None
  if sz is None: q=fv.reshape(-1,4);return q,fu.reshape(-1,4)
  o=np.r_[0,np.cumsum(sz)];Q=np.full((len(sz),4),-1,int);U=Q.copy()
  for k in range(4): m=sz>k;Q[m,k]=fv[o[:-1][m]+k];U[m,k]=fu[o[:-1][m]+k]
  Q[sz==3,3]=Q[sz==3,0];U[sz==3,3]=U[sz==3,0];return Q,U
def tris(Q,U):
  T=np.r_[Q[:,[0,1,2]],Q[:,[0,2,3]]];V=np.r_[U[:,[0,1,2]],U[:,[0,2,3]]];ok=(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2]);return T[ok],V[ok]
def fit(f,P):
  m,A=pack(f);r=A['refs'].reshape(-1,3);w=A['weights'].reshape(-1,3);s=[1,1,1]
  for k,q in enumerate(m['scale']):
    if q: s[k]=abs(P[q[0],k]-P[q[1],k])/q[2]
  X=(P[r]*w[...,None]).sum(1)+A['offsets'].reshape(-1,3)*s
  w2=(W[r]*np.maximum(w,0)[...,None]).sum(1);w2/=np.maximum(w2.sum(1,keepdims=True),1e-6)
  T,U=tris(*quads(A));return X,w2,T,A['uvs'].reshape(-1,2)[U],A['deleteVerts'],m
def img(n): return Image.open(D+'textures/'+n).convert('RGBA')
def tint(im,c,g=1):
  a=np.asarray(im).astype(float);a[...,:3]=a[...,:3]*np.array(c)*g;return Image.fromarray(a.clip(0,255).astype('u1'))
def rot(ax,deg):
  a=np.radians(deg);c,s=np.cos(a),np.sin(a);return {'x':np.array([[1,0,0],[0,c,-s],[0,s,c]]),'y':np.array([[c,0,s],[0,1,0],[-s,0,c]]),'z':np.array([[c,-s,0],[s,c,0],[0,0,1]])}[ax]
def pose(P,X,w,R):
  J=lambda n:P[M0['joints'][n]].mean(0);T={}
  for b in M0['bones']:pass
  par={b['name']:b['parent'] for b in M0['bones']};hd={b['name']:J(b['head']) for b in M0['bones']}
  def G(n):
    if n in T: return T[n]
    A,t=G(par[n]) if par[n] else (np.eye(3),np.zeros(3))
    r=R.get(n)
    if r is not None: h=hd[n];B=A@r;t=A@(h-r@h)+t;A=B
    T[n]=(A,t);return T[n]
  A=np.stack([G(n)[0] for n in NB]);t=np.stack([G(n)[1] for n in NB])
  return np.einsum('vb,bij,vj->vi',w,A,X)+w@t
g_=lambda p,m,s:np.exp(-(((p-m+.5)%1-.5)/s)**2)
def gait(p,arm=51,leg=1.,sw=1.,mode='walk'):
  R={};x=lambda a:rot('x',a)
  # 座標: x=左, y=上, z=前。前へ振る＝x軸まわりに負
  for s,q,sg in(('L',p,1),('R',p+.5,-1)):
    q%=1
    if mode=='walk':
      hip=8*leg+20*leg*np.cos(2*np.pi*q);kn=4+leg*(12*g_(q,.13,.07)+56*g_(q,.73,.11));an=leg*(-7*g_(q,.42,.12)+18*g_(q,.63,.07)-6*g_(q,.02,.06));a=18*sw*np.cos(2*np.pi*(q+.5))+2;el=-6+16*max(0,np.cos(2*np.pi*(q+.5)))
    else: hip=2*sg;kn=3;an=0;a=2*sg;el=-14
    R['upperleg01.'+s]=x(-hip)@rot('z',-2.5*sg);R['lowerleg01.'+s]=x(kn);R['foot.'+s]=x(an)
    R['upperarm01.'+s]=x(-a)@rot('z',-(arm-14)*sg);R['lowerarm01.'+s]=x(-el)@rot('z',-6*sg);R['clavicle.'+s]=rot('z',-4*sg)
    for f in range(2,6):
      for k in(1,2,3): R[f'finger{f}-{k}.{s}']=rot('z',-(14 if k==1 else 20)*sg)
  if mode=='phone': R['upperarm01.R']=x(-24)@rot('z',(arm-18));R['lowerarm01.R']=rot('y',34)@x(-88);R['head']=x(17);R['neck01']=x(8)
  if mode=='walk': R['spine03']=rot('y',5*sw*np.cos(2*np.pi*p));R['head']=x(3)@rot('y',-4*sw*np.cos(2*np.pi*p))
  return R
WHO=[ # 名前,性,服,服の色,髪,靴,身長,脚の振り,静止ポーズ
 ('m_suit','male','male_elegantsuit01',(1.15,1.15,1.25),'short02','shoes02',1.74,1,0),
 ('m_blue','male','toigo_male_double-breasted_suit',(1,1,1),'short04','shoes02',1.71,1,0),
 ('m_tie','male','toigo_suit_with_jacket_and_bowtie',(1,1,1),'short03','shoes02',1.77,1,0),
 ('m_cas','male','male_casualsuit03',(1,1,1),'short01','shoes04',1.72,1,0),
 ('m_tee','male','male_casualsuit06',(.93,.93,.9),'short03','shoes04',1.7,1,0),
 ('f_suit','female','toigo_female_suit',(1,1,1),'toigo_curled_under_bob','shoes01',1.6,.85,0),
 ('f_kim','female','mindfront_kimono',None,'elvs_reverse_french_braid_bun','shoes01',1.58,.3,0),
 ('f_mid','female','toigo_halter_dress_midi',None,'long01','shoes01',1.61,.6,0),
 ('f_flo','female','toigo_dress_with_tiered_skirt',None,'toigo_blunt_bob_with_bangs','shoes01',1.59,.6,0),
 ('f_ele','female','female_elegantsuit01',None,'ponytail01','shoes01',1.6,.8,0),
 ('f_lace','female','toigo_bodice_dress_with_lace_ruffle_skirt',None,'toigo_inverted_bob_with_bangs','shoes01',1.57,.6,0)]
x_=lambda g,*a:[c for c in a if not(g=='female' and 'shoes' in c[0])]
def make(who,simp):
  n,g,of,tc,hair,shoe,H,leg,still=who;P=BASE.copy();md='macrodetails/'
  for f,k in((f'{md}asian-{g}-young.target',1),(f'{md}universal-{g}-young-averagemuscle-averageweight.target',1),(f'{md}height/{g}-young-averagemuscle-averageweight-maxheight.target',.25)):
    i,d=target(f);P[i]+=d*k
  parts=[];body=np.ones(len(P),bool)
  for f,cell,al in x_(g,(f'proxies/outfit_{of}.pack',0,1),(f'proxies/shoes_{shoe}.pack',3,0),(f'proxies/hair_{hair}.pack',2,1),('proxies/eyes_low-poly.pack',4,0),('proxies/eyebrows_eyebrow%s.pack'%('006' if g=='male' else '010'),5,1)):
    X,w,T,U,dl,m=fit(f,P);parts.append([X,w,T,U,cell,m]);body[dl]=False
  Q,U=quads(B0);T,U=tris(Q,U);T=T.astype(int);ok=(T<13380).all(1)&body[T].any(1);T=T[ok];UB=B0['uvs'].reshape(-1,2)[U[ok]]
  if g=='female':
    c=P[T].mean(1);y0=P[:13380,1].min();ft=c[:,1]<y0+.95;toe=c[ft,2].max();heel=c[ft,2].min();sh=ft&((c[:,1]<y0+.34)|(c[:,2]>toe-.62)|((c[:,2]<heel+.42)&(c[:,1]<y0+.62)))
    parts.append([P,W,T[sh],np.full((sh.sum(),3,2),.5)+np.random.default_rng(1).random((sh.sum(),3,2))*.1,6,None]);T=T[~sh];UB=UB[~sh]
  parts.append([P,W,T,UB,1,None])
  if n=='f_kim':
    x,w,t,u,_,m=parts[0];cc=x[t].mean(1);wa=P[M0['joints']['spine04____head']].mean(0)[1];ob=(np.abs(cc[:,1]-wa-.35)<.95)&(np.abs(cc[:,0])<1.75);X2=x.copy();q=x-np.array([0,0,x[t[ob]].reshape(-1,3)[:,2].mean()]);X2[:,[0,2]]+=q[:,[0,2]]*.07
    uu=np.stack([(np.arctan2(x[t[ob]][...,0],x[t[ob]][...,2]-.2)/6.5+.5).clip(.01,.99),((x[t[ob]][...,1]-wa+.65)/2.1).clip(.01,.99)],-1);parts.append([X2,w,t[ob],uu,6,None])
  # 肌・服・髪・靴・目・眉を1枚に
  mat=lambda k,i:[c for c in CAT[k] if c['id']==i][0]['material']
  o=mat('outfits',of);im=img(o['diffuse'])
  if n=='f_kim':
    a=np.asarray(im).astype(float)[...,:3];k=np.random.default_rng(3);cl=np.array([[46,66,104],[232,223,205],[176,62,70],[201,165,88]]);h,w0=a.shape[:2];src=a.copy();L=src.mean(2,keepdims=True)/src.mean();isb=(np.abs(src-src[h//2,w0//2-0])<1e9)[...,:1]
    base=np.array([58,78,112.])*np.clip(L,.7,1.25)
    from PIL import ImageDraw
    J=Image.fromarray(base.clip(0,255).astype('u1'));d=ImageDraw.Draw(J)
    for _ in range(260):
      x,y=k.integers(0,w0),k.integers(0,h);r=k.integers(6,17)*w0/1024;c=tuple(int(v) for v in cl[k.integers(1,4)])
      for t in range(5): d.ellipse([x+r*np.cos(t*1.257)-r*.55,y+r*np.sin(t*1.257)-r*.55,x+r*np.cos(t*1.257)+r*.55,y+r*np.sin(t*1.257)+r*.55],fill=c)
      d.ellipse([x-r*.3,y-r*.3,x+r*.3,y+r*.3],fill=(210,170,90))
    im=J.convert('RGBA')
  elif n in('f_mid','f_lace','f_ele'): im=tint(img(o.get('solid') or f'outfit_{of}_solid.'+('png' if 'lace' in of else 'jpg')),{'f_mid':(.24,.29,.46),'f_lace':(.92,.86,.80),'f_ele':(.95,.95,1)}[n],1)
  if tc: im=tint(im,tc)
  hm=mat('hair',hair);hi=tint(img(hm['diffuse']),(1,1,1));a=np.asarray(hi).astype(float);l=a[...,:3].mean(2,keepdims=True);l=l/max(1,l[a[...,3]>128].mean());a[...,:3]=np.array([34,26,23])*np.clip(l,.4,2.2);hi=Image.fromarray(a.clip(0,255).astype('u1'))
  at=Image.new('RGBA',(1024,1024),(128,128,128,255));C={0:(0,0,512),1:(512,0,512),2:(0,512,512),3:(512,512,256),4:(768,512,256),5:(512,768,256),6:(768,768,256)}
  # 色のにじみ防止に、透明部の色も残して貼る
  def put(im,c): x,y,s=C[c];at.paste(im.resize((s,s),Image.LANCZOS),(x,y))
  put(im,0);put(img('skin_young_asian_%s.jpg'%g),1);put(hi,2);put(tint(img(mat('shoes',shoe)['diffuse']),(.5,.5,.5) if shoe!='shoes04' else (.8,.8,.8)),3);put(img('eyes_darkbrown.png'),4);e=np.asarray(img(mat('eyebrows','eyebrow006' if g=='male' else 'eyebrow010')['diffuse'])).copy();e[...,:3]=(28,20,18);put(Image.fromarray(e),5)
  ob=Image.new('RGBA',(256,256),(24,22,24,255))
  if n=='f_kim':
    from PIL import ImageDraw as ID
    ob=Image.new('RGBA',(256,256),(196,162,92,255));d=ID.Draw(ob)
    for i in range(0,256,16):
      for j in range(0,256,16): d.polygon([(i+8,j),(i+16,j+8),(i+8,j+16),(i,j+8)],outline=(120,70,40),fill=[(214,186,120),(168,60,58),(232,220,196)][(i//16*3+j//16)%3])
    d.rectangle([0,118,256,138],fill=(150,34,52))
  put(ob,6)
  X=[];Wt=[];T=[];UV=[];K=[];o=0
  for x,w,t,u,c,_ in parts:
    cx,cy,s=C[c];mx=u.max()
    if u.max()>1.02 or u.min()<-.02: fl=np.floor(u.min(1,keepdims=True));u=u-fl; print(n,'cell',c,'uv',u.min().round(2),u.max().round(2))
    u=np.clip(u,.004,.996);u=np.stack([(cx+u[...,0]*s)/1024,1-(cy+(1-u[...,1])*s)/1024],-1);used=np.unique(t);mp=np.full(len(x),-1);mp[used]=np.arange(len(used));X.append(x[used]);Wt.append(w[used]);T.append(mp[t]+o);UV.append(u);K+=[c]*len(t);o+=len(used)
  X=np.vstack(X);Wt=np.vstack(Wt);T=np.vstack(T);UV=np.vstack(UV);K=np.array(K)
  X,Wt,T,UV=simp(X,Wt,T,UV,K)
  # 歩行6コマ＋静止1コマ
  fr=[]
  for k in range(9):
    R=gait(k/8,leg=leg) if k<8 else gait(0,mode=still or 'stand');Y=pose(P,X,Wt,R);hh=P[:13380,1].max()-P[:13380,1].min();Y=Y*(H/hh);Y[:,1]-=np.percentile(Y[:,1],.15);Y[:,[0,2]]-=(P[:13380].mean(0)*H/hh)[[0,2]]
    fr.append(Y)
  return n,np.stack(fr),T,UV,at
