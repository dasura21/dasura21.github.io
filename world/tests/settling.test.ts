import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createAvatar} from '../src/avatar.ts';
import {loadCharacter} from './load-character.ts';

test('stopping at varied walk/run phases repositions both feet into a balanced upright stand',async()=>{
  for(const speed of [1.7,4.6])for(const extraFrames of [0,7,15,23,31,42,58,73]){
    const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
    const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
    const point=new THREE.Vector3(),ankles=['Ankle_R','Ankle_L'].map(name=>avatar.root.getObjectByName(name)!);
    let time=0;
    try{
      for(let i=0;i<240+extraFrames;i++){
        avatar.root.position.z+=speed/120;avatar.animate(time+=1/120,speed,speed/120);
      }
      const stopped=avatar.root.position.clone();
      for(let i=0;i<180;i++){
        avatar.animate(time+=1/120,0,0,{acceleration:-4,turnRate:0});
        avatar.root.updateMatrixWorld(true);soles.skeleton.update();let minimum=Infinity;
        for(let v=0;v<soles.geometry.attributes.position.count;v++){
          soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);minimum=Math.min(minimum,point.y);
        }
        assert.ok(minimum>-.004,'a settling foot crossed the floor');
      }
      assert.ok(avatar.root.position.equals(stopped),'settling moved the player motor/root');
      for(const ankle of ankles){
        ankle.getWorldPosition(point);assert.ok(Math.abs(point.z-stopped.z+.025)<.001,'foot remained stranded in mid-stride');
        assert.ok(point.y>.103&&point.y<.107,'settled shoe hovered');
      }
      const spine=avatar.root.getObjectByName('Spine')!,pelvis=avatar.root.getObjectByName('Pelvis')!;
      assert.ok(Math.abs(spine.rotation.x)<.001,'stopped torso retains forward/braking lean');
      assert.ok(pelvis.position.y>.96&&Math.abs(pelvis.position.z)<.001,'body failed to rise into neutral');
    }finally{avatar.dispose();}
  }
});

test('idle does not repeatedly lift already settled feet; restarting interrupts the settle without a teleport',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;let time=0;
  const ankle=avatar.root.getObjectByName('Ankle_R')!,point=new THREE.Vector3();
  try{
    for(let i=0;i<360;i++){
      avatar.animate(time+=1/120,0,0);avatar.root.updateMatrixWorld(true);ankle.getWorldPosition(point);
      assert.ok(Math.abs(point.z+.025)<.001&&Math.abs(point.y-.105)<.001,'idle invented repositioning steps');
    }
    for(let i=0;i<240;i++){avatar.root.position.z+=1.7/120;avatar.animate(time+=1/120,1.7,1.7/120);}
    for(let i=0;i<35;i++)avatar.animate(time+=1/120,0,0);
    avatar.root.updateMatrixWorld(true);ankle.getWorldPosition(point);const before=point.clone();
    avatar.root.position.z+=.003;avatar.animate(time+=1/120,.36,.003);avatar.root.updateMatrixWorld(true);ankle.getWorldPosition(point);
    assert.ok(point.distanceTo(before)<.04,`restart popped a foot: ${point.distanceTo(before)}`);
    avatar.reset();avatar.animate(time+=1/120,0,0);assert.ok(avatar.root.getObjectByName('Pelvis')!.position.y>.96);
  }finally{avatar.dispose();}
});

test('running has a visibly stronger torso lean and higher two-foot flight than walking',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
  const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh,point=new THREE.Vector3();
  let peakFlight=0;
  try{
    for(let i=0;i<720;i++){
      avatar.root.position.z+=4.6/120;avatar.animate(i/120,4.6,4.6/120);avatar.root.updateMatrixWorld(true);soles.skeleton.update();
      let minimum=Infinity;
      for(let v=0;v<soles.geometry.attributes.position.count;v++){soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);minimum=Math.min(minimum,point.y);}
      if(i>240)peakFlight=Math.max(peakFlight,minimum);
    }
    assert.ok(avatar.root.getObjectByName('Spine')!.rotation.x>.27,'running torso is still upright');
    assert.ok(peakFlight>.08,`running remains flat-footed: ${peakFlight}`);
  }finally{avatar.dispose();}
});
