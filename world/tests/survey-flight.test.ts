import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {SurveyFlight,SURVEY_LEVELS} from '../src/survey-flight.ts';
import {RAIL_LINES,TUNNEL_RADIUS} from '../src/transit.ts';
import {RAIL_PORTALS} from '../src/rail-portals.ts';

test('the river flight envelope clears rail tubes and tower portals even at maximum steering input',()=>{
  const flight=new SurveyFlight(),camera=new PerspectiveCamera();
  assert.equal(flight.connect(camera,200),false);
  assert.equal(flight.connect(camera,0),true);
  const railCeiling=Math.max(...RAIL_LINES.map(line=>line.height+TUNNEL_RADIUS));
  for(const yaw of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
    flight.changeLevel();
    for(let i=0;i<1800;i++){
      flight.update(camera,1/60,{x:0,forward:1,run:false},yaw,.2);
      const {x,y,z}=camera.position;
      assert.ok(y>railCeiling && y<=82);
      assert.ok(x>=-104 && x<=104 && z>=-47 && z<=-14);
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
  assert.ok(Math.abs(camera.position.y-36.4)<1e-9);
  flight.update(camera,0,still,0,.3);assert.ok(Math.abs(camera.position.y-36.4)<1e-9);
  for(let i=0;i<600;i++)flight.update(camera,.016,still,0,.3);
  assert.equal(camera.position.y,SURVEY_LEVELS[1]);
  flight.disconnect(camera);
  assert.ok(camera.position.equals(position)&&camera.quaternion.equals(rotation));
});
