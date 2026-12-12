import * as THREE from 'three';
import {cluster,TAU} from './scenery.ts';
import {AIRSPACE} from './airspace.ts';

export const SKY_GATES=[
  [9,36,-30],[77,36,-20],[162,36,-37],
  [87,58,-23],[8,58,-40],[-65,58,-21],
  [-147,82,-39],[-196,82,-23],[-132,82,-33],[25,36,-31]
].map(p=>new THREE.Vector3().fromArray(p));
// Clearance-tested from the water, over Blue, under Red, up the canyon
// behind the clock tower, then down the west side of Marina City.
export const CANYON_GATES=[
  [-36,7,-30],[-9,7,-30],[26.2,20,-30],[26.2,20,-70],
  [30,20,-109],[30,54,-120],[30,89,-104],[-26,89,-84],
  [-82,81,-73],[-95,38,-52],[-67,7,-30],[-36,7,-30],
].map(p=>new THREE.Vector3().fromArray(p));
const courses={
  sky:{name:'Sky trial',key:'dasura-air-trial-v1',gates:SKY_GATES,radius:4.5,minimum:20,medals:[35,46,65]},
  canyon:{name:'Canyon run',key:'dasura-canyon-run-v1',gates:CANYON_GATES,radius:3,minimum:13,medals:[38,55,85]},
} as const;
export type Course=keyof typeof courses;
const hz=10,recordLimit=240;
type Save=Pick<Storage,'getItem'|'setItem'>;
type Lap={seconds:number;samples:number[];splits?:number[]};
const stride=4;
function readLap(id:Course,storage?:Save):Lap|null{
  const {gates,radius,minimum,key}=courses[id];
  try{
    const raw=storage?.getItem(key);
    if(!raw||raw.length>99000)return null;
    const lap=JSON.parse(raw);
    if(!Number.isFinite(lap.seconds)||lap.seconds<minimum||!Array.isArray(lap.samples))return null;
    if(lap.splits!==undefined&&(!Array.isArray(lap.splits)||lap.splits.length!==gates.length||
       lap.splits[0]!==0||lap.splits.at(-1)!==lap.seconds||
       !lap.splits.every((s:number,i:number)=>Number.isFinite(s)&&(!i||s>lap.splits[i-1]))))return null;
    if(lap.seconds>recordLimit)return !lap.samples.length&&lap.splits?lap:null;
    if(lap.samples.length!==stride*(1+Math.floor(lap.seconds*hz)))return null;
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
      if(next<gates.length&&pos.distanceToSquared(gates[next])<(radius+3.32)**2)next++;
      last.copy(pos);
    }
    if(next!==gates.length)return null;
    return lap;
  }catch{return null;}
}

/** A rolling start. Time and replay samples only advance while piloting.
 * Sample positions are recorded in 5 cm units, heading in centiradians. */
export class SkyTrial{
  active=false;
  private onStart=false;
  index=0;
  elapsed=0;
  course:Course='sky';
  private readonly records:Record<Course,Lap|null>;
  private readonly splits:number[]=[];
  private readonly origin=new THREE.Vector3();
  get best(){return this.records[this.course];}
  set best(run:Lap|null){this.records[this.course]=run;}
  get info(){return courses[this.course];}
  get split(){
    const i=this.index-1,other=this.best?.splits?.[i];
    return i>0&&other!==undefined?this.splits[i]-other:undefined;
  }
  get medal(){
    const rank=this.info.medals.findIndex(goal=>this.elapsed<=goal);
    return ['Gold','Silver','Bronze'][rank]??'Finish';
  }
  get turn(){
    const {gates}=this.info;
    if(this.index<1||this.index+1>=gates.length)return '';
    const a=gates[this.index-1],b=gates[this.index],c=gates[this.index+1];
    const inAngle=Math.atan2(b.x-a.x,b.z-a.z);
    const change=Math.atan2(c.x-b.x,c.z-b.z)-inAngle;
    const angle=Math.atan2(Math.sin(change),Math.cos(change));
    return Math.abs(angle)>2.23?'Hairpin':Math.abs(angle)>1.1?angle>0?'Left next':'Right next':'';
  }
  private readonly storage?:Save;
  private readonly previous=new THREE.Vector3();
  private readonly delta=new THREE.Vector3();
  private readonly at=new THREE.Vector3();
  private readonly samples:number[]=[];
  constructor(storage?:Save){
    this.storage=storage;this.records={sky:readLap('sky',storage),canyon:readLap('canyon',storage)};
  }
  get target(){return this.active?this.info.gates[this.index]:undefined;}
  get staged(){return this.active&&this.index===0&&this.onStart;}
  get guide(){return this.staged?this.info.gates[1]:this.target;}
  start(position:THREE.Vector3,course:Course='sky'){
    this.course=course;this.splits.length=0;this.origin.copy(position);
    this.onStart=position.distanceToSquared(this.info.gates[0])<=this.info.radius**2;
    this.active=true;this.elapsed=0;this.index=0;
    this.samples.length=0;this.previous.copy(position);
  }
  stop(){this.active=false;}
  sample(position:THREE.Vector3,yaw:number,dt:number){
    const gate=this.target;
    if(!gate||dt<=0)return;
    // Solve entry along the segment. Count only the timed part of the
    // first and last frames, including a pass entirely between two ticks.
    const {radius}=this.info;
    const old=this.elapsed,duration=Math.min(.1,dt);
    const rolling=this.index>0;
    this.delta.subVectors(position,this.previous);
    const length2=this.delta.lengthSq();
    const c=this.previous.distanceToSquared(gate)-radius*radius;
    const along=this.at.subVectors(gate,this.previous).dot(this.delta);
    const disc=along*along-c*length2;
    // On a staged retry the first movement may leave the rim before
    // clearing the dead zone. The pilot already qualified for the start.
    const fraction=this.staged||c<=0?0:disc<0||length2<1e-12?Infinity:(along-Math.sqrt(disc))/length2;
    // A pilot who selects retry while hovering inside the start ring
    // should have time to line up. Ignore residual sub-centimetre drift.
    const hit=fraction>=0&&fraction<=1&&(rolling||this.origin.distanceToSquared(position)>.12**2);
    const frameStart=rolling?old:hit?-duration*fraction:0;
    if(hit){
      this.splits.push(rolling?old+duration*fraction:0);
      this.index++;
    }
    if(this.index){
      this.elapsed=frameStart+duration*(this.index===this.info.gates.length?fraction:1);
      if(this.elapsed<=recordLimit){
        while(this.samples.length/stride<=Math.floor(this.elapsed*hz)){
          const alpha=(this.samples.length/(stride*hz)-frameStart)/duration;
          this.at.lerpVectors(this.previous,position,alpha);
          this.samples.push(Math.round(this.at.x*20),Math.round(this.at.y*20),Math.round(this.at.z*20),
            Math.round(Math.atan2(Math.sin(yaw),Math.cos(yaw))*100));
        }
      }
    }
    this.previous.copy(position);
    if(!hit)return;
    if(this.index<this.info.gates.length)return this.index===1?'started':'gate';
    this.active=false;
    if(!this.best||this.elapsed<this.best.seconds){
      this.best={seconds:this.elapsed,samples:this.elapsed<=recordLimit?this.samples.slice():[],splits:this.splits.slice()};
      try{this.storage?.setItem(this.info.key,JSON.stringify(this.best));}catch{/* Retain the in-memory result. */}
      return 'record';
    }
    return 'finished';
  }
  replay(t:number,point:THREE.Vector3){
    if(!this.best?.samples.length||t<0||t>this.best.seconds)return;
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
    const active=trial.guide;
    kit.group.visible=!!active&&live;
    ghost.visible=false;
    if(!active||!live)return;
    kit.clear();
    const {gates,radius}=trial.info;
    const final=trial.index===gates.length-1;
    const gold=final?0x8bff8d:trial.course==='sky'?0xffbe53:0xff8660;
    const span=(radius+.18)*2;
    m.makeRotationFromQuaternion(camera.quaternion).setPosition(active);
    kit.add('ring',gold,0,0,0,span,span,4,0,0,0,m,1.64);
    kit.add('ring',0xffefe0,0,0,0,span-.32,span-.32,1.6,0,0,0,m,1.26);
    for(let j=0;j<24;j++){
      const angle=j*TAU/24+(reduced?0:t*.22),x=Math.sin(angle),y=Math.cos(angle);
      const d=radius+(j%3===0?.59:.36);
      kit.add('light',gold,x*d,y*d,0,.116,j%3===0?.79:.29,.13,0,0,-angle,m,2.16);
      kit.glow(gold,radius*x,radius*y,0,2.91,2.91,1.51,m);
    }
    // Do not put a secondary hoop in front of the start when the pilot
    // has to double back. That invites flying through the wrong gate first.
    const next=trial.index>0?gates[trial.index+1]:undefined;
    if(next){
      m.setPosition(next);
      kit.add('ring',0xa7c7dd,0,0,0,span,span,2,0,0,0,m);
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
