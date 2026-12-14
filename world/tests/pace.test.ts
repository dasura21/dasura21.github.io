import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {Attempt,CircuitBook} from '../src/circuit.ts';
import {targetLap,samplePace,splitAt} from '../src/pace.ts';
import {createPaceCar} from '../src/pace-car.ts';
import {crossingAlert} from '../src/crossing.ts';
import {roadClearance} from '../src/streets.ts';
import {createAsphalt,DrivingLights} from '../src/surfaces.ts';
import {loadModel} from './load-model.ts';

test('Rafa launches beside the player, clears the real gates and stops on the advertised beat',()=>{
  const p=new THREE.Vector3(),prev=new THREE.Vector3();
  for(const pro of [false,true])for(const hz of [20,30,60,120]){
    const a=new Attempt(0,pro);
    let prior=0;
    samplePace(0,pro,prev);
    assert.ok(Math.abs(a.leg.start.z-prev.z)>4);
    for(let tick=1;tick<=(targetLap(pro)+1)*hz&&a.playing;tick++){
      const t=tick/hz,angle=samplePace(t,pro,p);
      const speed=prev.distanceTo(p)*hz;
      assert.ok(Math.abs(speed-prior)*hz<12,'no instant acceleration');
      for(const d of [-1.4,1.4])assert.ok(roadClearance(p.x+d*Math.sin(angle),p.z-d*Math.cos(angle))>1);
      const event=a.advance(p,1/hz,speed);
      if(event)assert.ok(Math.abs(t-splitAt(a.index-1,pro))<1.5/hz);
      prev.copy(p);prior=speed;
    }
    assert.equal(a.misses,0);
    assert.equal(a.state,'won');
    assert.ok(Math.abs(a.split!)<1.5/hz);
    assert.ok(Math.abs(a.time-targetLap(pro))<1.5/hz);
    if(Math.abs(a.time-targetLap(pro))<1e-6){
      const book=new CircuitBook();
      book.store(a);
      assert.equal(book.unlocked(6),false,'A tie at '+hz+' Hz is still a tie');
    }
  }
});

test('Beating the correct difficulty unlocks the seventh enamel, including after reloading',()=>{
  for(const pro of [false,true]){
    let data='';
    const save={getItem:()=>data,setItem:(_:string,v:string)=>{data=v;}};
    const book=new CircuitBook(save),a=new Attempt(0,pro);
    a.clock=targetLap(pro);a.state='won';book.store(a);
    assert.ok(book.unlocked(1));assert.ok(!book.unlocked(6));
    a.clock-=.4;book.store(a);book.repaint(6);
    assert.ok(book.unlocked(6));assert.equal(book.stars,1);
    assert.equal(new CircuitBook(save).paint,6);
    assert.ok(!book.unlocked(7));
  }
});

test('The racing projection reuses a single Roadster skin, fades on overlap and leaves on end',async()=>{
  const scene=new THREE.Scene(),asset=await loadModel('roadster');
  const draw=createPaceCar(scene,asset),a=new Attempt(0),player=a.leg.start;
  draw(player);assert.equal(scene.children.length,0);
  const ghost=draw(player,a)!;assert.equal(scene.children.length,1);
  const mesh=scene.children[0] as THREE.Mesh;
  assert.ok(mesh.visible&&mesh.geometry.index!.count<39000);
  assert.equal((mesh.children[0] as THREE.Mesh).geometry,mesh.geometry);
  assert.ok(mesh.geometry.attributes.lightLevel);
  draw(ghost,a);assert.ok(!mesh.visible);
  draw(player,a,ghost);assert.ok(!mesh.visible);
  draw(player,a);assert.ok(mesh.visible);
  draw(player,new Attempt(3));assert.ok(!mesh.visible);
});

test('Both streets use a single car light pose with braking and an explicit off switch',()=>{
  const beam=new DrivingLights();
  const roads=[createAsphalt(false,beam),createAsphalt(true,beam)];
  beam.aim(new THREE.Vector3(34,0,18.5),Math.PI*.5,true);
  for(const m of roads){
    const shader={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <roughnessmap_fragment>\n#include <emissivemap_fragment>',uniforms:{}} as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader,{} as THREE.WebGLRenderer);
    assert.equal(shader.uniforms.beam.value,beam.pose);
    assert.equal(shader.uniforms.brakeLamp,beam.brake);
    assert.ok(shader.fragmentShader.includes('beamProfile'));
    m.dispose();
  }
  assert.equal(beam.pose.x,34);
  assert.equal(beam.pose.z,1);assert.equal(beam.brake.value,1);
  beam.aim();assert.equal(beam.pose.length(),0);assert.equal(beam.brake.value,0);
});

test('Blackout relay calls out the conflicting Wacker lane using speed, vehicle length and travel direction',()=>{
  const p={x:295,z:42};
  const lorry={x:279,lane:22,direction:1,kind:'semi',speed:6,length:17.7} as const;
  const taxi={x:312,lane:15.5,direction:-1,kind:'cybercab',speed:6,length:4.7} as const;
  assert.match(crossingAlert(p,10,[lorry])!,/left/);
  assert.match(crossingAlert(p,10,[taxi])!,/right/);
  assert.match(crossingAlert(p,10,[lorry,taxi])!,/Both/);
  assert.equal(crossingAlert(p,10,[{...taxi,velocity:0}]),undefined);
  assert.equal(crossingAlert(p,10,[{...lorry,x:302}]),undefined);
  assert.equal(crossingAlert({x:295,z:12},10,[lorry,taxi]),undefined);
  assert.match(crossingAlert({x:295,z:28},0,[{...taxi,x:295,velocity:0}])!,/right/);
});

test('The timing bridge and marshals stage at both ends, clear the lanes and vanish outside a race',async()=>{
  const {canvasDocument}=await import('./canvas-fixture.ts');
  const {createGantry}=await import('../src/gantry.ts');
  const original=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:canvasDocument});
  try{
    const scene=new THREE.Scene(),render=createGantry(scene);
    for(const id of [0,3]){
      const a=new Attempt(id);
      if(a.leg.kind!=='drive')throw Error();
      for(const [i,g] of a.leg.gates.entries()){
        a.index=i;
        render(g.point,i,a);
        const gantry=scene.children[0];
        assert.equal(scene.children.length,1);
        if(i===0||i===a.count-1){
          assert.ok(gantry.visible);
          assert.ok(gantry.position.distanceTo(new THREE.Vector3().copy(g.point))<25);
          assert.ok(roadClearance(gantry.position.x,gantry.position.z)>7);
          assert.ok(gantry.children.some(x=>x.name==='Track marshals'));
        }
      }
      render(a.leg.start,35);assert.ok(!scene.children[0].visible);
    }
  }finally{
    if(original)Object.defineProperty(globalThis,'document',original);else Reflect.deleteProperty(globalThis,'document');
  }
});

test('Chase framing contains both launch lanes at wide and narrow aspect ratios',async()=>{
  const {Roadster}=await import('../src/roadster.ts');
  const {FULTON}=await import('../src/courses.ts');
  const rival=new THREE.Vector3();
  samplePace(0,false,rival);
  const car=new Roadster(new THREE.Scene(),await loadModel('roadster'));
  for(const aspect of [1.78,1.28,1,.68,.462,.348]){
    const input={yaw:0,pitch:0,looking:false} as import('../src/input.ts').PlayerInput;
    const camera=new THREE.PerspectiveCamera(aspect<.8?63:55,aspect,.12,530);
    car.call(FULTON.start,[],input,FULTON.start);
    car.view(camera,input,0,[],false,'duel');
    for(const p of [rival,car.position])for(const z of [p.z-1.08,p.z+1.08]){
      const rear=new THREE.Vector3(p.x-2.33,.12,z).project(camera);
      assert.ok(Math.abs(rear.x)<.96&&Math.abs(rear.y)<.85,aspect+' '+rear.toArray());
    }
  }
});

test('The start banner clears the phone timer and the map when rotating from landscape to portrait',async()=>{
  const {Roadster}=await import('../src/roadster.ts');
  const {GRID,FULTON}=await import('../src/courses.ts');
  const {build}=await import('./course-setup.ts');
  const {courseMarkerTop}=await import('../src/navigation.ts');
  const world=build(),car=new Roadster(new THREE.Scene(),await loadModel('roadster'));
  for(const leg of [GRID,FULTON])for(const reduced of [false,true]){
    const start=leg.start,solo=leg===GRID;
    const input={yaw:0,pitch:0,looking:false} as import('../src/input.ts').PlayerInput;
    world.update(0,0,new THREE.Vector3().copy(start));
    car.call(start,world.colliders,input,start);
    // Do not give the boom a frame to settle between screen rotations.
    for(const [w,h] of [[667,375],[320,568],[844,390],[390,844],[375,667],[430,932],[768,1024]]){
      const cam=new THREE.PerspectiveCamera(w/h<.8?63:55,w/h,.12,530);
      const shot=solo?'solo':'duel';
      car.view(cam,input,0,world.colliders,reduced,shot,h);
      const project=(x:number,y:number,z:number)=>{
        const ndc=new THREE.Vector3(start.x+x,y,start.z+z).project(cam);
        return {x:(ndc.x+1)*w/2,y:(1-ndc.y)*h/2};
      };
      const label=[shot,reduced,w,h].join(' ');
      // The letters span the middle 695 pixels of the 1024 px gantry.
      const centre=solo?0:-2;
      for(const edge of [-4.47,4.47]){
        const top=project(15.614,7.22,centre+edge);
        assert.ok(top.x>0&&top.x<w,label+' lettering cropped');
        if(w<h)assert.ok(top.y>198,label+' timer covered title');
        else assert.ok(top.x>210&&top.x<w-209,label+' title behind a panel');
      }
      const rear=project(-2.32,.115,1);
      if(w<h)assert.ok(rear.y<h-105,label+' map covered car');
      else assert.ok(courseMarkerTop(w,h,w/2,false)<h*.35,label+' gate pin on hood');
      if(reduced){
        const pos=cam.position.clone(),q=cam.quaternion.clone();
        car.drive.travelled=24;
        car.view(cam,input,.1,world.colliders,true,shot,h);
        assert.ok(cam.position.distanceTo(pos)<1e-6&&cam.quaternion.angleTo(q)<1e-6);
        car.drive.travelled=0;
      }
    }
  }
});
