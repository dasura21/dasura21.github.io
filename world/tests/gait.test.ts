import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {gaitParameters,footPath} from '../src/gait.ts';
import {createAvatar} from '../src/avatar.ts';
import {loadCharacter} from './load-character.ts';
import {measureGait} from '../art/analyze-locomotion.ts';
import {sweepShoes} from '../art/analyze-shoes.ts';
import {createWalker} from '../src/player.ts';

test('walking has double support and running has a flight phase at a plausible cadence',()=>{
  const walk=gaitParameters(1.7),run=gaitParameters(4.6);
  assert.ok(walk.duty>.5);assert.ok(run.duty<.5);
  const walkCadence=1.7/walk.stride*120,runCadence=4.6/run.stride*120;
  assert.ok(walkCadence>110&&walkCadence<145);assert.ok(runCadence>175&&runCadence<215);
  for(const [gait,airborne] of [[walk,false],[run,true]] as const){
    const bothClear=[.43,.93].every(phase=>footPath(phase,gait.duty,gait.stride,gait.run).lift>.015);
    assert.equal(bothClear,airborne);
  }
  for(let speed=0;speed<6;speed+=.01){const a=gaitParameters(speed),b=gaitParameters(speed+.01);assert.ok(Math.abs(a.duty-b.duty)<.003);}
});
test('actual skinned running feet both leave the ground and settle into a grounded walk',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
  const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh,point=new THREE.Vector3();
  let flightFrames=0,groundedWalkFrames=0;
  try{
    for(let i=0;i<720;i++){
      const speed=i<360?4.6:1.7;avatar.root.position.z+=speed/120;avatar.animate(i/120,speed,speed/120);
      avatar.root.updateMatrixWorld(true);soles.skeleton.update();let left=Infinity,right=Infinity;
      for(let v=0;v<soles.geometry.attributes.position.count;v++){
        soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);
        if(soles.geometry.attributes.position.getX(v)<0)right=Math.min(right,point.y);else left=Math.min(left,point.y);
      }
      assert.ok(Math.min(left,right)>-.005,'a shoe penetrated the floor');
      if(i>120&&i<360&&Math.min(left,right)>.025)flightFrames++;
      if(i>480&&Math.min(left,right)<.012)groundedWalkFrames++;
    }
    assert.ok(flightFrames>15,`run never entered real flight: ${flightFrames}`);
    assert.ok(groundedWalkFrames>200,'walk lost continuous floor support');
  }finally{avatar.dispose();}
});

test('swing joins stance with continuous position, velocity and acceleration',()=>{
  const epsilon=1e-6;
  for(const speed of [1.7,3.2,4.6]){
    const {run,duty,stride}=gaitParameters(speed);
    for(const boundary of [0,duty]){
      const sample=(offset:number)=>footPath(((boundary+offset)%1+1)%1,duty,stride,run);
      const before=sample(-epsilon),at=sample(0),after=sample(epsilon);
      for(const key of ['z','lift','pitch'] as const){
        assert.ok(Math.abs(after[key]-before[key])<.0001,`${key} jumps at ${boundary}`);
        const left=(at[key]-before[key])/epsilon,right=(after[key]-at[key])/epsilon;
        assert.ok(Math.abs(left-right)<.001,`${key} velocity snaps at ${boundary}`);
        const leftAcceleration=(at[key]-2*before[key]+sample(-2*epsilon)[key])/epsilon**2;
        const rightAcceleration=(sample(2*epsilon)[key]-2*after[key]+at[key])/epsilon**2;
        assert.ok(Math.abs(leftAcceleration-rightAcceleration)<.25,`${key} acceleration jumps at ${boundary}`);
      }
    }
  }
});

test('side-view walking carries the torso forward without straight-knee snaps',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
  const knees=['Knee_R','Knee_L'].map(name=>avatar.root.getObjectByName(name)!);
  const spine=avatar.root.getObjectByName('Spine')!,pelvis=avatar.root.getObjectByName('Pelvis')!;
  const head=avatar.root.getObjectByName('Head')!,headPosition=new THREE.Vector3(),hipPosition=new THREE.Vector3();
  const dt=1/240,previous=[0,0],velocities=[0,0];
  let maxSpeed=0,maxAcceleration=0,minKnee=Infinity;
  try{
    for(let i=0;i<1920;i++){
      avatar.root.position.z+=1.7*dt;avatar.animate(i*dt,1.7,1.7*dt);
      for(let leg=0;leg<2;leg++){
        const angle=knees[leg].rotation.x,velocity=(angle-previous[leg])/dt;
        if(i>480){
          minKnee=Math.min(minKnee,angle);maxSpeed=Math.max(maxSpeed,Math.abs(velocity));
          maxAcceleration=Math.max(maxAcceleration,Math.abs(velocity-velocities[leg])/dt);
        }
        previous[leg]=angle;velocities[leg]=velocity;
      }
      if(i>480){
        assert.ok(spine.rotation.x>.06&&spine.rotation.x<.10,'walk torso must lean gently into travel');
        avatar.root.updateMatrixWorld(true);head.getWorldPosition(headPosition);pelvis.getWorldPosition(hipPosition);
        assert.ok(headPosition.z-hipPosition.z>.02,'upper body remains behind the hips');
      }
    }
    assert.ok(minKnee>.24,'knee hits the full-extension singularity');
    // Old side-view walk measured 54.8 rad/s and 13,158 rad/s² on this same rig.
    assert.ok(maxSpeed<12,`knee speed spike: ${maxSpeed}`);
    assert.ok(maxAcceleration<400,`knee acceleration spike: ${maxAcceleration}`);
  }finally{avatar.dispose();}
});

test('the rendered stride avoids repeated vertical impacts at walking and running speeds', async()=>{
  for(const speed of [1.7,4.6]){
    const sample=await measureGait(speed);
    assert.deepEqual(sample.rootSpeed,[speed,speed]);
    assert.ok(sample.loadingKneeDegrees[1]<(speed<2?28:59),'too much crouch in early stance');
    assert.ok(sample.thighDegrees[1]<(speed<2?40:71),'excessive high-knee pose');
    assert.ok(sample.pelvisAPeak<32,`sharp pelvis acceleration at ${speed} m/s: ${sample.pelvisAPeak}`);
    assert.ok(sample.kneeAngularAPeak<(speed<2?220:900),`sharp knee acceleration: ${sample.kneeAngularAPeak}`);
    assert.ok(sample.shoeClearance[0]>=.004,'sole penetrates its support plane');
  }
});

test('partial thumbstick steps shorten without collapsing the knees or stalling the cadence',async()=>{
  const root=await loadCharacter();
  let speed=0,time=0;
  const input={yaw:0,pitch:0,getMove:()=>({x:0,forward:speed/4.6,run:true})};
  const walker=await createWalker(new THREE.Scene(),root,input);
  const pelvis=root.getObjectByName('Pelvis')!,knee=root.getObjectByName('Knee_R')!;
  try{
    walker.setEnabled(true);
    const hz=120;
    for(speed of [.17,.3,.45,.6,.85,1.2,1.7]){
      walker.reset({x:0,z:0,yaw:-Math.PI});
      for(let i=0;i<2*hz;i++)walker.update(1/hz,time+=1/hz);
      let low=Infinity,high=-Infinity,turns=0,phase=walker.phase,flexion=knee.rotation.x;
      for(let i=0;i<6*hz;i++){
        walker.update(1/hz,time+=1/hz);
        const y=pelvis.position.y,angle=knee.rotation.x;
        low=Math.min(low,y);high=Math.max(high,y);
        assert.ok(angle<65*Math.PI/180,`deep crouch at ${speed} m/s`);
        assert.ok(Math.abs(angle-flexion)*hz<10,`knee speed spike at ${speed} m/s`);
        turns+=(walker.phase-phase+1)%1;
        phase=walker.phase;flexion=angle;
      }
      const stepsPerMinute=turns*2*60/6;
      assert.ok(stepsPerMinute>45&&stepsPerMinute<135,`cadence at ${speed} m/s: ${stepsPerMinute}`);
      assert.ok(high-low<.08&&high-low<speed*.05,`pelvis travel at ${speed} m/s: ${high-low}`);
    }
  }finally{walker.dispose();}
});

test('the landing footprint leaves room for both shoes through a cut or partial stop',async()=>{
  const sweep=await sweepShoes([60],[1.4,1.7,3.9],[45,0],[1.12,1.12+.127*4]);
  assert.equal(sweep.hits,0,JSON.stringify(sweep.first));
});

test('a stopped sprint can turn and restart without a sideways or vertical ankle snap',async()=>{
  const root=await loadCharacter();
  let speed=0,time=0;
  const input={yaw:0,pitch:0,getMove:()=>({x:0,forward:speed/4.6,run:true})};
  const walker=await createWalker(new THREE.Scene(),root,input);
  const ankles=['Ankle_R','Ankle_L'].map(n=>root.getObjectByName(n)!);
  const local=new THREE.Matrix4(),point=new THREE.Vector3();
  try{
    walker.setEnabled(true);
    // Quarter speed in the motion studio resolves a 120 Hz screen at
    // dt=1/480. A true snap doubles its speed if we halve dt again.
    const cases=[
      {pace:4.6,start:2.05,wait:.45,angle:90},
      {pace:.45,start:1.84,wait:.38,angle:90},
      {pace:1.7,start:2.552,wait:0,angle:90},
      {pace:4.6,start:1.84,wait:.73,angle:-90},
      {pace:4.6,start:1.84,wait:.38,angle:180},
    ];
    for(const hz of [120,480,960])for(const {pace,start,wait,angle} of cases){
      const dt=1/hz,advance=()=>walker.update(dt,time+=dt);
      speed=0;walker.reset({x:0,z:0,yaw:-Math.PI});walker.update(1/60,time+=1/60);
      speed=pace;for(let i=0;i<Math.round(start*hz);i++)advance();
      speed=0;for(let i=0;i<Math.round(wait*hz);i++)advance();
      const previous=ankles.map(()=>new THREE.Vector3());
      input.yaw+=angle*Math.PI/180;speed=pace;
      for(let i=0;i<.69*hz;i++){
        advance();root.updateMatrixWorld(true);local.copy(root.matrixWorld).invert();
        ankles.forEach((ankle,leg)=>{
          point.setFromMatrixPosition(ankle.matrixWorld).applyMatrix4(local);
          if(i>0)assert.ok(point.distanceTo(previous[leg])*hz<(pace<=1.7?8:11),`ankle jump at ${hz} Hz, ${pace} m/s, ${angle}° on frame ${i}`);
          previous[leg].copy(point);
        });
      }
    }
  }finally{walker.dispose();}
});
