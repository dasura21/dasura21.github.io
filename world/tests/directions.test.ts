import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {directions,departure,DROP_OFFS,StreetTrip} from '../src/directions.ts';
import {CITY_STOPS,STREETS,HOST_POINTS,crossesRiver,roadClearance} from '../src/streets.ts';
import {driveSpawn,stepOut} from '../src/drive.ts';
import {build} from './course-setup.ts';

test('Directions from either lane, the edge of town and the endless road use only connected vehicle streets',()=>{
  const starts=[];
  for(const road of STREETS){
    for(let s=Math.max(-1197,road.lo);s<=Math.min(1253,road.hi);s+=18.5){
      for(const lateral of [-2.9,2.9]){
        starts.push(road.east?{x:s,z:road.axis+lateral}:{x:road.axis+lateral,z:s});
      }
    }
  }
  assert.ok(starts.length>1000);
  for(const from of starts)for(const id of DROP_OFFS.keys()){
    const path=directions(from,id);
    assert.deepEqual(path.at(-1),DROP_OFFS[id]);
    assert.ok(path.length<9);
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      assert.ok(a.x===b.x||a.z===b.z);
      if(Math.min(a.z,b.z)<-40&&Math.max(a.z,b.z)>-20)assert.ok(crossesRiver(a.x));
      const divisions=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/7);
      for(let k=0;k<=divisions;k++){
        const f=k/divisions;
        assert.ok(roadClearance(a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f)>5);
      }
    }
  }
});

test('Missing a turn gives a fresh route, while an early or late turn inside the junction stays on course',()=>{
  for(const id of DROP_OFFS.keys()){
    const p={x:0,z:18.5,heading:departure({x:0,z:4},id)*Math.PI*.5};
    const trip=new StreetTrip(p,id);
    const first=trip.goal;
    assert.match(trip.hint,/Right|Left/);
    assert.match(new StreetTrip({...p,heading:-p.heading},id).hint,/around/);
    const q={...p,x:first.x};
    trip.update(q);
    assert.notDeepEqual(trip.goal,first);
    q.x+=Math.sin(p.heading)*21;
    trip.update(q);
    const recovery=directions(q,id);
    assert.deepEqual(trip.path,recovery);
    for(const c of recovery.slice(1)){
      trip.update({...c,heading:0});
    }
    assert.ok(trip.arrived);
    assert.match(trip.hint,/Park/);
  }
});

test('Newly summoned Roadsters point toward the picked host. Every drop-off has a walkable exit by the entrance',()=>{
  const world=build();
  for(const host of DROP_OFFS.keys()){
    const src=new Vector3(0,0,4);
    world.update(0,0,src);
    const preferred=departure(src,host);
    const car=driveSpawn(src,world.colliders,preferred)!;
    assert.ok(car);
    const trip=new StreetTrip(car,host);
    assert.ok(trip.remaining>100);
    assert.doesNotMatch(trip.hint,/around/);
    const point=DROP_OFFS[host];
    const pavement=CITY_STOPS[host].z-point.z;
    const pose={x:point.x,z:point.z+2.93*Math.sign(pavement),heading:Math.PI*.5*Math.sign(pavement)};
    world.update(0,0,new Vector3().copy(point));
    trip.update(pose);
    assert.ok(trip.arrived);
    const exit=stepOut(pose,world.colliders);
    assert.ok(exit);
    assert.ok(roadClearance(exit.x,exit.z)<-.3);
    const h=HOST_POINTS[host];
    assert.ok(Math.hypot(exit.x-h.x,exit.z-h.z)<23);
  }
});

test('Wacker and all city streets keep both travel lanes clear of permanent vertical structures',()=>{
  const w=build();
  w.update(0,0,new Vector3());
  for(const box of w.colliders){
    const {center:[x,y,z],half:[a,b,c]}=box;
    if(box.dynamic||y+b<=.12||y-b>4.6)continue;
    for(const r of STREETS){
      const along=r.east?x:z,across=r.east?z:x;
      const axial=Math.max(r.lo-along,along-r.hi,0);
      const side=Math.abs(across-r.axis);
      const clearance=Math.hypot(Math.max(0,side-(r.east?c:a)),Math.max(0,axial-(r.east?a:c)));
      // Bridge portals have curb returns where the roadway narrows.
      assert.ok(clearance>r.half-1.7,r.name+' blocked by '+box.center.join(','));
    }
  }
});

test('The Pink Line clears Wacker in both Blender levels of detail and leaves a framed opening below',async()=>{
  const {loadModel}=await import('./load-model.ts');
  const {Box3}=await import('three');
  const architecture=await loadModel('architecture');
  for(const detail of ['Near','Far']){
    const object=architecture.getObjectByName('PortalPink'+detail)!;
    const bounds=new Box3().setFromObject(object,true);
    assert.ok(bounds.min.y*38>=7.99);
  }
  const w=build();
  for(const x of [-47.5,-32.5]){
    for(const z of [8.82,29.3]){
      assert.ok(w.colliders.some(({center:[a,y,c],half:h})=>a===x&&c===z&&y-h[1]<.1&&y+h[1]>6));
    }
    for(let z=12;z<=25;z+=1){
      assert.ok(!w.colliders.some(({center:[a,y,c],half:h,dynamic})=>!dynamic&&Math.abs(x-a)<h[0]+.85&&Math.abs(z-c)<h[2]+.85&&y-h[1]<4.5&&y+h[1]>.2));
    }
  }
});

test('An upcoming turn stays on the HUD until the driver actually takes it, even when the next turn is opposite',()=>{
  for(const id of [0,2,3]){
    const origin={x:-6,z:18.5};
    const dir=departure(origin,id),heading=dir*Math.PI/2;
    const p={x:origin.x,z:18.5+dir*3.5,heading};
    const trip=new StreetTrip(p,id);
    const x=trip.goal.x;
    trip.update({...p,x:x-11*dir});
    const turn=trip.hint;
    assert.match(turn,/(Right|Left) now/);
    for(let i=-9;i<=3;i++) {
      trip.update({...p,x:x+i*dir});
      assert.equal(trip.hint,turn,'junction '+x+' with '+i+' m progress');
    }
    const zDir=Math.sign(trip.goal.z-18.5);
    trip.update({x,z:18.5+5*zDir,heading:zDir<0?0:Math.PI});
    assert.notEqual(trip.hint,turn);
  }
});

test('The Park cue includes a full stop from boost even in rain',async()=>{
  const {RoadsterDrive,PARKED}=await import('../src/drive.ts');
  for(const rain of [0,1])for(const speed of [10,22,32,40]){
    const m=new RoadsterDrive();
    m.reset({x:-204,z:79.07,heading:-Math.PI/2});m.speed=speed;
    const route=new StreetTrip(m,0);
    assert.ok(!route.parkNow(m,rain));
    let park=false;
    for(let tick=0;tick<480&&Math.abs(m.speed)>.01;tick++){
      if(route.parkNow(m,rain))park=true;
      m.update(1/30,{...PARKED,power:park?0:1,brake:park},rain,[]);
      route.update(m);
    }
    assert.ok(park&&route.remaining<16,'stop '+speed+' remaining '+route.remaining);
  }
});

test('Either travel lane leads from the car door to each host with the parked Roadster and pedestrians solid',async()=>{
  const {createMotor}=await import('../src/player.ts');
  const {createGroundGuide}=await import('../src/wayfinding.ts');
  const {Roadster}=await import('../src/roadster.ts');
  const {loadModel}=await import('./load-model.ts');
  const {Scene}=await import('three');
  const {createCrew}=await import('../src/crew.ts');
  const {Dispatch}=await import('../src/missions.ts');
  const scene=new Scene(),world=build(scene);
  const crew=createCrew(scene,world),dispatch=new Dispatch();
  const car=new Roadster(scene,await loadModel('roadster'));
  for(const id of DROP_OFFS.keys()){
    const h=HOST_POINTS[id],pin=DROP_OFFS[id];
    world.update(0,0,new Vector3().copy(pin));
    const boxes=world.colliders.concat(crew.colliders,car.parked);
    const guide=createGroundGuide(boxes),motor=await createMotor(boxes,true);
    try{
      for(const lane of [-1,1])for(const offset of [0,-13,13]){
        const pose={x:pin.x+offset,z:pin.z+lane*2.93,heading:Math.PI*.5*lane};
        car.call(pose,boxes,{} as never,pose);
        const exit=car.leave(boxes,true,h);
        assert.ok(exit);
        motor.reset(exit);
        for(let i=0;i<420&&motor.position.distanceTo(h)>3;i++){
          crew(i/60,1/60,motor.position,motor.position,dispatch,0,false,true);
          const p=motor.position,target=guide(p,h);
          const d=Math.hypot(target.x-p.x,target.z-p.z);
          motor.update(1/60,(target.x-p.x)*4.6/d,(target.z-p.z)*4.6/d);
        }
        assert.ok(motor.position.distanceTo(h)<4.3,`Host ${id} lane ${lane} offset ${offset} stopped at ${motor.position.toArray()}`);
      }
    }finally{motor.dispose();}
  }
});
