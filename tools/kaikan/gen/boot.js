// 重いファイルを順に読み、進みぐあいを見せる
{
 const F=['../../../kaikan/three.min.js','../../../kaikan/walk.js','../../../kaikan/geo.js','../../../kaikan/props.js','../../../kaikan/model.js','../../../kaikan/light.js','../../../kaikan/people.js','gen.js'],P=['shade','sky','paving','asphalt','brick','stone','marble','oak','granite','bark','posters','lobby','people'],pg=document.getElementById('pg');let i=0,n=0;window.IMG={};
 const step=()=>pg.value=100*++n/(F.length+P.length);
 const ims=Promise.all(P.map(k=>new Promise(r=>{const m=new Image;m.onload=()=>{IMG[k]=m;step();r()};m.onerror=()=>{step();r()};m.src='../../../kaikan/img/'+k+'.webp'})));
 const next=()=>{if(i>=F.length)return;const s=document.createElement('script');s.src=F[i];
  s.onload=()=>{step();if(++i==F.length-1)ims.then(next);else setTimeout(next,0)};
  s.onerror=()=>{document.querySelector('#load b').textContent='読み込めませんでした。電波のよい所で開きなおしてください'};document.body.append(s)};
 next();
}
