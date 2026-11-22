import test from 'node:test';
import assert from 'node:assert/strict';
import {launchPose,LAUNCH_CYCLE} from '../src/launch.ts';

test('Starship repeats ascent, return and tower catch without teleporting at phase boundaries',()=>{
  for(const boundary of [0,8,14,34,44,70,78,LAUNCH_CYCLE]){
    const before=launchPose(boundary-.0001),after=launchPose(boundary+.0001);
    for(const key of ['height','drift','tilt','flame','arms'] as const)assert.ok(Math.abs(before[key]-after[key])<.001,`${key} jumps at ${boundary}`);
  }
  assert.equal(launchPose(0).height,8);assert.ok(launchPose(34).height>200);
  assert.equal(launchPose(72).phase,'Catch');assert.equal(launchPose(85).phase,'Secured');
  assert.deepEqual(launchPose(0),launchPose(LAUNCH_CYCLE));
  for(let time=0;time<LAUNCH_CYCLE;time+=.1){
    const pose=launchPose(time);assert.ok(pose.height>=8&&pose.height<=258);
    assert.ok(pose.arms>=0&&pose.arms<=1);assert.ok(pose.flame>=0&&pose.flame<=1);
  }
});

import * as THREE from 'three';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createLaunchSite} from '../src/launch.ts';
import type {WorldAssets} from '../src/assets.ts';

test('exported Blender spacecraft and catch arms complete the cycle without adding scene objects',async()=>{
  const assets={} as WorldAssets;
  for(const name of ['starship','tower'] as const){
    const bytes=await readFile(new URL(`../public/models/${name}.glb`,import.meta.url));
    assets[name]=(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
  }
  const scene=new THREE.Scene(),system=createLaunchSite(scene,assets),player=new THREE.Vector3();
  const initial:THREE.Object3D[]=[];scene.traverse(object=>initial.push(object));
  const ship=scene.getObjectByName('Active Starship')!,booster=scene.getObjectByName('Recovery booster')!;
  system.update(0,0,player);
  const docked=ship.position.clone().sub(booster.position);
  system.update(50,0,player);
  assert.ok(ship.position.x-booster.position.x>50,'upper stage did not depart the booster');
  assert.ok(ship.position.y-booster.position.y>docked.y+70);
  assert.ok(ship.getObjectByName('Upper stage plume')!.visible);
  system.update(70,0,player);
  assert.equal(booster.position.y,8);
  assert.ok(ship.position.y-booster.position.y>docked.y+20,'stages returned together');
  system.update(89,0,player);
  assert.ok(ship.position.clone().sub(booster.position).distanceTo(docked)<1e-6);
  assert.equal(ship.getObjectByName('Upper stage plume')!.visible,false);
  const left=scene.getObjectByName('CatchArmLeft')!;
  system.update(20,0,player);assert.ok(left.position.x<-2,'tower arms failed to clear for launch');
  system.update(85,0,player);assert.ok(Math.abs(left.position.x)<1e-10,'tower arms failed to close for capture');
  for(let time=0;time<180;time+=.5){system.update(time,.5,player);scene.updateMatrixWorld(true);scene.traverse(object=>assert.ok(object.matrixWorld.elements.every(Number.isFinite)));}
  const after:THREE.Object3D[]=[];scene.traverse(object=>after.push(object));assert.deepEqual(after,initial);
});

test('actual Blender hull and flap cross-sections clear the opening catch arms throughout flight',async()=>{
  const assets={} as WorldAssets;
  for(const name of ['starship','tower'] as const){
    const bytes=await readFile(new URL(`../public/models/${name}.glb`,import.meta.url));
    assets[name]=(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
  }
  const scene=new THREE.Scene(),system=createLaunchSite(scene,assets),player=new THREE.Vector3();
  const ship=scene.getObjectByName('Active Starship')!;
  const arms=['CatchArmLeft','CatchArmRight'].map(name=>scene.getObjectByName(name)!);
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),crossing=new THREE.Vector3();
  const ray=new THREE.Raycaster(),direction=new THREE.Vector3();
  const collisionMeshes:THREE.Mesh[]=[];[ship,scene.getObjectByName('Recovery booster')!].forEach(stage=>stage.traverse(object=>{if(object instanceof THREE.Mesh&&!(object.material instanceof THREE.MeshBasicMaterial)){collisionMeshes.push(object);for(const mat of Array.isArray(object.material)?object.material:[object.material])mat.side=THREE.DoubleSide;}}));
  const booster=scene.getObjectByName('Recovery booster')!;
  for(let time=0;time<=90;time+=.5){
    system.update(time,.5,player);scene.updateMatrixWorld(true);
    for(const arm of arms){
      const armBox=new THREE.Box3().setFromObject(arm,true),slice=new THREE.Box3();
      for(const stage of [ship,booster])stage.traverse(object=>{
        if(!(object instanceof THREE.Mesh)||object.material instanceof THREE.MeshBasicMaterial)return;
        const points=object.geometry.getAttribute('position'),indices=object.geometry.index;
        for(let i=0;i<(indices?.count??points.count);i+=3){
          for(const [v,offset] of [[a,0],[b,1],[c,2]] as const)v.fromBufferAttribute(points,indices?indices.getX(i+offset):i+offset).applyMatrix4(object.matrixWorld);
          if(Math.max(a.y,b.y,c.y)<armBox.min.y||Math.min(a.y,b.y,c.y)>armBox.max.y)continue;
          for(const v of [a,b,c])if(v.y>=armBox.min.y&&v.y<=armBox.max.y)slice.expandByPoint(v);
          for(const [v,w] of [[a,b],[b,c],[c,a]])for(const y of [armBox.min.y,armBox.max.y]){
            if((v.y<y&&w.y>y)||(w.y<y&&v.y>y))slice.expandByPoint(crossing.lerpVectors(v,w,(y-v.y)/(w.y-v.y)));
          }
        }
      });
      if(slice.intersectsBox(armBox)){
        // A merged diagonal brace and catch pad have a loose combined AABB.
        // Resolve those candidates against the actual GLB triangle surfaces.
        arm.traverse(object=>{
          if(!(object instanceof THREE.Mesh))return;
          const points=object.geometry.getAttribute('position'),indices=object.geometry.index;
          for(let i=0;i<(indices?.count??points.count);i+=3){
            for(const [v,offset] of [[a,0],[b,1],[c,2]] as const)v.fromBufferAttribute(points,indices?indices.getX(i+offset):i+offset).applyMatrix4(object.matrixWorld);
            for(const [v,w] of [[a,b],[b,c],[c,a]]){
              direction.subVectors(w,v);const length=direction.length();if(length<1e-6)continue;
              ray.set(v,direction.divideScalar(length));ray.near=.00001;ray.far=length-.00001;
              assert.equal(ray.intersectObjects(collisionMeshes,false).length,0,`ship hull/flaps overlap ${arm.name} at t=${time}`);
            }
          }
        });
      }
    }
  }
});
