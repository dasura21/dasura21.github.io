import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createEndlessDistrict, CITY_TILE_WIDTH, CITY_POOL_SIZE } from '../src/endless.ts';
import { createMotor } from '../src/player.ts';

function fixture(){
  const scene=new THREE.Scene(), material=new THREE.MeshStandardMaterial();
  const district=createEndlessDistrict(scene,{stone:material,shade:material,pavement:material,asphalt:material,glass:material,windows:material,steel:material,dark:material,leaves:material,trunk:material,warm:material});
  return {scene,district,dispose(){district.dispose();material.dispose();}};
}

test('district recycling keeps graphics bounded and camera boxes aligned with physics',()=>{
  const {scene,district,dispose}=fixture();
  try {
    const objects:THREE.Object3D[]=[];scene.traverse(object=>objects.push(object));
    const meshes=objects.filter((object):object is THREE.Mesh=>object instanceof THREE.Mesh);
    const geometries=meshes.map(mesh=>mesh.geometry);
    const initial=district.colliders;
    assert.equal(district.update(new THREE.Vector3(20,0,4)),false);
    assert.equal(district.colliders,initial,'walking within a tile rebuilt collision state');
    let maximum=0;
    for(const x of [-5000,-2000,-133,-66,0,66,133,2000,5000]){
      district.update(new THREE.Vector3(x,0,4));
      maximum=Math.max(maximum,district.colliders.length);
      assert.equal(district.centreTile,Math.floor((x+CITY_TILE_WIDTH/2)/CITY_TILE_WIDTH));
      const after:THREE.Object3D[]=[];scene.traverse(object=>after.push(object));
      assert.deepEqual(after,objects,'streaming allocated scene objects');
      assert.deepEqual(meshes.map(mesh=>mesh.geometry),geometries,'streaming allocated geometry');
      const bounds=new THREE.Box3();
      for(const proxy of district.cameraObstacles){
        bounds.setFromObject(proxy);
        const center=bounds.getCenter(new THREE.Vector3()),half=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
        assert.ok(district.colliders.some(box=>center.distanceTo(new THREE.Vector3(...box.center))<1e-7&&half.distanceTo(new THREE.Vector3(...box.half))<1e-7),'camera obstacle detached from its physical building');
      }
      assert.ok(district.colliders.some(box=>box.center[0]<x-CITY_TILE_WIDTH*2));
      assert.ok(district.colliders.some(box=>box.center[0]>x+CITY_TILE_WIDTH*2));
    }
    assert.ok(maximum>0&&maximum%CITY_POOL_SIZE===0,'far-away pool should contain a fixed number of identical tile collider sets');
  } finally {dispose();}
});

test('real capsule movement crosses the former edge and multiple streamed seams',async()=>{
  const {district,dispose}=fixture();
  const motor=await createMotor(district.colliders);
  try {
    for(let i=0;i<4200;i++){
      if(district.update(motor.position))motor.setColliders(district.colliders);
      motor.update(1/60,5.6,0);
    }
    assert.ok(motor.position.x>390,`eastward exploration stopped at ${motor.position.x}`);
    assert.ok(Math.abs(motor.position.z-4)<1e-5);
    assert.ok(Math.abs(motor.position.y-.03)<1e-5);
    // Water protection still works in the streamed tile after crossing several seams.
    for(let i=0;i<360;i++)motor.update(1/60,0,-5.6);
    assert.ok(motor.position.z>-9.4,`player crossed the river edge at ${motor.position.z}`);
  }finally{motor.dispose();dispose();}
});
