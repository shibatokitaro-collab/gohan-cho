// 何線で来るか → どの道を歩くか（route は walk.js の名前、c は電車の色）
window.LINES=[
 {h:'新幹線',l:[
  {id:'tokaido',car:'5〜7号車あたりが近いです。',n:'東海道・山陽新幹線',c:'#1d4f9c',y:'新',k:'s',route:'tokaido'},
  {id:'tohoku',car:'5〜7号車あたりが近いです。',n:'東北・北海道新幹線',c:'#1b8a4b',y:'新',k:'s',route:'tohoku',d:'山形・秋田も'},
  {id:'hokuriku',car:'5〜7号車あたりが近いです。',n:'上越・北陸新幹線',c:'#2b62a8',y:'新',k:'s',route:'tohoku'}]},
 {h:'JR',l:[
  {id:'yamanote',ecar:'1号車うしろ寄りが近いです（3・4番線の電車は2号車）。',car:'3号車あたりが近いです。',n:'山手線',c:'#80c241',y:'JY',route:'jr'},
  {id:'keihin',ecar:'1号車うしろ寄りが近いです（3・4番線の電車は2号車）。',car:'3号車あたりが近いです。',n:'京浜東北線',c:'#00a7e3',y:'JK',route:'jr'},
  {id:'chuo',ecar:'3号車の いちばん前のドアが近いです。',car:'3号車あたりが近いです。',n:'中央線',c:'#f15a22',y:'JC',route:'chuo'},
  {id:'tokaidoline',car:'4号車あたりが近いです。',n:'東海道線',c:'#f68b1e',y:'JT',route:'jr'},
  {id:'ueno',car:'4号車あたりが近いです。',n:'上野東京ライン',c:'#8a5aa8',y:'JU',route:'jr',d:'宇都宮・高崎・常磐'},
  {id:'yokosuka',car:'1号車あたりが近いです。',n:'横須賀線',c:'#0a5fa8',y:'JO',route:'yokosuka'},
  {id:'sobu',car:'1号車あたりが近いです。',n:'総武線快速',c:'#0a5fa8',y:'JO',route:'sobu',d:'成田エクスプレスも'},
  {id:'keiyo',n:'京葉線',c:'#c9252f',y:'JE',route:'keiyo'},
  {id:'musashino',n:'武蔵野線',c:'#f15a22',y:'JM',route:'keiyo'},
  {id:'yurakucho',enote:'段差を避けたい方は、ホームの7号車あたりの エレベーターで1階へ降りてください。その先の道に階段はありません。',n:'JR有楽町駅',c:'#80c241',y:'有',route:'yurakucho',d:'山手・京浜東北'}]},
 {h:'地下鉄',l:[
  {id:'marunouchi',n:'丸ノ内線',c:'#f62e36',y:'M',k:'m',route:'marunouchi',d:'東京駅'},
  {id:'chiyoda',enote:'段差を避けたい方は、10号車側（綾瀬寄り）のエレベーター →「エレベーター専用改札」→ 3番出口（7〜23時）か 5a出口の エレベーターで地上へ出られます。そこからは馬場先通りまで歩道です。',n:'千代田線',c:'#00a35b',y:'C',k:'m',route:'chiyoda',d:'二重橋前駅・最寄り'},
  {id:'mita',n:'都営三田線',c:'#0079c2',y:'I',k:'m',route:'mita',d:'日比谷駅'},
  {id:'hibiya',enote:'段差を避けたい方は、7号車のエレベーター →「日比谷公園方面改札」→ A6出口の エレベーターで地上へ出られます。このページの地下の道には階段があります。',n:'日比谷線',c:'#9caeb7',y:'H',k:'m',route:'hibiya',d:'日比谷駅'},
  {id:'yurakucho-metro',enote:'段差を避けたい方は、ホームまん中の エレベーター →「JR有楽町駅方面」の改札 → D7出口の エレベーターで地上へ出られます。',n:'有楽町線',c:'#c1a470',y:'Y',k:'m',route:'yurakucho-metro',d:'有楽町駅'}]}];
{
 const el=document.getElementById('lines');
 el.innerHTML=LINES.map(g=>`<h2>${g.h}</h2><div class="grid">${g.l.map(l=>`<button data-id="${l.id}"><span class="sym ${l.k||''}" style="--c:${l.c}">${l.y}</span><span>${l.n}${l.d?`<small>${l.d}</small>`:''}</span></button>`).join('')}</div>`).join('');
 el.addEventListener('click',e=>{const b=e.target.closest('button');if(b)location.hash=b.dataset.id});
}
