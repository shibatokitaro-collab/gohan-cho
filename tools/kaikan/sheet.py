# 手順ごとの場面(thumbs.js の出力)を、道ごとに縦1列の1枚へ: python3 sheet.py 入力 出力 道の名前...
import sys,os
from PIL import Image
i,o,*R=sys.argv[1:];os.makedirs(o,exist_ok=True)
for r in R:
  n=0
  while os.path.exists(f'{i}/{r}-{n}.png'): n+=1
  s=Image.new('RGB',(264,198*n))
  for k in range(n): s.paste(Image.open(f'{i}/{r}-{k}.png').convert('RGB').resize((264,198),Image.LANCZOS),(0,198*k))
  s.save(f'{o}/{r}.webp',quality=74,method=6);print(r,n,os.path.getsize(f'{o}/{r}.webp')//1024,'KB')
