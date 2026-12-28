"""Overture Maps の公式 S3 から、範囲内の1種類を GeoJSON にする（要 pyarrow, shapely）。
使い方: python fetch.py <type> <出力フォルダ> [ring]"""
import sys, json, os
import pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.fs as fs
from shapely import wkb
from shapely.geometry import mapping
t, out = sys.argv[1:3]
x0, y0, x1, y1 = (139.735, 35.657, 139.794, 35.704) if 'ring' in sys.argv else (139.7555, 35.6735, 139.7735, 35.6880)
theme = {'building': 'buildings', 'building_part': 'buildings', 'segment': 'transportation'}.get(t, 'base')
opt = {'proxy_options': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else {}
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **opt)
d = ds.dataset(f'overturemaps-us-west-2/release/2026-12-16.0/theme={theme}/type={t}/', filesystem=s3)
b = lambda k: pc.field('bbox', k)
rows = d.to_table(filter=(b('xmin') < x1) & (b('xmax') > x0) & (b('ymin') < y1) & (b('ymax') > y0)).to_pylist()
fe = []
for r in rows:
    g = wkb.loads(r.pop('geometry')); r.pop('bbox', None)
    fe.append({'type': 'Feature', 'geometry': mapping(g), 'properties': r})
json.dump({'type': 'FeatureCollection', 'features': fe}, open(f'{out}/{t}.geojson', 'w'), ensure_ascii=False, default=str)
print(t, len(fe))
