import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,PerspectiveCamera} from 'three';
import {createSurveyAircraft,SurveyFlight,SURVEY_LEVELS} from '../src/survey-flight.ts';
import {RAIL_LINES,TUNNEL_RADIUS} from '../src/transit.ts';
import {RAIL_PORTALS} from '../src/rail-portals.ts';

test('the river flight envelope clears rail tubes and tower portals even at maximum steering input',()=>{
  const flight=new SurveyFlight(),camera=new PerspectiveCamera(56,390/844,.12,600);
  assert.equal(flight.connect(camera,200),false);
  assert.equal(flight.connect(camera,0),true);
  const railCeiling=Math.max(...RAIL_LINES.map(line=>line.height+1.45+TUNNEL_RADIUS+.12));
  for(const yaw of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
    flight.changeLevel();
    for(let i=0;i<1800;i++){
      flight.update(camera,1/60,{x:0,forward:1,run:false},yaw,Math.sin(i/100));
      const {x,y,z}=flight.position;
      assert.ok(camera.position.y>railCeiling && camera.position.z>=-55 && camera.position.z<=-6);
      camera.updateMatrixWorld();
      const onScreen=flight.position.clone().project(camera);
      assert.ok(Math.abs(onScreen.x)<.01 && onScreen.y>-.8 && onScreen.y<0);
      assert.ok(y>railCeiling && y<=82);
      assert.ok(x>=-218 && x<=182 && z>=-47 && z<=-14);
      for(const p of RAIL_PORTALS)assert.ok(Math.abs(x-p.x)>p.width/2 || Math.abs(z-p.z)>p.depth/2 || y>p.height);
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
  assert.match(route.guidance(start,-Math.PI/2), /Ahead/);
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
