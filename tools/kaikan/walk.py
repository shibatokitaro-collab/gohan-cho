"""東京會舘までの歩く道を、部屋（通路）と階段に組み立てる。単位m、x=東 y=北 z=高さ。"""
import math,json,shapely
from shapely.ops import unary_union
from shapely.geometry import LineString,Polygon,box
B1,B2=-5.5,-11
def S(t,s,ic='up',place=None,sign=None,**k): return dict(t=t,s=s,ic=ic,place=place,sign=sign,**k)
def g(x,y,z=None,k='room',w=8,th='jr',st=None,**o): return dict(p=(x,y,z),k=k,w=w,th=th,st=st,**o)
sg=lambda a,ja,en='',c='y':dict(a=a,ja=ja,en=en,c=c)
KAI=lambda a:sg(a,'東京會舘','TOKYO KAIKAN','k')
# ---- 共通の終わり：馬場先通りの地下 → 6番出口 → 二重橋ビル → 本舘ロビー
def tail(turn):
  st=S('突き当たりを右へ','左は京葉線方面。右の「新東京ビル」の方へ','right','地下2階 京葉線コンコース',sg('r','新東京ビル','丸の内パークビルディング')) if turn else None
  o=[g(-53,-131,B2,w=6 if turn else 9,th='art' if turn else 'keiyo',end=1,marks=[('skin',.03,1,'brick',.96)])] if turn else [g(-53,-131,B2,w=9,th='keiyo',marks=[('skin',.05,1,'brick',1),('skin',.05,-1,'black',.86),('rail',.05,1,'',.95)])]
  return o+[
   g(-151,-112,B2,w=9,th='keiyo',st=S('そのまま まっすぐ','明かりが オレンジ色に変わる方へ。「新東京ビル」が目印','up','地下2階 6番出口方面',sg('u','新東京ビル','丸の内パークビルディング')),
     signs=[(.7,sg('u','新東京ビル','丸の内パークビルディング'))]),
   g(-152.3,-116.6,B2,w=6,th='nb',st=S('左手のエスカレーターを上る','壁の白い案内板に「東京會舘」の名前があります','esc','6番出口 手前',KAI('l'))),
   g(-156,-131,B1,k='es',w=5,th='nb'),
   g(-160,-146,B1,w=8,th='nb',marks=[('board',.45,-1)],st=S('新東京ビルへは行かず 右へ','右手の自動ドアが 丸の内二重橋ビルの入口です','right','地下1階',KAI('r')),stub=(-8,('新東京ビル','Shin-Tokyo Bldg.'))),
   g(-184,-139.5,B1,w=7,th='nb',marks=[('board',.62,1),('board',.22,-1)],st=S('自動ドアを通って 二重橋ビルへ','ガラスの自動ドアです。先は 東京會舘と同じ建物','up','丸の内二重橋ビル 地下1階',KAI('r')),door=.42),
   g(-180.6,-127.5,B1,w=6,th='bldg',st=S('入って右へ、すぐ左へ','しまね料理のお店が目印。頭上の黒い案内板「東京會舘」へ','right','丸の内二重橋ビル 地下1階',KAI('l'))),
   g(-204,-120.8,B1,w=7,th='bldg',st=S('突き当たりまで まっすぐ','壁の「TOKYO KAIKAN」の文字が目印です','up','丸の内二重橋ビル 地下1階',KAI('u')),marks=[('mondo',.42,-1),('kwall',.86,1)]),
   g(-216,-117.3,0,k='es',w=5,th='bldg',st=S('エスカレーターで1階へ','上がると 赤いじゅうたんと 大きな壁画のロビーです','esc','東京會舘 本舘',None)),
   g(-246,-108.6,0,w=16,th='kaikan',h=4.6,marks=[('mural',.5,-1)],st=S('東京會舘に 到着です','1階からエレベーターで会場の階へ。階は招待状をご確認ください','flag','東京會舘 本舘 1階ロビー',None),end=1)]
def south(first):
  return [first,
   g(16,130,B1,w=9,th='plaza',st=S('左の「有楽町方面」の通路へ','広場の奥、左手の広い通路に入ります','left','丸の内地下広場',sg('u','有楽町方面','For Yurakucho'))),
   g(11,110,B2,k='st',w=6,st=S('階段を下りる','足元にお気をつけて。ここは階段だけです','down','大名小路の地下通路',None)),
   ]+tail(True)
SOUTHST=S('地下通路を まっすぐ','左が赤れんがの壁の通路を、突き当たりまで約250m','up','大名小路の地下通路',sg('u','東京国際フォーラム方面','for Tokyo International Forum'))
def fix(l):  # 大名小路の通路に案内をつける
  for i,n in enumerate(l):
    if n['p'][:2]==(11,110): l[i+1]['st']=SOUTHST; l[i+2]['st']=S('突き当たりを右へ','左は京葉線方面。右の「新東京ビル」の方へ','right','地下2階 京葉線コンコース',sg('r','新東京ビル','丸の内パークビルディング')); l[i+1]['signend']=sg('r','新東京ビル','丸の内パークビルディング')
  return l
def corr(first):
  return first+[
   g(262,30,0,w=9,th='jr',marks=[('banana',.24,-1),('kpillar',.36,1),('newdays',.5,-1),('starbucks',.66,1),('kfloor',.45,-1),('kfloor',.8,-1)],st=S('「京葉線」の案内に沿って進む','右にNewDays、左にスターバックス。改札は出ません','up','1階 京葉ストリート',sg('u','京葉線','Keiyo Line','r'))),
   g(255,10,B1,k='es',w=6,th='corr',st=S('エスカレーターを下りる','長い通路に入ります','escd','京葉線 連絡通路',sg('d','京葉線','Keiyo Line','r'))),
   g(170,-163,B1,w=9,th='corr',mw=1,st=S('動く歩道を まっすぐ','テーマパークへ向かう人と 同じ方向です','up','京葉線 連絡通路',sg('u','京葉線','Keiyo Line','r'))),
   g(162,-179,B2,k='es',w=6,th='corr',marks=[('stained',.3,-1)],st=S('もう一度 エスカレーターを下りる','ステンドグラスの横を下りて、右に曲がります','escd','京葉線 連絡通路',None)),
   g(159.5,-184.5,B2,w=9,th='keiyo',st=S('ここで右へ','ホームへ下りるエスカレーターには乗りません','right','京葉線 地下2階',sg('r','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
   g(26,-151,B2,w=10,th='keiyo',gate=.86,marks=[('seijo',.5,1)],st=S('「京葉地下丸の内口」の改札を出る','左手の成城石井を過ぎて まっすぐ、改札へ','gate','京葉線 地下2階',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
   ]+keiyo_tail()
def keiyo_tail():
  t=tail(False); t[0]['st']=S('改札を出たら まっすぐ','左が赤れんが、右が黒い壁。ゆるやかな坂を直進','up','地下2階 京葉線コンコース',sg('u','新東京ビル','丸の内パークビルディング')); return t
def street(start):
  return start+[
   g(122,132,0,w=8,th='dome',h=4.5,st=S('ドームを出て 駅前へ','正面の左寄りに 白いKITTEが見えます','up','東京駅 丸の内南口',None)),
   g(84,136,0,k='out',w=6,st=S('KITTEの前を まっすぐ','右手に駅前広場、左手に白いKITTE','up','KITTE前',None)),g(62,140,0,k='out',w=6),g(18,150,0,k='out',w=6),
   g(-8,147,0,k='x',w=5,st=S('横断歩道を渡る','渡ったら 丸ビルを右手に見て直進','up','大名小路の交差点',None)),
   g(-40,155.5,0,k='out',w=6),g(-78,167,0,k='out',w=6),
   g(-88,141,0,k='out',w=6,st=S('左へ。丸の内仲通りに入る','石だたみと並木のお店通りです','left','丸の内仲通り',None)),
   g(-151,-87,0,k='out',w=6,st=S('仲通りを まっすぐ','並木道を約240m。馬場先通りまで','up','丸の内仲通り',None)),
   g(-161,-121.5,0,k='x',w=5,st=S('馬場先通りを渡る','渡って右側の建物が 丸の内二重橋ビル','up','馬場先通り',None)),
   g(-175,-169,0,k='out',w=6,st=S('右手の建物が 会場です','仲通り側の入口から入れます','up','丸の内二重橋ビル前',None)),
   ]+lob
lob=[g(-186,-166,0,k='out',w=5,st=S('右の入口から 中へ','土日祝は8:30、平日は10:00に開きます','right','東京會舘 仲通り側入口',None)),
   g(-190,-164.7,0,w=6,th='kaikan',h=4),
   g(-246,-149,0,w=16,th='kaikan',h=4.6,marks=[('mural',.5,-1)],st=S('東京會舘に 到着です','1階からエレベーターで会場の階へ。階は招待状をご確認ください','flag','東京會舘 本舘 1階ロビー',None),end=1)]
def b5(first):
  return first+[
   g(-272,-168,B1,w=6,th='metro',marks=[('kwall',.4,1)],st=S('「B5」の案内で ビルの中へ','丸の内二重橋ビルの地下入口です',first[0].get('b5','left'),'B5出口',KAI('u')),door=.7),
   g(-259,-171,0,k='es',w=5,th='bldg1',st=S('エスカレーターで1階へ','もう1本上のエスカレーターには乗りません','esc','丸の内二重橋ビル',None)),
   g(-253.5,-172.3,0,w=7,th='bldg1',st=S('上がったら右へ','自動ドアの先が 東京會舘です','right','丸の内二重橋ビル 1階',KAI('r'))),
   g(-257.3,-186,0,w=7,th='bldg1',door=.7,marks=[('kwall',.42,1)]),
   g(-265,-213,0,w=16,th='kaikan',h=4.6,marks=[('mural',.6,-1)],st=S('東京會舘に 到着です','1階からエレベーターで会場の階へ。階は招待状をご確認ください','flag','東京會舘 本舘 1階ロビー',None),end=1)]
shin='「南口」と書かれた階段を下りる'
T0=[g(290,16,6),g(303,58,6,k='plat',w=11,line='tokaido',st=S('ホームの「南口」階段へ',"東海道・山陽新幹線を降りて、南口の階段を探します",'up','新幹線ホーム',sg('d','南口','South Exit'))),
    g(310.2,81.26,0,k='st',w=6,st=S(shin,'下りたら左、在来線のりかえ口へ','down','新幹線 南口階段',None)),
    g(314.5,91,0,w=9,th='jr',st=S('左へ曲がって のりかえ改札へ','紙のきっぷの方は、改札から出てきたら 取り忘れずに','left','新幹線 南のりかえ口',sg('l','JR線のりかえ','JR Lines')))]
H0=[g(270,74,6),g(281,118,6,k='plat',w=11,line='tohoku',st=S('ホームの「南口」階段へ','東北・上越・北陸などの新幹線を降りて、南口の階段へ','up','新幹線ホーム',sg('d','南口','South Exit'))),
    g(287,141,0,k='st',w=6,st=S(shin,'下りたら左、在来線のりかえ口へ','down','新幹線 南口階段',None)),
    g(289.5,151,0,w=9,th='jr',st=S('左へ曲がって のりかえ改札へ','紙のきっぷの方は、改札から出てきたら 取り忘れずに','left','新幹線 南のりかえ口',sg('l','JR線のりかえ','JR Lines')))]
T1=T0+[g(280,103,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら左、「京葉線」の方へ','gate','新幹線 南のりかえ口',sg('l','京葉線','Keiyo Line','r')))]
H1=H0+[g(256,161,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら左、「京葉線」の方へ','gate','新幹線 南のりかえ口',sg('l','京葉線','Keiyo Line','r')))]
OUTG=lambda **k:g(158,150,0,w=14,th='dome',h=6,gate=.35,st=S('「丸の内南口」の改札を出る','丸いドーム天井のホールに出ます','gate','JR東京駅 丸の内南口',sg('u','丸の内南口','Marunouchi South Exit')),**k)
sp=S('南通路を「丸の内南口」へ','のりかえ改札を出たら そのまま直進','up','1階 南通路',sg('u','丸の内南口','Marunouchi South Exit'))
Ts=T0+[g(280,103,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら直進、「丸の内南口」の方へ','gate','新幹線 南のりかえ口',sg('u','丸の内南口','Marunouchi South Exit'))),g(196,136,0,w=10,th='jr',st=sp),OUTG()]
Hs=H0+[g(256,161,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら左ななめ前、「丸の内南口」の方へ','gate','新幹線 南のりかえ口',sg('u','丸の内南口','Marunouchi South Exit'))),g(236,146,0,w=10,th='jr',st=S('南通路を「丸の内南口」へ','頭上の黄色い案内「丸の内南口」に沿って進みます','up','1階 南通路',sg('u','丸の内南口','Marunouchi South Exit'))),g(196,141,0,w=10,th='jr'),OUTG()]
J0=[g(244,226,6),g(234,196,6,k='plat',w=10,line='yamanote',st=S('ホームの階段へ','「丸の内南口」と書かれた階段を選びます','up','在来線ホーム',sg('d','丸の内南口','Marunouchi South Exit'))),
    g(226,172,0,k='st',w=6,st=S('階段を下りる','下りる階段で向きが変わります。案内板の「丸の内南口」へ','down','在来線ホーム 階段',None)),
    g(217,142,0,w=9,th='jr',st=S('南通路を 丸の内側へ','「丸の内南口」の案内の方へ曲がります','right','1階 南通路',sg('r','丸の内南口','Marunouchi South Exit'))),
    g(196,145,0,w=10,th='jr'),OUTG()]
M1=[g(124,158,0,w=8,th='dome',h=4.5,st=S('正面右の 地下入口「M1」へ','改札のすぐ前です。エレベーター（1番）も近くにあります','up','丸の内南口 前',sg('d','M1　地下広場','To underground'))),
    g(100,164.6,B1,k='st',w=5,st=S('階段で 地下広場へ','ここから先は 会場まで地下で行けます','down','M1 出入口',None)),
    g(29,184,B1,w=18,th='plaza',st=S('地下広場を まっすぐ','目指すのは左奥の「有楽町方面」','up','丸の内地下広場',sg('l','有楽町方面','For Yurakucho')))]
# 総武地下ホーム。3・4番線(総武快速)が皇居側、1・2番線(横須賀線)が八重洲側。どちらも階段は南西へ上がり、地下4階で折り返して
# 間にある3基並びの長いエスカレーターに乗る。a=北東へ b=皇居側へ (m)
B4=-17
Yq=lambda a,b:(round(88+.573*a-.82*b,2),round(208+.82*a+.573*b,2))
def sobu(b,plat,up,mid):
  return [g(*Yq(64,b),-22),
    g(*Yq(41.5,b),-22,k='plat',w=10,line='yokosuka',st=plat),
    g(*Yq(32,b),B4,w=6,th='brk',**up),
    g(*Yq(24,b),B4,w=8,th='sobu',st=mid),
    g(*Yq(24,8.5),B4,w=14,th='sobu'),
    g(*Yq(34,8.5),B4,w=8,th='sobu'),
    g(*Yq(56,8.5),B1,k='es',w=6,th='sobu',lay='EEE',st=S('長いエスカレーターで 地下1階へ','3基並んだ長いエスカレーターです','esc','総武地下 コンコース（地下4階）',None)),
    g(*Yq(62,8.5),B1,w=9,th='mstone',st=S('上がったら 右へUターン','「丸の内地下南口」の案内の方へ','right','地下1階',sg('r','丸の内地下南口','Marunouchi South Underground'))),
    g(*Yq(62,0),B1,w=9,th='mstone'),
    g(88,208,B1,w=9,th='mstone',gate=.6,st=S('「丸の内地下南口」の改札を出る','出ると 大きな動輪が飾られた広場です','gate','地下1階',sg('u','丸の内地下南口','Marunouchi South Underground'))),
    g(29,184,B1,w=18,th='plaza',wheels=.3,st=S('動輪の広場を通って 奥へ','「有楽町方面」の案内を目指します','right','動輪の広場',sg('l','有楽町方面','For Yurakucho')))]
OUTS=sg('u','丸の内方面 出口','Marunouchi Side')
SB=sobu(17,S('「18」の柱の横の 階段へ','左にエスカレーター2基、右に階段が 並んでいます','up','総武地下ホーム 3・4番線（地下5階）',OUTS),
  dict(k='es',lay='EES',st=S('エスカレーターで 地下4階へ','ここは まだ途中の階です','esc','総武地下ホーム',None)),
  S('左へ Uターン','折り返して、長いエスカレーターの乗り場へ','left','総武地下 コンコース（地下4階）',None))
YK=sobu(0,S('「18」の柱の横の 階段へ','左に広い階段、右にエスカレーターが 1基あります','up','総武地下ホーム 1・2番線（地下5階）',OUTS),
  dict(k='st',lay='SE',st=S('地下4階へ上がる','右のエスカレーターでも 同じ場所に出ます','upst','総武地下ホーム',None)),
  S('右へ Uターン','太い柱を回りこんで、長いエスカレーターの乗り場へ','right','総武地下 コンコース（地下4階）',None))
MR=[g(89,345,B2),g(83,285,B2,k='plat',w=8,line='marunouchi',st=S('ホームの階段を上がる','丸ノ内線を降りて、JR線・丸の内南口の方へ','up','丸ノ内線ホーム',sg('u','JR線　丸の内南口','JR Lines','m'))),
    g(80.6,264,B1,k='st',w=5,st=S('階段を上る','上がると改札です','upst','丸ノ内線ホーム',None)),
    g(76,214,B1,w=10,th='metro',gate=.3,st=S('改札を出て まっすぐ','丸の内の地下広場に出ます','gate','丸ノ内線 東京駅',sg('u','有楽町方面','For Yurakucho','m'))),
    g(29,184,B1,w=18,th='plaza',wheels=.35,st=S('地下広場の奥へ','「有楽町方面」の案内を目指します','right','丸の内地下広場',sg('l','有楽町方面','For Yurakucho')))]
M1up=[g(100,164.6,B1,w=16,th='plaza',st=S('「M1」の階段へ','地下広場から地上に出ます','left','丸の内地下広場',sg('u','M1　丸の内南口','To street level'))),
     g(124,158,0,k='st',w=5,st=S('階段を上って 地上へ','東京駅の丸の内南口前に出ます','upst','M1 出入口',None))]
CH=[g(-203,155,B2),g(-233,44,B2,k='plat',w=7,line='chiyoda',st=S('「B5」の案内を探す','二重橋前〈丸の内〉駅。代々木上原方面の先頭側の出口です','up','千代田線ホーム',sg('u','出口 B5','Exit B5','m'))),
    g(-238.5,24,B1,k='st',w=5,st=S('階段を上る','上がると改札です','upst','千代田線ホーム',None)),
    g(-264,-88,B1,w=8,th='metro',gate=.12,st=S('改札を出て 地下通路を直進','「B5」の案内に沿って、日比谷方面へ','gate','二重橋前駅',sg('u','出口 B5　日比谷方面','Exit B5','m')),signs=[(.6,sg('u','出口 B5','Exit B5','m'))]),
    g(-286,-165,B1,w=8,th='metro',signend=sg('l','出口 B5','Exit B5','m'))]
HB=[g(-347,-334,B2),g(-333,-282,B2,k='plat',w=7,line='mita',st=S('「B5」の案内を探す','三田線は高島平方面、日比谷線は北千住方面の出口へ','up','日比谷駅ホーム',sg('u','出口 B5','Exit B5','m'))),
    g(-327.7,-262,B1,k='st',w=5,st=S('階段を上る','上がると改札です','upst','日比谷駅ホーム',None)),
    g(-307,-193,B1,w=8,th='metro',gate=.25,st=S('改札を出て 二重橋前方面へ','「B5」の案内に沿って進みます','gate','日比谷駅',sg('u','出口 B5　二重橋前方面','Exit B5','m'))),
    g(-286,-165,B1,w=8,th='metro',signend=sg('r','出口 B5','Exit B5','m'))]
YL=[g(-60,-389,-18),g(-262,-333,-18,k='plat',w=8,line='yurakucho',st=S('日比谷方面の改札へ','有楽町線は 和光市方面の先頭側の出口です','up','有楽町線ホーム',sg('u','出口 B5　日比谷方面','Exit B5','m'))),
    g(-286,-326,B1,k='es',w=6,st=S('エスカレーターを上る','上がると改札です','esc','有楽町線ホーム',None)),
    g(-338,-311,B1,w=8,th='metro',gate=.3,st=S('改札を出て 日比谷方面へ','「B5」の案内に沿って進みます','gate','有楽町駅',sg('r','出口 B5　二重橋前方面','Exit B5','m'))),
    g(-307,-193,B1,w=8,th='metro',st=S('右へ。二重橋前方面へ直進','日比谷駅の横を通り抜けます','right','日比谷通りの地下通路',sg('u','出口 B5','Exit B5','m'))),
    g(-286,-165,B1,w=8,th='metro',signend=sg('r','出口 B5','Exit B5','m'))]
YL[0]['b5']='right'
CH[0]['b5']='left';HB[0]['b5']='right'
KY=[g(158,-181,-18),g(116,-170.5,-18,k='plat',w=9,line='keiyo',st=S('「京葉地下丸の内口」へ','京葉線・武蔵野線のホームから、丸の内側の階段へ','up','京葉線ホーム（地下4階）',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
    g(100,-167,B2,k='es',w=6,st=S('エスカレーターを上る','上がると 改札は目の前です','esc','京葉線ホーム',None)),
    g(26,-151,B2,w=10,th='keiyo',gate=.72,marks=[('seijo',.16,1)],st=S('改札を出て まっすぐ','「京葉地下丸の内口」です','gate','京葉線 地下2階',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit')))]
YU=[g(-52,-425,0),g(-37,-388,0,k='out',w=6,st=S('「国際フォーラム口」を出る','JR有楽町駅の改札を出て、線路に沿って進みます','up','JR有楽町駅 国際フォーラム口',None)),
    g(-106,-368,0,k='out',w=6,st=S('左へ。晴海側ではなく 皇居の方へ','国際フォーラムを背に、大きな通りまで','left','国際フォーラム前',None)),
    g(-79,-265,0,k='out',w=6,st=S('右へ。大名小路を進む','高層ビルの間を、東京駅の方向へ','right','大名小路',None)),
    g(-193,-233,0,k='out',w=6,st=S('左へ。新東京ビルの手前を入る','突き当たるのが 丸の内仲通り','left','丸の内仲通りの手前',None)),
    g(-175,-169,0,k='out',w=6,st=S('仲通りを右へ','左手の建物が 会場です','right','丸の内仲通り',None))]+[dict(n) for n in lob]
YU[6]=dict(YU[6],st=S('左の入口から 中へ','土日祝は8:30、平日は10:00に開きます','left','東京會舘 仲通り側入口',None))
import copy
c=copy.deepcopy
def dg(l): return [c(n) for n in l]
last=lambda l:l[:-1]
ROUTES={
 ('tokaido','u'):corr(dg(T1)),('tokaido','s'):street(dg(Ts)),
 ('tohoku','u'):corr(dg(H1)),('tohoku','s'):street(dg(Hs)),
 ('jr','u'):fix(dg(J0+M1[:-1])+dg(south(M1[-1]))),('jr','s'):street(dg(J0)),
 ('yokosuka','u'):fix(dg(YK[:-1])+dg(south(YK[-1]))),('yokosuka','s'):street(dg(YK[:-1]+M1up)),
 ('sobu','u'):fix(dg(SB[:-1])+dg(south(SB[-1]))),('sobu','s'):street(dg(SB[:-1]+M1up)),
 ('marunouchi','u'):fix(dg(MR[:-1])+dg(south(MR[-1]))),('marunouchi','s'):street(dg(MR[:-1]+M1up)),
 ('keiyo','u'):dg(KY)+dg(keiyo_tail()),
 ('chiyoda','u'):b5(dg(CH)),('hibiya','u'):b5(dg(HB)),('yurakucho-metro','u'):b5(dg(YL)),('yurakucho','s'):dg(YU)}
def build(l):
  P=[n['p'] for n in l]; rooms=[];stairs=[];steps=[];legs=[];d=0;gates=[];doors=[];signs=[];extra=[];marks=[]
  u=lambda a,b:((b[0]-a[0])/math.dist(a[:2],b[:2]),(b[1]-a[1])/math.dist(a[:2],b[:2]))
  for i in range(1,len(l)):
    n=l[i];a,b=P[i-1],P[i];L=math.dist(a[:2],b[:2]);U=u(a,b)
    H=n.get('h') or {'plat':4.2,'st':3,'es':3}.get(n['k'],3.6 if n['th'] in('plaza','keiyo') else 3)
    if n.get('st'): steps.append(dict(n['st'],d=round(d,1)))
    legs.append([n['k'],n['th'],round(d,1),round(L,1),n['w'],H,n.get('line',''),n.get('mw',0)]+([n['lay']] if n.get('lay') else []))
    pt=lambda t:[round(a[0]+U[0]*L*t,2),round(a[1]+U[1]*L*t,2),a[2]]
    if n.get('gate'): gates.append([*pt(n['gate']),*U,n['w'],round(d+L*n['gate'],1),n['th']])
    if n.get('door'): doors.append([*pt(n['door']),*U,n['w'],H])
    for m in n.get('marks',[]): marks.append([i-1,*m])
    if n.get('wheels'): extra.append(['wheels',*pt(n['wheels']),*U])
    if n['k'] in('room','plat','es','st'):
      s=n['st'] and n['st'].get('sign')
      if s and n['k'] in('room','plat'):
        # 曲がる案内は角の手前、直進は少し先
        t=(max(.35,1-min(7,L*.4)/L) if (s['a']!='u' or n['k']=='plat') else min(.5,9/L))
        signs.append([*pt(t),*U,H,s])
      for t,s2 in n.get('signs',[]): signs.append([*pt(t),*U,H,s2])
      if n.get('signend'): signs.append([*pt(1-min(8,L*.35)/L),*U,H,n['signend']])
    if n['k'] in('st','es'): stairs.append([n['k'],[*a],[*b],n['w'],H])
    if n['k'] in('room','plat'):
      ang=lambda V:abs(U[0]*V[1]-U[1]*V[0])>.3 or U[0]*V[0]+U[1]*V[1]<0
      e0=e1=0
      if i>1 and l[i-1]['k']=='room' and ang(u(P[i-2],a)): e0=l[i-1]['w']/2
      if i+1<len(l) and l[i+1]['k']=='room' and ang(u(b,P[i+1])): e1=l[i+1]['w']/2
      if i==1: e0=30
      if n.get('end') and n['th']=='kaikan': e1=9
      q=LineString([(a[0]-U[0]*e0,a[1]-U[1]*e0),(b[0]+U[0]*e1,b[1]+U[1]*e1)]).buffer(n['w']/2,cap_style='flat')
      if n.get('stub'):
        V=(-U[1],U[0]) # 左
        c0=(b[0],b[1]);c1=(b[0]+V[0]*12,b[1]+V[1]*12); q=q.union(LineString([c0,c1]).buffer(3.5,cap_style='flat'))
        signs.append([round(b[0]+V[0]*7,2),round(b[1]+V[1]*7,2),a[2],*V,H,sg('u',*n['stub'][1])])
      if n['th']=='art' and n.get('end') : # 左の行き止まり側＝京葉線方面
        q=q.union(LineString([(b[0],b[1]),(b[0]+30*.97,b[1]-30*.22)]).buffer(4.5,cap_style='flat'))
      prev=rooms[-1] if rooms else None
      key=(n['th'] if n['k']=='room' else 'plat',a[2],H)
      if prev and prev['key']==key and l[i-1]['k']==n['k']: prev['q']=prev['q'].union(q)
      else: rooms.append(dict(key=key,q=q,line=n.get('line','')))
    d+=math.dist(a,b) if False else L
  out=[]
  port=[LineString([s[1][:2],s[2][:2]]).buffer(s[3]/2,cap_style='flat').buffer(.25,join_style='mitre') for s in stairs]
  zs=[(min(s[1][2],s[2][2]),max(s[1][2],s[2][2])) for s in stairs]
  outs=[LineString([P[i-1][:2],P[i][:2]]).buffer(l[i]['w']/2+1) for i in range(1,len(l)) if l[i]['k'] in('out','x')]
  # 先に重なりを取りのぞき、残った形どうしの外周だけを壁にする(重なりで壁が消えないように)
  fin=[]
  for i,r in enumerate(rooms):
    q=r['q']
    for j in range(i):
      if abs(rooms[j]['key'][1]-r['key'][1])<.1: q=q.difference(rooms[j]['q'])
    # すき間ほどの細い切れはしは捨てる(壁に穴があく原因)
    core=q.buffer(-.3,join_style='mitre').buffer(.5,join_style='mitre');q=q.intersection(core);q=unary_union([x for x in getattr(q,'geoms',[q]) if x.geom_type=='Polygon' and x.area>1])
    fin.append(q)
  for i,r in enumerate(rooms):
    q=fin[i];z=r['key'][1];heads=[]
    if q.is_empty: continue
    near=[j for j,o in enumerate(rooms) if j!=i and not fin[j].is_empty and abs(o['key'][1]-z)<.1]
    w=q.boundary
    for j in near:
      o=rooms[j];nb=fin[j].buffer(.03,join_style='mitre')
      if o['key'][2]<r['key'][2]-.05 and o['key'][0]!='plat':
        x=w.intersection(nb)
        for s0 in getattr(x,'geoms',[x]):
          cc=list(getattr(s0,'coords',[]))
          for a,b in zip(cc,cc[1:]):
            if math.dist(a,b)>.15: heads.append([round(v,2) for v in (*a,*b)]+[o['key'][2]])
      w=w.difference(nb)
    for p,(lo,hi) in zip(port,zs):
      if abs(lo-z)<.1 or abs(hi-z)<.1: w=w.difference(p)
    if abs(z)<.1:
      for o in outs: w=w.difference(o)
    ws=[]
    for s in getattr(w,'geoms',[w]):
      cs=list(s.simplify(.02).coords)
      for a,b in zip(cs,cs[1:]):
        if math.dist(a,b)>.15: ws.append([round(v,2) for v in (*a,*b)])
    for q1 in getattr(q,'geoms',[q]):
      if q1.geom_type!='Polygon' or q1.area<.5: continue
      out.append(dict(th=r['key'][0],z=z,h=r['key'][2],line=r['line'],poly=[[[round(v,2) for v in c] for c in ring.coords[:-1]] for ring in [q1.exterior,*q1.interiors]],walls=ws,heads=heads)); ws=[];heads=[]
  return dict(path=[[*map(lambda v:round(v,2),p)] for p in P],legs=legs,steps=steps,rooms=out,stairs=stairs,gates=gates,doors=doors,signs=signs,extra=extra,marks=marks,len=round(d))
W={}
for (k,m),l in ROUTES.items():
  W.setdefault(k,{})[m]=build(l); w=W[k][m]; print(k,m,w['len'],'m',len(w['steps']),'steps',len(w['rooms']),'rooms')
if __name__=='__main__':
  import sys
  open(sys.argv[1]+'/walk.js','w').write('window.WALK='+json.dumps(W,ensure_ascii=False,separators=(',',':'))+';\n')
