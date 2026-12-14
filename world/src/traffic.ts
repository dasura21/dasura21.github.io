import {crossLaneReach} from './drive.ts';
import type {XZ} from './streets.ts';
import type {TrafficCar} from './contracts.ts';
import {createDistantFleet,HUBS} from './distant-fleet.ts';
import type {CityTraffic,CityVehicle} from './city-traffic.ts';
import {streetFinish} from './finish.ts';
import * as THREE from 'three';
import type { WorldAssets } from './assets.ts';
import { cluster } from './scenery.ts';
import type { CollisionBox } from './contracts.ts';

export interface RoadVehicle {
  kind: 'cybercab' | 'semi' | 'cybertruck';
  x: number;
  lane: number;
  direction: 1 | -1;
  speed: number;
  length: number;
  /** Half width of the exported collision box, including mirrors. */
  halfWidth?: number;
  /** Actual speed; `speed` is the free-flow target. */
  velocity?: number;
  requestedStop?: boolean;
  /** Road distance before any district recentering, in metres. */
  odometer?: number;
}
export const TRAFFIC_RADIUS = 720;
const trafficRadius = TRAFFIC_RADIUS;
const trafficSpan = trafficRadius * 2;
const gap = 3;

// Chicago right-hand traffic: eastbound uses the southern lane (+Z).
export function createTrafficState(): RoadVehicle[] {
  const block:RoadVehicle[]=[
    { kind: 'cybercab', x: -65, lane: 22, direction: 1, speed: 6.7, length: 4.7 },
    { kind: 'cybercab', x: 4, lane: 22, direction: 1, speed: 6.4, length: 4.7 },
    { kind: 'semi', x: 65, lane: 22, direction: 1, speed: 5.2, length: 17.7 },
    { kind: 'cybertruck', x: 125, lane: 22, direction: 1, speed: 6.5, length: 5.70 },
    { kind: 'cybercab', x: -120, lane: 15.5, direction: -1, speed: 6.5, length: 4.7 },
    { kind: 'semi', x: -40, lane: 15.5, direction: -1, speed: 5.2, length: 17.7 },
    { kind: 'cybercab', x: 45, lane: 15.5, direction: -1, speed: 6.7, length: 4.7 },
  ];
  // Keep traffic arriving after the first convoy leaves the Riverwalk.
  // The unbroken 1,440 m circuit recycles only past the camera's far plane.
  const crews=[0,1,-1,2,-2,-3];
  return crews.flatMap((district,k)=>block.map((v,i)=>{
    const phase=v.x+district*trafficSpan/crews.length+(k?11*Math.sin(i+k*32):0);
    const x=phase< -trafficRadius?phase+trafficSpan:phase;
    return {...v,x};
  }));
}

export const FLEET_DETAIL_RADIUS=126;

// Only complete circuits are added. Relative lane order, wheel phase and
// velocities survive a camera cut between distant districts.
export function centerTraffic(vehicles:readonly RoadVehicle[],focusX:number){
  for(const vehicle of vehicles){
    const x=vehicle.x-focusX;
    if(x>trafficRadius)vehicle.x-=Math.ceil((x-trafficRadius)/trafficSpan)*trafficSpan;
    else if(x< -trafficRadius)vehicle.x+=Math.ceil((-x-trafficRadius)/trafficSpan)*trafficSpan;
  }
}

const trafficClocks = new WeakMap<readonly RoadVehicle[], number>();
/** Fixed-step longitudinal following: full vehicle bounds, time gaps and smooth queues. */
export function stepTraffic(vehicles: readonly RoadVehicle[], dt: number, player: XZ,focusX=player.x,roadster?:TrafficCar) {
  const fixedStep=1/120;
  const reach=roadster?crossLaneReach(roadster.heading):0;
  const driving=roadster&&player.x===roadster.x&&player.z===roadster.z;
  let remaining=(trafficClocks.get(vehicles)??0)+Math.min(.1,Math.max(0,dt));
  while(remaining+1e-9>=fixedStep){
    const moves=vehicles.map((vehicle,index)=>{
      const current=vehicle.velocity??vehicle.speed;
      const acceleration=vehicle.kind==='semi'?.9:1.8, braking=vehicle.kind==='semi'?2.2:3.5;
      let target=vehicle.requestedStop?0:vehicle.speed,clearance=Infinity;
      const follow=(available:number,leaderSpeed:number)=>{
        clearance=Math.min(clearance,Math.max(0,available));
        // Reserve a time gap in addition to the static bumper clearance. The
        // square-root term begins braking early instead of snapping at the nose.
        const reaction=1.2;
        const safe=-braking*reaction+Math.sqrt((braking*reaction)**2+2*braking*Math.max(0,available)+leaderSpeed**2);
        target=Math.min(target,Math.max(0,safe));
      };
      for(let j=0;j<vehicles.length;j++){
        if(j===index)continue;
        const other=vehicles[j];if(other.lane!==vehicle.lane||other.direction!==vehicle.direction)continue;
        const ahead=((other.x-vehicle.x)*vehicle.direction+trafficSpan)%trafficSpan;
        follow(ahead-(vehicle.length+other.length)/2-gap,other.velocity??other.speed);
      }
      const offset=player.x-vehicle.x;
      const pedestrianAhead=(offset-trafficSpan*Math.round(offset/trafficSpan))*vehicle.direction;
      // Yield before a visitor reaches the lane, including the full truck width.
      // A car moving away must never yield to someone at its rear bumper.
      if(!driving&&Math.abs(player.z-vehicle.lane)<3.1&&pedestrianAhead>0)
        follow(pedestrianAhead-vehicle.length/2-1.3,0);
      // The nose of a perpendicular Roadster can reach both lanes. As
      // soon as it clears a vehicle’s mirrors, let that lane flow again.
      if(roadster&&Math.abs(roadster.z-vehicle.lane)<(vehicle.halfWidth??1.45)+reach-1e-6){
        const dx=roadster.x-vehicle.x;
        const ahead=(dx-trafficSpan*Math.round(dx/trafficSpan))*vehicle.direction;
        if(ahead>0)follow(ahead-vehicle.length/2-7.4,0);
      }
      const next=current+THREE.MathUtils.clamp(target-current,-braking*fixedStep,acceleration*fixedStep);
      const distance=Math.min(clearance,Math.max(0,(current+next)*.5*fixedStep));
      return {distance,velocity:distance+1e-8<(current+next)*.5*fixedStep?0:next};
    });
    vehicles.forEach((vehicle,index)=>{
      const {distance,velocity}=moves[index];
      vehicle.x+=distance*vehicle.direction;
      vehicle.velocity=velocity;
      vehicle.odometer=(vehicle.odometer??0)+distance;
    });
    remaining-=fixedStep;
  }
  centerTraffic(vehicles,focusX);
  trafficClocks.set(vehicles,Math.max(0,remaining));
}

export const VEHICLE_DISPLAYS = [
  {kind:'cybertruck' as const,x:38,z:3.0,entryOffset:.05,direction:1 as const,length:5.70,height:1.85},
  {kind:'semi' as const,x:71.5,z:2.7,entryOffset:-5.45,direction:-1 as const,length:17.7,height:4.25},
];

/** Blender bakes each marked wheel vertex's hub height, longitudinal offset and
 * inverse radius. Rotate those details within their existing material batch. */
function createWheelBatch(source: THREE.Mesh, count: number) {
  const geometry = source.geometry.clone();
  const travel = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  travel.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('wheelTravel', travel);
  const material = (source.material as THREE.MeshStandardMaterial).clone();
  material.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec3 _axle;
      attribute float wheelTravel;
      ` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        mat2 roll = mat2(1.);
        if (_axle.z > 0.) {
          float angle = wheelTravel * _axle.z;
          float c = cos(angle), s = sin(angle);
          roll = mat2(c, s, -s, c);
          objectNormal.yz = roll * objectNormal.yz;
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (_axle.z > 0.) transformed.yz = _axle.xy + roll * (transformed.yz - _axle.xy);`);
  };
  return {geometry, material, travel};
}

/** Parked exhibits share the same mesh batches as road traffic. Only their hinges move. */
export function createTraffic(scene: THREE.Scene, assets: WorldAssets, city?:CityTraffic) {
  const vehicles = createTrafficState();
  const rain={value:0};
  const finishesInUse=new Set<THREE.MeshStandardMaterial>();
  const root = new THREE.Group(); root.name = 'Electric road traffic'; scene.add(root);
  const local=city?.cars??[];
  const moving=[...vehicles,...local];
  const actors=[...moving,...VEHICLE_DISPLAYS];
  const poses=actors.map(()=>new THREE.Matrix4());
  const batches: {mesh:THREE.InstancedMesh;local:THREE.Matrix4;indices:number[];body:boolean;wheels?:ReturnType<typeof createWheelBatch>;hinge?:{pivot:THREE.Vector3;side:number}}[]=[];
  for(const kind of ['cybercab','semi','cybertruck'] as const){
    const indices=actors.flatMap((actor,index)=>actor.kind===kind?[index]:[]);
    const asset=assets[kind];asset.updateMatrixWorld(true);
    asset.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const wheels=object.geometry.hasAttribute('_axle') ? createWheelBatch(object,indices.length) : undefined;
      const body=/Champagne gold|Brushed stainless|Pearl white|Satin freight/.test(object.material.name);
      const glass=/glazing|glass/i.test(object.material.name);
      const finish=glass||body&&!object.material.name.includes('freight');
      const material=wheels?.material??(finish?object.material.clone():object.material);
      if(finish){
        streetFinish(material,rain,glass);
        if(!wheels)finishesInUse.add(material);
      }
      const mesh=new THREE.InstancedMesh(wheels?.geometry??object.geometry,material,indices.length);
      mesh.name=`${kind} shared traffic and display ${object.name}`;
      mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(mesh);
      let ancestor:THREE.Object3D|null=object,hinge;
      while(ancestor){
        if(ancestor.name==='DoorLeft'||ancestor.name==='DoorRight'){
          hinge={pivot:ancestor.getWorldPosition(new THREE.Vector3()),side:ancestor.userData.doorSide as number};break;
        }
        ancestor=ancestor.parent;
      }
      batches.push({mesh,local:object.matrixWorld.clone(),indices,hinge,wheels,body});
    });
  }
  const displayColliders:CollisionBox[]=VEHICLE_DISPLAYS.map(display=>({center:[display.x,display.height/2,display.z],half:[display.length/2+.08,display.height/2,display.kind==='semi'?1.41:1.22]}));
  // Entry apertures are at the front of each parked vehicle. Reserve their full
  // door sweep even while closed, so animated doors cannot intersect the player.
  const entryPoints=VEHICLE_DISPLAYS.map(v=>new THREE.Vector3(v.x+v.entryOffset,0,v.z));
  entryPoints.forEach((p,i)=>{
    const large=VEHICLE_DISPLAYS[i].kind==='semi';
    displayColliders.push({center:[p.x,large?1.8:1,p.z],half:large?[1.6,1.8,2.85]:[1.45,1,2.48]});
  });
  const displayCameraObstacles:THREE.Object3D[]=[];
  const proxyMaterial=new THREE.MeshBasicMaterial({visible:false}),proxyGeometry=new THREE.BoxGeometry(1,1,1);
  for(const box of displayColliders){const proxy=new THREE.Mesh(proxyGeometry,proxyMaterial);proxy.position.fromArray(box.center);proxy.scale.set(...box.half.map(x=>x*2) as [number,number,number]);proxy.updateMatrixWorld();root.add(proxy);displayCameraObstacles.push(proxy);}
  const roadBounds=new Map(['cybercab','semi','cybertruck'].map(kind=>{
    const bounds=new THREE.Box3().setFromObject(assets[kind as RoadVehicle['kind']]);
    return [kind,{center:bounds.getCenter(new THREE.Vector3()),half:bounds.getSize(new THREE.Vector3()).multiplyScalar(.5)}] as const;
  }));
  const roadColliders:CollisionBox[]=moving.map(vehicle=>{
    const b=roadBounds.get(vehicle.kind)!;
    vehicle.halfWidth=b.half.x+.06;
    return {center:[vehicle.x,.025+b.center.y,0],half:[b.half.z+.06,b.half.y+.025,b.half.x+.06],dynamic:true};
  });
  const roadCameraObstacles=roadColliders.map((box,index)=>{
    const proxy=new THREE.Mesh(proxyGeometry,proxyMaterial);proxy.name=`Road vehicle collision ${index}`;
    proxy.scale.set(box.half[0]*2,box.half[1]*2,box.half[2]*2);root.add(proxy);return proxy;
  });
  // Contact shadows and lamps stay in their original batches across both levels of detail.
  const count=moving.length;
  const lights=cluster(root,'Wacker Drive light and shade',{
    shadow:11*(count+VEHICLE_DISPLAYS.length),light:count*4,glow:count*8
  },true);
  const finishes=[0xffffff,0x947061,0xffffff,0x5c748a,0xc6b5a9,0xfcfaec];
  let storm=0,detail=FLEET_DETAIL_RADIUS;
  // Wheel patches keep the vehicle grounded even outside the shadow cascade.
  const distant=createDistantFleet(root,moving,finishes);
  function contact(kind:RoadVehicle['kind'],x:number,z:number,direction:number){
    for(const axle of HUBS[kind]){
      const w=kind==='semi'?(axle<0?1.19:1.12):kind==='cybercab'?.884:.90;
      const length=kind==='semi'?1.33:.96;
      lights.shadow(x+direction*axle,z+w,length,.64,1,.031);
      lights.shadow(x+direction*axle,z-w,length,.64,1,.031);
    }
  }
  function lightVehicle(v:RoadVehicle,detailed:boolean){
    const {x,lane:z,direction:d,kind,length}=v;
    const truck=kind==='semi',cab=kind==='cybercab';
    const {add,glow}=lights;
    const b=roadBounds.get(kind)!;
    const front=x+d*(b.center.z+b.half.z),back=x+d*(b.center.z-b.half.z);
    const w=truck?2.56:cab?1.91:2.05;
    lights.shadow(x,z,length*1.58,w*1.82,.9,.028);
    contact(kind,x,z,d);
    const brake=v.requestedStop||(v.velocity??v.speed)<v.speed*.82;
    const hi=truck?1.06:cab?.755:1.05;
    if(!detailed&&truck){
      for(const side of [-1,1]){
        add('light',0xbefaff,front,hi,z+.74*side,.108,.117,.334);
        add('light',0xff321a,back,1.12,z+.94*side,.07,.118,.34,0,0,0,undefined,brake?2.3:1.12);
      }
    }else if(!detailed){
      add('light',0xbefaff,front+d*.018,hi,z,.084,.095,w*.8);
      add('light',0xf32c18,back-d*.018,hi,z,.085,.1,w*.82,0,0,0,undefined,brake?2.3:.94);
    }
    if(storm<.025&&!brake)return;
    for(const side of [-1,1]){
      const l=z+side*w*.39;
      const hot=brake?1.42:.43;
      if(storm>.025){
        glow(0xc8edff,front+.06*d,hi,l,1.6,1.21,storm*.52);
        if(detailed)glow(0x94dafa,front+d*2.04,.08,l,6.8,.9,storm*.38);
      }
      glow(0xff2210,back-.07*d,hi,l,1.45,1.13,hot*(storm+.28));
      if(detailed&&storm>.025)glow(0xff381a,back-d*1.19,.09,l,4.4,.65,storm*hot*.65);
    }
  }
  // Work in the exported +Z-forward frame, so contact patches, turn
  // indicators and rear lamps stay on the car throughout a curved turn.
  const lightLocal=(v:CityVehicle,base:THREE.Matrix4,time:number,detailed:boolean)=>{
    const b=roadBounds.get(v.kind)!;
    const front=b.center.z+b.half.z,tail=b.center.z-b.half.z;
    const high=v.kind==='cybercab'?.755:1.03;
    lights.add('shadow',0xffffff,0,.002,0,3.64,1,v.length*1.42,0,0,0,base,.94);
    if(detailed){
      for(const axle of HUBS[v.kind])for(const side of [-1,1])
        lights.add('shadow',0xffffff,side*.88,.006,axle,.73,1,.981,0,0,0,base,.95);
    }else{
      lights.add('light',0xd6fdff,0,high,front,1.52,.091,.12,0,0,0,base);
      lights.add('light',0xff2c16,0,high,tail,1.64,.099,.12,0,0,0,base);
    }
    const turn=v.bend<15&&time%1<.48;
    if(turn){
      for(const end of [front,tail]){
        lights.add('light',0xff9927,-.817*v.signal,high,end,.187,.112,.201,0,0,0,base,1.63);
        lights.glow(0xff8615,-.817*v.signal,high,end,1.9,1.45,.84,base);
      }
    }
    if(storm<.05&&!v.braking)return;
    for(const s of [-1,1]){
      if(v.braking)lights.add('light',0xff2615,s*.608,high,tail-.017,.38,.053,.085,0,0,0,base,2);
      lights.glow(0xff2915,s*.734,high,tail-.071,1.6,1.1,(v.braking?1.66:.37)*(.43+storm),base);
      if(storm>.05)lights.glow(0xa4e5ff,s*.72,high,front+.076,2.85,1.48,storm*.62,base);
    }
  };
  const paint=new THREE.Color();
  const pose=new THREE.Object3D(),matrix=new THREE.Matrix4(),hingeMatrix=new THREE.Matrix4(),translation=new THREE.Matrix4();
  const opening=VEHICLE_DISPLAYS.map(()=>0);
  const detailed=new Uint8Array(actors.length);
  const bounds=[...roadColliders,...displayColliders.slice(0,VEHICLE_DISPLAYS.length)];
  const visible=new Uint8Array(actors.length);
  const rect=new THREE.Box3();
  const present=(focus=0,viewY=0,viewZ=18.5,defer=false,time=0)=>{
    lights.clear();
    vehicles.forEach((vehicle,index)=>{
      const range=Math.hypot(vehicle.x-focus,viewY,vehicle.lane-viewZ);
      detailed[index]=Number(range<=detail);
      if(range<410)lightVehicle(vehicle,range<=detail);
      pose.position.set(vehicle.x,.025,vehicle.lane);pose.rotation.y=vehicle.direction*Math.PI/2;pose.updateMatrix();poses[index].copy(pose.matrix);
      distant.set(index,poses[index],range>detail&&range<410);
      const box=roadColliders[index],b=roadBounds.get(vehicle.kind)!;
      box.center[0]=vehicle.x+vehicle.direction*b.center.z;box.center[2]=vehicle.lane-vehicle.direction*b.center.x;
      roadCameraObstacles[index].position.fromArray(box.center);roadCameraObstacles[index].updateMatrixWorld();
    });
    for(let j=0;j<local.length;j++){
      const index=vehicles.length+j,v=local[j],yaw=Math.PI/2-v.angle;
      const c=Math.sin(yaw),s=Math.cos(yaw),b=roadBounds.get(v.kind)!;
      const range=Math.hypot(v.x-focus,viewY,v.z-viewZ);
      detailed[index]=Number(range<=detail*.86);
      const matrix=poses[index].makeRotationY(yaw).setPosition(v.x,.003,v.z);
      distant.set(index,matrix,!detailed[index]&&range<312);
      const box=roadColliders[index],proxy=roadCameraObstacles[index];
      box.center[0]=v.x+c*b.center.z+s*b.center.x;box.center[1]=.003+b.center.y;
      box.center[2]=v.z+s*b.center.z-c*b.center.x;
      box.half[0]=Math.abs(c)*b.half.z+Math.abs(s)*b.half.x+.06;
      box.half[2]=Math.abs(s)*b.half.z+Math.abs(c)*b.half.x+.06;
      proxy.position.fromArray(box.center);proxy.scale.set(box.half[0]*2,box.half[1]*2,box.half[2]*2);
      proxy.updateMatrixWorld();
      if(range<235)lightLocal(v,matrix,time,!!detailed[index]);
    }
    const radius=detail===FLEET_DETAIL_RADIUS?285:130;
    VEHICLE_DISPLAYS.forEach((display,index)=>{
      const inRange=Math.hypot(display.x-focus,viewY,display.z-viewZ)<=radius;
      detailed[count+index]=Number(inRange);
      if(!inRange)return;
      lights.shadow(display.x,display.z,display.length*1.5,4.55,.8,.029);
      contact(display.kind,display.x,display.z,display.direction);
      pose.position.set(display.x,.025,display.z);pose.rotation.y=display.direction*Math.PI/2;
      pose.updateMatrix();poses[count+index].copy(pose.matrix);
    });
    lights.flush();
    if(!defer)pack();
  };

  // Road physics is independent of the camera. Pack after camera motion
  // so a sudden cut or a paused panorama displays the right instances.
  function pack(frustum?:THREE.Frustum){
    for(let i=0;i<actors.length;i++){
      visible[i]=detailed[i]?2:0;
      if(!frustum||!detailed[i])continue;
      const {center:[x,y,z],half:[w,h,d]}=bounds[i];
      const depth=i<count?d:2.9; // include both open doors
      rect.min.set(x-w-.1,y-h-.1,z-depth-.1);
      rect.max.set(x+w+.1,y+h+.1,z+depth+.1);
      if(frustum.intersectsBox(rect))continue;
      // Keep the body if its shadow can reach the picture. The sun in
      // atmosphere.ts is at (+94, +43, -44) relative to the player.
      rect.min.x-=(y+h)*2.25;rect.max.z+=(y+h)*1.1;
      visible[i]=frustum.intersectsBox(rect)?1:0;
    }
    for(const batch of batches){
      let instanceIndex=0;
      for(const actorIndex of batch.indices){
        const actor=moving[actorIndex];
        if(visible[actorIndex]<(batch.body?1:2))continue;
        if(batch.body){
          const tint=actor?finishes[actorIndex%finishes.length]:0xffffff;
          batch.mesh.setColorAt(instanceIndex,paint.set(tint));
        }
        batch.wheels?.travel.setX(instanceIndex,actor?.odometer??0);
        matrix.copy(batch.local);
        if(batch.hinge&&actorIndex>=count){
          const displayIndex=actorIndex-count,display=VEHICLE_DISPLAYS[displayIndex];
          // Semi entry is rear-hinged; Cybertruck front doors hinge at the A-pillar.
          const angle=opening[displayIndex]*batch.hinge.side*(display.kind==='semi'?1:-1);
          const p=batch.hinge.pivot;
          hingeMatrix.makeTranslation(p.x,p.y,p.z).multiply(translation.makeRotationY(angle)).multiply(translation.makeTranslation(-p.x,-p.y,-p.z));
          matrix.premultiply(hingeMatrix);
        }
        matrix.premultiply(poses[actorIndex]);batch.mesh.setMatrixAt(instanceIndex,matrix);
        instanceIndex++;
      }
      batch.mesh.visible=instanceIndex>0;
      batch.mesh.count=instanceIndex;
      if(batch.mesh.instanceColor)batch.mesh.instanceColor.needsUpdate=true;
      batch.mesh.instanceMatrix.needsUpdate=true;
      if(batch.wheels)batch.wheels.travel.needsUpdate=true;
    }
  }
  present();
  return {pack,vehicles,displayColliders,displayCameraObstacles,roadColliders,roadCameraObstacles,
    setMood(value:number){storm=rain.value=value;},
    setLowQuality(value:boolean){
      detail=value?64:FLEET_DETAIL_RADIUS;
      for(const batch of batches)batch.mesh.castShadow=!value||batch.body;
    },
    update(time:number,dt:number,player:THREE.Vector3,focusX=player.x,viewY=0,viewZ=18.5,defer=false,roadster?:TrafficCar){
      stepTraffic(vehicles,dt,player,focusX,roadster);
      city?.update(dt,player,roadster);
      const delta=THREE.MathUtils.clamp(dt,0,.05);
      opening.forEach((angle,index)=>{
        const distance=Math.hypot(player.x-entryPoints[index].x,player.z-entryPoints[index].z);
        const target=distance<6?Math.PI*.35:0;
        opening[index]=THREE.MathUtils.damp(angle,target,3,delta);
      });present(focusX,viewY,viewZ,defer,time);
    },
    dispose(){scene.remove(root);lights.dispose();distant.dispose();finishesInUse.forEach(m=>m.dispose());for(const batch of batches){batch.mesh.dispose();batch.wheels?.geometry.dispose();batch.wheels?.material.dispose();}proxyGeometry.dispose();proxyMaterial.dispose();},
  };
}
