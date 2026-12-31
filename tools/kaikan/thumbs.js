// 手順ごとの場面を撮る: node thumbs.js 出力先 路線id[--s] ...
const {chromium}=require('playwright'),fs=require('fs');const [,,out,...ids]=process.argv;
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:480,height:360},reducedMotion:'reduce'});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>/no texture|WebGL|THREE/.test(m.text())&&!/GPU stall/.test(m.text())&&console.log(m.text().slice(0,200)));
for(const id of ids){await p.goto('http://localhost:8123/kaikan/index.html#'+id);await p.reload();await p.waitForFunction(()=>window.__k&&!document.getElementById('load')&&document.getElementById('wait').hidden,{timeout:60000});await p.evaluate(()=>__k.hq());await p.addStyleTag({content:'#walk,#fade{visibility:hidden!important}'});
 const {S,name,baked}=await p.evaluate(()=>({S:__k.S,name:__k.cur.line.route+'-'+(__k.cur.W===WALK[__k.cur.line.route].u?'u':'s'),baked:!!__k.cur.lm}));if(!baked)console.log('NOT BAKED',name);
 for(let i=process.env.ENT?S.length-2:0;i<(process.env.ENT?S.length-1:S.length);i++){const s=S[i],l={left:-4.5,right:-4.5,esc:-6,escd:-4,down:-3.5,upst:-6,flag:5,gate:2,up:1.5}[s.ic]||0;await p.evaluate(x=>__k.go(x),Math.max(i?S[i-1].d+1:2,s.d+l));// 地上の最後の曲がり角は、会場の入口が見える向きで
  await p.evaluate(last=>{const e=__k.cur.out.ent;__k.cam(null);if(!last||!e)return;const q=__k.cur.out.entD,m=__k.at(q-2),n=__k.at(q-3),h=Math.hypot(m.x-n.x,m.z-n.z),u=[(m.x-n.x)/h,(n.z-m.z)/h],x=e.x-u[0]*7-u[1]*3,y=-e.z-u[1]*7+u[0]*3;__k.cam([x,y,1.6,e.x,-e.z,2.3])},i==S.length-2&&name.endsWith('-s'));
  await p.waitForTimeout(260);await p.screenshot({path:`${out}/${name}-${i}.png`})}console.log(name,S.length)}
await b.close()})()
