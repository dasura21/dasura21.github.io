import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {loadModel} from './load-model.ts';
import {RoadsterDrive,driveSpawn,PARKED,stepOut} from '../src/drive.ts';
import {Roadster} from '../src/roadster.ts';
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
