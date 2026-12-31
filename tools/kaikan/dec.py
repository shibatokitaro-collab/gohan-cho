import glob,struct,json,numpy as np,DracoPy,pickle,math
O=(139.7640,35.6792); H0=40.0
a=6378137.0;e2=6.69437999014e-3
def ecef(lo,la,h):
  lo,la=math.radians(lo),math.radians(la);N=a/math.sqrt(1-e2*math.sin(la)**2)
  return np.array([(N+h)*math.cos(la)*math.cos(lo),(N+h)*math.cos(la)*math.sin(lo),(N*(1-e2)+h)*math.sin(la)])
c0=ecef(*O,H0);lo,la=map(math.radians,O)
R=np.array([[-math.sin(lo),math.cos(lo),0],[-math.sin(la)*math.cos(lo),-math.sin(la)*math.sin(lo),math.cos(la)],[math.cos(la)*math.cos(lo),math.cos(la)*math.sin(lo),math.sin(la)]])
B={}
for f in glob.glob('b/*.b3dm'):
  d=open(f,'rb').read();h=struct.unpack('<4s6I',d[:28]);o=28+h[3]+h[4];bt=json.loads(d[o:o+h[5]]);o+=h[5]+h[6]
  g=d[o:];jl=struct.unpack('<I',g[12:16])[0];G=json.loads(g[20:20+jl]);bin=g[20+jl+8:]
  C=np.array(G['extensions']['CESIUM_RTC']['center'])
  for m in G['meshes']:
    for p in m['primitives']:
      x=p['extensions']['KHR_draco_mesh_compression'];bv=G['bufferViews'][x['bufferView']]
      D=DracoPy.decode(bin[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']])
      P=np.asarray(D.points).reshape(-1,3);F=np.asarray(D.faces).reshape(-1,3)
      bid=np.asarray(D.get_attribute_by_unique_id(x['attributes']['_BATCHID'])['data']).reshape(-1).astype(int)
      W=np.c_[P[:,0],-P[:,2],P[:,1]]+C; L=(W-c0)@R.T
      for b in np.unique(bid):
        k=bt['gml_id'][b]; q=F[bid[F[:,0]]==b]
        if k in B: continue
        B[k]=dict(tri=L[q],name=bt['gml:name'][b],h=bt['bldg:measuredHeight'][b] if isinstance(bt['bldg:measuredHeight'],list) else None)
pickle.dump(B,open('b.pkl','wb'))
A=np.concatenate([b['tri'].reshape(-1,3) for b in B.values()]);print(len(B),len(A)//3,A.min(0),A.max(0))
def loc(lo_,la_): return ((ecef(lo_,la_,H0)-c0)@R.T)[:2]
for n,lo_,la_ in [('KAIKAN',139.76102,35.67754),('station',139.7661,35.6812),('KITTE',139.76478,35.6795),('shintokyo',139.76267,35.67754),('marubiru',139.7638,35.6814)]:
  p=loc(lo_,la_)
  for k,b in B.items():
    t=b['tri'];mn,mx=t.reshape(-1,3).min(0),t.reshape(-1,3).max(0)
    if mn[0]<p[0]<mx[0] and mn[1]<p[1]<mx[1]: print(n,k,b['name'],len(t),mn.round(),mx.round())
print([ (b['name'],b['h']) for b in B.values() if b['name']][:20])
