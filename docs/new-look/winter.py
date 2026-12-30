# Christmas art and the Winter header, drawn in Blender: blender -b -P winter.py -- crystals|baubles|drift|winter   (replace WORKDIR, as in heads.py)
import sys; sys.path.insert(0,'WORKDIR/b3d'); from kit import *
which=sys.argv[-1]
def soft(power=1.0):
    # a studio around the object: bright overhead, cool sides, so glass and ice have something to reflect
    s=bpy.context.scene; w=s.world.node_tree; bg=w.nodes['Background']; tc=w.nodes.new('ShaderNodeTexCoord'); sp=w.nodes.new('ShaderNodeSeparateXYZ'); cr=w.nodes.new('ShaderNodeValToRGB')
    w.links.new(tc.outputs['Generated'],sp.inputs[0]); w.links.new(sp.outputs['Z'],cr.inputs[0]); w.links.new(cr.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=power
    e=cr.color_ramp.elements; e[0].position=.0; e[0].color=(*hexc('#5F7596'),1); e[1].position=.8; e[1].color=(1,1,1,1)
def arm(m,shape,k):
    out=[]; a=k*math.pi/3
    def bar(r0,r1,ang,th,off=(0,0)):
        # a tapered bar from r0 to r1 along ang, starting at off
        c,sn=math.cos(ang),math.sin(ang); n=(-sn,c); p=[]
        for r,t in ((r0,th),(r1,th*.55)): p+= [(off[0]+c*r+n[0]*t,off[1]+sn*r+n[1]*t),(off[0]+c*r-n[0]*t,off[1]+sn*r-n[1]*t)]
        v=[(x,y,z) for z in (-.05,.05) for x,y in (p[0],p[1],p[3],p[2])]
        me=bpy.data.meshes.new('b'); me.from_pydata(v,[],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]); o=bpy.data.objects.new('b',me); bpy.context.collection.objects.link(o); o.data.materials.append(m)
        b=o.modifiers.new('b','BEVEL'); b.width=.022; b.segments=3; out.append(o)
    bar(0,1,a,.062)
    for r,l in shape:
        for sgn in (-1,1): bar(0,l,a+sgn*math.pi/3,.046,(math.cos(a)*r,math.sin(a)*r))
    return out
if which=='crystals':
    shapes=[[(.42,.26),(.68,.2)],[(.3,.34),(.56,.3),(.8,.15)],[(.62,.32)]]
    for i,shape in enumerate(shapes):
        s=reset(80,80,48,alpha=True); s.view_settings.view_transform='Standard'; s.view_settings.look='None'; soft(.75)
        m=mat('ice',hexc('#A9CBF2'),.16,Coat_Weight=.8,Coat_Roughness=.05,Metallic=.25)
        parts=[o for k in range(6) for o in arm(m,shape,k)]
        o=cyl(.24 if i<2 else .34,.11,(0,0,0),m,bev=.02); o.data.materials[0]=m; parts.append(o)
        e=bpy.data.objects.new('e',None); bpy.context.collection.objects.link(e)
        for q in parts: q.parent=e
        area((-3,3,5),(0,0,0),2.5,260); area((4,-2,3),(0,0,0),3,90,(.75,.86,1)); cam((0,0,8),(0,0,0),ortho=2.35)
        # half a turn about a leaning axis brings a flat crystal back to itself
        from mathutils import Matrix
        ax=Vector((math.cos(.5),math.sin(.5),0)); s.render.image_settings.color_mode='RGBA'
        for f in range(24): e.matrix_world=Matrix.Rotation(math.pi*f/24,4,ax)@Matrix.Rotation(.3,4,'Z'); render('x/c%d-%02d.png'%(i,f))
elif which=='baubles':
    cols=[('ruby','#B3122E',0),('gold','#D9A53A',.9),('pine','#0B6B45',0),('pearl','#E9DCC4',.3),('night','#1D4690',0),('copper','#D06A3C',.85)]
    for i,(n,c,metal) in enumerate(cols):
        s=reset(150,190,96,alpha=True); s.view_settings.view_transform='Standard'; s.view_settings.look='None'; soft(.8); s.render.image_settings.color_mode='RGBA'
        g=mat('glass',hexc(c),.09,Metallic=max(metal,.45),Coat_Weight=1,Coat_Roughness=.02)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1,segments=96,ring_count=64); o=bpy.context.object; smooth(o); o.data.materials.append(g)
        if i%2: o.scale=(.86,.86,1.12)
        top=1.12 if i%2 else 1
        frost=mat('band',hexc('#FFF6E4'),.5,Metallic=.2)
        if i in (0,2,4):
            # a frosted band with beads
            for z in (-.13,.13): bpy.ops.mesh.primitive_torus_add(major_radius=math.sqrt(1-z*z)+.004,minor_radius=.018,location=(0,0,z),major_segments=96); t=bpy.context.object; smooth(t); t.data.materials.append(frost)
            for k in range(22):
                a=k*math.tau/22; bpy.ops.mesh.primitive_uv_sphere_add(radius=.045,location=(math.cos(a)*1.0,math.sin(a)*1.0,0)); t=bpy.context.object; smooth(t); t.data.materials.append(frost)
        cap=mat('cap',hexc('#D8B25A'),.22,Metallic=1); cyl(.21,.2,(0,0,top+.06),cap,bev=.03)
        bpy.ops.mesh.primitive_torus_add(major_radius=.1,minor_radius=.022,location=(0,0,top+.24),rotation=(math.pi/2,0,0)); t=bpy.context.object; smooth(t); t.data.materials.append(cap)
        area((-3,-4,4),(0,0,0),1.6,420,(1,.97,.92)); area((4,-3,1),(0,0,0),2,120,(.8,.88,1)); area((0,4,3),(0,0,0),3,200,(1,.8,.6)); cam((0,-9,.12),(0,0,.12),ortho=2.75)
        render('x/b%d.png'%i)
elif which=='drift':
    # one seamless length of snowbank: the noise walks a circle, so the right end meets the left
    s=reset(1600,64,128,alpha=True); s.view_settings.view_transform='Standard'; s.view_settings.look='None'; s.render.image_settings.color_mode='RGBA'; world(hexc('#BBD0EE'),.55)
    m=mat('snow',hexc('#FBFDFF'),.62,Subsurface_Weight=.25,Sheen_Weight=.3)
    n=m.node_tree; no=n.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=60; bu=n.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.12; bu.inputs['Distance'].default_value=.02; n.links.new(no.outputs[0],bu.inputs['Height']); n.links.new(bu.outputs[0],n.nodes['Principled BSDF'].inputs['Normal'])
    W=25.0
    def h(x,y):
        a=x/W*math.tau; v=0
        for f,am in ((.8,.34),(2.0,.16),(4.5,.05)): v+=am*noise.noise(Vector((math.cos(a)*f,math.sin(a)*f,y*.5*f+f)))
        return v
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=1500,y_subdivisions=60,size=1); g=bpy.context.object
    for v in g.data.vertices: x=v.co.x*W*1.2; y=v.co.y*3; v.co=Vector((x,y,h(x,y)-.12*y*y*.6))
    smooth(g); g.data.materials.append(m); sun((math.radians(52),0,math.radians(-52)),3.0,(1,.95,.88),.08); cam((0,-10,2.2),(0,0,.02),ortho=W); render('x/drift.png')
else:
    exec(open(__file__.replace('winter.py','heads.py')).read().split('which=sys.argv')[0].split('\n',1)[1])
    s=reset(2232,640,96); sky(s,[(0,'#FFE3D3'),(.05,'#FFD3CF'),(.11,'#E9C7E2'),(.19,'#BFC6F3'),(.32,'#8FB0F0'),(.6,'#5F8DE6')],1.0); s.view_settings.view_transform='Standard'
    m=mat('snow',hexc('#F4F8FF'),.55,Subsurface_Weight=.0,Sheen_Weight=.25); n=m.node_tree; b=n.nodes['Principled BSDF']
    # rock shows where the slope is steep
    geo=n.nodes.new('ShaderNodeNewGeometry'); sp=n.nodes.new('ShaderNodeSeparateXYZ'); no=n.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=.55; no.inputs['Detail'].default_value=8; tc=n.nodes.new('ShaderNodeTexCoord'); n.links.new(tc.outputs['Object'],no.inputs['Vector'])
    add=n.nodes.new('ShaderNodeMath'); add.operation='MULTIPLY_ADD'; add.inputs[1].default_value=.42; n.links.new(geo.outputs['Normal'],sp.inputs[0]); n.links.new(no.outputs[0],add.inputs[0]); n.links.new(sp.outputs['Z'],add.inputs[2])
    rp=n.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position=.50; rp.color_ramp.elements[0].color=(*hexc('#B9C2E4'),1); rp.color_ramp.elements[1].position=.66; rp.color_ramp.elements[1].color=(*hexc('#F6F9FF'),1); n.links.new(add.outputs[0],rp.inputs[0]); n.links.new(rp.outputs[0],b.inputs['Base Color'])
    cd=n.nodes.new('ShaderNodeCameraData'); mr=n.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value=30; mr.inputs['From Max'].default_value=150; mr.inputs['To Max'].default_value=.72; n.links.new(cd.outputs['View Distance'],mr.inputs['Value']); em=n.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value=(*hexc('#F3CFDC'),1); mx=n.nodes.new('ShaderNodeMixShader'); n.links.new(mr.outputs[0],mx.inputs[0]); n.links.new(b.outputs[0],mx.inputs[1]); n.links.new(em.outputs[0],mx.inputs[2]); n.links.new(mx.outputs[0],n.nodes['Material Output'].inputs['Surface'])
    def f(x,y):
        v=noise.ridged_multi_fractal(Vector((x*.026+3.1,y*.026,1.7)),1.0,2.1,7,1.0,2.0,noise_basis='PERLIN_ORIGINAL'); side=min(1,max(0,(x+26)/42)); far=min(1,max(0,(y-6)/34))
        roll=1.1*noise.noise(Vector((x*.05,y*.07,9)))+.35*noise.noise(Vector((x*.16,y*.2,4)))
        return far*(.35+.85*side)*max(0,v-.55)*8.5+roll-.9
    g=grid(1300,800,190,130,54,f,m); sun((math.radians(68),0,math.radians(62)),3.5,hexc('#FFD2AE'),.012); cam((0,-10,4.4),(0,30,6.0),34); render('h-winter.png')
