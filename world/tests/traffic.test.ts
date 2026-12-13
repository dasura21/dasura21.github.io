import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrafficState, stepTraffic, TRAFFIC_RADIUS, type RoadVehicle } from '../src/traffic.ts';

const cab = (x: number): RoadVehicle => ({kind:'cybercab',x,lane:15.5,direction:1,speed:7,length:4.7});
test('traffic yields to pedestrians and respects a semi trailer’s full length', () => {
  const state: RoadVehicle[]=[cab(-15),{kind:'semi',x:10,lane:15.5,direction:1,speed:5,length:17.6}];
  for(let i=0;i<600;i++) stepTraffic(state,1/60,{x:30,z:15.5});
  assert.ok(state[1].x+state[1].length/2<=28.71,'semi nose entered pedestrian space');
  assert.ok(state[1].x-state[0].x>=(state[0].length+state[1].length)/2+2.99,'cab entered trailer');
  const stopped=state.map(v=>v.x);
  stepTraffic(state,10,{x:30,z:4});
  assert.ok(state[1].x>stopped[1],'semi did not resume when lane cleared');
  assert.ok(state[1].x-stopped[1]<=.251,'background resume caused a long jump');
});
test('traffic state stays bounded while the player explores repeated districts', () => {
  const state=createTrafficState();
  const originals=[...state];
  for(let i=0;i<20000;i++){
    const x=i*.1;
    stepTraffic(state,1/60,{x,z:4});
    assert.ok(state.every(v=>Math.abs(v.x-x)<=TRAFFIC_RADIUS+.001));
  }
  assert.equal(state.length,42);
  state.forEach((vehicle,i)=>assert.equal(vehicle,originals[i]));
});
test('traffic headway integration does not depend on vehicle array order', () => {
  const forward=[cab(0),cab(10),cab(30)];
  const reversed=forward.map(v=>({...v})).reverse();
  for(let i=0;i<300;i++){
    stepTraffic(forward,1/60,{x:40,z:15.5});
    stepTraffic(reversed,1/60,{x:40,z:15.5});
  }
  assert.deepEqual(forward.map(v=>v.x),reversed.reverse().map(v=>v.x));
});

import * as THREE from 'three';
import {HUBS,roadProfile} from '../src/distant-fleet.ts';
import {loadModel} from './load-model.ts';
import {createTraffic,FLEET_DETAIL_RADIUS,VEHICLE_DISPLAYS} from '../src/traffic.ts';
import type {WorldAssets} from '../src/assets.ts';

test('exported vehicle proportions and hinged doors fit the bounded shared fleet',async()=>{
  const models=Object.fromEntries(await Promise.all(['cybercab','semi','cybertruck'].map(async kind=>[kind,await loadModel(kind)]))) as unknown as WorldAssets;
  for(const kind of ['semi','cybertruck'] as const){
    const root=models[kind],size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
    assert.ok(size.x<(kind==='semi'?2.85:2.45));
    assert.ok(Math.abs(size.z-(kind==='semi'?17.7:5.683))<.15);
    assert.ok(size.y<(kind==='semi'?4.3:1.9));
    for(const name of ['DoorLeft','DoorRight'])assert.ok(root.getObjectByName(name)?.children.length,'missing real articulated entry');
  }
  const scene=new THREE.Scene(),traffic=createTraffic(scene,models);
  const batches:THREE.InstancedMesh[]=[];scene.traverse(o=>{if(o instanceof THREE.InstancedMesh)batches.push(o);});
  assert.ok(batches.length<=37,'one shared draw per material plus four light and distance batches');
  const resources=batches.map(mesh=>[mesh.geometry,mesh.material,mesh.instanceMatrix]);
  const matrix=new THREE.Matrix4(),point=new THREE.Vector3();
  const extents=new Map(batches.map(mesh=>{mesh.getMatrixAt(0,matrix);return [mesh,new THREE.Vector3().setFromMatrixScale(matrix)];}));
  const opened=new Set<string>();
  for(const position of [...VEHICLE_DISPLAYS.map(v=>new THREE.Vector3(v.x+v.entryOffset,0,5.55)),new THREE.Vector3(100,0,5)]){
    for(let i=0;i<120;i++)traffic.update(i/60,1/60,position);
    for(const mesh of batches){
      if(mesh.name.startsWith('Wacker Drive'))continue;
      const visible=traffic.vehicles.filter(v=>mesh.name.startsWith(v.kind)&&Math.abs(v.x-position.x)<=FLEET_DETAIL_RADIUS);
      const parked=VEHICLE_DISPLAYS.filter(v=>mesh.name.startsWith(v.kind)).length;
      assert.equal(mesh.count,visible.length+parked);
      for(let k=0;k<visible.length;k++){
        mesh.getMatrixAt(k,matrix);
        const v=visible[k];
        assert.ok(Math.abs(matrix.elements[12]-v.x)<.03,'rendered car drifted from simulated position');
        assert.ok(new THREE.Vector3().setFromMatrixScale(matrix).distanceTo(extents.get(mesh)!)<1e-5);
        assert.ok(Math.abs(matrix.elements[0])<1e-5,'a live traffic door swung open');
      }
      for(let d=0;d<VEHICLE_DISPLAYS.length;d++){
        const display=VEHICLE_DISPLAYS[d];if(!mesh.name.startsWith(display.kind))continue;
        mesh.getMatrixAt(mesh.count-1,matrix);
        if(mesh.name.includes('Door')&&Math.abs(matrix.elements[0])>.05)opened.add(display.kind);
        const p=mesh.geometry.attributes.position;
        for(let i=0;i<p.count;i++){
          point.fromBufferAttribute(p,i).applyMatrix4(matrix);
          const covered=traffic.displayColliders.some(box=>Math.abs(point.x-box.center[0])<=box.half[0]+.025&&Math.abs(point.y-box.center[1])<=box.half[1]+.03&&Math.abs(point.z-box.center[2])<=box.half[2]+.025);
          assert.ok(covered,`${mesh.name} unprotected vertex ${point.toArray()}`);
          assert.ok(point.z<5.7,'door entered the walking tree/bench line');
        }
      }
    }
    assert.deepEqual(batches.map(mesh=>[mesh.geometry,mesh.material,mesh.instanceMatrix]),resources);
  }
  assert.deepEqual([...opened].sort(),['cybertruck','semi'],'both door mechanisms should open');
  traffic.dispose();
});


test('traffic accelerates out of a queue and brakes before reaching a pedestrian',()=>{
  const state:RoadVehicle[]=[{...cab(-22),velocity:7}];
  let previous=state[0].velocity!,brakedBefore=false;
  for(let i=0;i<600;i++){
    const before=state[0].x;stepTraffic(state,1/60,{x:0,z:15.5});
    const velocity=state[0].velocity!;
    if(state[0].x< -8&&velocity<6)brakedBefore=true;
    assert.ok(velocity<=previous+.00001);assert.ok(previous-velocity<=3.5/60+.0001,'ordinary stop used emergency velocity snap');
    assert.ok(state[0].x+state[0].length/2<=-1.2999);assert.ok(state[0].x>=before);previous=velocity;
  }
  assert.ok(brakedBefore,'vehicle stayed at cruise until bumper reached visitor');
  const stopped=state[0].x;stepTraffic(state,1/60,{x:0,z:4});
  assert.ok(state[0].x>stopped&&state[0].x-stopped<.002,'queue restart jumped to cruise speed');
});

test('traffic queues remain separated and frame partition does not change flow',()=>{
  const outcomes:RoadVehicle[][]=[];
  for(const hz of [30,60,120]){
    const state:RoadVehicle[]=[cab(-55),{...cab(-35),kind:'semi',length:17.7,speed:5},cab(-10)];
    for(let i=0;i<hz*16;i++){
      stepTraffic(state,1/hz,{x:20,z:i<hz*8?15.5:4});
      for(let j=0;j<state.length-1;j++)assert.ok(state[j+1].x-state[j].x>=(state[j].length+state[j+1].length)/2+2.999,'queue overlap');
    }
    outcomes.push(state);
  }
  for(const state of outcomes)state.forEach((v,i)=>assert.ok(Math.abs(v.x-outcomes[0][i].x)<1e-8));
  assert.ok(TRAFFIC_RADIUS-17.7/2>600,'recycling can be seen inside camera far plane');
});


test('district uses right-hand road lanes and safe full-length offscreen recycling',()=>{
  const state=createTrafficState();
  for(const vehicle of state)assert.equal(vehicle.lane,vehicle.direction===1?22:15.5,'east/west traffic is on the wrong side');
  const truck:RoadVehicle={kind:'semi',x:TRAFFIC_RADIUS-.01,lane:22,direction:1,speed:5,length:17.7};
  const actors=[truck];const before=truck.x;
  stepTraffic(actors,1/60,{x:0,z:4});
  assert.ok(before-truck.length/2>600&&truck.x+truck.length/2< -600,'truck recycled in the visible camera range');
});

import {createMotor} from '../src/player.ts';
import RAPIER from '@dimforge/rapier3d-compat';

test('road vehicles block front and side approaches and move their existing physics/camera proxies',async()=>{
  const models=Object.fromEntries(await Promise.all(['cybercab','semi','cybertruck'].map(async kind=>[kind,await loadModel(kind)]))) as unknown as WorldAssets;
  const traffic=createTraffic(new THREE.Scene(),models),boxes=traffic.roadColliders;
  assert.equal(boxes.length,42);assert.ok(boxes.every(box=>box.dynamic));
  const references=boxes.map(box=>box.center),proxies=[...traffic.roadCameraObstacles];
  const motor=await createMotor(boxes);
  try{
    for(let frame=0;frame<600;frame++){
      const time=frame/60;traffic.update(time,1/60,motor.position);motor.setColliders(boxes);
      motor.update(1/60,time<2?2.5:time>=6?2:0,time>=2&&time<6?2.875:0);
      for(const box of boxes){
        const gapX=Math.max(0,Math.abs(motor.position.x-box.center[0])-box.half[0]);
        const gapZ=Math.max(0,Math.abs(motor.position.z-box.center[2])-box.half[2]);
        assert.ok(Math.hypot(gapX,gapZ)>.275,`player penetrated road vehicle at ${motor.position.toArray()}`);
      }
      boxes.forEach((box,index)=>{
        assert.equal(box.center,references[index]);assert.equal(traffic.roadCameraObstacles[index],proxies[index]);
        assert.ok(proxies[index].position.distanceTo(new THREE.Vector3(...box.center))<1e-8);
      });
    }
    assert.ok(motor.position.x<6.5,'player walked through the yielded cab nose');
    // Keep the same boxes but move the cars on: their old positions must stop blocking.
    const stopped=motor.position.x;
    for(let frame=0;frame<300;frame++){
      traffic.update(frame/60,1/60,new THREE.Vector3(100,0,4));motor.update(1/60,2,0);
    }
    assert.ok(motor.position.x>stopped+6,'old vehicle physics box remained after traffic moved');
  }finally{motor.dispose();traffic.dispose();}

  const sideTraffic=createTraffic(new THREE.Scene(),models),sideMotor=await createMotor(sideTraffic.roadColliders);
  try{
    for(let i=0;i<900;i++)sideMotor.update(1/60,3,0);
    for(let i=0;i<300;i++)sideMotor.update(1/60,0,3);
    const cabBox=sideTraffic.roadColliders[6];
    assert.ok(sideMotor.position.z<cabBox.center[2]-cabBox.half[2]-.27,'side approach passed through the cab');
  }finally{sideMotor.dispose();sideTraffic.dispose();}
});

test('translating dynamic boxes does not recreate static or road Rapier colliders',async()=>{
  const boxes:Array<import('../src/contracts.ts').CollisionBox>=[
    ...Array.from({length:100},(_,i)=>({center:[i*4,1,100] as [number,number,number],half:[1,1,1] as [number,number,number]})),
    {center:[0,1,-2],half:[2,1,1],dynamic:true},
  ];
  const motor=await createMotor(boxes),original=RAPIER.World.prototype.createCollider;let created=0;
  RAPIER.World.prototype.createCollider=function(...args){created++;return original.apply(this,args);};
  try{
    for(let i=0;i<120;i++){boxes[100].center[0]+=.02;motor.setColliders(boxes);motor.update(1/60,0,0);}
    assert.equal(created,0,'dynamic sync rebuilt the static environment');
  }finally{RAPIER.World.prototype.createCollider=original;motor.dispose();}
});

test('road wheel details stay on their axle and track actual travel in both lanes',async()=>{
  const kinds=['cybercab','semi','cybertruck'] as const;
  const models=Object.fromEntries(await Promise.all(kinds.map(async kind=>[kind,await loadModel(kind)]))) as unknown as WorldAssets;
  const scene=new THREE.Scene(),traffic=createTraffic(scene,models),actors=createTrafficState();
  try {
    traffic.update(1/30,1/30,new THREE.Vector3(0,0,4));
    for(const kind of kinds){
      let marked=0;
      scene.traverse(object=>{
        if(!(object instanceof THREE.InstancedMesh)||!object.name.startsWith(kind))return;
        const axle=object.geometry.getAttribute('_axle');
        if(!axle)return;
        const positions=object.geometry.getAttribute('position');
        for(let i=0;i<axle.count;i++){
          const inverseRadius=axle.getZ(i);
          if(!inverseRadius)continue;
          const radius=1/inverseRadius;
          const offset=Math.hypot(positions.getY(i)-axle.getX(i),positions.getZ(i)-axle.getY(i));
          assert.ok(radius>.3&&radius<.55&&offset<radius,'wheel marking exported off its real axle');
          marked++;
        }
        const travel=object.geometry.getAttribute('wheelTravel');
        assert.ok(travel instanceof THREE.InstancedBufferAttribute);
        const moving=actors.filter(v=>v.kind===kind&&Math.abs(v.x+v.speed*v.direction/30)<=FLEET_DETAIL_RADIUS);
        moving.forEach((v,index)=>assert.ok(Math.abs(travel.getX(index)-v.speed/30)<1e-6));
        if(kind!=='cybercab')assert.equal(travel.getX(object.count-1),0,'parked wheel rotated');
      });
      assert.ok(marked>0,`${kind} lost its rolling wheel details`);
    }
  }finally{traffic.dispose();}

  const queued:RoadVehicle[]=[{...cab(0),velocity:0}];
  for(let i=0;i<60;i++)stepTraffic(queued,1/60,{x:2.35,z:15.5});
  assert.equal(queued[0].odometer,0,'blocked wheels crept through a stop');
  stepTraffic(queued,1/30,{x:0,z:4});
  assert.ok(queued[0].odometer!>0&&Math.abs(queued[0].odometer!-queued[0].x)<1e-8);
  const wrapped:RoadVehicle[]=[cab(TRAFFIC_RADIUS-.01)];
  stepTraffic(wrapped,1/30,{x:0,z:4});
  assert.ok(wrapped[0].x<0&&Math.abs(wrapped[0].odometer!-7/30)<1e-7,'district wrap spun the wheel through the map');
});

test('each distant vehicle matches the exported ride height, silhouette and rolling axles through both detail thresholds',async()=>{
  const kinds=['cybercab','semi','cybertruck'] as const;
  const assets=Object.fromEntries(await Promise.all(kinds.map(async kind=>[kind,await loadModel(kind)]))) as unknown as WorldAssets;
  for(const kind of kinds){
    const model=assets[kind],near=new THREE.Box3().setFromObject(model);
    const geometry=roadProfile(kind);geometry.computeBoundingBox();
    const far=geometry.boundingBox!,p=geometry.attributes.position;
    assert.ok(p.count/3<=425);
    assert.ok(Math.abs(far.min.y)<.001&&Math.abs(far.max.y-near.max.y)<.007);
    assert.ok(Math.abs(far.min.z-near.min.z)<.061&&Math.abs(far.max.z-near.max.z)<.061);
    const actual=new Set<number>();
    model.traverse(o=>{
      if(!(o instanceof THREE.Mesh))return;
      const a=o.geometry.getAttribute('_axle');
      if(a)for(let i=0;i<a.count;i++)if(a.getZ(i)>0)actual.add(a.getY(i));
    });
    assert.equal(HUBS[kind].length,actual.size);
    for(const axle of actual){
      assert.ok(HUBS[kind].some(h=>Math.abs(axle-h)<.001));
      for(const side of [-1,1]){
        let onGround=false;
        for(let i=0;i<p.count;i++)if(p.getX(i)*side>.7&&Math.abs(p.getZ(i)-axle)<.001&&Math.abs(p.getY(i))<.001)onGround=true;
        assert.ok(onGround,kind+' tyre missed hub '+axle);
      }
    }
    geometry.dispose();
  }
  const scene=new THREE.Scene(),fleet=createTraffic(scene,assets);
  const batched=scene.getObjectByName('Wacker Drive · distant fleet') as THREE.BatchedMesh;
  const player=new THREE.Vector3(0,0,4),matrix=new THREE.Matrix4();
  try{
    assert.equal(batched.instanceCount,fleet.vehicles.length);
    for(const low of [false,true]){
      const radius=low?64:FLEET_DETAIL_RADIUS;
      fleet.setLowQuality(low);
      for(const kind of kinds){
        const i=fleet.vehicles.findIndex(v=>v.kind===kind),v=fleet.vehicles[i];
        const close=scene.children.flatMap(o=>o.children).find(o=>o.name.startsWith(kind+' shared traffic')) as THREE.InstancedMesh;
        for(const gap of [-.1,.1,410-radius-.01,410-radius+.01,.1,-.1]){
          const x=v.x+radius+gap;
          fleet.update(0,0,player,x,0,v.lane);
          assert.equal(batched.getVisibleAt(i),gap>0&&radius+gap<410);
          if(batched.getVisibleAt(i)){
            batched.getMatrixAt(i,matrix);
            assert.ok(Math.abs(matrix.elements[12]-v.x)<.0001&&Math.abs(matrix.elements[14]-v.lane)<.0001);
          }
          let copies=0;
          for(let k=0;k<close.count;k++){
            close.getMatrixAt(k,matrix);
            if(Math.abs(matrix.elements[12]-v.x)<.03&&Math.abs(matrix.elements[14]-v.lane)<.03)copies++;
          }
          assert.equal(copies,Number(gap<0),kind+' detail handover');
        }
      }
    }
  }finally{fleet.dispose();}
});

test('cab roof, wheel arches and deck hold their outline at the detail switch', async()=>{
  const near=await loadModel('cybercab');
  near.updateMatrixWorld();
  const far=new THREE.Mesh(roadProfile('cybercab'));
  const bounds=new THREE.Box3().setFromObject(near);
  const proxy=new THREE.Box3().setFromObject(far);
  assert.ok(Math.abs(bounds.max.x-proxy.max.x)<.03);
  const ray=new THREE.Raycaster();
  ray.ray.direction.set(0,-1,0);
  for(const x of [-.864,-.75,-.575,-.2,.2,.575,.75,.864]){
    for(let i=-21;i<=21;i++){
      ray.ray.origin.set(x,3,i/10);
      const close=ray.intersectObject(near)[0],distant=ray.intersectObject(far)[0];
      assert.ok(close&&distant,'visible hole above the wheelbase');
      assert.ok(Math.abs(close.point.y-distant.point.y)<.08,`roof jump at ${x}, ${i/10}`);
    }
  }
  far.geometry.dispose();far.material.dispose();
});
