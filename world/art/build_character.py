"""Blender-authored, skinned David approximation for Dasura 2047.
Head anatomy adapts MakeHuman hm08 CC0 assets; see art/vendor/makehuman.
Metres, Z up, -Y forward. No portrait pixels are embedded in this asset.
"""
import bpy, math, random, json, struct
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public/models'; SOURCE=ROOT/'art/source'; PREVIEW=ROOT/'art/previews'
for p in [OUT,SOURCE,PREVIEW]:p.mkdir(parents=True,exist_ok=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
random.seed(2047)
meshes=[]

# Compact original microstructure maps. Textures modulate surface roughness;
# silhouettes, facial features and folds remain actual model geometry.
def texture(name,size,kind):
    image=bpy.data.images.new(name,width=size,height=size,alpha=False)
    image.colorspace_settings.name='Non-Color'
    pixels=[]
    rng=random.Random(2047)
    for y in range(size):
        for x in range(size):
            n=rng.random()
            if kind=='fleece':v=.82+.16*n
            elif kind=='shell':v=.71+.025*(x%2)+.025*(y%2)+.06*n
            elif kind=='skin':v=.62+.12*n
            else:v=.86+.08*math.sin(x*.39)+.06*n
            pixels.extend((v,v,v,1))
    image.pixels[:]=pixels; image.update(); image.pack();return image

def material(name,color,roughness=.7,texture_kind=None,scale=1):
    m=bpy.data.materials.new(name);m.use_nodes=True;m.diffuse_color=(*color,1)
    nodes=m.node_tree.nodes;bsdf=nodes.get('Principled BSDF');bsdf.inputs['Base Color'].default_value=(*color,1)
    bsdf.inputs['Roughness'].default_value=roughness
    if texture_kind:
        tex=nodes.new('ShaderNodeTexImage');tex.image=texture(name+' microstructure',128 if texture_kind=='skin' else 64,texture_kind)
        # Image is already non-colour before its generated pixels are written.
        uv=nodes.new('ShaderNodeTexCoord');mapping=nodes.new('ShaderNodeVectorMath');mapping.operation='SCALE';mapping.inputs[3].default_value=scale
        m.node_tree.links.new(uv.outputs['UV'],mapping.inputs[0]);m.node_tree.links.new(mapping.outputs[0],tex.inputs['Vector'])
        # Bake-only bump remains useful in the editable source; glTF roughness
        # texture gives the runtime variation without a second normal texture.
        m.node_tree.links.new(tex.outputs['Color'],bsdf.inputs['Roughness'])
        bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.15 if texture_kind=='fleece' else .06;bump.inputs['Distance'].default_value=.002 if texture_kind=='fleece' else .0003
        m.node_tree.links.new(tex.outputs['Color'],bump.inputs['Height']);m.node_tree.links.new(bump.outputs['Normal'],bsdf.inputs['Normal'])
    return m
skin=material('Skin warm natural',(.59,.38,.29),.66,'skin',3)
hair=material('Sandy blonde hair',(.40,.29,.14),.88,'hair',2)
eye=material('Eye ivory',(.53,.53,.49),.30)
iris=material('Grey blue iris',(.042,.064,.075),.30)
dark=material('Deep detail',(.025,.026,.026),.75)
trousers=material('Charcoal woven trousers',(.059,.071,.083),.8,'shell',12)
shoe=material('Charcoal trail shoe',(.055,.065,.077),.67)
sole=material('Rubber sole',(.075,.078,.077),.95)
fleece=material('Fleece warm cream',(.58,.53,.44),.95,'fleece',16)
teal=material('Patagonia muted teal trim',(.035,.145,.15),.85)
shell=material('Rain shell graphite',(.076,.102,.129),.48,'shell',14)
shelltrim=material('Shell taped seams',(.144,.177,.192),.55)
embroidery=material('Arcteryx white embroidery',(.86,.88,.86),.87)

# Tangent-space micro normals survive glTF directly; no Cycles-only bump node.
for mat,kind,strength in [(fleece,'fleece',.5),(shell,'shell',.12),(trousers,'shell',.12),(skin,'skin',.10),(hair,'hair',.10)]:
    nodes=mat.node_tree.nodes;bsdf=nodes.get('Principled BSDF')
    for link in list(mat.node_tree.links):
        if link.to_socket==bsdf.inputs['Normal']:mat.node_tree.links.remove(link)
    image=bpy.data.images.new(mat.name+' tangent normal',width=128,height=128,alpha=False);image.colorspace_settings.name='Non-Color';pix=[];rng=random.Random(18)
    for y in range(128):
        for x in range(128):
            nx=(rng.random()-.5)*.35;ny=(rng.random()-.5)*.35
            if kind=='hair':nx=(rng.random()-.5)*.075;ny=(rng.random()-.5)*.035
            pix.extend((.5+nx,.5+ny,1,1))
    image.pixels[:]=pix;image.update();image.pack()
    tex=nodes.new('ShaderNodeTexImage');tex.image=image
    normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=strength
    mat.node_tree.links.new(tex.outputs['Color'],normal.inputs['Color']);mat.node_tree.links.new(normal.outputs['Normal'],bsdf.inputs['Normal'])
image=bpy.data.images.new('Original sandy hair strands',width=512,height=256,alpha=True);pix=[];fade_rng=random.Random(2051)
for y in range(256):
    for x in range(512):
        # Fine directional fibres, broad root variation and small clipped gaps.
        # A broad stochastic density ramp blends into stubble instead of a band.
        phase=x*3.1+math.sin(y*.055+x*.012)*2.4+fade_rng.random()*.8
        # Rotate the fibre grain as it climbs the fade and break up the cap
        # with coarser overlapping locks. Match the crown to the card roots.
        crown=min(1,y/115)
        flow=x*.31+y*.65+3*math.sin(x*.035+y*.061)
        v=.90+.045*math.sin(phase+flow)+.055*math.cos(flow)+.05*(fade_rng.random()-.5)
        colour=(.44+.16*crown,.33+.145*crown,.23+.09*crown)
        if y>243:colour=(.39,.295,.205)  # dedicated eyebrow fibres
        coverage=min(1,max(0,y/100))
        coverage=coverage*coverage*(3-2*coverage)
        pix.extend((*[channel*v for channel in colour],1 if fade_rng.random()<coverage else 0))
image.pixels[:]=pix;image.pack();nodes=hair.node_tree.nodes;tex=nodes.new('ShaderNodeTexImage');tex.image=image
hair.node_tree.links.new(tex.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
hair.node_tree.links.new(tex.outputs['Alpha'],nodes.get('Principled BSDF').inputs['Alpha'])
hair.surface_render_method='DITHERED';hair.alpha_threshold=.5

# All edit-bone axes are parallel. Runtime sagittal rotations therefore use the
# same local X axis at hip, knee and ankle, independent of limb rest direction.
arm=bpy.data.armatures.new('David shared skeleton');rig=bpy.data.objects.new('DavidRig',arm);bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
locations={'Root':(0,0,0),'Pelvis':(0,0,.97),'Spine':(0,0,1.18),'Head':(0,0,1.57)}
parents={'Pelvis':'Root','Spine':'Pelvis','Head':'Spine'}
for side,x in [('R',-.105),('L',.105)]:
    locations.update({f'Hip_{side}':(x,0,.97),f'Knee_{side}':(x,0,.53),f'Ankle_{side}':(x,0,.105),f'Shoulder_{side}':(math.copysign(.23,x),0,1.46),f'Elbow_{side}':(math.copysign(.265,x),0,1.16),f'Wrist_{side}':(math.copysign(.28,x),0,.925)})
    parents.update({f'Hip_{side}':'Pelvis',f'Knee_{side}':f'Hip_{side}',f'Ankle_{side}':f'Knee_{side}',f'Shoulder_{side}':'Spine',f'Elbow_{side}':f'Shoulder_{side}',f'Wrist_{side}':f'Elbow_{side}'})
for name,co in locations.items():
    b=arm.edit_bones.new(name);b.head=co;b.tail=(co[0],co[1],co[2]+.1)
for name,parent in parents.items():arm.edit_bones[name].parent=arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)

def weights(obj,fn):
    groups={}
    for v in obj.data.vertices:
        for name,w in fn(v.co).items():
            if w<=0:continue
            if name not in groups:groups[name]=obj.vertex_groups.new(name=name)
            groups[name].add([v.index],w,'REPLACE')

def fixed(name):return lambda p:{name:1}
def blend(a,b,z,width=.08):
    def f(p):
        t=max(0,min(1,(p.z-z)/width+.5));return {a:t,b:1-t}
    return f

def limb_weights(side,arm_limb=False):
    def f(p):
        if arm_limb:
            if p.z<1.03:return {f'Elbow_{side}':1}
            t=max(0,min(1,(p.z-1.16)/.13+.5));return {f'Shoulder_{side}':t,f'Elbow_{side}':1-t}
        if p.z<.22:
            t=max(0,min(1,(p.z-.17)/.12+.5));return {f'Knee_{side}':t,f'Ankle_{side}':1-t}
        t=max(0,min(1,(p.z-.53)/.16+.5));return {f'Hip_{side}':t,f'Knee_{side}':1-t}
    return f

def mesh(name,verts,faces,mat,weight,uvs=None):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj);data.materials.append(mat)
    for p in data.polygons:p.use_smooth=True
    if uvs:
        layer=data.uv_layers.new(name='UVMap')
        for p in data.polygons:
            for li in p.loop_indices:layer.data[li].uv=uvs[data.loops[li].vertex_index]
    else:
        layer=data.uv_layers.new(name='UVMap')
        for p in data.polygons:
            for li in p.loop_indices:
                co=data.vertices[data.loops[li].vertex_index].co;layer.data[li].uv=(co.x*3+co.y*2,co.z*2)
    weights(obj,weight);meshes.append(obj);return obj

def ellipsoid(name,loc,scale,mat,weight,segments=16,rings=10):
    verts=[];uv=[];faces=[]
    for j in range(rings+1):
        lat=math.pi*j/rings
        for i in range(segments+1):
            a=math.pi*2*i/segments;verts.append((loc[0]+scale[0]*math.sin(lat)*math.cos(a),loc[1]+scale[1]*math.sin(lat)*math.sin(a),loc[2]+scale[2]*math.cos(lat)));uv.append((i/segments,j/rings))
    for j in range(rings):
        for i in range(segments):
            a=j*(segments+1)+i;faces.append((a,a+1,a+segments+2,a+segments+1))
    return mesh(name,verts,faces,mat,weight,uv)

def loft(name,profile,mat,weight,segments=24,centre_x=0,fold=0):
    # profile=(z,half-width,half-depth,centre-y), smooth circumferential garment.
    verts=[];uv=[];faces=[]
    for j,(z,w,d,y) in enumerate(profile):
        for i in range(segments+1):
            a=math.pi*2*i/segments;s=math.sin(a);c=math.cos(a)
            ripple=fold*(math.sin(a*5+z*48)*.58+math.sin(a*9-z*32)*.42)
            verts.append((centre_x+s*(w+ripple),y-c*(d+ripple*.7),z+fold*.25*math.sin(a*7+z*30)));uv.append((i/segments,j/max(1,len(profile)-1)))
    for j in range(len(profile)-1):
        for i in range(segments):
            a=j*(segments+1)+i;faces.append((a,a+1,a+segments+2,a+segments+1))
    faces.extend([tuple(reversed(range(segments))),tuple((len(profile)-1)*(segments+1)+i for i in range(segments))])
    return mesh(name,verts,faces,mat,weight,uv)

def curve(name,points,radius,mat,weight,sides=5):
    verts=[];faces=[]
    for j,co in enumerate(points):
        p=Vector(co);prev=Vector(points[max(0,j-1)]);nxt=Vector(points[min(len(points)-1,j+1)]);t=(nxt-prev).normalized()
        axis=Vector((0,0,1)) if abs(t.z)<.9 else Vector((1,0,0));u=t.cross(axis).normalized();v=t.cross(u).normalized()
        for i in range(sides):
            q=p+radius*(u*math.cos(i*math.tau/sides)+v*math.sin(i*math.tau/sides));verts.append(tuple(q))
    for j in range(len(points)-1):
        for i in range(sides):a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
    return mesh(name,verts,faces,mat,weight)

# Anatomical face topology from the official CC0 MakeHuman hm08 base mesh.
# Shape target + local proportional sculpting are applied before extracting the
# head. Clothes, body, rig and hair remain authored for this project.
raw=[];group='';groups={}
for line in (ROOT/'art/vendor/makehuman/base.obj').read_text().splitlines():
    if line.startswith('v '):raw.append(Vector(tuple(map(float,line.split()[1:]))))
    elif line.startswith('g '):group=line[2:]
    elif line.startswith('f '):
        f=[int(t.split('/')[0])-1 for t in line.split()[1:]];groups.setdefault(group,[]).append(f)
for line in (ROOT/'art/vendor/makehuman/male-young.target').read_text().splitlines():
    if not line or line.startswith('#'):continue
    i,x,y,z=line.split();raw[int(i)]+=Vector((float(x),float(y),float(z)))*.92
body_ids=set(i for f in groups['body'] for i in f)
def centre(group):
    ids=set(i for f in groups[group] for i in f);return sum((raw[i] for i in ids),Vector())/len(ids)
eye_centre=centre('joint-l-eye');top=max(raw[i].y for i in body_ids)
scale=.125/(top-eye_centre.y)
def anatomy(p):
    x=p.x*.105;y=-(p.z-eye_centre.z)*.103-.076;z=1.695+(p.y-eye_centre.y)*scale
    # Reference-guided narrower nasal bridge and stronger angular lower face.
    front=max(0,min(1,(-y-.06)/.05));nose=math.exp(-((z-1.665)/.033)**2)
    if abs(x)<.027:x*=1-.11*nose*front
    jaw=math.exp(-((z-1.608)/.022)**2);x*=1+.075*jaw
    # Neutral, fuller lips and gently lifted corners replace the template frown.
    mouth=math.exp(-((z-1.614)/.010)**2)*front
    corner=min(1,abs(x)/.026)
    z+=.0036*mouth*corner*corner
    y-=.0015*mouth*(1-corner*.45)
    # Reduce the long pointed chin while preserving the already fitted neck.
    chin=math.exp(-((z-1.587)/.014)**2)*front
    z+=.0025*chin;y+=.0015*chin
    cheek=math.exp(-((abs(x)-.049)/.028)**2-((z-1.647)/.025)**2)*front
    y-=.0018*cheek
    # Taper the anatomical neck continuously into the collar. Clamping X/Y
    # separately left a square ledge at the nape and a visible horizontal cut.
    # Preserve the jaw above 1.605 m; the lower ellipse continues inside cloth.
    if z<1.605:
        t=max(0,min(1,(z-1.545)/.060));t=t*t*(3-2*t)
        angle=math.atan2(x,-(y-.002))
        x=.047*math.sin(angle)*(1-t)+x*t
        y=(.002-.042*math.cos(angle))*(1-t)+y*t
    return (x,y,z)
converted=[anatomy(p) for p in raw]
selected=[f for f in groups['body'] if all(converted[i][2]>1.485 for i in f)]
ids=sorted(set(i for f in selected for i in f));index={v:i for i,v in enumerate(ids)}
# Anchor the part under the collar to the spine. Blend only the exposed
# neck so counter-rotation at a sprint cannot open a gap below the head.
head=mesh('Reference-shaped anatomical head',[converted[i] for i in ids],[[index[i] for i in f] for f in selected],skin,blend('Head','Spine',1.574,.056))
# Ear lobes, eye sockets, nasolabial planes, nostrils, philtrum and lips are all
# connected in this mesh instead of assembled from floating primitive pieces.
from mathutils.bvhtree import BVHTree
bvh=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons],all_triangles=False)
def surface(x,z):
    hit=bvh.ray_cast(Vector((x,-.3,z)),Vector((0,1,0)),.6)[0]
    return hit.y if hit else -.075
for side in [-1,1]:
    centre_eye=centre('joint-l-eye' if side>0 else 'joint-r-eye');ex,ey,ez=anatomy(centre_eye)
    ellipsoid('Anatomical eyeball',(ex,ey,ez),(.0136,.0119,.0121),eye,fixed('Head'),24,14)
    # Iris discs sit on the spherical corneal surface; lids cover their rim.
    ellipsoid('Iris',(ex,ey-.01125,ez),(.0053,.0010,.0053),iris,fixed('Head'),24,10)
    ellipsoid('Pupil',(ex,ey-.01212,ez),(.002,.00035,.002),dark,fixed('Head'),16,8)
    # Lower, mostly straight brows match the reference; individual short strokes
    # break up the edge without the former drawn-on raised eyebrow tube.
    for i in range(58):
        u=i/57;x=side*(.015+u*.041);z=ez+.015+.002*math.sin(u*math.pi)-.002*u+random.uniform(-.0007,.0007)
        length=random.uniform(.0022,.0044)*(1-u*.50);y=surface(x,z)-.0006
        sweep=side*(.0007+.0027*u)
        curve('Brow strand',[(x,y,z-.0012),(x+sweep*.45,y-.0004,z+length*.55),(x+sweep,y-.0002,z+length)],.00024,hair,fixed('Head'),3)

# Opaque close-cut scalp under the crown cards. Strand cards alone exposed the
# skin in browser lighting, making a dense short haircut read as thinning hair.
# Clip the anatomical surface to a shaped hairline and offset it only 1.2 mm;
# this follows the skull instead of adding a helmet-shaped primitive.
def hairline(p):
    front=max(0,min(1,(-p.y-.015)/.09))
    return 1.675+.088*front+.0025*math.sin(p.x*220+p.y*100)+.001*math.sin(p.x*570)
cap_vertices=[];cap_faces=[];cap_uv=[]
for polygon in head.data.polygons:
    source=[head.data.vertices[i] for i in polygon.vertices]
    # The anatomical mesh includes ear surfaces; these are never scalp.
    if any(abs(v.co.x)>.078 and v.co.z<1.73 for v in source):continue
    clipped=[]
    for a,b in zip(source,source[1:]+source[:1]):
        da=a.co.z-hairline(a.co);db=b.co.z-hairline(b.co)
        if da>=0:clipped.append((a.co.copy(),a.normal.copy()))
        if (da>=0)!=(db>=0):
            t=da/(da-db);clipped.append((a.co.lerp(b.co,t),a.normal.lerp(b.normal,t).normalized()))
    if len(clipped)<3:continue
    face=[]
    for co,normal in clipped:
        face.append(len(cap_vertices));cap_vertices.append(tuple(co+normal*.0012))
        cap_uv.append((math.atan2(co.x,co.y)/math.tau+.5,max(0,min(.90,(co.z-hairline(co))/.065*.40))))
    cap_faces.append(tuple(face))
# Brows sample the opaque rows of the same atlas; only scalp UVs use the fade.
for obj in meshes:
    if obj.data.materials[0]==hair:
        for loop in obj.data.uv_layers.active.data:loop.uv.y=.985
mesh('Dense close-cut blonde scalp',cap_vertices,cap_faces,hair,fixed('Head'),cap_uv)

# Original RGBA hair-strand atlas: individual strands and irregular taper are
# painted analytically into a small image; no reference photograph is embedded.
cardmat=material('Textured sandy hair clumps',(.24,.17,.105),.93)
cardmat.use_backface_culling=False
image=bpy.data.images.new('Original tapered strand atlas',width=256,height=512,alpha=True)
pix=[];rng=random.Random(38);strands=[(rng.uniform(.10,.90),rng.uniform(-.12,.12),rng.uniform(.5,1.6),rng.uniform(.55,1)) for _ in range(70)]
for j in range(512):
    t=j/511
    for i in range(256):
        u=i/255;alpha=0
        for start,drift,phase,end in strands:
            if t>end:continue
            centre_u=.5+(start-.5)*(1-t*.72)+drift*t+math.sin(t*4+phase)*.012
            width=.0025*(1-t*.60)
            alpha=max(alpha,math.exp(-((u-centre_u)/width)**2)*min(1,(end-t)*60))
        alpha=max(alpha,min(1,2.4*max(0,1-abs(u-.5)/(.44*(1-t*.64)))*(1-t*.45)))
        alpha*=min(1,t*12+.65)
        shade=.88+.12*math.sin(i*1.7+j*.04)+.08*math.sin(i*.16)+.06*math.sin(i*.043+j*.009)
        root_tone=.96+.06*t
        pix.extend((.65*shade*root_tone,.52*shade*root_tone,.335*shade*root_tone,alpha))
image.pixels[:]=pix;image.update();image.pack();nodes=cardmat.node_tree.nodes;bsdf=nodes.get('Principled BSDF');tex=nodes.new('ShaderNodeTexImage');tex.image=image
cardmat.node_tree.links.new(tex.outputs['Color'],bsdf.inputs['Base Color'])
cut=nodes.new('ShaderNodeMath');cut.operation='GREATER_THAN';cut.inputs[1].default_value=.42
cardmat.node_tree.links.new(tex.outputs['Alpha'],cut.inputs[0]);cardmat.node_tree.links.new(cut.outputs[0],bsdf.inputs['Alpha'])
cardmat.surface_render_method='DITHERED'
# glTF exports a hard alpha mask for stable mobile depth/ordering.
cardmat.alpha_threshold=.42
# Textured crown strands break the silhouette above the opaque short-hair base.
# Most point toward the back/crown, with a few irregular short front locks.
rng=random.Random(2047)
for i in range(455):
    angle=rng.uniform(0,math.tau);rad=math.sqrt(rng.random())
    x=math.sin(angle)*.073*rad;y=-.009+math.cos(angle)*.091*rad
    hit,root_normal,_,_=bvh.ray_cast(Vector((x,y,2)),Vector((0,0,-1)),.6)
    if hit is None or hit.z<1.747:continue
    # Layers overlap like a cropped cut. Build the outer edge on the actual
    # scalp at each sample so the side and back locks wrap over the fade.
    length=rng.uniform(.019,.040)
    width=rng.uniform(.005,.0095)
    front=max(0,min(1,(-y-.014)/.06))
    direction=Vector((x*5+rng.uniform(-.54,.26),.66-1.55*front+rng.uniform(-.34,.34),0)).normalized()
    direction-=root_normal*direction.dot(root_normal);direction.normalize()
    across=direction.cross(root_normal).normalized()
    lift=rng.uniform(.003,.0085)
    skew=rng.uniform(-.006,.006)
    vv=[];ff=[];uv=[]
    for j,t in enumerate([0,.22,.50,.76,1]):
        c=hit+direction*length*t+across*skew*t*t
        # Nearest surface stays within strand length even at a steep temple.
        surface_hit,surface_normal,_,_=bvh.find_nearest(c)
        centre=surface_hit+surface_normal*(-.0019*(1-t)+.0021*t+lift*math.sin(t*math.pi*.80))
        tangent=across-surface_normal*across.dot(surface_normal);tangent.normalize()
        for u in ([.5] if j in (0,4) else [0,.5,1]):
            width_at_t=width*(1-.92*t**1.5)
            p=centre+tangent*(u-.5)*width_at_t+surface_normal*(math.sin(u*math.pi)*.0008*(1-t))
            vv.append(tuple(p));uv.append((u,t))
    ff=[(0,2,1),(0,3,2),(1,2,5,4),(2,3,6,5),(4,5,8,7),(5,6,9,8),(7,8,10),(8,9,10)]
    o=mesh('Short textured crown clump',vv,ff,cardmat,fixed('Head'),uv);o['outfit']='Outfit_Fleece'


# Garments have shaped shoulder/chest/waist volumes and small folds where fabric
# gathers at elbows, cuffs and waist. Each garment becomes one skinned mesh.
torso=[(.94,.164,.091,0),(.956,.176,.10,0),(.982,.179,.105,0),(1.02,.177,.103,0),(1.08,.179,.108,0),(1.16,.189,.116,0),(1.25,.205,.121,0),(1.34,.224,.119,0),(1.41,.228,.110,0),(1.465,.204,.091,0),(1.49,.145,.066,0),(1.505,.068,.047,0)]
for weather,mat,trim,prefix,extra in [(False,fleece,teal,'Outfit_Fleece',0),(True,shell,shelltrim,'Outfit_Shell',.006)]:
    start=len(meshes)
    jacket=loft('Tailored jacket',[(z,w+extra,d+extra,y) for z,w,d,y in torso],mat,blend('Spine','Pelvis',1.14,.28),32,fold=.0025 if not weather else .0035)
    # Short tension folds at the waist and shoulder blades catch the rim key.
    for v in jacket.data.vertices:
        x,y,z=v.co
        if y>0:
            side=abs(x)
            waist=math.exp(-((z-1.02)/.10)**2)
            tension=math.exp(-((z-1.30)/.16)**2)
            v.co.y+=.011*waist*math.sin(81*z+25*x)+.006*tension*math.sin(59*x+z*13)
            v.co.z+=.008*waist*math.sin(55*x+11*z)
    if weather:
        # Match the surface sampled for embroidery to the exact GLB triangles.
        import bmesh
        surface_mesh=bmesh.new();surface_mesh.from_mesh(jacket.data)
        bmesh.ops.triangulate(surface_mesh,faces=list(surface_mesh.faces))
        surface_mesh.to_mesh(jacket.data);surface_mesh.free()
        shell_chest=BVHTree.FromPolygons([v.co for v in jacket.data.vertices],[list(p.vertices) for p in jacket.data.polygons],all_triangles=False)
        def shell_front(x,z):
            hit=shell_chest.ray_cast(Vector((x,-.3,z)),Vector((0,1,0)),.6)[0]
            return hit.y-.0018 if hit else -.13
    # A folded rim and inner wall surround the neck rather than a capped disk.
    collar=loft('Collar',[(1.475,.066,.054,0),(1.527,.061,.055,0),(1.535,.057,.052,0),(1.535,.053,.048,0),(1.505,.054,.046,0)],trim,fixed('Spine'),32)
    # Loft adds end caps; both ends lie within the garment, but removing them
    # keeps this a genuine open neckline for side and high camera views.
    import bmesh
    bm=bmesh.new();bm.from_mesh(collar.data)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if len(f.verts)>4],context='FACES')
    bm.to_mesh(collar.data);bm.free()
    loft('Hem',[(.944,.17+extra,.097+extra,0),(.96,.179+extra,.103+extra,0)],trim if weather else fleece,fixed('Pelvis'),24)
    # Sculpt an arcuate rear shoulder yoke on the side the follow camera
    # actually sees. Project the piping to the jacket, including cloth folds.
    jacket_surface=BVHTree.FromPolygons([v.co for v in jacket.data.vertices],[list(f.vertices) for f in jacket.data.polygons])
    yoke=[]
    for sample in range(25):
        u=sample/12-1
        x=.206*u
        height=1.367+.046*u*u
        hit=jacket_surface.ray_cast(Vector((x,.3,height)),Vector((0,-1,0)),.6)[0]
        if hit:yoke.append((x,hit.y+.0012,height))
    curve('Rear yoke binding',yoke,.0022 if weather else .0016,trim if weather else mat,fixed('Spine'),5)
    # Seams are very small; large seam cords are a common toy-like artifact.
    for side in [-1,1]:
        curve('Raglan seam',[(side*.055,-.049,1.495),(side*.13,-.09,1.45),(side*.204,-.106,1.37)],.0014,trim,fixed('Spine'))
        curve('Pocket welt',[(side*.10,-.12-extra,1.19),(side*.14,-.118-extra,1.08),(side*.14,-.11-extra,1.035)],.0024,trim,blend('Spine','Pelvis',1.14,.28))
    if weather:
        curve('Waterproof zip',[(0,-.108,.955),(0,-.126,1.22),(0,-.12,1.39),(0,-.059,1.525)],.0026,dark,blend('Spine','Pelvis',1.14,.28))
        # Small original stitched skeletal-bird mark, above the white wordmark.
        # Raised embroidery remains visible over the graphite shell, not buried
        # in its curved chest surface or merged into the dark seam material.
        strokes=[
            [(-.005,.017),(-.003,.010),(.001,.002),(.003,-.007),(.007,-.014)],
            [(-.005,.017),(-.010,.019),(-.014,.016),(-.010,.014),(-.005,.017)],
            [(-.002,.008),(-.014,.012),(-.025,.007),(-.030,.002)],
            [(-.025,.007),(-.028,.013)],[(-.025,.007),(-.033,.006)],
            [(.001,.004),(.012,.015),(.023,.012),(.029,.005)],
            [(.023,.012),(.027,.019)],[ (.023,.012),(.032,.014)],
            [(.003,-.005),(-.009,-.009),(-.016,-.018),(-.022,-.019)],
            [(.005,-.010),(.015,-.015),(.021,-.022),(.027,-.023)],
            [(.007,-.014),(.004,-.024),(-.001,-.029)],
        ]
        for points in strokes:
            curve('White skeletal bird embroidery',[(.083+x,shell_front(.083+x,1.389+z),1.389+z) for x,z in points],.00065,embroidery,fixed('Spine'),4)
        for z in [.008,.003,-.002,-.007]:
            curve('Embroidered rib',[(x,shell_front(x,h),h) for x,h in [(.078,1.389+z),(.083,1.387+z),(.088,1.388+z)]],.00045,embroidery,fixed('Spine'),4)
    else:
        # Contrasting chest label sits above the fleece surface, with a
        # simplified original mountain silhouette and readable cream wordmark.
        mesh('Patagonia chest patch',[(.046,-.132,1.320),(.132,-.132,1.320),(.132,-.132,1.359),(.046,-.132,1.359)],[(0,1,2,3)],dark,fixed('Spine'))
        mesh('Chest patch mountain',[(.048,-.133,1.344),(.059,-.133,1.350),(.069,-.133,1.346),(.083,-.133,1.356),(.095,-.133,1.349),(.108,-.133,1.354),(.130,-.133,1.344)],[(0,1,2,3,4,5,6)],teal,fixed('Spine'))
        # Snap placket formed as a fitted patch, with small actual snaps.
        mesh('Snap-T placket',[(x,-d,z) for z,d in [(1.31,.123),(1.38,.117),(1.445,.104),(1.48,.075),(1.527,.054)] for x in [-.014,.014]],[(i,i+1,i+3,i+2) for i in [0,2,4,6]],teal,fixed('Spine'))
        for z,d in [(1.335,.123),(1.385,.119),(1.435,.109),(1.485,.071)]:ellipsoid('Snap',(0,-d-.002,z),(.003,.002,.003),dark,fixed('Spine'),8,4)
        mesh('Chest pocket',[(-.144,-.123,1.27),(-.077,-.123,1.27),(-.077,-.121,1.355),(-.144,-.121,1.355)],[(0,1,2,3)],fleece,fixed('Spine'))
        curve('Pocket flap',[(-.146,-.124,1.355),(-.11,-.126,1.344),(-.075,-.124,1.355)],.004,teal,fixed('Spine'))
    for side,x in [('R',-.205),('L',.205)]:
        # Arm centres vary continuously down the jacket sleeve.
        sleeve=[(.93,.038,.039,0),(.958,.049,.051,0),(.982,.046,.048,0),(1.00,.053,.054,0),(1.07,.058,.057,0),(1.13,.059,.055,-.003),(1.16,.066,.06,.006),(1.19,.059,.053,0),(1.215,.064,.058,0),(1.28,.067,.063,0),(1.37,.064,.060,0),(1.42,.062,.057,0),(1.45,.042,.042,0),(1.47,.006,.008,0)]
        o=loft('Sleeve',[(z,w+extra,d+extra,y) for z,w,d,y in sleeve],mat,limb_weights(side,True),22,centre_x=x,fold=.0036)
        for v in o.data.vertices:v.co.x+=math.copysign((1.46-v.co.z)*.132,x)
        loft('Cuff',[(.927,.039+extra,.041+extra,0),(.949,.041+extra,.043+extra,0)],trim,fixed(f'Elbow_{side}'),20,centre_x=math.copysign(.275,x))
    if weather:
        # Open hood wraps behind the face and broadens into the shoulder yoke.
        rows=[(1.385,.148,.105,.018,.78),(1.45,.112,.108,.017,.75),(1.53,.095,.110,.015,.74),(1.62,.100,.116,.011,.74),(1.67,.103,.117,.012,.735),(1.72,.099,.117,.012,.73),(1.79,.088,.106,.014,.70),(1.84,.07,.084,.017,.64),(1.872,.035,.045,.019,.5),(1.879,.003,.005,.019,.4)]
        vv=[];ff=[]
        for j,(z,w,d,y,opening) in enumerate(rows):
            for i in range(33):
                a=opening+(math.tau-2*opening)*i/32
                vv.append((w*math.sin(a),y-d*math.cos(a),z-.035*max(0,min(1,(z-1.53)/.24))+.0015*math.sin(i*.8+j)))
        for j in range(len(rows)-1):
            for i in range(32):a=j*33+i;ff.append((a,a+1,a+34,a+33))
        mesh('Shoulder-connected hood',vv,ff,shell,blend('Head','Spine',1.6,.2))
        shell.use_nodes=True;shell.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.62
        for sign in [-1,1]:
            pts=[(sign*w*math.sin(a),y-d*math.cos(a),z-.035*max(0,min(1,(z-1.53)/.24))) for z,w,d,y,a in rows[:-1]]
            curve('Hood binding',pts,.003,shelltrim,blend('Head','Spine',1.6,.2))
            curve('Hood drawcord',[(sign*.06,-.072,1.56),(sign*.065,-.124,1.46),(sign*.062,-.128,1.40)],.0016,dark,fixed('Spine'))
    for o in meshes[start:]:o['outfit']=prefix

# Shared trousers/boots, connected at the pelvis and deforming through knees.
loft('Trouser pelvis',[(.872,.153,.094,.005),(.919,.177,.109,.006),(.983,.161,.091,0)],trousers,fixed('Pelvis'),28,fold=.002)
for side,x in [('R',-.103),('L',.103)]:
    loft('Trouser leg',[(.095,.054,.062,.008),(.117,.059,.065,.005),(.15,.065,.070,0),(.19,.059,.065,0),(.22,.068,.072,0),(.33,.073,.079,.006),(.41,.072,.082,.009),(.46,.068,.075,0),(.49,.073,.078,0),(.516,.067,.074,-.004),(.545,.073,.085,-.006),(.59,.075,.083,-.004),(.68,.085,.086,0),(.79,.091,.094,.004),(.87,.092,.100,.008),(.93,.086,.098,.004),(.96,.08,.093,0)],trousers,limb_weights(side),20,centre_x=x,fold=.0037)
    # Compression folds around the back of the knee and boot opening break
    # up the cylindrical trouser silhouette when the leg flexes.
    leg=meshes[-1]
    for v in leg.data.vertices:
        height=v.co.z
        back=max(0,v.co.y/.069)
        strength=.006*math.exp(-((height-.53)/.098)**2)*back+.003*math.exp(-((height-.16)/.07)**2)
        ripple=strength*math.sin(height*102+(v.co.x-x)*43)
        v.co.y+=ripple
        v.co.x+=(v.co.x-x)*ripple*4
        # Narrow the stance at the inseam as fabric joins the seat.
        if height>.69:v.co.x-=x*.18*min(1,(height-.69)/.21)
    curve('Outer trouser seam',[(x+math.copysign(w,x),.01,z) for w,z in [(.062,.14),(.069,.24),(.075,.34),(.069,.49),(.076,.57),(.088,.71),(.081,.83),(.076,.93)]],.0018,shoe,limb_weights(side),3)
    # Shoe extends toward -Y, low toe box and heel collar, separate matte sole.
    ellipsoid('Trail shoe',(x,-.045,.068),(.059,.122,.059),shoe,fixed(f'Ankle_{side}'),20,10)
    ellipsoid('Rubber outsole',(x,-.048,.026),(.061,.124,.020),sole,fixed(f'Ankle_{side}'),20,8)
    # Stacked trail midsole and heel counter above the rolling outsole.
    loft('Cushioned midsole',[(.027,.059,.112,-.049),(.042,.063,.122,-.049),(.055,.061,.118,-.048)],shoe,fixed(f'Ankle_{side}'),16,centre_x=x)
    curve('Heel pull',[(x-.014,.066,.059),(x,.082,.106),(x+.014,.066,.059)],.004,sole,fixed(f'Ankle_{side}'),4)
    curve('Shoe welt',[(x-.05,-.13,.039),(x,-.169,.037),(x+.05,-.13,.039)],.002,sole,fixed(f'Ankle_{side}'))
    for y in [-.04,-.06,-.08,-.10]:curve('Lace',[(x-.025,y,.112),(x+.025,y-.008,.112)],.0018,dark,fixed(f'Ankle_{side}'))
    # Hands have separate thumb and subtle finger separations, at human scale.
    hx=math.copysign(.285,x)
    ellipsoid('Palm',(hx,-.002,.87),(.033,.019,.054),skin,fixed(f'Elbow_{side}'),16,10)
    for i in range(4):
        xx=hx+(i-1.5)*.014
        ellipsoid('Finger',(xx,-.002,.822+abs(i-1.4)*.004),(.0075,.009,.032-abs(i-1.4)*.003),skin,fixed(f'Elbow_{side}'),10,8)
    ellipsoid('Thumb',(hx-math.copysign(.032,x),-.012,.863),(.011,.014,.027),skin,fixed(f'Elbow_{side}'),12,8)

# Original skin albedo atlas with subtle pore/complexion variation, muted lips,
# beard shadow and clipped side/back hair fade. No photo pixels are projected.
size=512;image=bpy.data.images.new('Original skin complexion atlas',width=size,height=size,alpha=False);pixels=[];rng=random.Random(71)
for j in range(size):
    v=j/(size-1);z=1.48+v*.36
    for i in range(size):
        angle=(i/(size-1)-.5)*math.tau;x=math.sin(angle)*.095
        front=max(0,math.cos(angle))**4
        variation=(rng.random()-.5)*.013+.004*math.sin(i*.051+j*.037)
        color=[.625+variation,.448+variation,.367+variation]
        blush=math.exp(-((abs(x)-.047)/.025)**2-((z-1.662)/.022)**2)*front
        lip_z=1.614+.0036*min(1,abs(x)/.026)**2
        mouth=math.exp(-(x/.027)**6-((z-lip_z)/.0075)**4)*front
        nose=math.exp(-(x/.014)**2-((z-1.657)/.018)**2)*front
        stubble=math.exp(-((z-1.591)/.022)**2)*(.25+.75*min(1,abs(x)/.035))*front
        socket=math.exp(-((abs(x)-.034)/.019)**2-((z-1.685)/.008)**2)*front
        color[0]+=.016*blush+.013*nose-.012*mouth-.012*stubble-.014*socket
        color[1]-=.016*blush+.016*nose+.062*mouth+.013*stubble+.016*socket
        color[2]-=.008*blush+.012*nose+.032*mouth+.011*stubble+.012*socket
        if rng.random()<.012 and z<1.70:color=[c-.018*front for c in color]
        pixels.extend((*color,1))
image.pixels[:]=pixels;image.update();image.pack()
nodes=skin.node_tree.nodes;bsdf=nodes.get('Principled BSDF');tex=nodes.new('ShaderNodeTexImage');tex.image=image
skin.node_tree.links.new(tex.outputs['Color'],bsdf.inputs['Base Color'])
for o in meshes:
    if o.data.materials[0]!=skin:continue
    uv=o.data.uv_layers.active
    for poly in o.data.polygons:
        for li in poly.loop_indices:
            co=o.data.vertices[o.data.loops[li].vertex_index].co
            if co.z>1.48:uv.data[li].uv=(math.atan2(co.x,-co.y)/math.tau+.5,(co.z-1.48)/.36)
            else:uv.data[li].uv=(.04+(co.x%.02),.35+(co.z%.2))
    attr=o.data.color_attributes.new(name='Complexion',type='FLOAT_COLOR',domain='POINT')
    for vertex in o.data.vertices:
        x,y,z=vertex.co;front=max(0,min(1,(-y-.015)/.09));line=1.648+.116*front
        fade=max(0,min(1,(z-line)/.055));fade=fade*fade*(3-2*fade)
        if abs(x)>.078 and z<1.73:fade=0
        # Thin root colour rather than a separate opaque cap, softened into fade.
        crown=max(0,min(1,(z-1.76)/.03))
        root_color=(.61-.06*crown,.56-.06*crown,.44-.06*crown)
        attr.data[vertex.index].color=tuple(1+fade*(c-1) for c in root_color)+(1,)
vertex=nodes.new('ShaderNodeVertexColor');vertex.layer_name='Complexion'
mix=nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
skin.node_tree.links.new(tex.outputs['Color'],mix.inputs[1]);skin.node_tree.links.new(vertex.outputs['Color'],mix.inputs[2]);skin.node_tree.links.new(mix.outputs[0],bsdf.inputs['Base Color'])

# Fit every embroidered segment to the actual exported shell surface; endpoints
# alone let long stitch chords dip through the curved chest.
for obj in meshes:
    if obj.data.materials[0]==embroidery:
        for vertex in obj.data.vertices:vertex.co.y=shell_front(vertex.co.x,vertex.co.z)

# Join by visibility group and material: one skinned primitive per material,
# not hundreds of draw calls for individual face/garment details.
buckets={}
for o in meshes:buckets.setdefault((o.get('outfit','Common'),o.data.materials[0].name),[]).append(o)
final=[]
for (outfit,matname),objects in buckets.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();o=bpy.context.object;o.name=outfit+'__'+matname.replace(' ','_')
    # Robust outward normals for loft caps and connected ring strips.
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.remove_doubles(threshold=.00001);bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
    mod=o.modifiers.new('Shared skin deformation','ARMATURE');mod.object=rig;o.parent=rig
    final.append(o)
# Hood is deliberately open; backface rendering is only needed for this garment.
shell.use_backface_culling=False
# Named atlas lettering: original small fabric labels, no copied brand image.
# Text is converted to mesh, joined into the associated garment primitive.
for text,loc,size,mat,prefix in [('patagonia',(.089,-.134,1.326),.014,fleece,'Outfit_Fleece'),('ARC’TERYX',(.083,-.140,1.344),.010,embroidery,'Outfit_Shell')]:
    bpy.ops.object.text_add(location=loc,rotation=(math.pi/2,0,0));o=bpy.context.object;o.data.body=text;o.data.size=size;o.data.align_x='CENTER';o.data.extrude=0;o.data.resolution_u=2;o.data.materials.append(mat)
    bpy.ops.object.convert(target='MESH');o=bpy.context.object;weights(o,fixed('Spine'))
    if prefix=='Outfit_Shell':
        inverse=o.matrix_world.inverted()
        for v in o.data.vertices:
            point=o.matrix_world@v.co;point.y=shell_front(point.x,point.z);v.co=inverse@point
    target=next(p for p in final if p.name.startswith(prefix+'__') and p.data.materials[0]==mat)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);target.select_set(True);bpy.context.view_layer.objects.active=target;bpy.ops.object.join()

# Export a single shared skeleton, both outfit sets, compact embedded textures.
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for o in final:o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'character.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/'character.glb'),export_format='GLB',use_selection=True,export_yup=True,export_animations=False,export_skins=True,export_apply=False,export_image_format='AUTO',export_materials='EXPORT')
# Blender 5 emits dithered transparency as BLEND. Hair is intentionally a
# hard cutout: record that directly in the portable glTF material contract.
path=OUT/'character.glb';data=path.read_bytes();json_length=struct.unpack_from('<I',data,12)[0]
document=json.loads(data[20:20+json_length]);binary=data[20+json_length:]
for m in document['materials']:
    if m['name']=='Textured sandy hair clumps':m['alphaMode']='MASK';m['alphaCutoff']=.42
    if m['name']=='Sandy blonde hair':m['alphaMode']='MASK';m['alphaCutoff']=.5
# Blender inserts a white COLOR_0 when a named colour is multiplied by a
# texture, and emits the meaningful skin fade as COLOR_1. Standard glTF/Three
# materials multiply COLOR_0 only, so make that standard attribute authoritative.
skin_index=next(i for i,m in enumerate(document['materials']) if m['name']=='Skin warm natural')
for model in document['meshes']:
    for primitive in model['primitives']:
        attributes=primitive['attributes']
        if primitive.get('material')==skin_index and 'COLOR_1' in attributes:
            attributes['COLOR_0']=attributes.pop('COLOR_1')
payload=json.dumps(document,separators=(',',':')).encode();payload+=b' '*((-len(payload))%4)
path.write_bytes(struct.pack('<4sII',b'glTF',2,20+len(payload)+len(binary))+struct.pack('<I4s',len(payload),b'JSON')+payload+binary)
report={}
for outfit in ['Outfit_Fleece','Outfit_Shell']:
    active=[o for o in final if o.name.startswith('Common__') or o.name.startswith(outfit+'__')]
    report[outfit]={'meshes':len(active),'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in active)}
report['bytes']=(OUT/'character.glb').stat().st_size
print('CHARACTER_BUDGET '+json.dumps(report))

import sys
if '--export-only' in sys.argv:
    print('Character export complete')
    sys.exit(0)

# Cycles proof views; the exported artifact, not these studio lights, is runtime.
for o in final:o.hide_render=o.name.startswith('Outfit_Shell__')
world=bpy.data.worlds.new('Character studio');bpy.context.scene.world=world;world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.22,.25,.28,1);world.node_tree.nodes['Background'].inputs[1].default_value=.5
for name,loc,power,size in [('Key',(-3,-4,4),350,3),('Fill',(3,-2,3),130,3),('Rim',(2,3,4),180,2)]:
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.location=loc;o.rotation_euler=(Vector((0,0,1))-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(2.7,-5.5,2.2));cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,1.0))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=2.12;bpy.context.scene.camera=cam
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=32;scene.render.resolution_x=700;scene.render.resolution_y=900;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.render.filepath=str(PREVIEW/'character-fleece.png');bpy.ops.render.render(write_still=True)
for o in final:o.hide_render=o.name.startswith('Outfit_Fleece__')
cam.location=(.5,-3,1.6);cam.rotation_euler=(Vector((0,0,1.35))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=.78
scene.render.filepath=str(PREVIEW/'character-shell-front.png');bpy.ops.render.render(write_still=True)
cam.data.ortho_scale=2.12
cam.location=(2.8,4.7,2.1);cam.rotation_euler=(Vector((0,0,1.05))-cam.location).to_track_quat('-Z','Y').to_euler()
scene.render.filepath=str(PREVIEW/'character-shell-back.png');bpy.ops.render.render(write_still=True)
cam.location=(.3,-2.5,1.75);cam.rotation_euler=(Vector((0,0,1.72))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=.4
for o in final:o.hide_render=o.name.startswith('Outfit_Shell__')
scene.render.filepath=str(PREVIEW/'character-face.png');bpy.ops.render.render(write_still=True)

cam.location=(2.4,-.9,1.74);cam.rotation_euler=(Vector((0,0,1.69))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=.36
scene.render.filepath=str(PREVIEW/'character-profile.png');bpy.ops.render.render(write_still=True)

# Side proofs include the full neckline, where the skin must enter the collar.
cam.location=(2.4,-.18,1.66);cam.rotation_euler=(Vector((0,0,1.575))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.ortho_scale=.39
for weather,label in [(False,'fleece'),(True,'shell')]:
    for o in final:o.hide_render=o.name.startswith('Outfit_Fleece__' if weather else 'Outfit_Shell__')
    scene.render.filepath=str(PREVIEW/('character-neck-'+label+'.png'));bpy.ops.render.render(write_still=True)
