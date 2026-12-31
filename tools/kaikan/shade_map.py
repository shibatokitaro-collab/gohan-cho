"""建物の高さから、地面1mごとの「日かげの高さ」と「空の見え方」を計算する。 python3 shade_map.py kaikan出力先"""
import json,base64,sys,math,numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import gaussian_filter,map_coordinates
K=sys.argv[1];M=json.loads(open(K+'/model.js').read().split('=',1)[1].strip().rstrip(';'))
v=np.frombuffer(base64.b64decode(M['v']),'<i2').reshape(-1,3)/20;ix=np.frombuffer(base64.b64decode(M['i']),'<u2').astype(int);a=b=0;T=[]
for n,m,k in M['g']: T.append(ix[a:a+n].reshape(-1,3)+b);a+=n;b+=m
T=v[np.concatenate(T)];N=1536;R=600;s=N/(2*R);H=Image.new('F',(N,N),0);d=ImageDraw.Draw(H)
n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9;f=(np.abs(n[:,2])>.15)&(T[:,:,2].mean(1)>2.2)
T=T[f];o=np.argsort(T[:,:,2].mean(1))
for t in T[o]: d.polygon([((x+R)*s,(R-y)*s) for x,y,_ in t],fill=float(t[:,2].mean()))
H=np.asarray(H).copy();print('height',H.max(),(H>2).mean())
SUN=np.array([-.30,-.95]);SUN/=np.linalg.norm(SUN);EL=math.radians(50) # 南南西
yy,xx=np.mgrid[0:N,0:N].astype(np.float32);S=H*0
for t in np.arange(.8,210,.8): S=np.maximum(S,map_coordinates(H,[yy-SUN[1]*t*s,xx+SUN[0]*t*s],order=0,mode='constant')-t*math.tan(EL))
sky=np.zeros_like(H)
for A in range(12):
  c,q=math.cos(A*math.pi/6),math.sin(A*math.pi/6);h=np.zeros_like(H)
  for t in [2,4,7,11,16,23,32,44,60,85]: h=np.maximum(h,map_coordinates(H,[yy-q*t*s,xx+c*t*s],order=0,mode='constant')/t)
  sky+=1/(1+h*h)/12
sky=np.where(H>2,1,sky);S=gaussian_filter(S,.6)
g=lambda x:(np.clip(x,0,1)*255).astype('u1')
Image.fromarray(np.hstack([g(np.sqrt(S/210)),g(gaussian_filter(sky,1))])).convert('RGB').save(K+'/img/shade.webp',lossless=True,quality=100);print('ok')
