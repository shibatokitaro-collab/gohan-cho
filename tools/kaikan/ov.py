import pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, pyarrow as pa, pyarrow.fs as pf, time, urllib.request, re, io, fsspec
from concurrent.futures import ThreadPoolExecutor
H='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'
H='https://overturemaps-us-west-2.s3.amazonaws.com/'
fs=fsspec.filesystem('https',client_kwargs={'trust_env':True})
x0,x1,y0,y1=139.7575,139.7725,35.6735,35.6865
def run(th,ty):
  t=time.time()
  x=urllib.request.urlopen(f'{H}?list-type=2&prefix=release/2026-12-16.0/theme={th}/type={ty}/').read().decode()
  ks=re.findall('<Key>(.*?)</Key>',x)
  def one(k):
    out=[]
    with fs.open(H+k,block_size=2**20) as f:
      p=pq.ParquetFile(f); m=p.metadata
      idx={m.schema.column(i).path:i for i in range(m.num_columns)}
      g=[]
      for i in range(m.num_row_groups):
        r=m.row_group(i); s=lambda c:r.column(idx['bbox.'+c]).statistics
        if s('xmin').min<=x1 and s('xmax').max>=x0 and s('ymin').min<=y1 and s('ymax').max>=y0: g.append(i)
      if g:
        T=p.read_row_groups(g); b=T['bbox'].combine_chunks()
        q=lambda c:pc.struct_field(b,c)
        out.append(T.filter(pc.and_(pc.and_(pc.less(q('xmin'),x1),pc.greater(q('xmax'),x0)),pc.and_(pc.less(q('ymin'),y1),pc.greater(q('ymax'),y0)))))
    return out
  with ThreadPoolExecutor(16) as e: r=[t for o in e.map(one,ks) for t in o]
  T=pa.concat_tables(r); pq.write_table(T,ty+'.parquet'); print(ty,len(ks),T.num_rows,time.time()-t,flush=True)
import sys
for a in [('base','infrastructure'),('transportation','segment'),('places','place')]:
  try: run(*a)
  except Exception as e: print(a,repr(e)[:500],flush=True)
