import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createResearchLab,RESEARCH_EXHIBIT} from '../src/research.ts';
import {createMotor} from '../src/player.ts';

test('research station has a reachable approach, solid bench, and bounded animation resources',async()=>{
  const scene=new THREE.Scene(),lab=createResearchLab(scene);
  assert.equal(RESEARCH_EXHIBIT.id,'research');assert.ok(RESEARCH_EXHIBIT.link?.includes('/research/'));
  let initial=0;lab.root.traverse(()=>initial++);
  const motor=await createMotor(lab.colliders);
  try{
    for(let i=0;i<1160;i++)motor.update(1/60,3,0);
    assert.ok(Math.abs(motor.position.x-58)<.1);
    assert.ok(motor.position.distanceTo(new THREE.Vector3(...RESEARCH_EXHIBIT.position))<4.2,'visitor cannot reach the exhibit prompt');
    for(let i=0;i<300;i++)motor.update(1/60,0,-2);
    assert.ok(motor.position.z>-2.1,'visitor walked through the protected lab bench');
    for(let i=0;i<1000;i++){lab.update(i/30);lab.setMood(i%2);}
    let final=0;lab.root.traverse(()=>final++);assert.equal(final,initial);
  }finally{motor.dispose();}
});
