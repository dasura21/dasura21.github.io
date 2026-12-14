import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {DetailView} from '../src/detail-view.ts';
import {frameReward} from '../src/photo.ts';
import {createTraffic,VEHICLE_DISPLAYS} from '../src/traffic.ts';
import {loadModel} from './load-model.ts';
import type {WorldAssets} from '../src/assets.ts';
import {reflectInRiver} from '../src/river-layer.ts';

test('phone detail runs preserve instance colours and restore after tree changes, cuts and a quality switch',()=>{
  const view=new DetailView(),camera=new THREE.PerspectiveCamera(61,390/844,.12,600);
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),87);
  const group=new THREE.Group();group.position.set(30,0,-60);group.add(mesh);
  const colour=new THREE.Color(),matrix=new THREE.Matrix4();
  const load=(seed:number)=>{
    mesh.count=87;mesh.visible=true;
    for(let i=0;i<mesh.count;i++){
      mesh.setMatrixAt(i,matrix.makeRotationY(i*.164).setPosition((i-43)*2,.1*seed,0));
      mesh.setColorAt(i,colour.setRGB((i+seed)/100,.2,.4));
    }
    view.register(mesh);
  };
  for(const seed of [0,6]){
    load(seed);
    const full=mesh.instanceMatrix.array.slice(),colours=mesh.instanceColor!.array.slice();
    for(let turn=0;turn<32;turn++){
      camera.rotation.set(0,turn*.19635,0);
      const frustum=view.prepare(camera,true)!;
      const seen=new Set<number>();
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);mesh.getColorAt(i,colour);
        const id=matrix.elements[12]/2+43;
        assert.ok(Math.abs(colour.r-(id+seed)/100)<1e-6);
        seen.add(id);
      }
      assert.equal(mesh.visible,mesh.count>0);
      if(turn===0)assert.ok(mesh.count>0&&mesh.count<60);
      if(turn===16)assert.equal(mesh.count,0);
      for(let i=0;i<87;i++){
        const p=new THREE.Vector3((i-43)*2+30,.1*seed,-60);
        if(frustum.containsPoint(p))assert.ok(seen.has(i),'a visible instance disappeared');
      }
    }
    view.prepare(camera,false);
    assert.equal(mesh.count,87);
    assert.deepEqual(mesh.instanceMatrix.array,full);assert.deepEqual(mesh.instanceColor!.array,colours);
  }
  reflectInRiver(mesh);view.register(mesh);view.prepare(camera,true);
  assert.equal(mesh.count,87,'reflection layer was trimmed to the primary camera');
});

test('turning around at the curb restores nearby bodies, wheel travel and doors in the same frame',async()=>{
  const assets=Object.fromEntries(await Promise.all(['cybertruck','semi','cybercab'].map(async k=>[k,await loadModel(k)]))) as unknown as WorldAssets;
  const scene=new THREE.Scene(),fleet=createTraffic(scene,assets),view=new DetailView();
  const camera=new THREE.PerspectiveCamera(61,390/844,.12,600);
  const truck=VEHICLE_DISPLAYS[0];
  const visitor=new THREE.Vector3(truck.x,0,5.55);
  camera.position.set(truck.x,1.67,8.7);
  fleet.setLowQuality(true);
  try{
    for(let i=0;i<45;i++)fleet.update(i/30,1/30,visitor,visitor.x,0,visitor.z,true);
    const saved=fleet.roadColliders.map(item=>[...item.center]);
    for(const angle of [Math.PI,0,-Math.PI,0]){
      camera.rotation.set(0,angle,0);
      fleet.pack(view.prepare(camera,true)!);
      const bounds=new THREE.Matrix4();let doors=0,trim=0;
      scene.traverse(obj=>{
        if(!(obj instanceof THREE.InstancedMesh)||!obj.name.startsWith('cybertruck'))return;
        if(angle===0){
          assert.ok(obj.visible&&obj.count>0);
          obj.getMatrixAt(obj.count-1,bounds);
          if(obj.name.includes('Door')&&Math.abs(bounds.elements[0])>.05)doors++;
          if(obj.geometry.hasAttribute('wheelTravel')){
            assert.equal(obj.geometry.getAttribute('wheelTravel').getX(obj.count-1),0);
            trim++;
          }
        }else assert.equal(obj.count,0,'off-camera truck still submitted');
      });
      if(angle===0)assert.ok(doors>0&&trim>0);
      assert.deepEqual(fleet.roadColliders.map(item=>item.center),saved);
    }
  }finally{fleet.dispose();}
});

test('the garden reward frames the open flower and David in both orientations',()=>{
  const p=new THREE.Vector3();
  for(const aspect of [16/9,1191/854,1,.81,390/844,320/740]){
    const camera=new THREE.PerspectiveCamera(aspect<.8?61:55,aspect,.12,600);
    frameReward(camera,'garden');camera.updateMatrixWorld();
    for(const [x,z,yMin,yMax] of [[11,-57,.05,4.7],[16.3,-57,1.6,3.58]]){
      for(const y of [yMin,yMax])for(let i=0;i<20;i++){
        const radius=x===11?2.85:.99,theta=Math.PI*i/10;
        p.set(x+Math.cos(theta)*radius,y,z+Math.sin(theta)*radius).project(camera);
        assert.ok(Math.abs(p.x)<.97&&Math.abs(p.y)<.94&&Math.abs(p.z)<1,'crop at '+aspect+' '+p.toArray());
      }
    }
  }
});

test('The pier can turn away from downtown and see the trains and river return on the same frame',async()=>{
  const {build}=await import('./course-setup.ts');
  const scene=new THREE.Scene(),world=build(scene);
  const camera=new THREE.PerspectiveCamera(61,390/844,.12,600);
  const river=scene.children.find(o=>o.name.startsWith('Continuous Riverwalk'))!;
  const rail=scene.children.find(o=>o.name.includes('elevated rail loops'))!;
  const origin=new THREE.Vector3(),eye=new THREE.Vector3(364,33,-267);
  world.setLowQuality(true);
  world.update(0,0,origin,0,eye);
  camera.position.copy(eye);
  const colliders=world.colliders;
  for(let i=0;i<2;i++){
    camera.lookAt(364,40,-345);world.prepareView(camera);
    assert.equal(rail.visible,false,'trains are behind the camera');
    assert.equal(river.visible,false,'recycled banks are behind the camera');
    assert.equal(world.colliders,colliders);
    camera.lookAt(0,14,-30);world.prepareView(camera);
    assert.ok(rail.visible&&river.visible);
  }
  // Far out on Wacker even a new reflection cannot bring back a retired train.
  eye.set(1000,2,22);world.update(1,0,origin,1,eye);
  camera.position.copy(eye);camera.lookAt(960,1,-25);
  world.setLowQuality(false);world.prepareView(camera);
  assert.ok(!rail.visible&&river.visible);
  eye.set(45,2,294);world.update(2,0,origin,2,eye);
  camera.position.copy(eye);camera.lookAt(45,3,388);world.prepareView(camera);
  assert.ok(!rail.visible&&!river.visible);
  eye.set(42,3,8);world.update(3,0,origin,3,eye);
  camera.position.copy(eye);camera.lookAt(42,1,-30);world.prepareView(camera);
  assert.ok(rail.visible&&river.visible);
});

test('Recycled banks keep the mirror, local shadows and all visible pieces when turning across a seam',async()=>{
  const {build}=await import('./course-setup.ts');
  const scene=new THREE.Scene(),world=build(scene);
  const camera=new THREE.PerspectiveCamera(61,390/844,.12,600);
  const river=scene.children.find(o=>o.name.startsWith('Continuous Riverwalk'))!;
  const meshes=river.children.filter((o):o is THREE.InstancedMesh=>o instanceof THREE.InstancedMesh);
  const pose=new THREE.Matrix4(),bounds=new THREE.Box3(),frustum=new THREE.Frustum();
  const full=meshes.reduce((n,m)=>n+m.count,0);
  const key=(m:THREE.Matrix4)=>m.elements.join(',');
  world.setLowQuality(true);
  for(const x of [0,75,-221,540]){
    const p=new THREE.Vector3(x,2,-7);
    world.update(x+300,0,p);
    const original=meshes.map(m=>Array.from({length:m.count},(_,i)=>{m.getMatrixAt(i,pose);return pose.clone();}));
    assert.equal(original.flat().length,full,'district lost instances at seam');
    camera.position.copy(p);
    for(let j=0;j<8;j++){
      const angle=j*Math.PI/4;
      camera.lookAt(x+12*Math.cos(angle),1,-7+12*Math.sin(angle));
      world.prepareView(camera);
      frustum.setFromProjectionMatrix(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse));
      if(!j)assert.ok(meshes.reduce((n,m)=>n+m.count,0)<full*.85,'all rear districts submitted');
      for(const [i,m] of meshes.entries()){
        const drawn=new Set(Array.from({length:m.visible?m.count:0},(_,k)=>{m.getMatrixAt(k,pose);return key(pose);}));
        if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();
        for(const matrix of original[i]){
          if(!matrix.determinant())continue;
          bounds.copy(m.geometry.boundingBox!).applyMatrix4(matrix);
          const direct=frustum.intersectsBox(bounds);
          const shadow=m.castShadow&&bounds.distanceToPoint(p)<115;
          const bottom=bounds.min.y;
          bounds.min.y=-1.1-bounds.max.y;bounds.max.y=-1.1-bottom;
          if(direct||shadow||frustum.intersectsBox(bounds))assert.ok(drawn.has(key(matrix)),`lost piece at ${x} facing ${j}`);
        }
      }
    }
  }
  world.setLowQuality(false);world.prepareView(camera);
  assert.equal(meshes.reduce((n,m)=>n+m.count,0),full);
});
