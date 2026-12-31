"""焼き込んだ光のざらつきを、つながった面(島)ごとにならす。影のふちは、ざらつきより大きな差のある所だけ残す。"""
import numpy as np
from scipy.ndimage import gaussian_filter as G,distance_transform_edt as edt,find_objects
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def islands(L,R):
  from PIL import Image,ImageDraw
  k=np.round(L.reshape(-1,2)*65535).astype(np.int64);_,v=np.unique(k[:,0]*70000+k[:,1],return_inverse=True);v=v.reshape(-1,3);n=v.max()+1
  c=connected_components(coo_matrix((np.ones(len(v)*2),(np.r_[v[:,0],v[:,1]],np.r_[v[:,1],v[:,2]])),(n,n)),directed=False)[1][v[:,0]]+1
  im=Image.new('I',(R,R));d=ImageDraw.Draw(im)
  for t,i in zip(L*R-.5,c): d.polygon([tuple(p) for p in t],fill=int(i),outline=int(i))
  return np.asarray(im).copy()
def smooth(raw,L):
  raw=np.nan_to_num(np.asarray(raw,np.float32));R=raw.shape[0];I=islands(L,R);good=raw.sum(-1)>1e-6
  out=np.zeros_like(raw);ok=np.zeros((R,R),bool)
  for i,s in enumerate(find_objects(I),1):
    if s is None: continue
    m=(I[s]==i)&good[s]
    if not m.any(): continue
    p=9;M=np.pad(m,p).astype(np.float32);X=np.pad(raw[s]*m[...,None],((p,p),(p,p),(0,0)))
    # 飛びぬけて明るい点をおさえる
    def g(a,q): return G(a,q,mode='constant',truncate=3)
    w={q:np.maximum(g(M,q),1e-4) for q in(.8,1.6,3.2)};f=lambda q,X:np.stack([g(X[...,c],q)/w[q] for c in range(3)],-1)
    a3=f(3.2,X);lim=a3*3+.02;X=np.minimum(X,lim)*M[...,None]
    y=X.mean(-1);mu=g(y,1.6)/w[1.6];sd=np.sqrt(np.maximum(g((y-mu)**2*M,3.2)/w[3.2],1e-9))
    b,c_,d=f(.8,X),f(1.6,X),f(3.2,X)
    def mix(fine,coarse,q):
      ne=np.maximum(4*np.pi*q*q,1);z=np.abs((fine-coarse).mean(-1))/(sd/np.sqrt(ne)+1e-6);t=np.clip((z-2.2)/2.5,0,1);t=np.clip(g(t*M,1.)/np.maximum(g(M,1.),1e-4),0,1)[...,None];return coarse*(1-t)+fine*t
    r=mix(mix(b,c_,.8),d,1.6)[p:-p,p:-p]
    out[s][m]=r[m];ok[s]|=m
  ii=edt(~ok,return_distances=False,return_indices=True);return out[ii[0],ii[1]]
