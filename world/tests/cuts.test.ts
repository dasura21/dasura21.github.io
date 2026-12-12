import assert from 'node:assert/strict';
import test from 'node:test';
import {measureTurns} from '../art/analyze-turns.ts';
import {createMotor} from '../src/player.ts';

test('keyboard cuts keep knees apart and ankles on their own side at different presentation rates',async()=>{
  for(const hz of [20,30,60,120]){
    for(const r of await measureTurns(hz)){
      const label=hz+'Hz '+JSON.stringify(r);
      assert.ok(r.kneeGap>.10&&r.ankleGap>.098,label);
      assert.ok(r.minX>.052,label);
      assert.ok(r.toeYaw<55&&r.ankleTwist<41,label);
    }
  }
});

test('a sprint coasts less than a metre and brakes continuously on release',async()=>{
  const motor=await createMotor([],true);
  try{
    for(let i=0;i<90;i++)motor.update(1/60,0,4.6);
    const start=motor.position.z;
    let speed=4.61,stopped=0;
    for(let i=1;i<=30;i++){
      const before=motor.position.z;
      motor.update(1/60,0,0);
      const now=(motor.position.z-before)*60;
      assert.ok(now>=0&&now<=speed+.0001);
      if(now<.01&&!stopped)stopped=i;
      speed=now;
    }
    const overrun=motor.position.z-start;
    assert.ok(stopped>16&&stopped<=26&&overrun>.68&&overrun<.94,JSON.stringify({stopped,overrun}));
  }finally{motor.dispose();}
});
