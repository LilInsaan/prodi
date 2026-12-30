import sys; sys.path.insert(0,'WORKDIR/b3d'); from kit import *
def sky(s,stops,power=1):
    s.view_settings.view_transform='AgX'; s.view_settings.look='None'
    w=s.world.node_tree; bg=w.nodes['Background']; tc=w.nodes.new('ShaderNodeTexCoord'); sp=w.nodes.new('ShaderNodeSeparateXYZ'); cr=w.nodes.new('ShaderNodeValToRGB'); w.links.new(tc.outputs['Generated'],sp.inputs[0]); w.links.new(sp.outputs['Z'],cr.inputs[0]); w.links.new(cr.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=power
    e=cr.color_ramp.elements; e[0].position=stops[0][0]; e[0].color=(*hexc(stops[0][1]),1); e[1].position=stops[-1][0]; e[1].color=(*hexc(stops[-1][1]),1)
    for p,c in stops[1:-1]: x=e.new(p); x.color=(*hexc(c),1)
def grid(nx,ny,w,h,cy,f,m):
    import numpy as np
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=nx,y_subdivisions=ny,size=1); g=bpy.context.object
    for v in g.data.vertices: x=v.co.x*w; y=v.co.y*h+cy; v.co=Vector((x,y,f(x,y)))
    smooth(g); g.data.materials.append(m); return g
which=sys.argv[-1]
if which=='dunes':
    s=reset(2232,640,72); sky(s,[(0,'#FFE9D2'),(.05,'#FFDCCB'),(.12,'#EBCFE0'),(.2,'#C3C8F2'),(.32,'#93B2F2'),(.6,'#5E8CE8')],1.0); s.view_settings.view_transform='Standard'
    m=mat('sand',hexc('#F0A873'),.75); n=m.node_tree; b=n.nodes['Principled BSDF']; tc=n.nodes.new('ShaderNodeTexCoord'); mp=n.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,3.2,1); mp.inputs['Rotation'].default_value=(0,0,.5); wv=n.nodes.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value=2.2; wv.inputs['Distortion'].default_value=5; wv.inputs['Detail'].default_value=2; bu=n.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.10; bu.inputs['Distance'].default_value=.12; n.links.new(tc.outputs['Object'],mp.inputs[0]); n.links.new(mp.outputs[0],wv.inputs[0]); n.links.new(wv.outputs[0],bu.inputs['Height']); n.links.new(bu.outputs[0],b.inputs['Normal'])
    cd=n.nodes.new('ShaderNodeCameraData'); mr=n.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value=30; mr.inputs['From Max'].default_value=120; mr.inputs['To Max'].default_value=.75; n.links.new(cd.outputs['View Distance'],mr.inputs['Value']); em=n.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value=(*hexc('#F9CDB6'),1); mx=n.nodes.new('ShaderNodeMixShader'); n.links.new(mr.outputs[0],mx.inputs[0]); n.links.new(b.outputs[0],mx.inputs[1]); n.links.new(em.outputs[0],mx.inputs[2]); n.links.new(mx.outputs[0],n.nodes['Material Output'].inputs['Surface'])
    def f(x,y):
        z=0
        for k,(fx,fy,a,o) in enumerate(((.045,.075,5.2,0),(.10,.13,1.7,2.1),(.21,.24,.5,4.0))):
            t=x*fx+y*fy+1.5*noise.noise(Vector((x*.03+k*7,y*.035,k)))+o; t=t%1.0; r=(t/.72) if t<.72 else (1-t)/.28; r=r*r*(3-2*r)*.55+r*.45; z+=a*r*(.5+.9*max(0,noise.noise(Vector((x*.03,y*.04,k+5)))+.35))
        return z*min(1,max(.12,(y+4)/26))*(.5+.6*min(1,max(0,(x+18)/30)))-.6
    g=grid(1000,700,150,110,46,f,m); sm=g.modifiers.new('s','SMOOTH'); sm.iterations=8; sm.factor=.5; sun((math.radians(70),0,math.radians(64)),3.6,hexc('#FFD0A0'),.015); cam((0,-9,4.6),(0,30,5.2),34)
elif which=='sea':
    s=reset(2232,640,72,exposure=0); sky(s,[(0,'#FFD09A'),(.05,'#FFB79C'),(.12,'#F2A7BC'),(.2,'#B9A2E4'),(.3,'#7F9BEA'),(.6,'#3F6FD8')],1.0); s.view_settings.view_transform='Standard'
    bpy.ops.mesh.primitive_plane_add(); o=bpy.context.object; oc=o.modifiers.new('o','OCEAN'); oc.geometry_mode='GENERATE'; oc.repeat_x=4; oc.repeat_y=5; oc.resolution=14; oc.spatial_size=40; oc.wave_scale=.75; oc.choppiness=.9; oc.wind_velocity=9; o.location=(-60,0,0); 
    bpy.ops.object.modifier_apply(modifier='o'); smooth(o); bb=[v.co for v in o.data.vertices]; mx=(min(v.x for v in bb)+max(v.x for v in bb))/2; my=min(v.y for v in bb); o.location=(-mx,-my-14,0)
    m=mat('w',hexc('#2A5FB0'),.12,IOR=1.33); o.data.materials.append(m)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=8,location=(78,330,13),segments=64,ring_count=32); q=bpy.context.object; sm=mat('sun',(1,.8,.5),1,Emission_Color=(*hexc('#FFE2B0'),1),Emission_Strength=9); q.data.materials.append(sm); cam((0,-10,3.4),(0,60,8.2),32)
else:
    s=reset(2232,640,96,exposure=.1); world((1,1,1),.6); s.view_settings.view_transform='Standard'; s.view_settings.look='None'
    m=mat('silk',(1,1,1),.42,Coat_Weight=.55,Coat_Roughness=.16,Sheen_Weight=.2); n=m.node_tree; tc=n.nodes.new('ShaderNodeTexCoord'); sx=n.nodes.new('ShaderNodeSeparateXYZ'); r=n.nodes.new('ShaderNodeValToRGB'); n.links.new(tc.outputs['Generated'],sx.inputs[0]); n.links.new(sx.outputs['X'],r.inputs[0]); n.links.new(r.outputs[0],n.nodes['Principled BSDF'].inputs['Base Color'])
    e=r.color_ramp.elements; e[0].position=.33; e[0].color=(*hexc('#F4F7FF'),1); e[1].position=.74; e[1].color=(*hexc('#FF9A6B'),1)
    for p,c in ((.43,'#C9D9FF'),(.53,'#6E93FF'),(.61,'#8E6BF2'),(.68,'#F286B8')): z=e.new(p); z.color=(*hexc(c),1)
    def f(x,y):
        k=min(1,max(0,(x+9)/14)); u=x*.32+y*.62+1.1*math.sin(x*.21+y*.12); return k*(1.15*math.sin(u*1.25)+.42*math.sin(u*2.6+x*.4+1.2)+.16*math.sin(u*5.1+x*.3))
    grid(900,360,32,14,0,f,m); area((-9,5,9),(2,0,0),9,520); area((9,7,5),(3,0,0),6,200,(1,.93,.88)); area((2,-9,4),(3,0,0),8,160,(.88,.92,1)); cam((0,-7.5,7.2),(0,.1,0),42)
render('h-'+which+'.png')
