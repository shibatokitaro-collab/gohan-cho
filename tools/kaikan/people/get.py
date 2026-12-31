import json,subprocess,sys,os
from concurrent.futures import ThreadPoolExecutor as P
def curl(u,o=None):
  return subprocess.run(['curl','-s','-m','60','-A','texture-fetch',u]+(['-o',o] if o else []),capture_output=True).stdout
def thumb(k): curl(f'https://cdn.polyhaven.com/x',None)
def one(k,res='1k',maps=('Diffuse','nor_gl','Rough')):
  if os.path.exists(f't/{k}_Diffuse.jpg'): return k,'have'
  f=json.loads(curl(f'https://api.polyhaven.com/files/{k}'));r=[]
  for m in maps:
    try: curl(f[m][res]['jpg']['url'],f't/{k}_{m}.jpg');r.append(m)
    except KeyError: r.append('-'+m)
  return k,r
os.makedirs('t',exist_ok=True)
with P(8) as p:
  for x in p.map(lambda k:one(k,maps=('Diffuse',) if '-d' in sys.argv else ('Diffuse','nor_gl','Rough')),[a for a in sys.argv[1:] if a[0]!='-']): print(*x)
