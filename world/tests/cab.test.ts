import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Scene, Vector3, Mesh, InstancedMesh} from 'three';
import {canLaunch,SurveyFlight} from '../src/survey-flight.ts';
import {CabRide,findDropOff} from '../src/cab.ts';
import {createTrafficState,stepTraffic,type RoadVehicle} from '../src/traffic.ts';
import {createWorld} from '../src/world.ts';
import {loadModel} from './load-model.ts';

test('Cybercab requests brake the actual queue and resume after the passenger gets out',()=>{
  for(const hz of [20,60,120]){
    const c=new PerspectiveCamera(55,390/844,.12,600);
    const fleet:RoadVehicle[]=[
      {x:0,lane:22,direction:1,speed:6.7,kind:'cybercab',length:4.7},
      {x:-24,lane:22,direction:1,speed:5.2,kind:'semi',length:17.7}
    ];
    const ride=new CabRide(fleet);
    ride.board(0);ride.request();
    let t=0,complete=false;
    for(;t<15*hz;t++){
      const prev=fleet[0].velocity??6.7;
      stepTraffic(fleet,1/hz,ride.passenger);
      complete=ride.update(c,1/hz,false);
      assert.ok(prev-ride.speed<=3.5/hz+1e-8);
      assert.ok(fleet[0].x-fleet[1].x>=14.2-1e-7);
      assert.ok(c.position.x>fleet[1].x+fleet[1].length/2);
      if(complete)break;
    }
    assert.ok(complete);
    assert.equal(ride.speed,0);
    assert.ok(Math.abs(t/hz-2.41)<.08);
    assert.ok(Math.abs(fleet[0].x-6.41)<.02);
    const dest=ride.leave([]);
    assert.equal(dest?.z,28.4);
    assert.equal(ride.active,false);
    for(let i=0;i<hz*4;i++)stepTraffic(fleet,1/hz,dest!);
    assert.ok((fleet[0].velocity??0)>6.5);
  }
});

test('switching live cabs releases pending stops, frames the correct lane and never wraps the passenger',()=>{
  const c=new PerspectiveCamera(55,16/9,.12,600);
  const fleet=createTrafficState(),ride=new CabRide(fleet);
  ride.board(0);ride.request();ride.change();
  assert.equal(ride.direction,-1);
  assert.ok(fleet.every(v=>!v.requestedStop));
  let last=ride.passenger.x;
  for(let t=0;t<3200;t++){
    stepTraffic(fleet,.05,ride.passenger);ride.update(c,.05,false);
    const x=ride.passenger.x;
    assert.ok(x<=last&&last-x<.36);
    assert.ok(c.position.x>x&&c.position.z>=12.9);
    const center=new Vector3(x,.82,15.5);
    c.updateMatrixWorld(true);
    center.project(c);
    assert.ok(Math.max(Math.abs(center.x),Math.abs(center.y))<.6);
    last=x;
  }
  assert.ok(last< -720);
  ride.hood=true;ride.update(c,.016,true);
  assert.ok(c.position.x<last&&c.position.y>1.5);
});

test('stop search clears pillars and takes a door-side path',()=>{
  const cab=createTrafficState()[0];cab.x=-47.5;
  const stop=findDropOff(cab,[{center:[cab.x,4,28.9],half:[.4,4,.4]}])!;
  assert.ok(stop.z>27&&stop.z<31);
  assert.ok(Math.abs(stop.x-cab.x)>=.96);
});

test('service roofs remain in four bounded batches and both curbs work across streamed districts',async()=>{
  const scene=new Scene();
  const world=createWorld(scene,Object.fromEntries(await Promise.all(
    ['architecture','cybercab','cybertruck','semi','train','drone','starship','tower','nature'].map(async n=>[n,await loadModel(n)]))) as unknown as import('../src/assets.ts').WorldAssets);
  const roof=scene.getObjectByName('Roof gardens, collectors and Chicago water tanks')!;
  assert.equal(roof.children.length,4);
  const vehicles=createTrafficState();
  const at=new Vector3();
  for(const i of [-700,-32,-6,-4,-3,-2,-1,0,1,2,3,4,6,32,700]){
    at.x=i*132;world.update(0,0,at);
    for(const m of roof.children as InstancedMesh[]){
      assert.ok(m.count<=m.instanceMatrix.count);
      if(!m.name.endsWith('glow'))assert.ok(m.count>0);
      assert.equal(m.visible,m.count>0);
      assert.equal(m.castShadow,false);
    }
    for(const v of [vehicles[0],vehicles[4]])for(let n=-66;n<66;n+=.5){
      v.x=at.x+n;
      const dest=findDropOff(v,world.colliders);
      assert.ok(dest&&Math.abs(dest.x-v.x)<4.5,'no safe curb at '+v.x+' in lane '+v.lane);
    }
  }
});

test('switching from a distant taxi leaves the pilot on the curb and reconnects to the real aircraft',()=>{
  for(const d of [-1,1] as const){
    const camera=new PerspectiveCamera();
    const fleet=createTrafficState(),ride=new CabRide(fleet),flight=new SurveyFlight();
    ride.board(10.8,d);
    for(let i=0;i<55*30;i++)stepTraffic(fleet,1/30,ride.passenger);
    const dest=ride.leave([])!;
    assert.ok(Math.abs(dest.x)>182&&canLaunch(dest.x),'expanded airspace includes the far curb');
    camera.position.set(dest.x,1.8,dest.z);
    assert.ok(flight.connect(camera));
    assert.deepEqual(flight.position.toArray(),[0,36,-30]);
    flight.position.set(-120,82,-25);
    flight.disconnect(camera);
    assert.equal(camera.position.x,dest.x);
    assert.ok(flight.connect(camera));
    assert.deepEqual(flight.position.toArray(),[-120,82,-25]);
  }
});

test('a distant pedestrian can watch central traffic on the train and then take a local cab',()=>{
  for(const x of [-1503,1448.56]){
    const fleet=createTrafficState(),ride=new CabRide(fleet),visitor={x,z:8.8};
    stepTraffic(fleet,1/30,visitor);
    assert.ok(fleet.every(v=>Math.abs(v.x)>410));
    const distance=fleet.map(v=>v.odometer);
    stepTraffic(fleet,0,visitor,0);
    assert.ok(fleet.filter(v=>Math.abs(v.x)<410).length>15);
    assert.deepEqual(fleet.map(v=>v.odometer),distance);
    ride.board(x);
    assert.ok(Math.abs(ride.passenger.x-x)<125);
  }
});

test('the cab remains fully in frame even with a queue tight behind it',async()=>{
  const body=await loadModel('cybercab'),vertices:Vector3[]=[];
  body.updateMatrixWorld(true);
  body.traverse(o=>{
    if(!(o instanceof Mesh))return;
    const positions=o.geometry.attributes.position;
    for(let i=0;i<positions.count;i++)vertices.push(new Vector3().fromBufferAttribute(positions,i).applyMatrix4(o.matrixWorld));
  });
  const p=new Vector3();
  for(const aspect of [390/844,360/900,16/9])for(const direction of [1,-1] as const){
    const fleet:RoadVehicle[]=[0,-7.7].map(x=>({x:x*direction,lane:22,direction,speed:0,length:4.7,kind:'cybercab'}));
    const ride=new CabRide(fleet),c=new PerspectiveCamera(aspect<.8?61:55,aspect,.12,600);
    ride.board(0);
    for(let i=0;i<95;i++){
      fleet[1].x-=.048*direction;
      ride.update(c,1/60,true);c.updateMatrixWorld();
      for(const v of vertices){
        p.set(v.z*direction,v.y+.025,22-v.x*direction).project(c);
        if(Math.abs(p.x)>=1||Math.abs(p.y)>=1)assert.fail('clipped bodywork '+p.toArray()+' at '+aspect);
      }
    }
  }
});
