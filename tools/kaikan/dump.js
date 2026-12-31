// 通路の形・素材・看板の絵を書き出す: node dump.js 出力先 route:mode ...
const {chromium}=require('playwright'),fs=require('fs');const [,,out,...R]=process.argv;
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({reducedMotion:'reduce'});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://localhost:8123/tools/kaikan/gen/index.html');await p.waitForFunction(()=>window.__gen&&!document.getElementById('load'),{timeout:90000});
await p.evaluate(async()=>{const t=JSON.stringify(WALK).replace(/[\x00-\x7f]/g,'')+'東京會舘二重橋スクエア東京商工会議所しまね料理主水成城石井ホームまで約400m京葉線舞浜方面武蔵野線丸ビル→★';for(const w of[500,700,900])await document.fonts.load(w+' 40px "Zen Kaku Gothic New"',t);await document.fonts.load('700 40px "Shippori Mincho B1"',t);await document.fonts.load('600 40px "Shippori Mincho B1"',t)});
for(const r of R){if(r=='tex'){const t=await p.evaluate(()=>__tex());fs.mkdirSync(out+'/tex',{recursive:true});for(const k in t)fs.writeFileSync(`${out}/tex/${k}.png`,Buffer.from(t[k].split(',')[1],'base64'));fs.writeFileSync(out+'/props.json',JSON.stringify(await p.evaluate(()=>__props())));continue}
 const [a,m]=r.split(':');const s=await p.evaluate(([a,m])=>JSON.stringify(__gen(a,m)),[a,m]);fs.writeFileSync(`${out}/${a}-${m}.json`,s);const o=JSON.parse(s);console.log(r,(s.length/1e6).toFixed(1)+'MB',Object.keys(o.G).length,'groups',Object.values(o.G).reduce((n,g)=>n+g.p.length/9,0),'tris',Object.keys(o.imgs).length,'imgs')}
await b.close()})()
