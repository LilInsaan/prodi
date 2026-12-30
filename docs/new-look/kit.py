import bpy,math,random,sys
from mathutils import Vector,noise
OUT='WORKDIR/b3d/out/'
def reset(w,h,samples=96,alpha=False,exposure=0):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences
    try: p.compute_device_type='METAL'; p.get_devices(); [setattr(d,'use',True) for d in p.devices]; s.cycles.device='GPU'
    except Exception as e: print('cpu',e)
    s.cycles.samples=samples; s.cycles.use_denoising=True; s.render.resolution_x=w; s.render.resolution_y=h; s.render.film_transparent=alpha
    s.view_settings.view_transform='AgX'; s.view_settings.exposure=exposure
    try: s.view_settings.look='AgX - Medium High Contrast'
    except Exception: pass
    s.world=bpy.data.worlds.new('w'); s.world.use_nodes=True; return s
def mat(name,col,rough=.45,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough
    for n,v in k.items(): b.inputs[n.replace('_',' ')].default_value=v
    return m
def hexc(h): return tuple(((int(h[i:i+2],16)/255)/12.92 if int(h[i:i+2],16)/255<=.04045 else ((int(h[i:i+2],16)/255+.055)/1.055)**2.4) for i in (1,3,5))
def area(loc,to,size,power,col=(1,1,1)):
    l=bpy.data.lights.new('a','AREA'); l.energy=power; l.size=size; l.color=col; o=bpy.data.objects.new('a',l); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def sun(rot,power,col,angle=.03):
    l=bpy.data.lights.new('s','SUN'); l.energy=power; l.color=col; l.angle=angle; o=bpy.data.objects.new('s',l); bpy.context.collection.objects.link(o); o.rotation_euler=rot; return o
def cam(loc,to,lens=50,f=None,focus=None,ortho=None):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.lens=lens
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    if f: c.dof.use_dof=True; c.dof.aperture_fstop=f; c.dof.focus_distance=focus
    bpy.context.scene.camera=o; return o
def smooth(o):
    for p in o.data.polygons: p.use_smooth=True
def box(size,loc,m,bev=.12,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot); o=bpy.context.object; o.scale=size; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=8; b.limit_method='NONE'; o.data.materials.append(m); smooth(o); return o
def cyl(r,d,loc,m,rot=(0,0,0),bev=.05,r2=None):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=d,location=loc,rotation=rot,vertices=96)
    else: bpy.ops.mesh.primitive_cone_add(radius1=r,radius2=r2,depth=d,location=loc,rotation=rot,vertices=96)
    o=bpy.context.object; b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=6; b.angle_limit=.6; o.data.materials.append(m); smooth(o); return o
def world(col,power): 
    b=bpy.context.scene.world.node_tree.nodes['Background']; b.inputs[0].default_value=(*col,1); b.inputs[1].default_value=power
def render(n): bpy.context.scene.render.filepath=OUT+n; bpy.ops.render.render(write_still=True); print('DONE',n)
