import {PerspectiveCamera, Scene, Vector3} from 'three';
import {Attempt} from '../src/circuit.ts';
import {turnCorner,opening,heading} from '../src/courses.ts';
import {RoadsterDrive} from '../src/drive.ts';
import {SurveyFlight} from '../src/survey-flight.ts';
import {createWorld} from '../src/world.ts';
import type {WorldAssets} from '../src/assets.ts';
import {loadModel} from './load-model.ts';
import {canvasDocument} from './canvas-fixture.ts';

const names=['nature','drone','train','cybercab','cybertruck','semi','starship','tower','architecture'];
const assets=Object.fromEntries(await Promise.all(names.map(async n=>[n,await loadModel(n)]))) as unknown as WorldAssets;
export function build(scene=new Scene()){
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:canvasDocument});
  try{return createWorld(scene,assets);}
  finally{if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');}
}
const sign=(s:number,threshold:number)=>Math.abs(s)>threshold?Math.sign(s):0;
export function driveCourse(w:ReturnType<typeof build>,a:Attempt,fps:number,storm:number,fast=false,trace=false){
  if(a.leg.kind!=='drive')throw Error();
  const road=a.leg;
  const m=new RoadsterDrive();
  m.reset(road.start);
  const dt=1/fps;
  let ctrl={steer:0,power:0,brake:false,boost:false};
  for(let tick=0;tick<fps*80&&a.playing;tick++){
    const gate=road.gates[a.index],last=road.gates[a.index-1],next=road.gates[a.index+1];
    if(tick%Math.round(fps/10)===0){
      const range=(gate.point[gate.axis]-m.position[gate.axis])*gate.direction;
      let x=gate.point.x,z=gate.point.z,desired=fast?22:17.5;
      const side=gate.axis==='x'?'z':'x';
      if(gate.turn||last?.turn){
        const pre=gate.turn?gate:last,post=gate.turn?next:gate;
        const turn=turnCorner(pre,post),dist=Math.hypot(m.x-turn.x,m.z-turn.z);
        const approaching=(turn[pre.axis]-m.position[pre.axis])*pre.direction;
        if(approaching>11&&!gate.turn){x=turn.x;z=turn.z;}
        if(dist<33)desired=fast?11:9.7;
      }
      if(gate.stop)desired=Math.min(desired,Math.sqrt(Math.max(0,(range-2.5)*17)));
      const dist=Math.hypot(x-m.x,z-m.z),theta=Math.atan2(x-m.x,m.z-z)-m.heading;
      const diff=Math.atan2(Math.sin(theta),Math.cos(theta));
      // A digital wheel with a 10 Hz driver. Stop correcting during the final metre.
      const turn=(dist<3.1||Math.abs(gate.point[side]-m.position[side])<.46&&range<8)?0:sign(diff,.072);
      ctrl={steer:turn,power:Number(desired>m.speed),brake:m.speed>desired+1.05||!desired,boost:fast&&desired>23};
    }
    if(tick%(Math.max(1,Math.round(fps/5)))===0)w.update(a.clock,0,m.position,a.clock,m.position,undefined,m.position);
    m.update(dt,ctrl,storm,w.colliders);
    const s=a.advance(m.position,dt,m.speed,m.impact);
    if(trace&&(s||tick%Math.round(fps*.5)===0)){
      console.log(a.clock.toFixed(1),a.index,m.position.toArray().map(x=>+x.toFixed(1)),Math.round(m.speed*2.24),Math.round(m.heading*180/Math.PI),ctrl.steer,s?.kind==='penalty'?s.message:s?.kind??'');
    }
    if(s?.kind==='penalty')return [s.message,a.index,m.position.toArray()];
  }
  return [a.state,a.time,a.perfect];
}
export function flyCourse(w:ReturnType<typeof build>,a:Attempt,fps:number,storm:number,trace=false){
  if(a.leg.kind!=='fly')throw Error();
  const f=new SurveyFlight(w.airspace),c=new PerspectiveCamera(61,390/844,.12,600);
  f.recall(a.leg.start);f.connect(c);f.manual=true;
  const dt=1/fps;
  let ctrl={x:0,forward:1,climb:0,run:false};
  let vz=0;
  for(let tick=0;tick<fps*90&&a.playing;tick++){
    const g=a.leg.gates[a.index],p=f.position,d=p.x-g.point.x;
    if(tick%Math.round(fps/10)===0){
      const dock=g.type==='dock';
      const preview=Math.min(.37,d/14);
      const {aim,shut,radius}=opening(g,a.clock+preview,a.expert);
      const wait=shut||radius<1.9;
      const dy=aim.y-p.y,dz=aim.z-p.z;
      const brake=!dock&&(wait||Math.abs(dy)>Math.max(1.5,d*.62)||Math.abs(dz)>Math.max(2,d*.78))&&d<8;
      ctrl={x:-sign(dz-vz*.214,.8),forward:brake||dock&&d<3.55?0:1,climb:sign(dy-.09*f.verticalSpeed,.54),run:false};
    }
    if(tick%Math.max(1,Math.round(fps/5))===0)w.update(a.clock,0,new Vector3(),a.clock,p,p);
    const z=p.z;
    f.update(c,dt,ctrl,Math.PI/2,.12,{crosswind:!!a.wind,storm});
    vz=(p.z-z)/dt;
    const s=a.advance(p,dt,Math.hypot(f.speed,f.verticalSpeed));
    if(trace&&(s||tick%Math.round(fps*.5)===0)){
      console.log(a.clock.toFixed(1),a.index,p.toArray().map(x=>+x.toFixed(1)),ctrl.x,ctrl.forward,ctrl.climb,s?.kind==='penalty'?s.message:s?.kind??'');
    }
    if(s?.kind==='penalty')return [s.message,a.index,f.position.toArray()];
  }
  return [a.state,a.time,a.perfect];
}
