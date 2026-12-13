"""Original Chicago-inspired building kit for Dasura 2047.
Run: blender --background --python-exit-code 1 --python art/build_architecture.py
Near/far prototypes fit [-.5,.5] X/Z, [0,1] Y after glTF export.
One original 512x512 atlas carries masonry grain, glazing, roughness and warm rooms.
"""
import bpy, math, random
import numpy as np
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'public/models'; SOURCE=ROOT/'art/source'
OUT.mkdir(parents=True,exist_ok=True); SOURCE.mkdir(parents=True,exist_ok=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
rng=np.random.default_rng(2047); W,H=512,512
base=np.ones((H,W,4),dtype=np.float32); orm=base.copy(); normal=base.copy(); emission=base.copy()
normal[:,:,:3]=[.5,.5,1]; emission[:,:,:3]=0
swatches=[(.66,.62,.52),(.33,.16,.10),(.21,.27,.28),(.12,.14,.14),(.08,.17,.21),(.16,.26,.29),(.62,.46,.25),(.27,.28,.25)]
for tile,color in enumerate(swatches):
 x=(tile%4)*128;y=(tile//4)*128; yy,xx=np.mgrid[0:128,0:128]
 grain=rng.normal(0,.018,(128,128)); shade=np.ones((128,128))
 if tile==0: shade-=((yy%32)<1)*.07;shade-=((xx+(yy//32%2)*32)%64<1)*.055
 if tile==1:
  mortar=((yy%16)<2)|((xx+(yy//16%2)*16)%32<2)
  shade=np.where(mortar,.57,1+grain*2)
 if tile in [4,5]:
  # Interior blinds and a darker ceiling give each pane room depth behind reflections.
  shade=.64+.20*(yy/127)+.07*np.sin(xx*.013)+grain*.22
  shade*=np.where((yy>93)&(xx>18)&(xx<108),.72,1)
  shade*=np.where((xx>78)&(xx<84)&(yy<83),.52,1)
  # A sloping reveal catches reflected sky. Blinds occupy different heights
  # in the two room swatches, leaving a clear glazed area below.
  blind=(yy>(77 if tile==4 else 96))&(xx>8)&(xx<120)
  shade=np.where(blind,.73+.18*np.cos(yy*1.26),shade)
  shade*=np.where(xx<8+(127-yy)*.06,.68,1)
 if tile==6:
  # Occupied upper rooms: recessed soffit, a lit rear wall, curtain and furniture
  # silhouettes. Keep the same atlas tile on near buildings and the same UVs.
  u=xx/127;v=yy/127
  back=(u>.16)&(u<.87)&(v>.16)&(v<.81)
  shade=np.where(back,.91,.46+.10*v)
  shade=np.where((v>.81)&(u>.13)&(u<.89),.61,shade)
  shade=np.where((v>.91)&(u>.28)&(u<.70),1.35,shade)
  shade=np.where((u>.70)&(u<.93),.49+.11*np.cos(xx*.61),shade)
  desk=(u>.18)&(u<.68)&(v>.25)&(v<.31)
  chair=((u-.46)**2/.005+(v-.28)**2/.012)<1
  monitor=(u>.24)&(u<.38)&(v>.32)&(v<.45)
  shade=np.where(desk|chair|monitor,.18,shade)
  shade*=np.where((xx<6)|(xx>121)|(yy<5),.38,1)
 base[y:y+128,x:x+128,:3]=np.clip(np.array(color)[None,None,:]*shade[:,:,None]+grain[:,:,None],0,1)
 rough=.88 if tile in [0,1,7] else .16 if tile in [4,5,6] else .43
 orm[y:y+128,x:x+128,:3]=[1,rough,.72 if tile in [4,5] else .5 if tile in [2,3] else 0]
 if tile in [0,1,7]:
  gy,gx=np.gradient(shade+grain*.6);normal[y:y+128,x:x+128,0]=np.clip(.5-gx*.9,0,1);normal[y:y+128,x:x+128,1]=np.clip(.5-gy*.9,0,1)
 if tile in [4,5,6]:
  normal[y:y+128,x:x+128,0]=.5+.008*np.sin(xx/127*math.tau)
  normal[y:y+128,x:x+128,1]=.5+.005*np.sin(yy/127*math.tau)
 if tile==6: emission[y:y+128,x:x+128,:3]=np.array([.65,.42,.18])[None,None,:]*shade[:,:,None]
# Far facades bake the repeated window/masonry pattern into three atlas regions.
# At distance this replaces hundreds of panes with four quads per building.
for tile,kind in [(8,'Limestone'),(9,'Brick'),(10,'Glass')]:
 x=(tile%4)*128;y=(tile//4)*128;yy,xx=np.mgrid[0:128,0:128]
 cols=8 if kind=='Glass' else 6;rows=18 if kind=='Glass' else 9 if kind=='Brick' else 12
 col=(xx*cols/128).astype(int);row=(yy*rows/128).astype(int);u=(xx*cols/128)%1;v=(yy*rows/128)%1
 pane=(u>(.045 if kind=='Glass' else .09))&(u<( .955 if kind=='Glass' else .91))&(v>(.07 if kind=='Glass' else .15))&(v<(.93 if kind=='Glass' else .85))
 lit=pane&(((row*13+col*7)%11==0)|((row*13+col*7)%11==3))
 wall=np.array(swatches[2 if kind=='Glass' else 1 if kind=='Brick' else 0]);window=np.array(swatches[4]);warm=np.array(swatches[6])
 pixels=np.broadcast_to(wall,(128,128,3)).copy();pixels[pane]=window;pixels[lit]=warm
 pixels+=rng.normal(0,.009,(128,128,1));base[y:y+128,x:x+128,:3]=np.clip(pixels,0,1)
 orm[y:y+128,x:x+128,0]=1;orm[y:y+128,x:x+128,1]=np.where(pane,.26,.82);orm[y:y+128,x:x+128,2]=np.where(pane,.4,0)
 emission[y:y+128,x:x+128,:3]=np.where(lit[:,:,None],np.array([.65,.42,.18]),0)
# Original storefront interior atlas: perspective ceiling, display shelving and
# light fixtures behind the glass. Neon swatches share the same two materials.
for tile in [11,12]:
 x=(tile%4)*128;y=(tile//4)*128;yy,xx=np.mgrid[0:128,0:128]
 u=xx/127;v=yy/127;warm=tile==11
 pixels=np.zeros((128,128,3));pixels[:]=(.10,.12,.13)
 room=(u>.12)&(u<.88)&(v>.15)&(v<.82)
 pixels[room]=(.28,.23,.17) if warm else (.13,.23,.27)
 ceiling=(v>.72)&(u>.12+(v-.72)*.55)&(u<.88-(v-.72)*.55)
 pixels[ceiling]=(.38,.34,.27) if warm else (.25,.35,.38)
 shelf=(v>.22)&(v<.53)&(u>.18)&(u<.82)
 pixels[shelf]=(.11,.095,.08)
 for row in [.28,.43]:
  bar=(np.abs(v-row)<.012)&(u>.18)&(u<.82);pixels[bar]=(.45,.37,.24)
 for col in [.24,.36,.48,.60,.72]:
  obj=(np.abs(u-col)<.027)&(v>.30)&(v<.43);pixels[obj]=(.25+col*.3,.32,.22+col*.1)
 fixture=(np.abs(v-.77)<.014)&(u>.29)&(u<.71)
 pixels[fixture]=(.95,.80,.52) if warm else (.42,.86,.95)
 base[y:y+128,x:x+128,:3]=pixels
 orm[y:y+128,x:x+128,:3]=[1,.19,.52]
 emission[y:y+128,x:x+128,:3]=pixels*(.9 if warm else 1.2)
for tile,color in [(13,(.035,.72,1)),(14,(1,.035,.29)),(15,(1,.52,.12))]:
 x=(tile%4)*128;y=(tile//4)*128;base[y:y+128,x:x+128,:3]=color
 orm[y:y+128,x:x+128,:3]=[1,.25,.2];emission[y:y+128,x:x+128,:3]=color
def image(name,pixels,noncolor=False):
 im=bpy.data.images.new(name,width=W,height=H,alpha=True); im.colorspace_settings.name='Non-Color' if noncolor else 'sRGB'; im.pixels.foreach_set(pixels.ravel()); im.update(); im.pack(); return im
images=[image('Chicago masonry and glazing',base),image('Surface roughness and metal',orm,True),image('Masonry normal',normal,True),image('Interior window lights',emission)]
def material(name,glass=False):
 m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree.nodes;l=m.node_tree.links;p=n.get('Principled BSDF')
 for index,im in enumerate(images):
  tex=n.new('ShaderNodeTexImage');tex.image=im;tex.interpolation='Linear'
  if index==0:l.new(tex.outputs['Color'],p.inputs['Base Color'])
  elif index==1:
   sep=n.new('ShaderNodeSeparateColor');l.new(tex.outputs['Color'],sep.inputs['Color']);l.new(sep.outputs['Green'],p.inputs['Roughness']);l.new(sep.outputs['Blue'],p.inputs['Metallic'])
  elif index==2:
   nm=n.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.42;l.new(tex.outputs['Color'],nm.inputs['Color']);l.new(nm.outputs['Normal'],p.inputs['Normal'])
  elif index==3 and glass:l.new(tex.outputs['Color'],p.inputs['Emission Color']);p.inputs['Emission Strength'].default_value=.08
 p.inputs['IOR'].default_value=1.46
 return m
structure=material('Chicago masonry • brushed frames');glazing=material('Chicago glazing • warm rooms',True)
class Kit:
 def __init__(self,name,dim):self.name=name;self.dim=dim;self.v=[];self.f=[];self.uv=[];self.m=[]
 def face(self,vertices,tile,glass=False):
  start=len(self.v);self.v.extend(vertices);self.f.append(tuple(range(start,start+len(vertices))))
  x=tile%4;y=tile//4;self.uv.append([((x+.025+u*.95)/4,(y+.025+v*.95)/4) for u,v in [(0,0),(1,0),(1,1),(0,1)][:len(vertices)]]);self.m.append(int(glass))
 def box(self,loc,size,tile,bevel=0):
  x,y,z=loc;a,b,c=[v/2 for v in size]
  if bevel:
   q=min(bevel,a*.45,b*.45,c*.45);dims=[a,b,c];center=Vector((x,y,z))
   def chamferface(points):
    vs=[Vector(p)+center for p in points]
    normal=(vs[1]-vs[0]).cross(vs[2]-vs[0]);mid=sum(vs,Vector())/len(vs)-center
    if normal.dot(mid)<0:vs.reverse()
    self.face([tuple(v) for v in vs],tile)
   for axis in range(3):
    u=(axis+1)%3;v=(axis+2)%3
    for sign in [-1,1]:
     points=[]
     for su,sv in [(-1,-1),(1,-1),(1,1),(-1,1)]:
      p=[0,0,0];p[axis]=sign*dims[axis];p[u]=su*(dims[u]-q);p[v]=sv*(dims[v]-q);points.append(p)
     chamferface(points)
    for su in [-1,1]:
     for sv in [-1,1]:
      points=[]
      for along,near in [(-1,True),(-1,False),(1,False),(1,True)]:
       p=[0,0,0];p[axis]=along*(dims[axis]-q);p[u]=su*(dims[u]-(0 if near else q));p[v]=sv*(dims[v]-(q if near else 0));points.append(p)
      chamferface(points)
   for sx in [-1,1]:
    for sy in [-1,1]:
     for sz in [-1,1]:chamferface([(sx*a,sy*(b-q),sz*(c-q)),(sx*(a-q),sy*b,sz*(c-q)),(sx*(a-q),sy*(b-q),sz*c)])
   return
  v=[(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),(x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
  for f in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:self.face([v[i] for i in f],tile)
 def panel(self,horizontal,z,width,height,depth,side,tile,glass=False):
  # Wall plane facing outward, recessed behind solid piers.
  if side==0:v=[(horizontal-width/2,-depth,z-height/2),(horizontal+width/2,-depth,z-height/2),(horizontal+width/2,-depth,z+height/2),(horizontal-width/2,-depth,z+height/2)]
  elif side==1:v=[(depth,horizontal-width/2,z-height/2),(depth,horizontal+width/2,z-height/2),(depth,horizontal+width/2,z+height/2),(depth,horizontal-width/2,z+height/2)]
  elif side==2:v=[(-horizontal+width/2,depth,z-height/2),(-horizontal-width/2,depth,z-height/2),(-horizontal-width/2,depth,z+height/2),(-horizontal+width/2,depth,z+height/2)]
  else:v=[(-depth,-horizontal+width/2,z-height/2),(-depth,-horizontal-width/2,z-height/2),(-depth,-horizontal-width/2,z+height/2),(-depth,-horizontal+width/2,z+height/2)]
  self.face(v,tile,glass)
 def wallbox(self,horizontal,z,width,height,depth,thick,side,tile,bevel=0):
  if side%2==0:self.box((horizontal,(-1 if side==0 else 1)*depth,z),(width,thick,height),tile,bevel)
  else:self.box(((-1 if side==3 else 1)*depth,horizontal,z),(thick,width,height),tile,bevel)
 def export(self):
  w,d,h=self.dim;verts=[(x/w,y/d,z/h) for x,y,z in self.v]
  data=bpy.data.meshes.new(self.name);data.from_pydata(verts,[],self.f);data.update();data.materials.append(structure);data.materials.append(glazing)
  uv=data.uv_layers.new(name='AtlasUV')
  for i,p in enumerate(data.polygons):
   p.material_index=self.m[i]
   for j,loop in enumerate(p.loop_indices):uv.data[loop].uv=self.uv[i][j]
  obj=bpy.data.objects.new(self.name,data);bpy.context.collection.objects.link(obj)
  obj['nominal_dimensions_m']=list(self.dim);obj['lod']='far' if self.name.endswith('Far') else 'near'
  return obj

def building(kind,far=False):
 modern=kind=='Glass';brick=kind=='Brick';h=72 if modern else 36 if brick else 48; w=d=24
 nominal_h=h;h-=3 if brick else 4 if modern else 6
 kit=Kit(kind+('Far' if far else 'Near'),(w,d,nominal_h));wall=1 if brick else 2 if modern else 0;floors=18 if modern else 9 if brick else 12;step=h/floors;cols=8 if modern else 6;pitch=w/cols
 if far:
  facade_tile=10 if modern else 9 if brick else 8
  for side in range(4):kit.panel(0,h/2,w,h,w/2,side,facade_tile,True)
  kit.box((0,0,h-.15),(w,d,.3),7)
  kit.box((0,0,(h+nominal_h)/2),(w*(.55 if modern else .85 if brick else .5),d*(.65 if modern else .7 if brick else .5),nominal_h-h),3 if modern or brick else 0)
  return kit.export()
 # Internal core lies behind the window openings; trim reaches, never exceeds, footprint.
 kit.box((0,0,(h+4.2)/2),(w-1.2,d-1.2,h-4.2),wall)
 kit.box((0,0,2.1),(w-2.0,d-2.0,4.2),wall)
 for side in range(4):
  for floor in range(floors):
   z=step*(floor+.5)
   if side in [0,2] and z<4.2:continue
   for col in range(cols):
    x=-w/2+pitch*(col+.5); pane=6 if (floor*13+col*7+side*3)%11 in [0,3] else 4+(floor+col+side)%2
    width=pitch-(.16 if modern else .65);height=step-(.45 if modern else 1.05)
    kit.panel(x,z,width,height,w/2-.30,side,pane,True)
    # Chicago windows: a broad picture pane with narrow operable sashes.
    # Model the relief on street-facing lower floors where an orbit reveals it.
    if not modern and side in [0,2] and floor<(6 if brick else 4):
     for direction in [-1,1]:
      kit.panel(x+direction*width*.255,z,.075,height,w/2-.22,side,2)
      kit.panel(x+direction*width*.378,z+.16,width*.244,.075,w/2-.22,side,2)
   if not far and (side not in [0,2] or step*floor>4.2):
    kit.wallbox(0,step*floor+(.25 if modern else .5),w,.50 if modern else 1.0,w/2-.25,.50,side,3 if modern else wall)
    if not modern:kit.wallbox(0,step*floor+.73,w-.12,.13,w/2-.06,.12,side,0)
  if not far:
   for col in range(cols+1):
    x=max(-w/2+.3,min(w/2-.3,-w/2+pitch*col))
    kit.wallbox(x,h/2,.12 if modern else .52,h-.4,w/2-.18,.36,side,2 if modern else wall)
   # Tall stone piers and a two-storey lobby give the street a human scale.
   for x in [-9,-3,3,9]:
    kit.wallbox(x,2.0,.22,3.8,w/2-.09,.18,side,3)
   kit.wallbox(0,.22,w,.44,w/2-.15,.30,side,0 if not modern else 3)
   kit.wallbox(0,4.1,w,.24,w/2-.1,.2,side,0 if not modern else 2)
  else:
   # Broad sill bands retain facade depth with far fewer vertices.
   for floor in range(0,floors,3):kit.wallbox(0,step*floor+.4,w,.6,w/2-.25,.5,side,wall)
 # Recessed display windows, entry doors and projected canopies on street faces.
 # Kept within the collider footprint: lower core retreats behind these openings.
 for side in [0,2]:
  for col in range(4):
   x=-9+col*6
   kit.panel(x,2.0,5.25,3.35,w/2-.48,side,11 if (col+int(brick))%2 else 12,True)
   kit.wallbox(x,3.91,5.7,.34,w/2-.34,.64,side,3,.025)
   kit.wallbox(x,3.35,5.55,.16,w/2-.2,.38,side,2)
   # Transom and a central door stile sit in front of the recessed room plane.
   kit.wallbox(x+.8,1.65,.10,3.25,w/2-.35,.18,side,3)
   kit.wallbox(x+1.55,1.44,.035,.55,w/2-.22,.07,side,2)
   kit.panel(x,3.92,5.25,.095,w/2-.001,side,13 if modern else 14 if brick else 15,True)
  # Slim vertical neon fins and shadow-catching metal entry jambs.
  for x in [-11.72,-6,0,6,11.72]:
   kit.wallbox(x,2,.17,3.9,w/2-.19,.38,side,3)
  kit.panel(-11.35,2.2,.075,3.5,w/2-.001,side,13,True)
  kit.panel(11.35,2.2,.075,3.5,w/2-.001,side,14,True)
 # Architectural light fins add legible skyline accents without point lights.
 for side in [0,2]:
  for x in [-11.3,11.3]:
   kit.panel(x,h*.55,.085,h*.78,w/2-.001,side,13 if modern else 14 if brick else 15,True)
 # Inset roof terraces and service enclosures create three distinct crowns.
 kit.box((0,0,h-.15),(w,d,.3),7)
 if not far:
  for side in range(4):
   kit.wallbox(0,h-.35,w,.65,w/2-.2,.4,side,wall,.04)
  if modern:
   kit.box((0,0,h+1.5),(w*.55,d*.65,3),3,.06)
   for x in [-5.7,-2.8,0,2.8,5.7]:kit.box((x,0,h+3.4),(.10,d*.68,1.1),2)
   for side in range(4):kit.panel(0,h+1.5,13.4,2.7,7.82,side,5,True)
  elif brick:
   kit.box((0,0,h+.35),(w*.98,d*.98,.7),0,.06)
   for x in [-6,6]:
    kit.box((x,0,h+1.8),(5,7,2.4),3,.08)
    for y in [-2,0,2]:kit.box((x,y,h+2.99),(4.7,.14,.02),2)
  else:
   kit.box((0,0,h+1.4),(w*.74,d*.74,2.8),0,.08)
   kit.box((0,0,h+3.5),(w*.45,d*.45,4.2),0,.06)
   kit.box((0,0,h+5.7),(w*.5,d*.5,.6),0,.05)
   for side in range(4):
    for x in [-3.6,-1.8,0,1.8,3.6]:kit.wallbox(x,h+3.4,.32,3.9,5.32,.22,side,2)
 else:
  kit.box((0,0,(h+nominal_h)/2),(w*(.55 if modern else .85 if brick else .5),d*(.65 if modern else .7 if brick else .5),nominal_h-h),3 if modern or brick else 0)
 return kit.export()
def portal(name,height,bottom,top,far=False):
 kit=Kit(name+('Far' if far else 'Near'),(18,12,height))
 # The Pink Line sits on a steel bridge spanning both traffic lanes.
 # Its supports reach beyond this normalized footprint and live in world.ts.
 if name=='PortalRed':
  for x in [-7.5,7.5]:
   for y in [-5.3,5.3]:kit.box((x,y,4),(.8,.8,8),0)
 for low,high in [(8,bottom),(top,height)]:
  mid=(low+high)/2;kit.box((0,0,mid),(17.4,11.4,high-low),0)
  for y in [-5.75,5.75]:
   kit.box((0,y,low+.15),(18,.5,.3),2);kit.box((0,y,high-.15),(18,.5,.3),2)
  # Recessed glazing occupies only the occupied floors, never the train opening.
  floors=max(1,int((high-low)/3.1));step=(high-low)/floors
  for side in range(4):
   span=18 if side%2==0 else 12;dep=6 if side%2==0 else 9;cols=6 if side%2==0 else 4
   for floor in range(floors):
    z=low+step*(floor+.5)
    for col in range(cols):kit.panel(-span/2+(col+.5)*span/cols,z,span/cols-.3,step-.65,dep-.22,side,6 if (floor+col+side)%7==0 else 5,True)
   if not far:
    for col in range(cols+1):kit.wallbox(max(-span/2+.15,min(span/2-.15,-span/2+col*span/cols)),mid,.15,high-low,dep-.12,.24,side,2)
    for floor in range(floors+1):kit.wallbox(0,max(low+.075,min(high-.075,low+floor*step)),span,.15,dep-.12,.24,side,2)
 # Side walls border the full-width passage. No facade/window covers its mouths.
 for y in [-5.65,5.65]:kit.box((0,y,(bottom+top)/2),(18,.7,top-bottom),0)
 return kit.export()
objects=[building(kind,far) for kind in ['Limestone','Brick','Glass'] for far in [False,True]]
objects += [portal(name,h,b,t,far) for name,h,b,t in [('PortalPink',38,18.25,24.65),('PortalRed',46,27.25,33.65)] for far in [False,True]]
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/'architecture.blend'))
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'architecture.glb'),export_format='GLB',use_selection=True,export_yup=True,export_image_format='AUTO',export_extras=True)
for obj in objects:print(obj.name,'triangles',sum(len(p.vertices)-2 for p in obj.data.polygons))
print('GLB bytes',(OUT/'architecture.glb').stat().st_size)
# Standalone Cycles proof render of the real exported shapes/materials.
for obj in objects:obj.hide_render=obj.name.endswith('Far') or obj.name.startswith('Portal')
for obj in objects:
 w,d,h=obj['nominal_dimensions_m'];obj.scale=(w,d,h)
 obj.location.x={'Limestone':-28,'Brick':0,'Glass':28}.get(obj.name.replace('Near','').replace('Far',''),0)
world=bpy.context.scene.world or bpy.data.worlds.new('World');bpy.context.scene.world=world;world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.55,.68,.8,1);world.node_tree.nodes['Background'].inputs[1].default_value=.45
bpy.ops.object.light_add(type='AREA',location=(-40,-45,90));light=bpy.context.object;light.data.energy=22000;light.data.shape='DISK';light.data.size=60
light.rotation_euler=(Vector((0,0,25))-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(100,-160,100));camera=bpy.context.object;camera.rotation_euler=(Vector((0,0,31))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=126;bpy.context.scene.camera=camera
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.render.resolution_x=1000;scene.render.resolution_y=850;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.render.filepath=str(ROOT/'art/previews/architecture.png');Path(scene.render.filepath).parent.mkdir(parents=True,exist_ok=True);bpy.ops.render.render(write_still=True)

# Human-height storefront proofs supplement the distant skyline view.
camera.location=(28,-42,7);camera.rotation_euler=(Vector((28,-10,3.1))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.ortho_scale=29
scene.render.resolution_x=1000;scene.render.resolution_y=650
scene.render.filepath=str(ROOT/'art/previews/storefront-day.png');bpy.ops.render.render(write_still=True)
world.node_tree.nodes['Background'].inputs[0].default_value=(.012,.025,.065,1);world.node_tree.nodes['Background'].inputs[1].default_value=.3;light.data.energy=1500
glazing.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=3.5
scene.render.filepath=str(ROOT/'art/previews/storefront-storm.png');bpy.ops.render.render(write_still=True)
