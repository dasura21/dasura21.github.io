"""Original Dasura 2047 transport assets. Run with Blender --background --python.
Authored in metres using game +Y up/+Z forward, converted to Blender coordinates.
"""
import bpy, math, bmesh, sys
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public'/'models'; SOURCE=ROOT/'art'/'source'
OUT.mkdir(parents=True,exist_ok=True); SOURCE.mkdir(parents=True,exist_ok=True)
def xyz(p): return (p[0],-p[2],p[1])
def reset():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    for data in list(bpy.data.materials): bpy.data.materials.remove(data)
def mat(name,color,metal=0,rough=.4,emission=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    if emission: p.inputs['Emission Color'].default_value=(*color,1);p.inputs['Emission Strength'].default_value=emission
    return m
def group(name):
    o=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(o);return o
def mesh(name,verts,faces,m,parent):
    data=bpy.data.meshes.new(name);data.from_pydata([xyz(p) for p in verts],[],faces);data.update()
    bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(data);bm.free()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.parent=parent;data.materials.append(m)
    for f in data.polygons:f.use_smooth=True
    return o
def box(name,p,s,m,parent,bevel=.03):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz(p));o=bpy.context.object;o.name=name;o.dimensions=(s[0],s[2],s[1]);o.parent=parent
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(m)
    if bevel:
        mod=o.modifiers.new('Soft manufactured edges','BEVEL');mod.width=bevel;mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for f in o.data.polygons:f.use_smooth=True
    mod=o.modifiers.new('Weighted surfaces','WEIGHTED_NORMAL');bpy.ops.object.modifier_apply(modifier=mod.name)
    return o
def cylinder(name,p,r,depth,m,parent,vertices=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=r,depth=depth,location=xyz(p));o=bpy.context.object;o.name=name;o.parent=parent;o.data.materials.append(m)
    for f in o.data.polygons:f.use_smooth=len(f.vertices)==4
    return o
def beam(name,a,b,width,m,parent):
    mid=tuple((a[i]+b[i])/2 for i in range(3));length=math.dist(a,b)
    o=box(name,mid,(width,length,width),m,parent,min(width*.15,.04))
    o.rotation_mode='QUATERNION';o.rotation_quaternion=Vector(xyz(tuple(b[i]-a[i] for i in range(3)))).to_track_quat('Z','Y');return o
def merge(parent):
    # Keep independently moving groups but batch opaque static parts by material.
    for child in list(parent.children):
        if child.type=='EMPTY':merge(child)
    buckets={}
    for child in list(parent.children):
        if child.type=='MESH':buckets.setdefault(child.data.materials[0].name,[]).append(child)
    for name,objects in buckets.items():
        if len(objects)<2:continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects:o.select_set(True)
        bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();objects[0].name=name+' surfaces'
def export(name,root):
    merge(root);bpy.ops.object.select_all(action='DESELECT')
    for o in [root,*root.children_recursive]:o.select_set(True)
    bpy.context.view_layer.objects.active=root
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(name+'.blend')))
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',use_selection=True,export_yup=True,export_apply=True)

def skin_panel(name, hull, side, y, z, height, width, corner, lift, material, car):
    # Fit shallow rounded glazing to the actual polygonal shell. The two
    # intermediate ledges sample its changing slope across the window.
    verts=[]; faces=[]
    for row,(offset,trim) in enumerate([
        (-height/2,corner),(-height/2+corner*.3,corner*.3),(-height/2+corner,0),
        (0,0),(height/2-corner,0),(height/2-corner*.3,corner*.3),(height/2,corner)
    ]):
        for end in [-1,0,1]:
            longitudinal=z+end*(width/2-trim)
            hit,point,_,_=hull.ray_cast(Vector(xyz((3*side,y+offset,longitudinal))),Vector((-side,0,0)))
            if not hit:raise ValueError(f'{name} outside carriage at {y+offset}, {longitudinal}')
            verts.append((point.x+lift*side,y+offset,longitudinal))
        if row:
            for column in range(2):
                a=(row-1)*3+column
                face=(a,a+3,a+4,a+1)
                faces.append(face if side>0 else face[::-1])
    return mesh(name,verts,faces,material,car)

def cockpit_panel(name,hull,rows,material,car,lift=.02):
    # Map each row of the windscreen onto the exported double curvature.
    vertices=[];faces=[];cols=12
    for row,(z,x0,x1) in enumerate(rows):
        for col in range(cols+1):
            x=x0+(x1-x0)*col/cols
            hit,p,normal,_=hull.ray_cast(Vector(xyz((x,4,z))),Vector((0,0,-1)))
            if not hit:raise ValueError(f'{name}: off shell at {x}, {z}')
            vertices.append((x,p.z+lift,z))
            if col and row:
                a=(row-1)*(cols+1)+col-1
                faces.append((a,a+cols+1,a+cols+2,a+1))
    return mesh(name,vertices,faces,material,car)

def train():
    reset();root=group('Shinkansen inspired train')
    white=mat('Pearl white ceramic paint',(.83,.87,.88),.25,.25);glass=mat('Midnight glazing',(.018,.045,.065),.5,.16)
    stripe=mat('LineAccent',(.05,.35,.9),.3,.3);dark=mat('Undercarriage',(.035,.045,.055),.45,.55)
    headlight=mat('Train running lights',(.7,.95,1),.1,.2,3)
    led=mat('LineLED',(1,1,1),0,.3,2)
    halo=mat('LEDHalo',(1,1,1),0,.4,1)
    for name,lead in [('TrainLead',True),('TrainMiddle',False)]:
        car=group(name);car.parent=root
        profile=[(-4.7,1.23,1.03,1.55),(-4.55,1.42,1.21,1.55),(-3,1.44,1.24,1.55),(0,1.44,1.24,1.55),(1.8,1.43,1.22,1.55)]
        profile += [(2.5,1.36,1.06,1.5),(3.4,1.05,.71,1.28),(4.4,.58,.34,.98),(5.1,.025,.04,.82)] if lead else [(4.4,1.42,1.21,1.55),(4.6,1.25,1.04,1.55)]
        verts=[];faces=[];n=24
        for z,w,h,y in profile:
            for i in range(n):
                a=i*math.tau/n;s=math.sin(a);c=math.cos(a)
                verts.append((math.copysign(abs(s)**.5,s)*w,y+math.copysign(abs(c)**.5,c)*h,z))
        for row in range(len(profile)-1):
            for i in range(n):faces.append((row*n+i,row*n+(i+1)%n,(row+1)*n+(i+1)%n,(row+1)*n+i))
        faces += [tuple(range(n-1,-1,-1)),tuple((len(profile)-1)*n+i for i in range(n))]
        hull=mesh('Aerodynamic monocoque',verts,faces,white,car)
        bpy.context.view_layer.update()
        for side in [-1,1]:
            for z in [-3.12,-2.18,-1.24,-.30,.64,1.58]+([] if lead else [2.52,3.46]):
                skin_panel('Flush passenger window',hull,side,1.90,z,.54,.72,.095,.007,glass,car)
            box('Line stripe',(side*1.445,1.18,-1.35 if lead else 0),(.025,.13,6.2 if lead else 8.3),stripe,car,.02)
            # Actual linear fixtures; runtime colors them per line and adds a
            # small translucent halo in storm mode, without fullscreen bloom.
            box('Recessed LED strip',(side*1.467,1.07,-1.35 if lead else 0),(.026,.055,6.2 if lead else 8.3),led,car,.012)
            box('LED light spread',(side*1.472,1.07,-1.35 if lead else 0),(.032,.19,6.22 if lead else 8.32),halo,car,.018)
            skin_panel('Door gasket',hull,side,1.56,-4.03,1.81,.75,.085,.009,dark,car)
            skin_panel('Flush entry panel',hull,side,1.56,-4.03,1.78,.72,.08,.015,white,car)
            skin_panel('Door glazing',hull,side,1.91,-4.03,.53,.44,.065,.020,glass,car)
            if lead:
                # A wrap-around obsidian cab with a fine painted surround, LED
                # cheeks and inset night-running lights. The old plates were
                # completely inside the shell when seen from the track.
                skin_panel('Quarter glass',hull,side,1.91,2.37,.54,.66,.105,.035,glass,car)
                rows=[(2.91,.85,1.10),(3.28,.72,.98),(3.40,.67,.945),(3.85,.51,.729),(4.02,.475,.626)]
                cockpit_panel('Lamp housing',hull,[(z,a*side,b*side) for z,a,b in rows],glass,car,.035)
                cockpit_panel('Daytime running lamp',hull,[(z,(a+.04)*side,(a+.10)*side) for z,a,b in rows],headlight,car,.058)
                cockpit_panel('Line signature',hull,[(z,(a-.115)*side,(a-.047)*side) for z,a,b in rows],led,car,.039)
                for z in [-2.64,-.77,1.11]:
                    skin_panel('Recessed service seam',hull,side,1.80,z,1.62,.019,0,.008,dark,car)
        if lead:
            cockpit_panel('Glazed cab surround',hull,[(1.52,-.76,.76),(1.73,-1.06,1.06),(1.80,-1.10,1.10),(2.5,-1.08,1.08),(2.83,-.89,.89),(3.13,-.66,.66),(3.24,-.49,.49)],dark,car,.029)
            cockpit_panel('Panoramic windshield',hull,[(1.60,-.75,.75),(1.8,-1.045,1.045),(2.50,-1.03,1.03),(2.81,-.85,.85),(3.1,-.61,.61),(3.19,-.47,.47)],glass,car,.058)
            cockpit_panel('Front route light',hull,[(3.32,-.43,.43),(3.4,-.41,.41)],led,car,.022)
            cockpit_panel('Hood insignia',hull,[(4.10,-.13,.13),(4.24,-.085,.085),(4.32,0,0)],stripe,car,.024)
        box('Skirt',(0,.40,-1.02 if lead else 0),(2.19,.32,6.98 if lead else 8.7),dark,car,.12)
        for z in [-3.1,1.9 if lead else 2.5]:
            box('Bogie',(0,.29,z),(2.12,.36,1.16),dark,car,.10)
    export('train',root)

def starship():
    reset();root=group('Starship spacecraft')
    steel=mat('Brushed stainless steel',(.57,.62,.64),.92,.29);heat=mat('Black thermal tiles',(.025,.033,.038),.15,.74)
    dark=mat('Engine bells',(.07,.09,.11),.8,.42);seams=mat('Weld seams',(.24,.28,.30),.75,.4)
    profile=[(0,3.0),(1,3.12),(25,3.12),(29,3.0),(32,2.7),(35,2.1),(38,1.25),(40,.08)];n=48;verts=[];faces=[]
    for y,r in profile:
        for i in range(n):a=i*math.tau/n;verts.append((math.sin(a)*r,y,math.cos(a)*r))
    for row in range(len(profile)-1):
        for i in range(n):faces.append((row*n+i,row*n+(i+1)%n,(row+1)*n+(i+1)%n,(row+1)*n+i))
    faces += [tuple(range(n-1,-1,-1)),tuple((len(profile)-1)*n+i for i in range(n))]
    body=mesh('Welded stainless hull',verts,faces,steel,root);body.data.materials.append(heat)
    for p in body.data.polygons:
        if p.center.y>0: p.material_index=1
    for y in [2,5,8,11,14,17,20,23,26]:
        bpy.ops.mesh.primitive_torus_add(major_segments=48,minor_segments=6,location=xyz((0,y,0)),major_radius=3.13,minor_radius=.027)
        o=bpy.context.object;o.parent=root;o.data.materials.append(seams)
    for side in [-1,1]:
        for y,length,width in [(4,10,4.8),(29,5.4,2.8)]:
            vs=[(side*2.8,y,-.5),(side*(2.8+width),y+length*.15,-.45),(side*(2.8+width*.72),y+length*.72,-.25),(side*2.8,y+length,.3)]
            vs += [(x,yy,z+.24) for x,yy,z in vs]
            mesh('Aft flap' if y==4 else 'Forward flap',vs,[(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],heat,root)
    for i in range(6):
        a=i*math.tau/6;x=math.sin(a)*1.8;z=math.cos(a)*1.8
        cylinder('Raptor bell',(x,-.45,z),.62,.95,dark,root,20)
    export('starship',root)

def tower():
    reset();root=group('Orbital launch and catch tower')
    metal=mat('Tower steel',(.16,.21,.24),.75,.48);light=mat('Arm structure',(.5,.56,.59),.75,.38);concrete=mat('Launch foundation',(.45,.48,.46),.05,.9)
    signal=mat('Tower aviation red',(.7,.045,.02),.1,.3,3)
    box('Foundation',(0,1,0),(13,2,13),concrete,root,.15)
    for x in [-3.5,3.5]:
        for z in [-3.5,3.5]:box('Tower column',(x,28,z),(.65,54,.65),metal,root,.05)
    for y in range(3,56,6):
        for z in [-3.5,3.5]:
            box('Cross beam',(0,y,z),(7.6,.35,.35),light,root)
            if y<51:
                beam('Lattice',(-3.5,y,z),(3.5,y+6,z),.25,metal,root)
                beam('Lattice',(3.5,y,z),(-3.5,y+6,z),.25,metal,root)
        for x in [-3.5,3.5]:
            box('Cross beam',(x,y,0),(.35,.35,7.6),light,root)
            if y<51:
                for s in [-1,1]:beam('Side truss',(x,y,3.5*s),(x,y+6,-3.5*s),.225,metal,root)
        # Service catwalks on the outer tower face. Tubular rails project
        # clear of the gallery and repeated steel chevrons support the deck.
        box('Inspection platform',(-4.22,y,-.07),(1.7,.18,8.24),light,root,0)
        for z in [-3.7,0,3.7]:
            box('Railing post',(-5.02,y+.5,z),(.094,1,.082),light,root,0)
        box('Railing cap',(-5.02,y+1,0),(.108,.08,8.15),metal,root,0)
        for z in [-1.9,1.9]:
            box('Service access jamb',(-1.37,y+2.75,z),(.25,5.5,.25),light,root,0)
    for x in [-2.24,1.85,2.49]:
        cylinder('Vertical chase',(x,27,-2.18),.21,51,light,root,10)
    for i in range(5):box('Shaft vent',(-1.29,26.7+i*.52,0),(.18,.22,1.83),light,root,0)
    box('Operations room',(1.5,57.81,-.58),(4,3.02,5.93),metal,root,.15)
    for z in [-3.56,2.39]:box('Observation gallery',(1.5,58.23,z),(3.52,.12,.86),light,root,.05)
    box('Roof coping',(1.5,59.41,-.58),(4.6,.27,6.21),light,root,.08)
    for x in [-3.86,3.86]:
        cylinder('Signal aerial',(x,59.03,-3.56),.086,5.87,light,root,8)
        cylinder('Aerial marker',(x,62,-3.56),.182,.26,signal,root,10)
    box('Lift shaft',(0,28,0),(2.4,54,2.4),metal,root,.1)
    box('Top equipment deck',(0,56,0),(9,.7,9),light,root,.08)
    for x in [-3.7,3.7]:cylinder('Aviation beacon',(x,56.8,3.7),.18,.4,signal,root,12)
    for side in [-1,1]:
        arm=group('CatchArmLeft' if side<0 else 'CatchArmRight');arm.parent=root
        # Arms point toward spacecraft at game z=12; parent position remains zero.
        box('Catch beam',(side*3.7,34,6.5),(.65,.85,17),light,arm,.1)
        beam('Catch diagonal',(side*3.7,34,-2),(side*3.7,37,3),.35,metal,arm)
        box('Capture pad',(side*3.7,34,13.2),(.95,.45,2.8),metal,arm,.08)
    export('tower',root)
if '--train-only' in sys.argv:
    train()
elif '--tower-only' in sys.argv:
    tower()
else:
    train();starship();tower()
