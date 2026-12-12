import {MathUtils, Vector3} from 'three';
import type {Point} from './missions.ts';

export const RELAY = [[-42,-1],[-52,2],[-64,-4],[-78,0],[-91,-4],[-102,1],[-117,-3],[-131,1.5]]
  .map(([x,z])=>({x,y:0,z}));
export const GATE_HALF_WIDTH=1.7;
export const START={x:-36.1,y:.03,z:.48,yaw:Math.atan2(5.9,1.48),pitch:.108};
const hz=12, limit=180;
type Run = {seconds:number;splits:number[];path:number[]};

/** Local-only playback. Keep a slow finisher's time even if the bounded
 * replay buffer filled. Malformed samples can never be fed to the rig. */
export function loadRun(run?:Run):Run|null{
  if(!run||!Number.isFinite(run.seconds)||run.seconds<=0||
    !Array.isArray(run.splits)||run.splits.length!==RELAY.length||run.splits.at(-1)!==run.seconds||
    !run.splits.every((v,i)=>Number.isFinite(v)&&v>(run.splits[i-1]??0)))return null;
  const path=run.path;
  if(!Array.isArray(path)||path.length>3*(limit*hz+1)||
    path.length!==(run.seconds>limit?0:3*(Math.floor(run.seconds*hz)+1)))return null;
  const prev=new Vector3().copy(START),sample=new Vector3();
  let gate=0;
  for(let i=0;i<path.length;i+=3){
    if(![path[i],path[i+1],path[i+2]].every(Number.isSafeInteger))return null;
    sample.fromArray(path,i).multiplyScalar(.01);
    if(sample.distanceToSquared(prev)>.85**2||Math.abs(sample.y)>3)return null;
    if(gate<RELAY.length&&Math.abs(sample.x-RELAY[gate].x)<.65&&Math.abs(sample.z-RELAY[gate].z)<GATE_HALF_WIDTH+.65)gate++;
    prev.copy(sample);
  }
  return path.length&&gate!==RELAY.length?null:run;
}

export class RelayClock {
  private readonly prev=new Vector3().copy(START);
  private readonly at=new Vector3();
  private readonly path:number[]=[];
  private readonly splits:number[]=[];
  elapsed=0;
  missed=false;
  best:Run|null=null;
  fresh=false;
  get delta(){
    const i=this.splits.length-1;
    return this.best&&i>=0?this.splits[i]-this.best.splits[i]:undefined;
  }
  reset(){
    this.elapsed=0;this.fresh=this.missed=false;
    this.path.length=this.splits.length=0;
    this.prev.copy(START);
  }
  /** The first horizontal movement starts the clock. Intersect the swept
   * path with the line between posts, including a return after a miss. */
  sample(position:Point,seconds:number){
    if(seconds<=0||this.splits.length===RELAY.length)return false;
    const gate=RELAY[this.splits.length];
    const from=this.prev;
    if(!this.elapsed&&Math.hypot(position.x-START.x,position.z-START.z)<.001)return false;
    const dt=Math.min(.1,seconds);
    const dx=position.x-from.x;
    const fraction=dx?(gate.x-from.x)/dx:Infinity;
    const hit=fraction>=0&&fraction<=1&&Math.abs(MathUtils.lerp(from.z,position.z,fraction)-gate.z)<=GATE_HALF_WIDTH;
    const before=this.elapsed;
    const finished=hit&&this.splits.length===RELAY.length-1;
    this.elapsed+=dt*(finished?fraction:1);
    if(this.elapsed<=limit){
      while(this.path.length/3<=Math.floor(this.elapsed*hz)){
        const u=(this.path.length/(3*hz)-before)/dt;
        this.at.copy(from).lerp(position,u);
        this.path.push(Math.round(this.at.x*100),Math.round(this.at.y*100),Math.round(this.at.z*100));
      }
    }
    this.missed=!hit&&position.x<gate.x;
    from.copy(position);
    if(!hit)return false;
    this.splits.push(before+dt*fraction);
    if(finished){
      this.fresh=!this.best||this.elapsed<this.best.seconds;
      if(this.fresh)this.best={seconds:this.elapsed,splits:this.splits.slice(),path:this.elapsed<=limit?this.path.slice():[]};
    }
    return true;
  }
  replay(t:number,out:Vector3){
    if(!this.best?.path.length||t<0||t>this.best.seconds)return false;
    const path=this.best.path,u=t*hz,i=Math.floor(u)*3;
    const j=Math.min(path.length-3,i+3);
    out.fromArray(path,i).lerp(this.at.fromArray(path,j),u%1).multiplyScalar(.01);
    return true;
  }
}

export function splitText(diff?:number){
  if(diff===undefined)return '';
  if(Math.abs(diff)<.005)return ' · Even';
  return ' · '+(diff<0?'−':'+')+Math.abs(diff).toFixed(2)+' s';
}
