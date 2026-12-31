# 全天球写真(Poly Haven, CC0)から、ポスター用の縦長の景色を切り出す
import numpy as np,sys
from PIL import Image
# 名前, 向き(0-1), 見上げ, 画角
S=[('alps_field',.52,12,62),('sunflowers',.17,8,60),('umhlanga_sunrise',.60,12,66),('sunny_vondelpark',.86,10,70),('misty_pines',.72,14,66),('snowy_field',.60,12,62),('venice_sunset',.60,10,60),('kiara_1_dawn',.55,14,62),('lakeside',.30,8,64)]
W,H=400,560;out=Image.new('RGB',(W*9,H))
for i,(k,u,el,f) in enumerate(S):
  a=np.asarray(Image.open(f'pn/{k}.jpg').convert('RGB')).astype('f4');h,w=a.shape[:2]
  t=np.tan(np.radians(f/2));y,x=np.mgrid[0:H*2,0:W*2];x=(x/(W*2)-.5)*2*t*W/H;y=(.5-y/(H*2))*2*t;e=np.radians(el)
  Y=y*np.cos(e)+np.sin(e);Z=np.cos(e)-y*np.sin(e);n=np.sqrt(x*x+Y*Y+Z*Z);lo=np.arctan2(x,Z)/(2*np.pi)+u;la=np.arcsin(Y/n)
  im=a[np.clip(((.5-la/np.pi)*h).astype(int),0,h-1),(lo*w).astype(int)%w]
  out.paste(Image.fromarray(im.astype('u1')).resize((W,H),Image.LANCZOS),(i*W,0))
out.save(sys.argv[1],quality=80);out.resize((W*9//2,H//2)).save('../m1.jpg')
