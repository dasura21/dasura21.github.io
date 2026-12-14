import test from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,PerspectiveCamera,Scene,Vector3,Box3,InstancedMesh} from 'three';
import {ContactClock,spatialMix} from '../src/soundscape.ts';
import {location} from '../src/navigation.ts';
import {Dispatch,JOBS,PORTS} from '../src/missions.ts';
import {SurveyFlight} from '../src/survey-flight.ts';
import {createDispatchScene} from '../src/dispatch-scene.ts';
import {Raycaster} from 'three';
import {patrol,createCrew} from '../src/crew.ts';
import {createTraffic} from '../src/traffic.ts';
import {HarborCamera} from '../src/districts.ts';
import {createLaunchSite,LAUNCH_CYCLE} from '../src/launch.ts';
import {RAIL_LINES,railLength,TUNNEL_RADIUS,sampleRail} from '../src/transit.ts';
import {RailRide} from '../src/rail-ride.ts';
import {RiverTour,TAXI_ROUTES,taxiPosition,createRiverTaxis} from '../src/river-taxis.ts';
import {loadModel} from './load-model.ts';
import type {WorldAssets} from '../src/assets.ts';
import {createWorld} from '../src/world.ts';
import {PLACES} from '../src/atlas.ts';
import {createMotor} from '../src/player.ts';

async function models(names:string[]){
  return Object.fromEntries(await Promise.all(names.map(async name=>[name,await loadModel(name)]))) as unknown as WorldAssets;
}

test('changing two flight levels above a delivery point never latches in midair',()=>{
  for(const fps of [20,30,60,120]){
    const job=new Dispatch(),flight=new SurveyFlight(),cam=new PerspectiveCamera();
    job.select('garden');flight.connect(cam,0);
    const destination=job.dock!.point;
    flight.position.set(destination.x,36,destination.z);
    flight.changeLevel();flight.changeLevel();
    function hover(seconds:number){
      for(let i=0;i<seconds*fps;i++){
        const target=job.assist(flight.position,flight.level);
        flight.update(cam,1/fps,{x:0,forward:0,run:false},0,.3,{target,locked:job.busy});
        job.fly(flight.position,flight.speed,1/fps,flight.level,flight.verticalSpeed);
      }
    }
    hover(8);
    assert.equal(flight.position.y,82);assert.ok(!job.busy,'stuck winch at '+fps+' Hz');
    assert.ok(job.select('steps'));job.select('garden');
    flight.changeLevel();flight.changeLevel();hover(8);
    assert.equal(job.carrying,'garden');
  }
});

test('a carried package remains on board across a reload even while visiting a station',()=>{
  let data='';
  const store={getItem:()=>data,setItem:(_key:string,text:string)=>{data=text;}};
  const d=new Dispatch(store);
  d.select('power');const from=d.dock!.point;
  for(let i=0;i<48;i++)d.fly(from,0,.05,0,0);
  assert.equal(d.carrying,'power');
  d.select('bridge');const resume=new Dispatch(store);
  assert.equal(resume.carrying,'power');
  assert.ok(!resume.select('mail'));assert.ok(resume.select('power'));
  assert.equal(resume.dock!.name,'Jackson');assert.equal(resume.step,1);
  const to=resume.dock!.point;
  for(let i=0;i<48;i++)resume.fly(to,0,.05,1,0);
  const returned=new Dispatch(store);
  assert.equal(returned.port(JOBS[4]),resume.port(JOBS[4]));
  assert.equal(returned.carrying,undefined);
  assert.ok(returned.done('power'));
});

test('four minutes of traffic queued at a pedestrian in a storm stay inside fixed instance budgets',async()=>{
  const scene=new Scene();
  const fleet=createTraffic(scene,await models(['cybercab','semi','cybertruck']));
  const at=new Vector3(31,.03,22);
  fleet.setMood(1);
  const original=scene.getObjectByName('Wacker Drive light and shade · glow') as InstancedMesh;
  let peak=0;
  try{
    for(let i=0;i<240*20;i++){
      fleet.update(i/20,.05,at);
      peak=Math.max(peak,original.count);
    }
    assert.ok(peak>180&&peak<=original.instanceMatrix.count,'stress test needs a long real queue');
    assert.equal(original,scene.getObjectByName(original.name));
  }finally{fleet.dispose();}
});

test('whole spacecraft and booster remain below the toolbar and above the bottom bar throughout flight',async()=>{
  const assets=await models(['tower','starship']);
  const top=new Box3().setFromObject(assets.starship).max.y;
  const scene=new Scene(),site=createLaunchSite(scene,assets),visitor=new Vector3();
  const ship=scene.getObjectByName('Active Starship')!,booster=scene.getObjectByName('Recovery booster')!;
  const lens=new HarborCamera(),p=new Vector3();
  for(const aspect of [16/9,901/854,390/844,320/780])for(const wide of [false,true]){
    const camera=new PerspectiveCamera(55,aspect,.1,600);
    lens.board(camera);lens.wide=wide;
    for(let i=0;i<LAUNCH_CYCLE*12;i++){
      const t=i/12;
      site.update(t,.083,visitor);lens.update(camera,t,false);camera.updateMatrixWorld();
      for(const stage of [booster,ship]){
        stage.updateWorldMatrix(true,false);
        for(const y of [0,stage===ship?top:27]){
          p.set(0,y,0).applyMatrix4(stage.matrixWorld).project(camera);
          assert.ok(Math.abs(p.x)<.91&&Math.abs(p.y)<.79,aspect+' at '+t+'s projected '+p.toArray());
        }
      }
    }
    lens.leave(camera);
  }
});

test('patrol phase is driven by total distance on outbound and return legs',()=>{
  for(let route=0;route<8;route++){
    for(let f=1;f<960;f++){
      const t=f/10,a=patrol(route,t),b=patrol(route,t+.001);
      const travelled=Math.hypot(a.x-b.x,a.z-b.z);
      if(a.walk>.3)assert.ok(Math.abs(travelled-(b.phase-a.phase)*1.28)<1e-6,'route '+route+' at '+t+'s');
    }
  }
});

test('all seven map destinations are clear of walls and within range of the right exhibit',async()=>{
  const scene=new Scene(),w=createWorld(scene,await models(['cybercab','semi','cybertruck','tower','starship','nature','architecture','train','drone']));
  const motor=await createMotor(w.colliders,true);
  try{
    for(const place of PLACES){
      motor.reset(place);
      assert.ok(location(motor.position).startsWith(place.title),'wrong district at '+place.title);
      w.update(0,1/60,motor.position);motor.setColliders(w.colliders);
      for(let j=0;j<25;j++)motor.update(1/60,0,0);
      assert.ok(Math.abs(place.x-motor.position.x)<.01&&Math.abs(place.z-motor.position.z)<.01,place.title+' blocked');
      for(const c of w.colliders){
        if(c.center[1]+c.half[1]<.05||c.center[1]-c.half[1]>1.92)continue;
        const dx=Math.max(0,Math.abs(place.x-c.center[0])-c.half[0]),dz=Math.max(0,Math.abs(place.z-c.center[2])-c.half[2]);
        assert.ok(Math.hypot(dx,dz)>.294,place.title+' overlaps '+c.center);
      }
      assert.equal(w.exhibits.find(e=>Math.hypot(e.position[0]-place.x,e.position[2]-place.z)<4.2)?.id,place.exhibit);
    }
  }finally{motor.dispose();}
});

test('taxi turns clear bridge decks, wake directions track hulls, ride cameras return to a walking pose',()=>{
  const camera=new PerspectiveCamera(61,390/844,.1,600),at=new Vector3(),dir=new Vector3(),film=new RiverTour(),rail=new RailRide();
  camera.position.set(57,2,11);camera.lookAt(59,1,10);
  const original=camera.position.clone(),look=camera.quaternion.clone(),scene=new Scene();
  const boats=createRiverTaxis(scene),m=new Matrix4(),point=new Vector3();
  for(let i=0;i<TAXI_ROUTES.length;i++){
    const line=TAXI_ROUTES[i];film.board(camera,line.centerX);
    for(let j=0;j<240;j++){
      const t=j/240*railLength(line)/line.speed;
      boats.update(t,1,false);taxiPosition(i,t,at,dir);
      const wake=boats.wakes[i];assert.ok(Math.abs(wake.x-at.x)<1e-6&&Math.abs(wake.w-dir.z)<1e-6);
      m.copy(boats.poses[i]);
      for(const x of [-1.55,1.55])for(const z of [-4.32,4.32]){
        point.set(x,.6,z).applyMatrix4(m);
        for(const bridge of [-101,31,163])assert.ok(Math.abs(point.x-bridge)>6.2);
      }
      for(const deck of [false,true]){
        film.deck=deck;film.update(camera,t);camera.updateMatrixWorld();
        assert.ok(camera.position.y>1&&camera.position.z< -10&&camera.position.z> -50);
      }
    }
    film.leave(camera);
    assert.ok(original.equals(camera.position)&&look.equals(camera.quaternion));
  }
  boats.dispose();
  rail.board(camera);
  for(const line of RAIL_LINES){
    assert.equal(rail.line,line);
    for(let j=0;j<100;j++){
      const t=j/100*railLength(line)/line.speed;
      rail.facingTrain=j%2===0;rail.update(camera,t,false);
      assert.ok(camera.position.y>=line.height+1.8);
      assert.ok(rail.timeScale(t,false)>.12&&rail.timeScale(t,false)<=.5);
      assert.ok(rail.timeScale(t,true)<rail.timeScale(t,false));
    }
    rail.next();
  }
  rail.leave(camera);assert.ok(original.equals(camera.position)&&look.equals(camera.quaternion));
});

test('boost-release motion matches the flight instruments, with no docking velocity snap',()=>{
  const cam=new PerspectiveCamera(),flight=new SurveyFlight();
  flight.connect(cam,0);flight.position.set(-40,36,-16);
  const pad=PORTS[0].point;
  while(flight.position.x<15.2)flight.update(cam,1/60,{x:1,forward:0,run:true},0,0);
  const start=flight.position.x,before=flight.speed;
  flight.update(cam,1/60,{x:0,forward:0,run:false},0,0,{target:pad});
  assert.ok(Math.abs((flight.position.x-start)*60-(flight.speed+before)/2)<.16);
});

test('the drone camera clears every berth and the upper surface of the Red guideway',()=>{
  const scene=new Scene(),orders=new Dispatch(),view=createDispatchScene(scene,orders);
  const platform=scene.getObjectByName('Aerial freight berths')!;
  const eyeToBody=new Vector3(),ray=new Raycaster();
  const flight=new SurveyFlight();
  const idle={x:0,forward:0,run:false};
  const camera=new PerspectiveCamera(55,390/844,.12,600);
  const test=(x:number,y:number,z:number,pitch:number,yaw:number)=>{
    flight.position.set(x,y,z);flight.connect(camera,0);
    flight.update(camera,1/60,idle,yaw,pitch);
    view(0,.016,.3,flight.position,flight.position,true,false);
    platform.updateMatrixWorld(true);
    eyeToBody.subVectors(flight.position,camera.position);
    ray.set(camera.position,eyeToBody.clone().normalize());ray.far=eyeToBody.length();
    for(const line of RAIL_LINES){
      for(let i=0;i<28;i++){
        const p=camera.position.clone().lerp(flight.position,i/28);
        const radial=Math.hypot(Math.max(0,Math.abs(p.x-line.centerX)-line.halfStraight),p.z-line.centerZ)-line.radius;
        assert.ok(Math.hypot(radial,p.y-line.height-1.45)>TUNNEL_RADIUS+.12,'camera entered '+line.name);
      }
    }
    assert.equal(ray.intersectObjects(platform.children,false).length,0,'the berth eclipses the drone '+[x,y,z,pitch,yaw]);
    flight.disconnect(camera);
  };
  test(-35,36,-45,-.63,0);
  for(const aspect of [390/844,16/9]){
    camera.aspect=aspect;
    for(const port of PORTS){
      const {x,y,z}=port.point,s=port.side==='south'?1:-1;
      for(const dy of [0,-2,-3.5])for(const angle of [-.63,-.4,0,.4])for(const dx of [-1,0,1]){
        test(x+dx,Math.max(36,y+dy),z+s*1.95,angle,s===1?0:Math.PI);
      }
    }
  }
});

test('portrait and desktop water taxi chase views fit the hull through every bend and clear the piers',()=>{
  const film=new RiverTour(),scene=new Scene(),craft=createRiverTaxis(scene),point=new Vector3(),axis=new Vector3();
  for(const aspect of [390/844,320/780,16/9]){
    const cam=new PerspectiveCamera(55,aspect,.12,600);
    for(const [index,r] of TAXI_ROUTES.entries()){
      film.board(cam,r.centerX);
      for(let i=0;i<300;i++){
        const t=i/300*railLength(r)/r.speed;
        film.update(cam,t);cam.updateMatrixWorld();craft.update(t,.8,false);
        for(const side of [-1,1])for(const end of [-1,1])for(const h of [.42,2.58]){
          point.set(side*1.52,h,end*(h<1?4.32:3.48)-(h<1?0:.48)).applyMatrix4(craft.poses[index]).project(cam);
          assert.ok(Math.abs(point.x)<1&&Math.abs(point.y)<1,'taxi cropped '+[aspect,index,t]+' '+point.toArray());
        }
        const at=taxiPosition(index,t).position;
        for(let k=0;k<=10;k++){
          point.lerpVectors(at,cam.position,k/10);
          for(let s=0;s<railLength(RAIL_LINES[0]);s+=24){
            sampleRail(RAIL_LINES[0],s,axis);
            if(axis.x>23&&axis.x<39)continue;
            assert.ok(Math.hypot(point.x-axis.x,point.z-axis.z)>1,'taxi behind a pier '+[index,t,point.x,point.z]);
          }
        }
      }
      film.leave(cam);
    }
  }
  craft.dispose();
});

test('robot crews keep their instance buffers through close calls and changing detail levels',()=>{
  const scene=new Scene(),update=createCrew(scene),d=new Dispatch();
  const mesh=scene.getObjectByName('River crew · articulated service robots · light') as InstancedMesh;
  const original=mesh.instanceMatrix;
  for(let j=0;j<220;j++){
    const p=new Vector3(Math.sin(j*.041)*40,0,Math.cos(j*.061)*31-20);
    update(j*.03,.03,p,p,d,j%2,false,j%3===0);
    assert.ok(mesh.count>0&&mesh.count<=original.count);
  }
  assert.equal(mesh.instanceMatrix,original);
});

test('pedestrians and vendors are solid, visible and clear of the market and promenade furniture',async()=>{
  const scene=new Scene(),world=createWorld(scene),crowd=createCrew(scene),d=new Dispatch();
  for(const time of Array.from({length:240},(_,i)=>i)){
    for(let i=0;i<crowd.colliders.length;i++){
      const {x,z}=patrol(i,time);
      for(const {center:[cx,cy,cz],half:[w,h,l],dynamic} of world.colliders){
        if(dynamic||cy-h>1.76||cy+h<.01)continue;
        if(Math.hypot(Math.max(Math.abs(x-cx)-w,0),Math.max(Math.abs(z-cz)-l,0))<.25)
          assert.fail('route '+i+' entered '+[cx,cy,cz]);
      }
    }
  }
  const motor=await createMotor(world.colliders.concat(crowd.colliders),true);
  try{
    const visitor=motor.position;
    const [x,,z]=crowd.colliders[0].center;
    motor.reset({x,z:z-1.36});
    for(let f=0;f<180;f++){
      const eye=f<90?visitor:new Vector3(-128,1,1);
      crowd(f/60,.016,eye,visitor,d,1,false,false);
      motor.update(1/60,0,1.7);
      const [cx,,cz]=crowd.colliders[0].center;
      assert.ok(Math.hypot(visitor.x-cx,visitor.z-cz)>.49);
    }
    assert.ok(visitor.z<z&&visitor.z>z-1,'the pedestrian blocks a walk-through');
  }finally{motor.dispose();}
});

test('contact sounds follow alternating footsteps once, with independent airborne and impact events',()=>{
  const clock=new ContactClock();
  assert.equal(clock.tick(0,.41,2,true),null);
  assert.equal(clock.tick(.1,.51,2,true),'left');
  assert.equal(clock.tick(.11,.49,2,true),null);
  assert.equal(clock.tick(.14,.51,2,true),null);
  assert.equal(clock.tick(.54,.04,2,true),'right');
  assert.equal(clock.tick(.6,.05,2,false),'jump');
  assert.equal(clock.tick(.91,.7,2,false),null);
  assert.equal(clock.tick(1.21,.71,2,true),'land');
  assert.equal(clock.tick(1.24,.08,2,true),null);
  assert.equal(clock.tick(2,.84,0,true),null);
});

test('source position controls sound direction, attenuation and pitch',()=>{
  const right=new Vector3(1,0,0),heading=new Vector3(1,0,0);
  const approach=spatialMix(new Vector3(-7,0,0),right,heading,18,7);
  assert.equal(approach.pan,-1);assert.equal(approach.level,.5);assert.ok(approach.doppler>1);
  const pass=spatialMix(new Vector3(12,0,0),right,heading,18,7);
  assert.ok(pass.doppler<1&&pass.pan===1&&pass.level<approach.level);
});

test('a service robot steps out of a runner’s path and returns to its lane',async()=>{
  const scene=new Scene(),world=createWorld(scene),crowd=createCrew(scene,world),d=new Dispatch();
  const motor=await createMotor(world.colliders.concat(crowd.colliders),true);
  try{
    const [x,,z]=crowd.colliders[2].center;
    let farthest=0;
    motor.reset({x:x-8,z});
    const runner=motor.position;
    for(let i=0;i<390;i++){
      crowd(i/60,1/60,runner,runner,d,0,false,true);
      const [a,,b]=crowd.colliders[2].center;
      farthest=Math.max(farthest,Math.abs(b-z));
      motor.update(1/60,4.6,0);
      assert.ok(Math.hypot(runner.x-a,runner.z-b)>.49);
      for(const {center:[cx,cy,cz],half:[w,h,l],dynamic} of world.colliders){
        if(dynamic||cy-h>1.76||cy+h<.04)continue;
        assert.ok(Math.abs(cx-a)>w+.23||Math.abs(cz-b)>l+.208,'side step collided with street furniture');
      }
    }
    assert.ok(farthest>.7&&runner.x>x+13,'visitor blocked on north bank');
    assert.equal(crowd.colliders[2].center[2],z);
  }finally{motor.dispose();}
});

test('lead train stays in frame around bends on portrait screens with reduced motion',async()=>{
  const lead=(await loadModel('train')).getObjectByName('TrainLead')!;
  const rail=new RailRide(),eye=new Vector3(),side=new Vector3(),point=new Vector3();
  const pieces:Vector3[]=[];
  lead.updateMatrixWorld(true);
  lead.traverse(o=>{
    if(!('geometry' in o))return;
    const position=(o as InstancedMesh).geometry.attributes.position;
    for(let j=0;j<position.count;j+=4)pieces.push(new Vector3().fromBufferAttribute(position,j).applyMatrix4(o.matrixWorld));
  });
  for(const aspect of [360/900,390/844])for(const reduced of [false,true]){
    const c=new PerspectiveCamera(61,aspect,.12,600);
    rail.board(c);
    c.fov=Math.max(reduced?61:69,rail.minimumFov(aspect));c.updateProjectionMatrix();
    for(let j=0;j<3;j++){
      const line=rail.line;
      for(let i=0;i<50;i++){
        const d=railLength(line)*i/50;
        rail.update(c,(d-line.offset)/line.speed,reduced);c.updateMatrixWorld();
        sampleRail(line,d,eye,side);
        for(const p of pieces){
          point.set(eye.x+p.x*side.z+p.z*side.x,eye.y+p.y,eye.z-p.x*side.x+p.z*side.z).project(c);
          if(Math.abs(point.x)>1||Math.abs(point.y)>1)assert.fail('framing '+line.name+' '+point.toArray());
        }
      }
      rail.next();
    }
    rail.leave(c);
  }
});

test('a sight line through both taxi cabins clears the seat tops and all four windows face outwards',()=>{
  const scene=new Scene(),boats=createRiverTaxis(scene);
  const glass=scene.getObjectByName('Water taxi · panoramic windows') as InstancedMesh;
  const cabin=glass.parent!;
  const v=new Vector3(),direction=new Vector3(),ray=new Raycaster(),m=new Matrix4();
  const geometry=glass.geometry,buffer=glass.instanceMatrix;
  let disposed=false;
  geometry.addEventListener('dispose',()=>disposed=true);
  assert.ok(!Array.isArray(glass.material)&&glass.material.transparent&&!glass.material.depthWrite&&glass.material.opacity<.6);
  for(const t of [0,1.2,7.3,18.52,25.06]){
    boats.update(t,t>9?1:0,false);
    scene.updateMatrixWorld(true);
    // Raycaster uses bounds even on dynamic, non-frustum-culled meshes.
    for(const mesh of cabin.children)if(mesh instanceof InstancedMesh)mesh.computeBoundingSphere();
    for(const [index,base] of boats.poses.entries()){
      glass.getMatrixAt(index,m);
      for(let i=0;i<16;i++)assert.ok(Math.abs(base.elements[i]-m.elements[i])<.00001);
      for(const [x,z,dx,dz] of [[2.5,-1.61,-1,0],[-2.5,-1.61,1,0],[.265,4.7,0,-1],[.265,-4.7,0,1]]){
        ray.set(v.set(x,2.032,z).applyMatrix4(base),direction.set(dx,0,dz).transformDirection(base));
        ray.far=dx?5:9.4;
        const hits=ray.intersectObject(cabin,true);
        assert.deepEqual(hits.map(hit=>hit.object.name),[glass.name],`boat ${index} at ${t} from ${x}, ${z}`);
      }
    }
    assert.equal(geometry,glass.geometry);assert.equal(buffer,glass.instanceMatrix);
  }
  boats.dispose();
  assert.ok(disposed);assert.equal(scene.children.length,0);
});

test('All four outer districts have active sidewalks clear of lanes, entrances and hosts',async()=>{
  const {DISTRICTS,roadClearance,CITY_STOPS,HOST_POINTS}=await import('../src/streets.ts');
  const {build}=await import('./course-setup.ts');
  const {Attempt}=await import('../src/circuit.ts');
  const scene=new Scene(),world=build(scene),update=createCrew(scene,world),dispatch=new Dispatch();
  const meshes=scene.getObjectByName('River crew · articulated service robots')!;
  const lights=scene.getObjectByName('River crew · articulated service robots · light') as InstancedMesh;
  const c=update.colliders,origin=new Vector3();
  for(const [i,d] of DISTRICTS.entries()){
    const p=new Vector3(d.x,0,d.z);
    const residents=c.filter(({center:[x,,z]})=>Math.hypot(x-d.x,z-d.z)<72);
    assert.ok(residents.length>=2,'no walkers at '+d.name);
    world.update(0,0,p);
    const leg=new Attempt(i);
    const fixed=world.colliders.filter(b=>!b.dynamic&&b.center[1]-b.half[1]<1.76&&b.center[1]+b.half[1]>.01);
    for(let j=0;j<180;j++){
      update(j/10,.1,p,p,dispatch,0,j%2===0,j%3===0,leg);
      assert.ok(lights.count>0||j%3===0);
      assert.ok(meshes.visible);
      for(const b of residents){
        const [x,,z]=b.center;
        assert.ok(roadClearance(x,z)<-2);
        for(const q of [CITY_STOPS[i],HOST_POINTS[i]])assert.ok(Math.hypot(x-q.x,z-q.z)>2);
        for(const {center:[a,,h],half:[w,,v]} of fixed)
          assert.ok(Math.abs(x-a)>w+.34||Math.abs(z-h)>v+.34,'pedestrian clipped at '+[x,z]);
      }
    }
    const [x,,z]=residents[0].center;
    for(let j=0;j<40;j++)update(18+j/10,.1,origin,origin,dispatch,1,false,false);
    assert.ok(Math.hypot(x-residents[0].center[0],z-residents[0].center[2])>.01,'did not resume the walk');
  }
});
