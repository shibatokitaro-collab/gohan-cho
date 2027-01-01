"""Blender（bpy）で小物を造形し、陰影(AO)を頂点カラーに焼いて props.js に書き出す。
使い方: python3 props_blender.py <出力フォルダ>    （pip install bpy）"""
import bpy,bmesh,math,sys,json,base64,random
import numpy as np
from mathutils import Vector,Matrix
OUT=sys.argv[1]; random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.samples=48; sc.cycles.device='CPU'
wd=bpy.data.worlds.new('w'); sc.world=wd
MATS={}
def lin(h): 
  c=[int(h[i:i+2],16)/255 for i in(1,3,5)]; return [x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c]
def mat(h,tint=0,glow=0):
  k=(h,tint,glow)
  if k not in MATS: m=bpy.data.materials.new(f'{h}{tint}{glow}'); m['c']=lin(h);m['t']=tint;m['g']=glow; MATS[k]=m
  return MATS[k]
def fin(o,m,bev=0,seg=2,smooth=False):
  o.data.materials.clear(); o.data.materials.append(m)
  if bev: b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=seg;b.limit_method='ANGLE'
  if smooth: o.data.shade_smooth()
  PARTS.append(o); return o
def cube(c,s,m,bev=0,rot=(0,0,0),seg=2):
  bpy.ops.mesh.primitive_cube_add(size=1,location=c,rotation=rot); o=bpy.context.object;o.scale=s
  bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return fin(o,m,bev,seg)
def cyl(c,r,h,m,rot=(0,0,0),v=16,r2=None,bev=0,smooth=True):
  if r2 is None: bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=h,location=c,rotation=rot,vertices=v)
  else: bpy.ops.mesh.primitive_cone_add(radius1=r,radius2=r2,depth=h,location=c,rotation=rot,vertices=v)
  o=fin(bpy.context.object,m,bev)
  if smooth: o.data.shade_smooth_by_angle(angle=math.radians(40)) if hasattr(o.data,'shade_smooth_by_angle') else None
  return o
def sph(c,r,m,s=(1,1,1),sub=2):
  bpy.ops.mesh.primitive_ico_sphere_add(radius=r,location=c,subdivisions=sub);o=bpy.context.object;o.scale=s
  bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); return fin(o,m,smooth=True)
def torus(c,R,r,m,rot=(0,0,0),a=24,b=8):
  bpy.ops.mesh.primitive_torus_add(location=c,rotation=rot,major_radius=R,minor_radius=r,major_segments=a,minor_segments=b); return fin(bpy.context.object,m,smooth=True)
def limb(pts,m,sub=1):
  """骨の折れ線 [(点,太さ)] に肉づけ（スキンモディファイア）"""
  me=bpy.data.meshes.new('l');me.from_pydata([p for p,_ in pts],[(i,i+1) for i in range(len(pts)-1)],[]);o=bpy.data.objects.new('l',me);sc.collection.objects.link(o)
  o.modifiers.new('s','SKIN')
  for v,(_,r) in zip(me.skin_vertices[0].data,pts): v.radius=(r,r) if not isinstance(r,tuple) else r
  me.skin_vertices[0].data[0].use_root=True
  s=o.modifiers.new('ss','SUBSURF');s.levels=sub;s.render_levels=sub
  return fin(o,m,smooth=True)
def lathe(prof,m,c=(0,0,0),v=16):
  P=[];F=[];n=len(prof)
  for i in range(v):
    a=i/v*math.tau
    for r,z in prof: P.append((c[0]+r*math.cos(a),c[1]+r*math.sin(a)*.72 if m.get('sq') else c[1]+r*math.sin(a),c[2]+z))
  for i in range(v):
    for j in range(n-1): a=i*n+j;b=((i+1)%v)*n+j;F.append((a,b,b+1,a+1))
  me=bpy.data.meshes.new('x');me.from_pydata(P,[],F);o=bpy.data.objects.new('x',me);sc.collection.objects.link(o);return fin(o,m,smooth=True)
EXP={}
def done(name,ground=True,dist=1.0,lo=.42):
  global PARTS
  bpy.ops.object.select_all(action='DESELECT')
  dg=bpy.context.evaluated_depsgraph_get(); bm=bmesh.new(); ms=[]
  for o in PARTS:
    me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world)
    mt=o.data.materials[0]
    if mt not in ms: ms.append(mt)
    sm=[p.use_smooth for p in me.polygons]
    b2=bmesh.new();b2.from_mesh(me)
    for f in b2.faces: f.material_index=ms.index(mt)
    b2.to_mesh(me);b2.free(); bm.from_mesh(me)
  for o in PARTS: bpy.data.objects.remove(o)
  me=bpy.data.meshes.new(name);bm.to_mesh(me);bm.free()
  for m in ms: me.materials.append(m)
  o=bpy.data.objects.new(name,me);sc.collection.objects.link(o)
  t=o.modifiers.new('t','TRIANGULATE');bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.modifier_apply(modifier='t');me=o.data
  gp=None
  if ground: bpy.ops.mesh.primitive_plane_add(size=60,location=(0,0,-.002));gp=bpy.context.object
  o.select_set(True);bpy.context.view_layer.objects.active=o
  if gp: gp.select_set(False)
  at=me.color_attributes.new('ao','FLOAT_COLOR','CORNER');me.color_attributes.active_color=at
  wd.light_settings.distance=dist
  sc.render.bake.target='VERTEX_COLORS'
  bpy.ops.object.bake(type='AO')
  n=len(me.loops);ao=np.empty(n*4,np.float32);me.color_attributes['ao'].data.foreach_get('color',ao);ao=ao.reshape(-1,4)[:,0]
  co=np.empty(len(me.vertices)*3,np.float32);me.vertices.foreach_get('co',co);co=co.reshape(-1,3)
  vi=np.empty(n,np.int32);me.loops.foreach_get('vertex_index',vi)
  nr=np.array([c.vector[:] for c in me.corner_normals],np.float32)
  mi=np.repeat([p.material_index for p in me.polygons],3)
  C=np.array([list(m['c']) for m in ms],np.float32)[mi];T=np.array([m['t']+2*m['g'] for m in ms])[mi]
  a=np.where(T>=2,1,lo+(1-lo)*np.clip(ao,0,1))[:,None]; C=C*a
  s=np.clip(C,0,1);s=np.where(s<=.0031308,s*12.92,1.055*s**(1/2.4)-.055)
  p=co[vi]; rec=np.c_[np.round(p[:,0]*500),np.round(p[:,2]*500),np.round(-p[:,1]*500),np.round(nr[:,0]*120),np.round(nr[:,2]*120),np.round(-nr[:,1]*120),np.round(s*255),T].astype(int)
  U,inv=np.unique(rec,axis=0,return_inverse=True);inv=inv.reshape(-1)
  b=lambda x:base64.b64encode(x.tobytes()).decode()
  EXP[name]=dict(p=b(U[:,:3].astype('<i2')),n=b(np.c_[U[:,3:6],U[:,3]*0].astype('i1')),c=b(U[:,6:10].astype('u1')),i=b(inv.astype('<u2' if len(U)<65536 else '<u4')))
  assert len(U)<65536,name
  print(name,len(U),len(inv)//3,flush=True)
  if gp: bpy.data.objects.remove(gp)
  bpy.data.objects.remove(o);PARTS=[]
PARTS=[]
K='#1d2026';WH='#e9eaea';GL='#1b2a33';ST='#b9bec2'
# ---- 人
def person(name,kind,skin='#e2b18f',top='#23293a',leg='#1d2130',hair='#17120f',walk=1):
  sk=mat(skin);tp=mat(top,1 if kind!='suit' else 0);lg=mat(leg);hr=mat(hair)
  f=.24*walk
  if kind=='dress':
    lathe([(.12,1.42),(.165,1.34),(.17,1.2),(.125,1.04),(.17,.92),(.25,.7),(.31,.5),(.3,.49),(.12,.6)],mat(top,1),v=18)
    for s,y in((1,f*.7),(-1,-f*.7)): limb([((.075*s,0,.6),.06),((.075*s,y*.5,.42),.05),((.07*s,y,.09),.032)],sk); cube((.07*s,y+.05,.035),(.07,.2,.05),mat('#7c1a2c'),.02)
    sph((0,-.02,1.65),.135,hr,(1,1.05,1.05)); sph((0,-.13,1.68),.075,hr)
    sph((.25,.02,.78),.075,mat('#d8b46a'),(1.2,.5,1))
  else:
    lathe([(.09,1.46),(.19,1.42),(.215,1.3),(.19,1.1),(.175,.95),(.185,.86),(.1,.85)],tp,v=16)
    for s,y in((1,f),(-1,-f)): limb([((.09*s,0,.9),.1),((.09*s,y*.62,.5),.072),((.085*s,y,.1),.055)],lg); cube((.085*s,y+.05,.045),(.1,.27,.09),mat(K),.035)
    sph((0,-.02,1.665),.13,hr,(1,1.08,1.02))
    if kind=='suit': cube((0,.135,1.3),(.09,.02,.24),mat('#f2f2f0'),.005);cube((0,.15,1.27),(.035,.015,.22),mat('#c9ccd4'),.003)
    if kind=='bag': cube((0,-.2,1.2),(.3,.17,.42),mat('#33404a'),.06)
  for s,y in((1,-f*.8),(-1,f*.8)):
    limb([((.2*s,0,1.36),.06),((.245*s,y*.3,1.1),.048),((.24*s,y+.04,.88),.036)],sk if kind=='dress' else tp); sph((.24*s,y+.05,.83),.045,sk,sub=1)
  cyl((0,0,1.49),.05,.12,sk); sph((0,.015,1.625),.115,sk,(.92,1,1.18))
  done(name,dist=.6)
person('suit','suit');person('dress','dress',top='#ffffff');person('casual','casual',top='#ffffff',leg='#3b4250');person('bag','bag',top='#ffffff',leg='#4c4a45',hair='#2c1d14')
person('stand','casual',top='#ffffff',leg='#2a2c31',walk=.15)
# ---- 電車（1両20m・y方向）
def car(name,shin):
  body=mat('#f3f5f7' if shin else '#d5d9dc');W=3.2 if shin else 2.9
  cube((0,0,1.75),(W,19.6,2.9 if not shin else 2.7),body,.32,seg=4)
  cube((0,0,3.28),(1.9,14,.22),mat('#9ba1a6'),.06)
  for s in(1,-1):
    x=s*(W/2+.005)
    if shin:
      cube((x,0,1.12),(.03,19,.16),mat('#ffffff',1))
      for i in range(13): cube((x,-7.2+i*1.2,2.0),(.03,.62,.52),mat(GL),.012)
      for y in(-8.9,8.9): cube((x,y,1.6),(.035,.85,1.95),mat('#c9d1d8'),.012);cube((x+.01*s,y,2.05),(.035,.3,.5),mat(GL),.01)
    else:
      cube((x,0,1.0),(.03,19,.42),mat('#ffffff',1));cube((x,0,2.86),(.03,19,.16),mat('#ffffff',1))
      for i in range(4):
        y=-7.35+i*4.9
        for q in(-.34,.34): cube((x+.01*s,y+q,1.55),(.03,.64,2.0),mat('#e4e7e9'),.012);cube((x+.022*s,y+q,1.95),(.03,.46,.85),mat(GL),.01)
        if i<3: cube((x,y+2.45,1.98),(.035,2.2,.85),mat(GL),.02);cube((x+.012*s,y+2.45,2.0),(.03,1.7,.35),mat('#ffeec4',0,1),.01)
  cube((0,0,.25),(2.3,17,.35),mat('#3a3d40'),.05)
  done(name,ground=False,dist=1.2)
car('train',False);car('shin',True)
# ---- 自動改札
def gate():
  b=mat('#cfd3d6');cube((0,0,.5),(.2,1.7,1.0),b,.05,seg=3);cube((0,0,1.02),(.17,1.5,.04),mat('#30353a'),.01)
  cube((0,-.55,1.05),(.16,.26,.03),mat('#2f7bd8',0,1),.01); cube((0,-.862,.62),(.13,.02,.2),mat('#29d07a',0,1),.004); cube((0,.862,.62),(.13,.02,.2),mat('#29d07a',0,1),.004)
  for s in(1,-1): cube((s*.16,.5,.72),(.16,.05,.34),mat('#ff9d3c'),.02);cube((s*.103,0,.35),(.006,1.5,.12),mat('#ffffff',1))
  done('gate',dist=.8)
gate()
# ---- ケヤキ
def tree(name,h,rad,col):
  br=mat('#6a5a4c'); limb([((0,0,0),.17),((.03,0,h*.22),.13),((0,.05,h*.42),.1)],br)
  tips=[]
  for i in range(6):
    a=i/6*math.tau+random.random()*.5;r=rad*(.45+.25*random.random()); e=(r*math.cos(a),r*math.sin(a),h*(.68+.18*random.random()));limb([((0,.05,h*.4),.075),((e[0]*.45,e[1]*.45,h*.55),.05),(e,.02)],br,0);tips.append(e)
  tips+= [(0,0,h*.9),(rad*.25,-rad*.2,h*.78),(-rad*.3,rad*.1,h*.8)]
  for j,t in enumerate(tips):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=rad*(.42+.14*random.random()),location=t,subdivisions=3);o=bpy.context.object
    o.scale=(1,1,.72); tx=bpy.data.textures.get('n') or bpy.data.textures.new('n','CLOUDS');tx.noise_scale=.55
    d=o.modifiers.new('d','DISPLACE');d.texture=tx;d.strength=.9;d.texture_coords='GLOBAL'; fin(o,mat(col[j%len(col)]))
  done(name,dist=3,lo=.3)
tree('tree',9.5,3.0,['#6f8f45','#7f9d4c','#5d7f3d'])
# ---- 車
def taxi():
  bd=mat('#ffffff',1)
  cube((0,0,.62),(1.72,4.4,.62),bd,.16,seg=4);cube((0,-.15,1.2),(1.5,2.7,.72),bd,.24,seg=4)
  for s in(1,-1): cube((s*.752,-.15,1.24),(.02,2.2,.4),mat(GL),.01)
  cube((0,1.17,1.22),(1.28,.05,.42),mat(GL),.02,rot=(.35,0,0));cube((0,-1.49,1.22),(1.28,.05,.4),mat(GL),.02,rot=(-.2,0,0))
  for x in(-.8,.8):
    for y in(-1.38,1.38): cyl((x,y,.33),.33,.22,mat(K),(0,math.pi/2,0),20,bev=.03);cyl((x*1.13,y,.33),.19,.03,mat(ST),(0,math.pi/2,0),14)
  for x in(-.6,.6): cube((x,2.2,.72),(.36,.05,.14),mat('#fff6d8',0,1),.02);cube((x,-2.2,.75),(.34,.05,.14),mat('#c9242b',0,1),.02)
  done('car',dist=1)
taxi()
# ---- 街灯・車止め・ベンチ
cyl((0,0,2.1),.05,4.2,mat('#2b2f2d'),v=12);cyl((0,0,.25),.12,.5,mat('#2b2f2d'),r2=.07);cyl((0,0,4.35),.13,.42,mat('#fff3cf',0,1),r2=.2,v=10);cyl((0,0,4.62),.26,.14,mat('#2b2f2d'),r2=.04,v=10);done('lamp')
# ---- 動輪のモニュメント
def wheels():
  cube((0,0,.18),(7.2,1.5,.36),mat('#6d6a66'),.05)
  for x in(-2.15,0,2.15):
    for y in(-.42,.42):
      torus((x,y,1.36),.92,.07,mat('#2a2c30'),(math.pi/2,0,0),32);torus((x,y,1.36),.78,.045,mat('#8d1f26'),(math.pi/2,0,0),32);cyl((x,y,1.36),.2,.2,mat('#8d1f26'),(math.pi/2,0,0))
      for i in range(12): a=i/12*math.pi*2;cube((x+.48*math.cos(a),y,1.36+.48*math.sin(a)),(.6,.06,.07),mat('#8d1f26'),rot=(0,-a,0))
    cyl((x,0,1.36),.1,1.0,mat(ST),(math.pi/2,0,0))
  cube((0,-.6,1.15),(4.7,.07,.15),mat(ST),.02);done('wheels',dist=.8)
wheels()
# ---- ロビー：シャンデリア
def chand():
  gd=mat('#c79a4a');cy=mat('#fff2d0',0,1)
  cyl((0,0,-.35),.02,.7,gd,v=8);cyl((0,0,-.03),.22,.06,gd)
  for R,z,n in((1.15,-.85,26),(.78,-1.1,18),(.4,-1.32,10)):
    torus((0,0,z),R,.03,gd,a=36,b=6)
    for i in range(n): a=i/n*math.tau;x,y=R*math.cos(a),R*math.sin(a);cyl((x,y,z-.17),.032,.26,cy,r2=.05,v=6);sph((x,y,z-.34),.034,mat('#fff8e6',0,1),sub=1)
    for i in range(4): a=i/4*math.tau;cyl((R/2*math.cos(a),R/2*math.sin(a),(z-.6)/2-.2),.012,math.hypot(R,-.6-z)*1.02,gd,v=5) if 0 else None
  done('chand',ground=False,dist=.5)
chand()
# ---- ロビー奥：エレベーターの壁（幅16 x 高5、手前が -y）
def lift():
  wd_=mat('#5b2b22');gd=mat('#c79a4a');mb=mat('#e8ddcf')
  cube((0,.2,2.5),(16,.4,5),mat('#7a1626'),0)
  cube((0,-.04,.2),(16,.12,.4),wd_,.03);cube((0,-.06,4.7),(16,.16,.36),mb,.06);cube((0,-.1,4.46),(16,.1,.06),gd,.02)
  for x in(-4.6,0,4.6):
    cube((x,-.05,1.5),(2.5,.18,3.0),mb,.04);cube((x,-.13,1.32),(1.72,.1,2.5),gd,.03)
    for s in(-.4,.4): cube((x+s,-.17,1.28),(.78,.06,2.36),mat('#d9b777'),.015);cube((x+s,-.205,1.28),(.5,.02,1.9),mat('#b98b41'),.02)
    cube((x,-.2,2.8),(.5,.04,.2),mat('#ffe7b0',0,1),.02)
  for x in(-7.2,-2.3,2.3,7.2): cube((x,-.12,2.3),(.55,.24,4.4),mb,.05);cyl((x,-.32,2.75),.1,.42,mat('#ffe9b8',0,1),r2=.15,v=12);cyl((x,-.3,2.48),.04,.2,gd,v=8)
  done('lift',dist=1.5)
lift()
# ---- 生花
def flower():
  cyl((0,0,.4),.42,.8,mat('#f1ece4'),r2=.5,v=20,bev=.03);cyl((0,0,.82),.62,.05,mat('#c79a4a'),v=24,bev=.01);lathe([(.1,.85),(.2,1.0),(.15,1.2),(.2,1.3)],mat('#fafafa'))
  for i in range(70):
    a=random.random()*math.tau;p=math.acos(random.random()*1.3-.3);r=.62;c=(r*math.sin(p)*math.cos(a),r*math.sin(p)*math.sin(a),1.62+r*.85*math.cos(p))
    if i%4==0: sph(c,.1,mat('#56763c'),(1.3,.5,1),1)
    else: sph(c,.09+.05*random.random(),mat(random.choice(['#ffffff','#f7dfe0','#e9a9b2','#c22f4c','#fbf3e4'])),(1,1,.75),1)
  sph((0,0,1.6),.5,mat('#4b6a35'),sub=2);done('flower',dist=.5)
flower()
# ---- 柱・ベンチ・自販機・コインロッカー・植え込み
cube((0,0,.18),(1.8,.55,.08),mat('#a9764a'),.02);[cube((x,0,.07),(.08,.5,.14),mat(ST),.01) for x in(-.7,.7)];done('bench')
cube((0,0,.92),(1.1,.75,1.84),mat('#e9ecee'),.04);cube((0,-.385,1.28),(.96,.03,.8),mat('#dff0ff',0,1),.01);[cube((-.36+i*.18,-.405,1.02+.25*j),(.1,.03,.17),mat(['#c73a3a','#2f6cc0','#3e9a57','#e0a534','#7a4a2c'][(i+j)%5]),.01) for i in range(5) for j in range(3)];cube((0,-.385,.42),(.6,.03,.22),mat(K),.01);done('vend')
[cube((-1.05+.7*i,0,.3+.6*j),(.66,.55,.56),mat('#d7d9da'),.015) for i in range(4) for j in range(3)];[cube((-1.27+.7*i,-.285,.34+.6*j),(.1,.03,.14),mat('#e4732c'),.01) for i in range(4) for j in range(3)];done('locker')
open(OUT+'/props.js','w').write('window.PROPS='+json.dumps({k:v for k,v in EXP.items() if k not in('suit','dress','casual','bag','stand','chand')},separators=(',',':'))+';\n')
