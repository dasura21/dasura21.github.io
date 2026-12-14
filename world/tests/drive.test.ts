import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {loadModel} from './load-model.ts';
import {RoadsterDrive,driveSpawn,PARKED,stepOut} from '../src/drive.ts';
import {Roadster} from '../src/roadster.ts';
import {createCityTraffic} from '../src/city-traffic.ts';
import {stepTraffic} from '../src/traffic.ts';
import {CITY_STOPS,roadClearance} from '../src/streets.ts';
import type {CollisionBox} from '../src/contracts.ts';
import type {PlayerInput} from '../src/input.ts';

const go={...PARKED,power:1};
function car(){
  const motor=new RoadsterDrive();
  motor.reset({x:-297,z:82,heading:Math.PI*.5});
  return motor;
}

test('The four hubs share one Blender mesh and fit the simulated axle and tyre spacing',async()=>{
  const asset=await loadModel('roadster');
  const size=new THREE.Box3().setFromObject(asset,true).getSize(new THREE.Vector3());
  assert.ok(size.x>1.99&&size.x<2.4&&size.y>1.2&&size.y<1.31&&size.z>4.51&&size.z<4.71,size.toArray().join());
  const a=asset.getObjectByName('FrontLeft')!,b=asset.getObjectByName('RearRight')!;
  assert.equal((a.children[0] as THREE.Mesh).geometry,(b.children[0] as THREE.Mesh).geometry);
  assert.ok(Math.abs(a.position.z-b.position.z-2.76)<1e-5);
  const world=new THREE.Scene(),ride=new Roadster(world,asset);
  const input={yaw:0,pitch:0,looking:false} as PlayerInput;
  assert.equal(ride.call({x:-295,z:82},[],input),true);
  ride.advance(.08,{...go,steer:1},0,[]);
  const cam=new THREE.PerspectiveCamera(60,.465,.12,520);
  ride.view(cam,input,.08,[],false);ride.draw(1,false);
  const l=world.getObjectByName('FrontLeft')!,r=world.getObjectByName('RearRight')!;
  assert.notEqual(l.parent!.rotation.x,0);
  assert.notEqual(l.parent!.parent!.rotation.y,0);
  assert.equal(r.parent!.parent!.rotation.y,0);
  assert.ok(ride.leave([]));
  assert.ok(ride.parked.every(b=>b.center[1]>0));
  ride.recall();assert.ok(ride.parked.every(b=>b.center[1]<-10));
});

test('Roadster travel, braking, reverse and boost are render-rate independent',()=>{
  const runs=[30,60,120].map(hz=>{
    const m=car();
    for(let i=0;i<3*hz;i++)m.update(1/hz,{...go,boost:true},0,[]);
    assert.ok(m.speed>28&&m.energy<.3);
    for(let i=0;i<2*hz;i++)m.update(1/hz,{...PARKED,brake:true},0,[]);
    assert.equal(Math.abs(m.speed),0);
    assert.ok(m.energy>.4);
    for(let i=0;i<hz;i++)m.update(1/hz,{...go,power:-1},0,[]);
    assert.ok(m.speed<0);
    return m;
  });
  assert.ok(runs.every(m=>m.position.distanceTo(runs[0].position)<.0001));
});

test('Cornering needs forward motion, the steering reverses in reverse and rain extends stopping distance',()=>{
  const m=car(),turn=m.heading;
  m.update(.1,{...PARKED,steer:1},0,[]);assert.equal(m.heading,turn);
  for(let i=0;i<60;i++)m.update(1/60,{...go,power:-1,steer:1},0,[]);
  assert.ok(m.heading<turn-.18);
  const stops=[0,1].map(rain=>{
    const motor=car();motor.speed=23;
    for(let i=0;i<240;i++)motor.update(1/60,{...PARKED,brake:true},rain,[]);
    return motor.travelled;
  });
  assert.ok(stops[0]>15&&stops[1]>stops[0]+2);
});

test('Curbs, water and stopped trucks reject a head-on boost and allow reversing',()=>{
  for(const obstacle of [true,false]){
    const m=car(),wall:CollisionBox={center:[-275,1.5,82],half:[2.5,1.5,5],dynamic:true};
    if(!obstacle)m.heading=0;
    for(let i=0;i<240;i++)m.update(1/60,{...go,boost:true},0,obstacle?[wall]:[]);
    assert.ok(roadClearance(m.x,m.z)>1.9);
    assert.ok(m.x<-279.7&&m.hits===1);
    const before=m.position.clone();
    for(let i=0;i<60;i++)m.update(1/60,{...go,power:-1},0,obstacle?[wall]:[]);
    assert.ok(m.position.distanceTo(before)>1.1);
  }
});
test('Cars can drive under every truss and occupants always step onto a solid deck',()=>{
  for(const x of [-365,-233,295,427]){
    const m=car();m.reset({x:x+2.8,z:34,heading:0});
    for(let i=0;i<240;i++){
      m.update(1/60,{...go,boost:true},.25,[]);
      if(m.z<-11&&m.z>-50){
        const drop=stepOut(m,[])!;
        assert.ok(Math.abs(drop.x-x)<5);
      }
    }
    assert.ok(m.z<-38&&m.hits===0);
  }
});
test('A parked car receives enough following distance for the chase view and the fleet resumes after it leaves',()=>{
  const taxi={x:-50,lane:22,direction:1 as const,kind:'cybercab' as const,length:4.7,speed:7};
  const actors=[taxi],ped={x:0,z:0},roadster=new THREE.Vector3(0,0,22);
  for(let i=0;i<950;i++)stepTraffic(actors,1/60,ped,0,roadster);
  assert.ok(taxi.x<-9&&taxi.x>-11);
  for(let i=0;i<360;i++)stepTraffic(actors,1/60,ped);
  assert.ok(taxi.x>10);
  for(const p of CITY_STOPS)assert.ok(driveSpawn(p,[]));
});

test('The suspended body loads the outside wheels when turning right',async()=>{
  const world=new THREE.Scene(),ride=new Roadster(world,await loadModel('roadster'));
  const input={yaw:0,pitch:0,looking:false} as PlayerInput;
  ride.call({x:0,z:0},[],input,{x:-299,z:82,heading:Math.PI/2});
  ride.drive.speed=10;
  for(let i=0;i<17;i++)ride.advance(1/60,{...go,steer:1},0,[]);
  ride.draw(0,false);
  const body=world.getObjectByName('Coachwork')!;
  // Local +Z is forward and +X is the driver's left.
  const outside=body.localToWorld(new THREE.Vector3(.8,.65,0));
  const inside=body.localToWorld(new THREE.Vector3(-.8,.65,0));
  assert.ok(outside.y<inside.y);
});

test('Traffic yields to a Roadster parked across both lanes and advances at the same speed at 15 fps',()=>{
  const results=[15,30,60].map(fps=>{
    const taxi={x:0,lane:22,direction:1 as const,kind:'cybercab' as const,length:4.7,speed:6.4};
    const traffic=[taxi];
    for(let i=0;i<9*fps;i++)stepTraffic(traffic,1/fps,{x:0,z:0});
    return taxi.x;
  });
  for(const x of results)assert.ok(Math.abs(x-57.6)<.01,String(x));
  const car=new THREE.Vector3(295,0,18.75);
  for(const direction of [-1,1] as const){
    const actor={x:295-50*direction,lane:direction===1?22:15.5,direction,kind:'semi' as const,length:17.7,speed:5.2};
    const vehicles=[actor];
    for(let j=0;j<1200;j++)stepTraffic(vehicles,1/60,{x:0,z:0},295,car);
    assert.ok((295-actor.x)*direction>12);
  }
});

test('Waiting behind the line lets a crossing Semi or Cybertruck clear Wacker in either direction',async()=>{
  const {build}=await import('./course-setup.ts');
  const {crossingAlert}=await import('../src/crossing.ts');
  const fleet=build().traffic;
  for(const [seconds,z,kind] of [[44,25.8,'semi'],[26,25.55,'cybertruck'],[28,19.3,'semi']] as const){
    const vehicles=fleet.map(v=>({...v}));
    const m=car();m.reset({x:295,z,heading:0});
    for(let i=0;i<seconds*15;i++)stepTraffic(vehicles,1/15,{x:0,z:0},295);
    const crossing=vehicles.find(v=>v.kind===kind&&Math.abs(v.lane-z)<4&&Math.abs(v.x-295)<v.length/2)!;
    assert.ok(crossing);
    assert.match(crossingAlert(m,0,vehicles)!,/Yield/);
    const start=crossing.x;
    for(let i=0;i<15*5;i++)stepTraffic(vehicles,1/15,m,295,m.position);
    assert.ok(Math.abs(crossing.x-start)>crossing.length*.5+2.35,kind+' still blocking the crossing');
  }
});

test('The relay warns a boosted driver while a full emergency stop is still possible in rain',async()=>{
  const {crossingAlert}=await import('../src/crossing.ts');
  const lorry={x:283,lane:22,direction:1 as const,kind:'semi' as const,speed:5.2,length:17.7};
  const m=car();m.reset({x:295,z:118,heading:0});m.speed=43;
  let alert=false;
  for(let i=0;i<150&&m.speed>0;i++){
    if(crossingAlert(m,m.speed,[lorry]))alert=true;
    m.update(1/30,{...PARKED,brake:alert,boost:!alert,power:alert?0:1},1,[]);
    lorry.x+=lorry.speed/30;
  }
  assert.ok(alert&&m.z>26,'stopped at '+m.z);
});

test('A turning truck yields before its front corner can shove a stationary Roadster across a legal parking space',async()=>{
  const {build}=await import('./course-setup.ts');
  const w=build();
  const m=car();m.reset({x:-107,z:-344.75,heading:0});
  const p=m.position.clone();
  for(let i=0;i<300;i++){
    w.update(i/30,1/30,m.position,0,m.position,undefined,m.position);
    m.update(1/30,PARKED,0,w.colliders);
  }
  assert.ok(m.position.distanceTo(p)<.01,'rolled '+m.position.distanceTo(p)+' m');
  const truck=w.cityTraffic[1];
  assert.equal(truck.velocity,0);
  for(let i=0;i<100;i++)w.update(10+i/30,1/30,new THREE.Vector3(),0,p);
  assert.ok(truck.velocity>3);
});

test('A tail bump cannot trap Wacker traffic in a permanent stop',()=>{
  for(const d of [-1,1] as const)for(const length of [4.7,5.7,17.7]){
    const car=new THREE.Vector3(-d*(length*.5+2.3),0,22);
    const actor={x:0,length,lane:22,kind:'cybercab' as const,direction:d,speed:6.7};
    const traffic=[actor];
    for(let j=0;j<60;j++)stepTraffic(traffic,1/60,car,0,car);
    assert.ok(actor.x*d>6,'leader froze because of a follower');
    const walker={x:actor.x-d*(length*.5+.52),z:22};
    for(let j=0;j<60;j++)stepTraffic(traffic,1/60,walker);
    assert.ok(actor.x*d>12,'pedestrian behind the tail stopped the leader');
  }
});

test('Free drive meets a slower cab, follows it through a stop and restarts on held Go',()=>{
  for(const fps of [15,60])for(const rain of [0,1]){
    const driver=car();driver.reset({x:-50,z:22,heading:Math.PI*.5});
    const lead={x:0,lane:22,direction:1 as const,length:4.7,kind:'cybercab' as const,
      speed:6.4,velocity:6.4,requestedStop:false};
    const flow={traffic:[lead],cityTraffic:[]};
    const box:CollisionBox={center:[0,.75,22],half:[2.42,.74,1.09],dynamic:true};
    for(let i=0;i<fps*18;i++){
      lead.requestedStop=i>=fps*7&&i<fps*12;
      stepTraffic(flow.traffic,1/fps,driver,driver.x,driver.position);
      box.center[0]=lead.x;
      driver.update(1/fps,go,rain,[box],flow);
      assert.ok(lead.x-driver.x>6.95,'following gap lost');
      if(i===fps*11)assert.ok(driver.speed<.35);
    }
    assert.ok(driver.following&&Math.abs(driver.speed-lead.velocity)<.15);
    assert.equal(driver.hits,0);
    driver.update(.08,{...go,boost:true},rain,[box],flow);
    assert.ok(!driver.following&&driver.speed>lead.velocity);
  }
});

test('Driver retains throttle in a challenge, a separate lane or crossing traffic',()=>{
  const expected=car();expected.reset({x:0,z:22,heading:Math.PI*.5});
  const turning=createCityTraffic().cars[0];
  Object.assign(turning,{x:10,z:22,velocity:2,angle:Math.PI*.5});
  const flow={traffic:[{x:10,lane:15.5,direction:1 as const,kind:'cybercab' as const,speed:1,length:4.7},
                      {x:18,lane:22,direction:-1 as const,kind:'cybercab' as const,speed:1,length:4.7}],cityTraffic:[turning]};
  const free=car();free.reset({x:0,z:22,heading:Math.PI*.5});
  for(let i=0;i<30;i++){
    expected.update(1/30,go,0,[]);
    free.update(1/30,go,0,[],flow);
  }
  assert.equal(free.speed,expected.speed);
  assert.ok(free.speed>8);
  turning.angle=0;
  free.update(.05,go,0,[],flow);
  expected.update(.05,go,0,[]);
  assert.ok(free.following&&free.braking&&free.speed<expected.speed);
});

test('A glancing bumper at Wacker lets the cross traffic finish, then the driver passes',async()=>{
  const {build}=await import('./course-setup.ts');
  for(const heading of [-.05,.025]){
    const w=build(),m=car();
    for(let i=0;i<44*15;i++)stepTraffic(w.traffic,1/15,{x:0,z:0},295);
    m.reset({x:295,z:26,heading});m.speed=4;
    const truck=w.traffic.find(v=>v.kind==='semi'&&Math.abs(v.x-295)<4)!;
    for(let j=0;j<240&&m.z>5;j++){
      w.update(44+j/30,1/30,m.position,0,m.position,undefined,m);
      m.update(1/30,go,Number(heading>0),w.colliders,w);
    }
    assert.ok(truck.x>306&&m.z<6,`truck ${truck.x} driver ${m.z}`);
  }
});

test('The fleet can pass alongside a parallel car without treating its driver as a pedestrian',()=>{
  const vehicle={x:0,lane:22,direction:1 as const,kind:'cybercab' as const,length:4.7,speed:6.4,halfWidth:1.18};
  const m={x:15,z:24.8,heading:Math.PI*.5};
  const vehicles=[vehicle];
  for(let i=0;i<90;i++)stepTraffic(vehicles,1/15,m,0,m);
  assert.ok(vehicle.x>30);
});

test('Free drive leaves room for the rear of a Cybertruck until it completes its turn',async()=>{
  const {build}=await import('./course-setup.ts');
  for(const rain of [0,1]){
    const w=build(),m=car();
    m.reset({x:-185,z:-351.09,heading:Math.PI*.5});
    for(let j=0;j<340;j++){
      w.update(j/30,1/30,m.position,0,m.position,undefined,m);
      m.update(1/30,go,rain,w.colliders,w);
      assert.equal(m.hits,0,`follower hit turning truck at ${m.x}`);
    }
    assert.ok(m.x>-95&&m.speed>10,'failed to resume after the truck cleared the lane');
  }
});
