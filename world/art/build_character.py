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
eye=material('Eye ivory',(.187,.166,.149),.60)
iris=material('Grey blue iris',(.025,.064,.073),.40)
dark=material('Deep detail',(.025,.026,.026),.75)
trousers=material('Charcoal woven trousers',(.059,.071,.083),.8,'shell',12)
shoe=material('Charcoal trail shoe',(.048,.069,.081),.71)
sole=material('Rubber sole',(.34,.356,.35),.9)
fleece=material('Fleece warm cream',(.58,.53,.44),.95,'fleece',16)
teal=material('Patagonia muted teal trim',(.035,.145,.15),.85)
shell=material('Rain shell graphite',(.076,.102,.129),.48,'shell',14)
shelltrim=material('Shell taped seams',(.28,.36,.4),.45)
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
        v=.90+.020*math.sin(phase+flow+fade_rng.random()*1.9)+.012*math.cos(flow)+.09*(fade_rng.random()-.5)
        # A continuous stubble-to-hair gradient survives phone mipmaps,
        # where a stochastic cutout alone becomes a hard horizontal band.
        coverage=min(1,max(0,y/123))
        coverage=coverage*coverage*(3-2*coverage)
        stubble=(.514,.33,.248)
        strand=(.466+.131*crown,.344+.113*crown,.216+.08*crown)
        fibre=fade_rng.random()
        colour=tuple(b+(h*v-b)*coverage for b,h in zip(stubble,strand))
        if y>243:colour=(.339*v,.239*v,.158*v)  # brow fibres
        density=min(1,y/72)**1.35 if y<72 else 1
        pix.extend((*colour,1 if fibre<density else 0))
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

def eased(low,high,value):
    t=max(0,min(1,(value-low)/(high-low)))
    return t*t*(3-2*t)

def limb_weights(side,arm_limb=False):
    def f(p):
        if arm_limb:
            if p.z>1.403:
                # Anchor the sleeve head to the shoulder seam through a wave.
                spine=.83*eased(1.403,1.466,p.z)
                return {'Spine':spine,f'Shoulder_{side}':1-spine}
            if p.z<1.03:return {f'Elbow_{side}':1}
            t=max(0,min(1,(p.z-1.16)/.13+.5));return {f'Shoulder_{side}':t,f'Elbow_{side}':1-t}
        if p.z>.76:
            # Above the crotch the leg blends into the seat. Let the hip
            # stop carrying fabric once it is hidden under the waistband.
            seat=.91*eased(.766,.954,p.z)
            return {f'Hip_{side}':1-seat,'Pelvis':seat}
        if p.z<.22:
            t=eased(.078,.158,p.z);return {f'Knee_{side}':t,f'Ankle_{side}':1-t}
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
def joint_centre(group):
    ids=set(i for f in groups[group] for i in f);return sum((raw[i] for i in ids),Vector())/len(ids)
eye_centre=joint_centre('joint-l-eye');top=max(raw[i].y for i in body_ids)
scale=.125/(top-eye_centre.y)
def anatomy(p):
    x=p.x*.105;y=-(p.z-eye_centre.z)*.103-.076;z=1.695+(p.y-eye_centre.y)*scale
    # Reference-guided narrower nasal bridge and stronger angular lower face.
    front=max(0,min(1,(-y-.06)/.05));nose=math.exp(-((z-1.665)/.033)**2)
    if abs(x)<.027:x*=1-.11*nose*front
    jaw=math.exp(-((z-1.608)/.024)**2)
    x*=1+.082*jaw+.049*math.exp(-((z-1.652)/.027)**2)
    # A relaxed upper lid over blue-grey eyes and wider cheekbones.
    orbit=math.exp(-((abs(x)-.032)/.020)**4-((z-1.692)/.013)**2)*min(1,front*1.85)
    z+=orbit*((z-1.692)*.052+.00084*(abs(x)-.032)/.015-.00015)
    # A shallow brow shelf casts a natural lid shadow, with slight asymmetry.
    y-=.0032*math.exp(-((abs(x)-.031)/.026)**4-((z-1.707)/.008)**2)*front
    z+=.00064*math.tanh(x*80)*math.exp(-((z-1.694)/.041)**2)*front
    y+=.002*jaw*front*min(1,abs(x)/.055)
    y-=.0017*math.exp(-((z-1.680)/.029)**2-(x/.011)**2)*front
    # Neutral, fuller lips and gently lifted corners replace the template frown.
    mouth=math.exp(-((z-1.614)/.010)**2)*front
    corner=min(1,abs(x)/.026)
    bow=math.exp(-((abs(x)-.008)/.005)**2)-.57*math.exp(-(x/.004)**2)
    z+=.0032*mouth*corner*corner+.00128*bow*mouth*eased(1.613,1.621,z)
    y-=.0015*mouth*(1-corner*.45)
    # Carry the lower jaw forward until it breaks into the throat.
    chin=math.exp(-((z-1.587)/.014)**2)*front
    z+=.0021*chin;y-=.0067*chin
    cheek=math.exp(-((abs(x)-.049)/.028)**2-((z-1.647)/.025)**2)*front
    y-=.0018*cheek
    # Taper the anatomical neck continuously into the collar. Clamping X/Y
    # separately left a square ledge at the nape and a visible horizontal cut.
    # Preserve the jaw above 1.605 m; the lower ellipse continues inside cloth.
    if z<1.605:
        jaw_front=max(0,min(1,(-y-.024)/.048))
        t=max(0,min(1,(z-1.545)/(.06-.033*jaw_front)));t=t*t*(3-2*t)
        angle=math.atan2(x,-(y-.002))
        x=.047*math.sin(angle)*(1-t)+x*t
        y=(.002-.042*math.cos(angle))*(1-t)+y*t
    # The back of the neck should flow into the occipital bone. A small
    # forward offset gives the head a neutral profile over the shoulders.
    ht=max(0,min(1,(z-1.546)/.078))
    y-=ht*ht*(3-2*ht)*.009
    # The rear centreline flows up from the collar without the template's
    # pronounced second bulge below the ears. Leave jaw and ear folds intact.
    if 1.545<z<1.65 and y>0:
        u=(z-1.545)/.1
        nape=.044+.031*u*u
        rear=eased(.012,.045,y)*(1-eased(1.629,1.65,z))
        y-=(y-nape)*rear*eased(nape-.002,nape+.004,y)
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
    centre_eye=joint_centre('joint-l-eye' if side>0 else 'joint-r-eye');ex,ey,ez=anatomy(centre_eye)
    ellipsoid('Anatomical eyeball',(ex,ey,ez-.0028),(.0139,.0119,.0123),eye,fixed('Head'),16,9)
    # Iris discs sit on the spherical corneal surface; lids cover their rim.
    ex+=side*.00112
    ellipsoid('Iris',(ex,ey-.01167,ez-.00197),(.00636,.00105,.00636),iris,fixed('Head'),16,6)
    ellipsoid('Pupil',(ex,ey-.01265,ez-.00197),(.00346,.00045,.00346),dark,fixed('Head'),12,6)
    ellipsoid('Small corneal catchlight',(ex-.00202,ey-.01321,ez-.00035),(.00089,.00029,.00080),eye,fixed('Head'),8,4)
    # Lower, mostly straight brows match the reference; individual short strokes
    # break up the edge without the former drawn-on raised eyebrow tube.
    for i in range(58):
        u=i/57;x=side*(.014+u*.041);z=ez+.0106+.0033*math.sin(u*math.pi*.93)-.0025*u+random.uniform(-.0014,.0013)
        length=random.uniform(.0021,.0048)*(1-u*.68);y=surface(x,z)-.00045
        sweep=side*(.0006+.0041*eased(.02,.66,u))
        curve('Brow strand',[(x,y,z-.0008),(x+sweep*.46,y-.0003,z+length*.67),(x+sweep,surface(x+sweep,z+length)-.0004,z+length)],.00033*(1-.36*u*u),hair,fixed('Head'),3)

# Opaque close-cut scalp under the crown cards. Strand cards alone exposed the
# skin in browser lighting, making a dense short haircut read as thinning hair.
# Clip the anatomical surface to a shaped hairline and offset it only 1.2 mm;
# this follows the skull instead of adding a helmet-shaped primitive.
def hairline(p):
    front=max(0,min(1,(-p.y-.009)/.092))
    return 1.655+.100*front-.012*max(0,p.y/.095)+.0023*math.sin(p.x*197+p.y*55)+.0009*math.sin(p.x*420)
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
        face.append(len(cap_vertices));cap_vertices.append(tuple(co+normal*(.00022+.00098*eased(0,.030,co.z-hairline(co)))))
        cap_uv.append((math.atan2(co.x,co.y)/math.tau+.5,max(0,min(.90,(co.z-hairline(co))/.057*.40))))
    # Avoid interpolating across the whole atlas on the front midline.
    if max(cap_uv[i][0] for i in face)-min(cap_uv[i][0] for i in face)>.5:
        for i in face:
            u,v=cap_uv[i];cap_uv[i]=(u+1 if u<.5 else u,v)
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
pix=[];rng=random.Random(38);strands=[(rng.uniform(.10,.90),rng.uniform(-.12,.12),rng.uniform(.5,1.6),rng.uniform(.58,1)) for _ in range(88)]
for j in range(512):
    t=j/511
    for i in range(256):
        u=i/255;alpha=0
        for start,drift,phase,end in strands:
            if t>end:continue
            centre_u=.5+(start-.5)*(1-t*.51)+drift*t+math.sin(t*4+phase)*.012
            width=.0035*(1-t*.32)
            alpha=max(alpha,math.exp(-((u-centre_u)/width)**2)*min(1,(end-t)*60))
        alpha=max(alpha,min(1,2.5*max(0,1-abs(u-.5)/(.455*(1-t*.68)))*(1-t**2*.81)))
        alpha*=min(1,t*12+.65)
        shade=.88+.12*math.sin(i*1.7+j*.04)+.08*math.sin(i*.16)+.06*math.sin(i*.043+j*.009)
        root_tone=.668+.516*t
        pix.extend((.712*shade*root_tone,.589*shade*root_tone,.414*shade*root_tone,alpha))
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
for i in range(390):
    angle=rng.uniform(0,math.tau);rad=math.sqrt(rng.random())
    x=math.sin(angle)*.074*rad;y=-.01+math.cos(angle)*.091*rad
    hit,root_normal,_,_=bvh.ray_cast(Vector((x,y,2)),Vector((0,0,-1)),.6)
    if hit is None or hit.z<1.744:continue
    # Roots stay inside the dense crop. A low root on the exposed temple
    # reads as a freestanding tuft when the head turns in profile.
    deficit=hairline(hit)+.034-hit.z
    if deficit>0:
        y+=min(.024,deficit)
        x*=1-.15*eased(0,.024,deficit)
        hit,root_normal,_,_=bvh.ray_cast(Vector((x,y,2)),Vector((0,0,-1)),.6)
        if hit is None:continue
    # Layers overlap like a cropped cut. Build the outer edge on the actual
    # scalp at each sample so the side and back locks wrap over the fade.
    # A short, forward-swept top. Offset the part and taper the sides to the
    # painted clipper fade. Wider curved locks survive distance mipmaps.
    front=max(0,min(1,(-y-.005)/.057))
    top=max(0,min(1,(hit.z-1.743)/.046))
    width=rng.uniform(.015,.027)*(1 if i<332 else .43)
    length=rng.uniform(.036,.065)*(.69+.31*top)*(.98-.115*front)
    drift=-.215+.43*math.cos(65*y+67*x)+rng.uniform(-.6,.6)
    side_flow=max(0,min(1,(abs(x)-.04)/.023))
    back_flow=max(0,min(1,(y-.009)/.035))
    direction=Vector((x*5+drift,-.75-.68*front+back_flow*1.6+rng.uniform(-.37,.25),
                      -.28*side_flow-.28*back_flow)).normalized()
    direction-=root_normal*direction.dot(root_normal);direction.normalize()
    across=direction.cross(root_normal).normalized()
    lift=(.003+.026*top**1.92)*rng.uniform(.68,1.1)*(.97-.47*max(side_flow,back_flow))
    if i>=332:lift*=1.09
    skew=rng.uniform(-.009,.011)
    roll=rng.uniform(-.33,.33)
    bend=rng.uniform(.52,.90)
    vv=[];ff=[];uv=[]
    for j,t in enumerate([0,.22,.50,.76,1]):
        c=hit+direction*length*t+across*skew*t*t
        # Nearest surface stays within strand length even at a steep temple.
        surface_hit,surface_normal,_,_=bvh.find_nearest(c)
        # Vary the arc and the tip height independently. A few stray
        # hairs arch above the denser mid layer.
        centre=surface_hit+surface_normal*(-.0008*(1-t)+.004*t+lift*math.sin(t*math.pi*bend))
        centre.z-=front*(.013+.006*math.sin(x*145+i*.471))*t*t
        # Keep the tips of the fringe just clear of the forehead as they
        # bend down. The hairline should not cut a square notch into a lock.
        centre.y-=front*.005*t*t
        tangent=across-surface_normal*across.dot(surface_normal);tangent.normalize()
        for u in ([.5] if j==0 else [0,1] if j==4 else [0,.5,1]):
            width_at_t=width*(1-.30*t**1.5)
            p=centre+tangent*(u-.5)*width_at_t+surface_normal*(math.sin(u*math.pi)*.0038*(1-t*.66)+roll*(u-.5)*width_at_t)
            vv.append(tuple(p));uv.append((u,t))
    ff=[(0,2,1),(0,3,2),(1,2,5,4),(2,3,6,5),(4,5,8,7),(5,6,9,8),(7,8,10),(8,11,10),(8,9,11)]
    o=mesh('Short textured crown clump',vv,ff,cardmat,fixed('Head'),uv);o['outfit']='Outfit_Fleece'


# Garments have shaped shoulder/chest/waist volumes and small folds where fabric
# gathers at elbows, cuffs and waist. Each garment becomes one skinned mesh.
torso=[(.94,.164,.091,0),(.956,.176,.10,0),(.982,.179,.105,0),(1.02,.177,.103,0),(1.08,.179,.108,0),(1.16,.189,.116,0),(1.25,.205,.121,0),(1.34,.224,.119,0),(1.41,.228,.110,0),(1.447,.223,.100,0),(1.465,.206,.092,0),(1.49,.145,.070,0),(1.505,.068,.047,0)]
def jacket_weights(p):
    # Tie each side of the hem to the underlying thigh. Blend back to the
    # spine up the torso so raising one knee lifts only the adjacent cuff.
    spine=max(0,min(1,(p.z-1.14)/.28+.5))
    lift=.46*(1-eased(.924,1.052,p.z))*(.19+.81*eased(.0,.078,abs(p.x)))
    left=eased(-.042,.042,p.x)
    return {'Spine':spine,'Pelvis':1-spine-lift,'Hip_L':left*lift,'Hip_R':(1-left)*lift}

for weather,mat,trim,prefix,extra in [(False,fleece,teal,'Outfit_Fleece',0),(True,shell,shelltrim,'Outfit_Shell',.006)]:
    start=len(meshes)
    jacket=loft('Tailored jacket',[(z,w+extra,d+extra,y) for z,w,d,y in torso],mat,jacket_weights,32,fold=.0025 if not weather else .0035)
    # Short tension folds at the waist and shoulder blades catch the rim key.
    for v in jacket.data.vertices:
        x,y,z=v.co
        if y>0:
            side=abs(x)
            waist=math.exp(-((z-1.02)/.10)**2)
            tension=math.exp(-((z-1.30)/.16)**2)
            v.co.y+=.011*waist*math.sin(81*z+25*x)+.006*tension*math.sin(59*x+z*13)
            v.co.z+=.008*waist*math.sin(55*x+11*z)
    # Sample the same triangles that get exported for both sets of badges.
    import bmesh
    surface_mesh=bmesh.new();surface_mesh.from_mesh(jacket.data)
    bmesh.ops.triangulate(surface_mesh,faces=list(surface_mesh.faces))
    surface_mesh.to_mesh(jacket.data);surface_mesh.free()
    jacket_surface=BVHTree.FromPolygons([v.co for v in jacket.data.vertices],[list(p.vertices) for p in jacket.data.polygons],all_triangles=True)
    def front_surface(x,z,offset=.0018,surface=jacket_surface):
        hit=surface.ray_cast(Vector((x,-.3,z)),Vector((0,1,0)),.6)[0]
        if hit is None: raise ValueError('No jacket at '+str((x,z)))
        return hit.y-offset
    if weather:shell_front=front_surface
    else:fleece_front=front_surface
    def panel(name,left,right,bottom,top,depth,material):
        vertices=[];faces=[]
        for row in range(6):
            z=bottom+(top-bottom)*row/5
            for col in range(11):
                x=left+(right-left)*col/10
                vertices.append((x,front_surface(x,z,depth),z))
                if col and row:
                    i=len(vertices)-1
                    faces.append((i-12,i-11,i,i-1))
        return mesh(name,vertices,faces,material,fixed('Spine'))
    # A folded rim and inner wall surround the neck rather than a capped disk.
    collar=loft('Collar',[(1.475,.074,.061,0),(1.519,.074,.064,0),(1.535,.064,.058,0),(1.535,.052,.047,0),(1.505,.054,.046,0)],shell if weather else trim,fixed('Spine'),32)
    # Loft adds end caps; both ends lie within the garment, but removing them
    # keeps this a genuine open neckline for side and high camera views.
    import bmesh
    bm=bmesh.new();bm.from_mesh(collar.data)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if len(f.verts)>4],context='FACES')
    bm.to_mesh(collar.data);bm.free()
    loft('Hem',[(.927,.179+extra,.107+extra,0),(.938,.185+extra,.114+extra,0),(.966,.185+extra,.116+extra,0),(.979,.176+extra,.106+extra,0)],mat,jacket_weights,32)
    # Sculpt an arcuate rear shoulder yoke on the side the follow camera
    # actually sees. Project the piping to the jacket, including cloth folds.
    yoke=[]
    for sample in range(25):
        u=sample/12-1
        x=.206*u
        height=1.367+.046*u*u
        hit=jacket_surface.ray_cast(Vector((x,.3,height)),Vector((0,-1,0)),.6)[0]
        if hit:yoke.append((x,hit.y+.0012,height))
    curve('Rear yoke binding',yoke,.0022 if weather else .0016,trim if weather else mat,fixed('Spine'),5)
    def on_back(x,z,offset=.0024):
        hit=jacket_surface.ray_cast(Vector((x,.3,z)),Vector((0,-1,0)),.6)[0]
        return (x,hit.y+offset if hit else .12,z)
    # Leave the fleece back unbranded. The woven patch sits on the chest.
    if not weather:
        curve('Collar binding',[(.068*math.sin(a/24*math.tau),-.061*math.cos(a/24*math.tau),1.528) for a in range(25)],.0023,mat,fixed('Spine'),4)
    else:
        for s in [-1,1]:
            curve('Shoulder reflector',[on_back(s*(.089+.014*i),1.313+.008*i,.004) for i in range(8)],.00365,trim,fixed('Spine'))
    # Trace seams over the triangulated cloth. Use the same skin weights
    # as the torso so a leaning rider cannot pull a zip into the chest.
    def garment_point(x,z,distance=.002):
        y=front_surface(x,z,distance)
        if z>1.47:y=min(y,-.064-distance)
        return (x,y,z)
    def follow(name,nodes,radius,thread):
        points=[]
        for (x1,z1),(x2,z2) in zip(nodes,nodes[1:]):
            steps=max(1,math.ceil(math.hypot(x2-x1,z2-z1)/.017))
            for j in range(steps):
                points.append(garment_point(x1+(x2-x1)*j/steps,z1+(z2-z1)*j/steps))
        points.append(garment_point(*nodes[-1]))
        curve(name,points,radius,thread,jacket_weights,4)
    for side in [-1,1]:
        follow('Raglan seam',[(side*.055,1.495),(side*.13,1.45),(side*.204,1.37)],.0016,trim)
        follow('Pocket welt',[(side*.10,1.19),(side*.132,1.08),(side*.135,1.035)],.0024,trim)
    if weather:
        follow('Waterproof zip',[(0,.954),(0,1.25),(0,1.49)],.0034,dark)
        curve('Zipper throat',[garment_point(0,1.49),(0,-.066,1.508),(0,-.066,1.529)],.0034,dark,fixed('Spine'))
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
        panel('Patagonia chest patch',.046,.132,1.320,1.359,.0019,dark)
        ridge=[(.048,1.345),(.059,1.35),(.069,1.347),(.083,1.356),(.095,1.349),(.108,1.354),(.130,1.345)]
        mesh('Chest patch mountain',[(x,fleece_front(x,z,.0034),z) for x,h in ridge for z in (1.343,h)],
             [(i,i+2,i+3,i+1) for i in range(0,12,2)],teal,fixed('Spine'))
        # Snap placket formed as a fitted patch, with small actual snaps.
        rows=[(1.307+i*.01) for i in range(19)]+[1.494,1.501]
        mesh('Snap-T placket',[garment_point(x,z,.003) for z in rows for x in [-.014,.014]],[(i,i+1,i+3,i+2) for i in range(0,2*len(rows)-2,2)],teal,fixed('Spine'))
        for z in [1.335,1.385,1.435,1.485]:ellipsoid('Snap',garment_point(0,z,.005),(.0033,.002,.0033),dark,fixed('Spine'),8,4)
        panel('Chest pocket',-.144,-.077,1.27,1.355,.0015,fleece)
        edge=[]
        for i in range(13):
            x=-.146+.071*i/12
            z=1.344+.011*abs(i-6)/6
            edge.append((x,fleece_front(x,z,.0027),z))
        curve('Pocket flap',edge,.0024,teal,fixed('Spine'),5)
    for side,x in [('R',-.205),('L',.205)]:
        # Arm centres vary continuously down the jacket sleeve.
        sleeve=[(.952,.038,.039,0),(.964,.047,.049,0),(.982,.046,.048,0),(1.00,.053,.054,0),(1.07,.058,.057,0),(1.13,.060,.056,-.001),(1.16,.062,.058,.0025),(1.19,.061,.056,.001),(1.215,.063,.058,0),(1.28,.067,.063,0),(1.37,.064,.060,0),(1.42,.062,.057,0),(1.45,.042,.042,0),(1.47,.006,.008,0)]
        o=loft('Sleeve',[(z,w+extra,d+extra,y) for z,w,d,y in sleeve],mat,limb_weights(side,True),22,centre_x=x,fold=.0036)
        for v in o.data.vertices:
            a,b,c=v.co
            elbow=math.exp(-((c-1.13)/.119)**2)
            cuff=math.exp(-((c-.995)/.059)**2)*min(1,max(0,(c-.952)/.029))
            fold_wave=math.sin(118*c+48*b+35*abs(a))
            v.co.x+=math.copysign((1.46-c)*.132,x)+(a-x)*(.068*fold_wave*(elbow+cuff))
            v.co.y+=.0036*math.sin(89*c+56*a)*(elbow+cuff)
            v.co.z+=.006*fold_wave*(elbow+cuff)-.008*eased(1.443,1.47,c)
        loft('Cuff',[(.92,.036+extra,.036+extra,0),(.926,.043+extra,.044+extra,0),(.956,.045+extra,.047+extra,0),(.961,.041+extra,.042+extra,0)],shell if weather else trim,fixed(f'Elbow_{side}'),20,centre_x=math.copysign(.275,x))
    if weather:
        # Open hood wraps behind the face and broadens into the shoulder yoke.
        rows=[(1.386,.155,.114,.016,.83),(1.415,.166,.133,.011,.76),
              (1.453,.146,.134,.015,.74),(1.481,.134,.139,.007,.722),
              (1.501,.141,.151,.001,.713),(1.528,.118,.135,.002,.698),
              (1.545,.127,.148,-.003,.698),(1.583,.112,.129,.003,.725),
              (1.604,.108,.131,.003,.781),(1.635,.105,.127,.001,.806),
              (1.675,.108,.127,.002,.806),(1.72,.107,.133,-.005,.762),
              (1.76,.104,.145,-.011,.649),(1.78,.098,.136,-.016,.428),(1.79,.094,.143,-.016,0),
              (1.826,.086,.116,-.006,0),(1.846,.061,.077,-.007,0),(1.857,.003,.005,-.005,0)]
        vv=[];ff=[]
        for j,(z,w,d,y,opening) in enumerate(rows):
            for i in range(33):
                a=opening+(math.tau-2*opening)*i/32
                bunch=max(0,1-abs(z-1.49)/.13)
                ripple=.0068*math.sin(i*.69+j*2.3)*bunch+.0031*math.sin(7*a+j*.48)
                stack=math.sin(3*a+j*.64)*.0102*bunch
                bag=bunch*(1-.65*math.sin(a)**2)
                vv.append(((w+ripple+.014*bag)*math.sin(a),y-(d+ripple+.02*bag)*math.cos(a),z-.027*max(0,(math.cos(a)-.61)/.39)*max(0,1-abs(z-1.79)/.037)-.019*bag+.0026*math.sin(i*.8+j)+stack))
        for j in range(len(rows)-1):
            for i in range(32):a=j*33+i;ff.append((a,a+1,a+34,a+33))
        mesh('Shoulder-connected hood',vv,ff,shell,blend('Head','Spine',1.6,.2))
        for side in [-1,1]:
            strip=[]
            for j in range(1,17):
                k=j*33+16+side*(5 if j<8 else 4)
                strip.append((vv[k][0]*1.022,vv[k][1]+.001,vv[k][2]))
            curve('Taped hood panel',strip,.0022,shell,blend('Head','Spine',1.6,.2))
        # Raised rear storm flap and a low-profile cinch across the crown.
        curve('Hood collar welt',[(x*1.012,y*1.012,z) for x,y,z in vv[4*33:5*33]],.0022,shell,blend('Head','Spine',1.6,.2))
        curve('Crown tension strap',[(x*1.02,y*1.023,z) for x,y,z in vv[10*33+10:10*33+23]],.0039,shell,fixed('Head'))
        toggle=vv[10*33+16]
        ellipsoid('Cord keeper',(0,toggle[1]+.004,toggle[2]),(.018,.006,.012),dark,fixed('Head'),8,4)
        # A shallow storm lip shades the brow and joins the two front seams.
        bill=[]
        for j in range(17):
            u=(j-8)/8
            bill.extend([(.071*u,-.102-.047*(1-u*u),1.762+.005*u*u),
                         (.071*u,-.107-.056*(1-u*u),1.758+.005*u*u)])
        mesh('Rain visor',bill,[(i,i+1,i+3,i+2) for i in range(0,32,2)],shell,fixed('Head'))
        curve('Visor lip',bill[1::2],.0025,shell, fixed('Head'))
        curve('Adjuster loop',[(-.008,toggle[1]+.007,toggle[2]),(-.006,.138,1.651),(.004,.136,1.646),(.009,toggle[1]+.006,toggle[2])],.00165,dark,fixed('Head'))
        shell.use_nodes=True;shell.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.62
        for sign in [-1,1]:
            pts=[vv[j*33+(0 if sign>0 else 32)] for j in range(1,15)]
            curve('Hood binding',pts,.004,shell,blend('Head','Spine',1.6,.2))
            p=pts[4]
            cord=[p,(p[0]*.93,p[1]-.006,p[2]-.024),(sign*.073,-.139,1.431),(sign*.076,-.139,1.403)]
            curve('Hood drawcord',cord,.0021,dark,fixed('Spine'))
            ellipsoid('Cord lock',cord[-1],(.004,.004,.009),dark,fixed('Spine'),7,4)
    for o in meshes[start:]:o['outfit']=prefix

def trail_runner(side,x):
    # Cross sections in millimetres from the heel to the toe. Shape the
    # instep independently of the rolling outsole used by the foot solver.
    ankle=fixed(f'Ankle_{side}')
    ellipsoid('Rubber outsole',(x,-.048,.026),(.047,.124,.020),sole,ankle,20,8)
    # forward, half-width, midsole rim, upper crown
    sections=[(-75,13,54,91),(-68,37,53,117),(-43,51,51,131),(-12,54,49,124),
              (22,51,48,126),(48,50,46,130),(75,55,43,109),(102,59,40,88),
              (130,57,38,79),(150,49,39,74),(165,33,42,67),(171,12,46,59)]
    # Join both sidewalls around the bottom. The dark lower bevel and
    # reflective foam follow the rocker without breaking its contact arc.
    bands={m:([],[]) for m in [dark,sole,shoe]}
    for j,(s,w,rim,top) in enumerate(sections):
        base=29-20*math.sqrt(max(0,1-((s-48)/124)**2))
        border=[(.80,base),(1,base+5),(1.01,rim-5),(.97,rim),
                (.985,rim+(top-rim)*.27),(.86,rim+(top-rim)*.67),(.55,top-4),(0,top)]
        row=[(x-w*f*.001,-s*.001,h*.001) for f,h in border]
        row+=[(x+w*f*.001,-s*.001,h*.001) for f,h in reversed(border[:-1])]
        if j==0 or j==len(sections)-1:
            verts,faces=bands[dark]
            cap=tuple(range(len(verts),len(verts)+len(row)))
            faces.append(cap if j==0 else cap[::-1])
            verts.extend(row)
        if j:
            for k in range(len(row)):
                i=min(k,len(row)-2-k)
                m=dark if i<=0 or i==3 else sole if i<=2 else shoe
                if i>=4 and (j<=2 or j>=10):m=dark
                verts,faces=bands[m]
                a=len(verts);n=(k+1)%len(row)
                verts.extend([previous[k],previous[n],row[n],row[k]])
                faces.append((a,a+3,a+2,a+1))
        previous=row
    for m,(verts,faces) in bands.items():
        mesh('Sculpted runner',verts,faces,m,ankle)
    # A low sock closes the cuff when rolling through a strong toe-off.
    loft('Sock',[(.082,.039,.045,0),(.115,.043,.049,0),(.166,.045,.050,0)],dark,limb_weights(side),12,centre_x=x)
    curve('Heel loop',[(x,.065,.095),(x,.080,.133),(x,.076,.137),(x,.054,.108)],.004,sole,ankle,4)
    # Crossed laces over the sloped vamp with the ends tucked into the upper.
    for a,b in [(5,6),(6,7),(7,8)]:
        s0,_,_,h0=sections[a];s1,_,_,h1=sections[b]
        for sign in [-1,1]:
            curve('Cross lace',[(x+sign*.031,-s0*.001,(h0-4)*.001),
                (x,-(s0+s1)*.0005,(h0+h1)*.0005+.0028+sign*.0009),
                (x-sign*.031,-s1*.001,(h1-4)*.001)],.0024,sole,ankle,4)
    # Reflective heel and lateral reinforcement strips sit on the quarter.
    sign=math.copysign(1,x)
    for first in [2,4]:
        curve('Quarter seam',[(x+sign*sections[k][1]*f*.001,-sections[k][0]*.001,
            (sections[k][2]*(1-t)+sections[k][3]*t)*.001)
            for k,f,t in [(first,.972,.22),(first+1,.875,.67),(first+2,.57,.94)]],
            .0026,sole,ankle,4)

# Shared trousers/boots, connected at the pelvis and deforming through knees.
# Carry the inseam up into a curved seat. The bottom ring sits inside the
# two thighs and the outside corners flex with each leg during a full stride.
def seat_weight(p):
    outward=min(1,abs(p.x)/.129)
    level=max(0,min(1,(.956-p.z)/.073))
    bend=(.16+.45*outward)*level
    return {'Pelvis':1-bend,('Hip_R' if p.x<0 else 'Hip_L'):bend}
loft('Trouser pelvis',[
    (.856,.086,.017,.006),(.866,.119,.039,.008),(.878,.148,.061,.01),
    (.898,.164,.088,.01),(.922,.170,.102,.008),(.955,.165,.091,.003),
    (.983,.155,.084,0)],trousers,seat_weight,28,fold=.002)
for side,x in [('R',-.103),('L',.103)]:
    loft('Trouser leg',[(.123,.051,.054,.003),(.139,.055,.058,.003),(.152,.052,.056,0),(.175,.061,.064,0),(.206,.063,.069,0),(.33,.073,.079,.006),(.41,.072,.082,.009),(.46,.068,.075,0),(.49,.073,.078,0),(.516,.067,.074,-.004),(.545,.073,.085,-.006),(.59,.075,.083,-.004),(.68,.085,.086,0),(.79,.091,.094,.004),(.87,.092,.100,.008),(.93,.078,.082,.002),(.96,.065,.069,0)],trousers,limb_weights(side),20,centre_x=x,fold=.0037)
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
        v.co.z+=.011*math.sin(41*v.co.x+11*height)*math.exp(-((height-.49)/.19)**2)
    # Follow the actual deformed rings so stitching cannot float above a
    # thigh in a crouch. Each trouser row repeats the UV seam at vertex 20.
    sign=math.copysign(1,x)
    def stitch(j,i):
        p=leg.data.vertices[j*21+i].co
        return tuple(p+Vector((math.sin(i*math.pi/10),-math.cos(i*math.pi/10),0))*.0003)
    curve('Outer trouser seam',[stitch(j,5 if x>0 else 15) for j in range(1,16)],.0011,dark,limb_weights(side),3)
    curve('Welt pocket',[stitch(13,i) for i in range(8,13)],.00165,dark,limb_weights(side),4)
    trail_runner(side,x)
    # The hand uses the same CC0 human topology as the face. Reorient
    # the metacarpals from the source rest pose to a natural palms-in stance.
    prefix='joint-'+side.lower()+'-'
    wrist=joint_centre(prefix+'hand')
    knuckles=[joint_centre(prefix+'finger-'+str(k)+'-1') for k in (2,3,4,5)]
    down=(sum(knuckles,Vector())/4-wrist).normalized()
    across=knuckles[0]-knuckles[-1]
    across=(across-down*across.dot(down)).normalized()
    inward=down.cross(across).normalized()*math.copysign(1,x)
    def hand_frame(i):
        p=raw[i]-wrist
        return (p.dot(inward),p.dot(across),p.dot(down))
    coords={i:hand_frame(i) for i in body_ids if (raw[i]-wrist).length<2.34}
    keep={i for i,(u,v,t) in coords.items() if t>-.39 and abs(u)<.78 and abs(v)<.93}
    hfaces=[f for f in groups['body'] if all(i in keep for i in f)]
    hids=sorted(set(i for f in hfaces for i in f))
    hi={v:i for i,v in enumerate(hids)}
    # Rebuild the finger centre lines from the four joints of each
    # digit. Bend along each arc, rotating its thickness with the tip.
    fingers=[]
    for k in (2,3,4,5):
        path=[]
        for j in range(1,5):
            delta=joint_centre(prefix+f'finger-{k}-{j}')-wrist
            path.append(Vector((delta.dot(inward),delta.dot(across),delta.dot(down))))
        fingers.append(path)
    def hand_pose(p,closed):
        u,a,d=p
        # Oppose the thumb across the index finger as the hand closes.
        if a>.49 and u>.23 and d<1.12:
            w=eased(.25,.84,a)*eased(.17,.45,u)
            a-=w*(.080+.215*closed)
            u+=w*(.03+.076*closed)
            d+=w*(.045+.063*closed)
        elif d>.9:
            path=min(fingers,key=lambda f:min((p-q).length_squared for q in f))
            base=path[0]
            length=math.hypot(path[-1].z-base.z,path[-1].x-base.x)
            # Flex the smaller fingers further. Both expression poses use
            # the same crease, so blending Grip keeps the knuckles in place.
            pinky=eased(-.33,.38,-base.y)
            start=.18+.475*closed+.10*pinky
            arc=.70+1.15*closed+.19*pinky
            t=max(0,(d-base.z)/(path[-1].z-base.z))
            if t>0:
                scale=eased(.92,1.33,d)
                old_u,old_d=u,d
                part=min(2,sum(d>q.z for q in path[1:-1]))
                lo,hi=path[part:part+2]
                axis=lo.lerp(hi,(d-lo.z)/(hi.z-lo.z))
                angle=start+t*arc
                r=length/arc
                offset=u-axis.x
                u=base.x+r*(math.cos(start)-math.cos(angle))+offset*math.cos(angle)
                d=base.z+r*(math.sin(angle)-math.sin(start))-offset*math.sin(angle)
                u=old_u+(u-old_u)*scale
                d=old_d+(d-old_d)*scale
                a*=1-.30*eased(.94,1.79,old_d)
        return Vector((sign*(.28-u*.088),-.086*a-.008*d,.931-.089*d))
    points=[];flexion=[]
    sign=math.copysign(1,x)
    for v in hids:
        p=Vector(coords[v])
        points.append(hand_pose(p,0))
        flexion.append(hand_pose(p,1)-points[-1])
    hand=mesh('Anatomical hand',points,[[hi[i] for i in f] for f in hfaces],skin,
              blend(f'Elbow_{side}',f'Wrist_{side}',.925,.039))
    # Keep the second pose aligned through decimation and material joins.
    flex=hand.data.attributes.new('finger_flex','FLOAT_VECTOR','POINT')
    for attr,delta in zip(flex.data,flexion):attr.vector=delta
    triangles=sum(len(f)-2 for f in hfaces)
    if triangles>884:
        dec=hand.modifiers.new('Hand silhouette','DECIMATE')
        dec.ratio=884/triangles
        bpy.context.view_layer.objects.active=hand
        bpy.ops.object.modifier_apply(modifier=dec.name)

# Original skin albedo atlas with subtle pore/complexion variation, muted lips,
# beard shadow and clipped side/back hair fade. No photo pixels are projected.
size=512;image=bpy.data.images.new('Original skin complexion atlas',width=size,height=size,alpha=False);pixels=[];rng=random.Random(71)
for j in range(size):
    v=j/(size-1);z=1.48+v*.36
    for i in range(size):
        angle=(i/(size-1)-.5)*math.tau;x=math.sin(angle)*.095
        front=max(0,math.cos(angle))**4
        variation=(rng.random()-.5)*.013+.004*math.sin(i*.051+j*.037)
        color=[.725+variation,.499+variation,.41+variation]
        blush=math.exp(-((abs(x)-.047)/.025)**2-((z-1.662)/.022)**2)*front
        lip_z=1.614+.0036*min(1,abs(x)/.026)**2
        bow=math.exp(-((abs(x)-.007)/.0047)**2)-.58*math.exp(-(x/.004)**2)
        half=.0073*(1-.27*eased(.007,.025,abs(x)))+.0016*bow*eased(lip_z,lip_z+.004,z)
        mouth=math.exp(-(x/.027)**6-((z-lip_z)/half)**4)*front
        nose=math.exp(-(x/.014)**2-((z-1.657)/.018)**2)*front
        stubble=math.exp(-((z-1.591)/.022)**2)*(.25+.75*min(1,abs(x)/.035))*front
        socket=math.exp(-((abs(x)-.034)/.019)**2-((z-1.685)/.008)**2)*front
        color[0]+=.018*blush+.016*nose-.035*mouth-.026*stubble-.069*socket
        color[1]-=.037*blush+.031*nose+.147*mouth+.033*stubble+.086*socket
        color[2]-=.018*blush+.021*nose+.074*mouth+.021*stubble+.064*socket
        brow_bone=math.exp(-((abs(x)-.035)/.022)**4-((z-1.705)/.005)**2)*front
        under_eye=math.exp(-((abs(x)-.032)/.014)**2-((z-1.683)/.006)**2)*front
        philtrum=math.exp(-(x/.003)**2-((z-1.628)/.007)**2)*front
        crease=math.exp(-(x/.026)**6-((z-lip_z+.0006)/.0018)**2)*front
        # Soft brow mass under individual fibres, crease and natural lash
        # line. Work in the cylindrical chart so shadows follow the blink.
        brow_t=min(1,max(0,(abs(x)-.014)/.037))
        brow_z=1.7074+.0032*math.sin(brow_t*math.pi*.93)-.0034*brow_t
        brow=math.exp(-((abs(x)-.032)/.019)**6-((z-brow_z)/(.00452-.00143*brow_t))**4)*front
        eye_t=(abs(x)-.032)/.014
        lid_z=1.6971-.0043*eye_t*eye_t+.0011*eye_t
        lid=math.exp(-(eye_t**6)-((z-lid_z)/.0021)**2)*front
        fold=math.exp(-(eye_t**6)-((z-lid_z-.0033)/.0011)**2)*front
        shade=.196*brow+.211*lid+.072*fold
        warm=.028*brow_bone+.024*under_eye+.046*philtrum+.095*crease+shade
        color=[c-warm for c in color]
        if rng.random()<.015 and 1.592<z<1.696:color=[c-(.036+.031*blush)*front for c in color]
        if rng.random()<.003 and abs(x)>.018 and 1.589<z<1.699:color=[c-.082*front for c in color]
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
        # Wrap through the seam at the nape rather than interpolating
        # through the facial atlas between U=1 and U=0.
        loops=[uv.data[li] for li in poly.loop_indices]
        if max(l.uv.x for l in loops)-min(l.uv.x for l in loops)>.5:
            for loop in loops:
                if loop.uv.x<.5:loop.uv.x+=1
    attr=o.data.color_attributes.new(name='Complexion',type='FLOAT_COLOR',domain='POINT')
    for vertex in o.data.vertices:
        x,y,z=vertex.co;front=max(0,min(1,(-y-.015)/.09));line=1.629+.108*front-.012*max(0,y/.09)+.006*math.sin(x*35)**2
        fade=max(0,min(1,(z-line)/.069));fade=fade*fade*(3-2*fade)
        if abs(x)>.078 and z<1.73:fade=0
        # The lowest edge of the close crop blends into a warm hair shadow.
        crown=max(0,min(1,(z-1.726)/.043))
        root_color=(.73-.29*crown,.74-.30*crown,.65-.42*crown)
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
for text,loc,size,mat,prefix in [('patagonia',(.089,0,1.326),.017,fleece,'Outfit_Fleece'),('ARC’TERYX',(.083,0,1.344),.013,embroidery,'Outfit_Shell')]:
    bpy.ops.object.text_add(location=loc,rotation=(math.pi/2,0,0));o=bpy.context.object;o.data.body=text;o.data.size=size;o.data.align_x='CENTER';o.data.extrude=0;o.data.resolution_u=2;o.data.materials.append(mat)
    bpy.ops.object.convert(target='MESH');o=bpy.context.object;weights(o,fixed('Spine'))
    inverse=o.matrix_world.inverted()
    for v in o.data.vertices:
        point=o.matrix_world@v.co
        point.y=shell_front(point.x,point.z) if prefix=='Outfit_Shell' else fleece_front(point.x,point.z,.0039)
        v.co=inverse@point
    target=next(p for p in final if p.name.startswith(prefix+'__') and p.data.materials[0]==mat)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);target.select_set(True);bpy.context.view_layer.objects.active=target;bpy.ops.object.join()

# Sculpt a pair of facial expression targets without separate eye meshes or
# an additional material. Lids travel over the cornea as the blink closes.
face=next(o for o in final if o.data.materials[0]==skin)
face.shape_key_add(name='Basis')
blink=face.shape_key_add(name='Blink')
smile=face.shape_key_add(name='Smile')
grip=face.shape_key_add(name='Grip')
def smooth(t):
    t=max(0,min(1,t))
    return t*t*(3-2*t)
for v in face.data.vertices:
    x,y,z=v.co
    if z<.9 and abs(x)>.16:
        grip.data[v.index].co+=face.data.attributes['finger_flex'].data[v.index].vector
    if z<1.56 or z>1.75 or y>-.058:continue
    ex=abs(x)-.0325
    if abs(ex)<.022 and abs(z-1.693)<.018:
        fall=smooth((.02-abs(ex))/.008)*smooth((.016-abs(z-1.693))/.009)*smooth((-y-.06)/.02)
        lid=blink.data[v.index].co
        lid.z+=((1.6911+.00044*ex/.012)-z)*fall
        lid.y=min(y,y+(-.101+.008*(ex/.016)**2-y)*fall)
    cheek=math.exp(-((abs(x)-.042)/.025)**2-((z-1.654)/.024)**2)
    mouth=math.exp(-((abs(x)-.025)/.014)**2-((z-1.617)/.015)**2)
    delta=smile.data[v.index].co
    delta.z+=.0036*cheek+.0055*mouth
    delta.y-=.0021*cheek
    delta.x+=math.copysign(.0027*mouth,x)
face.data.attributes.remove(face.data.attributes['finger_flex'])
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
