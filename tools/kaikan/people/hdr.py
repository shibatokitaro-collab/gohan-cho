import json,subprocess
for k in ('metro_vijzelgracht','kloofendal_43d_clear_puresky','kloofendal_48d_partly_cloudy_puresky','qwantani_noon_puresky','newman_lobby','shanghai_bund','wide_street_01','urban_street_01'):
  f=json.loads(subprocess.run(['curl','-s','-A','texture-fetch',f'https://api.polyhaven.com/files/{k}'],capture_output=True).stdout);u=f.get('tonemapped',{}).get('url');print(k,u,f['tonemapped'].get('size'));subprocess.run(['curl','-s','-m','90','-A','texture-fetch',u,'-o',f'h_{k}.jpg'])
