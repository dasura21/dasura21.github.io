import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {createStudio,frameStudy,rates} from '../src/studio.ts';
import {loadCharacter} from './load-character.ts';

test('the studio faces front and can freeze and step the real controller at any playback rate',async t=>{
  const study=await createStudio(new THREE.Scene(),await loadCharacter());
  const {walker}=study;
  t.after(()=>walker.dispose());
  assert.equal(walker.facing,0);
  study.setMotion('walk');
  for(let i=0;i<120;i++)study.play(1/60);
  for(const rate of rates){
    study.rate=rate;
    const initial=walker.renderPosition.clone(),phase=walker.phase;
    study.paused=true;
    for(let i=0;i<90;i++)study.play(1/60);
    assert.deepEqual(walker.renderPosition,initial);
    assert.equal(walker.phase,phase);
    for(let i=0;i<60;i++)study.step();
    assert.ok(study.paused);
    assert.ok(Math.abs(walker.renderPosition.z-initial.z-1.70)<.0001);
    study.paused=false;
    const start=walker.renderPosition.z;
    for(let i=0;i<60;i++)study.play(1/60);
    assert.ok(Math.abs(walker.renderPosition.z-start-1.70*rate)<.0001);
  }
  study.turn();
  for(let i=0;i<120;i++)study.step();
  assert.ok(Math.abs(walker.facing-Math.PI/2)<.002);
  assert.ok(walker.renderPosition.x>2.5);
});

test('the last planted shoe rolls instead of travelling with the root before a running jump',async t=>{
  const root=await loadCharacter(),study=await createStudio(new THREE.Scene(),root);
  const {walker}=study;
  t.after(()=>walker.dispose());
  const mesh=root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const p=new THREE.Vector3();
  study.setMotion('run');
  for(let i=0;i<120;i++)study.step();
  walker.jump();
  for(let i=0;i<8;i++)study.step();
  for(let j=0;j<2;j++){
    root.updateMatrixWorld(true);mesh.skeleton.update();
    let min=Infinity,vertex=0;
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
      if(p.y<min){vertex=i;min=p.y;}
    }
    assert.ok(min<.005);
    const before=mesh.getVertexPosition(vertex,p).applyMatrix4(mesh.matrixWorld).clone();
    study.step();root.updateMatrixWorld(true);mesh.skeleton.update();
    mesh.getVertexPosition(vertex,p).applyMatrix4(mesh.matrixWorld);
    assert.ok(Math.hypot(p.x-before.x,p.z-before.z)<.004,'material point dragged during lift');
  }
  study.step();
  assert.ok(walker.renderPosition.y>.09);
});

test('the entire running shoe stays in the studio frame through a jump and a turn',async t=>{
  const root=await loadCharacter(),study=await createStudio(new THREE.Scene(),root);
  const {walker}=study;
  t.after(()=>walker.dispose());
  const shoe=root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const camera=new THREE.PerspectiveCamera(32,1,.04,40),point=new THREE.Vector3();
  study.setMotion('run');
  for(let i=0;i<145;i++){
    if(i===58)walker.jump();
    if(i===121)study.turn();
    study.step();
    root.updateMatrixWorld(true);shoe.skeleton.update();
    const bounds=new THREE.Box3();
    for(let j=0;j<shoe.geometry.attributes.position.count;j++){
      bounds.expandByPoint(shoe.getVertexPosition(j,point).applyMatrix4(shoe.matrixWorld));
    }
    for(const aspect of [.64,1,2.1,3])for(const crop of ['feet','body'] as const)for(const angle of [0,.55,Math.PI/2,Math.PI]){
      camera.aspect=aspect;camera.updateProjectionMatrix();
      frameStudy(camera,walker.renderPosition,angle,crop);
      camera.updateMatrixWorld();
      for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
        point.set(x,y,z).project(camera);
        assert.ok(Math.max(Math.abs(point.x),Math.abs(point.y))<=1,
          `cropped at frame ${i}, ${angle} rad, ${aspect}, ${crop}, ${point.toArray()}`);
      }
    }
  }
});

test('a running turn can lock a footprint without dropping the pelvis or ankle in one frame',async t=>{
  const root=await loadCharacter(),study=await createStudio(new THREE.Scene(),root);
  t.after(()=>study.walker.dispose());
  study.setMotion('run');study.rate=.25;
  for(let i=0;i<1114;i++)study.play(1/120);
  study.turn();
  const joints=['Pelvis','Ankle_R','Ankle_L'].map(name=>root.getObjectByName(name)!);
  const p=new THREE.Vector3(),last=joints.map(bone=>bone.getWorldPosition(p).y);
  for(let i=0;i<660;i++){
    study.play(1/120);
    joints.forEach((joint,index)=>{
      const y=joint.getWorldPosition(p).y;
      assert.ok(Math.abs(y-last[index])<(index?.015:.007),`${joint.name} snapped at frame ${i}`);
      last[index]=y;
    });
  }
});
