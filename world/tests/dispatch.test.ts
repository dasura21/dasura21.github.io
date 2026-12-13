import test from 'node:test';
import assert from 'node:assert/strict';
import {InstancedMesh,Matrix4,PerspectiveCamera,Scene,Vector3} from 'three';
import {Dispatch,JOBS,RELAY,TERRACES,BRIDGE_NODES,CREW,footRoute,DOCK_TIME} from '../src/missions.ts';
import {START} from '../src/relay.ts';
import {SurveyFlight} from '../src/survey-flight.ts';
import {createDispatchScene} from '../src/dispatch-scene.ts';
import {createMotor,RIVER_ENTRY} from '../src/player.ts';
import {createGroundGuide} from '../src/wayfinding.ts';
import {createWorld} from '../src/world.ts';

function memory(record:string|null=null){
  return {getItem:()=>record,setItem:(_:string,value:string)=>{record=value;}};
}
const zero=new Vector3();

test('the bridge, steps and market are reachable using the production Rapier capsule and mission checks',async()=>{
  const world=createWorld(new Scene()),job=new Dispatch();
  const motor=await createMotor(world.colliders,true,RIVER_ENTRY);
  const p=motor.position;
  const dt=1/60;
  const move=(x:number,z:number,frames=1)=>{
    for(let j=0;j<frames;j++){
      motor.update(dt,x,z);
      job.walk(p,motor.grounded,dt);
    }
  };
  const go=(x:number,z:number)=>{
    for(let i=0;i<1800;i++){
      const dx=x-p.x,dz=z-p.z,length=Math.hypot(dx,dz);
      if(length<.18){move(0,0,18);return;}
      const rate=Math.min(4.6,length*4)/length;
      move(dx*rate,dz*rate);
    }
    assert.fail('Cannot reach '+[x,z]+' from '+p.toArray());
  };
  try{
    assert.ok(!job.act(p));
    go(17,-7.75);assert.ok(job.act(p));
    go(25.4,-8);assert.ok(job.act(p));
    go(31,-8);go(31,-52);go(33.5,-52);assert.ok(job.act(p));
    assert.ok(job.done('bridge'));
    job.select('steps');
    go(30,-54);assert.ok(job.act(p));
    go(30,-57);go(25.5,-57);
    for(let tier=1;tier<=4;tier++){
      assert.ok(motor.jump());
      move(-2.55,0,59);move(0,0,22);
      assert.ok(Math.abs(p.y-tier*.4)<.1,'landing '+tier+' '+p.toArray());
      assert.equal(job.step,tier===4?0:tier+1);
    }
    assert.ok(job.done('steps'));
    motor.reset();job.select('relay');
    go(9,2.9);go(-32,2.9);assert.ok(job.act(p));motor.reset(START);
    for(const gate of RELAY)go(gate.x-.36,gate.z);
    assert.ok(job.done('relay'));assert.ok(job.best!>18&&job.best!<55);
  }finally{motor.dispose();}
});

test('the actual HUD route clears the tender house, display case, bridge and planters at both speeds',async()=>{
  const w=createWorld(new Scene()),next=createGroundGuide(w.colliders);
  const motor=await createMotor(w.colliders,true,RIVER_ENTRY),p=motor.position;
  try{
    for(const speed of [1.7,4.6]){
      for(const id of ['bridge','steps','relay'] as const){
        motor.reset();
        const d=new Dispatch();d.select(id);
        for(let i=0;i<6000;i++){
          if(d.canAct(p)){d.act(p);if(!d.job||id!=='bridge')break;}
          const end=d.target!.point,t=next(p,end);
          const dx=t.x-p.x,dz=t.z-p.z;
          const v=speed/Math.max(.002,Math.hypot(dx,dz));
          motor.update(1/60,dx*v,dz*v);
        }
        if(id==='bridge'?!d.done(id):d.step!==1)assert.fail(id+' '+d.step+' '+speed+' m/s blocked at '+p.toArray()+' chasing '+JSON.stringify(next(p,d.target!.point)));
      }
    }
  }finally{motor.dispose();}
});

test('mission contacts are ordered, a missed jump never counts, a replay retains the best time',()=>{
  const file=memory('{malformed');
  const route=new Dispatch(file);
  assert.equal(route.job?.id,'bridge');
  assert.ok(!route.act(BRIDGE_NODES[1]));
  route.select('steps');route.act(CREW[1].point);
  assert.ok(!route.walk(TERRACES[0],false,.05));
  assert.ok(!route.walk({...TERRACES[0],y:.03},true,.05));
  assert.ok(!route.walk(TERRACES[2],true,.05));
  route.select('bridge');route.select('steps');
  for(const point of TERRACES)assert.ok(route.walk(point,true,.05));
  assert.equal(route.job,null);
  for(const steps of [250,300,210]){
    route.select('relay');route.act(CREW[2].point);
    let prev:Vector3=new Vector3().copy(START);
    for(const point of RELAY){
      for(let i=1;i<=steps;i++){
        const p=prev.clone().lerp(point,i/steps);
        assert.equal(route.walk(p,true,1/60),i===steps);
      }
      prev.copy(point);
    }
    assert.ok(Math.abs(route.best!-Math.min(250,steps)*RELAY.length/60)<.00001);
  }
  const later=new Dispatch(file);
  assert.equal(later.completed,2);assert.equal(later.best,route.best);
  assert.ok(later.done('steps')&&later.done('relay'));
  assert.equal(later.job,null);
  const denied=new Dispatch({getItem(){throw Error();},setItem(){throw Error();}});
  assert.ok(denied.select('power'));
});

test('walking navigator crosses the river over a bridge on both sides of the central district',()=>{
  const dest={x:-121,y:0,z:-55};
  const p={x:-130,y:0,z:0};
  assert.equal(footRoute(p,dest).x,-101);
  assert.equal(footRoute({...p,x:-100,z:-34},dest).x,-101);
  assert.deepEqual(footRoute({...p,z:-54},dest),dest);
  assert.equal(footRoute(dest,p).z,-54);
  assert.equal(footRoute({x:22,y:0,z:4},CREW[1].point).x,31);
});

test('winch latches only at rest, suspends on pause, keeps one parcel aboard across view changes',()=>{
  const job=new Dispatch();job.select('power');
  const where=job.dock!.point;
  assert.equal(job.assist(where,1),undefined);
  assert.ok(!job.fly(where,4,1/30,0,0));
  assert.ok(!job.fly({...where,y:where.y-2},0,.01,0,0));
  assert.ok(!job.busy);
  job.fly(where,0,.05,0,0);assert.ok(job.busy);assert.ok(!job.select('bridge'));
  const stopped=job.fraction;job.fly(where,0,0,0,0);
  assert.equal(job.fraction,stopped);
  for(let i=1;i<Math.round(DOCK_TIME/.05);i++)job.fly(where,0,.05,0,0);
  assert.equal(job.mass,1);assert.equal(job.carrying,'power');
  assert.ok(!job.select('mail'));assert.ok(job.select('steps'));assert.equal(job.carrying,'power');
  const pos=job.parcel(JOBS[4],{x:74,y:58,z:-16},new Vector3());
  assert.deepEqual(pos.toArray(),[74,58-1.14,-16]);
  assert.ok(job.select('power'));assert.equal(job.dock!.name,'Jackson');
});

for(const fps of [20,60,120])test('a pilot can fly all six outbound and return legs in a storm at '+fps+' Hz with continuous cargo',()=>{
  const file=memory(),camera=new PerspectiveCamera(61,390/844),flight=new SurveyFlight();
  const dt=1/fps,parcel=new Vector3();
  const d=new Dispatch(file);
  flight.connect(camera,12);
  for(const job of JOBS.slice(3)){
    const original=d.port(job);
    for(let leg=0;leg<2;leg++){
      assert.ok(d.select(job.id));
      assert.equal(d.dock,leg?d.port(job):original);
      const from=d.dock!,to=d.port(job,true);
      assert.notEqual(from,to);
      const last=d.parcel(job,flight.position,new Vector3());
      let touched=false;
      for(let j=0;j<fps*50&&d.job;j++){
        const p=flight.position,g=d.dock!.point;
        if(flight.level!==d.dock!.level)flight.changeLevel();
        const dx=g.x-p.x,dz=g.z-p.z;
        const dist=Math.hypot(dx,dz);
        const aim=Math.min(1,dist*.14)/Math.max(.001,dist);
        const target=d.assist(p,flight.level);
        const input={x:target?0:dx*aim,forward:target?0:-dz*aim,run:dist>14};
        flight.update(camera,dt,input,0,.3,{target,locked:d.busy,storm:1,crosswind:job.id==='garden',mass:d.mass});
        d.fly(p,flight.speed,dt,flight.level,flight.verticalSpeed);
        if(d.carrying)touched=true;
        d.parcel(job,p,parcel);
        assert.ok(last.distanceTo(parcel)<30*dt+.002,'cargo jump '+last.distanceTo(parcel));
        last.copy(parcel);
      }
      assert.ok(touched,job.id+' never picked up');
      assert.ok(d.done(job.id)&&!d.job&&!d.carrying);
      assert.equal(new Dispatch(file).port(job),to);
      assert.equal(d.port(job),to);
    }
    assert.equal(original,d.port(job));
  }
  assert.equal(d.completed,3);
  d.select('bridge');d.act(CREW[0].point);BRIDGE_NODES.forEach(p=>d.act(p));
  d.select('relay');d.act(CREW[2].point);RELAY.forEach(p=>d.walk(p,true,dt));
  assert.ok(!d.festival);
  d.select('steps');d.act(CREW[1].point);TERRACES.forEach(p=>d.walk(p,true,dt));
  assert.ok(new Dispatch(file).festival);
  const scene=new Scene(),paint=createDispatchScene(scene,d);
  for(const j of JOBS){
    d.select(j.id);
    for(let i=0;i<64;i++)paint(15+i*.25,dt,1,zero,flight.position,true,false);
  }
});

test('in free roam, any nearby crew member can introduce or resume their own mission',()=>{
  const d=new Dispatch();
  assert.equal(d.encounter(CREW[2].point),undefined,'do not cover the tracked job');
  for(const [i,bot] of CREW.entries()){
    d.select(null);
    assert.equal(d.encounter({...bot.point,y:4}),undefined);
    assert.equal(d.encounter({...bot.point,z:bot.point.z+3.2}),undefined);
    const visit=d.encounter({...bot.point,z:bot.point.z+2.2})!;
    assert.equal(visit.job,JOBS[i]);
    assert.ok(!visit.resume);
    assert.ok(d.select(visit.job.id)&&d.act(bot.point));
    d.select(null);
    assert.equal(d.encounter(bot.point)!.resume,i<2,'a timed race restarts at its line');
  }
});

test('rejoining a loaded route at pickup keeps cargo attached, destination and flight level intact',()=>{
  const d=new Dispatch(),f=new SurveyFlight(),c=new PerspectiveCamera();
  f.connect(c);d.select('power');
  const from=d.dock!;
  for(let k=0;k<24;k++)d.fly(from.point,0,.1,from.level,0);
  assert.equal(d.carrying,'power');
  const to=d.dock!;
  d.select(null);
  f.position.set(-4096,17.23,122);f.disconnect(c);
  assert.equal(f.atBoundary,true);
  f.recall(d.departure);
  assert.ok(f.connect(c));d.select('power');
  assert.ok(!f.atBoundary&&!f.manual&&f.level===from.level&&f.position.distanceTo(from.point)<.001);
  assert.ok(f.speed===0&&f.verticalSpeed===0&&d.dock===to&&d.mass===1);
  assert.ok(Math.abs(d.parcel(JOBS[4],f.position,new Vector3()).distanceTo(f.position)-1.14)<1e-6);
  for(let k=0;k<24;k++)d.fly(to.point,0,.1,to.level,0);
  assert.equal(d.done('power'),true);assert.ok(!d.carrying);
});

test('Sol scores only the first landing, restores progress and keeps a perfect run across replays',()=>{
  const save=memory();let d=new Dispatch(save);
  d.select('steps');d.act(CREW[1].point);
  assert.ok(!d.replaySteps());
  for(const [i,p] of TERRACES.entries()){
    assert.ok(!d.walk(p,false,.02));
    assert.ok(d.walk(p,true,.02));
    assert.equal(d.walk(p,true,.02),false);
    d=new Dispatch(save);
    assert.equal(d.centers,i+1);
    assert.equal(d.petals,(i+1)/4);
  }
  assert.equal(d.bestCenters,4);assert.ok(d.done('steps'));
  d.select('steps');assert.ok(d.replaySteps());assert.ok(!d.replaySteps());
  assert.equal(d.step,1);assert.equal(d.petals,0);assert.equal(d.centers,0);
  for(const p of TERRACES)assert.ok(d.walk({...p,z:p.z+1.15},true,.016));
  assert.equal(d.centers,0);assert.equal(d.bestCenters,4);
  assert.equal(new Dispatch(save).bestCenters,4);
  const corrupt=new Dispatch(memory('{"steps":2,"hits":15,"centers":10}'));
  assert.equal(corrupt.bestCenters,0);assert.equal(corrupt.centers,0);
});

test('all four layers of the kinetic garden clear the visitor and fit the protected flight volume',()=>{
  const scene=new Scene(),d=new Dispatch(),paint=createDispatchScene(scene,d);
  const petals=scene.getObjectByName('Sol · River lotus') as InstancedMesh;
  const vertex=new Vector3(),m=new Matrix4(),positions=petals.geometry.getAttribute('position');
  assert.equal(petals.count,28);
  d.select('steps');d.act(CREW[1].point);
  const outer=[];
  for(let step=0;step<=4;step++){
    if(step)d.walk(TERRACES[step-1],true,.05);
    let radius=0,low=Infinity,high=0;
    for(let k=0;k<10;k++){
      paint(k,.02,1,zero,zero,false,false,'garden');
      for(let i=0;i<petals.count;i++){
        petals.getMatrixAt(i,m);
        for(let j=0;j<positions.count;j++){
          vertex.fromBufferAttribute(positions,j).applyMatrix4(m);
          radius=Math.max(radius,Math.hypot(vertex.x,vertex.z));
          low=Math.min(low,vertex.y);high=Math.max(high,vertex.y);
        }
      }
    }
    assert.ok(low>2.07&&high<5.4&&radius<2.8,JSON.stringify({low,high,radius}));
    outer.push(radius);
  }
  assert.ok(outer[0]<1.2&&outer[4]>2.4);
});

test('With a citywide mission board, only an explicit Riverwalk selection is tracked on a fresh save',()=>{
  let data='';
  const store={getItem:()=>data,setItem:(_:string,value:string)=>{data=value;}};
  const fresh=new Dispatch(store,false);
  assert.equal(fresh.job,null);assert.equal(fresh.target,undefined);
  assert.ok(fresh.select('bridge'));assert.equal(fresh.job?.id,'bridge');
  const loaded=new Dispatch(store,false);
  assert.equal(loaded.job?.id,'bridge');assert.ok(loaded.target);
});
