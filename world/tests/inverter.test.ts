import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Scene, Vector3} from 'three';
import {createSurveyAircraft} from '../src/survey-flight.ts';
import {createInverter,LATCH,PICKUP_SECONDS,RETURN_SECONDS} from '../src/inverter.ts';
import {RELIGHT} from '../src/courses.ts';
import {Attempt,CircuitBook} from '../src/circuit.ts';
import {createCircuitScene} from '../src/circuit-world.ts';

const dock=RELIGHT.gates.at(-1)!.point;
const car={x:295,z:-135,heading:0};
const name='Blackout relay · inverter';

test('The relay moves one pack from roof to skids to pad and keeps the receiving platform until the celebration ends',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera();
  const {aircraft}=createSurveyAircraft(),kit=createInverter(scene),draw=createCircuitScene(scene);
  const book=new CircuitBook();
  const drive=new Attempt(3),flight=new Attempt(3,false,30);
  kit.carry(undefined,car,aircraft);
  assert.equal(scene.getObjectByName(name),undefined);
  kit.carry(drive,car,aircraft);
  const box=scene.getObjectByName(name)!;
  const roof=box.position.clone();
  assert.ok(roof.y>1.3&&roof.y<1.44);
  kit.pickup(LATCH,car,aircraft,camera);
  assert.ok(roof.distanceTo(box.position)<1e-6);
  kit.pickup(PICKUP_SECONDS,car,aircraft,camera);
  assert.ok(aircraft.position.distanceTo(RELIGHT.start)<1e-6);
  const slung=box.position.clone();
  kit.carry(flight,car,aircraft);
  assert.equal(scene.getObjectsByProperty('name',name).length,1);
  assert.ok(slung.distanceTo(box.position)<1e-6);
  flight.state='won';
  draw(camera.position,10,book,flight);
  const gate=scene.getObjectByName('Four Star Circuit · course')!;
  assert.ok(gate.children.some(child=>child.visible&&child.count>0));
  kit.deliver(LATCH,dock,aircraft,camera,false);
  const landed=box.position.clone();
  assert.ok(landed.y<dock.y-.5&&landed.y>dock.y-.59);
  kit.deliver(RETURN_SECONDS,dock,aircraft,camera,false);
  assert.ok(aircraft.position.y-dock.y>2);
  assert.ok(box.position.distanceTo(landed)<1e-6);
  const pulse=scene.getObjectByName('Kinzie · power returns')!;
  assert.ok(pulse.visible);
  kit.carry(undefined,car,aircraft);
  assert.equal(box.visible||pulse.visible,false);
});

test('Both relay shots keep the load and pilot in frame even at the edges of the zone on phones',()=>{
  const scene=new Scene(),kit=createInverter(scene),{aircraft}=createSurveyAircraft();
  const prev=new Vector3(),screen=new Vector3();
  // Sample the ducted fan rims, including the two nearest the lens.
  const rim:Vector3[]=[];
  for(const x of [-.73,.73])for(const z of [-.6,.6])for(let j=0;j<8;j++){
    const a=j*Math.PI/4;
    rim.push(new Vector3(x+.42*Math.sin(a),.12,z+.42*Math.cos(a)));
  }
  for(const ratio of [320/915,390/844,.86,1,1344/800,820/393]){
    const camera=new PerspectiveCamera(ratio<.8?61:55,ratio,.12,560);
    for(let n=0;n<12;n++){
      const a=n*Math.PI/6;
      const start={x:dock.x+3.48*Math.cos(a),y:dock.y+1.62,z:dock.z+3.48*Math.sin(a)};
      const pose={x:car.x+2.8*Math.cos(a),z:car.z+5*Math.sin(2*a),heading:a};
      for(const drop of [true,false]){
        for(let k=0;k<=120;k++){
          if(drop)kit.deliver(k*RETURN_SECONDS/120,start,aircraft,camera,false);
          else kit.pickup(k*PICKUP_SECONDS/120,pose,aircraft,camera);
          const box=scene.getObjectByName(name)!;
          for(const obj of [box,aircraft]){
            screen.copy(obj.position).project(camera);
            assert.ok(Math.abs(screen.x)<.8&&Math.abs(screen.y)<.82&&Math.abs(screen.z)<1);
          }
          for(const edge of rim){
            screen.copy(edge).applyQuaternion(aircraft.quaternion).add(aircraft.position).project(camera);
            const margin=Math.max(Math.abs(screen.x),Math.abs(screen.y));
            assert.ok(margin<.98,`Aspect ${ratio} delivery ${drop} angle ${n} tick ${k} cropped at ${margin}`);
          }
          if(k)assert.ok(prev.distanceTo(box.position)<1.1);
          prev.copy(box.position);
        }
      }
    }
  }
});
