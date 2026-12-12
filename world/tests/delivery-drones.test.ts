import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createDeliverySimulation, createDeliveryDrones, droneSegmentClear, DELIVERY_ROUTES, DRONE_RADIUS, DRONE_VERTICAL_RADIUS, deliveryPoints } from '../src/delivery-drones.ts';
import { RAIL_LINES, sampleRail, createTransit } from '../src/transit.ts';
import {loadModel} from './load-model.ts';
import type {WorldAssets} from '../src/assets.ts';
import {createMotor} from '../src/player.ts';

test('delivery sweep catches thin obstacles and every elevated rail tube',()=>{
  assert.equal(droneSegmentClear([0,7.8,0],[20,7.8,0],[{center:[10,7.8,0],half:[.005,.1,.1]}]),false);
  assert.equal(droneSegmentClear([0,7.8,0],[20,7.8,0],[{center:[10,7.8,DRONE_RADIUS+.11],half:[.005,.1,.1]}]),true);
  for(const line of RAIL_LINES){
    const p=sampleRail(line,20).position;
    assert.equal(droneSegmentClear([p.x,p.y+1.45,p.z-8],[p.x,p.y+1.45,p.z+8],[]),false,line.name);
  }
  const obstructed=createDeliverySimulation([{center:[-38,4,-4],half:[.1,.1,.1]}]);
  assert.equal(obstructed.drones[0].valid,false);
  const original=obstructed.drones[0].position.clone();
  for(let i=0;i<120;i++)obstructed.step(1/60,new THREE.Vector3());
  assert.deepEqual(obstructed.drones[0].position,original,'blocked route must not fly through an obstacle');
});

test('delivery cycle picks up, transports, drops and returns without teleporting',()=>{
  const sim=createDeliverySimulation([]),player=new THREE.Vector3(1000,0,1000);
  const carrying=new Set<number>(),dropped=new Set<number>(),returned=new Set<number>();
  const previous=sim.drones.map(drone=>drone.position.clone());
  for(let tick=0;tick<120*60;tick++){
    sim.step(1/60,player);
    sim.drones.forEach((drone,i)=>{
      assert.ok(drone.position.distanceTo(previous[i])<=5/60+.011,'movement exceeded maximum speed');previous[i].copy(drone.position);
      if(drone.carrying&&drone.phase==='outbound')carrying.add(i);
      if(drone.delivered&&!drone.carrying)dropped.add(i);
      if(drone.deliveries>0&&drone.phase==='pickup')returned.add(i);
      for(let j=0;j<i;j++)assert.ok(drone.position.distanceTo(sim.drones[j].position)>2*DRONE_RADIUS,'delivery fleet collided');
    });
  }
  assert.equal(carrying.size,3);assert.equal(dropped.size,3);assert.equal(returned.size,3);
  assert.ok(sim.drones.every(drone=>drone.deliveries>=2));
});

test('occupied landing pad causes an airborne hold and delivery resumes after clearance',()=>{
  const sim=createDeliverySimulation([], [DELIVERY_ROUTES[0]]),drone=sim.drones[0];
  const player=new THREE.Vector3(...drone.route.pickup).setY(0);
  // Block the return landing only after the parcel has left the ground pad.
  player.set(1000,0,1000);
  while(drone.phase!=='drop')sim.step(1/60,player);
  player.set(drone.route.pickup[0],0,drone.route.pickup[2]);
  for(let i=0;i<60*50;i++)sim.step(1/60,player);
  assert.equal(drone.phase,'return');assert.equal(drone.waiting,true);assert.ok(drone.deliveries>0);
  assert.ok(drone.position.y>drone.route.pickup[1]+1);
  player.set(1000,0,1000);
  for(let i=0;i<60*30;i++)sim.step(1/60,player);
  assert.ok(drone.deliveries>0);
});

test('parcel renderer keeps fixed geometry and batches through repeated delivery cycles',()=>{
  const scene=new THREE.Scene(),delivery=createDeliveryDrones(scene,[]),player=new THREE.Vector3(1000,0,1000);
  const batches=delivery.root.children as THREE.InstancedMesh[];
  assert.equal(batches.length,10);assert.equal(delivery.colliders.length,6);
  const geometries=batches.map(mesh=>mesh.geometry),counts=batches.map(mesh=>mesh.count);
  for(let i=0;i<60*120;i++)delivery.update(1/60,player);
  assert.deepEqual(batches.map(mesh=>mesh.geometry),geometries);assert.deepEqual(batches.map(mesh=>mesh.count),counts);
  assert.ok(delivery.simulation.drones.every(drone=>drone.deliveries>=2));
  delivery.dispose();assert.equal(scene.children.length,0);
});

test('collision envelope contains actual rotor, latch and carried-parcel vertices through every yaw',()=>{
  const delivery=createDeliveryDrones(new THREE.Scene(),[]),player=new THREE.Vector3(1000,0,1000);
  const parts=[
    ['Delivery drone bodies',1],['Delivery drone arms and parcel latches',6],
    ['Delivery drone rotors',4],['Delivery drone navigation lamps',1],
    ['Persistent delivery parcels',1],['Parcel tape',1],
  ] as const;
  const matrix=new THREE.Matrix4(),vertex=new THREE.Vector3();
  try{
    for(let degrees=0;degrees<360;degrees+=2){
      delivery.simulation.drones.forEach(drone=>{drone.yaw=degrees*Math.PI/180;drone.carrying=true;drone.parcelPosition.copy(drone.position).setY(drone.position.y-.46);drone.parcelYaw=drone.yaw;});
      delivery.update(0,player);
      for(const [name,count] of parts){
        const mesh=delivery.root.getObjectByName(name) as THREE.InstancedMesh;
        const positions=mesh.geometry.getAttribute('position');
        for(let drone=0;drone<3;drone++)for(let part=0;part<count;part++){
                    mesh.getMatrixAt(drone*count+part,matrix);
          for(let i=0;i<positions.count;i++){
            vertex.fromBufferAttribute(positions,i).applyMatrix4(matrix).sub(delivery.simulation.drones[drone].position);
            assert.ok(Math.max(Math.abs(vertex.x),Math.abs(vertex.z))<=DRONE_RADIUS+1e-5,`${name} escapes horizontal sweep at ${degrees} degrees: ${vertex.toArray()}`);
            assert.ok(Math.abs(vertex.y)<=DRONE_VERTICAL_RADIUS+1e-5,`${name} escapes vertical sweep`);
            assert.ok(vertex.length()<=DRONE_RADIUS+1e-5,`${name} escapes spherical rail clearance`);
          }
        }
      }
    }
  }finally{delivery.dispose();}
});

test('delivery corridors clear actual rendered rail decks, piers, hoops and train bounds',async()=>{
  const scene=new THREE.Scene(),transit=createTransit(scene,{train:await loadModel('train')} as WorldAssets);
  transit.update(0,0,new THREE.Vector3());scene.updateMatrixWorld(true);
  const matrix=new THREE.Matrix4(),worldMatrix=new THREE.Matrix4(),bounds=new THREE.Box3();
  const center=new THREE.Vector3(),half=new THREE.Vector3();let checked=0;
  const segments=DELIVERY_ROUTES.flatMap(route=>{
    const points=deliveryPoints(route);
    return points.slice(1).map((end,index)=>[points[index],end] as const);
  });
  scene.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||object.name==='Rail-following neon exposure trails')return;
    // The single gangway mesh merges three distant lines; its overall AABB
    // fills the empty air between them. Check each actual triangle instead.
    if(object.name==='Flexible carriage gangways'){
      const positions=object.geometry.getAttribute('position'),indices=object.geometry.index;
      const point=new THREE.Vector3();
      for(let start=0;start<(indices?.count??positions.count);start+=3){
        bounds.makeEmpty();
        for(let j=0;j<3;j++){point.fromBufferAttribute(positions,indices?indices.getX(start+j):start+j).applyMatrix4(object.matrixWorld);bounds.expandByPoint(point);}
        bounds.getCenter(center);bounds.getSize(half).multiplyScalar(.5);
        const box={center:center.toArray() as [number,number,number],half:half.toArray() as [number,number,number]};
        for(const [a,b] of segments)assert.ok(droneSegmentClear(a,b,[box]),'gangway triangle crosses a corridor');
      }
      return;
    }
    object.geometry.computeBoundingBox();
    for(let instance=0;instance<(object instanceof THREE.InstancedMesh?object.count:1);instance++){
      if(object instanceof THREE.InstancedMesh){object.getMatrixAt(instance,matrix);worldMatrix.multiplyMatrices(object.matrixWorld,matrix);}
      else worldMatrix.copy(object.matrixWorld);
      bounds.copy(object.geometry.boundingBox!).applyMatrix4(worldMatrix);
      bounds.getCenter(center);bounds.getSize(half).multiplyScalar(.5);
      const box={center:center.toArray() as [number,number,number],half:half.toArray() as [number,number,number]};
      for(const [start,end] of segments)assert.ok(droneSegmentClear(start,end,[box]),`${object.name} crosses a delivery corridor`);
      checked++;
    }
  });
  assert.ok(checked>1900,'must inspect the rendered rail instance fleet, including its supports');
});


test('persistent parcels retain their identity, scale and continuous position through every handoff',()=>{
  const delivery=createDeliveryDrones(new THREE.Scene(),[]),player=new THREE.Vector3(1000,0,1000);
  const parcels=delivery.root.getObjectByName('Persistent delivery parcels') as THREE.InstancedMesh;
  assert.equal(parcels.count,3);
  const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();
  const previous=delivery.simulation.drones.map(drone=>drone.parcelPosition.clone());
  const released=new Set<number>(),returning=new Set<number>();
  for(let tick=0;tick<60*180;tick++){
    delivery.update(1/60,player);
    for(let i=0;i<3;i++){
      parcels.getMatrixAt(i,matrix);matrix.decompose(position,rotation,scale);
      assert.ok(position.distanceTo(previous[i])<=5/60+.001,'parcel teleported during a transfer');
      assert.ok(Math.abs(scale.x-.46)<1e-6&&Math.abs(scale.y-.4)<1e-6&&Math.abs(scale.z-.42)<1e-6,'parcel disappeared or was regenerated at another instance');
      previous[i].copy(position);
      const drone=delivery.simulation.drones[i];
      if(drone.phase==='drop'&&drone.position.y>drone.route.drop[1]+.7){released.add(i);assert.ok(Math.abs(position.y-(drone.route.drop[1]-.46))<1e-5);}
      if(drone.phase==='return'&&drone.carrying)returning.add(i);
    }
  }
  assert.equal(released.size,3);assert.equal(returning.size,3);
  DELIVERY_ROUTES.forEach((route,i)=>assert.ok(Math.abs(route.drop[1]-.69-[4.5,9,15.5][i])<1e-8));
  delivery.dispose();
});


test('multilevel decks meet their building faces and parcels rest on the lit landing surface',()=>{
  const delivery=createDeliveryDrones(new THREE.Scene(),[]);
  const decks=delivery.root.getObjectByName('Parcel transfer decks') as THREE.InstancedMesh;
  const rims=delivery.root.getObjectByName('Parcel pad illuminated rims') as THREE.InstancedMesh;
  const anchors=delivery.root.getObjectByName('Facade platform brackets and wall anchors') as THREE.InstancedMesh;
  const matrix=new THREE.Matrix4(),bounds=new THREE.Box3();
  for(const mesh of [decks,rims,anchors])mesh.geometry.computeBoundingBox();
  for(let i=0;i<3;i++){
    const route=DELIVERY_ROUTES[i];
    decks.getMatrixAt(i*2+1,matrix);bounds.copy(decks.geometry.boundingBox!).applyMatrix4(matrix);
    assert.ok(Math.abs(bounds.max.z-route.wallZ)<1e-5,'balcony does not meet its host facade');
    assert.ok(Math.abs(bounds.max.y-[4.5,9,15.5][i])<1e-5);
    for(let side=0;side<2;side++){
      anchors.getMatrixAt(i*6+3+side,matrix);bounds.copy(anchors.geometry.boundingBox!).applyMatrix4(matrix);
      assert.ok(Math.abs(bounds.max.z-route.wallZ)<1e-5,'wall anchor floats away from the building');
    }
    for(let end=0;end<2;end++){
      rims.getMatrixAt(i*2+end,matrix);bounds.copy(rims.geometry.boundingBox!).applyMatrix4(matrix);
      const landing=end?route.drop:route.pickup;
      assert.ok(Math.abs(landing[1]-.46-.2-bounds.max.y)<1e-5,'parcel floats above or sinks through its landing surface');
    }
  }
  delivery.dispose();
});

test('pickup plinth stops the actual player capsule outside a returned drone’s rotors',async()=>{
  const delivery=createDeliveryDrones(new THREE.Scene(),[]),far=new THREE.Vector3(1000,0,1000);
  const drone=delivery.simulation.drones[0];
  for(let frame=0;frame<6000&&!(drone.deliveries>0&&drone.phase==='pickup');frame++)delivery.update(1/60,far);
  assert.ok(drone.deliveries>0&&drone.phase==='pickup','must inspect the real return heading');
  const motor=await createMotor(delivery.colliders);
  try{
    // Approach the first pickup from its east side, then keep walking against
    // its physical plinth. The original narrow pedestal exposed turned rotors.
    for(let i=0;i<700;i++)motor.update(1/60,-3,0);
    for(let i=0;i<160;i++)motor.update(1/60,0,-3);
    for(let i=0;i<180;i++)motor.update(1/60,-2,0);
    assert.ok(Math.abs(motor.position.z-drone.position.z)<.001);
    assert.ok(motor.position.x>drone.position.x&&motor.position.x<drone.position.x+2);
    const rotors=delivery.root.getObjectByName('Delivery drone rotors') as THREE.InstancedMesh;
    const matrix=new THREE.Matrix4(),vertex=new THREE.Vector3();
    for(let rotor=0;rotor<4;rotor++){
      rotors.getMatrixAt(rotor,matrix);
      for(let i=0;i<rotors.geometry.attributes.position.count;i++){
        vertex.fromBufferAttribute(rotors.geometry.attributes.position,i).applyMatrix4(matrix);
        const capsuleY=THREE.MathUtils.clamp(vertex.y,motor.position.y+.29,motor.position.y+.29+1.12);
        const distance=Math.hypot(vertex.x-motor.position.x,vertex.y-capsuleY,vertex.z-motor.position.z);
        assert.ok(distance>=.29,`returned rotor penetrates visitor capsule by ${.29-distance} m`);
      }
    }
  }finally{motor.dispose();delivery.dispose();}
});

test('a running jump from each side cannot land inside a courier or its parcel',async()=>{
  const locker=createDeliveryDrones(new THREE.Scene(),[]);
  for(const {pickup:[x,,z]} of DELIVERY_ROUTES)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const start:[number,number,number]=[x-3.5*dx,0,z-3.5*dz];
    const motor=await createMotor(locker.colliders,true,start);
    try{
      motor.jump();
      let apex=0;
      for(let i=0;i<120;i++){
        motor.update(1/60,dx*4.6,dz*4.6);
        apex=Math.max(apex,motor.position.y);
        assert.ok(Math.hypot(x-motor.position.x,z-motor.position.z)>DRONE_RADIUS+.285);
      }
      assert.ok(apex>.8&&motor.position.y<.05);
    }finally{motor.dispose();}
  }
  locker.dispose();
});
