# .bin(gzip) を、どの端末でも読める .json(中身はbase64の文字) に変える。元の .bin は消す: python3 pack_json.py ファイル...
import sys,gzip,base64,os
for f in sys.argv[1:]:
  d=gzip.open(f).read();o=f[:-4]+'.json';open(o,'w').write('{"b":"'+base64.b64encode(d).decode()+'"}');os.remove(f);print(o,len(d)//1024,'KB')
