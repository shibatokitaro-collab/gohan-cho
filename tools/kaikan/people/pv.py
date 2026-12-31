import bpy,pickle,sys,numpy as np,glob,math
bpy.ops.wm.read_factory_settings(use_empty=True)
F=[int(x) for x in sys.argv[1].split(',')];i=0
for n in sys.argv[2:]:
  n,fr,T,UV,at=pickle.load(open(f'hum/p_{n}.pkl','rb'))
  for f in F:
    Y=fr[f];P=np.stack([Y[:,0],-Y[:,2],Y[:,1]],1);me=bpy.data.meshes.new('m');me.from_pydata(P.tolist(),[],T.tolist());uv=me.uv_layers.new();uv.data.foreach_set('uv',UV.reshape(-1,2).ravel());me.shade_smooth()
    m=bpy.data.materials.new('m');m.use_nodes=True;nt=m.node_tree;b=nt.nodes['Principled BSDF'];t=nt.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(f'/tmp/claude-0/s/828915864059/scratchpad/hum/p_{n}.png',check_existing=True);nt.links.new(t.outputs[0],b.inputs['Base Color']);mt=nt.nodes.new('ShaderNodeMath');mt.operation='GREATER_THAN';mt.inputs[1].default_value=.35;nt.links.new(t.outputs[1],mt.inputs[0]);nt.links.new(mt.outputs[0],b.inputs['Alpha']);b.inputs['Roughness'].default_value=.7;me.materials.append(m)
    o=bpy.data.objects.new('o',me);o.location.x=i*.8;o.rotation_euler.z=.5 if f<8 else -.25;bpy.context.collection.objects.link(o);i+=1
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.use_denoising=True;s.render.resolution_x=min(2000,200*i);s.render.resolution_y=470
w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.8,.85,.9,1)
l=bpy.data.lights.new('l','SUN');l.energy=2.5;lo=bpy.data.objects.new('l',l);lo.rotation_euler=(.7,.3,0);bpy.context.collection.objects.link(lo)
bpy.ops.mesh.primitive_plane_add(size=60)
c=bpy.data.cameras.new('c');c.type='ORTHO';c.ortho_scale=i*.8+.2;co=bpy.data.objects.new('c',c);co.location=((i-1)*.4,-10,.92);co.rotation_euler=(math.pi/2,0,0);bpy.context.collection.objects.link(co);s.camera=co;s.view_settings.view_transform='AgX';s.render.filepath='/tmp/claude-0/s/828915864059/scratchpad/pv.png';bpy.ops.render.render(write_still=True)
