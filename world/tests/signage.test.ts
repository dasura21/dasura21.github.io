import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWayfindingSign,createDistrictWayfinding} from '../src/signage.ts';

test('station names have raised geometry and district recycling reuses every sign resource',()=>{
  const sign=createWayfindingSign('CHICAGO','BLUE LINE',8,'#7dbaff');
  const letters=sign.getObjectByName('Raised station lettering') as THREE.Mesh;
  letters.geometry.computeBoundingBox();
  const b=letters.geometry.boundingBox!;
  assert.ok(b.max.z-b.min.z>=.03,'station title has become a flat plane');
  assert.ok(b.max.x-b.min.x<7.8,'title exceeds its housing');
  const scene=new THREE.Scene(),district=createDistrictWayfinding(scene);
  const initial:THREE.Object3D[]=[],geometries=new Set<THREE.BufferGeometry>();
  scene.traverse(object=>{initial.push(object);if(object instanceof THREE.Mesh)geometries.add(object.geometry);});
  const names=new Set<string>();
  for(let centre=-75;centre<=75;centre++){
    district.update(centre);
    const after:THREE.Object3D[]=[];scene.traverse(object=>{after.push(object);if(object instanceof THREE.Mesh)assert.ok(geometries.has(object.geometry));});
    assert.deepEqual(after,initial,'walking rebuilt the sign pool');
    let visible=0;scene.traverseVisible(object=>{if(object.name.startsWith('Station sign')){names.add(object.name);visible++;}});
    assert.ok(visible<=3,'distant signs exceed the visible district budget');
  }
  assert.equal(names.size,8,'repeated districts must expose all Chicago station names');
  district.dispose();assert.equal(scene.children.length,0);
});
