import assert from 'node:assert/strict';
import test from 'node:test';
import {createSkylineShow,frameSkyline} from '../src/skyline-show.ts';
import {PerspectiveCamera,Scene,Vector3,Box3,Points,Mesh,MathUtils} from 'three';
import {loadModel} from './load-model.ts';
import {createWorld} from '../src/world.ts';
import {SurveyFlight,createSurveyAircraft} from '../src/survey-flight.ts';
import {CANYON_GATES,SkyTrial} from '../src/sky-trial.ts';
import {Airspace} from '../src/airspace.ts';
import {createDeliverySimulation} from '../src/delivery-drones.ts';
import {createLaunchSite} from '../src/launch.ts';
import type {WorldAssets} from '../src/assets.ts';

const names=['nature','drone','train','cybercab','cybertruck','semi','starship','tower','architecture'];
const assets=Object.fromEntries(await Promise.all(names.map(async n=>[n,await loadModel(n)]))) as unknown as WorldAssets;
const still={x:0,forward:0,run:false};
const c=new PerspectiveCamera(61,390/844,.12,600);

test('a dive stops over harbor galleries, shop blades, the orrery and recycled roofs',()=>{
  const w=createWorld(new Scene(),assets);
  for(const [x,z,top] of [[238.6,-38.62,9.18],[239.4,-22.75,7.58],[206.33,-37.3,3.94],
    [120.7,9.6,5.11],[161,-3.7,4.19],[14.04,29.47,10.67],[59.04,29.47,11.27],[7.04+12+132*5,29.97,10.67]]){
    const f=new SurveyFlight(w.airspace);
    f.connect(c);f.position.set(x,36,z);
    w.update(66,.01,new Vector3(),0,f.position);
    for(let i=0;i<105;i++)f.update(c,1/30,{...still,climb:-1,run:true},0,.22);
    assert.ok(f.position.y>top+.38,`descent through ${x}, ${z} to ${f.position.y}`);
    assert.ok(Math.abs(f.position.x-x)<.1&&Math.abs(f.position.z-z)<.1,'slid off a roof');
    assert.ok(w.airspace.clear(c.position.x,c.position.y,c.position.z,.11));
  }
});

test('the returning upper stage and booster displace the drone and release their old airspace',()=>{
  const air=new Airspace(),scene=new Scene();
  const launch=createLaunchSite(scene,assets,air),view=new Vector3(245,54,-28);
  const ship=scene.getObjectByName('Active Starship')!,booster=scene.getObjectByName('Recovery booster')!;
  const p=new Vector3();
  let points=0;
  for(let i=0;i<=90*10;i++){
    launch.update(i*.1,.1,view);scene.updateMatrixWorld();
    for(const stage of [ship,booster]){
      const height=stage===ship?39:26;
      for(let j=0;j<=height;j+=2){
        stage.localToWorld(p.set(0,j,0));
        if(p.y>205)continue;
        assert.ok(!air.clear(p.x,p.y,p.z),`unprotected stage at ${p.toArray()}`);
        points++;
      }
    }
  }
  assert.ok(points>13500);
  launch.update(70,0,view);
  assert.equal(air.clear(265.818,108.043,-34.060),false);
  launch.update(0,0,view);
  assert.equal(air.clear(265.818,108.043,-34.060),true);
});

test('a low camera clears the water taxi and Semi lanes when tilted up',()=>{
  const air=new Airspace(),q=new Vector3();
  for(const [x,y,z,pitch,ceiling] of [[85,5.45,22,-.63,4.48],[21,3.36,-23.5,-.43,2.57]]){
    const f=new SurveyFlight(air);f.connect(c);f.position.set(x,y,z);
    for(let i=0;i<60;i++){
      f.update(c,1/60,still,-Math.PI/2,pitch);
      for(let k=0;k<=20;k++){
        q.lerpVectors(f.position,c.position,k/20);
        assert.ok(q.y>ceiling,'boom entered a moving vehicle lane');
      }
    }
  }
});

test('there is a continuous path above Blue, below Red and between towers, with wall sliding at boost',()=>{
  const w=createWorld(new Scene(),assets),v=new Vector3();
  // Walk the actual production index. Follow x=24 around the shoulder of Tribune.
  for(let z=-30;z>=-117;z-=.15){
    const p=new Vector3(26.2,19.3,z);
    assert.equal(w.airspace.resolve(p,v),false,'unexpected barrier '+p.toArray());
  }
  const f=new SurveyFlight(w.airspace);f.connect(c);f.position.set(26.2,19.3,-104);
  for(let i=0;i<20;i++)f.update(c,1/30,{x:-1,forward:.42,run:true},0,.1);
  assert.ok(f.position.x>=24&&f.position.x<24.8,'crossed Tribune east face '+f.position.toArray());
  assert.ok(f.position.z< -107&&f.speed>6,'wall killed tangential movement');
  const b=new Box3().setFromCenterAndSize(new Vector3(13,37,-110),new Vector3(19,74,18));
  for(let i=0;i<36;i++){
    f.update(c,1/60,still,-Math.PI*.5,.25);
    assert.ok(!b.containsPoint(c.position),'boom cut into the tower');
  }
});

test('the freight fleet yields to free flight and resumes after the pilot passes',()=>{
  const traffic=createDeliverySimulation([]),other=traffic.drones[1];
  const air=new Airspace();
  air.couriers=traffic.drones.map(d=>d.position);
  const p=new Vector3(7.5,10.5,15),walk=new Vector3(-57,0,-40);
  let wait=0;
  for(let j=0;j<18*60;j++){
    traffic.step(1/60,walk,p);
    if(other.waiting)wait++;
    assert.ok(p.distanceTo(other.position)>2.9,'rotors crossed');
  }
  assert.ok(wait>120);
  const v=new Vector3(0,0,-4);
  p.copy(other.position);p.z+=1;
  air.resolve(p,v);
  assert.ok(p.distanceTo(other.position)>2.62&&v.z===0);
  p.set(9,57,-28);
  for(let j=0;j<20*60;j++)traffic.step(1/60,walk,p);
  assert.ok(other.deliveries>0);
});

test('the drone cannot be trapped against the harbor deck or ceiling by a moving stage',()=>{
  const air=new Airspace(),scene=new Scene();
  const launch=createLaunchSite(scene,assets,air);
  for(const [x,y,z,start] of [[220,36,-22,40],[262,192,-22,12],[267,205,-22,13],[265,108,-34,55]]){
    const f=new SurveyFlight(air);f.position.set(x,y,z);f.connect(c);
    for(let j=0;j<30*65;j++){
      launch.update(start+j/30,1/30,f.position);
      f.update(c,1/30,{...still,climb:x===220&&j<95?-1:0,run:true},0,.22);
      const p=f.position;
      assert.ok(air.clear(p.x,p.y,p.z,.3),'aircraft squeezed at '+p.toArray());
      assert.ok(air.clear(c.position.x,c.position.y,c.position.z,.12),'eye clipped into harbor');
      assert.ok(p.distanceTo(c.position)>.5,'camera collapsed');
    }
  }
});

test('the 875 North Michigan taper and stepped terraces leave air over the setbacks',()=>{
  const world=createWorld(new Scene(),assets);
  const air=world.airspace;
  for(const [x,z,top] of [[-32.5,-119.6,63],[43,-210,150]]){
    const f=new SurveyFlight(air);
    f.position.set(x,205,z);f.connect(c);
    for(let i=0;i<450;i++)f.update(c,1/30,{...still,climb:-1,run:true},0,.22);
    assert.ok(f.position.y<top,'invisible wall '+f.position.toArray());
    assert.ok(f.position.y>38,'missed the facade');
  }
});

test('booster wake at the ceiling clears the aircraft gradually instead of snapping sideways',()=>{
  const air=new Airspace(),launch=createLaunchSite(new Scene(),assets,air);
  for(const hz of [20,60,120]){
    const f=new SurveyFlight(air);f.position.set(262,36,-22);f.connect(c);
    const prev=f.position.clone();
    for(let j=0;j<hz*31;j++){
      const t=j/hz;launch.update(t,1/hz,f.position);
      f.update(c,1/hz,{...still,run:true,climb:t<9.2?1:0},0,.2);
      const delta=f.position.distanceTo(prev);prev.copy(f.position);
      assert.ok(delta*hz<25,'jump '+delta+' m at '+t);
    }
  }
});

test('Canyon run clears production towers, taxis and tracks using digital throttle and lift in both weather modes',()=>{
  const w=createWorld(new Scene(),assets),air=w.airspace;
  const probe=new Vector3(),v=new Vector3();
  for(let i=1;i<CANYON_GATES.length;i++){
    const a=CANYON_GATES[i-1],b=CANYON_GATES[i];
    const n=Math.ceil(a.distanceTo(b)*8);
    for(let j=0;j<=n;j++){
      probe.lerpVectors(a,b,j/n);
      assert.ok(!air.resolve(probe,v),'blocked segment to ring '+(i+1)+' at '+probe.toArray());
    }
  }
  for(const storm of [0,1])for(const hz of [10,15,30,60,120]){
    const store=new Map<string,string>();
    const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,value:string)=>{store.set(k,value);}};
    const trial=new SkyTrial(storage),flight=new SurveyFlight(air),dt=1/hz;
    flight.connect(c);trial.start(flight.position,'canyon');
    let held={...still,climb:0};
    for(let k=0;k<hz*70&&trial.active;k++){
      const b=trial.target!,p=flight.position;
      const dx=p.x-b.x,dz=p.z-b.z,h=Math.hypot(dx,dz);
      const alt=b.y-p.y-flight.verticalSpeed*.093;
      // Digital inputs can only be changed every ~110 ms, never by setting a position.
      if(k%Math.max(1,Math.round(hz*.11))===0)held={
        x:0,forward:h>flight.speed*.159+.71?1:0,run:h>11||Math.abs(alt)>12,climb:Math.abs(alt)>.64?Math.sign(alt):0
      };
      flight.update(c,dt,held,Math.atan2(dx,dz),Math.max(-1.35,Math.min(1.35,.12+Math.atan2(-alt,h))),{storm});
      assert.ok(!flight.obstructed,'pilot contacted a building at '+p.toArray());
      assert.ok(air.clear(c.position.x,c.position.y,c.position.z,.12),'camera obstructed at '+c.position.toArray());
      trial.sample(p,flight.heading,dt);
    }
    assert.equal(trial.index,12);
    const loaded=new SkyTrial(storage);
    assert.equal(loaded.best,null,'Canyon ghost replaced the Sky time');
    loaded.start(flight.position,'canyon');
    assert.equal(loaded.best?.seconds,trial.elapsed);
    assert.equal(loaded.best?.splits?.length,12);
    assert.equal(trial.medal,'Gold');
    assert.ok(loaded.replay(10,probe)!==undefined);
  }
});

test('a boosted descent over the Jackson Cybertruck stops on the flight floor without a sideways jump',()=>{
  const w=createWorld(new Scene(),assets);
  for(const mass of [0,1])for(const hz of [10,30,60,120]){
    const f=new SurveyFlight(w.airspace);
    f.connect(c);f.position.set(38.05,6,3);
    w.update(66,.01,new Vector3(),0,f.position);
    for(let i=0;i<hz;i++){
      f.update(c,1/hz,{...still,climb:-1,run:true},0,.22,{mass});
      assert.ok(Math.hypot(f.position.x-38.05,f.position.z-3)<.001,'drifted during vertical descent');
    }
    assert.ok(Math.abs(f.position.y-w.airspace.floor(38.05,3,!!mass))<.001);
    assert.ok(Math.abs(f.verticalSpeed)<.001);
  }
});

test('a rapid turn beside the skyline keeps rotor tips in portrait view',()=>{
  const w=createWorld(new Scene(),assets),f=new SurveyFlight(w.airspace);
  const camera=new PerspectiveCamera(61,390/844,.12,600);
  f.position.set(26,8,92);f.connect(camera);
  const pt=new Vector3();
  for(let i=0;i<82;i++){
    w.update(i/30,1/30,new Vector3(),i/30,f.position,f.position);
    f.update(camera,1/30,{x:0,forward:i<36?1:0,run:true},i<45?Math.PI/2:Math.PI*1.5,.2);
    if(i<45)continue;
    camera.updateMatrixWorld();
    assert.ok(w.airspace.clear(camera.position.x,camera.position.y,camera.position.z,.12));
    for(const x of [-1.17,1.17])for(const z of [-.94,.94]){
      pt.set(x,.04,z).add(f.position).project(camera);
      assert.ok(Math.abs(pt.x)<1&&Math.abs(pt.y)<1&&Math.abs(pt.z)<1,`cropped guard at frame ${i}`);
    }
  }
});

test('boosting under the Blue and western piers leaves a clear camera path around the aircraft',()=>{
  const w=createWorld(new Scene(),assets),avatar=new Vector3(12,0,6),pt=new Vector3();
  const {aircraft}=createSurveyAircraft();
  const shell=(aircraft.children[0] as Mesh).geometry.getAttribute('position');
  for(const [x,y,z] of [[-4,7,-18],[-4,9,-18],[-109,7,-38]]){
    for(const [aspect,hz,mass] of [[390/844,30,0],[390/844,15,1],[16/9,30,0]]){
      const camera=new PerspectiveCamera(56,aspect,.12,600);
      const f=new SurveyFlight(w.airspace),dt=1/hz;
      f.position.set(x,y,z);f.connect(camera);
      let t=0;
      const turn=(seconds:number,angle:number,pitch:number,forward=0)=>{
        for(let i=0;i<Math.ceil(hz*seconds);i++){
          t+=dt;
          w.update(t,dt,avatar,t,f.position,f.position);
          f.update(camera,dt,{x:0,forward,run:true},angle-Math.PI/2,pitch,{mass});
          camera.fov=MathUtils.damp(camera.fov,(aspect<.8?61:55)+f.speed*.34,5.2,dt);
          camera.updateProjectionMatrix();camera.updateMatrixWorld();
          aircraft.position.copy(f.position);
          aircraft.rotation.set(f.attitude.x,f.attitude.y,f.attitude.z,'YXZ');aircraft.updateMatrixWorld();
          for(let k=0;k<=36;k++){
            pt.lerpVectors(f.position,camera.position,k/36);
            assert.ok(w.airspace.clear(pt.x,pt.y,pt.z,.12),'obstruction between pilot and camera');
          }
          for(let j=0;j<shell.count;j+=29){
            pt.fromBufferAttribute(shell,j).applyMatrix4(aircraft.matrixWorld).project(camera);
            if(Math.max(Math.abs(pt.x),Math.abs(pt.y),Math.abs(pt.z))>=1)
              assert.fail(`cropped at ${x},${y},${z} after ${t}s at ${hz} Hz`);
          }
        }
      };
      turn(.8,0,.27,1);turn(.25,0,.27);
      for(const [a,b] of [[Math.PI,.27],[Math.PI/2,.85],[-Math.PI/2,-.75],[Math.PI,-.75],[0,.85],[Math.PI,.27]])turn(.65,a,b);
    }
  }
});

test('all 360 lights stay visible and clear of buildings throughout the replay, including phone framing',()=>{
  const scene=new Scene(),w=createWorld(scene,assets),show=createSkylineShow(scene);
  const lights=scene.getObjectByName('River lights · Chicago’s four six-point stars') as Points;
  const pos=lights.geometry.getAttribute('position'),point=new Vector3(),probe=new Vector3();
  assert.equal(pos.count,360);assert.equal(lights.visible,false);
  for(const aspect of [16/9,1191/854,1,.9,.84,390/844,.4]){
    const camera=new PerspectiveCamera(aspect<.8?61:55,aspect,.12,600);
    frameSkyline(camera);camera.updateMatrixWorld();
    for(let half=0;half<48;half++){
      show(true,half/2,camera);
      for(let i=0;i<pos.count;i++){
        point.fromBufferAttribute(pos,i);
        if(half%4===0&&i%5===0)for(let k=0;k<=36;k++){
          probe.lerpVectors(point,camera.position,k/36);
          assert.ok(w.airspace.clear(probe.x,probe.y,probe.z,.12),'obstruction at '+probe.toArray());
        }
        point.project(camera);
        assert.ok(Math.abs(point.x)<.92&&Math.abs(point.y)<.76&&Math.abs(point.z)<1);
      }
    }
  }
  show(false,12);assert.ok(!lights.visible);
});
