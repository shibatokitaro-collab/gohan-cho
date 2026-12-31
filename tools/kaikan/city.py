"""PLATEAUの建物とOverture(OSM)の道路・緑地を model.js / geo.js にまとめる"""
import json,pickle,os,base64,numpy as np,shapely,shapely.ops,math
import pyarrow.parquet as pq, shapely, shapely.ops, math, heapq, collections
KX=111320*math.cos(math.radians(35.6792))*1.0009; KY=110950
def L(x,y): return ((x-139.7640)*KX,(y-35.6792)*KY)

# 地下通路・線路・道路
lim=lambda g,r=560:g.intersection(shapely.box(-r,-r+40,r,r))
paths=[];rails=[];roads=[]
W={'primary':26,'secondary':15,'tertiary':11,'residential':8,'unclassified':8,'pedestrian':9,'service':4,'footway':2.4,'trunk':16}
for r in pq.read_table('segment.parquet').to_pylist():
  g=shapely.from_wkb(r['geometry']); g=lim(shapely.LineString([L(*p) for p in g.coords]).simplify(.5))
  if g.is_empty or g.geom_type!='LineString' or g.length<1.5: continue
  lvs=[q['value'] for q in (r['level_rules'] or [])]; lv=min(lvs) if lvs else 0
  c=[[round(a,1) for a in q[:2]] for q in g.coords]; n=(r.get('names')or{}).get('primary') or ''
  if r['subtype']=='rail': rails.append([n,lv,c])
  elif r['class'] in('footway','pedestrian','path') and lv<0: paths.append([lv,c])
  elif lv==0 and r['class'] in W and r['class']!='footway': roads.append([W[r['class']],c])
print(len(paths),len(rails),len(roads),sorted(set(x[0] for x in rails)))
areas=[]
for f,kinds in [('land_use',None),('land',None),('water',None)]:
  for r in pq.read_table(f+'.parquet').to_pylist():
    g=shapely.from_wkb(r['geometry'])
    if g.geom_type not in('Polygon','MultiPolygon'): continue
    k='w' if f=='water' else ('g' if r['subtype'] in('park','grass','forest','tree','shrub','horticulture','managed') or r['class'] in('park','garden','grass','wood','flowerbed','scrub') else None)
    if not k: continue
    g=shapely.ops.transform(lambda x,y,z=None:((np.asarray(x)-139.7640)*KX,(np.asarray(y)-35.6792)*KY),g)
    g=g.buffer(0).intersection(shapely.box(-560,-520,560,560)).simplify(1)
    for q in getattr(g,'geoms',[g]):
      if q.geom_type=='Polygon' and q.area>60: areas.append([k,[[[round(a,1) for a in c] for c in ring.coords] for ring in [q.exterior,*q.interiors]]])
areas.sort(key=lambda a:a[0]); print('areas',len(areas))
# 建物
BL=pickle.load(open('b.pkl','rb')); V=[];I=[];G=[];vo=0;io=0
KID='bldg_39bebf14-baf1-44d3-a45a-f83f590af963'; ST={'bldg_6af58cef-669e-4aca-bc01-355e870d1ad5':2}
for k,b in BL.items():
  t=b['tri'];c=t.reshape(-1,3)
  m=(c.min(0)+c.max(0))/2
  if not(-540<m[0]<500 and -480<m[1]<520): continue
  q=np.round(c*20).astype(int); q[:,2]=np.maximum(q[:,2],0)
  u,inv=np.unique(q,axis=0,return_inverse=True);f=inv.reshape(-1,3)
  f=f[(f[:,0]!=f[:,1])&(f[:,1]!=f[:,2])&(f[:,0]!=f[:,2])]
  if len(f)==0: continue
  kind=1 if k==KID else ST.get(k,0)
  if kind==0 and 100<m[0]<420 and -60<m[1]<420 and c[:,2].max()<30: kind=3
  G.append([len(f)*3,len(u),kind]);V.append(u);I.append(f)
V=np.concatenate(V);I=np.concatenate(I);print('bld',len(G),len(V),len(I),V.min(0),V.max(0))
b64=lambda a:base64.b64encode(a.tobytes()).decode()
out=dict(v=b64(V.astype('<i2')),i=b64(I.astype('<u2')),g=G)
import sys
open(sys.argv[1]+'/model.js','w').write('window.MODEL='+json.dumps(out,separators=(',',':'))+';\n')
open(sys.argv[1]+'/geo.js','w').write('window.GEO='+json.dumps(dict(roads=roads,areas=areas),ensure_ascii=False,separators=(',',':'))+';\n')
