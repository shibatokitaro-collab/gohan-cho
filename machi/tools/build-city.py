"""Overture Maps の GeoJSON から machi/city.json を作る。
データ: Overture Maps 2026-12-16.0（© OpenStreetMap contributors, ODbL）。取得は tools/fetch.py
使い方: python build-city.py <geo> <ring> <出力 city.json>
  <geo>  … 街の中心部（building, building_part, segment, land_use, land, infrastructure, water の .geojson）
  <ring> … 遠景用に広めにとったもの（building, land_use の .geojson）
座標: 東京駅前を原点に x=東, y=南。単位は 0.1m の整数。"""
import sys, json, math, random, collections
from shapely.geometry import shape, Polygon, LineString, Point, box
from shapely.ops import unary_union, linemerge, substring, transform
from shapely.strtree import STRtree
from shapely import make_valid

geo, ring, out = sys.argv[1:4]
random.seed(7)
LON, LAT, KX, KY = 139.765, 35.6812, 90440, 110950
tr = lambda g: transform(lambda x, y, z=None: ((x - LON) * KX, (LAT - y) * KY), g)
load = lambda t, d=geo: [(make_valid(tr(shape(f['geometry']))), f['properties']) for f in json.load(open(f'{d}/{t}.geojson'))['features']]
name = lambda p: (p.get('names') or {}).get('primary') or ''
R = lambda v: round(v * 10)
AREA = box(-810, -750, 810, 850)

def polys(g, mn=1.0):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g] if g.area > mn else []
    return [p for h in getattr(g, 'geoms', []) for p in polys(h, mn)]
def lines(g, mn=1.0):
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g] if g.length > mn else []
    return [p for h in getattr(g, 'geoms', []) for p in lines(h, mn)]
def flat(cs):
    o = []
    for c in cs: o += [R(c[0]), R(c[1])]
    return o
def rings(p, tol=.15):
    q = p.simplify(tol)
    if q.is_empty or q.geom_type != 'Polygon': q = p
    q = Polygon(q.exterior, [h for h in q.interiors if Polygon(h).area > 2])
    return [flat(list(r.coords)[:-1]) for r in [q.exterior, *q.interiors]]

# ---- 建物 ----
H = {'TOFROM YAESU TOWER': 249, '東京ミッドタウン八重洲': 240, '新大手町ビルヂング': 37, '日本銀行': 17, '有楽町マリオン': 64,
     'ザ・ペニンシュラ東京': 112, '清水建設': 106, 'グランルーフ': 11, '東京駅一番街': 5, '皇居三の丸尚蔵館': 12, '大手門': 13, '三菱一号館': 16, '皇宮警察本部坂下護衛署 大手門警備派出所': 5}
STYLE = {'東京駅丸の内駅舎': 3, '三菱一号館': 3, '明治生命館': 4, '日本銀行': 4, '三井本館': 4, '本館': 4, '日本工業倶楽部会館': 4,
         'JPタワー': 0, '丸の内ビルディング': 2, '新丸の内ビルディング': 2, '東京国際フォーラム': 1, 'ガラス棟': 0, '大手門': 6, '皇宮警察本部坂下護衛署 大手門警備派出所': 6}
B = load('building')
parts = collections.defaultdict(list)
for g, p in load('building_part'): parts[p['building_id']].append((g, p))
def num(p): 
    if p['height']: return p['height']
    n = p['num_floors']
    return n * 4.2 + 2 if n and n >= 8 else n * 3.8 + 1 if n else None
bl, roofs, solid, est = [], [], [], 0
def style(nm, h, area, c, r):
    if nm in STYLE: return STYLE[nm]
    if c.x < -430 and c.y < 330: return 6
    if h > 75: return r.choice([0, 0, 0, 2, 2, 1])
    if h > 22 and area > 700: return r.choice([1, 1, 2, 0])
    return 5
guess = False
def add(g, h, mn, st, nm, seed, rs=0, rh=0):
    seed += 1000 * guess   # 1000以上 = 高さは推定
    for p in polys(g.intersection(AREA), 6):
        bl.append([R(h), R(mn), st, seed, nm, rs, R(rh), *rings(p)])
        if mn < 3: solid.append(p)
named = [g for g, p in B if name(p) and p['class'] != 'roof']; ntr = STRtree(named)
dup = lambda g: any(named[i].intersection(g).area > .7 * g.area for i in ntr.query(g))   # 同じ建物が名なしで二重に入っている
RS = {'pyramidal': 1, 'dome': 2, 'gabled': 3, 'hipped': 3}
for g, p in B:
    if p['level'] is not None and p['level'] < 0: continue
    if not g.intersects(AREA): continue
    nm, c, r = name(p), g.centroid, random.Random(p['id'])
    seed = r.randrange(1000)
    if not nm and p['class'] != 'roof' and dup(g): continue
    if p['class'] == 'roof':
        roofs.append((g, p)); continue
    h = H.get(nm) or num(p)
    ps = parts[p['id']]
    guess = h is None and not ps
    if h is None:
        est += not ps
        h = None if ps else (r.uniform(5, 9) if c.x < -430 and c.y < 330 else r.uniform(26, 44) if g.area > 900 else r.uniform(18, 34) if g.area > 220 else r.uniform(10, 27))
    if not ps:
        add(g, h, 0, style(nm, h, g.area, c, r), nm, seed); continue
    hs = [num(q) or h or 30 for _, q in ps]
    top = max(hs + [h or 0]); st = style(nm, top, g.area, c, r)
    U = unary_union([q for q, _ in ps]); cover = U.intersection(g).area / g.area
    if h and h > max(hs) and cover > .8:  # 外形にだけ正しい高さがある
        k = hs.index(max(hs)); hs[k] = h
    station = nm == '東京駅丸の内駅舎'
    if not station and (h or cover < .9):
        base = h or min(31, min(hs))
        add(g.difference(U), base, 0, st, nm, seed)
    tall = Polygon()   # 高い部分から順に、重なりを抜いて置く（壁の二重描きを防ぐ）
    for (q, qp), qh in sorted(zip(ps, hs), key=lambda t: -t[1]):
        if not station:
            q0, q = q, q.difference(tall)
            if not qp['min_height']: tall = tall.union(q0)
        add(q, qh, qp['min_height'] or 0, st, nm, seed, RS.get(qp['roof_shape'], 0), qp['roof_height'] or 0)
BU = unary_union(solid)

# ---- 線を高さとトンネルで切り分ける ----
def pieces(g, p):
    cuts = {0.0, 1.0}; lv = p['level_rules'] or []; fl = (p['road_flags'] or []) + (p['rail_flags'] or [])
    for r in lv + fl:
        if r['between']: cuts |= set(r['between'])
    cs = sorted(cuts)
    for a, b in zip(cs, cs[1:]):
        m = (a + b) / 2; on = lambda r: not r['between'] or r['between'][0] <= m <= r['between'][1]
        L = max([r['value'] for r in lv if on(r)] or [0]); F = {v for r in fl if on(r) for v in r['values']}
        s = substring(g, a, b, normalized=True)
        if s.length > .5: yield s, L, F
W = {'motorway': 9, 'trunk': 11, 'primary': 11, 'secondary': 9.5, 'tertiary': 7.5, 'unclassified': 6.5, 'residential': 6, 'service': 4.2}
road, high, ped, plaza, cross, net, rail = [], [], [], [], [], [], []
for ln in load('segment'):
    g, p = ln
    if g.geom_type != 'LineString': continue
    cl = p['class']
    one = any(a['access_type'] == 'denied' and (a.get('when') or {}).get('heading') == 'backward' and not (a['when'].get('mode')) for a in p['access_restrictions'] or [])
    for s, L, F in pieces(g, p):
        if not s.intersects(AREA): continue
        if cl == 'standard_gauge':
            if L >= 1 and 'is_tunnel' not in F: rail.append((s, name(p)))
        elif L < 0 or 'is_tunnel' in F: continue
        elif cl in W:
            if p['subclass'] in ('parking_aisle', 'driveway'): continue
            w = W[cl] * (1 if one or cl in ('service', 'residential', 'unclassified') else 1.45)
            if cl == 'motorway': high.append((s, L or 1))
            else:
                road.append((s, w))
                if cl != 'service': net.append((s, w, one, cl, name(p)))
        elif cl in ('footway', 'pedestrian', 'path') and L == 0:
            if p['subclass'] == 'crosswalk': cross.append(s)
            if cl == 'pedestrian': plaza.append(s.buffer(4))
            ped.append(s)
# 道路面
RU = unary_union([s.buffer(w / 2) for s, w in road]).buffer(5).buffer(-5).difference(BU.buffer(1.6)).intersection(AREA)
RU = RU.buffer(-.8).buffer(.8)

# ---- 水・緑・広場 ----
wat = unary_union([g for g, p in load('water') if p['class'] in ('moat', 'pond', 'river', 'water') and 'Polygon' in g.geom_type]).intersection(AREA)
bridge = unary_union([s.buffer(2.5) for s in ped] + [g for g, p in load('infrastructure') if p['class'] == 'bridge' and 'Polygon' in g.geom_type])
wat = unary_union(polys(wat.difference(RU.buffer(3)).difference(bridge.buffer(.5)).difference(BU), 15))
LU, LA, IN = load('land_use'), load('land'), load('infrastructure')
pg = lambda src, *cl: unary_union([g.buffer(0) for g, p in src if p['class'] in cl and 'Polygon' in g.geom_type])
land = AREA.difference(wat).difference(RU)
grass = pg(LU, 'grass', 'garden').union(pg(LA, 'grassland', 'scrub'))
wood = pg(LA, 'forest', 'wood')
paths = unary_union([s.buffer(1.3) for s in ped])
palace = Polygon([(-810, -750), (-400, -750), (-395, -330), (-330, -250), (-300, 100), (-420, 480), (-810, 480)])
park = pg(LU, 'park')
wood = wood.intersection(land).difference(BU).difference(paths)
grass = grass.intersection(land).difference(BU).difference(paths).difference(wood)
stone = unary_union([pg(LU, 'plaza', 'pedestrian'), *plaza]).intersection(land).difference(grass).difference(wood)
gravel = palace.union(park).intersection(land).difference(grass).difference(wood).difference(stone)
walk = land.difference(grass).difference(wood).difference(stone).difference(gravel)
def layer(g, tol=.2, mn=3): return [rings(p, tol) for p in polys(g, mn)]
nd = unary_union([s.buffer(w / 2 + 2) for s, w, one, cl, nm in net if nm in ('丸の内仲通り', '大手町仲通り')])
ground = dict(road=layer(RU.difference(nd)), pave=layer(RU.intersection(nd)), walk=layer(walk), stone=layer(stone), gravel=layer(gravel), grass=layer(grass), wood=layer(wood, .4), water=layer(wat))

# ---- 鉄道の高架 ----
plats = [(g, p) for g, p in IN if p['class'] == 'platform' and 'Polygon' in g.geom_type and p['level'] == 1]
chuo = [s for s, n in rail if n == '中央本線']; low = [s for s, n in rail if n != '中央本線']
p12 = [g for g, p in plats if '1・2番線' in name(p)]; prest = [g for g, p in plats if '1・2番線' not in name(p)]
station = unary_union([g for g, p in B if name(p) == '東京駅丸の内駅舎']).buffer(1)
V1 = unary_union([s.buffer(2.6) for s in low] + prest).buffer(3).buffer(-3).intersection(AREA).difference(station)
V2 = unary_union([s.buffer(2.6) for s in chuo] + p12).buffer(3).buffer(-3).intersection(AREA).difference(station)
under = RU.buffer(3.5).union(paths)
vbase = V1.buffer(-1).difference(under).difference(BU)
hw = unary_union([s.buffer(5) for s, _ in high]).intersection(AREA)
decks = [[65, 53, layer(V1, .2)], [130, 120, layer(V2, .2)], [125, 112, layer(hw, .2)]]
pil = []
for src, top, step in ((chuo, 120, 22), ([s for s, _ in high], 112, 28)):
    for s in lines(linemerge(src)) if src else []:
        d = 5
        while d < s.length:
            q = s.interpolate(d); d += step
            if AREA.contains(q) and not RU.contains(q) and not BU.contains(q) and all(math.hypot(q.x * 10 - a[0], q.y * 10 - a[1]) > 70 for a in pil): pil.append([R(q.x), R(q.y), top])
tracks = []
def stitch(ls, y, tag):
    for s in lines(linemerge(ls) if len(ls) > 1 else ls[0]):
        s = s.intersection(AREA)
        for t in lines(s, 60): tracks.append([tag, y, flat(t.simplify(.1).coords)])
by = collections.defaultdict(list)
for s, n in rail: by[n].append(s)
TAG = {'東海道新幹線': 'tokaido-s', '東北新幹線': 'tohoku-s', '中央本線': 'chuo', 'Yamanote-Linie': 'yamanote', 'Keihin-Tōhoku-Linie': 'keihin', '東海道本線': 'tokaido', '東北本線': 'tokaido'}
for n, ls in by.items(): stitch(ls, 130 if n == '中央本線' else 65, TAG.get(n, ''))

rf = []
for g, p in roofs:
    onV2 = g.intersection(V2).area > .4 * g.area; onV1 = g.intersection(V1).area > .3 * g.area
    y = 18.5 if onV2 else 11.8 if onV1 else (p['height'] or 4.5 + 4 * max(0, p['level'] or 0))
    for q in polys(g.intersection(AREA), 6): rf.append([R(y), 1 if onV1 or onV2 else 0, *rings(q)])

# ---- 車線・横断歩道・歩く道 ----
deg = collections.Counter(); key = lambda c: (round(c[0]), round(c[1]))
for s, *_ in net: deg[key(s.coords[0])] += 1; deg[key(s.coords[-1])] += 1
XU = unary_union([s.buffer(3.2) for s in cross]) if cross else Polygon()
marks = []
big = {'trunk', 'primary', 'secondary', 'tertiary'}
nodes = [Point(k) for k, v in deg.items() if v > 2]; ntree = STRtree(nodes)
node_zone = unary_union([n.buffer(8) for n in nodes])
for s, w, one, cl, nm in net:
    if cl not in big: continue
    n = max(1, round(w / 3.3)); offs = [(-w / 2 + w / n * k, k) for k in range(1, n)]
    for o, k in offs:
        try: l = s if abs(o) < .05 else s.offset_curve(o)
        except Exception: continue
        kind = 1 if not one and abs(o) < .6 else 0      # 1=中央線
        for t in lines(l.intersection(RU).difference(XU).difference(node_zone), 6): marks.append([kind, flat(t.simplify(.1).coords)])
zebra = []
for s in cross:
    for t in lines(s.intersection(RU), 3): zebra.append(flat([t.coords[0], t.coords[-1]]))
walks = []
ok = land.difference(BU.buffer(.6)).union(RU).union(XU)
for t in lines(linemerge([l for s in ped for l in lines(s.intersection(ok))]), 45): walks.append(flat(t.simplify(.3).coords))
cars = [[R(w), int(one), 1 if cl in big else 0, nm, flat(s.simplify(.1).coords)] for s, w, one, cl, nm in net]

# ---- 街灯・木・ベンチなど ----
free = unary_union([walk, stone, gravel]).difference(unary_union([V1, V2]).buffer(1))
def sparse(pts, d):
    seen = {}; o = []
    for x, y in pts:
        k = (int(x // d), int(y // d))
        if any(math.hypot(x - a, y - b) < d for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in seen.get((k[0] + i, k[1] + j), [])): continue
        seen.setdefault(k, []).append((x, y)); o.append((x, y))
    return o
def along(step, start, cond, gap):
    o = []
    for s, w, one, cl, nm in net:
        if not cond(cl, nm): continue
        for sd in (1, -1):
            try: l = s.offset_curve(sd * (w / 2 + gap))
            except Exception: continue
            for t in lines(l, 8):
                d = start
                while d < t.length: q = t.interpolate(d); o.append((q.x, q.y)); d += step
    return o
from shapely.prepared import prep
pf, pn = prep(free), prep(BU.buffer(1.2).union(RU.buffer(.4)).union(XU.buffer(1)))
good = lambda ps: [(x, y) for x, y in ps if pf.contains(Point(x, y)) and not pn.contains(Point(x, y))]
lamps = sparse(good(along(30, 6, lambda c, n: c != 'residential' or n, 1.0)), 17)
real = [(g.x, g.y) for g, p in LA if p['class'] == 'tree' and AREA.contains(g) and not BU.contains(g) and not RU.contains(g)]
for g, p in LA:
    if p['class'] == 'tree_row':
        d = 0
        while d < g.length: q = g.interpolate(d); d += 8; real.append((q.x, q.y))
green = {'丸の内仲通り', '日比谷通り', '行幸通り', '八重洲通り', '大名小路', '内堀通り', '大手町仲通り', 'さくら通り', '馬場先通り', '中央通り', '永代通り'}
street = [q for q in good(along(11, 2.5, lambda c, n: n in green, 1.5)) if all(math.hypot(q[0] - a, q[1] - b) > 7 for a, b in real) and all(math.hypot(q[0] - a, q[1] - b) > 3 for a, b in lamps)]
street = sparse(street, 8)
def scatter(area, dens, d):
    o = []
    for p in polys(area, 20):
        a, b, c, e = p.bounds; pp = prep(p)
        for _ in range(int((c - a) * (e - b) * dens)):
            x, y = random.uniform(a, c), random.uniform(b, e)
            if pp.contains(Point(x, y)): o.append((x, y))
    return sparse(o, d)
woods = scatter(wood, .02, 6.5)
lawn = scatter(grass.intersection(palace).buffer(-2), .006, 11)   # 皇居まわりの松
trees = [[R(x), R(y), k] for k, L in ((0, real), (0, street), (1, woods), (2, lawn)) for x, y in L]
furn = [[k, R(g.x), R(g.y)] for g, p in IN for k, c in enumerate(['bench', 'vending_machine', 'post_box', 'bus_stop', 'traffic_signals', 'fountain']) if p['class'] == c and g.geom_type == 'Point' and AREA.contains(g) and (p.get('level') or 0) >= 0 and not BU.contains(g)]
hedge = [h for g, p in IN if p['class'] == 'hedge' for h in layer((g if 'Polygon' in g.geom_type else g.buffer(.5)).intersection(land).difference(BU), .1, .5)]

# ---- 遠景 ----
far = []
for g, p in load('building', ring):
    if g.area < 260 or AREA.contains(g.centroid) or p['class'] == 'roof': continue
    r = g.minimum_rotated_rectangle
    if r.geom_type != 'Polygon': continue
    c = list(r.exterior.coords); a = math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]); b = math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1])
    h = num(p) or random.uniform(9, 34); dist = math.hypot(g.centroid.x, g.centroid.y)
    if dist > 2500 or (dist > 1500 and h < 28 and g.area < 700): continue
    far.append([round(g.centroid.x), round(g.centroid.y), round(a), round(b), round(math.degrees(math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]))), round(h)])
farG = unary_union([g.buffer(0) for g, p in load('land_use', ring) if p['class'] in ('park', 'garden', 'grass') and 'Polygon' in g.geom_type] + [g.buffer(0) for g, p in load('land', ring) if p['class'] in ('forest', 'wood') and 'Polygon' in g.geom_type]).difference(AREA).intersection(box(-2500, -2500, 2500, 2500))
farW = unary_union([g for g, p in load('water') if p['class'] in ('moat', 'river') and 'Polygon' in g.geom_type]).difference(AREA)

city = dict(area=[-810, -750, 810, 850], buildings=bl, roofs=rf, ground=ground, decks=decks, vbase=layer(vbase, .2), pillars=pil, tracks=tracks,
            platforms=[[130 if '1・2番線' in name(p) else 65, *rings(q)] for g, p in plats for q in polys(g)],
            marks=marks, zebra=zebra, walks=walks, cars=cars, lamps=[[R(x), R(y)] for x, y in lamps], trees=trees, furn=furn, hedge=hedge,
            far=far, farGreen=layer(farG.simplify(4), 4, 800), farWater=layer(farW, 1, 100))
json.dump(city, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('推定の高さ', est, {k: len(v) if hasattr(v, '__len__') else v for k, v in city.items()}, {k: len(v) for k, v in ground.items()})
print('tracks', [(t[0], len(t[2]) // 2, round(LineString(list(zip(t[2][::2], t[2][1::2]))).length / 10)) for t in tracks])
#print('木', len(real), len(street), len(woods), len(lawn))
