import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {posePortrait,stageModel} from '../src/showroom.ts';
import {loadModel} from './load-model.ts';

test('inspection resets the world transform of a posed character before framing it',async()=>{
  const original=await loadModel('character');
  original.position.set(10.8,.03,-7.74);
  original.rotation.y=Math.PI-1.34;
  original.updateMatrixWorld(true);
  const copy=posePortrait(original).root;
  const face=copy.getObjectByName('Common__Grey_blue_iris')!;
  copy.updateMatrixWorld(true);
  assert.ok(new THREE.Box3().setFromObject(face,true).min.z>.07,'the portrait opens backwards');
  const {frame}=stageModel(copy);
  frame.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(frame,true);
  const center=box.getCenter(new THREE.Vector3());
  assert.ok(Math.abs(center.x)<.01&&Math.abs(center.z)<.01,'cloned skeleton was framed at its outdoor position');
  assert.ok(Math.abs(box.max.y-1)<.01&&Math.abs(box.min.y)<.01);
  assert.equal(original.position.x,10.8);
});

test('optimized drone retains the airframe, four assemblies and skids within its mobile budget',async()=>{
  const model=await loadModel('drone');
  const parts=new Map<string,THREE.BufferGeometry>();
  let triangles=0;
  model.traverse(node=>{
    if(node instanceof THREE.Mesh){
      parts.set(node.material.name,node.geometry);
      triangles+=node.geometry.index.count/3;
    }
  });
  assert.ok(triangles<42000&&parts.size<=7);
  const bounds=new THREE.Box3().setFromObject(model,true);
  assert.ok(Math.abs(bounds.min.y)<.001&&bounds.max.y>1.62);
  for(const x of [-1,1])for(const z of [-1,1]){
    for(const name of ['Blades','Windings','Airframe']){
      const vertices=parts.get(name)!.getAttribute('position');
      const points=[];
      for(let i=0;i<vertices.count;i++){
        const p=new THREE.Vector3().fromBufferAttribute(vertices,i);
        if(p.x*x>0&&p.z*z>0)points.push(p);
      }
      assert.ok(points.length>75,'lost '+name+' in quadrant '+[x,z]);
      if(name==='Airframe'){
        assert.ok(points.some(p=>p.y>1&&p.y<1.14&&p.x*x>.78&&p.z*z>.78),'missing structural arm');
        assert.ok(points.some(p=>p.y<.075&&p.x*x>.41),'missing skid');
      }
      if(name==='Blades')assert.ok(points.some(p=>Math.max(Math.abs(p.x),Math.abs(p.z))>1.45));
    }
  }
});
