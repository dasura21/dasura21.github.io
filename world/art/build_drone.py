"""Build the Chicago exhibit from David's engineering CAD without erasing
thin plates, motors or spars. The original assembly stays untouched.
Run blender -b --factory-startup --python-exit-code 1 -P art/build_drone.py.
"""
import math
from pathlib import Path
import bmesh
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
FINISHES = {
    # linear albedo, metallic, roughness
    'Graphite': ((.049,.061,.071), .54, .34),
    'Airframe': ((.105,.14,.18), .65, .33),
    'Blades': ((.029,.041,.05), .36, .26),
    'Anodized': ((.47,.53,.59), .81, .28),
    'Windings': ((.91,.26,.07), .74, .23),
    'Controller': ((.049,.21,.174), .24, .49),
    'Signal': ((.98,.23,.022), .33, .32),
}

def surface(obj, original):
    key = obj.name.lower()
    if 'propeller' in key: return 'Blades'
    if 'copper' in original: return 'Windings'
    if 'emax' in key:
        return 'Anodized' if 'lightgrey' in original else 'Graphite'
    if 'carbon' in key or 'platesura' in key: return 'Airframe'
    if 'cube orange' in key or 'battery' in key: return 'Signal'
    if 'clamp' in key or 'holder' in key or 'pin5' in key: return 'Anodized'
    if 'manipul' in key: return 'Graphite' if original.endswith('049') else 'Anodized'
    if 'pcb' in key or '600-13768' in key: return 'Controller'
    if 'leg' in key: return 'Graphite'
    if 'pixhawk' in key: return 'Airframe'
    return 'Graphite'

def triangle_limit(obj, size):
    key = obj.name.lower()
    if 'emax' in key: return 2050
    if 'propeller' in key: return 720
    if 'clamp' in key: return 195 if 'motor' in key else 96
    if 'manipul' in key: return 470 if size>.05 else 125
    if 'armholder' in key: return 840
    if 'leg' in key: return 410
    if 'cube orange' in key: return 550
    if size>.1: return 560
    if size>.05: return 232
    if size>.02: return 104
    return 40

def compact(obj, budget):
    # Work on a detached copy per distinct part. The global edge collapse
    # used to spend the entire budget on motor windings and delete the legs.
    mesh = obj.data.copy()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    copper = next((i for i,slot in enumerate(obj.material_slots) if 'copper' in slot.name), None)
    if copper is not None:
        # The motor stores ~390k triangles of wound wire behind each bell.
        # Preserve the winding envelope and cooling gaps as twelve bundles.
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index==copper], context='FACES')
        for coil in range(12):
            center = math.tau*coil/12
            rings = []
            for j in range(6):
                a = center+.426*(j/5-.5)
                rings.append([bm.verts.new((r*math.cos(a), r*math.sin(a), z))
                              for r,z in [(.024,.01),(.036,.01),(.0376,.012),
                                          (.0376,.019),(.036,.0205),(.024,.0205)]])
            for i in range(len(rings)-1):
                for j in range(6):
                    k = (j+1)%6
                    face=bm.faces.new([rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j]])
                    face.material_index=copper
            for verts in (rings[0][::-1],rings[-1]):
                bm.faces.new(verts).material_index=copper
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.000009)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(2.7), verts=bm.verts[:],
                             edges=bm.edges[:], delimit={'MATERIAL'})
    bm.to_mesh(mesh)
    bm.free()
    tris = sum(len(f.vertices)-2 for f in mesh.polygons)
    temporary = bpy.data.objects.new('Component', mesh)
    bpy.context.scene.collection.objects.link(temporary)
    if tris > budget:
        mod = temporary.modifiers.new('Component budget', 'DECIMATE')
        mod.ratio = budget/tris
        mod.use_collapse_triangulate = True
        evaluated = temporary.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = evaluated.to_mesh()
    # Circuit boards still contain thousands of disconnected individual pins
    # after collapse. Keep complete islands in descending visible surface area.
    face_list = list(mesh.polygons)
    if sum(len(f.vertices)-2 for f in face_list) > budget*1.2:
        uf = list(range(len(mesh.vertices)))
        def find(v):
            while v != uf[v]:
                uf[v] = uf[uf[v]]
                v=uf[v]
            return v
        for e in mesh.edges:
            v,w=e.vertices
            uf[find(v)]=find(w)
        groups={}
        for f in face_list:
            groups.setdefault(find(f.vertices[0]),[]).append(f)
        face_list=[]
        remaining=budget
        for group in sorted(groups.values(),key=lambda fs:-sum(f.area for f in fs)):
            face_list.extend(group)
            remaining-=sum(len(f.vertices)-2 for f in group)
            if remaining<=0: break
    used={}
    compacted=[([used.setdefault(i,len(used)) for i in f.vertices], f.material_index) for f in face_list]
    data=([mesh.vertices[i].co.copy() for i in used], compacted)
    if obj.name.startswith(('600-13768-', 'NVME-')) and sum(len(f.vertices)-2 for f in face_list) > budget*2:
        # Treat pin arrays and circuit-board housings as closed blocks. The
        # bounds are in part coordinates, so their original mounting is kept.
        data = ([Vector(v) for v in obj.bound_box],
                [(f, 0) for f in [(0,1,2,3),(4,7,6,5),(0,4,5,1),
                                  (1,5,6,2),(2,6,7,3),(3,7,4,0)]])
    if tris > budget:
        evaluated.to_mesh_clear()
    bpy.data.objects.remove(temporary, do_unlink=True)
    return data

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT.parent/'FullDroneAssemblySura.glb'))
bpy.context.view_layer.update()
parts = [o for o in bpy.context.scene.objects if o.type=='MESH']
cache = {}
vertices, polygons, materials = [], [], []
for obj in parts:
    transform = obj.matrix_world.copy()
    size = max(obj.dimensions)
    # Board components smaller than a centimetre are sub-pixel on the street.
    if size < .016: continue
    if obj.data not in cache:
        cache[obj.data] = (*compact(obj, triangle_limit(obj, size)),obj)
    xyz, faces, master = cache[obj.data]
    base = len(vertices)
    vertices.extend(transform @ v for v in xyz)
    reverse = transform.to_3x3().determinant() < 0
    palette = [list(FINISHES).index(surface(master, s.name)) for s in master.material_slots]
    for face, slot in faces:
        polygons.append([base+i for i in (face[::-1] if reverse else face)])
        materials.append(palette[slot] if palette else 0)
print('CAD component types retained:',len(cache))
lo = Vector(min(v[i] for v in vertices) for i in range(3))
hi = Vector(max(v[i] for v in vertices) for i in range(3))
scale = 3.1/max(hi-lo)
offset = (lo+hi)*.5
offset.z = lo.z

# Discard original datablocks. Save a small editable, standalone Blender source.
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
mesh = bpy.data.meshes.new('Carbon airframe')
mesh.from_pydata([(v-offset)*scale for v in vertices], [], polygons)
for name,(color,metal,rough) in FINISHES.items():
    mat = bpy.data.materials.new(name)
    mat.diffuse_color=(*color,1)
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*color,1)
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=rough
    mesh.materials.append(mat)
for p,slot in zip(mesh.polygons,materials):
    p.material_index = slot
    p.use_smooth = True
mesh.validate()
mesh.set_sharp_from_angle(angle=math.radians(39))
mesh.update()
drone=bpy.data.objects.new('David_Sura_Payload_Drone', mesh)
bpy.context.scene.collection.objects.link(drone)
bpy.context.view_layer.objects.active=drone
drone.select_set(True)
(HERE/'source').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'source'/'drone-display.blend'))
bpy.ops.export_scene.gltf(filepath=str(ROOT/'public'/'models'/'drone.glb'),export_format='GLB',
                          use_selection=True, export_yup=True)
print('Drone triangles:', sum(len(p.vertices)-2 for p in mesh.polygons))
