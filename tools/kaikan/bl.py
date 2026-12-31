import json,urllib.request,math,struct,os
from concurrent.futures import ThreadPoolExecutor
os.makedirs('b',exist_ok=True)
U='https://assets.cms.plateau.reearth.io/assets/72/e900e5-938c-4376-a9de-a124b270880c/13101_chiyoda-ku_pref_2025_citygml_1_op_bldg_3dtiles_13101_chiyoda-ku_lod2_no_texture/'
box=(139.7594,35.6748,139.7702,35.6842)
j=json.load(urllib.request.urlopen(U+'tileset.json')); L=[]
def w(t):
  a=[math.degrees(x) for x in t['boundingVolume']['region'][:4]]
  if a[2]<box[0] or a[0]>box[2] or a[3]<box[1] or a[1]>box[3]: return
  if t.get('children'): [w(x) for x in t['children']]
  else: L.append((t['content'].get('uri') or t['content']['url'], t.get('transform')))
w(j['root'])
def g(x): 
  f='b/'+os.path.basename(x[0]); 
  if not os.path.exists(f): urllib.request.urlretrieve(U+x[0],f)
  return os.path.getsize(f)
print(len(L),sum(ThreadPoolExecutor(12).map(g,L)))
d=open('b/'+os.path.basename(L[0][0]),'rb').read()
h=struct.unpack('<4s6I',d[:28]);print(h)
o=28;ft=d[o:o+h[3]];print(ft);o+=h[3]+h[4];bt=json.loads(d[o:o+h[5]]);print(list(bt.keys()));print({k:v[:1] if isinstance(v,list) else v for k,v in bt.items()});o+=h[5]+h[6]
g=d[o:];jl=struct.unpack('<I',g[12:16])[0];G=json.loads(g[20:20+jl]);print(json.dumps(G)[:2500])
