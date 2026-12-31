import sys;sys.path.insert(0,'.');sys.argv=['x'];import bpy,numpy as np,json
from people import *
from mathutils.bvhtree import BVHTree
BUD={0:3200,1:900,11:900,2:1300,3:360,4:120,5:60,6:420}
import os
LOD=os.environ.get('LOD','')
if LOD: BUD={0:560,1:170,11:170,2:230,3:70,4:24,5:20,6:80}
from scipy.spatial import cKDTree
def simp(X,Wt,T,UV,K):
  RX=[];RW=[];RT=[];RU=[];o=0
  K=K.copy();cy=X[T].mean(1);K[(K==1)&(cy[:,1]<X[:,1].max()-2.5)]=11
  for c in np.unique(K):
    t0=T[K==c];u0=UV[K==c];us=np.unique(t0);mp=np.full(len(X),-1);mp[us]=np.arange(len(us));x=X[us];w0=Wt[us]
    me=bpy.data.meshes.new('m');me.from_pydata(x.tolist(),[],mp[t0].tolist());uv=me.uv_layers.new();uv.data.foreach_set('uv',u0.reshape(-1,2).ravel());ob=bpy.data.objects.new('m',me);bpy.context.collection.objects.link(ob)
    md=ob.modifiers.new('d','DECIMATE');md.ratio=min(1,BUD[c]/len(t0));md.use_collapse_triangulate=True
    e=ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh();n=len(e.vertices);Y=np.empty(n*3);e.vertices.foreach_get('co',Y);Y=Y.reshape(-1,3);t=np.empty(len(e.polygons)*3,int);e.polygons.foreach_get('vertices',t);u=np.empty(len(e.loops)*2);e.uv_layers[0].data.foreach_get('uv',u)
    d,i=cKDTree(x).query(Y,k=3);w=1/(d+1e-4);w/=w.sum(1,keepdims=True);RX.append(Y);RW.append((w0[i]*w[...,None]).sum(1));RT.append(t.reshape(-1,3)+o);RU.append(u.reshape(-1,3,2));o+=n;bpy.data.objects.remove(ob)
  return np.vstack(RX),np.vstack(RW),np.vstack(RT),np.vstack(RU)
who=[w for w in WHO if not ONLY or w[0] in ONLY] if (ONLY:=__import__('os').environ.get('ONLY','').split(',') if __import__('os').environ.get('ONLY') else None) or True else WHO
import pickle
for w in who:
  r=make(w,simp);pickle.dump(r,open(f'hum/p{LOD}_{w[0]}.pkl','wb'));LOD or r[4].save(f'hum/p_{w[0]}.png');print(w[0],r[1].shape,len(r[2]))
