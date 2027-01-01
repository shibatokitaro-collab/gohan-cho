{
const $=i=>document.getElementById(i),T=THREE,V3=(x,y,z)=>new T.Vector3(x,z,-y); // 地図座標(東,北,高さ)→3D
const canvas=$('gl');
const R=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
R.outputEncoding=T.LinearEncoding;R.setPixelRatio(Math.min(devicePixelRatio||1,2));
const scene=new T.Scene(),cam=new T.PerspectiveCamera(66,1,.08,2600);

const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const IMG=window.IMG||{},L=LIGHT(T,IMG);let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const b64=(s,A)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new A(u.buffer)};

/* ===== 描いた模様 ===== */
const tex=(w,h,f,rep)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);if(rep)t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;return t};
const noise=(g,w,h,n,a)=>{for(let i=0;i<n;i++){g.fillStyle=`rgba(${rnd()<.5?'0,0,0':'255,255,255'},${a*rnd()})`;const s=1+rnd()*3;g.fillRect(rnd()*w,rnd()*h,s,s)}};
const photo=(k,tint,ct,extra,alt)=>!IMG[k]?alt():tex(1024,1024,(g,w,h)=>{g.drawImage(IMG[k],0,0,w,h);if(tint){const D=g.getImageData(0,0,w,h),p=D.data;let m=[0,0,0];for(let i=0;i<p.length;i+=64)for(let j=0;j<3;j++)m[j]+=p[i+j]*64/p.length;const c=new T.Color(tint),q=[c.r*255/m[0],c.g*255/m[1],c.b*255/m[2]];for(let i=0;i<p.length;i+=4)for(let j=0;j<3;j++)p[i+j]=m[j]*Math.pow(p[i+j]/m[j],ct||1)*q[j];g.putImageData(D,0,0)}extra&&extra(g,w,h)},1);
const speck=(g,w,h,a)=>{if(!IMG.granite)return;g.save();g.globalCompositeOperation='soft-light';g.globalAlpha=a;for(let x=0;x<w;x+=256)for(let y=0;y<h;y+=256){g.save();g.translate(x+128,y+128);g.scale((x/256)%2?-1:1,(y/256)%2?-1:1);g.filter='brightness(1.75) contrast(1.15)';g.drawImage(IMG.granite,-128,-128,256,256);g.restore()}g.restore()};
const tile=(base,line,n=2,a=.05)=>tex(1024,1024,(g,w,h)=>{g.fillStyle=base;g.fillRect(0,0,w,h);const s=w/n;for(let i=0;i<n;i++)for(let j=0;j<n;j++){g.fillStyle=`rgba(${rnd()<.5?'0,0,0':'255,255,255'},${rnd()*.055})`;g.fillRect(i*s,j*s,s,s)}noise(g,w,h,2600,a);g.strokeStyle=line;speck(g,w,h,.55);g.lineWidth=3.4;for(let i=0;i<=n;i++){g.beginPath();g.moveTo(i*s,0);g.lineTo(i*s,h);g.moveTo(0,i*s);g.lineTo(w,i*s);g.stroke()}},1);
const panel=(base,line,extra)=>tex(512,512,(g,w,h)=>{g.fillStyle=base;g.fillRect(0,0,w,h);noise(g,w,h,1200,.04);g.strokeStyle=line;g.lineWidth=3;g.strokeRect(0,0,w,h);extra&&extra(g,w,h)},1);
const carpet=()=>tex(512,512,(g,w,h)=>{g.fillStyle='#7c1a22';g.fillRect(0,0,w,h);const C=['#5a1018','#9c2a30','#6d141d','#a8423a','#8f2028','#4d0d14'];for(let i=0;i<1500;i++){g.globalAlpha=.25+rnd()*.4;g.fillStyle=C[(rnd()*6)|0];const x=rnd()*w,y=rnd()*h,a=8+rnd()*42,b=2+rnd()*7;for(const X of[x,x-w])for(const Y of[y,y-h])g.fillRect(X,Y,a,b)}g.globalAlpha=1},1);
// 石張り。目地をずらして張る
const stone=(base,line,v,strip)=>tex(512,512,(g,w,h)=>{g.fillStyle=base;g.fillRect(0,0,w,h);const R=[0,70,118,196,240,322,372,440,512];for(let j=0;j<8;j++){const y=R[j],q=R[j+1]-y,o=(j*173)%512;for(const x of[o-512,o,o+256-512,o+256]){g.fillStyle=`rgba(${rnd()<.5?'40,20,0':'255,245,220'},${rnd()*v})`;g.fillRect(x,y,256,q);g.strokeStyle=line;g.globalAlpha=.55;g.lineWidth=2;g.strokeRect(x,y,256,q);g.globalAlpha=1}}noise(g,w,h,3000,.07);if(strip){g.fillStyle='#1d1b1c';g.fillRect(0,0,70,h);g.strokeStyle='#55504c';g.lineWidth=2;for(let i=0;i<6;i++){g.beginPath();g.moveTo(rnd()*70,i*90);g.lineTo(rnd()*70,i*90+90);g.stroke()}}},1);
const louver=(a,b)=>tex(256,256,(g,w,h)=>{g.fillStyle=a;g.fillRect(0,0,w,h);g.fillStyle=b;for(let i=0;i<16;i++)g.fillRect(0,i*16,w,5)},1);
const ceil=(a,b)=>tex(256,256,(g,w,h)=>{g.fillStyle=a;g.fillRect(0,0,w,h);g.strokeStyle=b;g.lineWidth=2;g.strokeRect(0,0,w,h)},1);
const wood=(a,p)=>tex(512,512,(g,w,h)=>{g.fillStyle=a;g.fillRect(0,0,w,h);for(let i=0;i<420;i++){g.fillStyle=rnd()<.6?`rgba(40,16,4,${rnd()*.16})`:`rgba(255,220,170,${rnd()*.1})`;p?g.fillRect(rnd()*w,0,1+rnd()*5,h):g.fillRect(0,rnd()*h,w,1+rnd()*4)}g.fillStyle='rgba(25,10,4,.6)';for(let i=0;i<4;i++)p?g.fillRect(i*128,0,3,h):g.fillRect(0,i*128,w,3);if(p){g.fillStyle='#c79a4a';g.fillRect(0,h*.95,w,5)}},1);
const mosaic=C=>tex(512,512,(g,w,h)=>{for(let y=0;y<8;y++)for(let x=-1;x<4;x++){g.fillStyle=C[(rnd()*5)|0];const X=x*128+(y%3)*43;g.fillRect(X,y*64,127,63)}noise(g,w,h,4500,.07);g.strokeStyle='#0003';g.lineWidth=2;for(let y=0;y<8;y++)g.strokeRect(-2,y*64,w+4,64)},1);
const stripes=()=>tile('#e4e2dd','#c6c3bc',4,.05);
const brick=()=>IMG.brick?photo('brick','#7d4335',1.05,0):tex(512,512,(g,w,h)=>{g.fillStyle='#5d4a42';g.fillRect(0,0,w,h);for(let y=0;y<24;y++)for(let x=-1;x<8;x++){const l=26+rnd()*12;g.fillStyle=`hsl(${8+rnd()*10},${38+rnd()*14}%,${l}%)`;g.fillRect(x*64+(y%2)*32+1.5,y*21.33+1.5,61,18)}},1);
// 床・壁・天井の見た目  s=模様1枚の大きさ(m)
const TH={
 jr:{f:tile('#d6d0c4','#a9a294',4,.09),w:panel('#e9e5dc','#c9c4b8',(g,w,h)=>{g.fillStyle='#8d8a84';g.fillRect(0,h-34,w,34)}),c:'#f3f1ec',cm:ceil('#efedea','#55524e'),li:'#fff',bg:'#dcd9d2'},
 mstone:{f:tile('#cdbfa9','#a2947e',4,.09),w:photo('marble','#80603f',1.7,0,()=>stone('#7d5c3d','#4a3422',.16)),c:'#efe9df',cm:ceil('#ece7de','#4a4640'),li:'#ffe9c0',bg:'#cbbba3'},
 corr:{f:tile('#dedcd8','#bdbab4',4,.06),w:photo('stone','#d9d2c4',.8,0,()=>stone('#ddd5c6','#b9ae9b',.05)),c:'#efefec',cm:louver('#e4e5e5','#b9bcbd'),li:'#fff',bg:'#dcdcda'},
 keiyo:{f:tile('#e2dfd9','#c0bcb4',4,.06),w:tile('#dcd8d0','#b3aea4',8,.03),c:'#b9babb',cm:louver('#b4b6b8','#7f8285'),li:'#fff',bg:'#d3d2cf',round:1},
 plaza:{f:tile('#dcd9d3','#bcb8b0',4,.06),w:panel('#e8e4dc','#c9c4ba'),c:'#e3e2df',cm:ceil('#e9e8e5','#8b8882'),li:'#fff',bg:'#e2dfd9'},
 art:{f:stripes(),w:panel('#ebe9e4','#c4c0b8'),c:'#e9e8e4',cm:ceil('#ebeae6','#aeaaa3'),li:'#fff',bg:'#dcd9d3'},
 metro:{f:tile('#c9c5bd','#a29d93',4,.08),w:tile('#e9e7e0','#c2beb4',8,.03),c:'#eceae5',cm:ceil('#eae8e3','#a5a19a'),li:'#fff',bg:'#d8d5ce'},
 nb:{f:mosaic(['#8b8074','#a08f7c','#74706b','#99907f','#6b6865']),w:photo('stone','#c6b79f',1.1,(g,w,h)=>{g.fillStyle='#1d1b1c';g.fillRect(0,0,140,h)},()=>stone('#c9baa2','#9c8c74',.07,1)),c:'#f1ece4',li:'#ffe9c4',bg:'#d6c9b5'},
 bldg:{f:mosaic(['#8b8074','#a08f7c','#74706b','#99907f','#6b6865']),w:photo('marble','#cbb490',1.1,0,()=>stone('#cdb48f','#a48c69',.08)),c:'#2b2826',cm:louver('#2e2b29','#191716'),li:'#ffe2ad',bg:'#b8a68c'},
 bldg1:{f:tile('#d3a678','#b08658',2,.06),w:photo('marble','#cbb490',1.1,0,()=>stone('#cdb48f','#a48c69',.08)),c:'#a9774b',cm:photo('oak','#a9774b',1.2,(g,w,h)=>{g.fillStyle='#2a170c';for(let i=0;i<8;i++)g.fillRect(i*w/8,0,5,h)},()=>wood('#a9774b')),li:'#ffe2ad',bg:'#cdb08b'},
 dome:{f:tile('#c9bba9','#a99a86',2),w:panel('#efe2c4','#cbb98f',(g,w,h)=>{g.fillStyle='#9d4a33';g.fillRect(0,h*.62,w,h*.38);g.fillStyle='#efe6d6';g.fillRect(0,h*.6,w,12)}),c:'#f6edd6',li:'#fff0c8',bg:'#e6d9bd'},
 kaikan:{f:carpet(),w:photo('oak','#86552f',1.7,(g,w,h)=>{g.fillStyle='rgba(20,8,3,.75)';for(let i=0;i<4;i++)g.fillRect(i*w/4,0,5,h);g.fillStyle='#c79a4a';g.fillRect(0,h*.955,w,9)},()=>wood('#7a4c2c',1)),c:'#c9ab84',cm:ceil('#cdb08a','#8a6a4a'),li:'#ffe6b4',bg:'#b08a68'},
 plat:{f:tile('#a3a4a3','#8f908f',2),w:panel('#d5d9da','#b9bebf'),c:'#e3e6e7',li:'#fff',bg:'#c9d2d6'}};
 // 総武地下: 白い石に茶と黒の帯の床、ベージュの小さなタイルの壁。ホームの階段は赤れんがの壁
TH.sobu={f:tex(1024,1024,(g,w,h)=>{g.fillStyle='#e6e4df';g.fillRect(0,0,w,h);for(let i=0;i<16;i++){g.fillStyle=`rgba(120,116,110,${rnd()*.10})`;g.fillRect((i%4)*256,(i>>2)*256,256,256)}g.fillStyle='#6d5148';g.fillRect(0,0,128,h);g.fillStyle='#45464a';g.fillRect(512,0,128,h);noise(g,w,h,5000,.05);g.strokeStyle='#b5b1a9';g.lineWidth=2;for(let i=0;i<4;i++){g.strokeRect(i*256,-2,256,h+4);g.strokeRect(-2,i*256,w+4,256)}},1),w:tex(512,512,(g,w,h)=>{g.fillStyle='#a39b8a';g.fillRect(0,0,w,h);for(let y=0;y<32;y++)for(let x=-1;x<12;x++){g.fillStyle=`hsl(${40+rnd()*6},${20+rnd()*8}%,${74+rnd()*9}%)`;g.fillRect(x*42.67+(y%2)*21.3+1,y*16+1,40.5,14)}},1),c:'#f1f1ee',cm:louver('#f0f0ed','#d2d2ce'),li:'#fff',bg:'#dcdad4'};
TH.brk={...TH.jr,w:brick(),c:'#efeeea'};
const FONT='"Zen Kaku Gothic New","Hiragino Sans","Noto Sans JP",sans-serif';
const ARR={u:0,r:Math.PI/2,l:-Math.PI/2,d:Math.PI};
const signTex=s=>{const st={y:['#f8b515','#191512'],m:['#f7c600','#161310'],r:['#ffffff','#1a1a1a'],k:['#191817','#fff']}[s.c]||['#ffd21f','#191512'];
 return tex(1024,256,(g,w,h)=>{g.fillStyle=st[0];g.fillRect(0,0,w,h);if(s.c=='r'){g.fillStyle='#c9252f';g.fillRect(s.a=='r'?w-262:206,104,44,118);g.lineWidth=9;g.strokeStyle='#c9252f';g.strokeRect((s.a=='r'?w-262:206)-6,30,56,56);g.fillStyle='#1a1a1a';g.font='900 32px '+FONT;g.textAlign='center';g.textBaseline='middle';g.fillText('JE',s.a=='r'?w-240:228,60)}g.strokeStyle='#191817';g.lineWidth=12;g.strokeRect(0,0,w,h);
  const L=s.a=='l'||s.a=='u'||s.a=='d',ax=s.a=='r'?w-108:108;g.save();g.translate(ax,h*.5);g.rotate(ARR[s.a]);g.strokeStyle=st[1];g.lineWidth=24;g.beginPath();g.moveTo(0,66);g.lineTo(0,-58);g.moveTo(-52,-8);g.lineTo(0,-62);g.lineTo(52,-8);g.stroke();g.restore();
  g.fillStyle=st[1];g.textBaseline='middle';g.textAlign=L?'left':'right';const q=s.c=='r'?64:0,x=L?228+q:w-228-q,mw=w-268-q;let f=s.c=='k'?104:92;const fam=FONT;do g.font=`900 ${f}px ${fam}`;while(g.measureText(s.ja).width>mw&&(f-=4)>30);g.fillText(s.ja,x,h*.4);g.font=`700 40px ${FONT}`;g.fillText(s.en,x,h*.75,mw)})};
const poster=k=>tex(400,560,(g,w,h)=>{const c=[['山のみどり','と、深呼吸。'],['夏のひかりを、','さがしに。'],['朝いちばんの','海へ。'],['木かげで、','ひとやすみ。'],['しずかな森を','歩く。'],['冬晴れの、','いい日。'],['夕ぐれを','ながめる旅。'],['夜明け前、','空がきれい。'],['週末は、','水辺へ。']][k];g.fillStyle='#8aa0a8';g.fillRect(0,0,w,h);if(IMG.posters)g.drawImage(IMG.posters,k*400,0,400,560,0,0,w,h);
 const q=g.createLinearGradient(0,0,0,h*.45);q.addColorStop(0,'#0006');q.addColorStop(1,'#0000');g.fillStyle=q;g.fillRect(0,0,w,h*.45);g.fillStyle='#fff';g.textBaseline='middle';g.textAlign='left';g.font=`700 42px "Shippori Mincho B1",${FONT}`;g.fillText(c[0],30,58);g.fillText(c[1],30,112);g.fillStyle='#fffffff0';g.fillRect(0,h-46,w,46);g.fillStyle='#333';for(let i=0;i<3;i++)g.fillRect(30+i*78,h-26,62-i*9,5)});
const goods=(g,x,y,w,rows,rh,warm)=>{for(let r=0;r<rows;r++){const Y=y+r*rh;g.fillStyle='#00000030';g.fillRect(x,Y+rh-7,w,7);for(let X=x+4;X<x+w-14;X+=17+rnd()*7){g.fillStyle=warm?`hsl(${20+rnd()*35},${45+rnd()*35}%,${50+rnd()*32}%)`:`hsl(${(rnd()*360)|0},${35+rnd()*40}%,${42+rnd()*38}%)`;const q=rh*(.42+rnd()*.35);g.fillRect(X,Y+rh-8-q,14,q)}}};
const T_=(g,t,x,y,f,c,al='center',m)=>{g.fillStyle=c;g.font=f;g.textAlign=al;g.textBaseline='middle';g.fillText(t,x,y,m)};
// 店構え：道順写真で位置と見た目を確認できたものだけ
const FRONT={
 banana:(g,w,h)=>{g.fillStyle='#fbe6cf';g.fillRect(0,0,w,h);goods(g,20,150,w-40,2,84,1);g.fillStyle='#f3d7d9';g.fillRect(0,330,w,h-330);for(let i=0;i<9;i++){g.fillStyle=['#f4c33c','#e98a9a','#fff'][i%3];g.fillRect(24+i*112,352,92,70)}g.fillStyle='#4f7a70';g.fillRect(0,0,w,132);g.fillStyle='#e9e4d2';g.fillRect(40,24,w-80,84);T_(g,'Disney SWEETS  東京ばな奈',w/2,68,`700 56px ${FONT}`,'#3d3a36','center',w-120)},
 newdays:(g,w,h)=>{g.fillStyle='#b98d5f';g.fillRect(0,0,w,h);for(let i=0;i<60;i++){g.fillStyle=`rgba(60,25,5,${rnd()*.14})`;g.fillRect(0,rnd()*h,w,2+rnd()*4)}g.fillStyle='#f6fbf6';g.fillRect(60,96,620,h-96);goods(g,76,130,588,4,86);g.fillStyle='#e9f3ee';g.fillRect(60,96,620,30);g.fillStyle='#3a332c';g.fillRect(744,110,216,250);T_(g,'GRANSTA',852,190,`900 40px ${FONT}`,'#fff');T_(g,'NewDays',852,262,`900 42px ${FONT}`,'#fff');g.fillStyle='#2f7d4f';g.fillRect(60,20,620,72);T_(g,'NewDays',370,58,`900 58px ${FONT}`,'#fff')},
 starbucks:(g,w,h)=>{g.fillStyle='#1c1a19';g.fillRect(0,0,w,h);g.fillStyle='#caa36c';g.fillRect(40,130,560,h-150);g.fillStyle='#5b3b23';g.fillRect(40,330,560,h-350);for(let i=0;i<6;i++){g.fillStyle='#ffe2a6';g.beginPath();g.arc(90+i*92,176,15,0,7);g.fill()}g.fillStyle='#2b2725';for(let i=0;i<4;i++)g.fillRect(70+i*132,214,112,70);g.fillStyle='#0e0d0d';g.fillRect(600,110,20,h);g.fillRect(310,110,12,h);T_(g,'STARBUCKS',330,64,`900 70px ${FONT}`,'#f3f0ea');g.fillStyle='#00704a';g.beginPath();g.arc(790,170,104,0,7);g.fill();g.strokeStyle='#fff';g.lineWidth=7;g.beginPath();g.arc(790,170,88,0,7);g.stroke();T_(g,'★',790,172,`900 92px ${FONT}`,'#fff');g.fillStyle='#38302a';g.fillRect(700,320,180,150);T_(g,'COFFEE',790,392,`900 36px ${FONT}`,'#e9dcc4')},
 seijo:(g,w,h)=>{g.fillStyle='#ddd4c4';g.fillRect(0,0,w,h);g.fillStyle='#3a2620';g.fillRect(0,150,w,h);g.fillStyle='#fff4de';g.fillRect(250,160,520,h-170);goods(g,262,180,496,3,100);g.fillStyle='#2a1a16';g.fillRect(500,160,14,h);g.fillStyle='#f6e7cf';g.fillRect(50,190,160,210);goods(g,58,200,146,2,96,1);T_(g,'成城石井',w/2-30,74,`900 112px ${FONT}`,'#d6246e');T_(g,'SEIJO ISHII',w-140,122,`700 26px ${FONT}`,'#7a4a3a')},
 mondo:(g,w,h)=>{g.fillStyle='#2a211b';g.fillRect(0,0,w,h);g.fillStyle='#d9a45c';g.fillRect(80,150,w-160,h-190);g.fillStyle='#3b2a1d';for(let i=0;i<17;i++)g.fillRect(80+i*54,150,9,h-190);g.fillStyle='#22345c';for(let i=0;i<4;i++)g.fillRect(330+i*92,150,86,130);T_(g,'主',376,214,`900 60px serif`,'#fff');T_(g,'水',560,214,`900 60px serif`,'#fff');g.fillStyle='#efe3c8';g.fillRect(120,28,w-240,92);T_(g,'しまね料理  主水',w/2,76,`900 60px ${FONT}`,'#2a1a10');for(const x of[190,w-190]){g.fillStyle='#e8482e';g.beginPath();g.ellipse(x,300,40,56,0,0,7);g.fill()}},
 board:(g,w,h)=>{g.fillStyle='#141313';g.fillRect(0,0,w,h);g.fillStyle='#fbfbf8';g.fillRect(26,26,w-52,h-52);T_(g,'二重橋スクエア',w/2,h*.2,`700 62px ${FONT}`,'#33302c');T_(g,'東京商工会議所',w/2,h*.42,`700 62px ${FONT}`,'#33302c');T_(g,'東京會舘',w/2,h*.63,`700 92px "Shippori Mincho B1",serif`,'#111');T_(g,'TOKYO KAIKAN',w/2,h*.745,`700 34px "Shippori Mincho B1",serif`,'#333');T_(g,'→',w/2,h*.88,`900 84px ${FONT}`,'#111')},
 kwall:(g,w,h)=>{T_(g,'東京會舘',w/2,h*.36,`700 150px "Shippori Mincho B1",serif`,'#2a211a');T_(g,'TOKYO KAIKAN',w/2,h*.66,`700 92px "Shippori Mincho B1",serif`,'#2a211a')},
 mural:(g,w,h)=>{g.fillStyle='#f3ece0';g.fillRect(0,0,w,h);g.fillStyle='#c22a2b';for(let r=0;r<5;r++)for(let x=8;x<w-30;){const q=22+rnd()*34,y=14+r*(h-20)/5,H=(h-20)/5-14;g.fillStyle=rnd()<.82?'#c3292b':['#d9a03a','#2f7fae','#8a5a34','#3a3a3a'][(rnd()*4)|0];g.fillRect(x,y+rnd()*8,q,H-rnd()*12);if(rnd()<.6){g.fillStyle='#f3ece0';g.fillRect(x+7,y+14,q-14,H*.42)}if(rnd()<.25){g.strokeStyle='#f3ece0';g.lineWidth=4;g.beginPath();g.moveTo(x,y);g.lineTo(x+q,y+H);g.stroke()}x+=q+8}},
 stained:(g,w,h)=>{g.fillStyle='#1b1a22';g.fillRect(0,0,w,h);for(let y=0;y<12;y++)for(let x=0;x<16;x++){const d=Math.hypot(x-8,y-6);g.fillStyle=`hsl(${d<3?45:d<5?25+rnd()*20:rnd()<.5?200+rnd()*30:120+rnd()*40},${65+rnd()*20}%,${42+rnd()*26}%)`;g.beginPath();const X=x*w/16+3,Y=y*h/12+3;g.moveTo(X+rnd()*9,Y);g.lineTo(X+w/16-6,Y+rnd()*8);g.lineTo(X+w/16-6-rnd()*8,Y+h/12-6);g.lineTo(X,Y+h/12-6);g.fill()}}};
const FS={banana:[7,2.6,1024,440],newdays:[8,2.7,1024,480],starbucks:[7.4,2.7,960,480],seijo:[9,3,1024,480],mondo:[6.4,2.6,1024,430],board:[1.5,2,512,680],kwall:[3.4,1.3,1024,400],mural:[13,2.7,1536,400],stained:[5,2.6,640,340]};
const kpT=()=>tex(1024,512,(g,w,h)=>{g.fillStyle='#e8e7e4';g.fillRect(0,0,w,h);for(const x of[0,512]){T_(g,'ホームまで約400m',x+40,70,`700 34px ${FONT}`,'#1a1a1a','left');T_(g,'京葉線',x+40,190,`900 104px ${FONT}`,'#1a1a1a','left');T_(g,'Keiyō Line',x+40,275,`700 52px ${FONT}`,'#1a1a1a','left');T_(g,'(舞浜方面)',x+40,345,`900 50px ${FONT}`,'#1a1a1a','left');g.fillStyle='#c9252f';g.fillRect(x+390,200,48,170);g.strokeStyle='#c9252f';g.lineWidth=7;g.strokeRect(x+386,134,56,52);T_(g,'JE',x+414,161,`900 30px ${FONT}`,'#1a1a1a')}});
const kfT=()=>tex(256,768,(g,w,h)=>{g.fillStyle='#d23a40';g.fillRect(0,0,w,h);g.fillStyle='#fbfaf7';g.fillRect(12,70,w-24,h-82);g.beginPath();g.fillStyle='#fff';g.moveTo(w/2,8);g.lineTo(w/2+40,58);g.lineTo(w/2-40,58);g.fill();[['京葉線',62,190],['Keiyō Line',34,250],['舞浜方面',50,325],['武蔵野線',52,520],['Musashino Line',30,580]].forEach(([t,f,y])=>T_(g,t,w/2,y,`900 ${f}px ${FONT}`,'#1a1a1a'));T_(g,'JE',w/2,120,`900 40px ${FONT}`,'#c9252f');T_(g,'JM',w/2,450,`900 40px ${FONT}`,'#e0692f')});
const Tc={},winT=()=>Tc.win||(Tc.win=tex(512,280,(g,W,H)=>{g.fillStyle='#ffe9c2';g.fillRect(0,0,W,H);const k=g.createLinearGradient(0,0,0,H);k.addColorStop(0,'#fff3da');k.addColorStop(1,'#caa777');g.fillStyle=k;g.fillRect(0,0,W,H);for(let i=0;i<7;i++){g.fillStyle=['#5a4a3e','#8c6b52','#3f4650','#a9855f'][i%4];g.fillRect(30+i*68,120+rnd()*40,34,130)}g.fillStyle='#2b2724';for(let i=0;i<=4;i++)g.fillRect(i*W/4-4,0,8,H);g.fillRect(0,0,W,8);g.fillRect(0,H-14,W,14)})),front=k=>Tc[k]||(Tc[k]=k=='brick'?brick():k=='black'?panel('#25272a','#3c3f43'):k=='kpillar'?kpT():k=='kfloor'?kfT():tex(FS[k][2],FS[k][3],FRONT[k]));
// 仲通りなどの路面店（地図データで位置を確認できたもの）
const STREET=[['KITTE',45,118,'#f4f3ef','#1f1f1f',7],['丸ビル',14,176,'#d9cfbf','#3a2a1c',6],['Brooks Brothers',-100,16,'#1c2b4a','#e9d9a8',5],['Goldwin',-108,-15,'#f2f1ee','#161616',4.4],['ÉCHIRÉ',-124,-66,'#f3efe0','#2b5a9a',4],['CACAO SAMPAKA',-122,-56,'#4a2c1e','#f0d9b4',4.6],['MAISON CACAO',-150,-133,'#e9e2d6','#4a2c1e',4.4],['JOHN LOBB',-154,-150,'#2a2320','#e6cf9c',4.4],['PIERRE HERMÉ',-180,-145,'#f6f4f1','#b03a63',4.8]];
const POST=[0,1,2,3,4,5,6,7,8].map(poster);
const M=(o)=>new T.MeshBasicMaterial(o),flat=(c,o={})=>M({color:c,...o});

/* ===== Blenderの小物 ===== */
const propMat=L.mat({PROP:1,PROBE:1,NORM:1,gloss:.16});
const PG={};for(const k in PROPS){const p=PROPS[k],g=new T.BufferGeometry(),q=b64(p.p,Int16Array),f=new Float32Array(q.length);for(let i=0;i<q.length;i++)f[i]=q[i]/500;
 g.setAttribute('position',new T.BufferAttribute(f,3));g.setAttribute('normal',new T.BufferAttribute(new Int8Array(b64(p.n,Int8Array)).filter((_,i)=>i%4<3),3,true));g.setAttribute('col',new T.BufferAttribute(b64(p.c,Uint8Array),4,true));g.setIndex(new T.BufferAttribute(b64(p.i,Uint16Array),1));PG[k]=g}
delete window.PROPS;
// 車：なめらかな断面をつないだ車体に、窓・ドア・灯火を描いた絵を貼る
const carG=tall=>{const P=[],C=[],U=[],I=[],LL=tall?4.4:4.55,nS=88;
 const spl=T_=>{const n=T_.length,d=[],m=[];for(let i=0;i<n-1;i++)d.push((T_[i+1][1]-T_[i][1])/(T_[i+1][0]-T_[i][0]));for(let i=0;i<n;i++)m.push(i==0?d[0]:i==n-1?d[n-2]:d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]));return x=>{x=Math.max(0,Math.min(1,x));let i=0;while(i<n-2&&x>T_[i+1][0])i++;const h=T_[i+1][0]-T_[i][0],t=(x-T_[i][0])/h,a=t*t,b=a*t;return(2*b-3*a+1)*T_[i][1]+(b-2*a+t)*h*m[i]+(3*a-2*b)*T_[i+1][1]+(b-a)*h*m[i+1]}};
 const top=spl(tall?[[0,.60],[.012,.74],[.04,.86],[.10,.96],[.20,1.045],[.235,1.09],[.30,1.36],[.37,1.61],[.44,1.72],[.58,1.765],[.76,1.755],[.89,1.69],[.945,1.52],[.975,1.12],[.992,.95],[1,.70]]:[[0,.55],[.012,.66],[.04,.76],[.12,.86],[.26,.94],[.30,.975],[.37,1.18],[.44,1.36],[.52,1.435],[.62,1.44],[.71,1.385],[.80,1.20],[.865,1.045],[.95,1.03],[.985,.98],[.995,.86],[1,.66]]);
 const belt=spl(tall?[[0,.58],[.04,.80],[.12,.91],[.24,.99],[.5,1.0],[.9,1.03],[.975,1.0],[1,.68]]:[[0,.53],[.04,.70],[.14,.80],[.30,.89],[.6,.92],[.84,.965],[.96,.95],[1,.64]]);
 const wid=spl([[0,.55],[.008,.66],[.03,.765],[.08,.825],[.18,.85],[.5,.86],[.85,.852],[.94,.825],[.98,.765],[.994,.68],[1,.58]]),WX=[.185,.805],g0=tall?.235:.30,g1=tall?.955:.865,row=[],R0=.345;
 const xs=[];for(let i=0;i<=nS;i++){const t=i/nS;xs.push(t<.5?.5*Math.pow(2*t,1.25):1-.5*Math.pow(2-2*t,1.25))}for(const q of WX)for(const e of[-R0,R0]){const x=q+e/LL;let k=0;xs.forEach((v,n)=>{if(Math.abs(v-x)<Math.abs(xs[k]-x))k=n});xs[k]=x}
 for(const x of xs){const w=wid(x),t=top(x),b=Math.min(t-.004,belt(x)),z=(x-.5)*LL,gh=Math.max(0,t-b),k=Math.min(1,gh/.5);let ar=0;for(const q of WX){const e=(x-q)*LL;if(Math.abs(e)<=R0+1e-6)ar=Math.max(ar,.325+Math.sqrt(Math.max(0,R0*R0-e*e)))}
  const end=Math.min(x,1-x),lo0=.17+.10*Math.max(0,1-end/.05),lo=Math.max(lo0,ar),f=y=>Math.max(lo,y),ti=w*(1-.235*k),fl=ar>0?.012:0;
  const h=[[w*.80,lo+(ar?0:.0)],[w*.955+fl,f(lo0+.04)],[w*.982+fl,f(.30)],[w*.994+fl,f(.42)],[w+fl,f(.56)],[w*.998,f(b*.80)],[w*.985,Math.max(lo,b-.045)],[w*.965,b-.008],[w*.945-(w*.945-ti)*.05,b+gh*.05+.002],[w*.945-(w*.945-ti)*.36,b+gh*.36],[w*.945-(w*.945-ti)*.72,b+gh*.68],[ti,b+gh*.88],[ti-.045,b+gh*.955],[ti*.74,b+gh*.988],[ti*.42,t],[0,t+.012*k+.004]];row.push(h.map(q=>[q[0],q[1],z]))}
 const M=row[0].length,ns=(a,b,c)=>new T.Vector3().crossVectors(new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),new T.Vector3(c[0]-a[0],c[1]-a[1],c[2]-a[2])).normalize();
 // 絵の割り付け：上=横から、中=上から、下=前と後ろと車輪
 const uvS=p=>[(p[2]/LL+.5)*.98+.01,1-(1-p[1]/1.85)*.40-.004],uvT=(p,w)=>[(p[2]/LL+.5)*.98+.01,.594-(p[0]+.9)/1.8*.23],uvE=(p,k)=>[.005+k*.335+(p[0]+.9)/1.8*.325,.355-(1-p[1]/1.85)*.345];
 const put=(p,c,u)=>{P.push(...p);C.push(...c);U.push(...(u||[0,0]));return P.length/3-1},B=[255,255,255,1],K=[16,17,18,0];
 const face=(a,b,c,d,kind)=>{const n=ns(a,b,c);const ab=[Math.abs(n.x),Math.abs(n.y),Math.abs(n.z)];const u=kind=='e0'?p=>uvE(p,0):kind=='e1'?p=>uvE(p,1):kind=='t'?uvT:uvS;const o=[a,b,c,d].map(p=>put(p,B,u(p)));I.push(o[0],o[1],o[2],o[0],o[2],o[3])};
 for(const g of[1,-1]){const m=p=>[p[0]*g,p[1],p[2]];for(let i=0;i<nS;i++)for(let j=0;j<M-1;j++){const a=row[i][j],b=row[i+1][j],c=row[i+1][j+1],d=row[i][j+1],x=(xs[i]+xs[i+1])/2;if(Math.hypot(a[1]-d[1],a[0]-d[0])+Math.hypot(b[1]-c[1],b[0]-c[0])<1e-4)continue;const kind=x<.028?'e0':x>.975?'e1':j>=11?'t':'s';face(m(a),m(b),m(c),m(d),kind)}
  for(const [k,e] of[[0,'e0'],[nS,'e1']])for(let j=0;j<M-1;j++){const a=row[k][j],d=row[k][j+1];face(m(a),m(d),[0,d[1],d[2]],[0,a[1],a[2]],e)}
  // 底と車輪の奥
  for(let i=0;i<nS;i++){const a=row[i][0],b=row[i+1][0],o=[m(a),m(b),[0,b[1],b[2]],[0,a[1],a[2]]].map(p=>put(p,K));I.push(o[0],o[1],o[2],o[0],o[2],o[3])}
  for(const q of WX){const z=(q-.5)*LL,xo=wid(q)-.012,n=32,L_=[[.20,xo-.20],[.285,xo-.205],[.318,xo-.185],[.325,xo-.15],[.325,xo-.05],[.317,xo-.018],[.295,xo-.002],[.250,xo-.004],[.235,xo-.012]];for(let r_=0;r_<L_.length-1;r_++)for(let i=0;i<n;i++){const o=[[r_,i],[r_+1,i],[r_+1,i+1],[r_,i+1]].map(([e,t])=>{const a=t/n*6.28318,l=L_[e];return put([g*l[1],.325+l[0]*Math.sin(a),z+l[0]*Math.cos(a)],r_>=7?[120,122,125,0]:K)});I.push(o[0],o[1],o[2],o[0],o[2],o[3])}
   const cx=.84,cy=.175,c0=put([g*(xo-.022),.325,z],B,[cx,cy]);for(let i=0;i<n;i++){const o=[i,i+1].map(t=>{const a=t/n*6.28318;return put([g*(xo-.014),.325+.238*Math.sin(a),z+.238*Math.cos(a)],B,[cx+.15*Math.cos(a),cy+.15*Math.sin(a)])});I.push(c0,o[0],o[1])}}
  // ミラー
  {const zc=(g0+(tall?.075:.09)-.5)*LL,yc=belt(g0+.08)+.09,xc=wid(.3)+.075;for(let a=0;a<6;a++)for(let b=0;b<10;b++){const q=(e,f)=>{const u=e/6*3.14159,v=f/10*6.28318,se=(x,p)=>Math.sign(x)*Math.pow(Math.abs(x),p);return[g*(xc+.105*se(Math.sin(u)*Math.cos(v),.7)),yc+.068*se(Math.cos(u),.7),zc+.055*se(Math.sin(u)*Math.sin(v),.7)]};const o=[[a,b],[a+1,b],[a+1,b+1],[a,b+1]].map(([e,f])=>put(q(e,f),B,[.5,.79]));I.push(o[0],o[1],o[2],o[0],o[2],o[3])}}}
 if(tall){const y=1.765,pr=[[-.21,0],[-.20,.11],[-.15,.145],[.15,.145],[.20,.11],[.21,0]];for(let i=0;i<5;i++){const [a,b]=[pr[i],pr[i+1]],o=[[a,-.42],[b,-.42],[b,-.24],[a,-.24]].map(([p,z])=>put([p[0],y+p[1],z],[246,243,232,2]));I.push(o[0],o[1],o[2],o[0],o[2],o[3])}for(const z of[-.42,-.24]){const c=put([0,y,z],[246,243,232,2]);for(let i=0;i<5;i++){const o=[pr[i],pr[i+1]].map(p=>put([p[0],y+p[1],z],[246,243,232,2]));I.push(c,o[0],o[1])}}}
 const g=new T.BufferGeometry;g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);
 {const M_=new Map,Kk=[],V=[];for(let i=0;i<P.length;i+=3){const k=[P[i],P[i+1],P[i+2]].map(v=>Math.round(v*1000)).join();if(!M_.has(k)){M_.set(k,V.length);V.push([])}Kk.push(M_.get(k))}const a=new T.Vector3,b=new T.Vector3,c=new T.Vector3,F=[];for(let i=0;i<I.length;i+=3){a.fromArray(P,I[i]*3);b.fromArray(P,I[i+1]*3).sub(a);c.fromArray(P,I[i+2]*3).sub(a);const n=b.clone().cross(c),o=a.clone();o.y-=.75;o.z*=.35;if(n.dot(o)<0)n.negate();F.push(n);for(const v of[I[i],I[i+1],I[i+2]])V[Kk[v]].push(n)}
  const N_=new Float32Array(P.length);for(let i=0;i<I.length;i+=3){const f=F[i/3].clone().normalize();for(const v of[I[i],I[i+1],I[i+2]]){const n=new T.Vector3;for(const q of V[Kk[v]])if(q.length()>1e-9&&q.dot(f)>.70*q.length())n.add(q);(n.lengthSq()?n.normalize():f).toArray(N_,v*3)}}g.setAttribute('normal',new T.BufferAttribute(N_,3))}
 g.setAttribute('col',new T.BufferAttribute(new Uint8Array(C),4,true));
 // 絵。塗装は緑の濃さで描き、あとで車の色に置きかえる
 g.car=tex(2048,2048,(c,W)=>{const X=x=>(x*.98+.01)*W,YS=y=>(1-y/1.85)*.40*W+.004*W,pa=(pts,cl)=>{c.beginPath();pts.forEach((p,i)=>i?c.lineTo(X(p[0]),YS(p[1])):c.moveTo(X(p[0]),YS(p[1])));cl&&c.closePath()},paint=v=>`rgb(0,${v*255|0},0)`;c.fillStyle=paint(.93);c.fillRect(0,0,W,W);c.lineJoin=c.lineCap='round';
  // 横
  const a0=g0+(tall?.045:.055),a1=g1-(tall?.025:.045),gt=x=>{const t=top(x),b=belt(x);return b+(t-b)*.885},pts=[];pts.push([a0-.012,belt(a0)+.035]);for(let i=0;i<=30;i++){const x=a0+.02+(a1-a0-.03)*i/30;pts.push([x,Math.max(belt(x)+.04,gt(x)-.015)])}pts.push([a1+.004,belt(a1)+.05]);
  c.strokeStyle='#0c0d0e';c.lineWidth=16;pa(pts,1);c.stroke();const gl=c.createLinearGradient(0,YS(1.7),0,YS(.95));gl.addColorStop(0,'#1b2125');gl.addColorStop(1,'#0d1012');c.fillStyle=gl;c.fill();c.strokeStyle='#8d9194';c.lineWidth=4;c.beginPath();for(let i=0;i<=20;i++){const x=a0-.01+(a1-a0+.012)*i/20;c.lineTo(X(x),YS(belt(x)+.022))}c.stroke();
  const doors=tall?[g0+.055,.515,.745]:[g0+.045,.555,.775];c.strokeStyle='#07080a';c.lineWidth=26;for(const x of doors.slice(1,2)){c.beginPath();c.moveTo(X(x),YS(belt(x)+.03));c.lineTo(X(x+.006),YS(gt(x)-.01));c.stroke()}c.lineWidth=12;{const x=doors[2]-.005;c.beginPath();c.moveTo(X(x),YS(belt(x)+.03));c.lineTo(X(x+(tall?0:.0)),YS(gt(x)-.01));c.stroke()}
  c.strokeStyle='#050607';c.lineWidth=4.5;c.beginPath();c.moveTo(X(doors[0]+.02),YS(belt(doors[0])));c.quadraticCurveTo(X(doors[0]-.004),YS(.7),X(doors[0]+.004),YS(.30));c.lineTo(X(doors[2]-(tall?.0:.045)),YS(.30));c.quadraticCurveTo(X(doors[2]-.03),YS(.62),X(doors[2]),YS(.74));c.lineTo(X(doors[2]),YS(belt(doors[2])));c.moveTo(X(doors[1]),YS(belt(doors[1])));c.lineTo(X(doors[1]-.002),YS(.30));c.stroke();
  c.strokeStyle=paint(.62);c.lineWidth=7;c.beginPath();c.moveTo(X(.10),YS(.735));c.quadraticCurveTo(X(.5),YS(.80),X(.93),YS(.80));c.stroke();c.strokeStyle=paint(1);c.lineWidth=4;c.beginPath();c.moveTo(X(.10),YS(.747));c.quadraticCurveTo(X(.5),YS(.812),X(.93),YS(.812));c.stroke();
  for(const x of[doors[1]-.052,doors[2]-.052]){c.fillStyle='#0a0b0c';c.beginPath();c.ellipse(X(x+.018),YS(.86),40,13,0,0,7);c.fill();c.fillStyle=paint(1);c.beginPath();c.roundRect(X(x),YS(.873),76,13,6);c.fill()}
  c.fillStyle='#131415';c.fillRect(0,YS(.255),W,YS(0)-YS(.255));c.strokeStyle=paint(.55);c.lineWidth=5;c.strokeRect(X(.90),YS(.88),46,46);
  for(const q of WX){c.strokeStyle='#08090a';c.lineWidth=9;c.beginPath();c.ellipse(X(q),YS(.325),R0/LL*.98*W+2,R0/1.85*.40*W+2,0,Math.PI,2*Math.PI);c.stroke()}
  const lampF=()=>{c.beginPath();c.moveTo(X(-.01),YS(tall?.80:.665));c.lineTo(X(.072),YS(tall?.86:.735));c.quadraticCurveTo(X(.085),YS(tall?.80:.69),X(.06),YS(tall?.70:.615));c.lineTo(X(-.01),YS(tall?.66:.575));c.closePath()};c.fillStyle='#cfd6da';lampF();c.fill();c.strokeStyle='#15181a';c.lineWidth=6;c.stroke();c.fillStyle='#e09a3a';c.beginPath();c.ellipse(X(.058),YS(tall?.79:.68),9,16,0,0,7);c.fill();
  c.fillStyle='#7d1014';c.beginPath();if(tall){c.moveTo(X(1.01),YS(1.02));c.lineTo(X(.955),YS(1.0));c.lineTo(X(.948),YS(.72));c.lineTo(X(1.01),YS(.70))}else{c.moveTo(X(1.01),YS(.93));c.lineTo(X(.93),YS(.91));c.lineTo(X(.945),YS(.78));c.lineTo(X(1.01),YS(.76))}c.fill();c.strokeStyle='#200406';c.stroke();
  // 上
  const YT=x=>(1-(.594-(x+.9)/1.8*.23))*W;c.strokeStyle='#07080a';c.lineWidth=4;for(const v of[-.60,.60]){c.beginPath();c.moveTo(X(.03),YT(v*.9));c.lineTo(X(g0-.012),YT(v*1.12));c.stroke()}c.beginPath();c.moveTo(X(g0-.012),YT(-.72));c.quadraticCurveTo(X(g0-.03),YT(0),X(g0-.012),YT(.72));c.stroke();
  const wf=tall?[g0+.004,.385]:[g0+.004,.465],wr=tall?[.905,.968]:[.70,.868];for(const [k,[p,q]] of[[0,wf],[1,wr]]){const e=k?.54:.72,f=k?.66:.58;c.fillStyle='#0f1315';c.beginPath();c.moveTo(X(p),YT(-e));c.quadraticCurveTo(X(p-.012*(k?1:1)),YT(0),X(p),YT(e));c.lineTo(X(q),YT(f));c.quadraticCurveTo(X(q-.012),YT(0),X(q),YT(-f));c.closePath();c.fill();c.strokeStyle='#050607';c.lineWidth=10;c.stroke()}
  c.strokeStyle='#26292b';c.lineWidth=5;c.beginPath();c.moveTo(X(g0+.012),YT(-.55));c.lineTo(X(g0+.018),YT(.02));c.moveTo(X(g0+.012),YT(.0));c.lineTo(X(g0+.018),YT(.56));c.stroke();if(!tall){c.strokeStyle='#07080a';c.lineWidth=4;c.beginPath();c.moveTo(X(.872),YT(-.62));c.lineTo(X(.872),YT(.62));c.stroke();for(const v of[-.62,.62]){c.beginPath();c.moveTo(X(.872),YT(v));c.lineTo(X(.98),YT(v));c.stroke()}}
  // 前と後ろ
  const XE=(x,k)=>(.005+k*.335+(x+.9)/1.8*.325)*W,YE=y=>(1-(.355-(1-y/1.85)*.345))*W,box_=(k,x0,y0,x1,y1,r_,f)=>{c.fillStyle=f;c.beginPath();c.roundRect(XE(x0,k),YE(y1),XE(x1,k)-XE(x0,k),YE(y0)-YE(y1),r_);c.fill()};
  box_(0,-.9,0,.9,.265,0,'#151617');box_(1,-.9,0,.9,.33,0,'#17181a');const y0=tall?.62:.54;box_(0,-.50,y0-.02,.50,y0+.12,16,'#0d0e10');c.strokeStyle='#a6abae';c.lineWidth=4;for(let i=0;i<4;i++){c.beginPath();c.moveTo(XE(-.47,0),YE(y0+.012+i*.028));c.lineTo(XE(.47,0),YE(y0+.012+i*.028));c.stroke()}c.fillStyle='#c5cacc';c.beginPath();c.arc(XE(0,0),YE(y0+.055),17,0,7);c.fill();box_(0,-.62,.29,.62,.42,14,'#0b0c0d');
  for(const g of[-1,1]){c.save();const lx=XE(g*.67,0);box_(0,g>0?.50:-.84,y0+.0,g>0?.84:-.50,y0+(tall?.17:.12),22,'#d6dcdf');c.fillStyle='#f8fbfc';for(const e of[-.07,.07]){c.beginPath();c.arc(XE(g*.66+e,0),YE(y0+(tall?.085:.06)),16,0,7);c.fill()}c.strokeStyle='#5c6265';c.lineWidth=3;c.stroke();c.fillStyle='#d9dcdd';c.beginPath();c.arc(XE(g*.70,0),YE(.36),12,0,7);c.fill();c.restore()}
  for(const k of[0,1]){const py=k?(tall?.60:.62):.40;box_(k,-.17,py-.08,.17,py+.08,5,'#f1f1ec');c.fillStyle='#3a6a4c';c.fillRect(XE(-.09,k),YE(py+.055),XE(.09,k)-XE(-.09,k),6);c.fillRect(XE(-.08,k),YE(py+.01),XE(.12,k)-XE(-.08,k),14)}
  for(const g of[-1,1]){if(tall)box_(1,g>0?.60:-.80,.70,g>0?.80:-.60,1.03,12,'#8f1318');else box_(1,g>0?.40:-.80,.77,g>0?.80:-.40,.91,12,'#8f1318');if(tall)box_(1,g>0?.62:-.78,.76,g>0?.78:-.62,.82,6,'#e3dcd6');else box_(1,g>0?.44:-.56,.80,g>0?.56:-.44,.85,6,'#e3dcd6')}
  c.strokeStyle='#07080a';c.lineWidth=4;c.beginPath();c.moveTo(XE(-.62,1),YE(.52));c.lineTo(XE(.62,1),YE(.52));c.stroke();if(tall){box_(1,-.60,1.08,.60,1.52,30,'#0f1315')}
  // 車輪
  {const x=.84*W,y=(1-.175)*W,r=.15*W;c.fillStyle='#17181a';c.beginPath();c.arc(x,y,r*1.06,0,7);c.fill();c.fillStyle='#9ba0a4';c.beginPath();c.arc(x,y,r*.985,0,7);c.arc(x,y,r*.88,0,7,true);c.fill();for(let i=0;i<5;i++){c.save();c.translate(x,y);c.rotate(i*1.25664);for(const q of[-.13,.13]){c.fillStyle='#b4b9bc';c.beginPath();c.moveTo(-r*.05+q*r*.4,-r*.15);c.lineTo(r*.05+q*r*.4,-r*.15);c.lineTo(r*.07+q*r,-r*.92);c.lineTo(-r*.07+q*r,-r*.92);c.fill();c.strokeStyle='#5f6467';c.lineWidth=3;c.stroke()}c.restore()}c.fillStyle='#a7acb0';c.beginPath();c.arc(x,y,r*.22,0,7);c.fill();c.fillStyle='#4b5053';c.beginPath();c.arc(x,y,r*.10,0,7);c.fill()}
 });return g};
PG.car=carG(false);PG.taxi=carG(true);const carM=Object.fromEntries(['car','taxi'].map(k=>[k,L.mat({PROP:1,PROBE:1,NORM:1,CAR:1,map:PG[k].car,gloss:.95})]));
const yaw=(dx,dy)=>Math.atan2(-dx,dy),YA=new T.Vector3(0,1,0);
// list: {x,y,z,r,c,s}
const sub=(g,n)=>{const q=new T.BufferGeometry;for(const k in g.attributes)q.setAttribute(k,g.attributes[k]);q.setIndex(g.index);q.setAttribute('iE',new T.InstancedBufferAttribute(new Float32Array(n*3).fill(.6),3));return q};
const inst=(k,list)=>{if(!list.length)return new T.Group;const m=new T.InstancedMesh(sub(PG[k],list.length),carM[k]||propMat,list.length),X=new T.Matrix4,q=new T.Quaternion,c=new T.Color;list.forEach((o,i)=>{q.setFromAxisAngle(YA,o.r||0);X.compose(V3(o.x,o.y,o.z),q,new T.Vector3(1,1,1).multiplyScalar(o.s||1));m.setMatrixAt(i,X);m.setColorAt(i,c.set(o.c||'#ffffff'))});m.frustumCulled=false;m.L=list;return m};

/* ===== 街（PLATEAU） ===== */
const city=new T.Group;scene.add(city);const cityM=[];
{const v=b64(MODEL.v,Int16Array),ix=b64(MODEL.i,Uint16Array),K=[[],[],[],[]];let a=0,b=0;
 for(const [n,m,k] of MODEL.g){K[k].push([a,n,b,m]);a+=n;b+=m}
 K.forEach((L_,k)=>{const nv=L_.reduce((s,l)=>s+l[3],0),ni=L_.reduce((s,l)=>s+l[1],0),p=new Float32Array(nv*3),c=new Float32Array(nv*3),I=new Uint32Array(ni);let o=0,q=0;
  for(const l_ of L_){const [ia,n,vb,m]=l_;let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,zt=-1e9;for(let i=0;i<m;i++){const x=v[(vb+i)*3]/20,y=v[(vb+i)*3+1]/20;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);zt=Math.max(zt,v[(vb+i)*3+2]/20)}
   // 目印の建物は実物の色に。背の低い建物(地下への入口・屋根など)は店にしない
   const inn=(x,y)=>x>x0&&x<x1&&y>y0&&y<y1&&zt>25,LK=k?0:inn(70,85)&&!inn(-5,176)?[.0434,[.95,.95,.93]]:inn(-5,176)?[.11,[.84,.76,.64]]:0;l_.sd=LK?LK[0]:zt<9&&!k?-1:0;
   const h=rnd(),col=LK?LK[1]:l_.sd<0?[.86,.87,.87]:k==1?[.93,.80,.76]:k==2?[.72,.36,.28]:k==3?[.80,.82,.83]:(q0=>{const w=rnd();return w<.3?[.74+.1*h,.70+.1*h,.63+.1*h]:w<.6?[.80+.08*h,.78+.08*h,.75+.08*h]:w<.8?[.62+.1*h,.60+.1*h,.58+.1*h]:[.66+.08*h,.56+.08*h,.47+.08*h]})();
   for(let i=0;i<m;i++){p[(o+i)*3]=v[(vb+i)*3]/20;p[(o+i)*3+1]=v[(vb+i)*3+2]/20;p[(o+i)*3+2]=-v[(vb+i)*3+1]/20;c.set(col,(o+i)*3)}
   for(let i=0;i<n;i++)I[q+i]=ix[ia+i]+o;o+=m;q+=n}
  const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('color',new T.BufferAttribute(c,3));g.setIndex(new T.BufferAttribute(I,1));
  {const P=new Float32Array(ni*3),N=new Float32Array(ni*3),C=new Uint8Array(ni*3);for(let i=0;i<ni;i+=3){const a=I[i]*3,b=I[i+1]*3,e=I[i+2]*3,ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[e]-p[a],vy=p[e+1]-p[a+1],vz=p[e+2]-p[a+2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;for(let j=0;j<3;j++){const v=I[i+j]*3;for(let k=0;k<3;k++){P[(i+j)*3+k]=p[v+k];C[(i+j)*3+k]=c[v+k]*255}N.set([nx/l,ny/l,nz/l],(i+j)*3)}}g.setIndex(null);g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('color',new T.BufferAttribute(C,3,true));g.idx=I;g.pos=p}
  const mt=new T.ShaderMaterial({transparent:true,vertexColors:true,side:T.DoubleSide,uniforms:{...L.U,al:{value:1},st:{value:k}},
   vertexShader:`attribute float sd;varying vec3 w,c,nn;varying float d,sD;void main(){w=position;nn=normal;c=color;sD=sd;vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}`,
   fragmentShader:L.COMMON+`varying vec3 w,c,nn;varying float d,sD;uniform float al,st;
   float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
   float bx(float x,float a,float b,float e){return smoothstep(a-e,a+e,x)*(1.-smoothstep(b-e,b+e,x));}
   void main(){if(w.y<clipY)discard;vec3 V=normalize(cameraPosition-w),n=normalize(nn);if(dot(n,V)<0.)n=-n;
    vec3 E=outL(w,n,1.);bool sta=st>1.5&&st<2.5,kai=st>.5&&st<1.5;vec3 col=lin(c);vec3 o;
    if(abs(n.y)<.35){vec2 t=normalize(vec2(-nn.z,nn.x)+1e-5);float u=dot(w.xz,t);vec3 v=vec3(-dot(V.xz,t),-V.y,dot(V,n)); // 壁に向かう視線
     float hi=step(31.,w.y),sty=sD<0.?.5:kai?(hi>.5?.5:.1):(hi>.5?fract(sD*7.3):sD*.62);
     vec2 q=sta?vec2(3.1,4.6):sty<.36?vec2(3.2,3.95):sty<.7?vec2(1.55,3.95):vec2(2.1,3.95);
     vec4 wr=sta?vec4(.32,.68,.2,.76):sty<.36?vec4(.17,.83,.2,.80):sty<.7?vec4(.035,.965,.30,.985):vec4(.22,.97,.22,.97);float rec=sta?.28:sty<.36?.42:sty<.7?.07:.34;
     bool shop=w.y<4.7&&st<1.5&&sD>=0.;if(shop){q=vec2(4.4,4.7);wr=vec4(.075,.925,.05,.80);rec=.5;}
     vec2 P=vec2(u,w.y)/q,f=fract(P),id=floor(P),e=max(fwidth(P),vec2(1e-4));float far=smoothstep(.22,.75,max(e.x,e.y));
     float win=bx(f.x,wr.x,wr.y,e.x*.7)*bx(f.y,wr.z,wr.w,e.y*.7);
     // 石や れんがの肌
     vec2 su=vec2(u,w.y);vec3 z;if(sta){z=lin(texture2D(tB,su/1.35).rgb)*vec3(1.55,1.15,1.05);float bd=max(bx(fract(w.y/4.6),.90,.985,e.y),bx(fract(w.y/4.6),.10,.135,e.y));float su2=bx(f.x,.25,.75,e.x)*bx(f.y,.14,.83,e.y);z=mix(z,vec3(.60,.565,.50),max(bd,su2));z=mix(z,vec3(.42,.41,.39),1.-smoothstep(1.1,1.2,w.y));}
     else{vec3 ph=lin(texture2D(tS,su/vec2(3.2,3.95)).rgb);z=col*mix(vec3(1.),ph/vec3(.40,.375,.36),.75);if(sty>.36&&sty<.7&&!shop)z=mix(z*.55,vec3(.30,.32,.34),.6);if(sty>.7&&!shop)z*=.92;
      z*=1.-.35*bx(f.y,-.02,.03,e.y)*(1.-far);float co=bx(w.y,30.2,31.4,.05);z=mix(z,col*1.12,co);E*=1.-.4*bx(w.y,29.2,30.2,.2);if(shop){z*=mix(1.,.30,bx(f.y,.80,.985,.004)*step(.35,fract(sD*13.7)));}}
     o=z*E;
     if(win>.001){float cz=max(v.z,.05);vec2 g=f-v.xy/cz*0.;vec2 hit=f+vec2(v.x,v.y)/cz*rec/q; // 窓の奥まり
      float side=1.-step(wr.x,hit.x)*step(hit.x,wr.y)*step(wr.z,hit.y)*step(hit.y,wr.w);
      vec3 rv=z*E*(hit.y>wr.w?.35:.62);if(shop){float fr=max(1.-smoothstep(.006,.012,abs(fract(f.x*2.)-.5)),1.-smoothstep(.005,.010,abs(f.y-.56)));rv=mix(rv,vec3(.05,.045,.04),0.);o=mix(o,vec3(.06,.055,.05)*(E+.2),fr*win*(1.-far));win*=1.-fr*(1.-far);}
      // 部屋の中
      vec3 rd=vec3(v.xy,-cz);float D=shop?5.:6.;vec2 rm=shop?q*2.:vec2(q.x*(sty<.36?2.:4.),q.y);vec2 pr=vec2(u,w.y)+v.xy/cz*rec,ri=floor(pr/rm),pf=fract(pr/rm)*rm;
      vec3 iv=1./(abs(rd)+1e-4);float tx=(rd.x>0.?rm.x-pf.x:pf.x)*iv.x,ty=(rd.y>0.?rm.y-pf.y:pf.y)*iv.y,tz=D*iv.z,tm=min(tx,min(ty,tz));vec3 hp=vec3(pf+rd.xy*tm,-rd.z*tm);
      float rr=h1(ri+floor(sD*97.)),on=shop?1.:step(.42,rr);vec3 warm=mix(vec3(1.,.80,.56),vec3(.95,.97,1.),shop?step(.7,rr)*.6:step(.62,rr));vec3 ic;
      if(tm==ty&&rd.y>0.)ic=vec3(.62)+3.5*step(.80,fract(hp.x/1.6))*step(.35,fract(hp.z/1.8));else if(tm==ty)ic=vec3(.25,.22,.19);
      else if(tm==tz){ic=vec3(.55,.52,.47);if(shop){float ty_=h1(ri+floor(sD*31.));vec3 wl=mix(vec3(.80,.74,.64),vec3(.36,.24,.15),step(.55,ty_));vec2 k=vec2(hp.x*7.,hp.y/.42),ki=floor(k),kf=fract(k);float hh=h1(ki+ri*7.),sh=step(.12,ty_)*step(ty_,.40)*step(hp.y,2.5)*step(.35,hp.y);vec3 gc=mix(vec3(.62,.55,.46),.5+.32*cos(6.28*(vec3(0.,.33,.67)*.5+hh)),.38)*(.55+.6*h1(ki+3.));
        ic=mix(wl,mix(wl*.8,gc,step(kf.x,.82)*step(kf.y,.35+.5*h1(ki+5.))),sh);ic=mix(ic,vec3(.20,.14,.10),sh*step(.92,kf.y));ic*=1.15-.25*hp.y/3.+.5*exp(-pow(fract(hp.x/1.1)-.5,2.)*18.)*smoothstep(1.,2.6,hp.y);}else ic*=.7+.5*h1(floor(hp.xy*vec2(1.2,.8)));}
      else ic=vec3(.60,.56,.50)*(shop?.85:.7);
      ic*=warm*(shop?.55:on>.5?.36:.05)*(1.-.07*hp.z);if(!shop&&h1(id+3.1)>.62&&!sta)ic=mix(ic,vec3(.42,.41,.38)*(.25+E*.35),step(1.-h1(id+9.)*.55,(hit.y-wr.z)/(wr.w-wr.z)));
      vec3 rf=reflect(-V,n);rf.xz+=(h1(id)-.5)*.018;float kv=shv(w+n*1.3).y,hz=(1.-mix(kv,1.,clamp(w.y/110.,0.,1.)))*1.05;vec3 sk=sky(normalize(vec3(rf.x,abs(rf.y)+.02,rf.z)),1.),bd=vec3(.23,.215,.20)*(.55+.45*step(.3,fract(rf.y*14.))*step(.25,fract(atan(rf.x,rf.z)*16.)));
      vec3 R=mix(bd,sk,smoothstep(hz-.05,hz+.05,rf.y));if(rf.y<0.)R=vec3(.2,.19,.18);float F=(shop?.05:.13)+.87*pow(1.-clamp(dot(n,V),0.,1.),4.);vec3 gl=mix(ic*vec3(.86,.95,.95),R,clamp(F,0.,1.));
      vec3 av=mix(vec3(.10,.12,.14)*(shop?3.2:1.),R,.38);gl=mix(gl,av,far*.85);o=mix(o,mix(gl,rv,side*(1.-far)),win);}
    }else{vec3 z=sta?vec3(.10,.105,.115):col*.62;if(n.y>.3)z*=.75+.35*lin(texture2D(tS,w.xz/7.).rgb).r;o=z*E;}
    gl_FragColor=vec4(tone(fog(o,d)),al);}`});
  {const f=new Float32Array(ni);let q=0;for(const l of L_){const h=rnd(),n=l[1];f.fill(l.sd||h,q,q+n);q+=n}g.setAttribute('sd',new T.BufferAttribute(f,1))}
  const me=new T.Mesh(g,mt);me.renderOrder=1;city.add(me);cityM.push(me)});
 delete window.MODEL}
// 地面
const G0=600;{const t=tex(4096,4096,(g,w)=>{const s=w/(2*G0),P=([x,y])=>[(x+G0)*s,(G0-y)*s];g.fillStyle='#000';g.fillRect(0,0,w,w);
 for(const [k,r] of GEO.areas){g.fillStyle=k=='w'?'#00f':'#0f0';g.beginPath();for(const ring of r){ring.forEach((p,i)=>i?g.lineTo(...P(p)):g.moveTo(...P(p)));g.closePath()}g.fill('evenodd')}
 g.lineCap='round';g.lineJoin='round';const dr=(f,c,sty)=>{for(const [W,p] of GEO.roads){const q=f(W);if(!q)continue;g.lineWidth=q*s;g.strokeStyle=c;g.beginPath();p.forEach((a,i)=>i?g.lineTo(...P(a)):g.moveTo(...P(a)));g.stroke()}};
 dr(W=>W>=8?W*.62:W*.7,'#f00');g.setLineDash([5*s,5*s]);g.lineCap='butt';dr(W=>W>=15?.22:0,'#fff');g.setLineDash([])});
 const m=new T.Mesh(new T.PlaneGeometry(2*G0,2*G0),new T.ShaderMaterial({uniforms:{...L.U,mk:{value:t}},vertexShader:'varying vec3 w;varying vec2 u;varying float d;void main(){u=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;vec4 m=viewMatrix*p;d=-m.z;gl_Position=projectionMatrix*m;}',
  fragmentShader:L.COMMON+`uniform sampler2D mk;varying vec3 w;varying vec2 u;varying float d;void main(){if(w.y<clipY)discard;vec3 k=texture2D(mk,u).rgb;vec2 q=w.xz*mat2(.957,.29,-.29,.957);
  vec3 p=lin(texture2D(tP,q/3.2).rgb);p=mix(vec3(dot(p,vec3(.33))),p,.3)*vec3(2.35,2.28,2.15);vec3 a=lin(texture2D(tA,q/2.6).rgb);float g=lin(texture2D(tG,q/1.1).rgb).r;a=vec3(.055,.056,.058)*(.55+a.r*9.+g*2.2);float big=texture2D(tG,q/41.).r;a*=.85+.5*big;p*=.9+.25*big;
  float rd=smoothstep(.35,.65,k.r),wh=min(k.g,k.b)*rd;vec3 c=mix(p,a,rd);float cb=smoothstep(.12,.3,k.r)*(1.-smoothstep(.36,.5,k.r));c=mix(c,vec3(.42,.41,.39),cb*(1.-step(300.,d)));c=mix(c,vec3(.72,.72,.70),smoothstep(.35,.7,wh));
  c=mix(c,mix(vec3(.05,.085,.022),vec3(.09,.13,.04),texture2D(tG,q/9.).r*1.6),smoothstep(.4,.6,k.g*(1.-k.r)));vec3 E=outL(w,vec3(0.,1.,0.),1.);c*=E;float wt=smoothstep(.4,.6,k.b*(1.-k.r));c=mix(c,vec3(.10,.17,.20)*1.3,wt);gl_FragColor=vec4(tone(fog(c,d)),1.);}`}));m.rotation.x=-Math.PI/2;m.position.y=-.06;city.add(m);city.ground=m;
 const far=new T.Mesh(new T.PlaneGeometry(9000,9000),L.mat({color:'#a9a69f'}));far.rotation.x=-Math.PI/2;far.position.y=-1.2;city.add(far);city.far=far}
const sky=new T.Mesh(new T.SphereGeometry(2200,32,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:L.U,vertexShader:'varying vec3 h;void main(){h=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:L.COMMON+'varying vec3 h;void main(){vec3 d=normalize(h);gl_FragColor=vec4(tone(mix(sky(d,0.),fogC,(1.-smoothstep(-.02,.07,d.y))*.9)),1.);}'}));sky.renderOrder=-1;scene.add(sky);
// 建物の足もと（木や人を建物にめりこませない）
const occ=new Uint8Array(1200*1200);{const r=new T.Vector3;for(const m of cityM){const p=m.geometry.pos,I=m.geometry.idx;for(let i=0;i<I.length;i+=3){const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3;const x0=Math.min(p[a],p[b],p[c]),x1=Math.max(p[a],p[b],p[c]),z0=Math.min(p[a+2],p[b+2],p[c+2]),z1=Math.max(p[a+2],p[b+2],p[c+2]);
 const D=(p[b+2]-p[c+2])*(p[a]-p[c])+(p[c]-p[b])*(p[a+2]-p[c+2]);if(Math.abs(D)<.5||Math.max(p[a+1],p[b+1],p[c+1])<2.5)continue;
 for(let x=Math.max(0,Math.floor(x0+600));x<=Math.min(1199,x1+600);x++)for(let z=Math.max(0,Math.floor(z0+600));z<=Math.min(1199,z1+600);z++){const X=x-599.5,Z=z-599.5,u=((p[b+2]-p[c+2])*(X-p[c])+(p[c]-p[b])*(Z-p[c+2]))/D,v=((p[c+2]-p[a+2])*(X-p[c])+(p[a]-p[c])*(Z-p[c+2]))/D;if(u>-.05&&v>-.05&&u+v<1.05)occ[z*1200+x]=1}}}}
const inB=(x,y,m=1)=>{for(let i=-m;i<=m;i++)for(let j=-m;j<=m;j++){const a=Math.round(x+600)+i,b=Math.round(600-y)+j;if(occ[b*1200+a])return true}return false};

// けやき並木：枝と、葉の束の小さな板
const TREE=(()=>{seed=31;const P=[],N=[],C=[],U=[],I=[];const cyl=(a,b,r0,r1)=>{const d=b.clone().sub(a),x=new T.Vector3(1,0,.3).cross(d).normalize(),y=d.clone().cross(x).normalize(),o=P.length/3,l=d.length();for(let i=0;i<=7;i++){const q=i/7*6.2832,n=x.clone().multiplyScalar(Math.cos(q)).addScaledVector(y,Math.sin(q));for(const [p,r,v] of[[a,r0,0],[b,r1,l]]){const z=p.clone().addScaledVector(n,r);P.push(z.x,z.y,z.z);N.push(n.x,n.y,n.z);C.push(1,1,1);U.push(i/7*Math.max(1,Math.round(r0*6)),v*.7)}}for(let i=0;i<7;i++){const k=o+i*2;I.push(k,k+1,k+2,k+1,k+3,k+2)}};
 const B=[],v=(x,y,z)=>new T.Vector3(x,y,z);cyl(v(0,-.1,0),v(.05,2.9,0),.17,.13);for(let i=0;i<7;i++){const a=i/7*6.28+rnd(),e=v(Math.cos(a)*(1.1+rnd()*.7),5+rnd()*1.4,Math.sin(a)*(1.1+rnd()*.7));cyl(v(.04,2.5+rnd()*.5,0),e,.075,.04);for(let j=0;j<4;j++){const b=a+(rnd()-.5)*2.1,g=v(e.x+Math.cos(b)*(.5+rnd()*1.3),e.y+.5+rnd()*2.1,e.z+Math.sin(b)*(.5+rnd()*1.3));cyl(e,g,.036,.012);B.push(g)}}
 const mk=()=>{const g=new T.BufferGeometry;g.setAttribute('position',new T.Float32BufferAttribute(P.splice(0),3));g.setAttribute('normal',new T.Float32BufferAttribute(N.splice(0),3));g.setAttribute('vcol',new T.Float32BufferAttribute(C.splice(0),3));g.setAttribute('uv',new T.Float32BufferAttribute(U.splice(0),2));g.setIndex(I.splice(0));return g};const w=mk();
 // 枝先ごとの葉のかたまり。かたまりの外がわ・上がわほど明るい
 const c0=v(0,6.4,0);for(let i=0;i<620;i++){const b=B[i%B.length],g=()=>(rnd()+rnd()+rnd()-1.5)*.95,o=v(g()*1.05,g()*.72,g()*1.05),p=b.clone().add(o);if(i%5==0)p.lerp(c0,.45);const s=.34+rnd()*.26,a=rnd()*6.28,t=(rnd()-.5)*2.2,x=v(Math.cos(a),(rnd()-.5)*.5,Math.sin(a)).normalize(),y=v(-Math.sin(a)*Math.sin(t),Math.cos(t),Math.cos(a)*Math.sin(t)),n=p.clone().sub(c0).multiplyScalar(.30).add(o.clone().multiplyScalar(.75));const R=Math.min(1,p.distanceTo(c0)/3),up=Math.max(-1,Math.min(1,o.y/.7));n.normalize();const k=P.length/3,sh=(.40+.42*R+.26*up)*(.82+rnd()*.3),wm_=rnd()*.10;for(const [i_,j_] of[[-1,-1],[1,-1],[1,1],[-1,1]]){const z=p.clone().addScaledVector(x,i_*s).addScaledVector(y,j_*s);P.push(z.x,z.y,z.z);N.push(n.x+i_*.25*x.x,n.y+.35,n.z+i_*.25*x.z);C.push(sh*(1+wm_),sh,sh*(1-wm_));U.push(i_*.5+.5,j_*.5+.5)}I.push(k,k+1,k+2,k,k+2,k+3)}
 const leaf=(g,x,y,a,q,c)=>{g.save();g.translate(x,y);g.rotate(a);g.fillStyle=c;g.beginPath();g.moveTo(0,0);g.bezierCurveTo(q*.5,-q*.42,q*1.3,-q*.36,q*2.1,0);g.bezierCurveTo(q*1.3,q*.36,q*.5,q*.42,0,0);g.fill();g.restore()};
 const lt=tex(1024,1024,(g,w)=>{g.lineCap='round';for(let b=0;b<13;b++){const a0=b*.4833*1.0+rnd()*.3,l=w*(.30+rnd()*.17);let x=w/2,y=w/2,a=a0;const n=15;for(let i=0;i<n;i++){const st=l/n,x1=x+Math.cos(a)*st,y1=y+Math.sin(a)*st;g.strokeStyle='#5d4c36';g.lineWidth=4-3*i/n;g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);g.stroke();x=x1;y=y1;a+=(rnd()-.5)*.22;const sd=i%2?1:-1,b2=a+sd*(.65+rnd()*.3),m=2+(rnd()*4|0);let X=x,Y=y;for(let j=0;j<m;j++){const sx=Math.cos(b2)*15,sy=Math.sin(b2)*15;g.lineWidth=1.4;g.beginPath();g.moveTo(X,Y);X+=sx;Y+=sy;g.lineTo(X,Y);g.stroke();for(const e of[-1,1]){const q=13+rnd()*8,h=rnd();if(X>q*2&&X<w-q*2&&Y>q*2&&Y<w-q*2)leaf(g,X,Y,b2+e*(.55+rnd()*.5),q,`hsl(${80+h*24},${30+rnd()*14}%,${39+rnd()*20}%)`)}}}}});lt.anisotropy=4;
 const shT=tex(1024,1024,(g,w)=>{const c=document.createElement('canvas'),W=c.width=c.height=170,k=c.getContext('2d');for(let i=0;i<2600;i++){const a=rnd()*6.283,r_=Math.pow(rnd(),.55)*W*.45*(1+.12*Math.sin(a*5)+.07*Math.sin(a*9+1));leaf(k,W/2+Math.cos(a)*r_,W/2+Math.sin(a)*r_,rnd()*6.28,1.6+rnd()*2.2,`rgba(0,0,0,${.35+rnd()*.35})`)}k.globalCompositeOperation='destination-out';for(let i=0;i<330;i++){k.fillStyle=`rgba(0,0,0,${.35+rnd()*.5})`;k.beginPath();k.ellipse(rnd()*W,rnd()*W,1+rnd()*3.2,.8+rnd()*2,rnd()*3,0,7);k.fill()}g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(c,0,0,w,w);g.globalAlpha=.5;g.drawImage(c,3,2,w,w)});
 return{t:shT,w,l:mk(),wm:L.mat({NORM:1,VCOL:1,map:IMG.bark?L.tx(IMG.bark,{wrapS:1000,wrapT:1000}):null,color:'#b5aca0'}),lm:L.mat({NORM:1,VCOL:1,CUT:1,map:lt})}})();
const trees=l=>{const G=new T.Group,X=new T.Matrix4,q=new T.Quaternion;for(const [g,m] of[[TREE.w,TREE.wm],[TREE.l,TREE.lm]]){const k=new T.InstancedMesh(g,m,l.length);l.forEach((o,i)=>{q.setFromAxisAngle(YA,o.r);X.compose(V3(o.x,o.y,0),q,new T.Vector3(1,1,1).multiplyScalar(o.s*1.12));k.setMatrixAt(i,X)});k.frustumCulled=false;k.keep=1;G.add(k)}return G};

/* ===== 1本の道を組み立てる ===== */
const quad=(P,uv,col)=>({P,uv,col});
function meshOf(qs,mat){const n=qs.length,p=new Float32Array(n*12),u=new Float32Array(n*8),c=new Float32Array(n*16),I=new Uint32Array(n*6);
 qs.forEach((q,i)=>{q.P.forEach((v,j)=>{p.set([v.x,v.y,v.z],i*12+j*3);u.set(q.uv?q.uv[j]:[0,0],i*8+j*2);const k=q.col?q.col[j]:1;c.set(Array.isArray(k)?k:[k,k,k,1],i*16+j*4)});I.set([0,1,2,0,2,3].map(a=>a+i*4),i*6)});
 const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('uv',new T.BufferAttribute(u,2));g.setAttribute('color',new T.BufferAttribute(c,4));g.setIndex(new T.BufferAttribute(I,1));return new T.Mesh(g,mat)}
const inPoly=(x,y,P)=>{let c=false;for(const r of P)for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i][1]>y)!=(r[j][1]>y)&&x<(r[j][0]-r[i][0])*(y-r[i][1])/(r[j][1]-r[i][1])+r[i][0])c=!c;return c};
const box=(G,c,s,r,m)=>{const b=new T.Mesh(new T.BoxGeometry(s[0],s[2],s[1]),m);b.position.copy(V3(...c));b.rotation.y=r;G.add(b);return b};
const VC=o=>M({vertexColors:true,side:T.DoubleSide,...o});
// 人の並べ直し: 進む道から1.8mほど空け、曲がり角・改札・柱の手前で消え、人どうしも重ならないようにする
function roomy(FK,{seg,W,MK,near,P,A,addO}){let sd=7;const rn=()=>(sd=(sd*16807)%2147483647)/2147483647,things=[...Object.values(A).flat().map(q=>[q.x,q.y,q.z,1]),...Object.values(addO).flat().map(q=>[q.x,q.y,0,q.s?.7:1]),...(W.extra||[]).map(q=>[q[1],q[2],q[3],3.2])].filter(q=>q[0]!==undefined);
 const lines=[...(W.gates||[]),...(W.doors||[])].map(g=>({x:g[0],y:g[1],z:g[2],u:[g[3],g[4]],w:g[5]/2+.4}));
 const seg2=(p,q,r,s)=>{const D=(a,b,c)=>{const x=b[0]-a[0],y=b[1]-a[1],l=x*x+y*y||1,t=Math.max(0,Math.min(1,((c[0]-a[0])*x+(c[1]-a[1])*y)/l));return Math.hypot(c[0]-a[0]-x*t,c[1]-a[1]-y*t)},X=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);return X(p,q,r)*X(p,q,s)<0&&X(r,s,p)*X(r,s,q)<0?0:Math.min(D(p,q,r),D(p,q,s),D(r,s,p),D(r,s,q))};
 const keep=[];
 const ends=f=>f.v?[P(f.sg,f.t0,f.o),P(f.sg,f.t1,f.o)]:[P(f.sg,f.t,f.o),P(f.sg,f.t,f.o)];
 for(const f of FK){const s=seg.find(q=>q.a===f.a&&q.u===f.u),lim=s.w/2-.55,M=Math.min(1.8,lim);if(M<1.4)continue;f.sg=s;const g=Math.sign(f.o);
  const free=(t,A)=>{const o=A*g,[x,y]=P(s,t,o);if(A>lim+.01||near(x,y,f.z)<M-.02)return false;
   if(s.mw&&A>1.2&&A<3.4||s.th=='plaza'&&A>4.6&&A<6.6||s.th=='kaikan'&&A>5.2&&A<6.8)return false;
   if(MK.some(m=>m.s==s&&(m.k=='rail'&&o*m.o>s.w/2-1.5||m.k=='kpillar'&&o*m.o>1.5&&o*m.o<4.3)))return false;
   if(things.some(q=>Math.abs(q[2]-f.z)<1&&Math.hypot(q[0]-x,q[1]-y)<q[3]))return false;
   if(lines.some(q=>{const X=x-q.x,Y=y-q.y;return Math.abs(q.z-f.z)<1&&Math.abs(X*q.u[0]+Y*q.u[1])<1.3&&Math.abs(X*q.u[1]-Y*q.u[0])<q.w}))return false;
   return f.out?!inB(x,y,.5):W.rooms.some(r=>Math.abs(r.z-f.z)<.6&&[[.35,0],[-.35,0],[0,.35],[0,-.35]].every(e=>inPoly(x+e[0],y+e[1],r.poly)))};
  const A0=Math.max(Math.abs(f.o),M),lanes=[A0,M+rn()*(lim-M),M,M+rn()*(lim-M),lim];
  // 先に歩いている人と同じ列なら、同じ速さで間をあけて続く
  for(const q of keep)if(f.v&&q.v&&q.sg==s&&Math.sign(q.o)==g)lanes.push(Math.abs(q.o));
  for(const A of lanes){if(!free(f.t,A))continue;f.o=A*g;
   if(!f.v){if(keep.some(q=>Math.abs(q.z-f.z)<1&&seg2(...ends(q),...ends(f))<.85))continue;keep.push(f);break}
   const m=keep.find(q=>q.v&&q.sg==s&&q.o==f.o&&f.t>=q.t0&&f.t<=q.t1);
   if(m){const n=m.t1-m.t0;if(keep.some(q=>q.sg==s&&q.o==f.o&&q.t0==m.t0&&(d=>Math.min(d,n-d)<2.4)(Math.abs(q.t-f.t))))continue;f.v=m.v;f.t0=m.t0;f.t1=m.t1;keep.push(f);break}
   let a=f.t,b=f.t;while(a-.4>.6&&free(a-.4,A))a-=.4;while(b+.4<s.L-.6&&free(b+.4,A))b+=.4;if(b-a<7)continue;f.t0=a;f.t1=b;
   if(keep.some(q=>Math.abs(q.z-f.z)<1&&seg2(...ends(q),...ends(f))<.85))continue;keep.push(f);break}}
 FK.length=0;for(const f of keep){const[x,y]=P(f.sg,f.t,f.o);f.x=x;f.y=y;FK.push(f)}}
function buildRoute(W,line){seed=77;const inn=new T.Group,out=new T.Group,A={};const add=(k,o)=>(A[k]=A[k]||[]).push(o),addO={};const ado=(k,o)=>(addO[k]=addO[k]||[]).push(o);
 const seg=W.path.slice(1).map((b,i)=>{const a=W.path[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);return{a,b,L,u:[(b[0]-a[0])/L,(b[1]-a[1])/L],k:W.legs[i][0],th:W.legs[i][1],d:W.legs[i][2],w:W.legs[i][4],h:W.legs[i][5],mw:W.legs[i][7],lay:W.legs[i][8]}});
 for(const s of seg)if(s.k=='ev'){const q=s.lay;s.ev=q;s.lay=null;s.L=2.4;s.u=q.u}
 const near=(x,y,z)=>{let m=1e9;for(const s of seg){if(Math.min(Math.abs(s.a[2]-z),Math.abs(s.b[2]-z))>1.5)continue;const t=Math.max(0,Math.min(s.L,(x-s.a[0])*s.u[0]+(y-s.a[1])*s.u[1]));m=Math.min(m,Math.hypot(x-s.a[0]-s.u[0]*t,y-s.a[1]-s.u[1]*t))}return m};
 const MK=(W.marks||[]).map(([i,k,t,o,x,t1])=>{const s=seg[i];return{s,k,t,o,x,t1,p:[s.a[0]+s.u[0]*s.L*t-s.u[1]*o*s.w/2,s.a[1]+s.u[1]*s.L*t+s.u[0]*o*s.w/2]}});const busy=(x,y,z,r)=>MK.some(m=>{if(Math.abs(m.s.a[2]-z)>1)return false;if(m.k=='skin'){const q=(x-m.s.a[0])*m.s.u[0]+(y-m.s.a[1])*m.s.u[1],v=(-(x-m.s.a[0])*m.s.u[1]+(y-m.s.a[1])*m.s.u[0])*m.o;return m.x!='brick'&&v>m.s.w/2-1&&v<m.s.w/2+1&&q>m.t*m.s.L-2&&q<m.t1*m.s.L+2}return FS[m.k]&&Math.hypot(x-m.p[0],y-m.p[1])<r+FS[m.k][0]/2-2});
 const Q={},push=(k,m,q)=>{(Q[k]=Q[k]||{m,q:[]}).q.push(q)};const shade=[],glow=[];
 for(const r of W.rooms){const th=TH[r.th],z=r.z,h=r.h,plat=r.th=='plat';
  const sh=new T.Shape(r.poly[0].map(p=>new T.Vector2(p[0],p[1])));sh.holes=r.poly.slice(1).map(H=>new T.Path(H.map(p=>new T.Vector2(p[0],p[1]))));
  const fg=new T.ShapeGeometry(sh);const uv=fg.attributes.uv,s=r.th=='kaikan'?3:2.4;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/s,uv.getY(i)/s);
  const f=new T.Mesh(fg,M({map:th.f,side:T.DoubleSide}));f.rotation.x=-Math.PI/2;f.position.y=z;inn.add(f);
  const c=new T.Mesh(fg,th.cm?M({map:th.cm,side:T.DoubleSide}):flat(th.c,{side:T.DoubleSide}));c.rotation.x=-Math.PI/2;c.position.y=z+h;inn.add(c);
  let along=0;if(!plat)for(const [x0,y0,x1,y1] of r.walls){const L=Math.hypot(x1-x0,y1-y0),ux=(x1-x0)/L,uy=(y1-y0)/L;let nx=-uy,ny=ux;const mx=(x0+x1)/2,my=(y0+y1)/2;if(!inPoly(mx+nx*.2,my+ny*.2,r.poly)){nx=-nx;ny=-ny}
   const lt=.9+.09*Math.abs(nx*.8+ny*.3),sg=[[0,.35,.70,1],[.35,h-.7,1,1],[h-.7,h,1,.86]];for(const [a,b,s0,s1] of sg)push('w'+r.th,VC({map:th.w}),quad([V3(x0,y0,z+a),V3(x1,y1,z+a),V3(x1,y1,z+b),V3(x0,y0,z+b)],[[along/3,a/h],[(along+L)/3,a/h],[(along+L)/3,b/h],[along/3,b/h]],[s0*lt,s0*lt,s1*lt,s1*lt]));
   along+=L;const S=[0,0,0,.30],E=[0,0,0,0];shade.push(quad([V3(x0,y0,z+.012),V3(x1,y1,z+.012),V3(x1+nx*1.1,y1+ny*1.1,z+.012),V3(x0+nx*1.1,y0+ny*1.1,z+.012)],0,[S,S,E,E]));shade.push(quad([V3(x0,y0,z+h-.012),V3(x1,y1,z+h-.012),V3(x1+nx*.8,y1+ny*.8,z+h-.012),V3(x0+nx*.8,y0+ny*.8,z+h-.012)],0,[S,S,E,E].map(a=>[0,0,0,a[3]*.6])));
   // 壁の飾り
   const deco=(t,w2,h2,y2,o=.05)=>{const cx=x0+ux*t+nx*o,cy=y0+uy*t+ny*o;const m=new T.Mesh(new T.PlaneGeometry(w2,h2),M({map:null}));m.position.copy(V3(cx,cy,z+y2));m.rotation.y=Math.atan2(nx,-ny);inn.add(m);return m};
   if(L>7){const n=Math.floor(L/(r.th=='art'?7:8.5));for(let i=0;i<n;i++){const t=L*(i+.5)/n,k=(rnd()*54)|0;
     if(busy(x0+ux*t,y0+uy*t,z,4.6))continue;if(r.th=='art'){deco(t,2.3,1.5,1.65,.03).material=flat('#3a3632');deco(t,2.1,1.3,1.65,.05).material.map=POST[k%9]}
     else if(['jr','plaza','metro','corr'].includes(r.th)){for(const q of[-1.1,1.1]){deco(t+q,1.5,2.05,1.55,.03).material=flat('#6d7276');deco(t+q,1.38,1.92,1.55,.05).material.map=POST[(k+(q>0))%9]}}
     else if(r.th=='bldg'){deco(t,4.4,2.3,1.2,.03).material=flat('#1f1c1a');deco(t,4.1,2,1.15,.05).material.map=winT()}}}
   if((r.th=='jr'||r.th=='metro')&&L>10&&rnd()<.5){const x=x0+ux*2.2+nx*.4,y=y0+uy*2.2+ny*.4;if(near(x,y,z)>1.8&&!busy(x,y,z,6))add(rnd()<.5?'vend':'locker',{x,y,z,r:yaw(-nx,-ny)})}}
  for(const [x0,y0,x1,y1,h0] of r.heads||[])push('w'+r.th,VC({map:th.w}),quad([V3(x0,y0,z+h0),V3(x1,y1,z+h0),V3(x1,y1,z+h),V3(x0,y0,z+h)],[[0,.6],[1,.6],[1,1],[0,1]],[.92,.92,.88,.88]));
 }
 // 通路ごと：照明・点字ブロック・人・柱
 const P=(s,t,o)=>[s.a[0]+s.u[0]*t-s.u[1]*o,s.a[1]+s.u[1]*t+s.u[0]*o]; // o:左が正
 const PC=['#3c4a63','#7a3b45','#59664e','#8a7b66','#40434a','#a9a49a','#2f5a6b','#c0a58a'],DC=['#e7b7bd','#7c9cc4','#c9b2dc','#31406e','#a63a55','#8fb59c'];
 const FK=[];const folks=(s,z,n,wed)=>{for(let i=0;i<n;i++){const t=2+rnd()*(s.L-4),out=s.k=='out';let o=(1.25+rnd()*Math.max(.1,s.w/2-1.75))*(rnd()<.5?1:-1);if(Math.abs(o)>s.w/2-.42)continue;const A=Math.abs(o);if(s.th=='plaza'&&A>4.6&&A<6.6||s.th=='kaikan'&&A>5.2&&A<6.8||s.mw&&A>1.2&&A<3.4)continue;if(MK.some(m=>m.s==s&&(m.k=='rail'&&o*m.o>s.w/2-1.5||m.k=='kpillar'&&o*m.o>1.5&&o*m.o<4.3)))continue;
   const [x,y]=P(s,t,o),walk=!still&&s.k!='plat'&&rnd()<(wed?.45:.88);if(!walk&&near(x,y,z)<1.15)continue;if(walk&&!out&&A<1.05)continue;if(FK.some(f=>Math.abs(f.x-x)<1.1&&Math.abs(f.y-y)<1.1&&Math.abs(f.z-z)<1))continue;const b=o>0?-1:1,R=rnd(),k=wed?[0,1,2,5,6,7,8,9,10][(rnd()*9)|0]:R<.62?[0,1,3,4,0,1,3][(rnd()*7)|0]:[5,5,9,7,8,5][(rnd()*6)|0];
   FK.push({x,y,a:s.a,u:s.u,L:s.L,t,o,b,v:walk?1.05+rnd()*.35:0,k,s:.97+rnd()*.06,ph:rnd(),z:out?.02:z,r:yaw(s.u[0]*b,s.u[1]*b)+Math.PI+(walk?0:(rnd()-.5)*2.4),out})}};
 for(const s of seg){const z=s.a[2],th=TH[s.th]||TH.jr;
  if(s.k=='room'||s.k=='plat'){const ex=s.k=='plat'&&s===seg[0]?28:0;
   for(let t=1.5-ex;t<s.L;t+=s.th=='kaikan'?4:3.2){const wd=Math.min(s.w*.62,s.th=='plaza'?9:4.6),[x0,y0]=P(s,t,-wd/2),[x1,y1]=P(s,t,wd/2),e=[s.u[0]*.17,s.u[1]*.17];const y=z+s.h-.03;if(th.round){if(((t/3.2)|0)%3==0)for(const [R,c,dz] of[[1.5,'#d9dadb',.0],[.42,'#ffffff',.02]]){const m=new T.Mesh(new T.CircleGeometry(R,28),flat(c,{side:T.DoubleSide}));m.rotation.x=Math.PI/2;const [a,b]=P(s,t,0);m.position.copy(V3(a,b,y-dz));inn.add(m)}}else if(s.th!='kaikan'){glow.push(quad([V3(x0,y0,y),V3(x1,y1,y),V3(x1+e[0],y1+e[1],y),V3(x0+e[0],y0+e[1],y)],0,Array(4).fill([1,1,.97,1])));
    const a=s.th=='art'||s.th=='corr'?.10:.17,q=[s.u[0]*1.0,s.u[1]*1.0],O=[1,1,1,0],N=[1,1,1,a];glow.push(quad([V3(x0-q[0],y0-q[1],z+.014),V3(x1-q[0],y1-q[1],z+.014),V3(x1,y1,z+.014),V3(x0,y0,z+.014)],0,[O,O,N,N]));glow.push(quad([V3(x0,y0,z+.014),V3(x1,y1,z+.014),V3(x1+q[0],y1+q[1],z+.014),V3(x0+q[0],y0+q[1],z+.014)],0,[N,N,O,O]))}}
   if(!['kaikan','bldg','bldg1','dome'].includes(s.th)&&s.k=='room'){const [x0,y0]=P(s,0,-.95),[x1,y1]=P(s,s.L,-.95),[x2,y2]=P(s,s.L,-1.25),[x3,y3]=P(s,0,-1.25);push('tac',VC({color:'#e8b81e'}),quad([V3(x0,y0,z+.016),V3(x1,y1,z+.016),V3(x2,y2,z+.016),V3(x3,y3,z+.016)]))}
   if(s.th=='plaza'&&s.w>12)for(let t=5;t<s.L-4;t+=9)for(const o of[-5.6,5.6]){const [x,y]=P(s,t,o);if(near(x,y,z)>2.4){box(inn,[x,y,z+s.h/2],[1.1,1.1,s.h],yaw(...s.u),flat('#f7f5f0'));box(inn,[x,y,z+.15],[1.2,1.2,.3],yaw(...s.u),flat('#b7b2a8'))}}
   if(s.th=='kaikan'&&s.w>12)for(let t=4;t<s.L;t+=9)for(const o of[-6,6]){const [x,y]=P(s,t,o);box(inn,[x,y,z+s.h/2],[.8,.8,s.h],yaw(...s.u),flat('#6a4026'));box(inn,[x,y,z+.3],[.9,.9,.6],yaw(...s.u),flat('#2b1a12'));box(inn,[x,y,z+s.h-.25],[1,1,.16],yaw(...s.u),flat('#c79a4a'))}
   if(s.mw){for(const o of[-2.4,2.4])for(let t=8;t+46<s.L;t+=56){const [x,y]=P(s,t+23,o),r=yaw(...s.u);box(inn,[x,y,z+.02],[1.3,46,.04],r,flat('#4c5054'));for(const e of[-.75,.75]){const [a,b]=P(s,t+23,o+e);box(inn,[a,b,z+.5],[.05,46,.86],r,flat('#b9d3d8',{transparent:true,opacity:.35,depthWrite:false}));box(inn,[a,b,z+.96],[.11,46.4,.08],r,flat('#1f5fc4'))}}}
   if(s.L>9)folks(s,z,Math.min(26,Math.round(s.L*(s.th=='plaza'?.4:s.th=='kaikan'?.35:s.k=='plat'?.3:.16))),s.th=='kaikan');
   if(s.k=='plat'){const w2=s.w/2,st=seg[seg.indexOf(s)+1],ext=st&&(st.k=='st'||st.k=='es'||st.k=='ev')?34:0,r=yaw(...s.u);
    if(ext)for(const g of[-1,1]){const a=st.w/2+.12,b=w2,o=g*(a+b)/2,[x,y]=P(s,s.L+ext/2,o);const m=box(inn,[x,y,z-.15],[b-a,ext,.3],r,flat('#a3a4a3'));const [x2,y2]=P(s,s.L+ext/2,g*w2);}
    for(const g of[-1,1]){const n0=-ex,n1=s.L+ext,mid=(n0+n1)/2,ln=n1-n0;let [x,y]=P(s,mid,g*(w2-.95));box(inn,[x,y,z+.012],[.32,ln,.012],r,flat('#e8b81e'));[x,y]=P(s,mid,g*(w2-.1));box(inn,[x,y,z+.01],[.2,ln,.012],r,flat('#f1f1ee'));
     [x,y]=P(s,mid,g*(w2+1.9));box(inn,[x,y,z-1.35],[3.8,ln+20,.1],r,flat('#5b5a57'));[x,y]=P(s,mid,g*(w2-.02));box(inn,[x,y,z-.7],[.05,ln,1.3],r,flat('#77787a'));
     const shin=line.k=='s';if(g<0||z<0||shin)for(let t=n0-6;t<n1+6;t+=20.3){[x,y]=P(s,t+10,g*(w2+1.62+(shin?.1:0)));add(shin?'shin':'train',{x,y,z:z-1.02,r,c:line.c})}
     if(z<0){const [a,b]=P(s,n0,g*(w2+3.8)),[c,d]=P(s,n1+20,g*(w2+3.8));push('wplat',VC({map:TH.plat.w}),quad([V3(a,b,z-1.4),V3(c,d,z-1.4),V3(c,d,z+4.6),V3(a,b,z+4.6)],[[0,0],[ln/3,0],[ln/3,1],[0,1]],[.55,.55,.8,.8]))}}
    {const [x,y]=P(s,(s.L+ext-ex)/2,0),W0=s.w+(z<0?7.8:1.5);const rf=flat(z<0?'#c4cacc':'#dfe3e4');if(!ext)box(inn,[x,y,z+s.h+.42],[W0,s.L+ext+ex+(z<0?40:0),.2],r,rf);else{const e0=-ex-(z<0?20:0),e1=s.L+.6,e2=s.L+ext+(z<0?20:0),[a,b]=P(s,(e0+e1)/2,0);box(inn,[a,b,z+s.h+.42],[W0,e1-e0,.2],r,rf);for(const g of[-1,1]){const w0=st.w/2,w1=W0/2,[c,d]=P(s,(e1+e2)/2,g*(w0+w1)/2);box(inn,[c,d,z+s.h+.42],[w1-w0,e2-e1,.2],r,rf)}}
     if(z<0)for(const e of[-ex-20,s.L+ext+20]){const [a,b]=P(s,e,0);box(inn,[a,b,z+1.6],[W0,.2,6],r,flat('#6b7073'))}
     for(let t=2-ex;t<s.L+ext;t+=9)if(t>s.L-3||t<s.L-6)for(const o of ext&&t>s.L-3?[-w2+.55,w2-.55]:[-w2+1.9,w2-1.9]){const [a,b]=P(s,t,o);box(inn,[a,b,z+s.h/2],[.24,.24,s.h],r,flat('#8b9296'))}}
    // ホームの屋根裏の長い照明
    for(const o of[-s.w*.3,s.w*.3]){const [x,y]=P(s,(s.L-ex)/2,o);box(inn,[x,y,z+s.h-.1],[.16,s.L+ex-2,.07],r,flat('#ffffff'))}
    for(let t=6;t<s.L-10;t+=14){const [x,y]=P(s,t,s.w*.12);if(near(x,y,z)>1)add('bench',{x,y,z,r:r+Math.PI/2})}}
  }
  if(s.k=='st'||s.k=='es'){const H=s.h,w=s.w/2,z0=s.a[2],z1=s.b[2],r=yaw(...s.u),thS=TH[({plat:'jr'})[s.th]||s.th]||TH.jr;
   const n=Math.round(Math.abs(z1-z0)/.17),run=s.L/n,es=s.k=='es',dark=line.k=='m'||s.th=='jr';
   const lanes=s.lay?{EES:[[-2.15,-.95,1],[-.6,.6,1],[1,w,0]],SE:[[-w,1.25,0],[1.6,2.8,1]],ES:[[-2.8,-1.6,1],[-1.25,w,0]],EE:[[-2.15,-.95,1],[-.6,.6,1]],EEL:[[-.6,.6,1],[.95,2.15,1]],SEE:[[-w,-.95,0],[-.6,.6,1],[1,2.2,1]],SEEE:[[-w,-.95,0],[-.6,.6,1],[.95,2.15,1],[2.5,3.7,1]],EEE:[[-2.4,-1.2,1],[-.6,.6,1],[1.2,2.4,1]]}[s.lay]:es?[[-w,-.75,0],[.75,w,0],[-.6,.6,1]]:[[-w,w,0]];
   for(const [a,b,E] of lanes){const g=new T.BoxGeometry(b-a,.6,run+.02),m=new T.InstancedMesh(g,flat(E?'#5a5f64':'#b8b4ad'),n),nose=new T.InstancedMesh(new T.BoxGeometry(b-a,.025,.06),flat(E?'#e8c33a':'#5c5852'),n),face=new T.InstancedMesh(new T.PlaneGeometry(b-a,.17),flat(E?'#3d4145':'#8f8b84',{side:T.DoubleSide}),n),X=new T.Matrix4,q=new T.Quaternion().setFromAxisAngle(YA,r),one=new T.Vector3(1,1,1);const up=z1>z0;
    for(let i=0;i<n;i++){const t=(i+.5)*run,zz=z0+(z1-z0)*((up?i+1:i)/n)-(up?0:.0),[x,y]=P(s,t,-(a+b)/2),e=P(s,up?i*run:(i+1)*run,-(a+b)/2);X.compose(V3(x,y,zz-.3),q,one);m.setMatrixAt(i,X);X.compose(V3(e[0]+s.u[0]*(up?.04:-.04),e[1]+s.u[1]*(up?.04:-.04),zz+.004),q,one);nose.setMatrixAt(i,X);X.compose(V3(e[0]-s.u[0]*(up?.012:-.012),e[1]-s.u[1]*(up?.012:-.012),zz-.085),q,one);face.setMatrixAt(i,X)}
    for(const k of[m,nose,face]){k.frustumCulled=false;inn.add(k)}}
   const wr=s.lay=='EE'?.9:w,wl=s.lay=='EEL'?.9:w; // エスカレーター2基だけの所は 片側の壁を寄せる
   if(wr<w||wl<w)for(const t of[0,s.L]){const [a,b]=P(s,t,wr<w?-wr:wl),[c,d]=P(s,t,wr<w?-w:w),zz=t?z1:z0;push('w'+s.th+'s',VC({map:thS.w}),quad([V3(a,b,zz-.3),V3(c,d,zz-.3),V3(c,d,zz+H),V3(a,b,zz+H)],[[0,0],[.5,0],[.5,1],[0,1]],[.86,.86,.95,.95]))}
   for(const g of[-wr,wl]){const [x0,y0]=P(s,0,g),[x1,y1]=P(s,s.L,g);push('w'+s.th+'s',VC({map:thS.w}),quad([V3(x0,y0,z0-.3),V3(x1,y1,z1-.3),V3(x1,y1,z1+H),V3(x0,y0,z0+H)],[[0,0],[s.L/3,0],[s.L/3,1],[0,1]],[.86,.86,.95,.95]))}
   {const [a,b]=P(s,0,-w),[c,d]=P(s,0,w),[e,f]=P(s,s.L,w),[g,h]=P(s,s.L,-w);push('c'+s.th,VC({color:thS.c}),quad([V3(a,b,z0+H),V3(c,d,z0+H),V3(e,f,z1+H),V3(g,h,z1+H)],0,[.95,.95,.95,.95]));
    for(const [X,Y,X2,Y2,zz] of[[a,b,c,d,z0],[e,f,g,h,z1]])push('h'+s.th,VC({map:s.th=='brk'?TH.jr.w:thS.w}),quad([V3(X,Y,zz+H),V3(X2,Y2,zz+H),V3(X2,Y2,zz+H+3.2),V3(X,Y,zz+H+3.2)],[[0,.7],[1,.7],[1,.95],[0,.95]],[.9,.9,.9,.9]));
    for(let t=2;t<s.L-1;t+=3.4){const zz=z0+(z1-z0)*t/s.L+H-.04,z2=z0+(z1-z0)*(t+.2)/s.L+H-.04,[a1,b1]=P(s,t,-w*.5),[c1,d1]=P(s,t,w*.5),[e1,f1]=P(s,t+.2,w*.5),[g1,h1]=P(s,t+.2,-w*.5);glow.push(quad([V3(a1,b1,zz),V3(c1,d1,zz),V3(e1,f1,z2),V3(g1,h1,z2)],0,Array(4).fill([1,1,.96,1])))}}
   // 手すり
   const L3=Math.hypot(s.L,z1-z0),pitch=Math.atan2(z1-z0,s.L);const rail=(o,c,rr,hh)=>{const [x,y]=P(s,s.L/2,o),m=new T.Mesh(new T.BoxGeometry(rr,rr*.9,L3),flat(c)),e=new T.Euler(pitch,r,0,'YXZ');m.rotation.copy(e);m.position.copy(V3(x,y,(z0+z1)/2+hh));inn.add(m)};
   if(s.lay){ // エスカレーターの間と両脇の ステンレスの仕切り
    const H9=.88,e=[-wl,...lanes.flatMap(l=>[l[0],l[1]]),wr];for(let i=0;i<e.length;i+=2){const a=e[i],b=e[i+1];if(b-a<.05)continue;const q=(t,o,h)=>{const [x,y]=P(s,t*s.L,-o);return V3(x,y,z0+(z1-z0)*t+h)},c=VC({color:'#a4a8ab'});push('par',c,quad([q(0,a,H9),q(1,a,H9),q(1,b,H9),q(0,b,H9)],0,[1.1,1.1,1.1,1.1]));for(const o of[a,b])push('par',c,quad([q(0,o,-.2),q(1,o,-.2),q(1,o,H9),q(0,o,H9)],0,[.62,.62,.85,.85]));for(const t of[0,1])push('par',c,quad([q(t,a,-.2),q(t,b,-.2),q(t,b,H9),q(t,a,H9)],0,[.75,.75,.95,.95]))}
    for(const [a,b,E] of lanes)if(E)for(const o of[a-.05,b+.05])rail(-o,['nb','bldg','bldg1'].includes(s.th)?'#17191b':'#1f5fc4',.11,.95);else for(const o of[a+.12,b-.12])rail(-o,'#c4c9cc',.06,.95)}
   else if(es){for(const o of[-.68,.68]){rail(o,['jr','corr','keiyo'].includes(s.th)?'#1f5fc4':'#17191b',.11,.98);const [x0,y0]=P(s,0,o),[x1,y1]=P(s,s.L,o);push('glass',VC({color:'#cfe0e3',transparent:true,opacity:.42,depthWrite:false}),quad([V3(x0,y0,z0),V3(x1,y1,z1),V3(x1,y1,z1+.95),V3(x0,y0,z0+.95)]))}}
   if(!s.lay)for(const o of[-w+.12,w-.12])rail(o,'#c4c9cc',.06,.86);
  }
  if(s.k=='out'||s.k=='x'){const w=s.w/2,z=.0;if(s.k=='out'){const e=3,[a,b]=P(s,-e,-w),[c,d]=P(s,-e,w),[f,g]=P(s,s.L+e,w),[h,i]=P(s,s.L+e,-w);const q=quad([V3(a,b,z),V3(h,i,z),V3(f,g,z),V3(c,d,z)],[[0,0],[(s.L+e)/3,0],[(s.L+e)/3,s.w/3],[0,s.w/3]]);(out.pv=out.pv||[]).push(q)}
   else{{const e=2.2,wd=s.w/2+5,[a,b]=P(s,-e,-wd),[c,d]=P(s,-e,wd),[f,g]=P(s,s.L+e,wd),[h,i]=P(s,s.L+e,-wd);(out.av=out.av||[]).push(quad([V3(a,b,-.02),V3(h,i,-.02),V3(f,g,-.02),V3(c,d,-.02)],[[0,0],[1,0],[1,1],[0,1]]))}const n=Math.floor(s.L/1.0);for(let i=0;i<n;i+=1){if(i%2)continue;const [x,y]=P(s,i*1.0+.5,0);box(out,[x,y,-.012],[s.w,.5,.006],yaw(...s.u),flat('#d9d8d3'))}
    for(const [t,o] of[[-.6,w+.8],[s.L+.6,w+.8]]){const [x,y]=P(s,t,o),r=yaw(...s.u);box(out,[x,y,1.7],[.12,.12,3.4],r,flat('#4a4f52'));box(out,[x,y,3.1],[.42,.3,.85],r,flat('#2a2e31'));for(const q of[-.16,.16]){const [X,Y]=P(s,t+q,o);box(out,[X,Y,2.92],[.28,.04,.3],r,flat('#25c26e'))}}}
   if(s.k=='out'&&s.L>40){const naka=s.L>150;for(let t=naka?6:10;t<s.L-4;t+=naka?9:13)for(const o of naka?[-w-1.2,w+1.2]:[w+1.6]){const [x,y]=P(s,t,o);if(inB(x,y,1)||near(x,y,0)<2.6)continue;ado('tree',{x,y,z:0,r:rnd()*6,s:(naka?.92:.8)+rnd()*.25});if(naka&&t%18<9)ado('lamp',{x:x+s.u[0]*4.5,y:y+s.u[1]*4.5,z:0,r:0})}
    if(naka)for(let t=14;t<s.L;t+=27){const [x,y]=P(s,t,w-.4);ado('bench',{x,y,z:0,r:yaw(...s.u)+Math.PI/2})}}
   folks(s,0,Math.round(s.L*.2),false)}
 }
 if(out.av){const m=meshOf(out.av,L.mat({ASPH:1}));m.keep=1;out.add(m)}
 if(out.pv){const m=meshOf(out.pv,L.mat({PAVE:1,po:1}));m.keep=1;out.add(m)}
 if(shade.length){const m=meshOf(shade,VC({transparent:true,depthWrite:false}));inn.add(m)}
 if(glow.length){const m=meshOf(glow,VC({transparent:true,depthWrite:false}));m.renderOrder=2;inn.add(m)}
 // エレベーターの入口わく（動かない部分）
 for(const s of seg)if(s.ev){const q=s.ev;for(const [p,v,g,nm] of[[s.a,[-q.u[0],-q.u[1]],seg[seg.indexOf(s)-1],q.fl[0]],[s.b,q.v,seg[seg.indexOf(s)+1],q.fl[1]]]){const z=p[2],H=(g.k=='plat'?g.h+.45:g.h)+.05,r=yaw(-v[0],-v[1]),at=(o,h,e=0)=>[p[0]-v[1]*o+v[0]*e,p[1]+v[0]*o+v[1]*e,z+h],st=flat('#c3c8cb'),dk=flat('#8d9498');
  for(const o of[-1,1]){box(inn,at(o*1.12,H/2,-.06),[1.08,.12,H],r,st);box(inn,at(o*.62,1.07,.05),[.09,.14,2.14],r,dk);box(inn,at(o*1.32,H/2,-1.25),[.08,2.3,H],r,st)}
  box(inn,at(0,(2.1+H)/2,-.06),[1.16,.12,H-2.1],r,st);box(inn,at(0,2.14,.05),[1.33,.14,.09],r,dk);box(inn,at(0,-.015,-.03),[1.16,.16,.05],r,dk);
  box(inn,at(-.98,1.12,.015),[.2,.03,.34],r,flat('#3b4145'));box(inn,at(-.98,1.12,.035),[.08,.02,.08],r,flat('#ffd98a'));
  const m=new T.Mesh(new T.PlaneGeometry(2.1,.42),M({map:evSign()}));m.position.copy(V3(...at(0,2.5,.02)));m.rotation.y=r;inn.add(m)}}
 // 案内看板
 for(const [x,y,z,ux,uy,h,sg] of W.signs){const w=3.7,hh=w/4,g=new T.Group,mt=flat('#fff');mt.map=signTex(sg);const side=flat('#2a2a28');const m=new T.Mesh(new T.BoxGeometry(w,hh,.16),[side,side,side,side,mt,side]);g.add(m);for(const e of[-1.4,1.4]){const r=new T.Mesh(new T.BoxGeometry(.05,1.6,.05),side);r.position.set(e,hh/2+.8,0);g.add(r)}g.position.copy(V3(x,y,z+Math.min(h-.52,2.62)));g.rotation.y=yaw(ux,uy);inn.add(g)}
 // 改札
 for(const [x,y,z,ux,uy,w,,th] of W.gates){const r=yaw(ux,uy);for(let o=-w/2+.5;o<=w/2-.3;o+=1.0){const X=x-uy*(o+.0),Y=y+ux*(o+.0);if(Math.abs(o)<.45)continue;add('gate',{x:X,y:Y,z,r,c:th=='metro'?'#2a63c7':'#59b947'})}
  for(const s of[-1,1])add('gate',{x:x-uy*.5*s,y:y+ux*.5*s,z,r,c:th=='metro'?'#2a63c7':'#59b947'});box(inn,[x,y,z+2.86],[w,.3,.22],r,flat(th=='metro'?'#17306b':'#3e8f3a'))}
 // 自動ドア
 for(const [x,y,z,ux,uy,w,h] of W.doors){const r=yaw(ux,uy),fr=flat('#4b2c1c'),gl=flat('#d9ecee',{transparent:true,opacity:.3,depthWrite:false});box(inn,[x,y,z+(2.45+h)/2],[w,.24,h-2.45],r,fr);for(const s of[-1,1]){box(inn,[x-uy*s*1.25,y+ux*s*1.25,z+1.22],[.1,.2,2.45],r,fr);box(inn,[x-uy*s*(w/2-.05),y+ux*s*(w/2-.05),z+1.22],[.1,.2,2.45],r,fr);box(inn,[x-uy*s*(1.25+w/2)/2,y+ux*s*(1.25+w/2)/2,z+1.22],[w/2-1.25,.05,2.4],r,gl)}}
 for(const [k,x,y,z,ux,uy] of W.extra)add(k,{x:x-uy*4.6,y:y+ux*4.6,z,r:yaw(ux,uy)+Math.PI/2});
 // 実在の目印
 for(const {s,k,t,o,x:X,t1} of MK){const z=s.a[2],r=yaw(...s.u);
  if(k=='skin'){const e=o*(s.w/2-.05),[a,b]=P(s,s.L*t,e),[c,d]=P(s,s.L*t1,e),l=s.L*(t1-t)/3;push('sk'+X,VC({map:front(X)}),quad([V3(a,b,z),V3(c,d,z),V3(c,d,z+s.h),V3(a,b,z+s.h)],[[0,0],[l,0],[l,1],[0,1]],[.8,.8,1,1]));continue}
  if(k=='rail'){const l=s.L*(t1-t);for(const h of[.5,.95]){const [a,b]=P(s,s.L*(t+t1)/2,o*(s.w/2-.7));box(inn,[a,b,z+h],[.06,l,.06],r,flat('#b9bec1'))}for(let q=s.L*t;q<s.L*t1;q+=2.4){const [a,b]=P(s,q,o*(s.w/2-.7));box(inn,[a,b,z+.48],[.05,.05,.95],r,flat('#b9bec1'))}for(let q=s.L*t+4;q<s.L*t1-3;q+=9){const [a,b]=P(s,q,o*(s.w/2-.75));box(inn,[a,b,z+s.h/2],[.9,.9,s.h],r,flat('#8f8c88'))}continue}
  if(k=='kfloor'){const [a,b]=P(s,s.L*t,o*1.7),m=new T.Mesh(new T.PlaneGeometry(.85,2.55),M({map:front(k)}));m.rotation.set(-Math.PI/2,0,r+Math.PI,'YXZ');m.rotation.set(-Math.PI/2,r,0,'YXZ');m.position.copy(V3(a,b,z+.02));inn.add(m);continue}
  if(k=='kpillar'){const [a,b]=P(s,s.L*t,o*2.9),m=new T.Mesh(new T.CylinderGeometry(.85,.85,s.h,36,1,true),M({map:front(k)}));m.rotation.y=r+Math.PI*.9;m.position.copy(V3(a,b,z+s.h/2));inn.add(m);for(const h of[.12,s.h-.16]){const q=new T.Mesh(new T.CylinderGeometry(.92,.92,.26,36),flat('#3a3836'));q.position.copy(V3(a,b,z+h));inn.add(q)}continue}
  const F=FS[k],wd=Math.min(F[0],s.L*.8),hh=F[1]*wd/F[0],n=[s.u[1]*o,-s.u[0]*o];
  if(k=='stained'){const q=[t,t+.5].map(v=>[...P(s,s.L*v,o*(s.w/2-.05)),z+(s.b[2]-z)*v]);push('st',VC({map:front(k)}),quad([V3(q[0][0],q[0][1],q[0][2]+.9),V3(q[1][0],q[1][1],q[1][2]+.9),V3(q[1][0],q[1][1],q[1][2]+2.8),V3(q[0][0],q[0][1],q[0][2]+2.8)],[[0,0],[1,0],[1,1],[0,1]]));continue}
  const wall=k=='board'||k=='kwall'||k=='mural',y=wall?(k=='mural'?2.15:1.65):hh/2,dep=k=='mural'||k=='board'?.12:k=='kwall'?0:.45,[a,b]=P(s,s.L*t,o*(s.w/2-.06-dep));
  const m=new T.Mesh(new T.PlaneGeometry(wd,hh),M({map:front(k),transparent:k=='kwall',depthWrite:k!='kwall'}));m.position.copy(V3(a,b,z+y));m.rotation.y=Math.atan2(n[0],-n[1]);inn.add(m);
  if(dep){const [c,d]=P(s,s.L*t,o*(s.w/2-.06-dep/2+.02));box(inn,[c,d,z+y],[dep-.01,wd+.12,hh+.12],r,flat(k=='board'||k=='mural'?'#141313':k=='starbucks'?'#1c1a19':'#6b5a48'))}
  if(!wall&&s.h-hh>.1){const [c,d]=P(s,s.L*t,o*(s.w/2-.06-dep/2));box(inn,[c,d,z+(hh+s.h)/2+.03],[dep,wd+.1,s.h-hh-.05],r,flat('#d9d4ca'))}}
 // 会場の入口（仲通り側）：灯りのついた扉・ひさし・館名・赤いマット。前の木はどける
 {const k=seg.findIndex((s,i)=>i&&!isOut(s)&&s.th=='kaikan'&&isOut(seg[i-1]));if(k>0){const s=seg[k-1];let d=0;for(;d<s.L+12;d+=.1){const [a,b]=P(s,d,0);if(inB(a,b,0))break}
  const r=yaw(...s.u),ry=r+Math.PI,at_=(t,o,z)=>{const [x,y]=P(s,t,o);return V3(x,y,z)},bz=flat('#3a2a1e'),W=5.6;
  const door=tex(1024,560,(g,w,h)=>{const k=g.createLinearGradient(0,0,0,h);k.addColorStop(0,'#fff1d2');k.addColorStop(.6,'#e7b878');k.addColorStop(1,'#8f2a2c');g.fillStyle=k;g.fillRect(0,0,w,h);g.fillStyle='#6a3a22';for(const x of[.04,.24,.66,.86])g.fillRect(x*w,h*.16,w*.10,h*.60);g.fillStyle='#fffaf0';for(let i=0;i<3;i++){g.beginPath();g.ellipse(w/2,h*(.14+i*.075),w*(.13-i*.03),h*(.040-i*.008),0,0,7);g.fill()}g.fillStyle='#c79a4a';g.fillRect(w*.41,h*.42,w*.18,h*.34);g.fillStyle='#a37a34';g.fillRect(w*.497,h*.42,3,h*.34);g.fillStyle='#a8262c';g.beginPath();g.moveTo(w*.40,h*.76);g.lineTo(w*.60,h*.76);g.lineTo(w*.82,h);g.lineTo(w*.18,h);g.fill();if(IMG.lobby)g.drawImage(IMG.lobby,0,0,w,h);g.fillStyle='#2c1f17';for(const x of[0,.245,.4965,.748,.988])g.fillRect(x*w,0,w*.012,h);g.fillRect(0,0,w,h*.02);g.fillRect(0,h*.965,w,h*.035);g.fillStyle='#d8b36a';for(const x of[.478,.515])g.fillRect(x*w,h*.42,w*.007,h*.32);const q=g.createLinearGradient(0,0,w,h);q.addColorStop(.2,'#fff0');q.addColorStop(.32,'#ffffff2a');q.addColorStop(.42,'#fff0');g.fillStyle=q;g.fillRect(0,0,w,h)});
  const m=new T.Mesh(new T.PlaneGeometry(W,3.05),M({map:door,side:T.DoubleSide}));m.position.copy(at_(d-1.12,0,1.55));m.rotation.y=r;out.add(m);
  for(const o of[-W/2-.2,W/2+.2])box(out,[...P(s,d-1.05,o),1.75],[.4,.5,3.5],r,bz);box(out,[...P(s,d-1.6,0),3.42],[W+1.2,2.1,.5],r,bz);
  const n=new T.Mesh(new T.PlaneGeometry(W+1,.46),M({map:tex(1400,100,(g,w,h)=>{g.fillStyle='#3a2a1e';g.fillRect(0,0,w,h);T_(g,'東京會舘',w*.36,h*.53,'700 82px "Shippori Mincho B1",serif','#f3d9a0','center');T_(g,'TOKYO KAIKAN',w*.66,h*.55,'600 50px "Shippori Mincho B1",serif','#f3d9a0','center')})}));n.position.copy(at_(d-2.665,0,3.42));n.rotation.y=r;out.add(n);
  box(out,[...P(s,d-2.9,0),.012],[3,3.4,.02],r,flat('#8e1f27'));for(const o of[-W/2-1.1,W/2+1.1])box(out,[...P(s,d-1.6,o),.3],[.8,.8,.6],r,flat('#8a8378'));
  out.ent=at_(d-2.7,0,4.35);out.entD=s.d+d;const [ex,ey]=P(s,d,0);for(const k of['tree','lamp','bench'])if(addO[k])addO[k]=addO[k].filter(q=>Math.hypot(q.x-ex,q.y-ey)>11)}}
 for(const [t,x,y,bg,fg,w] of STREET){let B=null;for(const s of seg){if(s.k!='out')continue;const q=(x-s.a[0])*s.u[0]+(y-s.a[1])*s.u[1];if(q<w/2||q>s.L-w/2)continue;const v=-(x-s.a[0])*s.u[1]+(y-s.a[1])*s.u[0];if(Math.abs(v)>32||B&&Math.abs(v)>Math.abs(B.v))continue;B={s,q,v}}if(!B)continue;const {s,q}=B,o=Math.sign(B.v);let d=2;for(;d<34;d+=.25){const [a,b]=P(s,q,o*d);if(inB(a,b,0))break}if(d>=34)continue;let ok=1;for(const e of[-w/2,w/2]){const [a,b]=P(s,q+e,o*(d-.6));if(inB(a,b,0))ok=0}const [a,b]=P(s,q,o*(d-(ok?.35:.9))),n=[s.u[1]*o,-s.u[0]*o],ry=Math.atan2(n[0],-n[1]);
  const m=new T.Mesh(new T.PlaneGeometry(w,w*.17),M({map:tex(1024,174,(g,W,H)=>{g.fillStyle=bg;g.fillRect(0,0,W,H);T_(g,t,W/2,H*.53,`700 104px "Shippori Mincho B1",serif`,fg,'center',W-60)})}));m.position.copy(V3(a,b,3.35));m.rotation.y=ry;out.add(m);const [c,e]=P(s,q,o*(d-(ok?.35:.9)+.16));box(out,[c,e,3.35],[.3,w+.08,w*.17+.08],yaw(...s.u),flat(bg));
  const g=new T.Mesh(new T.PlaneGeometry(w,2.6),M({map:winT()}));g.position.copy(V3(a,b,1.32));g.rotation.y=ry;out.add(g)}
 // ロビーの奥
 {const s=seg[seg.length-1],r=yaw(...s.u);let [x,y]=P(s,s.L+8.6,0);add('lift',{x,y,z:0,r});for(let t=s.L-1;t>3;t-=8){[x,y]=P(s,t,0);const c=(R,h,z,m)=>{const q=new T.Mesh(new T.CylinderGeometry(R,R,h,40),m);q.position.copy(V3(x,y,z));inn.add(q)};c(1.5,.42,s.h-.25,flat('#17120f'));c(1.42,.04,s.h-.47,M({map:Tc.ring||(Tc.ring=tex(256,256,(g,w)=>{g.fillStyle='#fff3da';g.fillRect(0,0,w,w);g.fillStyle='#4a3524';for(let r=30;r<120;r+=22)for(let a=0;a<6.28;a+=14/r){g.beginPath();g.arc(128+r*Math.cos(a),128+r*Math.sin(a),4,0,7);g.fill()}}))}))}for(const o of[-3.4,3.4]){[x,y]=P(s,s.L+6.4,o);add('flower',{x,y,z:0,r:0})}}
 for(const k in A)inn.add(inst(k,A[k]));
 // 車
 for(const [w,p] of GEO.roads){if(w<11)continue;for(let i=1;i<p.length;i++){const L=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);for(let t=8;t<L-6;t+=16+rnd()*30){const u=[(p[i][0]-p[i-1][0])/L,(p[i][1]-p[i-1][1])/L],o=w>=15?-2.2:0,x=p[i-1][0]+u[0]*t-u[1]*o,y=p[i-1][1]+u[1]*t+u[0]*o;if(near(x,y,0)<9||near(x,y,0)>130||inB(x,y))continue;const tx_=rnd()<.42;ado(tx_?'taxi':'car',{x,y,z:-.05,r:yaw(...u),c:tx_?'#1c2440':['#ecebe7','#1a1b1e','#8d9296','#3a3f46','#d9d8d4','#5a1c20'][(rnd()*6)|0]})}}}
 if(addO.tree){const g=new T.PlaneGeometry(2,2);g.rotateX(-Math.PI/2);const m=new T.InstancedMesh(g,L.mat({map:TREE.t,color:'#000',transparent:true,depthWrite:false,opacity:.62}),addO.tree.length),X=new T.Matrix4,q=new T.Quaternion;let n=0;for(const o of addO.tree)for(let i=0;i<1;i++){const a=o.r,e=0;q.setFromAxisAngle(YA,a);X.compose(V3(o.x+1.2*o.s+Math.cos(a)*e,o.y+3.8*o.s+Math.sin(a)*e,.035+i*.004),q,new T.Vector3(3.7,1,3.9).multiplyScalar(o.s));m.setMatrixAt(n++,X)}m.keep=1;m.frustumCulled=false;m.renderOrder=1;out.add(m)}
 {const sh=[];for(const k in addO)for(const o of addO[k]){if(k=='tree'){sh.push([o.x,o.y,.6]);continue}const r=k=='tree'?3:k=='car'||k=='taxi'?1.7:k=='lamp'?.3:.45;sh.push([o.x,o.y,r])}if(sh.length){const g=new T.PlaneGeometry(2,2);g.rotateX(-Math.PI/2);const t=tex(64,64,(c)=>{const q=c.createRadialGradient(32,32,2,32,32,31);q.addColorStop(0,'rgba(30,25,30,.42)');q.addColorStop(1,'rgba(30,25,30,0)');c.fillStyle=q;c.fillRect(0,0,64,64)});const m=new T.InstancedMesh(g,M({map:t,transparent:true,depthWrite:false}),sh.length),X=new T.Matrix4;sh.forEach(([x,y,r],i)=>{X.makeScale(r,1,r);X.setPosition(V3(x,y,.02));m.setMatrixAt(i,X)});m.frustumCulled=false;out.add(m)}}
 for(const k in addO)out.add(k=='tree'?trees(addO[k]):inst(k,addO[k]));
 for(const k in Q)inn.add(meshOf(Q[k].q,Q[k].m));
 if(out.ent)for(let i=FK.length;i--;)if(FK[i].out&&!FK[i].v&&Math.hypot(FK[i].x-out.ent.x,FK[i].y+out.ent.z)<6.5)FK.splice(i,1);
 roomy(FK,{seg,W,MK,near,P,A,addO});
 return{inn,out,seg,A,addO,FK,MK}}

/* ===== 焼き込んだ光で通路を描く ===== */
const texName=b=>{const N=new Map;for(const k in TH)for(const p of['f','w','cm'])if(TH[k][p])N.set(TH[k][p],p+':'+k);for(const k in Tc)N.set(Tc[k],'t:'+k);POST.forEach((t,i)=>N.set(t,'p:'+i));let n=0;for(const g of[b.inn,b.out])g.traverse(m=>{if(m.isMesh)for(const q of[].concat(m.material))if(q.map&&q.isMeshBasicMaterial&&!N.has(q.map))N.set(q.map,'i:x'+n++)});return N};
const EMI=k=>k[0]=='i'?.8:k[0]=='p'?.3:k=='t:ring'?2.2:['t:banana','t:newdays','t:starbucks','t:seijo','t:mondo','t:win','t:ev'].includes(k)?.75:['t:board','t:stained'].includes(k)?.95:0;
const mcache=new Map;
const relight=(root,N)=>{const seen=new Map,cv=q=>{if(!q.isMeshBasicMaterial)return q;const nm=q.map&&N.get(q.map),k=(q.map?q.map.uuid:'')+q.color.getHexString()+q.opacity+q.transparent;if(!seen.has(k))seen.set(k,L.mat({map:q.map,color:'#'+q.color.getHexString(),opacity:q.opacity,transparent:q.transparent,depthWrite:q.depthWrite,emi:nm?EMI(nm):0,gloss:q.opacity<.9?.8:.12}));return seen.get(k)};
 root.traverse(m=>{if(!m.isMesh||m.keep||m.material===propMat||Object.values(carM).includes(m.material))return;const q=m.material;if(q.vertexColors&&q.transparent&&!q.map&&q.opacity==1)return;if(q.map&&q.transparent&&m.isInstancedMesh)return;m.material=Array.isArray(q)?q.map(cv):cv(q)})};
const nearP=(l,x,y,z)=>{let b=null,m=1e9;for(const p of l){const q=(p[0]-x)**2+(p[2]-z)**2+4*(p[1]-y)**2;if(q<m){m=q;b=p}}return b};
const probe=(P,E)=>{for(const m of P)if(m.L){const a=m.geometry.attributes.iE;m.L.forEach((o,i)=>{const e=nearP(E,o.x,o.z,-o.y);a.setXYZ(i,e[3]+.1,e[4]+.1,e[5]+.1)});a.needsUpdate=true}};
async function bake(c,id){const t=await Promise.all([fetch(`bake/${id}.json`).then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>b64(j.b,Uint8Array).buffer),new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=no;i.src=`bake/${id}.webp`})]);if(cur!==c)return;
 const [b,im]=t,n=new DataView(b).getUint32(0,true),H=JSON.parse(new TextDecoder().decode(new Uint8Array(b,4,n)));let o=4+n;const nx=(A,k)=>{const a=new A(b,o,k);o+=a.byteLength;return a};
 const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(nx(Float32Array,H.nv*3),3));g.setAttribute('uv',new T.BufferAttribute(nx(Float32Array,H.nv*2),2));g.setAttribute('lmu',new T.BufferAttribute(nx(Uint16Array,H.nv*2),2,true));g.setAttribute('vcol4',new T.BufferAttribute(nx(Uint8Array,H.nv*4),4,true));g.setAttribute('vcol',new T.BufferAttribute(new Float32Array(H.nv*3),3));{const q=g.attributes.vcol4.array,v=g.attributes.vcol.array;for(let i=0;i<H.nv;i++)for(let j=0;j<3;j++)v[i*3+j]=q[i*4+j]/255;g.deleteAttribute('vcol4')}g.setIndex(new T.BufferAttribute(nx(Uint32Array,H.ni),1));
 const lm=L.tx(im,{generateMipmaps:false,minFilter:T.LinearFilter,flipY:true}),by=new Map([...c.names].map(([t,k])=>[k,t])),ms=[];
 H.g.forEach((q,i)=>{g.addGroup(q.s,q.n,i);const k=q.map||'',T0=by.get(k);if(k&&!T0)console.warn('no texture',k);if(k=='t:brick'&&T0){T0.wrapS=T0.wrapT=T.RepeatWrapping}
  ms.push(L.mat({USE_LM:1,VCOL:1,FLOOR:k[0]=='f'&&k!='f:kaikan',map:T0,lm,rep:k=='t:brick'?[2.2,2.1]:0,opacity:q.tr||1,transparent:!!(q.tr||q.alpha),depthWrite:!(q.tr||q.alpha),emi:q.light?1.7:k?EMI(k):0,gloss:k[0]=='f'?(k=='f:plat'?.3:.9):q.tr?.8:k[0]=='w'?.2:k[0]=='c'?.04:k?.25:.3,po:k=='t:kfloor'||k=='t:kwall'?2:0}))});
 const m=new T.Mesh(g,ms);m.frustumCulled=false;m.baked=1;const keep=c.inn.children.filter(x=>x.L||x.isInstancedMesh&&x.material===propMat);for(const x of[...c.inn.children])if(!keep.includes(x)){c.inn.remove(x);x.traverse(y=>y.geometry&&y.geometry.dispose())}
 c.inn.add(m);c.lm=lm;c.E=H.lp;probe(keep,H.lp);for(const f of c.FK)f.e=null}
// 床の映り込み
const RT=new T.WebGLRenderTarget(256,256,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter}),mc=new T.PerspectiveCamera;L.U.refl.value=RT.texture;
let FOLK=null,mirror=true;
// 日なたでは絞り、日かげでは明るく見せる
const lit=(()=>{const c=document.createElement('canvas');c.width=256;c.height=128;const g=c.getContext('2d',{willReadFrequently:true});if(IMG.shade)g.drawImage(IMG.shade,0,0,256,128);const D=g.getImageData(0,0,128,128).data;return(x,z)=>{const i=Math.max(0,Math.min(127,(x+600)/1200*128|0)),j=Math.max(0,Math.min(127,(z+600)/1200*128|0));return 1-Math.min(1,D[(j*128*4)+i*4]/90)}})();
const reflect=(y,k)=>{const w=Math.round(pw*.42),h=Math.round(ph*.42);if(RT.width!=w||RT.height!=h)RT.setSize(w,h);mc.position.copy(cam.position);mc.position.y=2*y-cam.position.y;mc.rotation.set(-cam.rotation.x,cam.rotation.y,0,'YXZ');mc.updateMatrixWorld();mc.projectionMatrix.copy(cam.projectionMatrix);mc.projectionMatrix.elements[9]*=-1;mc.projectionMatrixInverse.copy(mc.projectionMatrix).invert();
 L.U.clipY.value=y+.03;L.U.rP.value.set(0,y,0,0);const tv=cur.tags.visible;cur.tags.visible=false;chev.forEach(m=>m.visible=false);L.U.refl.value=L.blank;R.setRenderTarget(RT);const f=mc.updateProjectionMatrix;mc.updateProjectionMatrix=()=>{};R.render(scene,mc);mc.updateProjectionMatrix=f;R.setRenderTarget(null);cur.tags.visible=tv;L.U.refl.value=RT.texture;chev.forEach(m=>m.visible=true);L.U.clipY.value=-1e5;L.U.rP.value.set(1,y,0,0)};

/* ===== エレベーターのかご（動く部分） ===== */
const evSign=()=>Tc.ev||(Tc.ev=tex(1050,210,(g,w,h)=>{g.fillStyle='#14507f';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.fillRect(36,30,150,150);g.fillStyle='#14507f';for(const [x,d] of[[74,1],[148,-1]]){g.beginPath();g.moveTo(x-24,105+d*18);g.lineTo(x+24,105+d*18);g.lineTo(x,105-d*34);g.fill()}T_(g,'エレベーター',222,86,`900 100px ${FONT}`,'#fff','left');T_(g,'Elevator',226,168,`700 48px ${FONT}`,'#fff','left')}));
const sm=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)};
const evZ=(s,t)=>s.a[2]+(s.b[2]-s.a[2])*sm(.38,.64,t/s.L);
const cabs=seg=>{const G=new T.Group;for(const s of seg)if(s.ev){const q=s.ev,g=new T.Group,R_=.98,H=2.32,f=(c,o)=>new T.MeshBasicMaterial({color:c,...o});g.S=s;
  const pl=(w,h,m,x,y,z,ry,rx=0)=>{const a=new T.Mesh(new T.PlaneGeometry(w,h),m);a.rotation.set(rx,ry,0,'YXZ');a.position.set(x,y,z);g.add(a);return a};
  const wallT=tex(64,256,(c,w,h)=>{const k=c.createLinearGradient(0,0,0,h);k.addColorStop(0,'#d9dcda');k.addColorStop(.55,'#b9bebd');k.addColorStop(1,'#83898a');c.fillStyle=k;c.fillRect(0,0,w,h);c.globalAlpha=.05;for(let i=0;i<64;i+=2){c.fillStyle=i%4?'#000':'#fff';c.fillRect(i,0,1,h)}}),wm=f('#fff',{map:wallT});
  pl(R_*2,R_*2,f('#77736b'),0,.005,0,0,-Math.PI/2);pl(R_*2,R_*2,f('#e9eae6'),0,H,0,0,Math.PI/2);for(const x of[-.5,.5])pl(.34,1.5,f('#fffdf4'),x,H-.01,0,0,Math.PI/2);
  // かごの向き：-z が進む向き(u)。扉は 入った側(+z)と、降りる側
  const x=q.u[0]*q.v[1]-q.u[1]*q.v[0],y=q.u[0]*q.v[0]+q.u[1]*q.v[1],ex=Math.abs(x)>.5?(x>0?'l':'r'):y>0?'f':'b',dirs={f:0,l:Math.PI/2,b:Math.PI,r:-Math.PI/2};g.doors=[];
  for(const k in dirs){const S=new T.Group;S.rotation.y=dirs[k];g.add(S);const ad=(w,h,m,x,y,z)=>{const a=new T.Mesh(new T.PlaneGeometry(w,h),m);a.position.set(x,y,-R_+z);S.add(a);return a},open=k=='b'||k==ex;
   if(!open){ad(R_*2,H,wm,0,H/2,0);ad(1.9,.05,f('#8b9193'),0,.9,.06);ad(1.9,.05,f('#eef0ef'),0,.94,.065);ad(R_*2,.12,f('#5d6263'),0,.06,.01);continue}
   for(const o of[-1,1]){ad(.43,H,wm,o*.765,H/2,0);ad(.43,.12,f('#5d6263'),o*.765,.06,.01)}ad(1.1,H-2.08,wm,0,(2.08+H)/2,0);
   ad(.24,.72,f('#2f3436'),.78,1.18,.015);for(let i=0;i<4;i++)ad(.06,.06,f(i==2?'#ffc24a':'#e8ebea'),.78,.98+i*.13,.02);
   const ps=[-1,1].map(o=>{const p=new T.Group;p.o=o;p.position.z=-R_-.025;const a=new T.Mesh(new T.PlaneGeometry(.62,2.1),new T.MeshBasicMaterial({map:wallT,side:T.DoubleSide,color:'#e6e9ea'}));a.position.y=1.05;p.add(a);const wt=tex(32,256,(c,w,h)=>{const k=c.createLinearGradient(0,0,0,h);k.addColorStop(0,'#14181b');k.addColorStop(.42,'#232a2e');k.addColorStop(.5,'#c9d6dc');k.addColorStop(.58,'#232a2e');k.addColorStop(1,'#14181b');c.fillStyle=k;c.fillRect(0,0,w,h)});wt.wrapS=wt.wrapT=T.RepeatWrapping;const b=new T.Mesh(new T.PlaneGeometry(.17,.95),new T.MeshBasicMaterial({map:wt}));b.position.set(-o*.05,1.45,.006);p.add(b);p.win=wt;const e=new T.Mesh(new T.PlaneGeometry(.012,2.1),f('#4d5356'));e.position.set(-o*.3,1.05,.008);p.add(e);S.add(p);return p});g.doors.push({k,ps,both:k=='b'&&ex=='b'});
   if(k==ex){g.pan=q.fl.map((n,i)=>{const t=tex(512,120,(c,w,h)=>{c.fillStyle='#101314';c.fillRect(0,0,w,h);const up=s.b[2]>s.a[2]?1:-1;c.fillStyle='#ffb02e';if(!i){c.beginPath();c.moveTo(34,60+up*22);c.lineTo(86,60+up*22);c.lineTo(60,60-up*26);c.fill()}T_(c,i?n:n+' → '+q.fl[1],i?256:288,62,`900 ${i||n.length+q.fl[1].length<6?60:44}px ${FONT}`,'#ffb02e')});return ad(.95,.2,f('#fff',{map:t}),0,2.2,.02)})}}
  g.rotation.y=yaw(...q.u);G.add(g)}
 return G};
const ride=d=>{for(const g of cur.cab.children){const s=g.S,t=(d-s.d)/s.L;g.visible=d>s.d-60&&d<s.d+s.L+4;if(!g.visible)continue;const z=evZ(s,t*s.L);g.position.copy(V3(s.ev.c[0],s.ev.c[1],z));const e=sm(-5/s.L,-2.6/s.L,t)*(1-sm(.28,.37,t)),x=sm(.65,.73,t);g.pan[0].visible=t<.64;g.pan[1].visible=t>=.64;
  for(const D of g.doors){const o=D.both?Math.max(e,x):D.k=='b'?e:x;for(const p of D.ps){p.position.x=p.o*(.308+.55*o);p.win.offset.y=z*.28}}}};
/* ===== 道のり上の位置 ===== */
let cur=null; // {W,seg,len,inn,out,line}
const rad=(i)=>{const s=cur.seg;return i<1||i>=s.length||s[i].ev||s[i-1].ev?0:Math.min(s[i-1].k=='room'||s[i-1].k=='plat'?2.2:3,s[i-1].L/2.2,s[i].L/2.2)};
function at(d){const S=cur.seg;d=Math.max(0,Math.min(cur.len,d));let i=0;while(i<S.length-1&&d>=S[i+1].d)i++;const s=S[i],t=d-s.d;
 if(s.ev){const q=t/s.L,c=s.ev.c,k=q<.3?q/.3:q>.72?(1-q)/.28:1,e=q<.5?s.a:s.b,z=evZ(s,t);return V3(e[0]+(c[0]-e[0])*Math.min(1,Math.max(0,k)),e[1]+(c[1]-e[1])*Math.min(1,Math.max(0,k)),z)}
 const L=(q,t)=>{const k=t/q.L;return V3(q.a[0]+(q.b[0]-q.a[0])*k,q.a[1]+(q.b[1]-q.a[1])*k,q.a[2]+(q.b[2]-q.a[2])*k)};
 const bez=(p,q,r,f)=>{const A=L(p,p.L-r),B=L(q,r),N=V3(...q.a);return A.multiplyScalar((1-f)*(1-f)).add(N.multiplyScalar(2*f*(1-f))).add(B.multiplyScalar(f*f))};
 const r0=rad(i),r1=rad(i+1);if(r0&&t<r0)return bez(S[i-1],s,r0,.5+t/r0/2);if(r1&&s.L-t<r1)return bez(s,S[i+1],r1,.5-(s.L-t)/r1/2);return L(s,t)}
const legAt=d=>{const S=cur.seg;let i=0;while(i<S.length-1&&d>=S[i+1].d)i++;return S[i]};
const evBetween=(a,b)=>cur.seg.some(s=>s.ev&&s.d>a&&s.d<b);
const isOut=s=>s.k=='out'||s.k=='x';
// 床の矢印
const chev=(()=>{const s=new T.Shape([[0,.62],[.62,-.12],[.62,-.46],[0,.24],[-.62,-.46],[-.62,-.12]].map(p=>new T.Vector2(...p))),g=new T.ShapeGeometry(s);g.rotateX(-Math.PI/2);const N=12,a=new T.InstancedMesh(g,flat('#ffffff',{transparent:true,opacity:.95,depthWrite:false}),N),b=new T.InstancedMesh(g,flat('#12b39a',{depthWrite:false,transparent:true}),N);for(const m of[a,b]){m.frustumCulled=false;scene.add(m)}a.renderOrder=3;b.renderOrder=4;a.N=N;return[a,b]})();
// 曲がり角の大きな矢印
const turnB=['左','右'].map((t,k)=>{const m=new T.Mesh(new T.PlaneGeometry(2.6,.88),flat('#fff',{map:tex(1024,346,(g,w,h)=>{const rr=(x,y,W,H,R_,c)=>{g.fillStyle=c;g.beginPath();g.moveTo(x+R_,y);g.arcTo(x+W,y,x+W,y+H,R_);g.arcTo(x+W,y+H,x,y+H,R_);g.arcTo(x,y+H,x,y,R_);g.arcTo(x,y,x+W,y,R_);g.fill()};rr(4,4,w-8,h-8,60,'#fff');rr(22,22,w-44,h-44,46,'#0a8a75');g.strokeStyle='#fff';g.lineWidth=40;g.lineJoin='miter';for(let i=0;i<3;i++){const x=(k?w-250:250)+(k?1:-1)*(i-1)*88,q=k?1:-1;g.beginPath();g.moveTo(x-q*36,96);g.lineTo(x+q*36,h/2);g.lineTo(x-q*36,h-96);g.stroke()}T_(g,'ここを',k?w*.27:w*.73,112,`700 64px ${FONT}`,'#fff');T_(g,t+'へ',k?w*.27:w*.73,216,`900 128px ${FONT}`,'#fff')}),transparent:true}));m.visible=false;m.renderOrder=5;scene.add(m);return m});
const turns=c=>{const S=c.seg,o=[];for(let i=1;i<S.length;i++){if(S[i].ev||S[i-1].ev||i>1&&S[i-2].ev&&S[i-1].L<4)continue;const a=S[i-1].u,b=S[i].u,x=a[0]*b[1]-a[1]*b[0],y=a[0]*b[0]+a[1]*b[1];if(Math.abs(Math.atan2(x,y))<.55)continue;const e=S[i],f=isOut(e)?2.6:Math.max(.6,e.w/2-.32);o.push({d:e.d,k:x>0?0:1,p:V3(e.a[0]+a[0]*f,e.a[1]+a[1]*f,e.a[2]+(isOut(e)?1.35:1.5)),r:yaw(a[0],a[1])})}return o};
// 目印の名札
const NAME={banana:'東京ばな奈',newdays:'NewDays',starbucks:'スターバックス',seijo:'成城石井',stained:'ステンドグラス',board:'案内板に「東京會舘」',mondo:'しまね料理 主水',kwall:'TOKYO KAIKAN の文字',mural:'大きな壁画',brick:'赤れんがの壁'};
const tag=(t,p)=>{const x=tex(768,176,(g,w,h)=>{let f=66;do g.font=`900 ${f}px ${FONT}`;while(g.measureText(t).width>w-230&&(f-=3)>30);const W=g.measureText(t).width+196,x=(w-W)/2;g.fillStyle='#2b0d14';g.beginPath();g.moveTo(x+30,12);g.arcTo(x+W,12,x+W,136,30);g.arcTo(x+W,136,x,136,30);g.arcTo(x,136,x,12,30);g.arcTo(x,12,x+W,12,30);g.fill();g.beginPath();g.moveTo(w/2-18,134);g.lineTo(w/2+18,134);g.lineTo(w/2,170);g.fill();g.fillStyle='#ffd21f';g.beginPath();g.arc(x+74,74,48,0,7);g.fill();T_(g,'目印',x+74,76,`900 40px ${FONT}`,'#2b0d14');g.font=`900 ${f}px ${FONT}`;T_(g,t,x+140+(W-168)/2,78,`900 ${f}px ${FONT}`,'#fff')});
 const m=new T.Sprite(new T.SpriteMaterial({map:x,transparent:true,depthWrite:false,depthTest:false}));m.scale.set(2.5,.573,1);m.center.set(.5,0);m.position.copy(p);m.renderOrder=6;return m};
const tags=(c,line)=>{const G=new T.Group;for(const m of c.MK){const t=NAME[m.k=='skin'?m.x:m.k];if(!t)continue;const s=m.s,q=m.k=='skin'?Math.min(s.L*m.t+9,s.L*.5):s.L*m.t+(m.k=='stained'?s.L*.25:0),o=m.o*(s.w/2-.75),z=s.a[2]+(s.b[2]-s.a[2])*q/s.L;const g=tag(t,V3(s.a[0]+s.u[0]*q-s.u[1]*o,s.a[1]+s.u[1]*q+s.u[0]*o,z+(m.k=='board'?1.95:m.k=='kwall'?2.0:['seijo','newdays','starbucks','banana','mondo'].includes(m.k)?Math.max(2.35,Math.min(FS[m.k][1]+.12,s.h-.45)):Math.min(2.25,s.h-.75))));g.D=s.d+q;g.S=s;G.add(g)}
 if(c.out.ent){const g=tag('会場の入口',c.out.ent);g.scale.multiplyScalar(1.7);g.D=c.out.entD;g.S={d:c.out.entD-60};g.far=48;G.add(g)}
 for(const [t,x,y] of STREET.slice(0,2)){let b=null;for(const s of c.seg)if(s.k=='out'){const q=(x-s.a[0])*s.u[0]+(y-s.a[1])*s.u[1],v=-(x-s.a[0])*s.u[1]+(y-s.a[1])*s.u[0];if(q>4&&q<s.L&&Math.abs(v)<32&&(!b||Math.abs(v)<Math.abs(b.v)))b={s,q,v}}if(!b)continue;const {s,q,v}=b,o=Math.sign(v)*Math.min(Math.abs(v),s.w/2+3);const g=tag(t,V3(s.a[0]+s.u[0]*q-s.u[1]*o,s.a[1]+s.u[1]*q+s.u[0]*o,3.9));g.scale.multiplyScalar(1.9);g.D=s.d+q;g.S=s;g.far=60;G.add(g)}return G};
let time=0;
const guide=d=>{for(const m of turnB)m.visible=false;const t=cur.turns.find(t=>t.d>d-1.2&&t.d<d+42);if(t){const m=turnB[t.k];m.visible=true;m.position.copy(t.p);m.rotation.y=t.r;m.material.opacity=Math.min(1,(42-(t.d-d))/6,Math.max(0,(t.d-d+1.2)/1.4));const q=1+(still?0:.035*Math.sin(time*5));m.scale.set(q,q,1)}
 for(const g of cur.tags.children){const q=g.D-d,f=g.far||27;g.material.opacity=Math.max(0,Math.min(1,(f-q)/4,(q-3.6)/1.4,(d-g.S.d+5)/3));g.visible=g.material.opacity>0}};
function arrows(d){const X=new T.Matrix4,q=new T.Quaternion,sp=2.9,ph=still?0:(time*1.3)%sp,base=Math.ceil((d+1.6-ph)/sp)*sp+ph,B=new T.Matrix4;
 for(let i=0;i<chev[0].N;i++){const e=base+i*sp,eg=legAt(e),p=at(e),f=at(Math.min(cur.len,e+.4)),dir=f.clone().sub(p);let s=e>cur.len-1.5?0:Math.min(1,(e-d-1)/1.5)*Math.min(1,(d+36-e)/8);if(eg.ev||evBetween(d,e))s=0;s=Math.max(.0001,s);if(dir.lengthSq()<1e-6)dir.set(0,0,-1);dir.normalize();
  const z=dir.clone().negate(),x=new T.Vector3().crossVectors(YA,z).normalize(),y=new T.Vector3().crossVectors(z,x);B.makeBasis(x,y,z);q.setFromRotationMatrix(B);const lift=.05+(Math.abs(dir.y)>.1?.14:0);
  X.compose(p.clone().addScaledVector(y,lift),q,new T.Vector3(1,1,1).multiplyScalar(s*1.12));chev[0].setMatrixAt(i,X);X.compose(p.clone().addScaledVector(y,lift+.006),q,new T.Vector3(1,1,1).multiplyScalar(s*.9));chev[1].setMatrixAt(i,X)}
 chev.forEach(m=>m.instanceMatrix.needsUpdate=true)}

/* ===== 全体図 ===== */
const ov=new T.Group;scene.add(ov);let ovCam={a:-.55,e:.72,r:620,t:new T.Vector3(0,0,20)},ovDot;
const pin=(txt,c,x,y,z,s=1)=>{const t=tex(512,128,(g,w,h)=>{let f=58;do g.font=`900 ${f}px ${FONT}`;while(g.measureText(txt).width>w-60&&(f-=3)>20);const W=g.measureText(txt).width+52;g.fillStyle=c;g.beginPath();g.moveTo((w-W)/2+18,8);g.arcTo((w+W)/2,8,(w+W)/2,100,18);g.arcTo((w+W)/2,100,(w-W)/2,100,18);g.arcTo((w-W)/2,100,(w-W)/2,8,18);g.arcTo((w-W)/2,8,(w+W)/2,8,18);g.fill();g.beginPath();g.moveTo(w/2-14,98);g.lineTo(w/2+14,98);g.lineTo(w/2,126);g.fill();g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.fillText(txt,w/2,56)});
 const m=new T.Sprite(new T.SpriteMaterial({map:t,depthTest:false,sizeAttenuation:false,fog:false}));const q=Math.min(1,innerWidth/innerHeight*1.25);m.scale.set(.30*s*q,.075*s*q,1);m.center.set(.5,0);m.position.copy(V3(x,y,z));m.renderOrder=20;return m};
const tube=(pts,c,r,o=1)=>{const cv=new T.CurvePath;for(let i=1;i<pts.length;i++)if(pts[i].distanceTo(pts[i-1])>.05)cv.add(new T.LineCurve3(pts[i-1],pts[i]));const m=new T.Mesh(new T.TubeGeometry(cv,Math.min(900,pts.length*3),r,6),flat(c,{depthTest:false,transparent:true,opacity:o}));m.renderOrder=10;return m};
function drawOv(){ov.clear();const ks=cur?[[cur.W,'#d3143f',3.2]]:[['tokaido','#1d4f9c'],['jr','#6fae32'],['chuo','#f15a22'],['hibiya','#9caeb7'],['mita','#0079c2'],['yokosuka','#0a5fa8'],['marunouchi','#e0262e'],['keiyo','#c9252f'],['chiyoda','#00a35b']].map(([k,c])=>[WALK[k].u,c,2.4]);
 for(const [W,c,r] of ks){const p=W.path.map(q=>V3(q[0],q[1],Math.max(1.5,q[2]*1+1.5)));ov.add(tube(p,'#fff',r+1.5));const m=tube(p,c,r);m.renderOrder=11;ov.add(m)}
 ov.add(pin('東京會舘','#8f1230',-240,-160,60,1.15),pin('東京駅','#5b2a20',190,220,45),pin('KITTE','#4a4f55',75,65,50,.8),pin('丸の内仲通り','#4d6b33',-110,40,10,.85));
 if(cur){ovDot=new T.Mesh(new T.SphereGeometry(8,16,12),flat('#ffd21f',{depthTest:false}));ovDot.renderOrder=15;ov.add(ovDot);ov.add(pin(cur.line.n,cur.line.c=='#9caeb7'?'#5d6f78':cur.line.c,cur.W.path[0][0],cur.W.path[0][1],14,.9))}else ovDot=null}

/* ===== 画面の操作 ===== */
const IC={up:'M12 20V5M5 12l7-7 7 7',left:'M19 20v-8H6M11 6l-6 6 6 6',right:'M5 20v-8h13M13 6l6 6-6 6',down:'M4 5h4v5h5v5h5v5M20 13v7h-7',upst:'M4 20h4v-5h5v-5h5V5M13 5h7v7',esc:'M3 19h5l9-12h4M10 6l3-3 3 3M13 3v7',escd:'M3 6h5l9 12h4M9 15l3 3 3-3M12 18v-7',ev:'M5 3h14v18H5zM12 3v18M7.5 13l1.5-3 1.5 3zM13.5 10l1.5 3 1.5-3z',gate:'M5 21V8h4v13M15 21V8h4v13M9 13h2M13 13h2M12 2v5M10 5l2 2 2-2',flag:'M12 21s-8-5-8-11a4.5 4.5 0 018-2.6A4.5 4.5 0 0120 10c0 6-8 11-8 11z'};
const svg=p=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
let d=0,play=false,speed=1,view='home',mode='u',stepI=-1,drag={y:0,p:0},look={y:0,p:0},trans=null,scrub=false;
const LN=Object.fromEntries(LINES.flatMap(g=>g.l).map(l=>[l.id,l]));
const setPlay=v=>{play=v;$('play').querySelector('path').setAttribute('d',v?'M7 5h3v14H7zM14 5h3v14h-3z':'M7 4l13 8-13 8z');$('play').setAttribute('aria-label',v?'とめる':'歩く')};
function load(line,m){const Wk=WALK[line.route];mode=Wk[m]?m:Wk.u?'u':'s';const W=Wk[mode],q0=W.steps[0];q0.s=((mode=='e'?line.ecar:line.car)||'')+(q0.s0=q0.s0||q0.s);if(cur)for(const g of[cur.inn,cur.out,cur.tags,cur.cab]){scene.remove(g);g.traverse(o=>{if(o.isSprite){o.material.map.dispose();o.material.dispose()}else if(o.geometry&&!Object.values(PG).includes(o.geometry)&&!o.keep)o.geometry.dispose()})}
 if(cur&&cur.lm)cur.lm.dispose();cur={W,line,len:W.len,...buildRoute(W,line)};cur.names=texName(cur);cur.turns=turns(cur);relight(cur.inn,cur.names);relight(cur.out,cur.names);cur.tags=tags(cur);cur.cab=cabs(cur.seg);scene.add(cur.tags,cur.cab);{const c=cur;$('wait').hidden=false;bake(c,line.route+'-'+mode).catch(()=>0).then(()=>{if(cur===c)$('wait').hidden=true})}const e=cur.seg[cur.seg.length-1];cur.len=e.d+e.L;scene.add(cur.inn,cur.out);d=0;stepI=-1;
 $('rname').textContent=`${line.n} → 東京會舘`;$('mu').parentElement.hidden=Object.keys(Wk).length<2;$('mu').hidden=!Wk.u;$('ms').hidden=!Wk.s;$('me').hidden=!Wk.e;$('me').setAttribute('aria-pressed',mode=='e');$('enote').textContent=mode=='e'?'エレベーターでつなぐ道です。点検などで止まっていることがあるので、そのときは駅係員にお声がけください。':Wk.e?'':line.enote||'';$('enote').hidden=!$('enote').textContent;$('mu').setAttribute('aria-pressed',mode=='u');$('ms').setAttribute('aria-pressed',mode=='s');
 {const n=k=>cur.seg.filter(s=>s.k==k).length,a=n('es'),b=n('st'),v=n('ev'),T0=`約${mins(cur.len,0)}分・約${Math.round(cur.len/10)*10}m`,id=line.route+'-'+mode;$('sum').textContent=T0+(a?`・エスカレーター${a}回`:'')+(b?`・階段${b}回`:'')+(v?`・エレベーター${v}回`:'')+(!a&&!b?'・階段なし':'');$('list').innerHTML=W.steps.map((s,i)=>`<li><button data-i="${i}"><u style="background-position:0 ${W.steps.length>1?i/(W.steps.length-1)*100:0}%"></u><span><b><i>${i+1}</i>${s.t}</b><small>${s.s}</small></span></button></li>`).join('');const l=$('list'),m=new Image;l.classList.remove('ph');m.onload=()=>{if(cur.route==id){l.style.setProperty('--ph',`url(${m.src})`);l.style.setProperty('--n',W.steps.length);l.classList.add('ph')}};cur.route=id;m.src=`steps/${id}.webp`};drawOv();hud();plan()}
const mins=(l,d)=>Math.ceil(l/60)+cur.seg.filter(s=>s.ev&&s.d>=d).length;
function hud(){const S=cur.W.steps;let i=0;while(i<S.length-1&&d>=S[i+1].d-(S[i].ic=='ev'?.3:/left|right|esc|ev/.test(S[i+1].ic)?6:2.5))i++;const s=S[i];if(i!=stepI){stepI=i;$('t').textContent=s.t;$('no').textContent=`${i+1} / ${S.length}`;$('s').textContent=s.s;const bad=/乗りません|行かず|出ません|ではなく|階段だけ|忘れずに|取り忘れ/;$('s').className=bad.test(s.s)?'warn':'';$('t').className=bad.test(s.t)?'warn':'';$('ic').innerHTML=svg(IC[s.ic]||IC.up);$('ic').style.background=s.ic=='flag'?'#f4b7c0':'#ffd21f';$('place').textContent=s.place||'';[...$('list').querySelectorAll('button')].forEach((b,k)=>k==i?b.setAttribute('aria-current','step'):b.removeAttribute('aria-current'))}
 {const n=S[i+1],q=n?Math.max(0,n.d-d):0;$('nx').innerHTML=n?`<b>${q<6?'まもなく':'あと '+(q<30?Math.round(q/5)*5:Math.round(q/10)*10)+'m'}</b><i>${svg(IC[n.ic]||IC.up)}</i><span>${n.ic=='flag'?'到着':n.t}</span>`:''}
 if(!scrub)$('bar').value=d/cur.len*1000;const l=Math.max(0,cur.len-d);$('left').innerHTML=l<8?'到着':`約${Math.max(1,mins(l,d))}分<br>${Math.round(l/10)*10}m`}
const setView=v=>{view=v;$('home').hidden=v!='home';$('walk').hidden=v=='home';$('mapb').setAttribute('aria-pressed',v=='map');$('mapb').textContent=v=='map'?'歩く':'全体図';$('walk').classList.toggle('map',v=='map');if(v!='walk')setPlay(false);drag.y=drag.p=look.y=look.p=0;
 if(v=='home')ovCam={a:-.55,e:.72,r:innerWidth<900?1500:1050,t:new T.Vector3(innerWidth<900?-10:-40,0,innerWidth<900?60:20)};if(v=='map'){const b=new T.Box3,P=cur.W.path.map(p=>V3(...p)),asp=innerWidth/innerHeight;P.forEach(p=>b.expandByPoint(p));const c=b.getCenter(new T.Vector3),q=b.getSize(new T.Vector3);c.y=0;
  if(asp>1)ovCam={a:-.35,e:.95,r:Math.max(q.x/Math.min(1.4,asp),q.z)*1.22+210,t:c};
  else{const S=P[0],G=P[P.length-1],a=Math.atan2(S.x-G.x,S.z-G.z);let m=0,l=0;for(const p of P){const x=p.x-c.x,z=p.z-c.z;m=Math.max(m,Math.abs(x*Math.cos(a)-z*Math.sin(a)));l=Math.max(l,Math.abs(x*Math.sin(a)+z*Math.cos(a)))}ovCam={a,e:1.02,r:Math.max((m*2+90)/asp*1.75,l*2*2.3)+110,t:c}}}};
function route(){const [id,m]=decodeURIComponent(location.hash.slice(1)).split('--'),l=LN[id];if(!l){if(cur){scene.remove(cur.inn,cur.out,cur.tags,cur.cab)}cur=null;drawOv();setView('home');return}load(l,m||'u');setView('walk');setPlay(!still)}
addEventListener('hashchange',route);
$('back').onclick=()=>{location.hash=''};
$('mu').onclick=()=>{location.hash=cur.line.id};$('ms').onclick=()=>{location.hash=cur.line.id+'--s'};$('me').onclick=()=>{location.hash=cur.line.id+'--e'};
$('mapb').onclick=()=>setView(view=='map'?'walk':'map');
const go=x=>{d=Math.max(0,Math.min(cur.len,x));if(view=='map')0;hud()};
$('play').onclick=()=>{if(view=='map')setView('walk');if(d>=cur.len-1)d=0;setPlay(!play)};
$('prev').onclick=()=>{const S=cur.W.steps;setPlay(false);go(S[Math.max(0,d-S[stepI].d>4?stepI:stepI-1)].d)};
$('next').onclick=()=>{const S=cur.W.steps;setPlay(false);go(stepI<S.length-1?S[stepI+1].d:cur.len)};
$('spd').onclick=()=>{speed={1:2,2:.5,.5:1}[speed];$('spd').textContent=(speed==.5?'½':speed)+'×'};
$('bar').addEventListener('input',e=>{scrub=true;setPlay(false);d=e.target.value/1000*cur.len;hud()});$('bar').addEventListener('change',()=>scrub=false);
$('txt').onclick=()=>{const o=$('more').hidden;$('more').hidden=!o;$('card').classList.toggle('open',o);$('txt').setAttribute('aria-expanded',o);$('txt').textContent=o?'とじる':'手順一覧';if(o)$('list').querySelector('[aria-current]')?.scrollIntoView({block:'nearest'})};
// 着きたい時刻から、電車を降りる時刻を逆算する（歩く時間＋ゆとり10分）
const plan=()=>{const v=$('at').value,n=cur?mins(cur.len,0):0,q=v.split(':').map(Number),t=(q[0]*60+q[1]-n-10+1440)%1440;$('dep').textContent=v?`${Math.floor(t/60)}:${String(t%60).padStart(2,'0')}`:'—';$('pn').textContent=`歩く時間 約${n}分と、ゆとり10分で計算`};
try{$('at').value=localStorage.getItem('kaikan-at')||''}catch{}
$('at').addEventListener('input',()=>{plan();try{localStorage.setItem('kaikan-at',$('at').value)}catch{}});
$('list').onclick=e=>{const b=e.target.closest('button');if(b){$('txt').click();setPlay(false);if(view=='map')setView('walk');go(cur.W.steps[b.dataset.i].d)}};
addEventListener('keydown',e=>{if(view=='home'||/INPUT|BUTTON|SUMMARY|A/.test(e.target.tagName)&&e.key==' ')return;if(e.target.tagName=='INPUT')return;if(e.key==' '){e.preventDefault();$('play').click()}if(e.key=='ArrowRight')$('next').click();if(e.key=='ArrowLeft')$('prev').click();if(e.key=='Escape')$('back').click()});
const pt=new Map;let pinch=0;
canvas.addEventListener('pointerdown',e=>{pt.set(e.pointerId,[e.clientX,e.clientY]);try{canvas.setPointerCapture(e.pointerId)}catch{}pinch=0});
canvas.addEventListener('pointermove',e=>{const p=pt.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];pt.set(e.pointerId,[e.clientX,e.clientY]);
 if(pt.size>1){const [a,b]=[...pt.values()],l=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)ovCam.r=Math.max(150,Math.min(1300,ovCam.r*pinch/l));pinch=l;return}
 if(view=='walk'){drag.y=Math.max(-2.6,Math.min(2.6,drag.y+dx*.005));drag.p=Math.max(-.8,Math.min(.8,drag.p+dy*.004))}else{ovCam.a-=dx*.005;ovCam.e=Math.max(.2,Math.min(1.5,ovCam.e+dy*.004));ovCam.hold=time+4}});
for(const k of['pointerup','pointercancel'])canvas.addEventListener(k,e=>{pt.delete(e.pointerId);pinch=0});
canvas.addEventListener('wheel',e=>{if(view!='walk'){e.preventDefault();ovCam.r=Math.max(150,Math.min(2000,ovCam.r*(1+e.deltaY*.001)))}},{passive:false});

/* ===== 毎コマ ===== */
let pw=0,ph=0,smooth=null;
function size(){const w=innerWidth,h=innerHeight;if(w!=pw||h!=ph){pw=w;ph=h;R.setSize(w,h,false)}}
function frame(dt){time+=dt;size();const W=pw,H=ph,desk=W>=900;
 if(view=='walk'){cam.clearViewOffset();
  const S=cur.W.steps;if(play){const s=legAt(d);let nd=1e9;for(const q of cur.seg){nd=Math.min(nd,Math.abs(q.d-d))}let v=s.ev?.42:s.k=='st'||s.k=='es'?3.4:2.6+Math.min(8,Math.max(0,nd-4)*.42);d+=v*speed*dt;if(d>=cur.len){d=cur.len;setPlay(false)}hud()}
  if(play&&!pt.size){drag.y*=Math.exp(-dt*1.6);drag.p*=Math.exp(-dt*1.6)}
  const s=legAt(d),o=isOut(s),p=at(d),asp=W/H,eye=1.58;cam.fov=asp<.8?74:asp<1.2?68:60;cam.aspect=asp;cam.near=.08;
  const n1=cur.seg.find(q=>q.ev&&q.d>=d),n0=cur.seg.filter(q=>q.ev&&q.d+q.L<=d).pop(),f=at(Math.min(cur.len,d+5.5,n1?n1.d:1e9)),b=at(Math.max(0,d-1,n0?n0.d+n0.L+.01:0));let dir=f.clone().sub(b);if(s.ev){const q=sm(.3,.54,(d-s.d)/s.L),a=Math.atan2(s.u[1],s.u[0]),e=Math.atan2(s.ev.v[1],s.ev.v[0]),w=a+Math.atan2(Math.sin(e-a),Math.cos(e-a))*q;dir=V3(Math.cos(w),Math.sin(w),0)}else if(dir.length()<.6)dir=V3(...s.u,0);if(cur.len-d<6)dir=V3(cur.seg[cur.seg.length-1].b[0],cur.seg[cur.seg.length-1].b[1],0).sub(V3(cur.seg[cur.seg.length-1].a[0],cur.seg[cur.seg.length-1].a[1],0));
  const ty=Math.atan2(-dir.x,-dir.z),tp=Math.atan2(dir.y,Math.hypot(dir.x,dir.z))*.62-(asp<1?.07:.03);
  if(!smooth||smooth.k!=cur||Math.abs(smooth.d-d)>6)smooth={k:cur,y:ty,p:tp,d,n:1};const k=1-Math.exp(-dt*6);let gz=0;for(const m of cur.MK)if(FS[m.k]&&m.k!='kfloor'||m.k=='skin'&&m.x=='brick'){const q=m.s.d+m.s.L*m.t+(m.k=='skin'?8:0)-d,v=Math.max(0,Math.min(1,(13-q)/5,(q-1.2)/2.5));gz+=m.o*v*(asp<1?.42:.2)}gz=Math.max(-.45,Math.min(.45,gz));let dy=ty+gz-smooth.y;dy=Math.atan2(Math.sin(dy),Math.cos(dy));smooth.y+=smooth.n?dy:dy*k*(gz?.55:1);smooth.n=0;smooth.p+=(tp-smooth.p)*k;smooth.d=d;
  cam.position.copy(p);cam.position.y+=eye+(play&&!still?Math.sin(d*4.2)*.018:0);cam.rotation.set(smooth.p+drag.p,smooth.y+drag.y,0,'YXZ');
  // 画面下のカードのぶん、視界の中心を上げる
  if(asp<1)cam.setViewOffset(W,H,0,H*.10,W,H);else cam.setViewOffset(W,H,0,H*.05,W,H);cam.updateProjectionMatrix();
  const hi=s.a[2]>1||s.b[2]>1;city.visible=o||hi;sky.visible=o||hi;cur.out.visible=o;cur.inn.visible=!o;ov.visible=false;chev.forEach(m=>m.visible=true);arrows(d);ride(d);cur.cab.visible=!o;cur.tags.visible=true;guide(d);cam.updateMatrixWorld();
  cityM.forEach((m,i)=>{m.material.uniforms.al.value=1;m.material.depthWrite=true;m.visible=!hi||o?true:i<2});city.ground.visible=city.far.visible=true;city.ground.position.y=o?-.06:-.4;
  const U=L.U,e=cur.E?nearP(cur.E,p.x,p.y,p.z):[0,0,0,.6,.6,.58],m=(e[3]+e[4]+e[5])/3+.1,ex=o?1.38-.36*lit(p.x,p.z):Math.max(.66,Math.min(3.2,.66/Math.pow(m,.90)));U.inside.value=o?0:1;for(const [a,b] of[['r',3],['g',4],['b',5]])U.amb.value[a]+=(e[b]-U.amb.value[a])*(dt?Math.min(1,dt*3):1);
  U.expo.value=smooth.x===undefined?ex:U.expo.value+(ex-U.expo.value)*(dt?1-Math.exp(-dt*2.5):1);smooth.x=1;U.fogN.value=120;U.fogF.value=1100;U.fogC.value.setRGB(.60,.68,.76);{const j=cur.seg.find(q=>q.d+q.L>d&&isOut(q));R.setClearColor(o||hi?'#dfe6ec':j&&j.d-d<70&&s.a[2]>-1?'#f1f4f4':'#5b5750')};U.time.value=time;U.scr.value.set(pw*R.getPixelRatio(),ph*R.getPixelRatio());
  if(FOLK){FOLK.G.visible=true;FOLK.upd(cur.FK.filter(f=>f.out==o),cam,still?0:time,cur.E,!o)}
  let fa=0;for(let i=1;i<cur.seg.length;i++)if(isOut(cur.seg[i])!=isOut(cur.seg[i-1]))fa=Math.max(fa,1-Math.abs(d-cur.seg[i].d)/(cur.seg[i-1].ev?.75:2.2));$('fade').style.opacity=Math.max(0,Math.min(1,fa*1.25));
  if(!o&&mirror&&cur.lm)reflect(d-s.d<s.L*(Math.abs(s.a[2]-s.b[2])>.3?.5:2)?s.a[2]:s.b[2]);else U.rP.value.x=0;
 }else{$('fade').style.opacity=0;if(FOLK)FOLK.G.visible=false;{const U=L.U;U.inside.value=0;U.expo.value=1.04;U.rP.value.x=0;U.fogN.value=900;U.fogF.value=3000;U.fogC.value.setRGB(.70,.75,.80)}ov.visible=true;city.visible=sky.visible=true;chev.forEach(m=>m.visible=false);for(const m of turnB)m.visible=false;if(cur)cur.tags.visible=cur.cab.visible=false;if(cur)cur.inn.visible=cur.out.visible=false;city.ground.position.y=-.06;cityM.forEach((m,i)=>{m.visible=true;m.material.uniforms.al.value=i==1||view=='home'?1:.5;m.material.depthWrite=true});
  R.setClearColor('#dfe3e6');if(!still&&view=='home'&&!(ovCam.hold>time))ovCam.a+=dt*.035;
  const c=ovCam;cam.position.set(c.t.x+c.r*Math.cos(c.e)*Math.sin(c.a),c.r*Math.sin(c.e),c.t.z+c.r*Math.cos(c.e)*Math.cos(c.a));cam.near=5;cam.fov=36;cam.aspect=W/H;cam.lookAt(c.t);
  const asp_=W/H;if(view=='home'){if(desk)cam.setViewOffset(W,H,-230,0,W,H);else cam.setViewOffset(W,H,0,H*.27,W,H)}else cam.setViewOffset(W,H,0,H*(asp_<1?.09:.10),W,H);cam.updateProjectionMatrix();
  if(ovDot){const p=at(d);ovDot.position.set(p.x,Math.max(2,p.y+2),p.z)}}
 if(__k.look){const a=__k.look;cam.clearViewOffset();cam.fov=45;cam.position.set(a[0],a[2],-a[1]);cam.lookAt(a[3],a[5],-a[4]);cam.updateProjectionMatrix();cam.updateMatrixWorld()}
 R.render(scene,cam)}
let sl=0,nf=0,q=0;const tune=dt=>{if(view!='walk')return;sl+=dt;if(++nf<45)return;const a=sl/nf;sl=nf=0;if(a>.030&&q<4){q++;const b=Math.min(devicePixelRatio||1,2);R.setPixelRatio([b,b*.75,b*.6,b*.6,b*.48][q]);if(q>=3)mirror=false;frame(0)}};
let lt=0;const loop=t=>{const dt=Math.min(.05,(t-lt)/1000);lt=t;if(!document.hidden){frame(dt);tune(dt)}requestAnimationFrame(loop)};
// 人の形は重いので、画面が出てから読む。届いたら 道に立たせる
const crowd=async()=>{try{const im=new Image;im.src='img/people.webp';await im.decode();const F=await PEOPLE(T,L,im);F.G.visible=false;scene.add(F.G);FOLK=F;if(cur)for(const f of cur.FK)f.e=null}catch(e){console.warn('people',e)}window.__k.crowd=1};
const start=async()=>{$('load').remove();route();requestAnimationFrame(loop);setTimeout(crowd,view=='walk'?600:50)};
// 看板の書体が届いてから描く（待ちすぎない）
Promise.race([Promise.all(['900 40px "Zen Kaku Gothic New"','700 40px "Shippori Mincho B1"'].map(f=>document.fonts.load(f,'東京會舘改札口有楽町丸の内新出'))).catch(()=>0),new Promise(r=>setTimeout(r,2500))]).then(start);
window.__k={get S(){return cur.W.steps},inB,at,isOut,legAt,L,look:null,cam(a){window.__k.look=a},get cars(){return cur.addO},get folk(){return FOLK},frame,mir:v=>mirror=v,hq(){q=9;mirror=true;R.setPixelRatio(devicePixelRatio||1);pw=0},go:x=>{setPlay(false);d=x;smooth=null;hud()},get cur(){return cur},info:()=>R.info.render};
}
