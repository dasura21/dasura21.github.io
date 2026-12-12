import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type {CollisionBox} from '../src/contracts.ts';
import {createMotor} from '../src/player.ts';
import {createAvatar} from '../src/avatar.ts';
import {loadCharacter} from './load-character.ts';
import {sampleJump,GRAVITY,JUMP_SPEED,PREPARATION_TIME} from '../src/jump.ts';

test('stationary Space jump prepares without lifting, follows gravity, rejects double jumps and lands',async()=>{
  const motor=await createMotor([],true);const initial=motor.position.y;
  try{
    assert.equal(motor.jump(),true);assert.equal(motor.jump(),false);
    for(let i=0;i<8;i++){
      motor.update(1/60,0,0);assert.ok(Math.abs(motor.position.y-initial)<.001,'preparation produced an upward sweep/elevator');
      assert.ok(motor.grounded);assert.equal(motor.jump(),false);
    }
    let apex=0,airFrames=0;
    for(let i=0;i<112;i++){
      motor.update(1/60,0,0);apex=Math.max(apex,motor.position.y-initial);
      if(!motor.grounded){airFrames++;assert.equal(motor.jump(),false);}
      assert.ok(motor.position.y>=initial-.0001,'jump crossed the floor');
    }
    assert.ok(Math.abs(apex-JUMP_SPEED**2/(2*GRAVITY))<.003,`wrong apex ${apex}`);
    assert.ok(airFrames>=47&&airFrames<=50);assert.ok(motor.grounded);
    assert.ok(Math.abs(motor.position.y-initial)<.001);assert.equal(motor.verticalVelocity,0);
    assert.equal(motor.jump(),true,'landing did not re-arm jump');
    motor.stop();for(let i=0;i<60;i++)motor.update(1/60,0,0);
    assert.ok(motor.grounded&&Math.abs(motor.position.y-initial)<.001,'an interrupted queued jump fired later');
  }finally{motor.dispose();}
});

test('jump timing/trajectory are independent of 30, 60 and 120 Hz display partitions',async()=>{
  const states=[];
  for(const hz of [30,60,120]){
    const motor=await createMotor([],true);motor.jump();let apex=0;
    try{
      for(let i=0;i<hz*2;i++){motor.update(1/hz,4.6,0);apex=Math.max(apex,motor.position.y);}
      assert.ok(apex>.84&&apex<.85);assert.ok(motor.grounded);states.push(motor.position.clone());
      motor.reset();assert.ok(motor.grounded);assert.equal(motor.verticalVelocity,0);assert.equal(motor.preparation,0);
    }finally{motor.dispose();}
  }
  for(const state of states)assert.ok(state.distanceTo(states[0])<1e-5,'display rate changed the physics');
});

test('jump capsule cannot cross a thin wall or ceiling; hitting the ceiling begins descent',async()=>{
  const ceiling=await createMotor([{center:[0,2.25,4],half:[5,.1,5]}],true);
  const wall=await createMotor([{center:[1.5,1.5,4],half:[.05,3,8]}],true);
  try{
    ceiling.jump();wall.jump();let apex=0,descending=false;
    for(let i=0;i<150;i++){
      ceiling.update(1/60,0,0);wall.update(1/60,4.6,0);
      apex=Math.max(apex,ceiling.position.y);descending ||=ceiling.verticalVelocity<-.1;
      assert.ok(ceiling.position.y+1.88<2.15,'head/capsule crossed ceiling');
      assert.ok(wall.position.x<1.151,'airborne capsule crossed wall');
    }
    assert.ok(apex>.2&&apex<.26&&descending);assert.ok(ceiling.grounded&&wall.grounded);
  }finally{ceiling.dispose();wall.dispose();}
});

test('jump can land on a low solid prop and falls back to the infinite ground after stepping off',async()=>{
  const motor=await createMotor([{center:[1.3,.2,4],half:[.5,.2,1]}],true);
  try{
    motor.jump();for(let i=0;i<120;i++)motor.update(1/60,i<45?1.7:0,0);
    assert.ok(motor.grounded);assert.ok(motor.position.y>.40&&motor.position.y<.43,`missed prop ${motor.position.toArray()}`);
    for(let i=0;i<180;i++)motor.update(1/60,1.7,0);
    assert.ok(motor.grounded&&motor.position.y<.032,'hovered after leaving prop');
  }finally{motor.dispose();}
});

test('jump pose extends before landing, keeps skinned shoes above pavement and finishes upright',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
  const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh,point=new THREE.Vector3();
  let airborneFrames=0,lowest=Infinity;
  try{
    for(let i=0;i<360;i++){
      const time=i/120,state=sampleJump(time);avatar.root.position.y=state.height;
      avatar.animate(time,0,0,{acceleration:0,turnRate:0,...state,heightAboveGround:state.height});
      avatar.root.updateMatrixWorld(true);soles.skeleton.update();let minimum=Infinity;
      for(let v=0;v<soles.geometry.attributes.position.count;v++){
        soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);minimum=Math.min(minimum,point.y);
      }
      lowest=Math.min(lowest,minimum);if(state.height>.2&&minimum>.2)airborneFrames++;
    }
    assert.ok(lowest>-.004,`shoe crossed floor: ${lowest}`);assert.ok(airborneFrames>50);
    assert.ok(Math.abs(avatar.root.getObjectByName('Spine')!.rotation.x)<.001,'landing left a leaning pose');
    assert.ok(avatar.root.getObjectByName('Pelvis')!.position.y>.96,'landing left a crouched pose');
    assert.equal(sampleJump(PREPARATION_TIME/2).preparation,1);
  }finally{avatar.dispose();}
});

test('a flat tread holds speed, blocks the next riser and releases at the edge',async()=>{
  const box:CollisionBox={center:[23.8,.2,-57],half:[1.25,.2,2.8],tread:true};
  const motor=await createMotor([box],true);
  try{
    for(const z of [-56.87,-57,-57.25])for(const x of [25.3551,25.5,25.76,26,26.2]){
      motor.reset({x,z});motor.jump();
      let steady=0;
      for(let i=0;i<88;i++){
        const old=motor.position.x;
        motor.update(1/60,-1.7,0);
        if(i>58&&motor.position.x<24.9){
          steady++;
          const speed=(old-motor.position.x)*60;
          assert.ok(Math.abs(speed-1.7)<.002,`stalled at x=${old} with speed ${speed}`);
          assert.ok(motor.grounded&&Math.abs(motor.position.y-.415)<.003);
        }
      }
      assert.ok(steady>14);
    }
    motor.setColliders([box,{center:[21.3,.4,-57],half:[1.25,.4,2.8],tread:true}]);
    motor.reset({x:25.5,z:-57});motor.jump();
    for(let i=0;i<120;i++)motor.update(1/60,i<59?-4.6:0,0);
    assert.ok(Math.abs(motor.position.x-22.855)<.002&&Math.abs(motor.position.y-.415)<.003);
    for(let i=0;i<150;i++)motor.update(1/60,1.7,0);
    assert.ok(motor.grounded&&motor.position.y<.031,'leaving the tread should release its support');
  }finally{motor.dispose();}
});

test('one late press launches only after contact and never survives an interruption',async()=>{
  const motor=await createMotor([],true);
  try{
    for(const action of ['finish','too early','ascending','stop','reset','preparing']){
      motor.reset();
      motor.requestJump();
      let launches=0,landedAt=-1,next=-1;
      for(let i=0;i<145;i++){
        const tick=action==='preparing'?6:action==='ascending'?18:action==='too early'?47:53;
        if(i===tick){
          motor.requestJump();
          motor.requestJump();
          if(action==='stop')motor.stop();
          if(action==='reset')motor.reset();
        }
        const supported=motor.grounded;
        motor.update(1/60,0,0);
        if(!supported&&motor.grounded&&landedAt<0)landedAt=i;
        if(supported&&!motor.grounded){
          if(++launches===2)next=i;
        }
      }
      assert.equal(launches,action==='finish'?2:1,action);
      if(action==='finish')assert.ok(landedAt>53&&next-landedAt===6,'missing landing load');
      assert.ok(motor.grounded);
    }
  }finally{motor.dispose();}
});

test('early jumps release the rounded lip without storing a backward launch',async()=>{
  const first:CollisionBox={center:[23.8,.2,-57],half:[1.25,.2,2.8],tread:true};
  const stair:CollisionBox={center:[21.3,.4,-57],half:[1.25,.4,2.8],tread:true};
  const motor=await createMotor([first,stair],true);
  try{
    for(const [x,speed,delay] of [[25.76,.68,6],[25.76,.425,24],[26.55,1.7,6],[28,4.6,6],[23.34,.85,5]]){
      for(const release of [58,65,180,360]){
        motor.reset({x,z:-57});
        for(let t=0;t<24;t++)motor.update(1/60,0,0);
        let touched=-1,backward=0,fall=0;
        for(let t=0;t<release+65;t++){
          if(t===delay)motor.requestJump();
          const before=motor.position.x;
          motor.update(1/60,t<release?-speed:0,0);
          if(t>delay+20&&motor.grounded&&touched===-1)touched=t-delay;
          backward=Math.max(backward,(motor.position.x-before)*60);
          fall=Math.min(fall,motor.verticalVelocity);
        }
        const details=JSON.stringify({x,speed,delay,release,touched,backward,fall});
        assert.ok(motor.grounded&&touched>45&&touched<90,details);
        assert.ok(fall>-5&&backward<2.2,details);
        assert.ok(motor.jump(),'the next jump must work after landing');
      }
    }
  }finally{motor.dispose();}
});
