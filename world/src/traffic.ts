import * as THREE from 'three';
import type { WorldAssets } from './assets.ts';
import type { CollisionBox } from './contracts.ts';

export interface RoadVehicle {
  kind: 'cybercab' | 'semi' | 'cybertruck';
  x: number;
  lane: number;
  direction: 1 | -1;
  speed: number;
  length: number;
  /** Actual speed; `speed` is the free-flow target. */
  velocity?: number;
  /** Road distance before any district recentering, in metres. */
  odometer?: number;
}
export const TRAFFIC_RADIUS = 720;
const trafficRadius = TRAFFIC_RADIUS;
const trafficSpan = trafficRadius * 2;
const gap = 3;

// Chicago right-hand traffic: eastbound uses the southern lane (+Z).
export function createTrafficState(): RoadVehicle[] {
  return [
    { kind: 'cybercab', x: -65, lane: 22, direction: 1, speed: 6.7, length: 4.7 },
    { kind: 'cybercab', x: 4, lane: 22, direction: 1, speed: 6.4, length: 4.7 },
    { kind: 'semi', x: 65, lane: 22, direction: 1, speed: 5.2, length: 17.7 },
    { kind: 'cybertruck', x: 125, lane: 22, direction: 1, speed: 6.5, length: 5.70 },
    { kind: 'cybercab', x: -120, lane: 15.5, direction: -1, speed: 6.5, length: 4.7 },
    { kind: 'semi', x: -40, lane: 15.5, direction: -1, speed: 5.2, length: 17.7 },
    { kind: 'cybercab', x: 45, lane: 15.5, direction: -1, speed: 6.7, length: 4.7 },
  ];
}

const trafficClocks = new WeakMap<RoadVehicle[], number>();
/** Fixed-step longitudinal following: full vehicle bounds, time gaps and smooth queues. */
export function stepTraffic(vehicles: RoadVehicle[], dt: number, player: { x: number; z: number }) {
  const fixedStep=1/120;
  let remaining=(trafficClocks.get(vehicles)??0)+Math.min(.05,Math.max(0,dt));
  while(remaining+1e-9>=fixedStep){
    const moves=vehicles.map((vehicle,index)=>{
      const current=vehicle.velocity??vehicle.speed;
      const acceleration=vehicle.kind==='semi'?.9:1.8, braking=vehicle.kind==='semi'?2.2:3.5;
      let target=vehicle.speed,clearance=Infinity;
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
      const pedestrianAhead=(player.x-vehicle.x)*vehicle.direction;
      // Yield before a visitor reaches the lane, including the full truck width.
      if(Math.abs(player.z-vehicle.lane)<3.1&&pedestrianAhead>-vehicle.length/2-1)
        follow(pedestrianAhead-vehicle.length/2-1.3,0);
      const next=current+THREE.MathUtils.clamp(target-current,-braking*fixedStep,acceleration*fixedStep);
      const distance=Math.min(clearance,Math.max(0,(current+next)*.5*fixedStep));
      return {distance,velocity:distance+1e-8<(current+next)*.5*fixedStep?0:next};
    });
    vehicles.forEach((vehicle,index)=>{
      const {distance,velocity}=moves[index];
      vehicle.x+=distance*vehicle.direction;
      vehicle.velocity=velocity;
      vehicle.odometer=(vehicle.odometer??0)+distance;
      // 720 m lies beyond the camera's 600 m far plane, even for a full semi.
      if(vehicle.x-player.x>trafficRadius)vehicle.x-=Math.ceil((vehicle.x-player.x-trafficRadius)/trafficSpan)*trafficSpan;
      if(vehicle.x-player.x< -trafficRadius)vehicle.x+=Math.ceil((player.x-vehicle.x-trafficRadius)/trafficSpan)*trafficSpan;
    });
    remaining-=fixedStep;
  }
  trafficClocks.set(vehicles,Math.max(0,remaining));
}

export const VEHICLE_DISPLAYS = [
  {kind:'cybertruck' as const,x:38,z:3.0,direction:1 as const,length:5.70,height:1.85},
  {kind:'semi' as const,x:53.5,z:2.7,direction:-1 as const,length:17.7,height:4.25},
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
export function createTraffic(scene: THREE.Scene, assets: WorldAssets) {
  const vehicles = createTrafficState();
  const root = new THREE.Group(); root.name = 'Electric road traffic'; scene.add(root);
  const actors=[...vehicles.map(vehicle=>({kind:vehicle.kind})),...VEHICLE_DISPLAYS.map(display=>({kind:display.kind}))];
  const poses=actors.map(()=>new THREE.Matrix4());
  const batches: {mesh:THREE.InstancedMesh;local:THREE.Matrix4;indices:number[];wheels?:ReturnType<typeof createWheelBatch>;hinge?:{pivot:THREE.Vector3;side:number}}[]=[];
  for(const kind of ['cybercab','semi','cybertruck'] as const){
    const indices=actors.flatMap((actor,index)=>actor.kind===kind?[index]:[]);
    const asset=assets[kind];asset.updateMatrixWorld(true);
    asset.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const wheels=object.geometry.hasAttribute('_axle') ? createWheelBatch(object,indices.length) : undefined;
      const mesh=new THREE.InstancedMesh(wheels?.geometry??object.geometry,wheels?.material??object.material,indices.length);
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
      batches.push({mesh,local:object.matrixWorld.clone(),indices,hinge,wheels});
    });
  }
  const displayColliders:CollisionBox[]=VEHICLE_DISPLAYS.map(display=>({center:[display.x,display.height/2,display.z],half:[display.length/2+.08,display.height/2,display.kind==='semi'?1.41:1.22]}));
  // Entry apertures are at the front of each parked vehicle. Reserve their full
  // door sweep even while closed, so animated doors cannot intersect the player.
  displayColliders.push(
    {center:[38.05,1,3],half:[1.45,1,2.48]},
    {center:[48.05,1.8,2.7],half:[1.60,1.8,2.85]},
  );
  const displayCameraObstacles:THREE.Object3D[]=[];
  const proxyMaterial=new THREE.MeshBasicMaterial({visible:false}),proxyGeometry=new THREE.BoxGeometry(1,1,1);
  for(const box of displayColliders){const proxy=new THREE.Mesh(proxyGeometry,proxyMaterial);proxy.position.fromArray(box.center);proxy.scale.set(...box.half.map(x=>x*2) as [number,number,number]);proxy.updateMatrixWorld();root.add(proxy);displayCameraObstacles.push(proxy);}
  const roadBounds=new Map(['cybercab','semi','cybertruck'].map(kind=>{
    const bounds=new THREE.Box3().setFromObject(assets[kind as RoadVehicle['kind']]);
    return [kind,{center:bounds.getCenter(new THREE.Vector3()),half:bounds.getSize(new THREE.Vector3()).multiplyScalar(.5)}] as const;
  }));
  const roadColliders:CollisionBox[]=vehicles.map(vehicle=>{
    const b=roadBounds.get(vehicle.kind)!;
    return {center:[vehicle.x+vehicle.direction*b.center.z,.025+b.center.y,vehicle.lane-vehicle.direction*b.center.x],half:[b.half.z+.06,b.half.y+.025,b.half.x+.06],dynamic:true};
  });
  const roadCameraObstacles=roadColliders.map((box,index)=>{
    const proxy=new THREE.Mesh(proxyGeometry,proxyMaterial);proxy.name=`Road vehicle collision ${index}`;
    proxy.scale.set(box.half[0]*2,box.half[1]*2,box.half[2]*2);root.add(proxy);return proxy;
  });
  // Baked radial falloff on a single additive batch. No projected shadows,
  // dynamic lights, textures or separate draw per headlamp on mobile.
  const groundGlow=new THREE.CircleGeometry(1,20).rotateX(-Math.PI/2);
  const gradient=new Float32Array(groundGlow.attributes.position.count*3);
  gradient.fill(1,0,3);
  groundGlow.setAttribute('color',new THREE.BufferAttribute(gradient,3));
  const lampMaterial=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
  const lamps=new THREE.InstancedMesh(groundGlow,lampMaterial,vehicles.length*4);
  lamps.name='Wet road lamp reflections';lamps.frustumCulled=false;lamps.visible=false;
  lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(lamps);
  const lampPose=new THREE.Object3D(),lampColor=new THREE.Color();
  function updateLamps(){
    if(!lamps.visible)return;
    vehicles.forEach((v,index)=>{
      for(let pair=0;pair<4;pair++){
        const head=pair<2;
        const radius=head?3.4:1.55;
        const side=pair%2?1:-1;
        lampPose.position.set(v.x+v.direction*(head?1:-1)*(v.length/2+radius*.5),.012,v.lane+side*(v.kind==='semi'?.94:.65));
        lampPose.scale.set(radius,1,head?.67:.4);lampPose.updateMatrix();
        lamps.setMatrixAt(index*4+pair,lampPose.matrix);
        lampColor.set(head?0xc2eaff:0xff3325);
        if(!head)lampColor.multiplyScalar((v.velocity??v.speed)<v.speed*.8?1:.45);
        lamps.setColorAt(index*4+pair,lampColor);
      }
    });
    lamps.instanceMatrix.needsUpdate=true;
    lamps.instanceColor!.needsUpdate=true;
  }
  const pose=new THREE.Object3D(),matrix=new THREE.Matrix4(),hingeMatrix=new THREE.Matrix4(),translation=new THREE.Matrix4();
  const opening=VEHICLE_DISPLAYS.map(()=>0);
  const entryPoints=[new THREE.Vector3(38.05,0,3),new THREE.Vector3(48.05,0,2.7)];
  const present=()=>{
    vehicles.forEach((vehicle,index)=>{
      pose.position.set(vehicle.x,.025,vehicle.lane);pose.rotation.y=vehicle.direction*Math.PI/2;pose.updateMatrix();poses[index].copy(pose.matrix);
      const box=roadColliders[index],b=roadBounds.get(vehicle.kind)!;
      box.center[0]=vehicle.x+vehicle.direction*b.center.z;box.center[2]=vehicle.lane-vehicle.direction*b.center.x;
      roadCameraObstacles[index].position.fromArray(box.center);roadCameraObstacles[index].updateMatrixWorld();
    });
    VEHICLE_DISPLAYS.forEach((display,index)=>{pose.position.set(display.x,.025,display.z);pose.rotation.y=display.direction*Math.PI/2;pose.updateMatrix();poses[vehicles.length+index].copy(pose.matrix);});
    for(const batch of batches){
      batch.indices.forEach((actorIndex,instanceIndex)=>{
        batch.wheels?.travel.setX(instanceIndex,vehicles[actorIndex]?.odometer??0);
        matrix.copy(batch.local);
        if(batch.hinge&&actorIndex>=vehicles.length){
          const displayIndex=actorIndex-vehicles.length,display=VEHICLE_DISPLAYS[displayIndex];
          // Semi entry is rear-hinged; Cybertruck front doors hinge at the A-pillar.
          const angle=opening[displayIndex]*batch.hinge.side*(display.kind==='semi'?1:-1);
          const p=batch.hinge.pivot;
          hingeMatrix.makeTranslation(p.x,p.y,p.z).multiply(translation.makeRotationY(angle)).multiply(translation.makeTranslation(-p.x,-p.y,-p.z));
          matrix.premultiply(hingeMatrix);
        }
        matrix.premultiply(poses[actorIndex]);batch.mesh.setMatrixAt(instanceIndex,matrix);
      });batch.mesh.instanceMatrix.needsUpdate=true;
      if(batch.wheels)batch.wheels.travel.needsUpdate=true;
    }
  };
  present();
  return {displayColliders,displayCameraObstacles,roadColliders,roadCameraObstacles,
    setMood(storm:number){lamps.visible=storm>.02;lampMaterial.opacity=storm*.36;},
    update(_time:number,dt:number,player:THREE.Vector3){
      stepTraffic(vehicles,dt,player);
      const delta=THREE.MathUtils.clamp(dt,0,.05);
      opening.forEach((angle,index)=>{
        const distance=Math.hypot(player.x-entryPoints[index].x,player.z-entryPoints[index].z);
        const target=distance<6?Math.PI*.35:0;
        opening[index]=THREE.MathUtils.damp(angle,target,3,delta);
      });present();updateLamps();
    },
    dispose(){scene.remove(root);lamps.dispose();groundGlow.dispose();lampMaterial.dispose();for(const batch of batches){batch.mesh.dispose();batch.wheels?.geometry.dispose();batch.wheels?.material.dispose();}proxyGeometry.dispose();proxyMaterial.dispose();},
  };
}
