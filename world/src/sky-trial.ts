import * as THREE from 'three';
import {cluster,TAU} from './scenery.ts';
import {AIRSPACE} from './airspace.ts';

export const SKY_GATES=[
  [9,36,-30],[77,36,-20],[162,36,-37],
  [87,58,-23],[8,58,-40],[-65,58,-21],
  [-147,82,-39],[-196,82,-23],[-132,82,-33],[25,36,-31]
].map(p=>new THREE.Vector3().fromArray(p));
const key='dasura-air-trial-v1',hz=10,recordLimit=240;
type Save=Pick<Storage,'getItem'|'setItem'>;
type Lap={seconds:number;samples:number[]};
const stride=4;
const radius=4.5;
function readLap(storage?:Save):Lap|null{
  try{
    const raw=storage?.getItem(key);
    if(!raw||raw.length>99000)return null;
    const lap=JSON.parse(raw);
    if(!Number.isFinite(lap.seconds)||lap.seconds<20||lap.seconds>recordLimit||!Array.isArray(lap.samples)
      ||lap.samples.length!==stride*(1+Math.floor(lap.seconds*hz)))return null;
    let next=0;
    const pos=new THREE.Vector3();
    const last=new THREE.Vector3();
    for(let i=0;i<lap.samples.length;i+=stride){
      const [x,y,z,yaw]=lap.samples.slice(i,i+stride);
      if(![x,y,z,yaw].every(Number.isSafeInteger)||Math.abs(yaw)>314||x<AIRSPACE.west*20||x>AIRSPACE.east*20
        ||z<AIRSPACE.north*20||z>AIRSPACE.south*20||y<AIRSPACE.min*20||y>AIRSPACE.max*20)return null;
      pos.set(x*.05,y*.05,z*.05);
      // A sample can fall one tenth of a second either side of a gate.
      // Include climb at full boost, crosswind and 5 cm quantisation.
      if(i&&pos.distanceToSquared(last)>3.32**2)return null;
      if(next<SKY_GATES.length&&pos.distanceToSquared(SKY_GATES[next])<(radius+3.32)**2)next++;
      last.copy(pos);
    }
    if(next!==SKY_GATES.length)return null;
    return lap;
  }catch{return null;}
}

/** A rolling start. Time and replay samples only advance while piloting.
 * Sample positions are recorded in 5 cm units, heading in centiradians. */
export class SkyTrial{
  active=false;
  index=0;
  elapsed=0;
  best:Lap|null;
  private readonly storage?:Save;
  private readonly previous=new THREE.Vector3();
  private readonly delta=new THREE.Vector3();
  private readonly at=new THREE.Vector3();
  private readonly samples:number[]=[];
  constructor(storage?:Save){
    this.storage=storage;this.best=readLap(storage);
  }
  get target(){return this.active?SKY_GATES[this.index]:undefined;}
  start(position:THREE.Vector3){
    this.active=true;this.elapsed=0;this.index=0;
    this.samples.length=0;this.previous.copy(position);
  }
  stop(){this.active=false;}
  sample(position:THREE.Vector3,yaw:number,dt:number){
    const gate=this.target;
    if(!gate||dt<=0)return;
    const old=this.elapsed;
    if(this.index)this.elapsed+=Math.min(dt,.1);
    this.delta.subVectors(position,this.previous);
    const nearest=THREE.MathUtils.clamp(this.at.subVectors(gate,this.previous).dot(this.delta)/
      Math.max(.00001,this.delta.lengthSq()),0,1);
    const hit=(this.index>0||this.delta.lengthSq()>1e-6)&&this.at.copy(this.previous).addScaledVector(this.delta,nearest).distanceToSquared(gate)<=radius**2;
    if(hit)this.index++;
    if(this.index&&this.elapsed<=recordLimit){
      while(this.samples.length/stride<=Math.floor(this.elapsed*hz)){
        const alpha=this.elapsed>old?(this.samples.length/(stride*hz)-old)/(this.elapsed-old):1;
        this.at.lerpVectors(this.previous,position,alpha);
        this.samples.push(Math.round(this.at.x*20),Math.round(this.at.y*20),Math.round(this.at.z*20),
          Math.round(Math.atan2(Math.sin(yaw),Math.cos(yaw))*100));
      }
    }
    this.previous.copy(position);
    if(!hit)return;
    if(this.index<SKY_GATES.length)return this.index===1?'started':'gate';
    this.active=false;
    if(this.elapsed<=recordLimit&&(!this.best||this.elapsed<this.best.seconds)){
      this.best={seconds:this.elapsed,samples:this.samples.slice()};
      try{this.storage?.setItem(key,JSON.stringify(this.best));}catch{/* Retain the in-memory result. */}
      return 'record';
    }
    return 'finished';
  }
  replay(t:number,point:THREE.Vector3){
    if(!this.best||t<0||t>this.best.seconds)return;
    const a=this.best.samples,u=t*hz,k=Math.floor(u)*stride,j=Math.min(k+stride,a.length-stride);
    const mix=(i:number)=>THREE.MathUtils.lerp(a[k+i],a[j+i],u-Math.floor(u))*.05;
    point.set(mix(0),mix(1),mix(2));
    const angle=(a[j+3]-a[k+3])*.01;
    return a[k+3]*.01+Math.atan2(Math.sin(angle),Math.cos(angle))*(u-Math.floor(u));
  }
}

/** One pilot-sized hologram of the best flight, followed by a short trail.
 * Gate hoops face the pilot so they remain legible on the two hairpins. */
export function createTrialDisplay(scene:THREE.Scene,trial:SkyTrial,aircraft:THREE.Group){
  const kit=cluster(scene,'Sky trial · race lights',{light:56,glow:54,ring:4},true);
  const rings=kit.batches.get('ring')!;
  const material=new THREE.MeshBasicMaterial({toneMapped:false});
  rings.material=material;rings.castShadow=rings.receiveShadow=false;
  const ghost=aircraft.clone();
  ghost.name='Local best flight';ghost.visible=false;scene.add(ghost);
  const wire=new THREE.MeshBasicMaterial({transparent:true,opacity:.52,depthWrite:false,color:0x42f3ff,toneMapped:false});
  ghost.traverse(m=>{
    if(m instanceof THREE.Mesh){
      m.material=wire;
      m.castShadow=m.receiveShadow=false;
    }
  });
  const m=new THREE.Matrix4(),tail=new THREE.Vector3();
  return (camera:THREE.Camera,live:boolean,t:number,reduced:boolean)=>{
    const active=trial.target;
    kit.group.visible=!!active&&live;
    ghost.visible=false;
    if(!active||!live)return;
    kit.clear();
    const final=trial.index===SKY_GATES.length-1;
    const gold=final?0x8bff8d:0xffbe53;
    m.makeRotationFromQuaternion(camera.quaternion).setPosition(active);
    kit.add('ring',gold,0,0,0,9.36,9.36,4,0,0,0,m,1.64);
    kit.add('ring',0xffefe0,0,0,0,9.04,9.04,1.6,0,0,0,m,1.26);
    for(let j=0;j<24;j++){
      const angle=j*TAU/24+(reduced?0:t*.22),x=Math.sin(angle),y=Math.cos(angle);
      const d=j%3===0?5.09:4.86;
      kit.add('light',gold,x*d,y*d,0,.116,j%3===0?.79:.29,.13,0,0,-angle,m,2.16);
      kit.glow(gold,4.51*x,4.51*y,0,2.91,2.91,1.51,m);
    }
    const next=SKY_GATES[trial.index+1];
    if(next){
      m.setPosition(next);
      kit.add('ring',0xa7c7dd,0,0,0,9.36,9.36,2,0,0,0,m);
    }
    const yaw=trial.index?trial.replay(trial.elapsed,ghost.position):undefined;
    if(yaw!==undefined){
      ghost.visible=true;ghost.rotation.y=yaw;
      wire.opacity=.47*THREE.MathUtils.smoothstep(ghost.position.distanceTo(aircraft.position),.7,3.5);
      for(let i=1;i<13&&!reduced;i++){
        if(trial.replay(trial.elapsed-i*.092,tail)===undefined)break;
        kit.glow(0x75ffff,tail.x,tail.y,tail.z,1.6,1.6,1.7*(1-i/13));
      }
    }
    kit.flush();
  };
}
