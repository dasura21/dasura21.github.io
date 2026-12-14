import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,Vector3} from 'three';
import {Attempt,CircuitBook} from '../src/circuit.ts';
import {createCircuitScene} from '../src/circuit-world.ts';
import {WHEEL,GAP,STUNT,SECTOR,launchWindow,wheelPass,RIM_DEPTH,THROAT} from '../src/pier-stunt.ts';
import {SurveyFlight} from '../src/survey-flight.ts';
import {build} from './course-setup.ts';

const period=SECTOR/WHEEL.rate;
const start=STUNT.gates[0].point;
const entry={...GAP,z:GAP.z+RIM_DEPTH+.15};
const exit={...GAP,z:GAP.z-RIM_DEPTH-.15};

test('The pier award needs the blue ring, an open sector and a clean northbound exit',()=>{
  const a=new Attempt('wheel');
  assert.deepEqual(a.goal,start);
  assert.equal(a.advance({...start,x:start.x+4.6},1)?.kind,'penalty');
  assert.equal(a.index,0);
  assert.equal(a.advance(start,2)?.kind,'pass');
  assert.equal(a.windExposure(1),0);
  assert.equal(a.advance(exit,.1,24,0,true,period/2)?.kind,'penalty');
  assert.equal(a.index,1);
  assert.equal(a.state,'armed');
  const reset=a.checkpoint(),left=a.remaining;
  for(let i=0;i<21;i++)a.advance(reset,.1,0,0,true,i*.1);
  assert.equal(a.remaining,left);
  assert.doesNotMatch(a.hint(reset),/clipped/);
  assert.equal(a.advance(entry,1)?.kind,undefined);
  assert.equal(a.advance(exit,.4)?.kind,'won');
  assert.equal(a.advance(exit,.5),undefined);
  assert.equal(wheelPass(exit,entry,.35,0),undefined);
  assert.equal(wheelPass(entry,exit,.1,period/2),'Spoke clipped');
  assert.equal(wheelPass(entry,{...exit,x:GAP.x+THROAT+.42},.35),'Missed the gap');
  assert.equal(wheelPass(GAP,GAP,.1,period/2),'Spoke clipped');
  assert.equal(wheelPass(entry,exit,.35),'clear');
  assert.equal(launchWindow({...start,y:start.y+THROAT},0,0),Infinity);
  assert.ok(launchWindow(start,0,0)>0);
  assert.equal(launchWindow(start,0),0);
});

test('The eighth enamel needs a clean stunt and cannot replace race records, stars or a parked relay',()=>{
  let data='';
  const save={getItem:()=>data,setItem:(_key:string,s:string)=>{data=s;}};
  const b=new CircuitBook(save);
  b.repaint(7);assert.equal(b.paint,0);
  const relay=new Attempt(3);relay.state='transfer';relay.clock=43;
  b.store(relay);
  const jun=new Attempt(2);jun.state='won';jun.clock=53;
  b.store(jun);
  const w=new Attempt('wheel');
  w.advance(STUNT.start,1);assert.equal(w.state,'armed');
  w.advance(start,3);w.advance(entry,1);w.advance(exit,.6);
  assert.equal(b.store(w),true);
  w.clock+=2;assert.equal(b.store(w),false);
  b.repaint(7);
  const loaded=new CircuitBook(save);
  assert.equal(loaded.paint,7);assert.equal(loaded.stars,1);
  assert.equal(loaded.best(2),53);assert.equal(loaded.firstLeg(false),43);
  assert.ok(Math.abs(loaded.wheelBest-4.6)<1e-6);
  assert.equal(loaded.store(w),false);
  assert.ok(loaded.persisted,'a slower replay should confirm the saved record');
  data='{"wheelBest":-1,"paint":7}';
  assert.equal(new CircuitBook(save).paint,0);
});

test('A delayed pilot can fly through the rendered wheel on a phone using the launch signal',()=>{
  const world=build(),scene=new Scene(),draw=createCircuitScene(scene),book=new CircuitBook();
  const origin=new Vector3();
  for(const hz of [15,30,60])for(const phase of [0,.12,.2,.36,.92,undefined]){
    const a=new Attempt('wheel'),flight=new SurveyFlight(world.airspace);
    const camera=new PerspectiveCamera(61,390/844,.12,600);
    const p=flight.position,dt=1/hz;
    const reduced=phase===undefined;
    world.setReducedMotion(reduced);
    world.setLowQuality(true);
    const windCheck=phase===.2;
    if(windCheck)for(let i=0;i<8;i++)flight.update(camera,.1,{x:0,forward:0,run:false},0,0);
    flight.recall(STUNT.start);flight.connect(camera);
    let launch=Infinity,yaw=0;
    const input={forward:1,x:0,climb:1,run:false};
    for(let i=0;i<hz*14&&a.playing;i++){
      const time=(phase??0)*period+(i+1)*dt;
      if(i%Math.round(hz/10)===0){
        if(a.index&&a.launchDelay===0)launch=Math.min(launch,time+(phase===.12?.5:.27));
        const dy=GAP.y-p.y-flight.verticalSpeed*.094;
        input.climb=Math.abs(dy)>.53?Math.sign(dy):0;
        input.forward=a.index&&time<launch?0:1;
      }
      if(windCheck&&a.index&&flight.speed<.4&&!yaw)yaw=Math.atan2(p.x-a.goal!.x,p.z-a.goal!.z);
      world.update(time,0,origin,time,p,p);
      flight.update(camera,dt,input,yaw,a.index?.115:-.23,{reduced,storm:a.windExposure(1)});
      const e=a.advance(p,dt,flight.speed,0,true,reduced?undefined:time,yaw);
      if(time>launch+dt&&a.index===1&&a.playing)assert.equal(a.launchDelay,0,`Go revoked at ${time}, ${hz} Hz phase ${phase}`);
      if(!(i%8))draw(p,time,book,a,reduced);
      assert.notEqual(e?.kind,'penalty',JSON.stringify({hz,phase,e}));
      assert.ok(!flight.obstructed,`wheel blocked the pilot at ${phase}, ${hz} Hz`);
      assert.ok(camera.position.distanceTo(p)>2);
    }
    assert.equal(a.state,'won');
  }
});

test('The gap between the wheel supports remains flyable below the hub on both sides',()=>{
  const w=build();
  const {x,z}=WHEEL;
  w.update(1,0,new Vector3(x,14,z));
  for(const side of [-1,1]){
    assert.ok(w.airspace.clear(x,14,z+side*5.1,1.42),'solid wall between the legs');
    for(const offset of [-9,9])assert.ok(!w.airspace.clear(x+offset,14.5,z+side*5.1));
    assert.ok(!w.airspace.clear(x,29,z+side*4));
  }
});
