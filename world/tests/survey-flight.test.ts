import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,PerspectiveCamera} from 'three';
import {createSurveyAircraft,SurveyFlight,SURVEY_LEVELS} from '../src/survey-flight.ts';
import {RAIL_LINES,TUNNEL_RADIUS,sampleRail,railLength} from '../src/transit.ts';
import {AIRSPACE,Airspace} from '../src/airspace.ts';
const still={x:0,forward:0,run:false};
function pilot(f:SurveyFlight,c:PerspectiveCamera,hz:number,seconds:number,forward=0,climb=0,x=0,run=false,heading=0){
  for(let i=0;i<Math.round(seconds*hz);i++)f.update(c,1/hz,{x,forward,run,climb},heading,.21);
}

test('a manual descent can cross below the Blue tube, hover, and return to a preset',()=>{
  for(const hz of [10,20,30,60,120]){
    const flight=new SurveyFlight(),camera=new PerspectiveCamera(56,390/844,.12,600);
    assert.equal(flight.connect(camera,AIRSPACE.east+1),false);
    assert.equal(flight.connect(camera,0),true);
    pilot(flight,camera,hz,3,0,-1);
    pilot(flight,camera,hz,1.5);
    const y=flight.position.y;
    assert.ok(y>7.2&&y<8.2&&flight.manual);
    pilot(flight,camera,hz,2.5,1);
    assert.ok(flight.position.z< -59,'north bank inaccessible');
    assert.ok(Math.abs(y-flight.position.y)<.001,'hover drift');
    flight.disconnect(camera);flight.connect(camera);
    pilot(flight,camera,hz,2);
    assert.ok(Math.abs(y-flight.position.y)<.001,'reconnecting changed the altitude');
    // Rise in clear air behind the station.
    flight.position.set(-13,y,-75);
    flight.changeLevel(58);
    pilot(flight,camera,hz,10);
    assert.ok(!flight.manual);assert.equal(flight.position.y,58);
    pilot(flight,camera,hz,15,0,1,0,true);
    assert.equal(flight.position.y,AIRSPACE.max);
    pilot(flight,camera,hz,15,0,-1,0,true);
    assert.equal(flight.position.y,AIRSPACE.min);
  }
});

test('airframe and chase boom stay outside the curved ends and straights of all three tubes',()=>{
  const air=new Airspace(),n=new Vector3(),c=new PerspectiveCamera(56,390/844,.12,600);
  for(const line of RAIL_LINES){
    for(let i=0;i<32;i++){
      const track=sampleRail(line,railLength(line)*i/32).position;
      track.y+=1.45;
      assert.equal(air.clear(track.x,track.y,track.z),false);
      const f=new SurveyFlight(air);f.connect(c);
      f.position.copy(track);f.position.y+=8;
      for(let j=0;j<45;j++){
        f.update(c,.05,{...still,climb:-1,run:true},i*.4,-.61);
        assert.ok(f.position.y>=track.y+TUNNEL_RADIUS+1.31,'tunnelled through '+line.name);
        c.updateMatrixWorld();
        const projected=n.copy(f.position).project(c);
        assert.ok(Math.abs(projected.x)<.01&&projected.y>-.8&&projected.y<0);
        for(let k=0;k<=20;k++){
          n.lerpVectors(f.position,c.position,k/20);
          assert.ok(air.clear(n.x,n.y,n.z,.11),'blocked camera at '+n.toArray());
        }
      }
    }
  }
});

test('flight changes height at a bounded rate, pauses at zero time and restores the original walking camera',()=>{
  const camera=new PerspectiveCamera();camera.position.set(88,2,7);camera.lookAt(84,1,0);
  const position=camera.position.clone(),rotation=camera.quaternion.clone(),flight=new SurveyFlight();
  flight.connect(camera,85);flight.changeLevel();
  const still={x:0,forward:0,run:false};
  flight.update(camera,.05,still,0,.3);
  assert.ok(flight.position.y>36&&flight.position.y<36.4);
  const y=flight.position.y;
  flight.update(camera,0,still,0,.3);assert.equal(flight.position.y,y);
  for(let i=0;i<600;i++){
    const prev=flight.position.y;
    flight.update(camera,.016,still,0,.3);
    assert.ok(flight.position.y-prev<=8*.016+.00001&&flight.position.y>=prev);
  }
  assert.equal(flight.position.y,SURVEY_LEVELS[1]);
  flight.disconnect(camera);
  assert.ok(camera.position.equals(position)&&camera.quaternion.equals(rotation));
});

import {RiverSurvey} from '../src/river-survey.ts';
import {Vector3} from 'three';
test('survey requires a continuous hover at the correct altitude at each landmark',()=>{
  const route=new RiverSurvey();
  const start = new Vector3(0,36,-30);
  assert.match(route.guidance(start,0), /Turn right/);
  assert.equal(route.guidance(start,-Math.PI/2),'Ahead · East · 36 m');
  assert.match(route.guidance(start,-Math.PI), /Turn left/);
  for(let i=0;i<3;i++){
    const point=route.target.point.clone();
    for(let j=0;j<10;j++)route.sample(point,.05);
    route.sample(point.clone().add(new Vector3(0,-9,0)),.05);
    for(let j=0;j<5;j++)route.sample(point,.05);
    assert.equal(route.progress,i);
    for(let j=0;j<10;j++)route.sample(point,.05);
    assert.equal(route.progress,i+1);
  }
  assert.match(route.guidance(new Vector3(),0),/complete/);
  route.reset();assert.equal(route.progress,0);
});

test('the rendered aircraft and its rotors fit in the phone and desktop chase views', () => {
  const {aircraft, spin} = createSurveyAircraft();
  assert.equal(aircraft.children.length, 2);
  aircraft.position.set(0,0,0);
  const bounds = new Box3().setFromObject(aircraft);
  for (const aspect of [390/844, 16/9]) {
    const camera = new PerspectiveCamera(53, aspect, .1, 1000);
    const flight = new SurveyFlight();
    flight.connect(camera, 0);
    for (let i=0; i<120; i++) flight.update(camera, 1/60, {x:1,forward:1,run:false}, .7, .32);
    aircraft.position.copy(flight.position);
    aircraft.rotation.set(flight.attitude.x, flight.attitude.y, flight.attitude.z, 'YXZ');
    spin(2);
    camera.updateMatrixWorld();
    aircraft.updateMatrixWorld();
    for (const x of [bounds.min.x,bounds.max.x]) for (const y of [bounds.min.y,bounds.max.y]) for (const z of [bounds.min.z,bounds.max.z]) {
      const projected = new Vector3(x,y,z).applyMatrix4(aircraft.matrixWorld).project(camera);
      assert.ok(Math.abs(projected.x)<1 && Math.abs(projected.y)<1);
    }
  }
});

test('one height action selects any objective directly and manual lift can always override it',()=>{
  const camera=new PerspectiveCamera(60,1,.12,600);
  for(const [start,y] of SURVEY_LEVELS.entries()){
    for(const [target,goal] of SURVEY_LEVELS.entries()){
      const flight=new SurveyFlight();
      flight.connect(camera);flight.recall({x:0,y,z:-30});
      assert.equal(flight.preset(),(start+1)%SURVEY_LEVELS.length);
      assert.equal(flight.preset(goal),target);
      flight.changeLevel(goal);
      assert.equal(flight.level,target);
      flight.changeLevel(goal); // Repeated presses cannot overshoot the job.
      pilot(flight,camera,60,9);
      assert.equal(flight.position.y,goal);
      pilot(flight,camera,60,.5,0,-1);
      assert.ok(flight.manual&&flight.position.y<goal-2);
      flight.changeLevel(goal);
      pilot(flight,camera,60,4);
      assert.equal(flight.position.y,goal);
    }
  }
});
