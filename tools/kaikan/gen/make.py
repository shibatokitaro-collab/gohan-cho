"""app.js に書き出し用の関数(export.js)を足して gen.js を作る"""
import os;d=os.path.dirname(os.path.abspath(__file__));s=open(d+'/../../../kaikan/app.js').read();i=s.index('window.__k={')
open(d+'/gen.js','w').write(s[:i].replace('img/people.json','../../../kaikan/img/people.json')+open(d+'/export.js').read()+'window.__k={ready:1,'+s[i+len('window.__k={'):])
