"""Optimize David's existing CAD assembly for the Aerial Commons display."""
import bpy
from pathlib import Path
from mathutils import Vector, Matrix

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT.parent/'FullDroneAssemblySura.glb'))
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
transforms={obj:obj.matrix_world.copy() for obj in meshes}
for obj in meshes:
    # CAD exports share mesh datablocks across repeated motor/fastener instances.
    obj.data=obj.data.copy()
    obj.data.transform(transforms[obj])
    obj.parent=None
    obj.matrix_world=Matrix.Identity(4)
# Bake original transforms, then consolidate the rigid assembly.
bpy.ops.object.select_all(action='DESELECT')
for obj in meshes: obj.select_set(True)
bpy.context.view_layer.objects.active=meshes[0]
bpy.ops.object.join()
obj=bpy.context.object
# Consolidate CAD material slots by surface appearance before export.
colors={}
old_to_new={}
for i,slot in enumerate(obj.material_slots):
    mat=slot.material
    rgba=mat.diffuse_color[:] if mat else (.5,.5,.5,1)
    if mat and mat.use_nodes:
        bsdf=next((n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if bsdf: rgba=bsdf.inputs['Base Color'].default_value[:]
    key=tuple(round(v*4)/4 for v in rgba[:3])
    if key not in colors:
        m=bpy.data.materials.new('CAD surface '+str(len(colors)))
        m.diffuse_color=(*key,1);m.use_nodes=True
        bsdf=m.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value=(*key,1)
        bsdf.inputs['Metallic'].default_value=.35
        bsdf.inputs['Roughness'].default_value=.5
        colors[key]=m
    old_to_new[i]=list(colors).index(key)
indices=[old_to_new.get(p.material_index,0) for p in obj.data.polygons]
obj.data.materials.clear()
for mat in colors.values(): obj.data.materials.append(mat)
for poly,index in zip(obj.data.polygons,indices):poly.material_index=index
triangles=sum(len(p.vertices)-2 for p in obj.data.polygons)
if triangles>28000:
    dec=obj.modifiers.new('Bounded web mesh','DECIMATE');dec.ratio=28000/triangles
    bpy.ops.object.modifier_apply(modifier=dec.name)
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
points=[obj.matrix_world@Vector(p) for p in obj.bound_box]
low=Vector([min(v[i] for v in points) for i in range(3)])
high=Vector([max(v[i] for v in points) for i in range(3)])
span=high-low
print('CAD original Blender bounds:',tuple(span))
scale=3.1/max(span.x,span.y,span.z)
for vertex in obj.data.vertices:
    vertex.co.x=(vertex.co.x-(low.x+high.x)/2)*scale
    vertex.co.y=(vertex.co.y-(low.y+high.y)/2)*scale
    vertex.co.z=(vertex.co.z-low.z)*scale
obj.name='David_Sura_Payload_Drone'
# Mesh materials retain the original CAD colors.
for poly in obj.data.polygons: poly.use_smooth=True
bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'source'/'drone-display.blend'))
bpy.ops.export_scene.gltf(filepath=str(ROOT/'public'/'models'/'drone.glb'),export_format='GLB',use_selection=True,export_yup=True)
print('Drone triangles:',sum(len(p.vertices)-2 for p in obj.data.polygons))
