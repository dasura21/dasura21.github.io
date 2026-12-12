import * as THREE from 'three';
import type { CollisionBox } from './contracts.ts';
import { RAIL_LINES, TUNNEL_RADIUS } from './transit.ts';

export type Point = [number, number, number];
export interface DeliveryRoute {
  pickup: Point;
  drop: Point;
  via: Point[];
  /** Vertical face the destination deck is bolted to. */
  wallZ: number;
}
const bodyAboveDeck=.69;
// This is an enclosed parcel locker, above a standing jump. The body,
// parcel, illuminated edge and Rapier top all use the same landing plane.
const lockerHeight=1.36, pickupY=lockerHeight+bodyAboveDeck;
/** Balconies bolt to the south buildings; route heights pass below the Pink guideway. */
export const DELIVERY_ROUTES: readonly DeliveryRoute[] = [
  {pickup:[-38,pickupY,-4],via:[[-38,7.8,-4],[-18,7.8,8],[-18,7.8,29]],drop:[-18,4.5+bodyAboveDeck,29],wallZ:31.5},
  {pickup:[8,pickupY,1],via:[[8,10.5,1],[7,10.5,29]],drop:[7,9+bodyAboveDeck,29],wallZ:31.5},
  {pickup:[23,pickupY,1],via:[[23,16.5,1],[48,16.5,10],[48,16.5,29]],drop:[48,15.5+bodyAboveDeck,29],wallZ:31.5},
];
// Rotor corners reach1.147m at diagonal yaw, including their vertical offset.
export const DRONE_RADIUS = 1.16;
export const DRONE_VERTICAL_RADIUS = .72;
const acceleration=2.8, cruiseSpeed=5, landingSpeed=1.4, inspectionLift=1.2;
export type DeliveryPhase='pickup'|'outbound'|'drop'|'recollect'|'return'|'unload'|'reset';
export interface DeliveryDrone {
  position:THREE.Vector3;
  parcelPosition:THREE.Vector3;
  parcelYaw:number;
  phase:DeliveryPhase;
  speed:number;
  timer:number;
  carrying:boolean;
  delivered:boolean;
  deliveries:number;
  waiting:boolean;
  yaw:number;
  route:DeliveryRoute;
  points:Point[];
  leg:number;
  valid:boolean;
}
export const deliveryPoints=(route:DeliveryRoute):Point[]=>[route.pickup,...route.via,route.drop];

/** Conservative swept box test includes the rotors and hanging package. */
export function droneSegmentClear(a:Point,b:Point,obstacles:readonly CollisionBox[]):boolean {
  for(const box of obstacles){
    let enter=0,exit=1;
    for(let axis=0;axis<3;axis++){
      const margin=axis===1?DRONE_VERTICAL_RADIUS:DRONE_RADIUS;
      const low=box.center[axis]-box.half[axis]-margin,high=box.center[axis]+box.half[axis]+margin;
      const delta=b[axis]-a[axis];
      if(Math.abs(delta)<1e-8){if(a[axis]<low||a[axis]>high){enter=2;break;}}
      else {const t0=(low-a[axis])/delta,t1=(high-a[axis])/delta;enter=Math.max(enter,Math.min(t0,t1));exit=Math.min(exit,Math.max(t0,t1));}
    }
    if(enter<=exit)return false;
  }
  // Sample at <=0.25 m and enlarge by half a sample. This covers the curved
  // tunnel as well as the guideway beneath it, without testing rendered triangles.
  const count=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/.25));
  for(let i=0;i<=count;i++){
    const t=i/count,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,z=a[2]+(b[2]-a[2])*t;
    for(const line of RAIL_LINES){
      const dx=x-line.centerX,dz=z-line.centerZ;
      const radial=Math.hypot(dx-THREE.MathUtils.clamp(dx,-line.halfStraight,line.halfStraight),dz);
      const horizontal=Math.abs(radial-line.radius);
      if(Math.hypot(horizontal,y-(line.height+1.45))<TUNNEL_RADIUS+DRONE_RADIUS+.125)return false;
    }
  }
  return true;
}

export function createDeliverySimulation(obstacles:readonly CollisionBox[],routes=DELIVERY_ROUTES){
  const drones:DeliveryDrone[]=routes.map((route,i)=>{
    const points=deliveryPoints(route);
    const valid=points.slice(1).every((p,index)=>droneSegmentClear(points[index],p,obstacles))
      &&[route.pickup,route.drop].every(p=>droneSegmentClear(p,[p[0],p[1]+inspectionLift,p[2]],obstacles));
    return {position:new THREE.Vector3(...route.pickup),parcelPosition:new THREE.Vector3(...route.pickup).add(new THREE.Vector3(0,-.46,0)),parcelYaw:0,phase:'pickup',speed:0,timer:-i*2,carrying:false,delivered:false,deliveries:0,waiting:false,yaw:0,route,points,leg:0,valid};
  });
  const next=new THREE.Vector3(),direction=new THREE.Vector3(),target=new THREE.Vector3();
  function step(dt:number,player:THREE.Vector3,pilot?:THREE.Vector3){
    const delta=Math.min(.05,Math.max(0,dt));
    for(let i=0;i<drones.length;i++){
      const drone=drones[i];drone.waiting=false;
      if(!drone.valid){drone.waiting=true;continue;}
      const playerAt=(p:Point)=>Math.abs(player.y+1-p[1])<2.3&&Math.hypot(player.x-p[0],player.z-p[2])<2.2;
      if(drone.phase==='pickup'){
        if(playerAt(drone.route.pickup)){drone.waiting=true;continue;}
        drone.timer+=delta;
        if(drone.timer<2.2)continue;
        drone.timer=0;drone.carrying=true;drone.phase='outbound';drone.leg=1;
      }
      if(drone.phase==='drop'||drone.phase==='unload'){
        const pad=drone.phase==='drop'?drone.route.drop:drone.route.pickup;
        target.set(pad[0],pad[1]+inspectionLift,pad[2]);
      }else if(drone.phase==='recollect')target.set(...drone.route.drop);
      else if(drone.phase==='reset')target.set(...drone.route.pickup);
      else target.set(...drone.points[drone.leg]);
      direction.copy(target).sub(drone.position);
      const distance=direction.length();direction.normalize();
      const landing=drone.phase==='recollect'||drone.phase==='reset'||(drone.phase==='outbound'&&drone.leg===drone.points.length-1)||(drone.phase==='return'&&drone.leg===0);
      let blocked=landing&&Math.abs(player.y+1-target.y)<2.3&&Math.hypot(player.x-target.x,player.z-target.z)<2.2;
      const stopDistance=drone.speed*drone.speed/(2*acceleration)+.45;
      next.copy(drone.position).addScaledVector(direction,Math.min(distance,stopDistance));
      const lookAhead=next.distanceTo(drone.position);
      for(let j=0;j<drones.length;j++)if(i!==j){
        const other=drones[j].position;
        const projection=THREE.MathUtils.clamp((other.x-drone.position.x)*direction.x+(other.y-drone.position.y)*direction.y+(other.z-drone.position.z)*direction.z,0,lookAhead);
        if(Math.hypot(other.x-drone.position.x-direction.x*projection,other.y-drone.position.y-direction.y*projection,other.z-drone.position.z-direction.z*projection)<2*DRONE_RADIUS+.5)blocked=true;
      }
      if(Math.min(next.y,drone.position.y)<player.y+3.1&&Math.hypot(next.x-player.x,next.z-player.z)<2.2)blocked=true;
      // Reserve room for both sets of rotors. Slow on approach and wait for
      // the pilot to cross the flight path before committing to the next leg.
      let limit=landing?landingSpeed:cruiseSpeed;
      if(pilot){
        const x=pilot.x-drone.position.x,y=pilot.y-drone.position.y,z=pilot.z-drone.position.z;
        const ahead=x*direction.x+y*direction.y+z*direction.z;
        const closest=THREE.MathUtils.clamp(ahead,0,distance);
        const separation=Math.hypot(x-direction.x*closest,y-direction.y*closest,z-direction.z*closest);
        if(ahead>0&&separation<3.15){
          const remaining=ahead-Math.sqrt(3.15**2-separation**2);
          if(remaining<.08)blocked=true;
          limit=Math.min(limit,Math.sqrt(Math.max(0,2*acceleration*(remaining-.05))));
        }
      }
      const maximum=blocked?0:Math.min(limit,Math.sqrt(2*acceleration*distance));
      drone.speed+=THREE.MathUtils.clamp(maximum-drone.speed,-acceleration*delta,acceleration*delta);
      drone.waiting=blocked;
      if(!blocked){
        const amount=Math.min(distance,drone.speed*delta);drone.position.addScaledVector(direction,amount);
        if(Math.abs(direction.x)+Math.abs(direction.z)>.01){const yaw=Math.atan2(direction.x,direction.z);drone.yaw+=Math.atan2(Math.sin(yaw-drone.yaw),Math.cos(yaw-drone.yaw))*Math.min(1,delta*4);}
        if(distance-amount<.0001){
          drone.position.copy(target);drone.speed=0;
          if(drone.phase==='outbound'){
            if(drone.leg<drone.points.length-1)drone.leg++;
            else{drone.carrying=false;drone.delivered=true;drone.deliveries++;drone.phase='drop';drone.timer=0;}
          }else if(drone.phase==='return'){
            if(drone.leg>0)drone.leg--;
            else{drone.carrying=false;drone.delivered=false;drone.phase='unload';drone.timer=0;}
          }else if(drone.phase==='drop'||drone.phase==='unload'){
            drone.timer+=delta;
            if(drone.timer>=3){drone.phase=drone.phase==='drop'?'recollect':'reset';drone.timer=0;}
          }else if(drone.phase==='recollect'){
            drone.carrying=true;drone.phase='return';drone.leg=drone.points.length-2;
          }else{drone.phase='pickup';drone.timer=0;}
        }
      }
      // One persistent parcel per route. Its identity and scale never change:
      // release on the balcony, inspect it, collect it and bring it back.
      if(drone.carrying){
        drone.parcelPosition.copy(drone.position);drone.parcelPosition.y-=.46;
        drone.parcelYaw+=Math.atan2(Math.sin(drone.yaw-drone.parcelYaw),Math.cos(drone.yaw-drone.parcelYaw))*Math.min(1,delta*6);
      }else{
        drone.parcelPosition.set(...(drone.delivered?drone.route.drop:drone.route.pickup));drone.parcelPosition.y-=.46;
      }
    }
  }
  return {drones,step};
}

/** Fixed batch count, no downloaded assets, no per-frame route search. */
export function createDeliveryDrones(scene:THREE.Scene,obstacles:readonly CollisionBox[]){
  const simulation=createDeliverySimulation(obstacles);
  const root=new THREE.Group();root.name='Obstacle-aware parcel delivery';scene.add(root);
  const box=new THREE.BoxGeometry(1,1,1),rotor=new THREE.CylinderGeometry(.27,.27,.025,12);
  const white=new THREE.MeshStandardMaterial({color:0xd6e1dc,roughness:.43,metalness:.25});
  const dark=new THREE.MeshStandardMaterial({color:0x25343d,roughness:.65});
  const amber=new THREE.MeshStandardMaterial({color:0xbd8751,roughness:.9});
  const light=new THREE.MeshStandardMaterial({color:0x76ffee,emissive:0x43e9d4,emissiveIntensity:1.3});
  const green=new THREE.MeshStandardMaterial({emissive:0xffffff,emissiveIntensity:.9});
  green.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n totalEmissiveRadiance*=vColor.rgb;');
  };
  const mesh=(name:string,geometry:THREE.BufferGeometry,material:THREE.Material,count:number)=>{const m=new THREE.InstancedMesh(geometry,material,count);m.name=name;m.frustumCulled=false;m.castShadow=true;m.receiveShadow=true;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(m);return m;};
  const bodies=mesh('Delivery drone bodies',box,white,3),arms=mesh('Delivery drone arms and parcel latches',box,dark,18),rotors=mesh('Delivery drone rotors',rotor,dark,12),leds=mesh('Delivery drone navigation lamps',box,light,3);
  const packages=mesh('Persistent delivery parcels',box,amber,3),tape=mesh('Parcel tape',box,white,3);
  const pads=mesh('Parcel transfer decks',box,dark,6),padEdges=mesh('Parcel pad illuminated rims',box,green,18);
  const structure=mesh('Facade platform brackets and wall anchors',box,dark,66),markings=mesh('Delivery platform landing targets',box,white,48);
  const matrix=new THREE.Object3D(),body=new THREE.Object3D(),combined=new THREE.Matrix4();
  const colliders:CollisionBox[]=[];
  const platformObstacles:CollisionBox[]=[];
  simulation.drones.forEach((drone,routeIndex)=>[drone.route.pickup,drone.route.drop].forEach((p,index)=>{
    const i=routeIndex*2+index,top=p[1]-bodyAboveDeck;
    const depth=index?drone.route.wallZ-(p[2]-1.5):2.5;
    const centerZ=index?drone.route.wallZ-depth/2:p[2];
    matrix.position.set(p[0],top-.12,centerZ);matrix.scale.set(index?4:2.5,.24,depth);matrix.rotation.set(0,0,0);matrix.updateMatrix();pads.setMatrixAt(i,matrix.matrix);
    matrix.position.set(p[0],top+.015,p[2]);matrix.scale.set(1.76,.03,1.76);matrix.updateMatrix();padEdges.setMatrixAt(i,matrix.matrix);
    // Ground plinths reserve the full turning rotor envelope, including at pickup.
    // Balcony brackets reach their host facade.
    if(!index){
      matrix.position.set(p[0],(top-.24)/2,p[2]);matrix.scale.set(2.5,top-.24,2.5);matrix.updateMatrix();structure.setMatrixAt(routeIndex*6,matrix.matrix);
      // Four service panels carry recessed vents and a status strip. Keep
      // the visible edge inside the same footprint as the safety plinth.
      for(let side=0;side<4;side++){
        const a=side*Math.PI*.5,k=routeIndex*4+side;
        const panel=(batch:THREE.InstancedMesh,slot:number,dx:number,y:number,d:number,w:number,h:number)=>{
          matrix.position.set(p[0]+Math.sin(a)*d+Math.cos(a)*dx,y,p[2]+Math.cos(a)*d-Math.sin(a)*dx);
          matrix.rotation.y=a;matrix.scale.set(w,h,.012);matrix.updateMatrix();batch.setMatrixAt(slot,matrix.matrix);
        };
        panel(markings,24+k*2,0,.587,1.248,2.25,.866);
        panel(markings,25+k*2,0,1.24,1.25,1.95,.024);
        panel(padEdges,6+k,.76,.837,1.259,.37,.067);
        panel(structure,18+k*4,.298,.587,1.259,.03,.867);
        for(let j=0;j<3;j++)panel(structure,19+k*4+j,-.702,.345+j*.092,1.259,.415,.042);
      }
      matrix.rotation.y=0;
    }else{
      for(let side=0;side<2;side++){
        const x=p[0]+(side?1.5:-1.5),from=new THREE.Vector3(x,top-.2,p[2]-1.25),to=new THREE.Vector3(x,top-2,drone.route.wallZ);
        const delta=to.clone().sub(from);matrix.position.copy(from).add(to).multiplyScalar(.5);matrix.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize());matrix.scale.set(.14,delta.length(),.14);matrix.updateMatrix();structure.setMatrixAt(routeIndex*6+1+side,matrix.matrix);
        matrix.position.set(x,top-1,drone.route.wallZ-.06);matrix.rotation.set(0,0,0);matrix.scale.set(.32,2.2,.12);matrix.updateMatrix();structure.setMatrixAt(routeIndex*6+3+side,matrix.matrix);
      }
      matrix.position.set(p[0],top+.06,drone.route.wallZ-.1);matrix.rotation.set(0,0,0);matrix.scale.set(4,.12,.2);matrix.updateMatrix();structure.setMatrixAt(routeIndex*6+5,matrix.matrix);
    }
    for(let side=0;side<4;side++){
      matrix.position.set(p[0]+(side===0?-.65:side===1?.65:0),top+.035,p[2]+(side===2?-.65:side===3?.65:0));matrix.rotation.set(0,0,0);matrix.scale.set(side<2?.07:1.3,.015,side<2?1.3:.07);matrix.updateMatrix();markings.setMatrixAt(i*4+side,matrix.matrix);
    }
    const obstacle:CollisionBox={center:[p[0],top-.12,centerZ],half:[index?2:1.25,.12,depth/2]};
    colliders.push(index?obstacle:{center:[p[0],top/2,p[2]],half:[1.25,top/2,1.25]});
    platformObstacles.push(obstacle);
  }));
  // Every flight segment must clear other platforms too. The drone's own deck
  // is a contact surface at its endpoint, so its final landing segment is exempt.
  simulation.drones.forEach((drone,i)=>{
    const others=platformObstacles.filter((_,index)=>Math.floor(index/2)!==i);
    if(!drone.points.slice(1).every((p,index)=>droneSegmentClear(drone.points[index],p,others)))drone.valid=false;
  });
  const clear=new THREE.Color(0x41ffad),wait=new THREE.Color(0xff7032);
  const waiting=simulation.drones.map(()=>false);
  for(let i=0;i<padEdges.count;i++)padEdges.setColorAt(i,clear);
  function update(dt:number,player:THREE.Vector3,pilot?:THREE.Vector3){
    simulation.step(dt,player,pilot);
    simulation.drones.forEach((drone,i)=>{
      if(waiting[i]!==drone.waiting){
        waiting[i]=drone.waiting;
        for(let j=0;j<4;j++)padEdges.setColorAt(6+i*4+j,drone.waiting?wait:clear);
        padEdges.instanceColor!.needsUpdate=true;
      }
      body.position.copy(drone.position);body.rotation.set(0,drone.yaw,0);body.updateMatrix();
      const part=(batch:THREE.InstancedMesh,index:number,p:Point,s:Point,angle=0)=>{matrix.position.set(...p);matrix.scale.set(...s);matrix.rotation.set(0,angle,0);matrix.updateMatrix();combined.multiplyMatrices(body.matrix,matrix.matrix);batch.setMatrixAt(index,combined);};
      part(bodies,i,[0,0,0],[.72,.22,.58]);part(leds,i,[0,.02,.30],[.48,.05,.025]);
      for(let corner=0;corner<4;corner++){
        const x=corner%2?.64:-.64,z=corner<2?.6:-.6;
        part(arms,i*6+corner,[x/2,0,z/2],[.88,.065,.07],-Math.atan2(z,x));
        part(rotors,i*4+corner,[x,.08,z],[1,1,1]);
      }
      for(let side=0;side<2;side++)part(arms,i*6+4+side,[side?.18:-.18,-.21,0],[.045,.28,.045]);
      matrix.position.copy(drone.parcelPosition);matrix.rotation.set(0,drone.parcelYaw,0);matrix.scale.set(.46,.40,.42);matrix.updateMatrix();packages.setMatrixAt(i,matrix.matrix);
      matrix.position.y+=.205;matrix.scale.set(.075,.008,.425);matrix.updateMatrix();tape.setMatrixAt(i,matrix.matrix);
    });
    for(const batch of [bodies,arms,rotors,leds,packages,tape])batch.instanceMatrix.needsUpdate=true;
  }
  update(0,new THREE.Vector3(1000,0,1000));
  return {root,colliders,simulation,update,setMood(storm:number){light.emissiveIntensity=1.3+storm*2;green.emissiveIntensity=.9+storm;},dispose(){scene.remove(root);box.dispose();rotor.dispose();for(const material of [white,dark,amber,light,green])material.dispose();root.traverse(object=>{if(object instanceof THREE.InstancedMesh)object.dispose();});}};
}
