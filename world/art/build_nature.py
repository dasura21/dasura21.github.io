"""Original small urban-tree kit and concrete maps for the Riverwalk.
Metres, Blender Z-up; glTF exports Y-up. No external photos or textures.
"""
import bpy, math, random
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public/models'; SOURCE=ROOT/'art/source'; PREVIEW=ROOT/'art/previews'
for p in [OUT,SOURCE,PREVIEW]:p.mkdir(parents=True,exist_ok=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)

def image(name,size,fn,noncolor=False):
    im=bpy.data.images.new(name,width=size,height=size,alpha=False)
    if noncolor:im.colorspace_settings.name='Non-Color'
    pixels=[]
    for y in range(size):
        for x in range(size):pixels.extend((*fn(x,y,size),1))
    im.pixels.foreach_set(pixels);im.update();im.pack();return im

def mat(name,color,roughness=.8):
    m=bpy.data.materials.new(name);m.use_nodes=True;m.diffuse_color=(*color,1)
    b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=roughness
    return m

def link(m,im,socket):
    n=m.node_tree.nodes.new('ShaderNodeTexImage');n.image=im;m.node_tree.links.new(n.outputs['Color'],m.node_tree.nodes.get('Principled BSDF').inputs[socket]);return n

def hashv(x,y):
    n=(int(x)*374761393+int(y)*668265263)&0xffffffff;n=((n^(n>>13))*1274126177)&0xffffffff
    return ((n^(n>>16))&65535)/65535
bark=mat('Bark fissures',(.21,.16,.105),.94)
link(bark,image('Original bark grain',128,lambda x,y,s:(lambda v:(v*.45,v*.34,v*.24))(.48+.28*abs(math.sin(x*.31+math.sin(y*.08)))+.12*hashv(x,y))),'Base Color')
leaf=mat('Leaf sprays cutout',(.17,.27,.055),.76)
# Original branchlet atlas, alpha-tested in glTF: detailed leaves with a bounded
# number of canopy cards, avoiding thousands of tiny leaf meshes on phones.
sprig=bpy.data.images.new('Original elm leaf sprays',width=512,height=512,alpha=True)
pix=[0.0]*(512*512*4)
rng=random.Random(19)
for j in range(46):
    cy=55+j/45*400;side=-1 if j%2 else 1
    cx=256+side*(35+80*math.sin(j*.36)**2)
    angle=side*(.45+.45*rng.random());rx=25+rng.random()*15;ry=10+rng.random()*7
    co,si=math.cos(angle),math.sin(angle)
    for y in range(max(0,int(cy-50)),min(512,int(cy+50))):
        for x in range(max(0,int(cx-50)),min(512,int(cx+50))):
            dx,dy=x-cx,y-cy;u=dx*co+dy*si;v=-dx*si+dy*co;q=abs(u/rx)**1.45+abs((v+.12*u)/ry)**1.55
            if q>1:continue
            shade=.56+.25*(1-q)+.12*hashv(x,y)+.12*(v>0)+.09*(abs(v+.12*u)<1)
            k=(y*512+x)*4;pix[k:k+4]=[shade*.29,shade*.47,shade*.10,1]
    # Fine twig joining every leaf to the central branch.
    for step in range(100):
        t=step/99;x=round(256+(cx-256)*t);y=round(cy-28+28*t)
        for dx in [-1,0,1]:
            k=(y*512+x+dx)*4;pix[k:k+4]=[.19,.24,.055,1]
for y in range(28,474):
    for x in range(254,258):k=(y*512+x)*4;pix[k:k+4]=[.17,.21,.055,1]
sprig.pixels.foreach_set(pix);sprig.update();sprig.pack()
leafTex=link(leaf,sprig,'Base Color')
clip=leaf.node_tree.nodes.new('ShaderNodeMath');clip.operation='GREATER_THAN';clip.inputs[1].default_value=.5
leaf.node_tree.links.new(leafTex.outputs['Alpha'],clip.inputs[0]);leaf.node_tree.links.new(clip.outputs[0],leaf.node_tree.nodes['Principled BSDF'].inputs['Alpha'])

paving=mat('Riverwalk concrete PBR',(.63,.63,.59),1)
def weather_noise(x,y,s,cells):
    u=x/s*cells;v=y/s*cells;ix=math.floor(u);iy=math.floor(v);fx=u-ix;fy=v-iy
    fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy)
    a=hashv(ix%cells,iy%cells);b=hashv((ix+1)%cells,iy%cells)
    c=hashv(ix%cells,(iy+1)%cells);d=hashv((ix+1)%cells,(iy+1)%cells)
    return (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy

def concrete(x,y,s):
    # Very restrained stochastic weathering, with no sinusoidal bands. Wrapped
    # lattice boundaries keep the repeated aggregate map seamless.
    broad=(weather_noise(x,y,s,4)-.5)*.018+(weather_noise(x,y,s,11)-.5)*.012
    n=hashv(x,y);grain=(n-.5)*.10
    fleck=-.10 if n>.989 else .045 if n<.012 else 0
    v=.61+broad+grain+fleck
    return (v*.98,v,v*.95)
link(paving,image('Concrete aggregate and weathering',512,concrete),'Base Color')
link(paving,image('Concrete roughness',256,lambda x,y,s:(lambda v:(v,v,v))(.78+.17*hashv(x,y)),True),'Roughness')
normal=image('Concrete tangent micro normal',256,lambda x,y,s:(.5+(hashv(x,y)-.5)*.10,.5+(hashv(x+19,y+7)-.5)*.10,1),True)
n=paving.node_tree.nodes.new('ShaderNodeTexImage');n.image=normal
nm=paving.node_tree.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.28
paving.node_tree.links.new(n.outputs['Color'],nm.inputs['Color']);paving.node_tree.links.new(nm.outputs['Normal'],paving.node_tree.nodes.get('Principled BSDF').inputs['Normal'])

class Model:
    def __init__(self,name):self.name=name;self.v=[];self.f=[];self.uv=[];self.mi=[];self.colors=[]
    def face(self,verts,uvs,material,tint=(1,1,1,1)):
        start=len(self.v);self.v.extend(verts);self.f.append(tuple(range(start,start+len(verts))));self.uv.extend(uvs);self.mi.append(material);self.colors.extend([tint]*len(verts))
    def branch(self,a,b,r1,r2,sides=6):
        a,b=Vector(a),Vector(b);axis=(b-a).normalized();u=axis.cross(Vector((0,1,0)))
        if u.length<.1:u=axis.cross(Vector((1,0,0)))
        u.normalize();v=axis.cross(u)
        for i in range(sides):
            p=i/sides*math.tau;q=(i+1)/sides*math.tau
            ends=[a+(u*math.cos(p)+v*math.sin(p))*r1,a+(u*math.cos(q)+v*math.sin(q))*r1,b+(u*math.cos(q)+v*math.sin(q))*r2,b+(u*math.cos(p)+v*math.sin(p))*r2]
            self.face([tuple(p) for p in ends],[(i/sides,0),((i+1)/sides,0),((i+1)/sides,(b-a).length*2),(i/sides,(b-a).length*2)],0)
    def trunk(self,points,sides):
        # Joined rings avoid black daylight seams where the central stem bends.
        length=0
        for j,(a,b) in enumerate(zip(points,points[1:])):
            r=.16-j*.032;next_r=r-.032
            segment=(Vector(b)-Vector(a)).length
            for i in range(sides):
                offsets=[Vector((math.cos(math.tau*k/sides),math.sin(math.tau*k/sides),0)) for k in [i,i+1]]
                self.face([tuple(Vector(a)+v*r) for v in offsets]+[tuple(Vector(b)+v*next_r) for v in offsets[::-1]],
                          [(i/sides,length),((i+1)/sides,length),((i+1)/sides,length+segment),(i/sides,length+segment)],0)
            length+=segment
    def leaf(self,p,size,angle,tilt,tint):
        p=Vector(p);u=Vector((math.cos(angle),math.sin(angle),0));v=Vector((-math.sin(angle)*math.sin(tilt),math.cos(angle)*math.sin(tilt),math.cos(tilt)))
        pts=[p-u*size*.5-v*size*.5,p+u*size*.5-v*size*.5,p+u*size*.5+v*size*.5,p-u*size*.5+v*size*.5]
        self.face([tuple(v)for v in pts],[(0,0),(1,0),(1,1),(0,1)],1,tint)
    def finish(self):
        mesh=bpy.data.meshes.new(self.name);mesh.from_pydata(self.v,[],self.f);mesh.update()
        obj=bpy.data.objects.new(self.name,mesh);bpy.context.collection.objects.link(obj)
        mesh.materials.append(bark);mesh.materials.append(leaf)
        uv=mesh.uv_layers.new(name='UVMap');color=mesh.color_attributes.new(name='Canopy variation',type='FLOAT_COLOR',domain='POINT')
        for i,c in enumerate(self.colors):color.data[i].color=c
        for poly in mesh.polygons:
            poly.material_index=self.mi[poly.index];poly.use_smooth=poly.material_index==0
            for loop in poly.loop_indices:uv.data[loop].uv=self.uv[mesh.loops[loop].vertex_index]
        return obj
# Vertex colour tint changes the canopy without extra leaf materials.
for m in [bark,leaf]:
    ns=m.node_tree.nodes;bs=ns.get('Principled BSDF');old=next(l for l in m.node_tree.links if l.to_socket==bs.inputs['Base Color']);src=old.from_socket;m.node_tree.links.remove(old)
    vertex=ns.new('ShaderNodeVertexColor');vertex.layer_name='Canopy variation';mul=ns.new('ShaderNodeMixRGB');mul.blend_type='MULTIPLY';mul.inputs[0].default_value=1
    m.node_tree.links.new(src,mul.inputs[1]);m.node_tree.links.new(vertex.outputs['Color'],mul.inputs[2]);m.node_tree.links.new(mul.outputs[0],bs.inputs['Base Color'])

for kind in ['Elm','Maple','Shrub']:
    for far in [False,True]:
        rng=random.Random(2047+(['Elm','Maple','Shrub'].index(kind))*37)
        model=Model(kind+('Far' if far else 'Near'))
        if kind=='Shrub':
            for j in range(5 if not far else 2):
                angle=j*2.4;model.branch((0,0,.02),(.3*math.cos(angle),.3*math.sin(angle),.55),.025,.006,5 if not far else 3)
            count=18 if not far else 7
            for i in range(count):
                a=rng.random()*math.tau;r=math.sqrt(rng.random())*.72;z=.3+rng.random()*.55
                model.leaf((r*math.cos(a),r*math.sin(a),z),rng.uniform(.65,.85)*(1.25 if far else 1),rng.random()*math.tau,rng.uniform(-.8,.8),(.83+rng.random()*.22,.85+rng.random()*.15,.65+rng.random()*.3,1))
        else:
            height=5.25 if kind=='Elm' else 4.8
            trunk=[(0,0,0),(.035,-.025,1.35),(-.07,.08,2.35),(.14,.1,3.18),(.08,.18,height-.63)]
            model.trunk(trunk,7 if not far else 4)
            # Branch forks rise at staggered heights. Elm limbs sweep outward
            # near the tips; maple tips incline to form a rounder crown.
            for j in range(7 if far else 12):
                angle=j*2.399+.36; tier=j%3
                radial=Vector((math.cos(angle),math.sin(angle),0))
                tangent=Vector((-radial.y,radial.x,0))
                start=Vector(trunk[1+tier]).lerp(Vector(trunk[2+tier]),.12+.14*(j//3))
                crown=(1.35 if kind=='Elm' else 1.48)+.18*math.sin(j*3.7)
                elbow=start+radial*(.68-.08*tier)+Vector((0,0,1.12 if kind=='Elm' else .8))
                tip=elbow+radial*(crown-.20*tier)+tangent*.16
                tip.z+=.32 if kind=='Elm' else .66
                model.branch(start,elbow,.073-.012*tier,.041,3 if far else 6)
                model.branch(elbow,tip,.041,.012,3 if far else 5)
                for k in range(3 if far else 7):
                    t=(k+.3)/(3 if far else 7)
                    anchor=elbow.lerp(tip,t)
                    spread=angle+(1 if k%2 else -1)*(.65+.18*(k%3))
                    tilt=(.62+1.3*t if kind=='Elm' else .38+.98*t)+rng.uniform(-.32,.32)
                    size=rng.uniform(1.20,1.65)*(1.14 if far else 1)
                    axis=Vector((math.cos(spread)*math.sin(tilt),math.sin(spread)*math.sin(tilt),math.cos(tilt)))
                    # UV stems begin 5% up the card. Seat each directly on its supporting limb.
                    model.leaf(anchor+axis*(.45*size),size,spread-math.pi/2,tilt,(.83+rng.random()*.17,.83+rng.random()*.17,.64+rng.random()*.32,1))
        model.finish()
# This material carrier is not instantiated; runtime reuses its PBR maps on ground.
bpy.ops.mesh.primitive_plane_add(size=1);carrier=bpy.context.object;carrier.name='PavementMaterial';carrier.data.materials.append(paving)
objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
for o in bpy.context.scene.objects:o.select_set(o in objects)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'nature.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/'nature.glb'),export_format='GLB',use_selection=True,export_yup=True,export_materials='EXPORT')
# Proof render of real leaf geometry and pavement texture.
for o in objects:o.hide_render=o.name.endswith('Far') or o.name=='PavementMaterial'
for name,x in [('ElmNear',-2.8),('MapleNear',2.8),('ShrubNear',0)]:bpy.data.objects[name].location.x=x
carrier.hide_render=False;carrier.scale=(16,16,16);carrier.location.z=-.025
world=bpy.context.scene.world;world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.34,.40,.45,1);world.node_tree.nodes['Background'].inputs[1].default_value=.5
bpy.ops.object.light_add(type='AREA',location=(-4,-5,9));light=bpy.context.object;light.data.energy=1500;light.data.shape='DISK';light.data.size=7
bpy.ops.object.camera_add(location=(10,-14,7));cam=bpy.context.object;target=Vector((0,0,2.4));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=12;bpy.context.scene.camera=cam
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.render.resolution_x=1000;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.filepath=str(PREVIEW/'nature.png');bpy.ops.render.render(write_still=True)
