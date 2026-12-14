import * as THREE from 'three';
import {driveSpawn, RoadsterDrive, stepOut, type CarPose, type DriveInput, type StreetFlow} from './drive.ts';
import {streetFinish} from './finish.ts';
import {cluster} from './scenery.ts';
import type {CollisionBox} from './contracts.ts';
import type {XZ} from './streets.ts';
import type {PlayerInput} from './input.ts';

const {clamp,damp}=THREE.MathUtils;
const corners=['FrontLeft','FrontRight','RearLeft','RearRight'];
const red=0xfc1931;
export const ENAMELS=[
  {name:'Signature red',hex:0xd31926},
  {name:'Fulton copper',hex:0xff782e},
  {name:'Ultraviolet',hex:0x874def},
  {name:'Pier blue',hex:0x168cef},
  {name:'Solar gold',hex:0xffc122},
  {name:'Polar white',hex:0xf7feff},
  {name:'Lagoon pearl',hex:0x09dbad},
  {name:'Carousel pink',hex:0xff278a},
];

/** Place wheel rotation in a parent of the export's left/right mirror.
 * This preserves the original spoke normals on both sides. */
function putOnRoad(scene:THREE.Scene,asset:THREE.Group){
  const chassis=new THREE.Group(),body=asset.clone(true);
  chassis.name='Tesla Roadster · Dasura 2047';scene.add(chassis);chassis.add(body);
  const coach=body.getObjectByName('Coachwork')!;
  const wheels=corners.map((name,i)=>{
    const wheel=body.getObjectByName(name)!;
    const knuckle=new THREE.Group(),hub=new THREE.Group();
    body.add(knuckle);knuckle.add(hub);
    knuckle.position.copy(wheel.position);wheel.position.setScalar(0);hub.add(wheel);
    const caliper=body.getObjectByName('Caliper'+i)!;
    caliper.position.sub(knuckle.position);knuckle.add(caliper);
    return {knuckle,hub};
  });
  const materials=new Map<string,THREE.MeshStandardMaterial>();
  const wet={value:0};
  body.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return;
    const source=object.material as THREE.MeshStandardMaterial;
    let finish=materials.get(source.name);
    if(!finish){
      finish=source.clone();
      const glass=source.name==='Solar glazing';
      if(glass||source.name==='Velocity enamel'){
        streetFinish(finish,wet,glass);
        finish.envMapIntensity=glass?1.05:1.58;
      }
      materials.set(source.name,finish);
    }
    object.material=finish;object.receiveShadow=true;
    object.castShadow=source.name==='Velocity enamel'||source.name==='Performance rubber'||source.name==='Solar glazing';
  });
  const brake=materials.get('Tail ribbon')!,paint=materials.get('Velocity enamel')!;
  const lights=cluster(chassis,'Roadster contact and lamps',{glow:12,shadow:6,light:4},true);
  // The bulbs move with the car. The contact patches stay on the road
  // while the sprung part of the chassis pitches on its suspension.
  function draw(m:RoadsterDrive,storm:number,reduced:boolean){
    wet.value=storm;
    chassis.position.copy(m.position);
    if(m.z<-9.8&&m.z>-50.2)chassis.position.y=.048;
    else chassis.position.y=.004;
    chassis.rotation.y=Math.PI-m.heading;
    coach.rotation.x=reduced?0:-m.acceleration*.00144;
    coach.rotation.z=reduced?0:-m.lateral*.0019;
    wheels.forEach(({knuckle,hub},j)=>{
      knuckle.rotation.y=j<2?-m.steer:0;
      hub.rotation.x=m.spin;
    });
    const hot=m.braking||Math.abs(m.speed)<.1;
    brake.emissiveIntensity=(hot?4.1:1.11)+storm*.36;
    lights.clear();
    lights.shadow(0,0,3.83,7.23,.93,.023);
    lights.shadow(0,0,2.45,5.57,.84,.024);
    for(const s of [-1,1]){
      for(const z of [1.36,-1.4])lights.shadow(s*.84,z,.77,1.13,.98,.025);
      lights.glow(red,s*.667,.781,-2.211,1.33,.625,(hot?.86:.34)*(.34+storm));
      lights.glow(red,s*.61,.13,-2.673,1.96,.491,storm*(hot?.73:.24));
      lights.glow(0xc9f5ff,s*.67,.625,2.088,1.64,1.2,.06+storm*.84);
      lights.glow(0xc9e3ff,s*.83,.12,4.5,4.21,.97,storm*.64);
      if(m.speed<-.25)lights.add('light',0xe3f6ff,.62*s,.731,-2.212,.156,.021,.018,0,s*.18);
    }
    if(hot)lights.add('light',0xff2535,0,.89,-2.263,.732,.021,.024,0,0,0,undefined,2.1);
    lights.flush();
  }
  return {chassis,draw,paint};
}

export class Roadster {
  readonly drive=new RoadsterDrive();
  readonly parked:CollisionBox[]=Array.from({length:3},()=>({center:[0,-100,0],half:[1,.64,1],dynamic:true}));
  private readonly art:ReturnType<typeof putOnRoad>;
  private readonly desired=new THREE.Vector3();
  private readonly target=new THREE.Vector3();
  private readonly ray=new THREE.Ray();
  private readonly bounds=new THREE.Box3();
  private readonly hit=new THREE.Vector3();
  private yaw=0;
  private boom=7;
  private aspect=0;
  active=false;
  hood=false;
  stopping=false;
  constructor(scene:THREE.Scene,asset:THREE.Group){
    this.art=putOnRoad(scene,asset);this.art.chassis.visible=false;
  }
  get position(){return this.drive.position;}
  get present(){return this.art.chassis.visible;}
  paint(index:number){this.art.paint.color.setHex((ENAMELS[index]??ENAMELS[0]).hex);}
  call(p:XZ,boxes:readonly CollisionBox[],input:PlayerInput,pose?:CarPose){
    const nearby=this.present&&Math.hypot(this.drive.x-p.x,this.drive.z-p.z)<14;
    const dest=pose??(nearby?this.drive:driveSpawn(p,boxes));
    if(!dest)return false;
    for(const box of this.parked)box.center[1]=-100;
    this.drive.reset(dest);
    this.yaw=this.drive.heading;this.boom=24;this.stopping=false;this.hood=false;
    this.active=true;this.art.chassis.visible=true;
    this.recenter(input);
    return true;
  }
  recenter(input:PlayerInput){input.yaw=0;input.pitch=.248;}
  leave(boxes:readonly CollisionBox[],park=true,toward?:XZ){
    const m=this.drive;
    const exit=stepOut(m,boxes,toward);
    this.active=false;this.stopping=false;
    m.speed=m.acceleration=m.lateral=m.steer=0;m.braking=true;
    if(park&&exit){
      this.parked.forEach((box,j)=>{
        box.center[0]=m.x+Math.sin(m.heading)*(j-1)*1.23;
        box.center[1]=.64;
        box.center[2]=m.z-Math.cos(m.heading)*(j-1)*1.23;
      });
    }else this.recall();
    return exit;
  }
  recall(){
    this.art.chassis.visible=false;
    for(const b of this.parked)b.center[1]=-100;
  }
  draw(storm:number,reduced:boolean){
    if(this.present)this.art.draw(this.drive,storm,reduced);
  }
  advance(dt:number,controls:DriveInput,storm:number,boxes:readonly CollisionBox[],flow?:StreetFlow){
    if(this.stopping){controls.power=0;controls.steer=0;controls.brake=true;}
    this.drive.update(dt,controls,storm,boxes,flow);
    return this.stopping&&Math.abs(this.drive.speed)<.04;
  }
  view(camera:THREE.PerspectiveCamera,input:PlayerInput,dt:number,boxes:readonly CollisionBox[],reduced:boolean,lineup?:'duel'|'solo',height=800){
    const m=this.drive,v=Math.abs(m.speed),portrait=camera.aspect<.8;
    if(v>1.5&&!input.looking){
      input.yaw=damp(input.yaw,0,3.95,dt);
      input.pitch=damp(input.pitch,.248,3.5,dt);
    }
    const diff=m.heading-this.yaw;
    this.yaw+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-(reduced?20:10)*dt));
    const yaw=(this.hood?m.heading:this.yaw)-input.yaw;
    const fx=Math.sin(yaw),fz=-Math.cos(yaw);
    if(this.hood){
      camera.position.copy(m.position).addScaledVector(this.target.set(Math.sin(m.heading),0,-Math.cos(m.heading)),.85);
      camera.position.y=1.26;
      this.target.set(fx,Math.tan(.19-clamp(input.pitch,-.6,.92)),fz).add(camera.position);
    }else{
      // Centre Beck's car under the gantry. Rafa needs the width of both
      // lanes. The extra headroom keeps the title below the portrait HUD.
      // Reduced motion keeps one centred, fixed-distance view all race.
      const duo=lineup==='duel'&&!reduced;
      const grid=!lineup?0:reduced?1:1-THREE.MathUtils.smootherstep(m.travelled,0,18);
      const chase=(portrait?8.28:6.62)+(reduced?0:v*.031);
      const compact=1-THREE.MathUtils.smoothstep(height,570,760);
      const narrow=1-THREE.MathUtils.smoothstep(camera.aspect,1.14,1.51);
      const minimum=THREE.MathUtils.lerp(duo?8.23:7.45,11.8+4.45*compact,narrow);
      const preview=clamp(2.52+(duo?6.71:5.1)/Math.max(.29,camera.aspect),minimum,22);
      const radius=THREE.MathUtils.lerp(chase,preview,grid);
      const pitch=clamp(input.pitch,.015,1.04);
      const target=this.target.copy(m.position);
      target.y=.94;
      if(duo){
        target.x+=fz*2.35*grid;
        target.z-=fx*2.35*grid;
      }
      const desired=this.desired.set(-fx*Math.cos(pitch),Math.sin(pitch),-fz*Math.cos(pitch));
      this.ray.set(target,desired);
      let limit=radius;
      for(const box of boxes){
        const {center:c,half:h}=box;
        if(Math.abs(c[0]-target.x)>radius+1+h[0]||Math.abs(c[2]-target.z)>radius+1+h[2]||c[1]+h[1]<.78)continue;
        this.bounds.min.set(c[0]-h[0]-.18,c[1]-h[1]-.15,c[2]-h[2]-.18);
        this.bounds.max.set(c[0]+h[0]+.18,c[1]+h[1]+.15,c[2]+h[2]+.18);
        if(this.ray.intersectBox(this.bounds,this.hit))limit=Math.min(limit,this.hit.distanceTo(target));
      }
      // A rotation to portrait can more than double the distance needed
      // to see both lanes. Start from the new crop immediately on the grid.
      this.boom=grid===1&&camera.aspect!==this.aspect?limit:Math.min(limit,damp(this.boom,limit,6,dt));
      this.aspect=camera.aspect;
      camera.position.copy(target).addScaledVector(desired,this.boom);
      camera.position.y+=Math.max(0,3.6-this.boom)*.57;
      const base=portrait?-.25:.18;
      const framed=THREE.MathUtils.lerp(.54,(portrait?1.56:1.93)+compact*.97,narrow);
      target.y+=THREE.MathUtils.lerp(base,framed,grid);
      target.x+=fx*1.61;target.z+=fz*1.61;
    }
    camera.lookAt(this.target);
    camera.updateMatrixWorld();
  }
}
