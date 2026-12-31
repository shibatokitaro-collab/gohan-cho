import pickle,json,numpy as np,struct,sys,gzip
from PIL import Image,ImageFilter,ImageDraw
from PIL import Image
OUT=sys.argv[1];N='m_suit m_blue m_tie m_cas m_tee f_suit f_kim f_mid f_flo f_ele f_lace'.split()
H=[];B=[];o=0;S=512
at=Image.new('RGB',(S*4,S*3))
def put(a):
  global o
  b=a.tobytes();b+=b'\0'*(-len(b)%4);B.append(b);r=o;o+=len(b);return r
for i,n in enumerate(N):
  e={'n':n}
  for l,p in(('a','p'),('b','p1')):
    _,X,T,UV,*r=pickle.load(open(f'hum/{p}_{n}.pkl','rb'));X=np.asarray(X,float)
    if l=='a':
      y0=X[8][:,1].min();h=X[8][:,1].max()-y0;print(n,'height units',round(h,2))
    X=X-[0,y0,0]
    T=np.asarray(T);UV=np.asarray(UV).reshape(-1,2)
    k=np.c_[T.reshape(-1),np.round(UV*2048)].astype(int);u,fi,inv=np.unique(k,axis=0,return_index=True,return_inverse=True);V=X[:,u[:,0]];uv=UV[fi]
    uv=np.stack([(i%4+uv[:,0].clip(.002,.998))/4,(i//4+1-uv[:,1].clip(.002,.998))/3],1)
    e[l]=dict(nv=V.shape[1],nt=len(T),p=put(np.round(V*1e4).astype('<i2')),u=put(np.round(uv*65535).astype('<u2')),i=put(inv.reshape(-1).astype('<u2')))
  H.append(e);im=Image.open(f'hum/p_{n}.png').convert('RGB');sk=im.crop((512,0,1024,512));a=np.asarray(sk).astype(float);med=np.median(a[60:120,120:240].reshape(-1,3),0)
  m=Image.new('L',(512,512),0);d_=ImageDraw.Draw(m);d_.polygon([(40,120),(300,120),(318,250),(300,425),(196,424),(150,424),(50,424),(40,330)],fill=255);d_.rectangle([0,170,100,250],fill=255);d_.ellipse([385,430,512,512],fill=255);m=m.filter(ImageFilter.GaussianBlur(9));im.paste(Image.composite(Image.new('RGB',(512,512),tuple(int(q) for q in med)),sk,m),(512,0))
  if n=='m_tee': im.paste(tuple(np.median(np.asarray(im)[90:200,20:180].reshape(-1,3),0).astype(int).tolist()),(0,0,512,215))
  at.paste(im.resize((S,S),Image.LANCZOS),(i%4*S,i//4*S))
d=b''.join(B);j=json.dumps(H,separators=(',',':')).encode();j+=b' '*(-len(j)%4);open(OUT+'/people.bin','wb').write(gzip.compress(struct.pack('<I',len(j))+j+d,9));at.save(OUT+'/people.webp',quality=84);print(len(d)/1e6)
