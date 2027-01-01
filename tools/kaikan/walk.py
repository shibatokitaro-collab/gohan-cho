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
   g(-156,-131,B1,k='es',lay='ES',w=5,th='nb'),
   g(-160,-146,B1,w=8,th='nb',marks=[('board',.45,-1)],st=S('新東京ビルへは行かず 右へ','右手の自動ドアが 丸の内二重橋ビルの入口です','right','地下1階',KAI('r')),stub=(-8,('新東京ビル','Shin-Tokyo Bldg.'))),
   g(-184,-139.5,B1,w=7,th='nb',marks=[('board',.62,1),('board',.22,-1)],st=S('自動ドアを通って 二重橋ビルへ','ガラスの自動ドアです。先は 東京會舘と同じ建物','up','丸の内二重橋ビル 地下1階',KAI('r')),door=.42),
   g(-180.6,-127.5,B1,w=6,th='bldg',st=S('入って右へ、すぐ左へ','しまね料理のお店が目印。頭上の黒い案内板「東京會舘」へ','right','丸の内二重橋ビル 地下1階',KAI('l'))),
   g(-204,-120.8,B1,w=7,th='bldg',st=S('突き当たりまで まっすぐ','壁の「TOKYO KAIKAN」の文字が目印です','up','丸の内二重橋ビル 地下1階',KAI('u')),marks=[('mondo',.42,-1),('kwall',.86,1)]),
   g(-216,-117.3,0,k='es',lay='EE',w=5,th='bldg',st=S('エスカレーターで1階へ','上がると 赤いじゅうたんと 大きな壁画のロビーです','esc','東京會舘 本舘',None)),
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
   g(255,10,B1,k='es',w=8,th='corr',lay='SEEE',st=S('エスカレーターを下りる','左が階段、右がエスカレーター。下りると長い通路です','escd','京葉線 連絡通路',sg('d','京葉線','Keiyo Line','r'))),
   g(170,-163,B1,w=9,th='corr',mw=1,st=S('動く歩道を まっすぐ','テーマパークへ向かう人と 同じ方向です','up','京葉線 連絡通路',sg('u','京葉線','Keiyo Line','r'))),
   g(162,-179,B2,k='es',w=8,th='corr',lay='SEEE',marks=[('stained',.3,-1)],st=S('もう一度 エスカレーターを下りる','左が階段、右がエスカレーター。右の壁のステンドグラスが目印','escd','京葉線 連絡通路',None)),
   g(159.5,-184.5,B2,w=9,th='keiyo',st=S('ここで右へ','ホームへ下りるエスカレーターには乗りません','right','京葉線 地下2階',sg('r','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
   g(26,-151,B2,w=10,th='keiyo',gate=.92,marks=[('seijo',.5,1)],st=S('「京葉地下丸の内口」の改札を出る','左手の成城石井を過ぎて まっすぐ、改札へ','gate','京葉線 地下2階',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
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
   g(-259,-171,0,k='es',lay='EE',w=5,th='bldg1',st=S('エスカレーターで1階へ','もう1本上のエスカレーターには乗りません','esc','丸の内二重橋ビル',None)),
   g(-253.5,-172.3,0,w=7,th='bldg1',st=S('上がったら右へ','自動ドアの先が 東京會舘です','right','丸の内二重橋ビル 1階',KAI('r'))),
   g(-257.3,-186,0,w=7,th='bldg1',door=.7,marks=[('kwall',.42,1)]),
   g(-265,-213,0,w=16,th='kaikan',h=4.6,marks=[('mural',.6,-1)],st=S('東京會舘に 到着です','1階からエレベーターで会場の階へ。階は招待状をご確認ください','flag','東京會舘 本舘 1階ロビー',None),end=1)]
shin='「南口」と書かれた階段を下りる'
T0=[g(290,16,6),g(303,58,6,k='plat',w=11,line='tokaido',st=S('ホームの「南口」階段へ',"東海道・山陽新幹線を降りて、南口の階段を探します",'up','新幹線ホーム',sg('d','南口','South Exit'))),
    g(310.2,81.26,0,k='st',w=6,lay='ES',st=S(shin,'下りたら左、在来線のりかえ口へ','down','新幹線 南口階段',None)),
    g(314.5,91,0,w=9,th='jr',st=S('左へ曲がって のりかえ改札へ','紙のきっぷの方は、改札から出てきたら 取り忘れずに','left','新幹線 南のりかえ口',sg('l','JR線のりかえ','JR Lines')))]
H0=[g(270,74,6),g(281,118,6,k='plat',w=11,line='tohoku',st=S('ホームの「南口」階段へ','東北・上越・北陸などの新幹線を降りて、南口の階段へ','up','新幹線ホーム',sg('d','南口','South Exit'))),
    g(287,141,0,k='st',w=6,lay='SEE',st=S(shin,'階段の右に エスカレーターもあります。下りたら左、在来線のりかえ口へ','down','新幹線 南口階段',None)),
    g(289.5,151,0,w=9,th='jr',st=S('左へ曲がって のりかえ改札へ','紙のきっぷの方は、改札から出てきたら 取り忘れずに','left','新幹線 南のりかえ口',sg('l','JR線のりかえ','JR Lines')))]
T1=T0+[g(280,103,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら左、「京葉線」の方へ','gate','新幹線 南のりかえ口',sg('l','京葉線','Keiyo Line','r')))]
H1=H0+[g(256,161,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら左、「京葉線」の方へ','gate','新幹線 南のりかえ口',sg('l','京葉線','Keiyo Line','r')))]
OUTG=lambda **k:g(158,150,0,w=14,th='dome',h=6,gate=.35,st=S('「丸の内南口」の改札を出る','丸いドーム天井のホールに出ます','gate','JR東京駅 丸の内南口',sg('u','丸の内南口','Marunouchi South Exit')),**k)
sp=S('南通路を「丸の内南口」へ','のりかえ改札を出たら そのまま直進','up','1階 南通路',sg('u','丸の内南口','Marunouchi South Exit'))
Ts=T0+[g(280,103,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら直進、「丸の内南口」の方へ','gate','新幹線 南のりかえ口',sg('u','丸の内南口','Marunouchi South Exit'))),g(196,136,0,w=10,th='jr',st=sp),OUTG()]
Hs=H0+[g(256,161,0,w=10,th='jr',gate=.5,st=S('のりかえ改札を通る','通ったら左ななめ前、「丸の内南口」の方へ','gate','新幹線 南のりかえ口',sg('u','丸の内南口','Marunouchi South Exit'))),g(236,146,0,w=10,th='jr',st=S('南通路を「丸の内南口」へ','頭上の黄色い案内「丸の内南口」に沿って進みます','up','1階 南通路',sg('u','丸の内南口','Marunouchi South Exit'))),g(196,141,0,w=10,th='jr'),OUTG()]
J0=[g(244,226,6),g(234,196,6,k='plat',w=10,line='yamanote',st=S('ホームの階段へ','黄色い「丸の内南口」と書かれた所から下ります','up','在来線ホーム',sg('d','丸の内南口','Marunouchi South Exit'))),
    g(226,172,0,k='st',w=6,lay='ES',st=S('階段を下りる','左にせまいエスカレーター、右に広い階段があります','down','在来線ホーム 階段',None)),
    g(217,142,0,w=9,th='jr',st=S('南通路を 丸の内側へ','「丸の内南口」の案内の方へ曲がります','right','1階 南通路',sg('r','丸の内南口','Marunouchi South Exit'))),
    g(196,145,0,w=10,th='jr'),OUTG()]
C0=[g(207,230,13),g(196,184,13,k='plat',w=10,line='chuo',st=S('エスカレーターで下りる','「丸の内南口」と書かれた エスカレーターを選びます','up','中央線ホーム（3階）',sg('d','丸の内南口','Marunouchi South Exit'))),
    g(190,160,0,k='es',w=5,lay='EEL',st=S('左側の エスカレーターで下りる','右側は上り専用です。長い1本で 1階まで下ります','escd','中央線ホーム',None)),
    g(187,146,0,w=9,th='jr',st=S('下りたら 右へ','左は八重洲側。「丸の内南口」の案内の方へ曲がります','right','1階 南通路',sg('r','丸の内南口','Marunouchi South Exit'))),OUTG()]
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
MR=[g(80,256,B2),g(82.6,281,B2,k='plat',w=8,line='marunouchi',st=S('2号車あたりの エスカレーターへ','左にエスカレーター2基、右に階段が 並んでいます','up','丸ノ内線ホーム',sg('u','JR線　丸の内南口','JR Lines','m'))),
    g(84,295,B1,k='es',w=6,lay='EES',st=S('エスカレーターを上る','上がると 左右に改札があります','esc','丸ノ内線ホーム',None)),
    g(84.7,302,B1,w=9,th='metro',st=S('右の「中央改札」へ','「JR線」と書かれた 右側の改札です','right','丸ノ内線 東京駅',sg('r','JR線　中央改札','JR Lines','m'))),
    g(128,289,B1,w=9,th='mstone',gate=.3,fwd=(20,('丸の内地下中央口','JR Lines')),st=S('改札を出て まっすぐ','正面にJRの「丸の内地下中央口」が見えます','gate','丸ノ内線 中央改札',sg('u','JR線','JR Lines','m'))),
    g(85,227.5,B1,w=9,th='mstone',st=S('JRの改札の手前で 右へ','JRの改札には入りません。左の壁ぞいに進みます','right','丸の内地下中央口 前',sg('r','丸の内南口方面','Marunouchi South'))),
    g(73,201,B1,w=10,th='mstone'),
    g(29,184,B1,w=18,th='plaza',wheels=.35,st=S('動輪の広場を通って 奥へ','「丸の内地下南口」の前を過ぎると 広場です。「有楽町方面」へ','right','動輪の広場',sg('l','有楽町方面','For Yurakucho')))]
M1up=[g(100,164.6,B1,w=16,th='plaza',st=S('「M1」の階段へ','地下広場から地上に出ます','left','丸の内地下広場',sg('u','M1　丸の内南口','To street level'))),
     g(124,158,0,k='st',w=5,st=S('階段を上って 地上へ','東京駅の丸の内南口前に出ます','upst','M1 出入口',None))]
CH=[g(-203,155,B2),g(-233,44,B2,k='plat',w=7,line='chiyoda',st=S('1号車側の 改札へ','代々木上原寄りの「二重橋方面改札」へ。目印は「B5」','up','千代田線ホーム',sg('u','出口 B5','Exit B5','m'))),
    g(-238.5,24,B1,k='st',w=6,lay='ES',st=S('改札階へ上がる','階段と エスカレーターが 並んでいます','upst','千代田線ホーム',None)),
    g(-264,-88,B1,w=8,th='metro',gate=.12,st=S('改札を出て 地下通路を直進','「B5」の案内に沿って、日比谷方面へ','gate','二重橋前駅',sg('u','出口 B5　日比谷方面','Exit B5','m')),signs=[(.6,sg('u','出口 B5','Exit B5','m'))]),
    g(-286,-165,B1,w=8,th='metro',signend=sg('l','出口 B5','Exit B5','m'))]
HB=[g(-336,-291,B2),g(-314.4,-217.6,B2,k='plat',w=7,line='mita',st=S('1号車側の 改札へ','西高島平寄りの「皇居外苑方面改札」へ。目印は「B5」','up','三田線 日比谷駅ホーム',sg('u','出口 B5〜B7','Exit B5-B7','m'))),
    g(-310.4,-203.8,B1,k='st',w=6,lay='ES',st=S('改札階へ上がる','階段と エスカレーターが 並んでいます','upst','三田線 日比谷駅ホーム',None)),
    g(-305,-185,B1,w=8,th='metro',gate=.45,st=S('「皇居外苑方面改札」を出る','出たら右へ。「B5」はすぐ近くです','gate','日比谷駅',sg('u','出口 B5','Exit B5','m'))),
    g(-286,-165,B1,w=8,th='metro',signend=sg('r','出口 B5','Exit B5','m'))]
HY=[g(-395.4,-478.2,-16.5),g(-432.8,-453.1,-16.5,k='plat',w=7,line='hibiya',st=S('「日比谷公園方面改札」へ','6号車あたりから。反対側（北千住寄り）の出口からも「B5」へ行けます','up','日比谷線ホーム',sg('u','三田線　有楽町線','Mita / Yurakucho Line','m'))),
    g(-443.6,-445.8,B2,k='es',w=6,lay='ES',st=S('改札階へ上がる','エスカレーターと階段が 並んでいます','esc','日比谷線ホーム',None)),
    g(-447.7,-443,B2,w=8,th='metro'),
    g(-442.7,-435.5,B2,w=8,th='metro',st=S('折り返して 改札へ','中目黒行きで来たら右うしろ、北千住行きなら左うしろです','right','日比谷駅 地下2階',sg('r','日比谷公園方面改札','Hibiya Park Gate','m'))),
    g(-424.4,-447.8,B2,w=10,th='metro',gate=.45,st=S('改札を出たら 左へ','「A7・A8」と書かれた 上り階段へ','gate','日比谷公園方面改札',sg('l','三田線　有楽町線','Mita / Yurakucho Line','m'))),
    g(-418.4,-444.2,B2,w=8,th='metro'),
    g(-407.3,-437.5,B1,k='st',w=6,st=S('階段を上る','車いすの昇降機がある 広い階段です','upst','日比谷駅 地下2階',None)),
    g(-351,-403.7,B1,w=6,th='metro',st=S('通路を 突き当たりまで','白いタイルの通路を まっすぐ','up','日比谷駅 地下1階',sg('u','三田線　有楽町線','Mita / Yurakucho Line','m'))),
    g(-357.7,-392.6,B1,w=7,th='metro',st=S('突き当たりを左へ','すぐに 太い通路に出ます','left','日比谷駅 地下1階',sg('l','三田線　有楽町線','Mita / Yurakucho Line','m'))),
    g(-338,-311,B1,w=8,th='metro',st=S('太い通路に出たら 右へ','三田線の改札の前を通りすぎて、まっすぐ','right','日比谷通りの地下通路',sg('u','有楽町線　出口 B5','Exit B5','m'))),
    g(-307,-193,B1,w=8,th='metro',st=S('そのまま 二重橋前方面へ','有楽町線の改札には入らず「B5」の案内へ直進','up','日比谷通りの地下通路',sg('u','出口 B5','Exit B5','m'))),
    g(-286,-165,B1,w=8,th='metro',signend=sg('r','出口 B5','Exit B5','m'))]
YL=[g(-60,-389,-18),g(-264,-332.5,-18,k='plat',w=8,line='yurakucho',st=S('1号車側の「日比谷方面改札」へ','和光市寄りの端です。左にエスカレーター2基、右に階段','up','有楽町線ホーム',sg('u','出口 B5　日比谷方面','Exit B5','m'))),
    g(-287,-325.5,B1,k='es',w=6,lay='EES',st=S('長いエスカレーターを上る','地下3階から 地下1階まで上がります','esc','有楽町線ホーム',None)),
    g(-338,-311,B1,w=8,th='metro',gate=.3,st=S('改札を出て 日比谷方面へ','「B5」の案内に沿って進みます','gate','有楽町駅',sg('r','出口 B5　二重橋前方面','Exit B5','m'))),
    g(-307,-193,B1,w=8,th='metro',st=S('右へ。二重橋前方面へ直進','日比谷駅の横を通り抜けます','right','日比谷通りの地下通路',sg('u','出口 B5','Exit B5','m'))),
    g(-286,-165,B1,w=8,th='metro',signend=sg('r','出口 B5','Exit B5','m'))]
YL[0]['b5']='right'
CH[0]['b5']='left';HB[0]['b5']='right';HY[0]['b5']='right'
KY=[g(19,-148.2,-18),g(30,-151.2,-18,k='plat',w=9,line='keiyo',st=S('1号車あたりの 上り口へ','いちばん丸の内寄り。階段とエスカレーターが並んでいます','up','京葉線ホーム（地下4階）',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
    g(44,-155,B2,k='es',w=6,lay='SE',st=S('地下2階へ 上がる','ホームから 改札のある階まで上がります','esc','京葉線ホーム',None)),
    g(50,-156.6,B2,w=10,th='keiyo'),
    g(47.9,-164.3,B2,w=10,th='keiyo',st=S('折り返して 改札へ','「京葉地下丸の内口」の案内の方へ','right','京葉線 地下2階',sg('r','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
    g(20,-156.8,B2,w=10,th='keiyo',gate=.45,st=S('改札を出て まっすぐ','「京葉地下丸の内口」です','gate','京葉線 地下2階',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit')))]
YU=[g(-52,-425,0),g(-37,-388,0,k='out',w=6,st=S('「国際フォーラム口」を出る','ICカード専用です。紙のきっぷの方は「京橋口」から','up','JR有楽町駅 国際フォーラム口',None)),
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
 ('chuo','u'):fix(dg(C0+M1[:-1])+dg(south(M1[-1]))),('chuo','s'):street(dg(C0)),
 ('yokosuka','u'):fix(dg(YK[:-1])+dg(south(YK[-1]))),('yokosuka','s'):street(dg(YK[:-1]+M1up)),
 ('sobu','u'):fix(dg(SB[:-1])+dg(south(SB[-1]))),('sobu','s'):street(dg(SB[:-1]+M1up)),
 ('marunouchi','u'):fix(dg(MR[:-1])+dg(south(MR[-1]))),('marunouchi','s'):street(dg(MR[:-1]+M1up)),
 ('keiyo','u'):dg(KY)+dg(keiyo_tail()),
 ('chiyoda','u'):b5(dg(CH)),('mita','u'):b5(dg(HB)),('hibiya','u'):b5(dg(HY)),('yurakucho-metro','u'):b5(dg(YL)),('yurakucho','s'):dg(YU)}
# ---- 段差なし（エレベーターでつなぐ道）。evは かごの中心(x,y)と 着く階の高さで書き、lift() が 入口・出口・降りてすぐの3mに ほどく
EVS=sg('u','エレベーター','Elevator')
def EVT(t,s,place): return S(t,s,'ev',place,None)
def lift(l):
  o=[]
  for i,n in enumerate(l):
    n=c(n)
    if n['k']!='ev': o.append(n);continue
    C=n['p'];q=o[-1];x=o[-2]['p'];y=l[i+1]['p']
    d=math.dist(x[:2],C[:2]);U=((C[0]-x[0])/d,(C[1]-x[1])/d)
    V=max([(U[0],U[1]),(-U[0],-U[1]),(-U[1],U[0]),(U[1],-U[0])],key=lambda v:v[0]*(y[0]-C[0])+v[1]*(y[1]-C[1]))
    R=1.15;q['p']=(round(C[0]-U[0]*R,2),round(C[1]-U[1]*R,2),q['p'][2])
    n['p']=(round(C[0]+V[0]*R,2),round(C[1]+V[1]*R,2),C[2]);n['lay']=dict(c=[round(C[0],2),round(C[1],2)],u=[round(v,4) for v in U],v=[round(v,4) for v in V],fl=n['fl'])
    o.append(n);y=l[i+1];o.append(dict(c(y),p=(round(C[0]+V[0]*(R+3.2),2),round(C[1]+V[1]*(R+3.2),2),C[2]),gate=None,door=None,marks=[],signs=[]));l[i+1]=dict(y,st=None if y.get('st') else y.get('st'))
  return o
GO=S('ホームの エレベーターへ','「エレベーター」の案内の方へ。2階ぶんを まっすぐ降ります','up','在来線ホーム',EVS)
SOU=S('降りたら「丸の内南口」へ','南通路に出ます。黄色い案内の方へ進みます','up','1階 南通路',sg('u','丸の内南口','Marunouchi South Exit'))
ST_E=lambda:street([])
Je=[g(229,175.5,6),g(216,139.3,6,k='plat',w=10,line='yamanote',st=dict(GO,s='階段の先、有楽町寄りにあります。1階まで降ります')),
    g(216,139.3,0,k='ev',fl=('ホーム','1階'),st=EVT('エレベーターで 1階へ','ホームから 改札のある階まで降ります','在来線ホーム')),
    g(212,145,0,w=9,th='jr',st=SOU),g(196,145,0,w=10,th='jr'),OUTG()]
Ce=[g(209,233,13),g(195,187.1,13,k='plat',w=10,line='chuo',st=dict(GO,s='3階のホームから 1階まで降ります',place='中央線ホーム（3階）')),
    g(195,187.1,0,k='ev',fl=('3階 ホーム','1階'),st=EVT('エレベーターで 1階へ','3階のホームから 1階まで降ります','中央線ホーム')),
    g(188,176,0,w=8,th='jr',st=dict(SOU,s='丸の内側の通路を 南へ。「丸の内南口」の案内の方へ',place='1階 丸の内側の通路')),
    g(182.5,146,0,w=8,th='jr',st=S('突き当たりの手前を 右へ','「丸の内南口」の改札が見えます','right','1階 南通路',sg('r','丸の内南口','Marunouchi South Exit'))),OUTG()]
SHG=S('ホームの エレベーターへ','6〜7号車あたりにあります','up','新幹線ホーム',EVS)
SHE=EVT('エレベーターで 下へ','ホームによって 1階か その上のM2階で降ります。どちらも 短いスロープの先は 同じ改札です','新幹線ホーム')
SHS=S('「南のりかえ口」へ','途中に ゆるいスロープがあります。在来線のりかえ口の方へ','up','新幹線 南のりかえ口の手前',sg('u','南のりかえ口','South Transfer Gate'))
Te=[g(286,2,6),g(300.5,50,6,k='plat',w=11,line='tokaido',st=SHG),g(300.5,50,0,k='ev',fl=('ホーム','下の階'),st=SHE),
    g(314.5,91,0,w=9,th='jr',st=SHS)]+[c(n) for n in Ts[4:]]
He=[g(266,58,6),g(277.5,104.5,6,k='plat',w=11,line='tohoku',st=SHG),g(277.5,104.5,0,k='ev',fl=('ホーム','1階'),st=dict(SHE,s='ホームから 改札のある階まで降ります')),
    g(289.5,151,0,w=9,th='jr',st=dict(SHS,s='在来線のりかえ口の方へ。改札は 幅の広い所を通れます'))]+[c(n) for n in Hs[4:]]
NAKA=lambda a:S('改札を出て まっすぐ','「丸の内地下中央口」です。出たら 正面に 丸ノ内線の改札が見えます','gate','丸の内地下中央口',sg('u','丸の内方面','Marunouchi Side'))
# 改札を出た所 → 動輪の広場 → エレベーター1 → 丸の内南口の前
def up1(first): return first+[
    g(85,227.5,B1,w=9,th='mstone',st=S('「丸の内南口方面」へ','左の壁ぞいに 進みます','left','丸の内地下中央口 前',sg('l','丸の内南口方面','Marunouchi South'))),
    g(73,201,B1,w=10,th='mstone'),
    g(81,171,B1,w=14,th='plaza',wheels=.35,st=S('動輪の広場を 左へ','「エレベーター」の案内で 地上へ向かいます','left','動輪の広場',sg('l','エレベーター　丸の内南口','Elevator'))),
    g(95,140,B1,w=8,th='plaza'),
    g(113.4,135.8,B1,w=6,th='mstone',st=S('左手の エレベーターへ','「エレベーター 1」。丸の内南口の前に出ます','left','丸の内地下広場',EVS)),
    g(113.4,135.8,0,k='ev',fl=('地下1階','地上'),st=EVT('エレベーターで 地上へ','東京駅の 丸の内南口の前に出ます','丸の内地下広場')),
    g(121,130.5,0,k='out',w=6,st=S('外に出たら 駅を背に KITTE側へ','白いビルが KITTEです。歩道を右手の広場ぞいに進みます','up','丸の内南口 前',None)),
    g(109,126.5,0,k='out',w=6)]+ST_E()[1:]
CHU=(145.5,285.5)
def chika(first): return up1(first+[
    g(*CHU,B1,k='ev',fl=('地下4階' if len(first)>3 else '地下5階','地下1階'),st=EVT('エレベーターで 地下1階へ','改札のある階まで 上がります','総武地下')),
    g(128,289.5,B1,w=9,th='mstone',gate=.35,st=NAKA(0))])
EP=lambda s:S('4号車あたりの エレベーターへ',s,'up','総武地下ホーム（地下5階）',EVS)
Ye=chika([g(*Yq(130,-2.7),-22),g(*CHU,-22,k='plat',w=10,line='yokosuka',st=EP('ホームの まん中寄り。地下1階まで 1本で上がれます'))])
EB=Yq(98,17)
Se=chika([g(*Yq(131,17),-22),g(*EB,-22,k='plat',w=10,line='yokosuka',st=EP('まず 地下4階まで。途中で もう1回 乗りかえます')),
    g(*EB,B4,k='ev',fl=('地下5階','地下4階'),st=EVT('エレベーターで 地下4階へ','ここは まだ途中の階です','総武地下ホーム')),
    g(*CHU,B4,w=7,th='sobu',st=S('向かいの エレベーターへ','1・2番線側にある エレベーターに乗りかえます（2基 どちらでも）','up','総武地下 コンコース（地下4階）',EVS))])
Me=[g(88,340,B2),g(84.6,310,B2,k='plat',w=8,line='marunouchi',st=S('4号車あたりの エレベーターへ','ホームの まん中寄りです','up','丸ノ内線ホーム',EVS)),
    g(84.6,310,B1,k='ev',fl=('ホーム','改札階'),st=EVT('エレベーターで 改札階へ','降りると すぐ近くに 改札があります','丸ノ内線ホーム')),
    g(84,301.5,B1,w=9,th='metro',st=S('「中央改札」へ','「JR線」と書かれた改札です','left','丸ノ内線 東京駅',sg('l','JR線　中央改札','JR Lines','m'))),
    dict(MR[4],gate=.3)]
Me=up1(Me);Me[5]['st']=MR[5]['st']
KG=S('「京葉地下丸の内口」の改札へ','出て すぐの所で もう一度 エレベーターに乗ります','gate','京葉線 地下2階',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit'))
Ke=[g(128,-177.5,-18),g(95,-169.3,-18,k='plat',w=9,line='keiyo',st=S('4号車あたりの エレベーターへ','ホームの まん中寄り。改札のある 地下2階まで上がります','up','京葉線ホーム（地下4階）',EVS)),
    g(95,-169.3,B2,k='ev',fl=('地下4階','地下2階'),st=EVT('エレベーターで 地下2階へ','改札のある階です','京葉線ホーム')),
    g(56,-158.5,B2,w=9,th='keiyo',st=S('「京葉地下丸の内口」へ','丸の内側へ まっすぐ','up','京葉線 地下2階',sg('u','京葉地下丸の内口','Keiyo Marunouchi Exit'))),
    g(25,-150.5,B2,w=9,th='keiyo',gate=.6,st=KG),
    g(27,-143.2,B2,w=6,th='keiyo',st=S('改札を出たら 右うしろへ','東京ビル（TOKIA）の エレベーターに向かいます','right','地下2階 改札の外',sg('r','東京ビル TOKIA　エレベーター','Elevator'))),
    g(52,-148.6,B2,w=5,th='bldg1'),
    g(57.5,-138.5,B2,w=5,th='bldg1',st=S('左手の エレベーターへ','ビルの中の エレベーターです','left','東京ビル（TOKIA）地下2階',EVS)),
    g(57.5,-138.5,0,k='ev',fl=('地下2階','1階'),st=EVT('エレベーターで 1階へ','地上に出ます。ビルが閉まっている時間は 使えないことがあります','東京ビル（TOKIA）')),
    g(55.8,-146,0,k='out',w=5,st=S('外に出て 右へ','鍛冶橋通りを 皇居の方へ進みます','right','東京ビル（TOKIA）1階',None)),
    g(5,-131,0,k='out',w=6),g(-33,-121,0,k='out',w=6),
    g(-60,-114.3,0,k='x',w=5,st=S('横断歩道を渡る','大名小路を渡って、そのまま 馬場先通りを進みます','up','大名小路の交差点',None)),
    g(-146,-90.5,0,k='out',w=6,st=S('馬場先通りを まっすぐ','右手の歩道を 約90m','up','馬場先通り',None)),
    g(-152,-89,0,k='out',w=6)]+[c(n) for n in street([])[9:]]
Ke[-len(street([])[9:])]['st']=S('左へ。馬場先通りを渡る','渡って右側の建物が 丸の内二重橋ビル','left','馬場先通り',None)
Ie=[g(-341.5,-310,B2),g(-326.6,-259,B2,k='plat',w=7,line='mita',st=S('ホームの エレベーターへ','ホームの まん中寄りです','up','三田線 日比谷駅ホーム',EVS)),
    g(-326.6,-259,B1,k='ev',fl=('ホーム','改札階'),st=EVT('エレベーターで 改札階へ','改札のある 地下1階まで上がります','三田線 日比谷駅ホーム')),
    g(-318.5,-233,B1,w=8,th='metro',gate=.55,st=S('改札を出て「B5」の方へ','二重橋前方面へ。「B5」の案内に沿って進みます','gate','日比谷駅',sg('u','出口 B5','Exit B5','m'))),
    g(-307,-193,B1,w=8,th='metro'),
    g(-286,-165,B1,w=8,th='metro',signend=sg('r','出口 B5','Exit B5','m')),
    g(-269,-169.2,B1,w=6,th='metro',st=S('「B5」の エレベーターへ','丸の内二重橋ビルの地下入口です。エスカレーターのそばの エレベーターで 1階へ','right','B5出口',EVS)),
    g(-269,-169.2,0,k='ev',fl=('地下1階','1階'),st=EVT('エレベーターで 1階へ','東京會舘と 同じ建物の中です','丸の内二重橋ビル')),
    ]+[c(n) for n in b5([{}])[3:]]
ROUTES.update({(k,'e'):lift(dg(l)) for k,l in dict(jr=Je+ST_E(),chuo=Ce+ST_E(),tokaido=Te+ST_E(),tohoku=He+ST_E(),yokosuka=Ye,sobu=Se,marunouchi=Me,keiyo=Ke,mita=Ie).items()})
def build(l):
  P=[n['p'] for n in l]; rooms=[];stairs=[];steps=[];legs=[];d=0;gates=[];doors=[];signs=[];extra=[];marks=[]
  u=lambda a,b:((b[0]-a[0])/math.dist(a[:2],b[:2]),(b[1]-a[1])/math.dist(a[:2],b[:2]))
  for i in range(1,len(l)):
    n=l[i];a,b=P[i-1],P[i]
    if n['k']=='ev':
      q=n['lay']
      if n.get('st'): steps.append(dict(n['st'],d=round(d,1)))
      legs.append(['ev','jr',round(d,1),2.4,2.7,3,'',0,q]);d+=2.4
      for p,v in((a,q['u']),(b,q['v'])): stairs.append(['ev',[p[0]-v[0]*.3,p[1]-v[1]*.3,p[2]],[p[0]+v[0]*.3,p[1]+v[1]*.3,p[2]],2.7,3])
      continue
    L=math.dist(a[:2],b[:2]);U=u(a,b)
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
        if l[i-1]['k']=='ev': t=7/L # エレベーターの真ん前に看板が来ないように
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
      if i>2 and l[i-2]['k']=='ev' and l[i-1]['k']=='room' and not ang(u(P[i-2],a)): q=q.union(LineString([P[i-2][:2],a[:2],b[:2]]).buffer(n['w']/2,cap_style='flat',join_style='mitre')) # 降りてすぐの ゆるい折れ目をうめる
      if n.get('stub'):
        V=(-U[1],U[0]) # 左
        c0=(b[0],b[1]);c1=(b[0]+V[0]*12,b[1]+V[1]*12); q=q.union(LineString([c0,c1]).buffer(3.5,cap_style='flat'))
        signs.append([round(b[0]+V[0]*7,2),round(b[1]+V[1]*7,2),a[2],*V,H,sg('u',*n['stub'][1])])
      if n.get('fwd'): # 曲がらずに進んだ先にある改札（入らない）
        F=n['fwd'][0]; q=q.union(LineString([b[:2],(b[0]+U[0]*F,b[1]+U[1]*F)]).buffer(n['w']/2,cap_style='flat'))
        gates.append([round(b[0]+U[0]*F*.55,2),round(b[1]+U[1]*F*.55,2),a[2],*U,n['w'],round(d,1),'jr'])
        signs.append([round(b[0]+U[0]*F*.45,2),round(b[1]+U[1]*F*.45,2),a[2],*U,H,sg('u',*n['fwd'][1])])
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
