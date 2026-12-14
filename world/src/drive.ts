import {MathUtils,Vector3} from 'three';
import type {CollisionBox,WorldView} from './contracts.ts';
import {STREETS,WACKER,bounded,closestStreet,roadClearance,type XZ} from './streets.ts';

/** Heading is clockwise from geographic north. The Blender asset is 4.54 m
 * long, the axles are 2.76 m apart and the rolling radius is 356 mm. */
export const WHEELBASE=2.76, TYRE=.356, DRIVE_TICK=1/120;
export type CarPose=XZ&{heading:number};
export type DriveInput={steer:number;power:number;brake:boolean;boost:boolean};
export type StreetFlow=Pick<WorldView,'traffic'|'cityTraffic'>;
export const PARKED:DriveInput={steer:0,power:0,brake:false,boost:false};
const damp=MathUtils.damp,clamp=MathUtils.clamp;
export const CAR_RADIUS=.979;
const length=1.31,girth=CAR_RADIUS;
export const CAR_REACH=length+girth;
// Match the three rounded contact patches in RoadsterDrive.contact().
export function crossLaneReach(heading=0){return girth+length*Math.abs(Math.cos(heading));}
const gripFactor=(rain:number)=>1-.18*rain;
const brakeForce=16.2;
export function stoppingDistance(speed:number,rain:number){
  return speed*speed/(2*brakeForce*gripFactor(rain));
}
// Free drive only. A held accelerator follows the slower car in the lane.
// Leave lateral control, oncoming cars and cross traffic to the driver.
function followingLimit(driver:CarPose,rain:number,flow:StreetFlow){
  let cap=Infinity;
  const fx=Math.sin(driver.heading),fz=-Math.cos(driver.heading);
  const slow=5.8*gripFactor(rain);
  const consider=(x:number,z:number,ux:number,uz:number,len:number,speed:number,width:number,bending=false)=>{
    const alignment=ux*fx+uz*fz;
    if(alignment<(bending?.14:.962))return;
    // Project a turning leader into OUR lane. Its tail can still occupy
    // the lane long after its nose has entered the next street.
    const dx=x-driver.x,dz=z-driver.z,along=dx*fx+dz*fz;
    if(along<=0||along>125)return;
    const cross=Math.abs(ux*fz-uz*fx);
    const side=width*alignment+len*.5*cross;
    if(Math.abs(dx*fz-dz*fx)>side+CAR_RADIUS+.22)return;
    const back=len*.5*alignment+width*cross;
    speed*=alignment;
    const space=along-back-CAR_REACH-3.3-speed*.62;
    // Close the final metres gradually after the initial regenerative stop.
    const safe=Math.sqrt(Math.max(0,speed*speed+2*slow*space));
    cap=Math.min(cap,Math.max(0,speed+.93*space),safe);
  };
  for(const v of flow.traffic)consider(v.x,v.lane,v.direction,0,v.length,v.velocity??v.speed,v.halfWidth??1.33);
  for(const v of flow.cityTraffic)consider(v.x,v.z,Math.cos(v.angle),Math.sin(v.angle),v.length,v.velocity,v.halfWidth??1.26,v.bend===0);
  return cap;
}

function intersects(x:number,z:number,boxes:readonly CollisionBox[],radius:number){
  return boxes.some(({center:c,half:h})=>c[1]-h[1]<1.95&&c[1]+h[1]>.06&&Math.abs(x-c[0])<h[0]+radius&&Math.abs(z-c[2])<h[2]+radius);
}

export function driveSpawn(p:XZ,boxes:readonly CollisionBox[],preferred=1):CarPose|undefined{
  const road=closestStreet(p),east=road.east,axis=road.axis;
  const a=bounded(east?p.x:p.z,road.lo+3,road.hi-3);
  // A person on the promenade gets the eastbound lane, with the skyline
  // ahead. Try alternate headways, then the opposite lane.
  for(const sign of [preferred,-preferred]){
    for(let k=0;k<=48;k++){
      const s=a+Math.ceil(k/2)*(k%2?1.5:-1.5);
      if(s<road.lo+2||s>road.hi-2)continue;
      const x=east?s:axis+sign*2.93,z=east?axis+sign*(road===WACKER?3.5:2.93):s;
      if(roadClearance(x,z)<2)continue;
      if(!intersects(x,z,boxes,3.06)&&!boxes.some(b=>b.dynamic&&Math.abs(x-b.center[0])<b.half[0]+7.5&&Math.abs(z-b.center[2])<b.half[2]+1.25))return {x,z,heading:east?Math.PI*.5*sign:sign>0?0:Math.PI};
    }
  }
}
export function stepOut(p:CarPose,boxes:readonly CollisionBox[],toward:XZ=p){
  const ok=(x:number,z:number)=>!(z<-9.48&&z>-50.54)&&!intersects(x,z,boxes,.53);
  const road=closestStreet(p);
  const side=(road.east?toward.z:toward.x)<road.axis?-1:1;
  const face=(x:number,z:number)=>({x,z,yaw:Math.atan2(x-p.x,z-p.z),pitch:.092});
  const bridge=p.z<-9.48&&p.z>-50.54;
  if(!bridge){
    // A guided arrival starts on the host’s sidewalk. Otherwise use the
    // nearest exit, with the car still in view.
    for(const s of [side,-side])for(let k=0;k<26;k++){
      const off=(road.half+1.43)*s,along=(k%2?-1:1)*Math.ceil(k/2)*.87;
      const x=road.east?p.x+along:road.axis+off,z=road.east?road.axis+off:p.z+along;
      if(roadClearance(x,z)<-.33&&ok(x,z)&&Math.hypot(x-p.x,z-p.z)>3)return face(x,z);
    }
  }
  // On a bridge, let the occupant step onto the deck, never into the river.
  const co=Math.cos(p.heading),si=Math.sin(p.heading);
  for(const d of [2.1,2.7,3.2,4.1])for(const k of [0,-1,1,-1.8,1.8])for(const s of [-1,1]){
    const x=p.x+co*s*d+si*k,z=p.z+si*s*d-co*k;
    if(bridge?Math.abs(x-road.axis)<4.72&&!intersects(x,z,boxes,.53):ok(x,z))return face(x,z);
  }
  return undefined;
}

/** A spring-damped single-track model. Steering is in radians at the front
 * axle. Longitudinal drag, regenerative lift-off and lateral grip are
 * resolved in the same 120 Hz simulation as contacts. Never feed FOV,
 * camera aim or the render frame rate back into the vehicle state. */
export class RoadsterDrive {
  readonly position=new Vector3();
  readonly velocity=new Vector3();
  private readonly before=new Vector3();
  private readonly correction={x:0,z:0};
  private boxes:readonly CollisionBox[]=[];
  private readonly near:CollisionBox[]=[];
  private remainder=0;
  private shiftHold=0;
  private nextHit=0;
  private discharged=false;
  speed=0;
  heading=0;
  steer=0;
  slip=0;
  spin=0;
  acceleration=0;
  lateral=0;
  energy=1;
  travelled=0;
  hits=0;
  impact=0;
  boost=false;
  braking=false;
  following=false;
  get x(){return this.position.x;}
  get z(){return this.position.z;}
  reset(p:CarPose){
    this.position.set(p.x,0,p.z);this.heading=p.heading;
    this.velocity.setScalar(0);this.energy=1;
    this.remainder=this.nextHit=this.shiftHold=this.speed=this.steer=this.spin=0;
    this.acceleration=this.lateral=this.slip=this.hits=this.impact=this.travelled=0;
    this.discharged=this.boost=this.braking=this.following=false;
  }
  update(dt:number,input:DriveInput,rain:number,boxes:readonly CollisionBox[],flow?:StreetFlow){
    this.boxes=boxes;this.impact=0;
    // Only boxes close enough to reach during this frame enter the
    // high-frequency contact loop. Dynamic trucks reuse the same objects.
    this.near.length=0;
    for(const box of this.boxes){
      const {center:c,half:h}=box;
      if(Math.abs(this.x-c[0])<h[0]+10&&Math.abs(this.z-c[2])<h[2]+10&&c[1]-h[1]<1.24&&c[1]+h[1]>.08)this.near.push(box);
    }
    const limit=flow&&input.power>0&&!input.boost&&!input.brake
      ?followingLimit(this,rain,flow):Infinity;
    this.remainder+=clamp(dt,0,.1);
    // Distribute the change across this frame's physics steps. Applying it
    // all on the first step makes the brake lamps flicker at lower frame rates.
    const ticks=Math.max(1,Math.floor((this.remainder+1e-9)/DRIVE_TICK));
    const change=(limit-this.speed)/ticks;
    let target=this.speed;
    while(this.remainder>=DRIVE_TICK-1e-9){
      target+=change;
      this.step(input,rain,target);
      this.remainder-=DRIVE_TICK;
    }
  }
  private step(input:DriveInput,rain:number,limit:number){
    const dt=DRIVE_TICK,prev=this.speed,v=Math.abs(prev);
    const pedal=clamp(input.power,-1,1),wheel=clamp(input.steer,-1,1);
    this.nextHit=Math.max(0,this.nextHit-dt);
    const grip=gripFactor(rain);
    const opposite=prev*pedal<0;
    if(pedal>=0||v>.24)this.shiftHold=0;
    else if(pedal<0)this.shiftHold+=dt;
    const reverseDelay=pedal<0&&prev>=0&&this.shiftHold<.145;
    if(this.energy<=.01)this.discharged=true;
    else if(!input.boost||this.energy>=.33)this.discharged=false;
    this.boost=!!input.boost&&pedal>.28&&!this.discharged&&!input.brake&&!opposite;
    this.energy=clamp(this.energy+dt*(this.boost?-.263:input.brake||opposite?.144:.045),0,1);
    this.braking=input.brake||opposite||reverseDelay;
    const lateralLimit=grip*(input.brake?22:16.8);
    // Speed-sensitive rack with a fast return spring. Some trail braking
    // turns an intersection into a tighter arc without an instant yaw snap.
    const maxWheel=Math.min(.593,Math.atan(lateralLimit*WHEELBASE/Math.max(1,v*v))+.023);
    this.steer=damp(this.steer,maxWheel*wheel,Math.abs(wheel)>.05?9.4:14,dt);
    const turnIntent=Math.abs(wheel);
    const coast=2.25+v*v*.0029;
    if(this.braking){
      const rate=(input.brake?brakeForce:12.3)*grip;
      this.speed=Math.sign(prev)*Math.max(0,v-rate*dt);
    }else if(Math.abs(pedal)<.03){
      this.speed=Math.sign(prev)*Math.max(0,v-coast*dt);
    }else{
      const push=this.boost?13.25:pedal<0?4.8:8.3;
      const ceiling=this.boost?44:pedal<0?8:32;
      const drive=push*(1-Math.min(1,(v/ceiling)**2));
      const assist=Math.min(13,Math.max(0,v-13)*1.61)*turnIntent*turnIntent;
      const dv=drive*Math.abs(pedal)*grip-assist-(v>ceiling?coast:0);
      this.speed=Math.sign(pedal)*Math.max(0,v+dv*dt);
    }
    this.following=this.speed>limit;
    if(this.following){
      this.speed=Math.max(limit,v-brakeForce*grip*dt);
      this.braking=this.speed<prev-.6*dt||this.speed<.06;
    }
    const distance=(this.speed+prev)*.5*dt;
    const curvature=clamp(Math.tan(this.steer)/WHEELBASE,-lateralLimit/Math.max(1,v*v),lateralLimit/Math.max(1,v*v));
    const yaw=distance*curvature;
    const rearSlide=turnIntent*clamp((v-5)*.016,0,.19)*(input.brake?1:.23+.36*rain);
    this.slip=damp(this.slip,Math.sign(this.steer)*rearSlide,7,dt);
    const beta=Math.atan(1.4*curvature)-this.slip;
    const angle=this.heading+yaw*.5+beta;
    this.heading+=yaw;
    this.before.copy(this.position);
    this.position.x+=Math.sin(angle)*distance;
    this.position.z-=Math.cos(angle)*distance;
    this.contact();
    this.velocity.subVectors(this.position,this.before).multiplyScalar(1/dt);
    this.acceleration=damp(this.acceleration,clamp((this.speed-prev)/dt,-15,12),8,dt);
    this.lateral=damp(this.lateral,v*v*curvature,9,dt);
    this.spin+=distance/TYRE;this.travelled+=Math.abs(distance);
  }
  /** Three swept tread circles make a rounded hull. Contacts project to the
   * nearest legal carriageway and retain tangential velocity on grazes. */
  private contact(){
    const fx=Math.sin(this.heading),fz=-Math.cos(this.heading);
    let hit=0,steerAway=0;
    for(let pass=0;pass<3;pass++){
      let touched=false;
      for(let j=-1;j<=1;j++){
        const x=this.x+length*j*fx,z=this.z+length*j*fz;
        const n=this.correction;n.x=n.z=0;
        if(roadClearance(x,z)<girth){
          let best=Infinity;
          for(const r of STREETS){
            const cx=r.east?bounded(x,r.lo,r.hi):r.axis;
            const cz=r.east?r.axis:bounded(z,r.lo,r.hi);
            const dx=cx-x,dz=cz-z,dist=Math.sqrt(dx*dx+dz*dz);
            const overlap=dist+girth-r.half;
            if(overlap<best&&dist>.00001){
              best=overlap;n.x=dx*overlap/dist;n.z=dz*overlap/dist;
            }
          }
        }
        for(const {center:c,half:h} of this.near){
          const dx=x+n.x-c[0],dz=z+n.z-c[2];
          if(Math.abs(dx)>=h[0]+girth||Math.abs(dz)>=h[2]+girth)continue;
          const a=dx-clamp(dx,-h[0],h[0]),b=dz-clamp(dz,-h[2],h[2]);
          const distance=Math.sqrt(a*a+b*b);
          if(distance>=girth)continue;
          if(distance>.00001){
            const k=girth/distance-1;n.x+=a*k;n.z+=b*k;
          }else if(h[0]-Math.abs(dx)<h[2]-Math.abs(dz))n.x+=(dx<0?-1:1)*(h[0]+girth)-dx;
          else n.z+=(dz<0?-1:1)*(h[2]+girth)-dz;
        }
        const d=Math.hypot(n.x,n.z);
        if(d<.000001)continue;
        touched=true;
        const into=-Math.sign(this.speed)*(fx*n.x+fz*n.z)/d;
        hit=Math.max(hit,into);
        steerAway+=j*(fx*n.z-fz*n.x)*.22;
        this.position.x+=n.x;this.position.z+=n.z;
      }
      if(!touched)break;
    }
    this.heading+=clamp(steerAway,-.04,.04);
    if(hit>.01){
      const strength=hit*Math.abs(this.speed);
      if(strength>2.6&&this.nextHit<=0){this.hits++;this.impact=strength;this.nextHit=.8;}
      this.speed*=hit>.85?0:Math.max(0,1-hit*hit*.55);
      if(Math.abs(this.speed)<.09)this.speed=0;
    }
  }
}
