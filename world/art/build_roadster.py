"""Original Roadster study for Dasura 2047. Run with Blender -b -P art/build_roadster.py.
The in-game wheelbase and surfaces are estimates for play. No imported CAD,
photographs, manufacturer meshes or online dependencies. Metres, Z up, -Y nose.
"""
import bpy, math, sys
from math import sin,cos,pi,sqrt,exp
from mathutils import Vector
from pathlib import Path

root=Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
materials={}
def finish(name,color,metal,rough,glow=0):
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
    node=m.node_tree.nodes.get('Principled BSDF')
    for key,value in [('Base Color',(*color,1)),('Metallic',metal),('Roughness',rough),
                      ('Emission Color',(*color,1)),('Emission Strength',glow)]:
        node.inputs[key].default_value=value
    materials[name]=m
    return name
red=finish('Velocity enamel',(.57,.008,.012),.48,.226)
black=finish('Carbon trim',(.012,.015,.02),.33,.31)
glass=finish('Solar glazing',(.013,.026,.036),.63,.155)
al=finish('Machined alloy',(.43,.46,.49),.88,.235)
lamp=finish('Running lights',(.74,.904,1),.04,.18,2.75)
brake=finish('Tail ribbon',(.92,.004,.001),.12,.21,1.85)
chrome=finish('Retroreflective pearl',(.74,.795,.82),.23,.31,.42)
rubber=finish('Performance rubber',(.014,.015,.019),.035,.82)
gun=finish('Smoked titanium',(.082,.096,.115),.77,.347)
class Part:
    def __init__(self,name):
        self.name=name
        self.verts=[];self.faces=[];self.mats=[];self.smooth=[]
    def add(self,vs,fs,mat,smooth=False,reverse=False):
        offset=len(self.verts)
        self.verts.extend(vs)
        for f in fs:
            self.faces.append(tuple(offset+j for j in (reversed(f) if reverse else f)))
            self.mats.append(mat)
            self.smooth.append(smooth)
    def make(self):
        data=bpy.data.meshes.new(self.name)
        data.from_pydata(self.verts,[],self.faces);data.update()
        obj=bpy.data.objects.new(self.name,data)
        bpy.context.collection.objects.link(obj)
        palette=list(dict.fromkeys(self.mats))
        for name in palette:data.materials.append(materials[name])
        for face,name,smooth in zip(data.polygons,self.mats,self.smooth):
            face.material_index=palette.index(name);face.use_smooth=smooth
        return obj

body=Part('Coachwork')
# Sections control the waterline, shoulder and top of the swept glasshouse.
stations=[
 (-2.265,.738,.508,.495,.400),(-2.215,.823,.562,.556,.458),
 (-2.10,.901,.600,.648,.556),(-1.94,.942,.643,.721,.64),
 (-1.71,.97,.695,.795,.708),(-1.42,.985,.748,.84,.745),
 (-1.13,.969,.787,.85,.756),(-.98,.952,.82,.843,.766),
 (-.82,.94,.876,.83,.771),(-.55,.929,1.014,.83,.762),
 (-.22,.916,1.157,.832,.748),(.03,.91,1.224,.837,.748),
 (.34,.927,1.25,.847,.765),(.63,.951,1.247,.865,.793),
 (.89,.98,1.22,.899,.82),(1.11,.996,1.179,.932,.846),
 (1.405,1.009,1.108,.965,.868),(1.655,1.003,1.029,.963,.869),
 (1.92,.974,.96,.94,.845),(2.075,.942,.938,.932,.831),
 (2.19,.914,.939,.923,.817),(2.256,.884,.899,.88,.799),
 (2.275,.869,.847,.839,.799)]
def section(y):
    j=max(0,min(len(stations)-2,sum(1 for row in stations if row[0]<=y)-1))
    a,b=stations[j],stations[j+1]
    p,q=stations[max(0,j-1)],stations[min(j+2,len(stations)-1)]
    length=b[0]-a[0];u=(y-a[0])/length;v=1-u
    def cubic(k):
        m=length*(b[k]-p[k])/(b[0]-p[0])
        n=length*(q[k]-a[k])/(q[0]-a[0])
        return a[k]+(b[k]-a[k])*u*u*(1+2*v)+v*u*(v*m-u*n)
    return [cubic(k) for k in (1,2,3,4)]
def clamp(a):return min(1,max(0,a))
def mix(x,y,t):return x+(y-x)*t
axles=(-1.36,1.4)
def profile(y):
    w,h,r,b=section(y)
    gap=min(abs(y-i) for i in axles)
    arch=.401
    bottom=.163 if gap>arch else .355+sqrt(max(0,arch*arch-gap*gap))
    roof=clamp((y+.99)/.96)*clamp((1.98-y)/1.12)
    edge=max(0,h-r)
    sw=mix(.755,.649,roof)
    crown=h-min(.063*roof+.015,.015+edge*.22)
    side=max(r-.046,bottom+.043)
    tuck=.052*clamp((gap-.409)/.42)
    # The sill sweeps in between the axles. The outer fender rolls over
    # a punched arch, with an uninterrupted shoulder highlight.
    return [(0,h),(.22*w,h-.003),(.43*w,mix(h,crown,.25)),
      (.57*w,mix(h,crown,.60)),(sw*w,crown),((sw+.031)*w,crown-.008*roof),
      (mix(sw,.881,.44)*w,mix(crown,r,.29)),(mix(sw,.881,.83)*w,mix(crown,r,.79)),
      (.881*w,r),(.918*w,r-.005),(.962*w,mix(r,side,.42)),(.992*w,side),
      (w,mix(side,bottom,.19)),(w-.003-tuck*.22,mix(side,bottom,.36)),
      (w-.007-tuck,mix(side,bottom,.75)),(w-.009-tuck*.58,mix(side,bottom,.9)),
      (w-.029-tuck*.55,bottom),(w-.096-tuck*.55,bottom+.001)]
def sweep(x,y):
    return y+.178*x*x*clamp((-y-1.805)/.46)-.168*x*x*clamp((y-1.827)/.448)
def sample(y,c,s=1,bias=0,lift=0):
    row=profile(y);j=min(int(c),len(row)-2);t=c-j
    x,h=(mix(row[j][k],row[j+1][k],t) for k in (0,1))
    return (s*(x+bias),sweep(x,y),h+lift)

divisions={round(row[0],6) for row in stations}
divisions.update([-.91,-.85,-.72,-.4,-.09,.18,.49,.795,1.28,1.53,1.785,1.99,2.231])
for axle in axles:
    divisions.update(round(axle+.401*cos(j*pi/16),6) for j in range(17))
    for side in [-1,1]:divisions.add(round(axle+side*.412,6))
ys=sorted(divisions)
for s in [-1,1]:
    vs=[sample(y,j,s) for y in ys for j in range(18)]
    offset=len(body.verts);body.verts.extend(vs)
    for row,(a,b) in enumerate(zip(ys,ys[1:])):
        y=(a+b)/2
        for j in range(17):
            idx=offset+18*row+j
            f=(idx,idx+1,idx+19,idx+18)
            body.faces.append(f if s>0 else tuple(reversed(f)))
            windscreen=j<4 and -.98<y<1.92
            quarter=5<=j<8 and -.82<y<1.405
            body.mats.append(black if j==16 else glass if windscreen or quarter else red)
            body.smooth.append(j!=16)

def pipe(part,path,r,mat,sides=5):
    points=list(map(Vector,path));vs=[];fs=[];u=None
    for i,p in enumerate(points):
        tangent=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        if u is None:u=Vector((0,0,1)) if abs(tangent.z)<.89 else Vector((0,1,0))
        v=tangent.cross(u).normalized();u=v.cross(tangent).normalized()
        vs.extend([p+r*(u*cos(2*pi*j/sides)+v*sin(2*pi*j/sides)) for j in range(sides)])
        if i:
            k=(i-1)*sides
            fs.extend((k+j,k+(j+1)%sides,k+(j+1)%sides+sides,k+j+sides) for j in range(sides))
    part.add(vs,fs,mat,True)

def box(part,p,size,mat,rot=0):
    vs=[]
    for a,b,c in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]:
        u=b*size[1]/2;v=c*size[2]/2
        vs.append((p[0]+a*size[0]/2,p[1]+u*cos(rot)-v*sin(rot),p[2]+u*sin(rot)+v*cos(rot)))
    part.add(vs,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat)
def patch(part,rows,mat,reverse=False):
    m=len(rows[0])
    faces=[(i,i+1,i+1+m,i+m)for k in range(len(rows)-1)for j in range(m-1)for i in [k*m+j]]
    part.add([p for row in rows for p in row],faces,mat,True,reverse)
def panel(part,outline,mat):
    part.add(outline,[tuple(range(len(outline))),tuple(reversed(range(len(outline))))],mat)

# Fascias follow the sweep of the hood and tail. Lower diffuser blades
# taper in plan, the front apron rolls back under the fenders.
for front in [False,True]:
    y=ys[0] if front else ys[-1]
    d=-1 if front else 1
    for s in [-1,1]:
        side=[sample(y,j,s) for j in range(17)]
        rows=[side[:10]]
        for j in range(10,17):
            xx,yy,zz=side[j]
            rows.append([(xx*col/9,sweep(xx*col/9,y),zz) for col in range(10)])
        patch(body,rows,red,reverse=d*s<0)
    width=section(y)[0]
    def point(x,z,k=.01):return (x,sweep(x,y)+d*k,z)
    def cover(levels,mat):
        patch(body,[[point(x*w/12,z,k)for x in range(-12,13)] for w,z,k in levels],mat,reverse=front)
    if front:
        cover([(.44,.304,.008),(.56,.216,.014),(.61,.144,.008)],black)
        cover([(.68,.175,.022),(.79,.131,.051),(.77,.107,-.025)],black)
        for s in [-1,1]:
            panel(body,[point(.536*s,.314),point(.721*s,.404),point(.702*s,.203),point(.631*s,.188)],black)
            for j in range(4):
                pipe(body,[point(.627*s,.23+.021*j,.019),point(.707*s,.247+.021*j,.019)],.0042,gun,4)
        for s in [-1,1]:
            pipe(body,[point(x*s,.444-.005*(x/.041)**2,.012)for x in [0,.023,.041]],.004,al)
        panel(body,[point(-.013,.436),point(0,.385),point(.013,.436)],al)
    else:
        # Roll the bumper under the plate and leave a painted cheek on
        # either side. Each undertray section fits inside the sill ends.
        cover([(.293,.516,.005),(.335,.501,.012),(.41,.388,.015),
               (.56,.304,.014),(.692,.269,.016),(.729,.178,.009)],black)
        cover([(.732,.201,.011),(.761,.17,.021),(.785,.153,.015),
               (.773,.139,-.007),(.712,.138,-.218)],black)
        cover([(.742,.18,.022),(.761,.17,.025),(.766,.164,.022)],gun)
        cover([(.862,.811,.008),(.812,.763,.009),(.629,.693,.009),(.43,.675,.009)],glass)
        cover([(.792,.88,.005),(.846,.844,.014),(.834,.831,.017)],black)
        for s in [-1,1]:
            path=[point(s*x,z,.013)for x,z in [(.29,.785),(.50,.789),(.683,.801),(.806,.801),(.844,.785),(.81,.738),(.679,.73)]]
            pipe(body,path,.014,brake,6)
            pipe(body,[point(.39*s,.753,.013),point(.771*s,.768,.013)],.0059,brake)
            # A narrow corner recess, inset red marker and swept bumper seam.
            for material,radius,offset in [(black,.017,.008),(brake,.007,.021)]:
                pipe(body,[point(x*s,z,offset) for x,z in [
                    (.602,.36),(.69,.367),(.77,.377),(.788,.389)]],radius,material,6)
            pipe(body,[point(x*s,z,.013) for x,z in [(.255,.523),(.314,.519),
                (.346,.498),(.399,.418),(.447,.374),(.581,.307),(.697,.28)]],.0058,gun)
            # Rounded, finite-thickness vanes show up edge-on in chase view.
            for j,x in enumerate([.235,.432,.615]):
                a=.288-.018*j
                vs=[point(s*(x+dx),z,k) for dx in (-.009,.009)
                    for z,k in [(.138,-.20),(.115,-.018),(.132,.037),(.178,.041),(a,.014),(a,-.01)]]
                fs=[tuple(reversed(range(6))),tuple(range(6,12))]
                fs.extend((k,(k+1)%6,(k+1)%6+6,k+6) for k in range(6))
                body.add(vs,fs,gun,reverse=s<0)
        pipe(body,[point(x,.786-.006*(x/.053)**2,.025)for x in [-.06,-.04,0,.04,.06]],.0045,chrome)
        panel(body,[point(-.017,.775,.027),point(0,.704,.027),point(.017,.775,.027)],chrome)
        # Stylised Illinois registration, vector lettering.
        box(body,(0,2.299,.39),(.429,.028,.157),gun)
        box(body,(0,2.315,.39),(.406,.005,.14),black)
        for i,ch in enumerate(['111001111100111','111101101101111','101101111001001','111001010010010']):
            for j,c in enumerate(ch):
                if c=='1':box(body,((1.5-i)*.071-(j%3-1)*.017,2.32,.384+(2-j//3)*.019),(.0175,.007,.0196),chrome)
        for s in [-1,1]:
            box(body,(s*.164,2.32,.389),(.009,.007,.071),brake)
            for h in [.331,.449]:
                box(body,(s*.157,2.32,h),(.015,.007,.011),al)
        # Short chrome brow over the recessed registration and twin lamp diffusers.
        box(body,(0,2.307,.478),(.47,.046,.012),gun)
        for s in [-1,1]:box(body,(s*.098,2.322,.469),(.05,.012,.007),chrome)
box(body,(0,0,.162),(1.44,4.186,.061),black)

for s in [-1,1]:
    # Swept headlamp housings sit on the fenders. The top LED follows the
    # lens contour and the signed panel count runs outboard on either side.
    track=[(-2.217,3.08,4.75),(-2.164,3.77,6.69),(-2.10,4.15,8.3),(-2.021,5.53,8.96),(-1.94,7.82,9.07),(-1.86,9.18,9.41)]
    patch(body,[[sample(l,mix(a,b,j/4),s,.004,.008) for j in range(5)]for l,a,b in track],black,s<0)
    pipe(body,[sample(l,a,s,.003,.014)for l,a,b in track],.0108,lamp,6)
    pipe(body,[sample(l,b,s,.004,.012)for l,a,b in track[:-1]],.0056,lamp)
    for j in range(3):
        pipe(body,[sample(l,mix(a,b,.28+.22*j),s,.003,.016)for l,a,b in track[1:4]],.006,lamp)
    # Hood/fascia split, shut lines, tumbling roof, rocker and window seals.
    pipe(body,[sample(y,3.1,s,lift=.002) for y in ys if -2.217<y<=-.98],.0037,black,4)
    pipe(body,[sample(y,5,s,lift=.004) for y in ys if -.82<=y<=1.406],.007,black)
    pipe(body,[sample(y,8,s,.004,.004) for y in ys if -.82<=y<=1.406],.008,black)
    for y in [-.98,-.22,.63,1.92]:
        pipe(body,[sample(y,j,s,lift=.004) for j in range(5)],.006,black)
    pipe(body,[sample(.61+.041*(j-5),j,s,.006,.004) for j in range(5,9)],.022,black)
    pipe(body,[sample(-.796+.017*(j-8),j,s,.004,.003) for j in range(8,17)],.0043,black,4)
    pipe(body,[sample(.905-.012*(j-8),j,s,.003,.002) for j in range(8,17)],.0043,black,4)
    pipe(body,[sample(y,14.85,s,.005) for y in ys if -.72<=y<=.89],.0037,black,4)
    pipe(body,[sample(y,12.33,s,.005) for y in [.511,.58,.644,.689]],.0101,al,5)
    patch(body,[[sample(y,15.3,s,.008),sample(y,16,s,.038),sample(y,16,s,.035,-.04)]for y in ys if -.95<=y<=.98],black,s>0)
    for a in axles:
        path=[sample(y,16,s,.003) for y in ys if abs(a-y)<=.40101]
        pipe(body,path,.0094,red,5)
        patch(body,[[p,(p[0]-.255*s,p[1],p[2]-.04)] for p in path],rubber,s<0)
    # Small aero stalk with black undersurface and a polished lens.
    pipe(body,[(s*.821,-.736,.822),(s*.977,-.712,.862),(s*1.027,-.717,.898)],.023,black,6)
    shell=[(s*(1.036+.108*cos(j*pi/6)),-.705,.915+.044*sin(j*pi/6)) for j in range(13)]
    patch(body,[[(s*1.033,-.826,.915)]*13,shell,[(x,-.674,z)for x,y,z in shell]],red,s<0)
    panel(body,[(x,-.672,z)for x,y,z in shell[:-1]],glass)
    pipe(body,[(s*.963,-.764,.927),(s*1.04,-.78,.926),(s*1.112,-.75,.917)],.006,lamp)

coach=body.make()
# A single local wheel mesh is referenced four times in the GLB. Give it a
# rounded sidewall, mould lines, turned barrel, ventilated rotor and split spokes.
wheel=Part('Turbine')
def revolve(profile,mat,n=32,smooth=True):
    rows=[[(x,r*cos(i*2*pi/n),r*sin(i*2*pi/n))for i in range(n+1)]for x,r in profile]
    patch(wheel,rows,mat)
revolve([(-.146,.267),(-.149,.309),(-.129,.347),(-.099,.356),(.1,.356),(.127,.346),(.146,.306),(.143,.267)],rubber)
for u in [-.059,.014,.069]:
    revolve([(u-.005,.3561),(u,.357),(u+.005,.3561)],black)
revolve([(.139,.271),(.149,.28),(.15,.271),(.143,.258),(.1,.255),(-.115,.255)],gun)
revolve([(.143,.279),(.151,.277),(.15,.269)],al)
revolve([(0,.001),(.001,.223),(.038,.225),(.04,.058),(.107,.052),(.132,.039),(.133,0)],gun,24)
revolve([(.038,.217),(.041,.214),(.041,.18)],al,28)
revolve([(.127,.05),(.146,.045),(.146,.032),(.149,.018),(.149,0)],al,16)
for i in range(10):
    a=i*pi*.2
    def xyz(x,r,w):
        return (x,r*cos(a)-w*sin(a),r*sin(a)+w*cos(a))
    for sign in [-1,1]:
        pattern=[(.127,.039,-.017),(.128,.039,.002),(.149,.17,.014*sign+.02),(.146,.269,.055*sign+.01),
                 (.147,.269,.055*sign-.009),(.143,.175,.014*sign-.001)]
        coords=[xyz(x+xoff,r,w)for xoff in [0,-.027]for x,r,w in pattern]
        wheel.add(coords,[list(reversed(range(6)))]+[(j,(j+1)%6,(j+1)%6+6,j+6) for j in range(6)],gun)
        pipe(wheel,[xyz(x+.002,r,w)for x,r,w in pattern[1:4]],.0033,al,4)
    for j in range(2):
        box(wheel,xyz(.043,.198,(j-.5)*.055),(.005,.008,.01),black)
rim=wheel.make()
for i,(a,s) in enumerate([(a,s)for a in axles for s in [-1,1]]):
    obj=rim if i==0 else bpy.data.objects.new('Wheel',rim.data)
    if i:bpy.context.collection.objects.link(obj)
    obj.name=('Front' if a<0 else 'Rear')+('Left' if s<0 else 'Right')
    obj.location=(s*(.821 if a<0 else .842),a,.357)
    if s<0:obj.rotation_euler.z=pi
    caliper=Part('Caliper'+str(i))
    box(caliper,(obj.location.x+s*.064,a+(.172 if a<0 else -.172),.38),(.084,.091,.232),red)
    caliper.make()

dest=root/'public/models/roadster.glb'
(root/'art/source').mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art/source/roadster.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_yup=True,
                         export_animations=False,export_cameras=False,export_lights=False)
print('Roadster GLB',dest.stat().st_size,'bytes')
if '--preview' in sys.argv:
    scene=bpy.context.scene
    scene.world=bpy.data.worlds.new('Studio');scene.world.color=(.32,.36,.41)
    def studio_light(loc,width,depth,energy):
        bpy.ops.object.light_add(type='AREA',location=loc)
        lamp=bpy.context.object
        lamp.data.shape='RECTANGLE';lamp.data.size=width;lamp.data.size_y=depth;lamp.data.energy=energy
        lamp.rotation_euler=(Vector((0,0,.5))-lamp.location).to_track_quat('-Z','Y').to_euler()
    studio_light((1,-2,7),6,1.3,700)
    studio_light((-5,1,3),4,2,430)
    studio_light((3,4,4),4,.6,550)
    mat=finish('Stand',(.109,.125,.136),.01,.56)
    floor=Part('Floor');box(floor,(0,0,-.12),(80,80,.24),mat);floor.make()
    bpy.ops.object.camera_add()
    camera=bpy.context.object;scene.camera=camera;camera.data.lens=57
    scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=True
    scene.render.resolution_x=918;scene.render.resolution_y=550;scene.render.resolution_percentage=100
    for name,xyz in [('face',(5.3,-6.49,2.74)),('tail',(-4.05,6.4,2.11)),('side',(-8.7,0,1.12))]:
        camera.location=xyz;camera.rotation_euler=(Vector((0,0,.58))-camera.location).to_track_quat('-Z','Y').to_euler()
        scene.render.filepath='/tmp/dasura-roadster-'+name+'.png';bpy.ops.render.render(write_still=True)
