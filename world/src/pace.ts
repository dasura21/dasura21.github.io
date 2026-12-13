import {CatmullRomCurve3,MathUtils,Vector3} from 'three';
import {FULTON,STOP_SPEED,STOP_TIME,turnCorner} from './courses.ts';

export const targetLap=(pro:boolean)=>pro?36:48;
/** Score at millisecond precision. Adding fractional ticks to the clock
 * for an exact tie must give the same result on every display. */
export function beatsRafa(t:number,pro:boolean){
  return t>0&&Math.round(t*1000)<targetLap(pro)*1000;
}
const tick=24;

/** Rafa drives the left lane at launch. Both cars converge on the timing
 * beam. Smooth the two turns through actual junctions, then solve a speed
 * profile subject to cornering load, acceleration and braking distance.
 * Sampling by time keeps this non-contact replay independent of frame rate. */
function buildLine(){
  const {start,gates}=FULTON;
  const points=[new Vector3(start.x,0,start.z-4.7)],splits:number[]=[];
  for(const [i,g] of gates.entries()){
    const p=new Vector3().copy(g.point);
    if(!i)p.z-=1.4;
    points.push(p);
    splits.push((points.length-1)*tick);
    if(g.turn){
      const corner=new Vector3().copy(turnCorner(g,gates[i+1]));
      const exit=new Vector3().copy(gates[i+1].point);
      points.push(corner.clone().lerp(p,.52),corner.clone().lerp(p,.116).lerp(exit,.115),
        corner.lerp(exit,.52));
    }
  }
  const track=new CatmullRomCurve3(points).getPoints((points.length-1)*tick);
  const end=track.length-1;
  const speed=new Float64Array(track.length),time=new Float64Array(track.length);
  const prev=new Vector3(),next=new Vector3();
  for(let i=1;i<end;i++){
    prev.subVectors(track[i],track[i-1]);next.subVectors(track[i+1],track[i]);
    const radius=(prev.length()+next.length())*.5/Math.max(.00001,prev.angleTo(next));
    speed[i]=Math.min(22,Math.sqrt(11*radius),Math.sqrt(speed[i-1]**2+13*prev.length()));
  }
  // v_in² <= v_out² + 2 * braking force per unit mass * segment length
  for(let i=end-1;i>0;i--){
    const ds=track[i].distanceTo(track[i+1]);
    speed[i]=Math.min(speed[i],Math.sqrt(speed[i+1]**2+21*ds));
  }
  for(let i=1;i<=end;i++)time[i]=time[i-1]+2*track[i].distanceTo(track[i-1])/(speed[i-1]+speed[i]);
  // The box hold starts a fraction before complete rest. Correct for
  // that time under constant deceleration at each playback rate.
  const stopRate=speed[end-1]/(time[end]-time[end-1]);
  const durations=[false,true].map(pro=>{
    const moving=targetLap(pro)-STOP_TIME;
    let duration=moving;
    for(let i=0;i<3;i++)duration=moving+STOP_SPEED/stopRate*(duration/time[end])**2;
    return duration;
  });
  return {track,speed,time,end,splits,durations};
}
let cached:ReturnType<typeof buildLine>|undefined;
const line=()=>cached??=buildLine();
export function splitAt(index:number,pro:boolean){
  const {end,time,splits,durations}=line();
  if(index>=splits.length-1)return targetLap(pro);
  return time[splits[index]]/time[end]*durations[Number(pro)];
}
export function samplePace(elapsed:number,pro:boolean,out:Vector3){
  const {track,speed,time,end,durations}=line();
  const t=MathUtils.clamp(elapsed/durations[Number(pro)],0,1)*time[end];
  let lo=0,hi=end;
  while(hi-lo>1){
    const mid=(hi+lo)>>>1;
    if(time[mid]>t)hi=mid;else lo=mid;
  }
  const f=(t-time[lo])/(time[hi]-time[lo]);
  // Integrate velocity inside each interval so the first movement starts
  // at rest and the last metre ends with a smooth stop in the box.
  const u=f*(2*speed[lo]+f*(speed[hi]-speed[lo]))/(speed[lo]+speed[hi]);
  out.lerpVectors(track[lo],track[hi],u);
  const a=track[Math.max(0,lo-1)],b=track[Math.min(end,hi+1)];
  const dx=MathUtils.lerp(track[hi].x-a.x,b.x-track[lo].x,u);
  const dz=MathUtils.lerp(track[hi].z-a.z,b.z-track[lo].z,u);
  return Math.atan2(dx,-dz);
}
