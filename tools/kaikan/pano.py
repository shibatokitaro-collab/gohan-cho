import json,subprocess,sys
from PIL import Image;Image.MAX_IMAGE_PIXELS=None
import concurrent.futures as f
def g(k):
  try:
    u=json.loads(subprocess.run(['curl','-s','-A','texture-fetch',f'https://api.polyhaven.com/files/{k}'],capture_output=True).stdout)['tonemapped']['url'];p=f'pn/{k}.jpg';subprocess.run(['curl','-s','-m','80','-A','texture-fetch',u,'-o',p]);im=Image.open(p).convert('RGB');im.thumbnail((4096,2048));im.save(p,quality=92);return k,im.size
  except Exception as e: return k,repr(e)[:80]
import os;os.makedirs('pn',exist_ok=True)
with f.ThreadPoolExecutor(8) as x:
  for r in x.map(g,sys.argv[1:]): print(*r)
