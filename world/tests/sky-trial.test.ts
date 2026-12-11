import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,Vector3} from 'three';
import {SkyTrial,SKY_GATES,createTrialDisplay} from '../src/sky-trial.ts';
import {createSurveyAircraft,canLaunch,SurveyFlight,SURVEY_LEVELS} from '../src/survey-flight.ts';
import {PLACES} from '../src/atlas.ts';
import {createLandmarks} from '../src/landmarks.ts';

function memory(value=''){
  return {getItem:()=>value,setItem:(_:string,s:string)=>{value=s;}};
}

test('all map locations allow flight and the full course fits the live flight controller from 10 to 120 Hz',()=>{
  for(const place of PLACES)assert.ok(canLaunch(place.x));
  const times=[];
  for(const hz of [10,15,20,30,60,120]){
    const c=new PerspectiveCamera(58,390/844,.12,600);
    const flight=new SurveyFlight();
    flight.connect(c,0);
    const storage=memory();
    const trial=new SkyTrial(storage),dt=1/hz;
    trial.start(flight.position);
    let gates=0;
    for(let k=0;k<90*hz&&trial.active;k++){
      const target=trial.target!,p=flight.position;
      if(SURVEY_LEVELS[flight.level]!==target.y)flight.changeLevel();
      const dx=p.x-target.x,dz=p.z-target.z,heading=Math.atan2(dx,dz);
      const advance=Math.min(1,Math.hypot(dx,dz)*.12);
      flight.update(c,dt,{x:0,forward:advance,run:true},heading,.115,{storm:.7});
      if(trial.sample(flight.position,flight.heading,dt))gates++;
    }
    assert.ok(!trial.active,'stuck at gate '+trial.index);
    assert.equal(gates,SKY_GATES.length);
    times.push(trial.elapsed);
    assert.ok(trial.elapsed>20&&trial.elapsed<53,'time '+trial.elapsed);
    assert.equal(new SkyTrial(storage).best?.seconds,trial.elapsed);
    const at=new Vector3();
    assert.ok(Number.isFinite(trial.replay(trial.elapsed,at)));
    assert.ok(at.distanceTo(SKY_GATES.at(-1)!)<7.1);
    assert.ok(storage.getItem().length<13000);
  }
  assert.ok(Math.max(...times)-Math.min(...times)<1.65);
});

test('the flight ghost interpolates through heading wrap and turns itself off outside the race',()=>{
  const frame=[0,720,-600,314,8,721,-600,-314];
  const store=memory(JSON.stringify({seconds:20,samples:Array(100).fill(frame).flat().concat(frame.slice(0,4))}));
  const t=new SkyTrial(),p=new Vector3();
  t.best=JSON.parse(store.getItem());
  const yaw=t.replay(.05,p)!;
  assert.ok(Math.abs(yaw-Math.PI)<.001);
  assert.deepEqual(p.toArray(),[.2,36.025,-30]);
  const scene=new Scene(),camera=new PerspectiveCamera(),{aircraft}=createSurveyAircraft();
  const display=createTrialDisplay(scene,t,aircraft);
  t.start(p);t.sample(SKY_GATES[0],0,.05);display(camera,true,0,false);
  const ghost=scene.getObjectByName('Local best flight')!;
  assert.ok(ghost.visible);
  t.stop();display(camera,true,1,false);
  assert.equal(ghost.visible,false);
  assert.equal(scene.getObjectByName('Sky trial · race lights')?.visible,false);
});

test('aborting a flight or hovering outside the gate never creates a record',()=>{
  const bad=memory('{"seconds":0.0001,"samples":[]}');
  const trial=new SkyTrial(bad),p=new Vector3(0,36,-30);
  assert.equal(trial.best,null);
  trial.start(p);
  for(let i=0;i<90;i++)trial.sample(p,0,.05);
  assert.equal(trial.elapsed,0);
  assert.equal(trial.index,0);
  assert.equal(trial.sample(new Vector3(13,36,-30),0,.05),'started');
  trial.stop();
  assert.equal(trial.active,false);
  assert.equal(trial.best,null);
});

test('landmark clockwork faces all four sides and respects reduced motion',()=>{
  const scene=new Scene(),update=createLandmarks(scene);
  update(0,0,0,false);
  const hands=scene.getObjectByName('Wrigley · four clock faces · block') as import('three').InstancedMesh;
  assert.equal(hands.count,12);
  const before=hands.instanceMatrix.array.slice();
  update(4,0,1,false);
  assert.notDeepEqual(hands.instanceMatrix.array,before);
  update(5,0,1,true);
  assert.deepEqual(hands.instanceMatrix.array,before);
  update(400,700,1,false);
  assert.equal(scene.children[0].visible,false);
});

test('impossible stationary, teleporting and invalid heading replays are discarded',()=>{
  for(const yaw of [0,1e308,315,.5]){
    const samples=Array.from({length:201},(_,i)=>[0,720,-600,i%2?-yaw:yaw]).flat();
    assert.equal(new SkyTrial(memory(JSON.stringify({seconds:20,samples}))).best,null);
    for(let j=0;j<SKY_GATES.length;j++){
      const g=SKY_GATES[j];
      samples.splice(j*40,3,g.x*20,g.y*20,g.z*20);
    }
    assert.equal(new SkyTrial(memory(JSON.stringify({seconds:20,samples}))).best,null);
  }
});
