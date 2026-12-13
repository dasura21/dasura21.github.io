import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {AVENUES,CROSSINGS,DISTRICTS,NORTH,SOUTH,STREETS,closestStreet,roadClearance} from '../src/streets.ts';
import {canvasDocument} from './canvas-fixture.ts';
import {createWorld} from '../src/world.ts';
import {createMotor} from '../src/player.ts';

function build(){
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:canvasDocument});
  try{return createWorld(new Scene());}
  finally{if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');}
}

test('All avenues share a connected survey, with four motor bridges and the original pedestrian crossings',()=>{
  for(const x of AVENUES){
    for(const z of [...NORTH,...SOUTH,18.5])assert.ok(roadClearance(x,z)>=7);
    assert.equal(roadClearance(x,-32)>5,CROSSINGS.includes(x));
    assert.ok(roadClearance(x,42)>7);
    assert.ok(roadClearance(x,-201)>7);
  }
  for(const mark of DISTRICTS){
    assert.ok(roadClearance(mark.x,mark.z)<0);
    assert.ok(closestStreet(mark).name);
  }
  assert.ok(roadClearance(2000,18.5)>6);
});

test('Actual traffic lanes are clear of solid walls, towers and trees after streaming',()=>{
  const w=build();
  const conflicts=new Set<string>();
  for(const r of STREETS){
    for(const lane of [-2.92,2.92])for(let s=Math.max(-390,r.lo);s<=Math.min(457,r.hi);s+=4){
      const x=r.east?s:r.axis+lane,z=r.east?r.axis+lane:s;
      if(s===Math.max(-390,r.lo)||s%32===0)w.update(0,0,new Vector3(x,0,z));
      for(const {center:[a,y,b],half:[u,h,v],dynamic} of w.colliders){
        if(dynamic||y-h>1.3||y+h<.08)continue;
        if(Math.abs(x-a)<u+1.17&&Math.abs(z-b)<v+1.17)conflicts.add(r.name+' near '+a+','+b);
      }
    }
  }
  assert.deepEqual([...conflicts],[]);
});

test('Rapier can walk south out of Wacker and north through the old rear skyline',async()=>{
  const w=build();
  for(const [z,sign] of [[26,1],[-70,-1]]){
    const motor=await createMotor(w.colliders,false,[31,0,z]);
    try{
      for(let i=0;i<980;i++)motor.update(1/30,0,sign*9);
      assert.ok((motor.position.z-z)*sign>251,'blocked at '+motor.position.toArray());
      assert.ok(Math.abs(motor.position.y-.03)<.002);
    }finally{motor.dispose();}
  }
});
