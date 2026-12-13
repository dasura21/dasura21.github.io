"""Original concept vehicles for Dasura 2047. Run with Blender --background --python.
Blender uses metres, Z up and -Y forward; glTF export converts to Y up/+Z forward.
No manufacturer assets or reference photographs are embedded.
"""
import bpy, math, sys
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'models'
SOURCE = ROOT / 'art' / 'source'
OUT.mkdir(parents=True, exist_ok=True)
SOURCE.mkdir(parents=True, exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0


def material(name, color, metallic=0, roughness=.5, emission=0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metallic; p.inputs['Roughness'].default_value=roughness
    if emission:
        p.inputs['Emission Color'].default_value=(*color,1)
        p.inputs['Emission Strength'].default_value=emission
    return m


def mesh(name, verts, faces, mat, bevel=0):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces); data.update()
    obj=bpy.data.objects.new(name,data); bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel:
        mod=obj.modifiers.new('Manufactured edge radius','BEVEL'); mod.width=bevel; mod.segments=2
        bpy.context.view_layer.objects.active=obj; bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons: poly.use_smooth=True
    return obj


def cube(name, loc, scale, mat, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=name
    o.scale=scale; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    if bevel:
        mod=o.modifiers.new('Soft tooling edges','BEVEL'); mod.width=bevel; mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for p in o.data.polygons:p.use_smooth=True
    return o


def loft(name, sections, mat, bevel=.025):
    # Each longitudinal section: Y, half width, base Z, shoulder Z, roof Z, roof half width.
    verts=[]
    for y,w,b,s,t,r in sections:
        verts.extend([(-w,y,b),(w,y,b),(w,y,s),(r,y,t),(-r,y,t),(-w,y,s)])
    faces=[tuple(reversed(range(6)))]
    for row in range(len(sections)-1):
        for j in range(6):
            a=row*6+j; b=row*6+(j+1)%6
            faces.append((a,b,b+6,a+6))
    faces.append(tuple(range((len(sections)-1)*6,len(sections)*6)))
    obj=mesh(name,verts,faces,mat,bevel)
    # Explicitly recalculate outward normals after custom loft construction.
    bpy.context.view_layer.objects.active=obj; obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)
    return obj


def cylinder(name, loc, radius, depth, mat, sides=20, axis='X'):
    rotation=(0,math.pi/2,0) if axis=='X' else (0,0,0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth, location=loc, rotation=rotation)
    o=bpy.context.object; o.name=name; o.data.materials.append(mat)
    if radius>.02:
        bevel=o.modifiers.new('Rounded rim','BEVEL'); bevel.width=min(.025,radius*.06); bevel.segments=1
        bpy.ops.object.modifier_apply(modifier=bevel.name)
    for p in o.data.polygons:p.use_smooth=True
    return o


def seam(name, points, mat, radius=.008):
    curve=bpy.data.curves.new(name,'CURVE'); curve.dimensions='3D'; curve.resolution_u=1
    curve.bevel_depth=radius; curve.bevel_resolution=1
    spline=curve.splines.new('POLY'); spline.points.add(len(points)-1)
    for p,co in zip(spline.points,points):p.co=(*co,1)
    o=bpy.data.objects.new(name,curve); bpy.context.collection.objects.link(o); o.data.materials.append(mat)
    return o


def arch(body, x, y, z, radius, depth):
    bpy.ops.mesh.primitive_cylinder_add(vertices=28,radius=radius,depth=depth,location=(x,y,z),rotation=(0,math.pi/2,0))
    cutter=bpy.context.object
    bpy.context.view_layer.objects.active=body
    mod=body.modifiers.new('Recessed wheel arch','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter,do_unlink=True)


def cavity(body,loc,scale):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc);cutter=bpy.context.object;cutter.scale=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bpy.context.view_layer.objects.active=body;mod=body.modifiers.new('Cab interior cavity','BOOLEAN');mod.operation='DIFFERENCE';mod.object=cutter;bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cutter,do_unlink=True)


def rolling(obj, axle_y, radius):
    # Encoded in glTF metre axes. The instance shader rotates visible wheel
    # fittings around this axle without exporting a mesh or draw per wheel.
    obj['rollingAxle']=[axle_y,radius]

def wheel(x,y,r,tyre,hub,cover=False):
    side=1 if x>0 else -1
    cylinder('Road tyre',(x,y,r),r,.22,tyre)
    cylinder('Aerodynamic wheel cover' if cover else 'Forged wheel',(x+side*.125,y,r),r*.81,.018,hub)
    cylinder('Hub inset',(x+side*.14,y,r),r*.25,.022,tyre,16)
    if cover:
        # Flush aero blades with a rolled outer lip. The bright edge sits under
        # the graphite centre on the truck, so the wheel reads as solid metal.
        rim=hub
        vane=tyre
        loc=x+side*.141
        count=7
        blades=[];faces=[]
        for i in range(count):
            a=math.tau*i/count
            start=len(blades)
            for radius,offset,depth in [(.235,-.24,.009),(.68,-.11,.008),(.78,.18,0),(.63,.42,.002),(.25,.22,.009)]:
                blades.append((loc+side*depth,y+r*radius*math.sin(a+offset),r+r*radius*math.cos(a+offset)))
            faces.append([start+j for j in ([4,3,2,1,0] if side==1 else range(5))])
        rolling(mesh('Disced turbine inserts',blades,faces,vane),y,r)
        cylinder('Axle centre cap',(x+side*.155,y,r),r*.151,.017,rim,16)
        seam('Cast rim lip',[(x+side*.141,y+r*.796*math.sin(i*math.tau/24),r+r*.796*math.cos(i*math.tau/24)) for i in range(25)],rim,.009)
    if not cover:
        for i in range(6):
            a=i*math.tau/6
            rolling(cylinder('Wheel lug',(x+side*.157,y+math.sin(a)*r*.24,r+math.cos(a)*r*.24),.016,.018,hub,8),y,r)
        # Eight inset vent faces on the outside of the wheel disc. These are
        # only a few pixels wide on a phone, so omit hidden backs and bevels.
        verts=[];faces=[]
        for i in range(8):
            a=i*math.tau/8
            for j in range(8):
                b=j*math.tau/8
                verts.append((x+side*.139,y+r*.57*math.sin(a)+.046*math.cos(b),r+r*.57*math.cos(a)+.039*math.sin(b)))
            ring=list(range(i*8,i*8+8))
            faces.append(ring if side>0 else ring[::-1])
        rolling(mesh('Vent pockets',verts,faces,tyre),y,r)


def label(text, loc, rotation, size, mat):
    curve=bpy.data.curves.new('Fleet lettering','FONT'); curve.body=text; curve.size=size; curve.extrude=0; curve.resolution_u=2; curve.align_x='CENTER'; curve.align_y='CENTER'
    obj=bpy.data.objects.new('Fleet lettering',curve); bpy.context.collection.objects.link(obj); obj.location=loc; obj.rotation_euler=rotation; obj.data.materials.append(mat)


def door_part(objects, side, pivot):
    for obj in objects:
        obj['part']='DoorLeft' if side<0 else 'DoorRight'
        obj['pivot']=pivot
        obj['doorSide']=side


def signature(loc, side, size, mat):
    # Original continuous handwritten strokes; no bundled font or logo image.
    paths=[[(0,0),(.12,.85),(.02,.96),(.45,1.02),(.69,.74),(.56,.25),(.13,.02),(.02,.10)],
    [(.60,.12),(.77,.47),(.94,.46),(.91,.12),(.78,.08),(.76,.29),(.93,.46),(.93,.12),(1.05,.17)],
    [(1.03,.18),(1.19,.45),(1.36,.48),(1.22,.36),(1.15,.25),(1.36,.14),(1.26,.05),(1.08,.08),(1.44,.19)],
    [(1.43,.44),(1.43,.12),(1.55,.08),(1.71,.42),(1.67,.10),(1.79,.14)],
    [(1.77,.12),(1.87,.48),(1.91,.28),(2.05,.47),(2.17,.43)],
    [(2.13,.17),(2.26,.46),(2.43,.46),(2.40,.13),(2.24,.10),(2.22,.28),(2.42,.46),(2.42,.12),(2.58,.18)],
    [(-.05,-.12),(.8,-.04),(1.75,-.08),(2.6,.01)]]
    for pts in paths:
        # side faces outward; the glyphs run toward the front on one side.
        coordinates=[(loc[0],loc[1]+side*(u-1.25)*size,loc[2]+v*size)for u,v in pts]
        curve=bpy.data.curves.new('Dasura signature','CURVE');curve.dimensions='3D';curve.resolution_u=3;curve.bevel_depth=size*.012;curve.bevel_resolution=1
        spline=curve.splines.new('BEZIER');spline.bezier_points.add(len(coordinates)-1)
        for point,co in zip(spline.bezier_points,coordinates):point.co=co;point.handle_left_type='AUTO';point.handle_right_type='AUTO'
        obj=bpy.data.objects.new('Cursive Dasura',curve);bpy.context.collection.objects.link(obj);obj.data.materials.append(mat)


def export(name):
    # Group static material batches; keep the two rigid door hinges independent.
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.convert(target='MESH')
    centre=0
    if name=='semi':
        points=[obj.matrix_world@Vector(p)for obj in bpy.context.scene.objects if obj.type=='MESH'for p in obj.bound_box]
        centre=(min(p.y for p in points)+max(p.y for p in points))/2
        for obj in bpy.context.scene.objects:obj.location.y-=centre
    buckets={};pivots={}
    for obj in list(bpy.context.scene.objects):
        if obj.type!='MESH':continue
        part=obj.get('part','Body')
        if part!='Body':pivots[part]=(obj['pivot'],obj['doorSide'])
        bpy.context.view_layer.objects.active=obj;bpy.ops.object.select_all(action='DESELECT');obj.select_set(True)
        bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
        if 'rollingAxle' in obj:
            axle_y,radius=obj['rollingAxle']
            axle=obj.data.attributes.new('_AXLE','FLOAT_VECTOR','POINT')
            # Y-up glTF coordinates, with forward along +Z.
            for value in axle.data:value.vector=(radius,centre-axle_y,1/radius)
            del obj['rollingAxle']
        buckets.setdefault((part,obj.data.materials[0].name),[]).append(obj)
    parents={}
    for part,(pivot,side) in pivots.items():
        empty=bpy.data.objects.new(part,None);bpy.context.collection.objects.link(empty);empty.location=(pivot[0],pivot[1]-centre,pivot[2]);empty['doorSide']=side;parents[part]=empty
    for (part,matname),objects in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:bpy.ops.object.join()
        obj=objects[0];obj.name=f'{part}__{matname}'
        if part in parents:
            world=obj.matrix_world.copy();obj.parent=parents[part];obj.matrix_parent_inverse=parents[part].matrix_world.inverted();obj.matrix_world=world
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/f'{name}.blend'))
    bpy.ops.export_scene.gltf(filepath=str(OUT/f'{name}.glb'),export_format='GLB',use_selection=True,export_yup=True,export_attributes=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
    triangles=sum(sum(len(p.vertices)-2 for p in o.data.polygons)for o in bpy.context.scene.objects if o.type=='MESH')
    print(f'FLEET_EXPORT {name}: {len(buckets)} material draws, {triangles} triangles, {(OUT/f"{name}.glb").stat().st_size} bytes')

def render_proof(name, location, target):
    bpy.ops.object.select_all(action='DESELECT')
    ground=material('Preview ground',(.15,.18,.19),0,.9)
    cube('Preview ground',(0,0,-.12),(60,60,.2),ground)
    bpy.ops.object.camera_add(location=location)
    camera=bpy.context.object; camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler(); camera.data.lens=48
    bpy.context.scene.camera=camera
    for loc,power,size in [((2,-6,12),2200,8),((-8,4,8),1800,7)]:
        bpy.ops.object.light_add(type='AREA',location=loc); light=bpy.context.object
        light.data.energy=power; light.data.shape='DISK'; light.data.size=size
        light.rotation_euler=(Vector(target)-light.location).to_track_quat('-Z','Y').to_euler()
    scene=bpy.context.scene; scene.render.engine='CYCLES'; scene.cycles.samples=24; scene.cycles.use_denoising=True
    scene.world.color=(.3,.3,.3); scene.render.resolution_x=1000; scene.render.resolution_y=650; scene.render.resolution_percentage=100
    preview=ROOT/'art'/'previews'; preview.mkdir(exist_ok=True)
    scene.render.filepath=str(preview/f'{name}.png'); bpy.ops.render.render(write_still=True)


def render_open_proof(name):
    for side,part in [(-1,'DoorLeft'),(1,'DoorRight')]:
        bpy.data.objects[part].rotation_euler.z=side*(1 if name=='semi' else -1)*math.pi*.35
    bpy.context.scene.render.filepath=str(ROOT/'art'/'previews'/f'{name}-open.png')
    bpy.ops.render.render(write_still=True)


def clear():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    for m in list(bpy.data.materials):bpy.data.materials.remove(m)


if '--semi-only' not in sys.argv and '--cybertruck-only' not in sys.argv:
    clear()
    gold=material('Champagne gold body',(.68,.433,.173),.58,.245)
    glass=material('Smoked panoramic glazing',(.018,.033,.039),.36,.16)
    black=material('Graphite wheel wells and seams',(.018,.022,.024),.1,.62)
    rubber=material('Tyre rubber',(.012,.014,.016),0,.8)
    white=material('White LED',(.79,.95,1),0,.25,3)
    red=material('Rear LED',(.9,.025,.015),0,.35,2)
    # Work from the axle centres and a section table, in metres. The glazed
    # roof ends ahead of the solid rear hatch. Each wheel opening is part of
    # the outer skin so the fenders can throw a continuous moving reflection.
    # Y, fender half-width, crown, belt, base, upper rail half-width
    sections=[
        (-2.31,.88,.802,.76,.316,.76),(-2.235,.945,.841,.79,.248,.789),
        (-2.08,.98,.872,.81,.212,.802),(-1.68,1.005,.942,.867,.20,.804),
        (-1.43,1.008,.984,.89,.20,.798),(-1.27,1.005,1.018,.898,.20,.795),
        (-1.015,.993,1.149,.92,.197,.76),(-.74,.988,1.294,.937,.197,.711),
        (-.465,.986,1.413,.951,.197,.68),(-.29,.986,1.456,.963,.197,.674),
        (-.07,.986,1.472,.978,.197,.674),(.23,.987,1.469,1.001,.197,.679),
        (.545,.991,1.429,1.018,.197,.694),(.795,.995,1.376,1.024,.197,.716),
        (1.074,1.003,1.305,1.026,.205,.742),(1.43,1.01,1.205,1.014,.21,.773),
        (1.846,.998,1.086,.974,.221,.817),(2.09,.97,1.01,.93,.244,.826),
        (2.223,.937,.983,.92,.289,.809),(2.30,.895,.978,.907,.33,.79)]
    axles=(-1.43,1.43)
    def mix(a,b,f):return a+(b-a)*f
    def clip(t):return max(0,min(1,t))
    def cross_section(y):
        for a,b in zip(sections,sections[1:]):
            if y<=b[0]+1e-5:break
        w,h,k,base,rail=[mix(a[j],b[j],clip((y-a[0])/(b[0]-a[0]))) for j in range(1,6)]
        distance=min(abs(y-p) for p in axles)
        opening=.345+math.sqrt(max(0,.393**2-distance**2)) if distance<.39301 else base
        shoulder=max(k-.06,opening+.053)
        quarter=h-min(.064,(h-k)*.36)
        recess=.051*clip((distance-.40)/.353)
        return [(0,h),(.34,h-.004),(.76*rail,mix(h,quarter,.44)),
                (rail,quarter),(rail+.029,quarter-.009),
                (mix(rail,.917*w,.57),mix(quarter,k,.50)),(.911*w,k+.012),
                (.933*w,k),(.976*w,k-.014),(w,shoulder),
                (w-.014-recess*.41,mix(shoulder,opening,.58)),
                (w-.029-recess,mix(shoulder,opening,.79)),
                (w-.028-recess*.91,opening+min(.046,(shoulder-opening)*.106)),(w-.04-recess*.8,opening),
                (w-.128-recess*.8,opening)]
    def wrap(x,y):
        return y+x*x*(.169*clip((-y-1.86)/.45)-.129*clip((y-1.86)/.44))
    def panel(y,j,side,dx=0,dz=0):
        x,z=cross_section(y)[j]
        return (side*(x+dx),wrap(x,y),z+dz)
    rows=set(a[0] for a in sections)
    for hub in axles:
        rows.update(round(hub+.393*math.cos(j*math.pi/14),6) for j in range(15))
        rows.update([hub-.405,hub+.405])
    rows=sorted(rows)
    vertices=[]; faces={gold:[],glass:[],black:[]}
    for s in [-1,1]:
        first=len(vertices)
        for y in rows:vertices.extend(panel(y,j,s) for j in range(15))
        for row,(a,b) in enumerate(zip(rows,rows[1:])):
            y=(a+b)/2
            for j in range(14):
                i=first+row*15+j
                f=(i,i+1,i+16,i+15)
                clear=(j<3 and -1.27<y<-.07) or (4<=j<7 and -1.015<y<1.074)
                trim=j==13 or (j==12 and min(abs(y-p) for p in axles)>.393)
                faces[glass if clear else black if trim else gold].append(f if s>0 else f[::-1])
        # Split the nose and tail into curved vertical strips. Keeping the rim
        # sharp at the cut plane avoids a pinched highlight across the lamps.
        for y in [-2.31,2.30]:
            cap=cross_section(y)
            edge=cap[:10]
            start=len(vertices)
            for x,z in edge:
                toe=x*cap[13][0]/cap[9][0]
                vertices.extend([(s*x,wrap(x,y),z),(s*toe,wrap(toe,y),cap[13][1])])
            for j in range(len(edge)-1):
                i=start+j*2
                f=(i,i+1,i+3,i+2)
                faces[gold].append(f if y*s<0 else f[::-1])
            # Close the curved return between the straight fascia and fender.
            i=first+(0 if y<0 else len(rows)-1)*15+9
            strip=(i,i+1,i+2,i+3,i+4)
            faces[gold].append(strip if y*s>0 else strip[::-1])
    for mat,patches in faces.items():
        indices=sorted({i for p in patches for i in p})
        lookup={old:j for j,old in enumerate(indices)}
        mesh('Coachwork '+mat.name,[vertices[i] for i in indices],
             [tuple(lookup[i] for i in p) for p in patches],mat)
    cube('Underfloor battery tray',(0,0,.22),(1.74,3.76,.082),black,.032)
    for side in [-1,1]:
        edge=lambda y,j,dx=0,dz=0:panel(y,j,side,dx,dz)
        seam('Lower glass gasket',[edge(y,7,.002,.004) for y in rows if -1.015<=y<=1.074],black,.011)
        seam('Windshield seal',[edge(y,3,0,.002) for y in rows if -1.27<=y<=-.07],black,.009)
        seam('Flush door', [edge(-1.015,7),edge(-.97,9,.004),edge(-.918,10,.007),edge(-.891,11,.007),edge(-.798,12,.007),
            edge(.834,12,.008),edge(.936,11,.009),edge(.965,10,.006),edge(.966,9,.004),edge(.887,7)],black,.006)
        seam('Door return',[edge(.887,7),edge(.785,5),edge(.62,4)],black,.011)
        seam('Sill blade',[edge(y,12,.014) for y in [-.992,-.834,-.625,.632,.897,1.00]],black,.022)
        seam('Hatch edge',[edge(y,3,.003,.004) for y in rows if .545<=y<=2.30],black,.005)
        seam('Hood edge',[edge(y,3,.002,.004) for y in rows if y<=-1.27],black,.0045)
        cube('Blind spot camera',edge(-.929,9,.002),(.017,.113,.042),glass,.007)
        cube('Side repeater',edge(-.917,9,.012),(.008,.058,.011),white)
        for axle in axles:
            seam('Wheel arch lining',[edge(y,13,.03,.024) for y in rows if abs(y-axle)<.406],black,.023)
            # Domed covers have a rolled lip and a narrow band of vents.
            # Only the vents need to rotate. The dome is axisymmetric.
            x=side*.884
            cylinder('Low profile tyre',(x,axle,.345),.345,.21,rubber,28)
            def disc(r,a,offset):
                return (x+side*offset,axle+r*math.sin(a),.345+r*math.cos(a))
            rings=[(.298,.103),(.288,.115),(.265,.109),(.232,.114),(.049,.127)]
            v=[disc(r,i*math.tau/24,d) for r,d in rings for i in range(24)]
            f=[]
            for j in range(len(rings)-1):
                for i in range(24):
                    a=j*24+i;b=j*24+(i+1)%24
                    q=(a,b,b+24,a+24)
                    f.append(q if side<0 else q[::-1])
            mesh('Dished wheel shield',v,f,gold)
            cylinder('Hub medallion',(x+side*.12,axle,.345),.053,.016,black,16)
            cylinder('Centre pin',(x+side*.129,axle,.345),.023,.004,gold,12)
            v=[];f=[]
            for i in range(12):
                a=i*math.tau/12
                v.extend([disc(r,a+angle,d) for r,angle,d in [
                    (.233,-.052,.116),(.265,-.145,.112),(.265,.044,.112),(.239,.097,.115)]])
                q=tuple(range(4*i,4*i+4))
                f.append(q if side<0 else q[::-1])
            rolling(mesh('Wheel cooling slots',v,f,black),axle,.345)
    for y,j,name in [(-1.27,3,'Scuttle'),(-.07,3,'Roof'),(.545,3,'Hatch')]:
        seam(name+' seal',[panel(y,i,-1,0,.003) for i in range(j,0,-1)]+
             [panel(y,i,1,0,.003) for i in range(j+1)],black,.006)
    def ribbon(name,y,h,w,mat,r,offset=0):
        seam(name,[(x,wrap(x,y)+offset,h) for x in [w*i/10 for i in range(-10,11)]],mat,r)
    ribbon('Headlight housing',-2.31,.749,.861,black,.037)
    ribbon('Continuous running lamp',-2.31,.755,.855,white,.016,-.03)
    ribbon('Rear lens',2.30,.759,.868,black,.041)
    ribbon('Brake strip',2.30,.764,.854,red,.017,.033)
    ribbon('Trailing lip',2.30,.968,.804,gold,.016)
    cube('Camera recess',(0,-2.313,.645),(.114,.017,.043),black,.008)
    def insert(y,profile,material,depth):
        v=[];f=[]
        for x,z0,z1 in profile:
            v.extend([(x,wrap(x,y)+depth,z) for z in (z0,z1)])
            i=len(v)-4
            if i>=0:
                band=(i,i+2,i+3,i+1)
                f.append(band if y<0 else band[::-1])
        mesh('Contoured valance',v,f,material)
    def mirror(p):return [(-x,a,b) for x,a,b in p[:0:-1]]+p
    insert(-2.31,mirror([(0,.314,.49),(.37,.315,.49),(.591,.318,.469),
          (.682,.317,.427),(.756,.315,.579),(.79,.323,.6),(.81,.336,.429)]),black,-.011)
    ribbon('Chin spoiler',-2.31,.307,.832,black,.027,-.003)
    insert(2.30,mirror([(0,.304,.452),(.361,.305,.461),(.679,.311,.488),(.845,.327,.482)]),black,.011)
    ribbon('Lower bumper',2.30,.316,.846,black,.029)
    for side in [-1,1]:
        seam('Rear reflector',[(side*x,wrap(x,2.30)+.016,.443) for x in [.761,.66,.561]],red,.013)
        for i in range(3):
            cube('Diffuser blade',(side*(.21+.144*i),2.141,.28),(.018,.217,.082),black)
    cube('Dark plate pocket',(0,2.302,.581),(.385,.032,.178),black,.013)
    cube('Metal Illinois plate',(0,2.32,.58),(.334,.011,.15),gold,.004)
    cube('Plate inset',(0,2.327,.58),(.313,.008,.132),glass,.002)
    label('DS   47',(0,2.332,.582),(math.pi/2,0,math.pi),.099,white)
    cube('Registration lamp',(0,2.32,.675),(.16,.024,.009),white)
    cube('Reverse camera',(0,2.327,.697),(.055,.016,.023),glass)
    # These thin gaskets only need a four-sided section at traffic distance.
    for o in bpy.context.scene.objects:
        if o.type=='CURVE':o.data.bevel_resolution=0
    export('cybercab')
    if '--skip-preview' not in sys.argv:
        render_proof('cybercab',(6,-7,3.8),(0,0,.7))
        camera=bpy.context.scene.camera
        camera.location=(-5,7,2.7)
        camera.rotation_euler=(Vector((0,0,.7))-camera.location).to_track_quat('-Z','Y').to_euler()
        bpy.context.scene.render.filepath=str(ROOT/'art'/'previews'/'cybercab-rear.png')
        bpy.ops.render.render(write_still=True)

if '--cybercab-only' not in sys.argv and '--cybertruck-only' not in sys.argv:
    clear()
    paint=material('Pearl white electric body',(.79,.82,.8),.28,.3)
    trailerpaint=material('Satin freight trailer',(.67,.72,.71),.18,.48)
    glass=material('Wraparound dark glass',(.015,.038,.048),.4,.14)
    black=material('Chassis graphite',(.025,.033,.037),.35,.52)
    rubber=material('Heavy tyre rubber',(.012,.015,.017),0,.86)
    alloy=material('Brushed wheel alloy',(.36,.43,.45),.8,.3)
    white=material('Truck headlamp',(.75,.94,1),0,.3,2.5)
    red=material('Truck tail lamp',(.9,.03,.016),0,.35,2)
    amber=material('Amber clearance lamps',(.95,.35,.02),0,.4,1.5)
    cab=loft('Tesla Semi inspired aerodynamic cab',[
        (-8.397,.877,.432,1.12,1.222,.789),(-8.316,1.016,.391,1.226,1.331,.904),(-8.04,1.12,.36,1.46,1.62,1.03),(-7.65,1.23,.32,1.70,2.35,1.04),
        (-6.88,1.24,.34,1.80,3.38,1.04),(-6.30,1.23,.34,1.90,3.67,1.03),(-4.75,1.21,.4,1.9,3.67,1.02),(-4.23,1.13,.47,1.86,3.38,.98)],paint,.085)
    for side in [-1,1]:arch(cab,side*1.16,-6.92,.52,.59,.65)
    cavity(cab,(0,-5.6,2.10),(1.70,2.30,2.38))
    cube('Cab interior floor',(0,-5.58,.93),(1.71,2.28,.08),black,.015)
    cube('Cab rear interior liner',(0,-4.47,2.03),(1.69,.035,2.18),black,.015)
    # A single laminated screen permits continuous specular highlights across
    # the centre. The edges sweep back toward the pillars like bent glass.
    wind_rows=[(-7.965,1.819,.998),(-7.815,2.130,1.004),(-7.657,2.399,1.003),
               (-7.301,2.90,.982),(-6.919,3.395,.963),(-6.74,3.49,.945)]
    def wind(x,row):
        y,z,width=wind_rows[row]
        bow=1-x*x*(.7+.3*x*x)
        return (x*width,y-.139*bow,z+.022*bow)
    strips=16
    edge=[2*i/strips-1 for i in range(strips+1)]
    vertices=[wind(x,r) for r in range(len(wind_rows)) for x in edge]
    panes=[]
    for row in range(len(wind_rows)-1):
        for panel in range(strips):
            i=row*(strips+1)+panel
            panes.append((i,i+1,i+strips+2,i+strips+1))
    mesh('Curved panoramic windshield',vertices,panes,glass)
    seam('Windscreen lower seal',[wind(x,0) for x in edge],black,.034)
    seam('Windshield header',[wind(x,-1) for x in edge],black,.021)
    # Recessed pair of arms follows the bow instead of cutting through it.
    for origin in [-.919,.026]:
        def blade(t,h):
            x=origin+t*.86
            return tuple(v+f*h for v,f in zip(wind(x,0),(.006,.40,.93)))
        seam('Wiper blade',[blade(j/10,.098+j*.0024) for j in range(11)],black,.013)
        seam('Wiper arm',[blade(0,.006),blade(.12,.04),blade(.49,.089)],rubber,.015)
        seam('Wiper hinge',[blade(.46,.102),blade(.55,.106)],alloy,.009)
    cube('Central driving position',(0,-6.2,1.43),(.58,.75,.24),black,.09)
    cube('Central seat back',(0,-5.87,1.93),(.56,.18,.9),black,.08)
    cube('Suspension seat headrest',(0,-5.81,2.491),(.36,.14,.29),black,.055)
    cube('Dashboard',(0,-6.58,1.732),(1.59,.31,.18),black,.045)
    for side in [-1,1]:
        cube('Headrest column',(side*.11,-5.85,2.39),(.011,.02,.15),alloy)
        cube('Navigation display',(side*.52,-6.455,1.988),(.394,.051,.266),black,.018)
        cube('Camera monitor',(side*.52,-6.427,1.988),(.359,.011,.231),glass)
        cube('Cabin instrument light',(side*.52,-6.416,1.892),(.28,.008,.004),white)
        seam('Windshield corner gasket',[wind(side,r) for r in range(len(wind_rows))],black,.032)
        sideglass=[(side*1.212,-7.575,1.846),(side*1.094,-6.845,3.30),(side*1.113,-6.121,3.339),(side*1.246,-6.121,1.914)]
        mesh('Forward wraparound side window',sideglass,[(3,2,1,0)] if side>0 else [(0,1,2,3)],glass)
        seam('Forward reveal',sideglass+[sideglass[0]],black,.023)
        seam('Belt crease',[(side*.927,-8.171,1.485),(side*1.192,-7.47,1.826),(side*1.245,-6.101,1.879)],paint,.029)
        # Rear-hinged full-height entry door with a real opening in the cab shell.
        bpy.ops.mesh.primitive_cube_add(size=1,location=(side*1.2,-5.38,1.94));cutter=bpy.context.object;cutter.scale=(.8,1.44,2.22);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        bpy.context.view_layer.objects.active=cab;mod=cab.modifiers.new('Entry aperture','BOOLEAN');mod.operation='DIFFERENCE';mod.object=cutter;bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cutter,do_unlink=True)
        before=set(bpy.context.scene.objects)
        cube('Entry door steel',(side*1.222,-5.38,1.48),(.075,1.38,1.21),paint,.035)
        door_glass=[(side*1.251,-6.082,2.05),(side*1.13,-6.082,3.27),(side*1.13,-4.682,3.27),(side*1.225,-4.682,2.05)]
        mesh('Entry door window',door_glass,[(3,2,1,0)]if side>0 else[(0,1,2,3)],glass)
        seam('Entry door rubber seal',door_glass+[door_glass[0]],black,.025)
        cube('Interior door liner',(side*1.18,-5.38,1.49),(.04,1.30,1.10),black,.025)
        cube('Recessed door release',(side*1.265,-5.97,1.77),(.025,.10,.18),black,.02)
        door_part(set(bpy.context.scene.objects)-before,side,(side*1.21,-4.66,.85))
        for height in [.44,.68,.90]:cube('Entry step tread',(side*1.22,-5.4,height),(.22,.92,.065),alloy,.012)
        cube('Cab step',(side*1.2,-5.32,.59),(.12,1.05,.12),black,.03)
        cube('Camera mirror pod',(side*1.3,-7.0,2.0),(.17,.23,.16),black,.04)
        cube('Running lamp socket',(side*.66,-8.382,1.037),(.436,.068,.231),black,.031)
        cube('Signature LED',(side*.655,-8.415,1.105),(.398,.014,.042),white,.005)
        cube('Projector lens',(side*.715,-8.412,1.013),(.203,.016,.064),glass,.008)
        seam('Edge lamp',[(side*.836,-8.415,1.101),(side*.875,-8.384,1.095),(side*.995,-8.324,1.123)],white,.016)
        cube('Bumper pocket',(side*.701,-8.397,.657),(.282,.039,.095),rubber,.017)
        seam('Fairing joint',[(side*1.204,-4.512,1.22),(side*1.159,-4.507,2.0),(side*1.054,-4.534,3.291)],black,.008)
        cube('Twin axle fairing',(side*1.189,-3.201,1.137),(.219,2.336,.127),black,.038)
        for axle in [-6.92,6.54,7.78]:
            seam('Wheel brow',[(side*(1.237 if axle<0 else 1.285),axle+.59*math.cos(i*math.pi/13),.5+.587*math.sin(i*math.pi/13)) for i in range(14)],black,.022)
        cube('Side indicator',(side*1.235,-6.2,1.62),(.022,.15,.06),amber,.01)
        for y in [-6.92,-3.87,-2.55]:wheel(side*1.12,y,.52,rubber,alloy)
    cube('Sculpted lower bumper',(0,-8.331,.574),(1.91,.178,.326),black,.069)
    cube('Valance inset',(0,-8.412,.552),(.889,.041,.168),rubber,.023)
    for i in range(3):
        cube('Air channel',(0,-8.433,.512+i*.044),(.811,.013,.01),alloy)
    cube('Front plate',(0,-8.412,.806),(.377,.041,.157),alloy,.01)
    cube('Camera aperture',(0,-8.404,1.15),(.116,.016,.049),glass,.006)
    for i in range(5):
        cube('Upper amber marker',((i-2)*.41,-6.523,3.59),(.103,.033,.028),amber)
    for side in [-1,1]:
        seam('Cab shoulder shutline',[(side*1.12,-8.04,1.48),(side*1.24,-7.65,1.7),(side*1.255,-6.22,1.81)],black,.007)
        cube('Rear cab air intake',(side*1.215,-4.48,2.0),(.025,.28,.64),black,.025)
    cube('Tractor battery chassis',(0,-3.8,.7),(1.9,5.2,.35),black,.1)
    cylinder('Fifth wheel',(0,-2.66,1.05),.65,.15,black,32,axis='Z')
    cube('Trailer body',(0,3.31,2.68),(2.55,11.68,2.96),trailerpaint,.07)
    cube('Trailer structural floor',(0,3.31,1.12),(2.56,11.75,.16),black,.025)
    cube('Trailer roof',(0,3.31,4.17),(2.58,11.74,.08),paint,.025)
    for side in [-1,1]:
        cube('Trailer aero skirt',(side*1.225,1.55,.831),(.095,6.2,.66),trailerpaint,.025)
        cube('Skirt lip',(side*1.219,1.55,.514),(.107,6.18,.067),black)
        for y in [-1.48,.82,3.0,4.56]:
            cube('Skirt bracket',(side*1.197,y,1.114),(.074,.045,.264),black)
        for y in [-2.452,9.078]:
            cube('Corner trim',(side*1.276,y,2.7),(.038,.064,2.934),alloy)
        cube('Trailer brightwork',(side*1.283,3.31,4.109),(.023,11.54,.052),alloy)
        cube('Splash guard',(side*1.142,8.39,.593),(.339,.036,.856),rubber)
        for j in range(17):
            cube('Conspicuity tape',(side*1.306,-2.21+.6875*j,1.295),(.007,.283,.041),red if j%2 else paint)
        for y in [6.54,7.78]:wheel(side*1.19,y,.48,rubber,alloy)
        # Cargo panels break on their fastened joins. Reuse paint/alloy for
        # the bonded vertical caps and the abrasion strip below the signature.
        for y in [-1.8,-.66,.48,1.62,2.76,3.90,5.04,6.18,7.32,8.46]:
            cube('Bonded panel cap',(side*1.277,y,2.68),(.014,.029,2.83),trailerpaint)
        cube('Rub rail',(side*1.289,3.31,1.29),(.026,11.51,.078),alloy)
        for y in [-2.2,.5,3.3,6.1,8.92]:cube('Trailer clearance marker',(side*1.29,y,1.35),(.025,.09,.055),amber,.008)
        signature((side*1.285,2.2,2.55),side,.62,black)
        label('E L E C T R I C   F R E I G H T', (side*1.286,2.2,2.24), (math.pi/2,0,side*math.pi/2), .13,black)
    # Rear split doors and safety light bars.
    seam('Rear door center',[(0,9.162,1.25),(0,9.162,4.08)],black,.012)
    for side in [-1,1]:
        seam('Rear locking rail',[(side*.65,9.18,1.4),(side*.65,9.18,3.95)],alloy,.018)
        for z in [1.44,2.32,3.08,3.894]:
            cube('Door hinge',(side*1.145,9.171,z),(.218,.055,.072),alloy)
        cube('Rail latch',(side*.522,9.202,1.726),(.342,.04,.046),black)
        cube('Crash bar support',(side*.751,8.912,.812),(.083,.089,.59),alloy)
        cube('Rear stop lamp',(side*.94,9.2,1.12),(.34,.05,.1),red,.016)
        cube('Rear clearance light',(side*1.12,9.17,4.05),(.12,.035,.065),red,.01)
    cube('Rear underrun bar',(0,8.916,.513),(2.398,.154,.108),alloy,.024)
    export('semi')
    if '--skip-preview' not in sys.argv:
        render_proof('semi',(15,-19,10),(0,0,1.6))
        render_open_proof('semi')

if '--cybercab-only' not in sys.argv and '--semi-only' not in sys.argv:
    clear()
    steel=material('Brushed stainless steel',(.49,.532,.549),.74,.345)
    glass=material('Cybertruck laminated glass',(.018,.032,.041),.2,.12)
    black=material('Cybertruck graphite trim',(.021,.025,.028),.1,.6)
    rubber=material('Cybertruck all terrain tyre',(.014,.016,.017),0,.9)
    white=material('Cybertruck front light bar',(.77,.93,1),0,.2,3)
    red=material('Cybertruck rear light bar',(.95,.025,.02),0,.25,2)
    # Tesla published dimensional envelope: 5.683m long, 2.032m body width,
    # 3.635m wheelbase. The flat stainless planes retain sharp folded edges.
    body=loft('Angular stainless body',[(-2.8415,.94,.36,.95,1.01,.94),(-2.60,1.016,.30,1.03,1.08,1.0),
        (-1.0,1.016,.30,1.07,1.13,.98),(.60,1.016,.30,1.12,1.30,.97),(2.8415,.98,.38,1.12,1.17,.95)],steel,.009)
    for poly in body.data.polygons:poly.use_smooth=False
    for side in [-1,1]:
        for y in [-1.9632,1.6718]:arch(body,side*.99,y,.43,.49,.42)
    cabin=loft('Triangular cabin', [(-1.61,.97,.99,1.05,1.075,.94),(-.46,.97,1.07,1.15,1.794,.84),(.58,.97,1.12,1.19,1.59,.90),(1.05,.96,1.14,1.18,1.42,.93)],steel,.005)
    for poly in cabin.data.polygons:poly.use_smooth=False
    cavity(body,(0,-.16,.85),(1.66,1.30,.72))
    cavity(cabin,(0,-.16,1.32),(1.66,1.30,.56))
    mesh('One piece windscreen',[(-.936,-1.59,1.10),(.936,-1.59,1.10),(.838,-.46,1.802),(-.838,-.46,1.802)],[(0,1,2,3)],glass)
    mesh('Panoramic roof',[(-.835,-.445,1.803),(.835,-.445,1.803),(.895,.58,1.601),(-.895,.58,1.601)],[(0,1,2,3)],glass)
    cube('Battery skid plate',(0,0,.30),(1.73,4.75,.11),black,.025)
    # Real front-door apertures in both shell pieces, with dark interior behind.
    for side in [-1,1]:
        for shell in [body,cabin]:
            bpy.ops.mesh.primitive_cube_add(size=1,location=(side*.99,-.18,1.1));cutter=bpy.context.object;cutter.scale=(.65,1.30,1.23);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
            bpy.context.view_layer.objects.active=shell;mod=shell.modifiers.new('Front door aperture','BOOLEAN');mod.operation='DIFFERENCE';mod.object=cutter;bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cutter,do_unlink=True)
        before=set(bpy.context.scene.objects)
        door=mesh('Front stainless door',[(side*1.021,-.82,.49),(side*1.021,.46,.49),(side*1.021,.46,1.17),(side*1.021,-.82,1.14)],[(0,1,2,3)] if side>0 else [(3,2,1,0)],steel)
        for poly in door.data.polygons:poly.use_smooth=False
        solid=door.modifiers.new('Door thickness','SOLIDIFY');solid.thickness=.055;bpy.context.view_layer.objects.active=door;bpy.ops.object.modifier_apply(modifier=solid.name)
        frame=[(side*1.013,-.821,1.131),(side*.916,-.821,1.556),(side*.854,-.436,1.765),
               (side*.914,.466,1.596),(side*1.012,.466,1.158)]
        mesh('Front door glass',frame,[(4,3,2,1,0)] if side>0 else [(0,1,2,3,4)],glass)
        seam('Bonded door gasket',frame+[frame[0]],black,.019)
        seam('Angled door crease',[(side*1.024,-.811,.58),(side*1.024,.445,.53)],steel,.012)
        cube('Door inner trim',(side*.974,-.18,.83),(.04,1.19,.55),black,.018)
        cube('Front door release',(side*1.033,.35,1.12),(.02,.09,.035),black,.004)
        door_part(set(bpy.context.scene.objects)-before,side,(side*.99,-.83,.49))
        # A fixed quarterlight fills the acute corner ahead of the moving glass.
        # The perimeter follows the folded roofline so there is no rectangular
        # hole into the cabin at the front door cut.
        quarter=[(side*.965,-1.54,1.116),(side*.915,-.829,1.558),(side*1.01,-.829,1.139)]
        mesh('Front fixed quarterlight',quarter,[(2,1,0)] if side>0 else [(0,1,2)],glass)
        seam('A-pillar',[(side*.947,-1.59,1.102),(side*.91,-.839,1.556),(side*.846,-.46,1.796)],steel,.025)
        seam('Window post',[quarter[1],quarter[2]],black,.018)
        rear=[(side*.915,.503,1.587),(side*.946,1.032,1.397),(side*1.011,1.032,1.19),(side*1.012,.503,1.167)]
        mesh('Rear door glass',rear,[(3,2,1,0)] if side>0 else [(0,1,2,3)],glass)
        seam('Rear glass trim',rear+[rear[0]],black,.015)
        seam('Roof rail',[(side*.838,-.46,1.792),(side*.897,.58,1.596),(side*.934,1.05,1.42),(side*.965,2.825,1.179)],steel,.026)
        cube('B pillar',(side*.942,.486,1.351),(.116,.054,.386),black)
        seam('Window sill',[(side*1.007,.472,1.176),(side*1.009,1.05,1.189),(side*.989,2.797,1.13)],black,.009)
        seam('Rear door shutline',[(side*1.022,.51,.48),(side*1.022,.51,1.18),(side*.919,.51,1.58)],black,.005)
        seam('Rear door edge',[(side*1.022,1.02,.51),(side*1.022,1.02,1.22),(side*.945,1.02,1.4)],black,.005)
        cube('Rocker protection',(side*1.0,-.03,.39),(.075,2.5,.17),black,.025)
        seam('Mirror stalk',[(side*.96,-.886,1.137),(side*1.113,-.94,1.207)],black,.03)
        cube('Angular mirror',(side*1.102,-.91,1.223),(.192,.156,.105),black,.016)
        cube('Heated mirror glass',(side*1.105,-.828,1.223),(.14,.015,.074),glass,.006)
        for y in [-1.9632,1.6718]:
            wheel(side*.90,y,.43,rubber,black,True)
            # Flat octagonal fender applique and machined facets on dark aero wheels.
            shell=[]
            for dy,h in [(-.57,.29),(-.57,.59),(-.32,.933),(.32,.933),(.57,.59),(.57,.29)]:
                shell.extend([(side*1.059,y+dy,h+.041),(side*1.063,y+dy*.852,.43+(h-.43)*.923)])
            mesh('Folded fender',shell,[(j,j+1,j+3,j+2) for j in range(0,10,2)],black)
            seam('Arch reveal',shell[::2],black,.016)
            for spoke in range(7):
                a=spoke*math.tau/7
                insert=[(side*1.057,y+math.sin(a+t)*r,.43+math.cos(a+t)*r)
                        for r,t in [(.249,.155),(.316,.201),(.32,.32),(.28,.307)]]
                rolling(mesh('Milled cover facet',insert,[(3,2,1,0)] if side>0 else [(0,1,2,3)],steel),y,.43)
        signature((side*1.025,1.24,.78),side,.18,black)
    cube('Cab interior floor',(0,-.03,.50),(1.70,1.78,.10),black,.015)
    for side in [-1,1]:
        cube('Front seat base',(side*.43,-.10,.69),(.48,.55,.18),black,.055)
        cube('Front seat back',(side*.43,.15,.99),(.48,.16,.63),black,.045)
    cube('Dashboard',(0,-.71,1.01),(1.60,.25,.13),black,.035)
    # Sloping rear sails frame a real recessed bed and retractable cover ribs.
    cube('Recessed cargo bed',(0,1.94,.87),(1.57,1.70,.08),black,.015)
    for side in [-1,1]:
        mesh('Bed sail',[(side*.97,1.02,1.41),(side*.98,2.82,1.17),(side*.81,2.82,1.15),(side*.80,1.02,1.38)],[(0,1,2,3)],steel)
        mesh('Rear sail side',[(side*.968,1.02,1.405),(side*.98,2.82,1.165),(side*1.006,2.764,1.115),(side*1.011,1.02,1.133)],[(0,1,2,3)],steel)
        cube('Fog lamp recess',(side*.727,-2.861,.612),(.366,.042,.11),black,.009)
        cube('Fog optic',(side*.72,-2.886,.637),(.277,.008,.021),white)
        seam('Frunk lid',[(side*.901,-2.821,1.023),(side*.944,-2.601,1.087),(side*.923,-1.594,1.118)],black,.006)
        cube('Rear corner blade',(side*.912,2.846,1.01),(.031,.025,.291),red,.007)
    for i in range(18):
        cover=cube('Tonneau cover slat',(0,1.095+i*.096,1.388-i*.0126),(1.606,.088,.018),black)
        cover.rotation_euler.x=-.131
    cube('Front lens socket',(0,-2.841,.989),(1.886,.023,.066),black,.007)
    cube('Lower valance',(0,-2.843,.348),(1.63,.098,.078),black,.014)
    cube('Towing pad',(0,-2.871,.496),(1.243,.032,.09),rubber,.013)
    cube('Front perception port',(0,-2.859,.92),(.114,.016,.046),glass,.004)
    cube('Tailgate pull',(0,2.845,.999),(.42,.026,.033),black)
    cube('Rear plate bracket',(0,2.887,.661),(.367,.024,.143),rubber,.009)
    cube('Front LED signature',(0,-2.847,1.008),(1.82,.025,.034),white,.006)
    cube('Front bumper',(0,-2.83,.52),(1.92,.08,.19),black,.02)
    cube('Rear LED signature',(0,2.851,1.164),(1.82,.025,.032),red,.006)
    cube('Tailgate lower trim',(0,2.852,.68),(1.92,.035,.16),black,.012)
    export('cybertruck')
    if '--skip-preview' not in sys.argv:
        render_proof('cybertruck',(6.5,-8,3.5),(0,0,.85))
        render_open_proof('cybertruck')
