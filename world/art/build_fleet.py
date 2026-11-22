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
    gold=material('Champagne gold body',(.58,.43,.22),.65,.31)
    glass=material('Smoked panoramic glazing',(.018,.033,.039),.36,.16)
    black=material('Graphite wheel wells and seams',(.018,.022,.024),.1,.62)
    rubber=material('Tyre rubber',(.012,.014,.016),0,.8)
    white=material('White LED',(.79,.95,1),0,.25,3)
    red=material('Rear LED',(.9,.025,.015),0,.35,2)
    body=loft('Cybercab low wedge body',[
        (-2.31,.82,.37,.63,.72,.72),(-2.13,.95,.29,.76,.82,.86),(-1.45,.99,.27,.87,.95,.9),
        (-.65,.985,.28,.96,1.0,.91),(.85,.99,.28,.94,.99,.91),(1.75,.96,.3,.82,.91,.86),(2.3,.83,.43,.74,.8,.76)],gold,.035)
    for x in [-.99,.99]:
        for y in [-1.43,1.43]:arch(body,x,y,.345,.39,.46)
    cube('Underfloor battery tray',(0,0,.285),(1.65,3.55,.11),black,.06)
    loft('Swept panoramic cabin',[(-1.27,.83,.88,.96,1.0,.76),(-.36,.8,.95,1.31,1.45,.68),(.7,.8,.94,1.34,1.46,.69),(1.52,.78,.88,1.03,1.08,.74)],glass,.025)
    mesh('Metal roof panel',[(-.67,-.33,1.455),(.67,-.33,1.455),(.69,.7,1.465),(-.69,.7,1.465)],[(0,1,2,3)],gold,.006)
    for side in [-1,1]:
        seam('Roof edge',[(side*.68,-.36,1.46),(side*.69,.7,1.47),(side*.78,1.52,1.08)],gold,.019)
        seam('Door perimeter',[(side*.987,-.94,.87),(side*.992,-.84,.4),(side*.993,.93,.39),(side*.987,1.15,.88)],black,.006)
        cube('Flush door release',(side*.99,.78,.92),(.015,.22,.025),black,.007)
        cube('Lower rocker crease',(side*.975,0,.37),(.023,2.15,.022),gold,.008)
        for y in [-1.43,1.43]:wheel(side*.96,y,.345,rubber,gold,True)
    # Break up the previously uninterrupted glazed wedge with a visible cabin
    # gasket and narrow side pillars. Use the existing materials / draw batches.
    for side in [-1,1]:
        seam('Cabin beltline seal',[(side*.839,-1.23,.974),(side*.815,-.36,1.00),(side*.814,.70,.995),(side*.785,1.48,.952)],black,.019)
        seam('Slim quarterlight pillar',[(side*.804,.59,1.015),(side*.699,.55,1.449)],black,.026)
        cube('Side repeater',(side*.974,-1.79,.816),(.035,.18,.030),white,.007)
        for axle in [-1.43,1.43]:
            for blade in range(7):
                a=math.tau*blade/7
                rolling(seam('Turbine wheel recess',[(side*1.099,axle+.12*math.sin(a),.345+.12*math.cos(a)),(side*1.099,axle+.25*math.sin(a+.26),.345+.25*math.cos(a+.26))],black,.014),axle,.345)
    for i in range(4):
        y=1.62+i*.12
        cube('Hatch deck louvre',(0,y,.91-(y-1.75)*.2),(1.18-i*.045,.036,.022),black,.007)
    cube('Continuous front headlight',(0,-2.324,.729),(1.65,.025,.045),white,.015)
    cube('Rear light signature',(0,2.312,.754),(1.61,.025,.033),red,.012)
    cube('Front intake shadow',(0,-2.303,.49),(1.2,.022,.055),black,.018)
    export('cybercab')
    if '--skip-preview' not in sys.argv: render_proof('cybercab',(6,-7,3.8),(0,0,.7))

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
        (-8.35,.86,.48,1.12,1.25,.79),(-8.04,1.12,.36,1.46,1.62,1.03),(-7.65,1.23,.32,1.70,2.35,1.04),
        (-6.88,1.24,.34,1.80,3.38,1.04),(-6.30,1.23,.34,1.90,3.67,1.03),(-4.75,1.21,.4,1.9,3.67,1.02),(-4.23,1.13,.47,1.86,3.38,.98)],paint,.085)
    for side in [-1,1]:arch(cab,side*1.16,-6.92,.52,.59,.65)
    cavity(cab,(0,-5.6,2.10),(1.70,2.30,2.38))
    cube('Cab interior floor',(0,-5.58,.93),(1.71,2.28,.08),black,.015)
    cube('Cab rear interior liner',(0,-4.47,2.03),(1.69,.035,2.18),black,.015)
    # Curved laminated windscreen follows the nose/roof rake, with a thin black seal.
    wind_rows=[(-7.96,1.89),(-7.65,2.385),(-6.88,3.415),(-6.74,3.49)]
    for row in range(len(wind_rows)-1):
        for panel in range(8):
            a=-1+panel/4;b=-1+(panel+1)/4
            def wind(x,row):
                y,z=wind_rows[row];return (x*.96,y-.035*(1-x*x),z+.018*(1-x*x))
            mesh('Curved panoramic windshield',[wind(a,row),wind(b,row),wind(b,row+1),wind(a,row+1)],[(0,1,2,3)],glass)
    seam('Windscreen lower seal',[(-.96,-7.96,1.89),(0,-7.995,1.908),(.96,-7.96,1.89)],black,.018)
    cube('Central driving position',(0,-6.2,1.43),(.58,.75,.24),black,.09)
    cube('Central seat back',(0,-5.87,1.93),(.56,.18,.9),black,.08)
    cube('Dashboard',(0,-7.12,1.68),(1.65,.45,.16),black,.045)
    for side in [-1,1]:
        mesh('Forward wraparound side window',[(side*1.225,-7.5,1.98),(side*1.10,-6.86,3.28),(side*1.12,-6.15,3.37),(side*1.245,-6.15,1.98)],[(3,2,1,0)] if side>0 else [(0,1,2,3)],glass)
        # Rear-hinged full-height entry door with a real opening in the cab shell.
        bpy.ops.mesh.primitive_cube_add(size=1,location=(side*1.2,-5.38,1.94));cutter=bpy.context.object;cutter.scale=(.8,1.44,2.22);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        bpy.context.view_layer.objects.active=cab;mod=cab.modifiers.new('Entry aperture','BOOLEAN');mod.operation='DIFFERENCE';mod.object=cutter;bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cutter,do_unlink=True)
        before=set(bpy.context.scene.objects)
        cube('Entry door steel',(side*1.222,-5.38,1.48),(.075,1.38,1.21),paint,.035)
        mesh('Entry door window',[(side*1.25,-6.07,2.05),(side*1.13,-6.07,3.27),(side*1.13,-4.69,3.27),(side*1.225,-4.69,2.05)],[(3,2,1,0)]if side>0 else[(0,1,2,3)],glass)
        cube('Interior door liner',(side*1.18,-5.38,1.49),(.04,1.30,1.10),black,.025)
        cube('Recessed door release',(side*1.265,-5.97,1.77),(.025,.10,.18),black,.02)
        door_part(set(bpy.context.scene.objects)-before,side,(side*1.21,-4.66,.85))
        for height in [.44,.68,.90]:cube('Entry step tread',(side*1.22,-5.4,height),(.22,.92,.065),alloy,.012)
        cube('Cab step',(side*1.2,-5.32,.59),(.12,1.05,.12),black,.03)
        cube('Camera mirror pod',(side*1.3,-7.0,2.0),(.17,.23,.16),black,.04)
        cube('Signature LED',(side*.59,-8.38,1.09),(.47,.06,.085),white,.025)
        cube('Side indicator',(side*1.235,-6.2,1.62),(.022,.15,.06),amber,.01)
        for y in [-6.92,-3.87,-2.55]:wheel(side*1.12,y,.52,rubber,alloy)
    cube('Sculpted lower bumper',(0,-8.30,.63),(1.95,.16,.32),black,.09)
    cube('Continuous daytime running light',(0,-8.32,1.22),(1.75,.035,.035),white,.012)
    for side in [-1,1]:
        seam('Cab shoulder shutline',[(side*1.12,-8.04,1.48),(side*1.24,-7.65,1.7),(side*1.255,-6.22,1.81)],black,.007)
        cube('Rear cab air intake',(side*1.215,-4.48,2.0),(.025,.28,.64),black,.025)
    cube('Tractor battery chassis',(0,-3.8,.7),(1.9,5.2,.35),black,.1)
    cylinder('Fifth wheel',(0,-2.66,1.05),.65,.15,black,32,axis='Z')
    cube('Trailer body',(0,3.31,2.68),(2.55,11.68,2.96),trailerpaint,.07)
    cube('Trailer structural floor',(0,3.31,1.12),(2.56,11.75,.16),black,.025)
    cube('Trailer roof',(0,3.31,4.17),(2.58,11.74,.08),paint,.025)
    for side in [-1,1]:
        cube('Trailer aero skirt',(side*1.225,1.55,.86),(.095,6.2,.66),trailerpaint,.025)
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
        cube('Rear stop lamp',(side*.94,9.2,1.12),(.34,.05,.1),red,.016)
        cube('Rear clearance light',(side*1.12,9.17,4.05),(.12,.035,.065),red,.01)
    export('semi')
    if '--skip-preview' not in sys.argv:
        render_proof('semi',(15,-19,10),(0,0,1.6))
        render_open_proof('semi')

if '--cybercab-only' not in sys.argv and '--semi-only' not in sys.argv:
    clear()
    steel=material('Brushed stainless steel',(.54,.57,.59),.88,.29)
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
        door=mesh('Front stainless door',[(side*1.021,-.82,.49),(side*1.021,.46,.49),(side*1.021,.46,1.17),(side*.977,-.82,1.14)],[(0,1,2,3)],steel)
        for poly in door.data.polygons:poly.use_smooth=False
        solid=door.modifiers.new('Door thickness','SOLIDIFY');solid.thickness=.055;bpy.context.view_layer.objects.active=door;bpy.ops.object.modifier_apply(modifier=solid.name)
        mesh('Front door glass',[(side*.98,-.82,1.16),(side*.862,-.43,1.743),(side*.916,.46,1.57),(side*1.006,.46,1.18)],[(0,1,2,3)],glass)
        cube('Door inner trim',(side*.974,-.18,.83),(.04,1.19,.55),black,.018)
        cube('Front door release',(side*1.033,.35,1.12),(.02,.09,.035),black,.004)
        door_part(set(bpy.context.scene.objects)-before,side,(side*.99,-.83,.49))
        mesh('Rear door glass',[(side*.915,.52,1.57),(side*.942,.99,1.39),(side*1.001,.99,1.21),(side*1.007,.52,1.20)],[(0,1,2,3)],glass)
        seam('Rear door shutline',[(side*1.022,.51,.48),(side*1.022,.51,1.18),(side*.919,.51,1.58)],black,.005)
        seam('Rear door edge',[(side*1.022,1.02,.51),(side*1.022,1.02,1.22),(side*.945,1.02,1.4)],black,.005)
        cube('Rocker protection',(side*1.0,-.03,.39),(.075,2.5,.17),black,.025)
        cube('Angular mirror',(side*1.10,-.86,1.25),(.20,.23,.12),black,.012)
        for y in [-1.9632,1.6718]:
            wheel(side*.90,y,.43,rubber,black,True)
            # Faceted arch armour and seven-spoke aerodynamic covers.
            points=[(side*1.03,y+math.cos(a)*.515,.43+math.sin(a)*.515)for a in [i*math.pi/6 for i in range(7)]]
            seam('Squared fender trim',points,black,.052)
            for spoke in range(7):
                a=spoke*math.tau/7
                points=[(side*1.035,y,.43),(side*1.04,y+math.sin(a)*.31,.43+math.cos(a)*.31)]
                rolling(seam('Wheel spoke',points,steel,.021),y,.43)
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
    for i in range(18):cube('Tonneau cover slat',(0,1.14+i*.09,1.22-i*.0035),(1.60,.078,.024),black,.004)
    cube('Front LED signature',(0,-2.847,1.008),(1.82,.025,.034),white,.006)
    cube('Front bumper',(0,-2.83,.52),(1.92,.08,.19),black,.02)
    cube('Rear LED signature',(0,2.851,1.164),(1.82,.025,.032),red,.006)
    cube('Tailgate lower trim',(0,2.852,.68),(1.92,.035,.16),black,.012)
    export('cybertruck')
    if '--skip-preview' not in sys.argv:
        render_proof('cybertruck',(6.5,-8,3.5),(0,0,.85))
        render_open_proof('cybertruck')
