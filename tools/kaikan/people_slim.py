"""people.json を小さくする：1mm きざみに丸め、となりの点・前のコマとの差にして、上位と下位のバイトに分けて gzip。
python3 people_slim.py 元のpeople.json 出力"""
import json,base64,struct,gzip,sys,numpy as np
b=base64.b64decode(json.load(open(sys.argv[1]))['b']);n=struct.unpack('<I',b[:4])[0];H=json.loads(b[4:4+n]);o=4+n;B=[];K=0
def put(a):
  global K
  a=np.asarray(a,np.int32).ravel();z=((a<<1)^(a>>31)).astype('<u2').tobytes();B.append(z[0::2]+z[1::2]);r=K;K+=len(z);return r
for h in H:
  for k in 'ab':
    q=h[k];nv,nt=q['nv'],q['nt'];P=np.round(np.frombuffer(b,'<i2',nv*27,o+q['p']).reshape(9,nv,3)/10).astype(np.int32)
    I=np.frombuffer(b,'<u2',nt*3,o+q['i']).astype(np.int32);U=np.round(np.frombuffer(b,'<u2',nv*2,o+q['u']).reshape(nv,2)/32).astype(np.int32)
    # 三角形に出てくる順に点を並べかえる（となりどうしの差が小さくなる）
    _,f=np.unique(I,return_index=True);od=I[np.sort(f)];rk=np.zeros(nv,np.int32);rk[od]=np.arange(len(od));P=P[:,od];U=U[od];I=rk[I];q['nv']=nv=len(od)
    D=P.copy();D[1:8]-=P[:7];D[8]-=P[0];D[:,1:]-=D[:,:-1].copy()
    dU=U.copy();dU[1:]-=U[:-1]
    hi=np.maximum.accumulate(np.r_[-1,I])[:-1];q['p']=put(D.transpose(0,2,1));q['u']=put(dU.T);q['i']=put(hi+1-I)
j=json.dumps(H,separators=(',',':')).encode();z=gzip.compress(struct.pack('<I',len(j))+j+b''.join(B),9,mtime=0)
json.dump({'z':base64.b64encode(z).decode()},open(sys.argv[2],'w'));print(len(b)/1e6,'->',len(z)/1e6,'MB')
