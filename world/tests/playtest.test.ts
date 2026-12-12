import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,Vector3} from 'three';
import {Dispatch,CREW,TERRACES,BRIDGE_NODES,RELAY} from '../src/missions.ts';
import {START,loadRun,splitText} from '../src/relay.ts';
import {nearestStop} from '../src/atlas.ts';
import {createPacer} from '../src/runner-ghost.ts';
import {loadCharacter} from './load-character.ts';
import {RiverSurvey,createSurveyBeacon} from '../src/river-survey.ts';
import {SkyTrial,SKY_GATES} from '../src/sky-trial.ts';
import {SurveyFlight} from '../src/survey-flight.ts';
import {createMotor,RIVER_ENTRY} from '../src/player.ts';
import {createWorld} from '../src/world.ts';

function memory(raw='{}'){
  return {getItem:()=>raw,setItem:(_:string,value:string)=>{raw=value;}};
}

test('reloading Sol’s mission restores the last real landing and the next jump clears the riser',async()=>{
  const world=createWorld(new Scene()),motor=await createMotor(world.colliders,true,RIVER_ENTRY);
  try{
    for(const speed of [1.7,4.6]){
      const store=memory(),first=new Dispatch(store);
      first.select('steps');first.act(CREW[1].point);
      for(let i=0;i<TERRACES.length;i++){
        const trip=new Dispatch(store);
        assert.equal(trip.step,i+1);
        const place=trip.checkpoint!;
        motor.reset(place);
        assert.ok(Math.abs(motor.position.y-(i?TERRACES[i-1].y+.015:.03))<.001);
        assert.equal(motor.renderPosition.distanceTo(motor.position),0);
        for(let n=0;n<48;n++)motor.update(1/60,0,0);
        assert.ok(Math.abs(motor.position.x-place.x)<.003&&Math.abs(motor.position.z-place.z)<.003);
        assert.ok(motor.jump());
        for(let n=0;n<105;n++){
          motor.update(1/60,n<54?-speed:0,0);
          trip.walk(motor.position,motor.grounded,1/60);
        }
        assert.ok(motor.grounded&&Math.abs(motor.position.y-TERRACES[i].y)<.045,'landing '+i+' at '+speed);
      }
      const complete=new Dispatch(store);
      assert.ok(complete.done('steps'));assert.equal(complete.checkpoint,undefined);
      complete.select('steps');assert.equal(complete.checkpoint,undefined);
    }
  }finally{motor.dispose();}
});

test('the two Wabash checkpoints are clear of traffic, bridge rails and crew',async()=>{
  const world=createWorld(new Scene()),motor=await createMotor(world.colliders,true,RIVER_ENTRY);
  const store=memory(),trip=new Dispatch(store);
  try{
    for(const [i,point] of [CREW[0].point,BRIDGE_NODES[0]].entries()){
      trip.act(point);
      const session=new Dispatch(store),next=session.target!.point;
      const place=session.checkpoint!;
      assert.ok(place);
      motor.reset(place);
      for(let n=0;n<60;n++)motor.update(1/60,0,0);
      assert.ok(Math.hypot(motor.position.x-place.x,motor.position.z-place.z)<.003);
      const alignment=(motor.position.x-next.x)*Math.sin(place.yaw)+(motor.position.z-next.z)*Math.cos(place.yaw);
      assert.ok(alignment>4);
      assert.equal(next,BRIDGE_NODES[i]);
      for(const speed of [1.7,4.6]){
        motor.reset(place);
        for(let n=0;n<60*28&&!session.canAct(motor.position);n++){
          motor.update(1/60,-speed*Math.sin(place.yaw),-speed*Math.cos(place.yaw));
        }
        assert.ok(session.canAct(motor.position),JSON.stringify({speed,place,position:motor.position}));
      }
    }
  }finally{motor.dispose();}
});

test('unfinished relay and terrace missions resume after reload, even during free roam',()=>{
  const store=memory();
  const trip=new Dispatch(store);
  trip.act(CREW[0].point);
  trip.act(BRIDGE_NODES[0]);
  assert.deepEqual(new Dispatch(store).target?.point,BRIDGE_NODES[1]);
  trip.select('steps');trip.act(CREW[1].point);
  for(let j=0;j<3;j++)trip.walk(TERRACES[j],true,.03);
  trip.select(null);
  const later=new Dispatch(store);
  assert.equal(later.job,null);
  later.select('steps');assert.equal(later.target?.point,TERRACES[3]);
  later.walk(TERRACES[3],true,.03);
  later.select('bridge');assert.equal(later.target?.point,BRIDGE_NODES[1]);
  later.act(BRIDGE_NODES[1]);
  const complete=new Dispatch(store);
  assert.equal(complete.progress('steps'),0);
  assert.equal(complete.progress('bridge'),0);
  assert.equal(complete.completed,2);
  const bad=new Dispatch(memory('{"active":"steps","steps":5,"bridge":1.2,"sprint":{"seconds":4}}'));
  assert.equal(bad.target?.point,CREW[1].point);
  assert.equal(bad.progress('bridge'),0);
  assert.equal(bad.best,null);
});

test('next mission respects cargo on board and nearest stop respects the river',()=>{
  for(const loaded of ['garden','power'] as const){
    const save=memory(JSON.stringify({done:['bridge','steps','relay'],loaded,free:true}));
    const trip=new Dispatch(save);
    assert.equal(trip.suggested?.id,loaded);
    assert.ok(trip.select(trip.suggested!.id));
    assert.equal(trip.step,1);
    assert.ok(trip.target?.task.startsWith('Deliver'));
  }
  assert.deepEqual(CREW.map(bot=>nearestStop(bot.point).title),['LaSalle','River Steps','Chicago']);
  assert.equal(nearestStop(BRIDGE_NODES[1]).title,'River Steps');
  const steps=nearestStop(CREW[1].point),trip=new Dispatch();
  trip.select('steps');
  assert.ok(trip.canAct({...steps,y:.03}),'the map should land within greeting distance of Sol');
  assert.equal(steps.z,TERRACES[0].z);
});

test('the sprint clock waits for movement, counts swept lines between the posts and supports a missed-gate recovery',()=>{
  const trip=new Dispatch();trip.select('relay');
  trip.act({...CREW[2].point,x:-35.99});
  for(let i=0;i<40;i++)trip.walk({...START,y:i/80},false,.05);
  assert.equal(trip.clock,0);
  const gate=RELAY[0],p={...gate,x:gate.x+1.1};
  assert.equal(trip.walk(p,true,.1),false);
  assert.equal(trip.step,1);
  assert.equal(trip.walk({...p,x:gate.x+.12,z:gate.z+1.94},true,.1),false);
  assert.equal(trip.walk({...p,x:gate.x-.05,z:gate.z+1.7},true,.1),false);
  assert.match(trip.target!.task,/Turn back/);
  assert.equal(trip.walk({...p,x:gate.x+.075},true,.1),true);
  assert.equal(trip.step,2);
  assert.ok(!splitText(-.00005).includes('−0'));
  trip.cancelRace();assert.equal(trip.clock,0);
  assert.equal(trip.best,null);
});

test('the personal best follows the exported runner and does not modify David or his materials',async()=>{
  const store=memory(),trip=new Dispatch(store);
  trip.select('relay');trip.act(CREW[2].point);
  const pos=new Vector3().copy(START);
  for(const gate of RELAY){
    const from=pos.clone();
    for(let i=1;i<=220;i++)trip.walk(pos.lerpVectors(from,gate,i/220),true,1/60);
  }
  const clock=new Dispatch(store).relay;
  assert.ok(clock.best);
  assert.ok(clock.replay(0,pos));
  assert.ok(pos.distanceTo(new Vector3().copy(START))<.001);
  assert.equal(loadRun({...clock.best,path:[0,0,0]}),null);
  const bad=clock.best.path.slice();bad[6]=40000;
  assert.equal(loadRun({...clock.best,path:bad}),null);
  const scene=new Scene(),david=await loadCharacter();
  const head=david.getObjectByName('Head')!,q=head.quaternion.clone();
  const show=createPacer(scene,david,clock);
  show(false);assert.equal(scene.children.length,0);
  for(let i=0;i<260;i++){clock.elapsed=i/30;show(true);}
  const ghost=scene.getObjectByName('Pip · personal best')!;
  assert.ok(ghost.visible);
  assert.notEqual(ghost.getObjectByName('Head'),head);
  assert.ok(head.quaternion.equals(q));
  clock.replay(clock.elapsed,pos);assert.ok(ghost.position.distanceTo(pos)<.001);
  show(false);assert.equal(ghost.visible,false);
});

for(const hz of [10,15,30,60,120]){
  test('survey ignores a fly-through and logs a continuous low-speed hold at '+hz+' Hz',()=>{
    const flight=new SurveyFlight(),survey=new RiverSurvey(),camera=new PerspectiveCamera(),dt=1/hz;
    flight.connect(camera);
    for(let j=0;j<4*hz;j++){
      flight.update(camera,dt,{x:1,forward:0,run:false},0,.25);
      survey.sample(flight.position,dt,Math.hypot(flight.speed,flight.verticalSpeed));
    }
    assert.equal(survey.progress,0);
    const point=survey.target.point;
    for(let i=0;i<hz;i++)survey.sample(point,dt,3.4);
    assert.equal(survey.fraction,0);
    const ring=createSurveyBeacon();
    const duration=Math.ceil(hz*.65);
    for(let i=0;i<duration-1;i++)survey.sample(point,dt,.15);
    assert.equal(survey.progress,0);
    ring.update(survey,camera,true);
    assert.ok(ring.mesh.children[0].visible);
    survey.sample(point,dt,.2);
    assert.equal(survey.progress,1);
    assert.equal(survey.fraction,0);
  });
}

test('restarting a sky trial inside the first hoop never starts a clock at rest',()=>{
  const race=new SkyTrial(),p=SKY_GATES[0].clone();
  p.x-=1.95;
  race.start(p);
  for(let i=0;i<300;i++)race.sample(p,i/60,1/60);
  assert.equal(race.index,0);
  assert.equal(race.elapsed,0);
  p.x+=.2;
  assert.equal(race.sample(p,0,1/60),'started');
  assert.equal(race.index,1);
});

test('the staged sky start is still armed if the first impulse carries the drone over the rim',()=>{
  const trial=new SkyTrial(),p=SKY_GATES[0].clone();
  p.x+=4.487;
  trial.start(p);
  assert.equal(trial.guide,SKY_GATES[1]);
  p.x+=.05;
  assert.equal(trial.sample(p,0,1/30),undefined);
  p.x+=.10;
  assert.equal(trial.sample(p,0,1/30),'started');
  assert.equal(trial.index,1);
});

test('a retry cancels residual boost, and slow finishes keep a time even when there is no room for a ghost',()=>{
  const save=memory(),trial=new SkyTrial(save),drone=new SurveyFlight(),camera=new PerspectiveCamera();
  drone.connect(camera);
  for(let i=0;i<21;i++)drone.update(camera,.03,{x:1,forward:0,run:true},0,.1);
  const p=drone.position;
  trial.start(p);
  assert.ok(trial.staged);
  drone.hold();
  for(let i=0;i<100;i++){
    drone.update(camera,.03,{x:0,forward:0,run:false},0,.1);
    assert.equal(trial.sample(p,0,.03),undefined);
  }
  assert.equal(trial.index,0);
  for(const gate of SKY_GATES){
    const from=p.clone();
    for(let j=1;j<=310;j++)trial.sample(p.lerpVectors(from,gate,j/310),0,.1);
  }
  assert.equal(trial.index,10);
  const later=new SkyTrial(save);
  assert.equal(later.best?.seconds,trial.elapsed);
  assert.equal(later.best?.samples.length,0);
  assert.equal(later.replay(1,new Vector3()),undefined);
});

test('survey braking prompt allows a 350 ms reaction at boost speed',()=>{
  for(const hz of [10,15,30,60,120]){
    const flight=new SurveyFlight(),camera=new PerspectiveCamera(),survey=new RiverSurvey(),dt=1/hz;
    flight.connect(camera);
    let cue=Infinity;
    for(let i=0;i<4*hz&&survey.progress===0;i++){
      const p=flight.position;
      flight.update(camera,dt,{x:(i-cue)*dt<.35?1:0,forward:0,run:true},0,.2);
      if(survey.guidance(p,0,flight.closingSpeed(survey.target.point)).includes('Brake'))cue=Math.min(cue,i);
      survey.sample(p,dt,flight.speed);
    }
    assert.ok(Number.isFinite(cue));
    assert.equal(survey.progress,1,'missed at '+hz+' Hz');
  }
});
