import {canvasDocument} from './canvas-fixture.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createWorld } from '../src/world.ts';
import { DELIVERY_ROUTES } from '../src/delivery-drones.ts';
import { createMotor } from '../src/player.ts';

test('delivery canopy stops the camera ray but preserves walking clearance underneath', async () => {
  // Canvas is used only to make sign textures, not for this geometry regression.
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:canvasDocument});
  try {
    const scene = new THREE.Scene();
    const world = createWorld(scene);
    scene.updateMatrixWorld(true);
    const origin = new THREE.Vector3(-25, 1.48, 2);
    const desiredCamera = new THREE.Vector3(-20.6215, 4.6585, 2);
    const direction = desiredCamera.clone().sub(origin);
    const ray = new THREE.Raycaster(origin, direction.clone().normalize(), 0, direction.length());
    const hit = ray.intersectObjects(world.cameraObstacles, true)[0];
    assert.ok(hit, 'camera ray passed through the canopy roof');
    assert.ok(hit.distance > 4.8 && hit.distance < 5.2, `unexpected roof distance ${hit.distance}`);

    // Walk from spawn to the exact canopy reproduction position using real physics.
    const motor = await createMotor(world.colliders);
    try {
      for (let i = 0; i < 500; i++) motor.update(1 / 60, -3, 0);
      for (let i = 0; i < 60; i++) motor.update(1 / 60, 0, -2);
      assert.ok(Math.abs(motor.position.x + 25) < 0.1, `blocked before canopy: x=${motor.position.x}`);
      assert.ok(Math.abs(motor.position.z - 2) < 0.1, `roof blocked walking: z=${motor.position.z}`);
    } finally { motor.dispose(); }
  } finally {
    if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('actual central district permits every delivery drone to collect and drop a parcel',()=>{
  const oldDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:canvasDocument});
  try{
    const scene=new THREE.Scene(),world=createWorld(scene);
    const root=scene.getObjectByName('Obstacle-aware parcel delivery')!;
    assert.ok(root,'delivery fleet missing from world');
    const bodies=root.getObjectByName('Delivery drone bodies') as THREE.InstancedMesh;
    const parcels=root.getObjectByName('Persistent delivery parcels') as THREE.InstancedMesh;
    const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();
    const carried=new Set<number>(),dropped=new Set<number>();
    const originalChildren=root.children.length;
    const player=new THREE.Vector3(0,0,5);
    for(let frame=0;frame<120*30;frame++){
      world.update(frame/30,1/30,player);
      for(let i=0;i<3;i++){
        bodies.getMatrixAt(i,matrix);position.setFromMatrixPosition(matrix);
        if(position.y>4){
          parcels.getMatrixAt(i,matrix);matrix.decompose(position,rotation,scale);
          if(scale.x>.4&&position.y>3.5)carried.add(i);
        }
        parcels.getMatrixAt(i,matrix);matrix.decompose(position,rotation,scale);
        if(scale.x>.4&&Math.abs(position.y-(DELIVERY_ROUTES[i].drop[1]-.46))<.001)dropped.add(i);
      }
    }
    assert.equal(carried.size,3,'one or more actual world routes failed validation or never picked up');
    assert.equal(dropped.size,3,'one or more actual world routes never reached the delivery pad');
    assert.equal(root.children.length,originalChildren);
  }finally{
    if(oldDocument)Object.defineProperty(globalThis,'document',oldDocument);else Reflect.deleteProperty(globalThis,'document');
  }
});

import {loadModel} from './load-model.ts';
import type {WorldAssets} from '../src/assets.ts';

test('assembled world registers the road fleet’s colliders and keeps them synchronized with streamed camera obstacles',async()=>{
  const names=['cybercab','cybertruck','semi','train','starship','tower','drone','architecture','nature'] as const;
  const assets=Object.fromEntries(await Promise.all(names.map(async name=>[name,await loadModel(name)]))) as unknown as WorldAssets;
  const scene=new THREE.Scene(),world=createWorld(scene,assets);
  const road=world.colliders.filter(box=>box.dynamic);
  assert.equal(world.cityTraffic.length,30);
  assert.equal(road.length,42+world.cityTraffic.length,'moving vehicles are not registered in the walkable world');
  const initial=road.map(box=>box.center[0]);
  for(let i=0;i<60;i++)world.update(i/60,1/60,new THREE.Vector3(0,0,4));
  assert.ok(road.some((box,i)=>box.center[0]!==initial[i]),'world left road collision boxes at spawn');
  world.update(2,0,new THREE.Vector3(200,0,4));
  assert.deepEqual(world.colliders.filter(box=>box.dynamic),road,'streaming lost or duplicated dynamic boxes');
  for(let i=0;i<road.length;i++){
    const proxy=scene.getObjectByName(`Road vehicle collision ${i}`)!;
    assert.ok(world.cameraObstacles.includes(proxy),'moving vehicle does not block camera');
    assert.ok(proxy.position.distanceTo(new THREE.Vector3(...road[i].center))<1e-8);
  }
});

test('the visitor can cross Wabash Bridge and jump up all four lookout terraces',async()=>{
  const world=createWorld(new THREE.Scene());
  const motor=await createMotor(world.colliders,true);
  try {
    const move=(x:number,z:number,frames:number)=>{
      for(let i=0;i<frames;i++)motor.update(1/60,x,z);
    };
    move(3,0,620);move(0,-3,1240);
    assert.ok(Math.abs(motor.position.z+57)<1,JSON.stringify(motor.position));
    move(-3,0,150);
    for(let tier=1;tier<=4;tier++){
      assert.ok(motor.jump());
      move(-3,0,60);move(0,0,30);
      assert.ok(Math.abs(motor.position.y-.4*tier)<.07,'terrace '+tier+' landing '+motor.position.y);
    }
  } finally {motor.dispose();}
});

test('walk-offs and jumps under an awning touch pavement before a queued rebound',async()=>{
  const world=createWorld(new THREE.Scene());
  const motor=await createMotor(world.colliders,true);
  try{
    for(const [x,z] of [[18.8,-54.75],[23.8,-54.75],[-110,5.43]])for(const rebound of [false,true]){
      motor.reset({x,z});
      const awning=x<0;
      if(awning)motor.requestJump();
      let queued=false,contacts=0;
      for(let i=0;i<130;i++){
        const before=motor.grounded;
        if(rebound&&!queued&&!before&&motor.verticalVelocity<0&&motor.position.y<.28){
          motor.requestJump();queued=true;
        }
        motor.update(1/60,0,awning?0:1.7);
        if(!before&&motor.grounded){
          contacts++;
          assert.ok(Math.abs(motor.position.y-.03)<.002,'early ground at '+motor.position.toArray());
        }
      }
      assert.equal(contacts,rebound?2:1,'contacts at '+x+','+z);
    }
  }finally{motor.dispose();}
});
