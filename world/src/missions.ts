import { Vector3, MathUtils } from 'three';
import {RELAY, GATE_HALF_WIDTH, RelayClock, loadRun} from './relay.ts';
export {RELAY} from './relay.ts';
import { PORTS, TRAY_REACH } from './airspace.ts';
export { PORTS, TRAY_REACH } from './airspace.ts';

export type Point = Readonly<{x:number;y:number;z:number}>;
function site(x:number, z:number, y=0){return {x,y,z};}
export const CREW = [
  {name:'Ada', point:site(18.4,-6.86), paint:0xff9c3b},
  {name:'Sol', point:site(28,-54), paint:0x72d7ea},
  {name:'Pip', point:site(-33,1), paint:0x9ece66},
] as const;
export const BRIDGE_NODES = [site(26.8,-9.36),site(35,-50.82)];
export const CENTER_RADIUS=.66;
export const TERRACES = [site(23.8,-57,.4),site(21.3,-57,.8),site(18.8,-57,1.2),site(16.3,-57,1.6)];
export type TakeoffGuide=Point & {ready:boolean;push:boolean};

/** The strip is a timing hint. Score still comes solely from the landing.
 * A running approach needs more room for the same knee bend before launch. */
export function takeoffGuide(step:number,p:Point,speed:number,approach=speed):TakeoffGuide|undefined{
  const goal=TERRACES[step-1];
  if(!goal||Math.abs(p.y-(goal.y-.4))>.06||Math.abs(p.z-goal.z)>1.75)return;
  const lip=goal.x+1.25,gap=p.x-lip;
  if(gap<0||gap>4.5)return;
  // A partial thumbstick moves less during the windup and needs a
  // later cue. Keep a visible strip if the player stops against the riser.
  const lead=Math.min(.80+.27*MathUtils.smoothstep(speed,1.7,4.2),Math.max(.345,.65*speed));
  // A fully deflected stick can register zero ground speed at the curb.
  // Use requested forward speed to distinguish that from a tentative push.
  const push=approach>.01&&approach<.45;
  const ready=!push&&approach>=0&&gap<=lead&&(speed>.2||gap<.4)&&Math.abs(p.z-goal.z)<=CENTER_RADIUS;
  return {x:lip+lead,y:goal.y-.4+.05,z:goal.z,ready,push};
}

export const JOBS = [
  {id:'bridge',kind:'foot',title:'Light the river',description:'Meet Ada and bring both ends of Wabash Bridge back online.'},
  {id:'steps',kind:'foot',title:'A higher calling',description:'Climb the River Steps for Sol. Land in the gold circles for a perfect bloom.'},
  {id:'relay',kind:'foot',title:'West bank sprint',description:'Race Pip’s eight gates to the night market. Beat your best time.'},
  {id:'mail',kind:'air',title:'First class',description:'Carry a parcel across the river at 36 m. A gentle first flight.'},
  {id:'power',kind:'air',title:'Power transfer',description:'Lift a heavy battery between the West Works and Jackson at 58 m.'},
  {id:'garden',kind:'air',title:'The rooftop orchard',description:'Fly seedlings to the Sky Garden at 82 m through a crosswind.'}
] as const;
export type JobId = typeof JOBS[number]['id'];
export type Job = typeof JOBS[number];
export interface Target {
  point: Point;
  task:string;
  action?:string;
  radius:number;
}
type Save = Pick<Storage,'getItem'|'setItem'>;
const STORAGE_KEY = 'dasura-river-dispatch-v1';
export const DOCK_TIME = 2.4;
export const TRAY_OUT=.37, WINCH_UP=.74;
export function trayExtension(phase:number){
  return MathUtils.smoothstep(phase,0,TRAY_OUT)-MathUtils.smoothstep(phase,WINCH_UP,1);
}
const planar = (a:Point,b:Point)=> Math.hypot(a.x-b.x,a.z-b.z);
const interpolate = (a:number,b:number,t:number)=>MathUtils.lerp(a,b,MathUtils.smoothstep(t,0,1));

/** All six jobs use world-space targets and the same clock as the game.
 * Only a completed leg changes the permanent location of a parcel. Replay
 * carries it in the opposite direction. Switching views never teleports it. */
export class Dispatch {
  private readonly storage?:Save;
  private readonly cleared = new Set<JobId>();
  private readonly reversed = new Set<JobId>();
  private readonly checkpoints = new Map<JobId,number>();
  private readonly messages:string[]=[];
  private focus:Job|null;
  readonly relay=new RelayClock();
  private transfer=0;
  private freight:Job|null=null;
  private hits=0;
  private record=0;
  get bestCenters(){return this.record;}
  get centers(){return TERRACES.reduce((score,_,i)=>score+Number(this.centered(i)),0);}
  centered(i:number){return (this.hits&(1<<i))!==0;}
  // Each successful step opens a layer of the sculpture. A fresh replay
  // closes it again. Looking at the map never changes the score.
  get petals(){
    const progress=this.progress('steps');
    return progress?(progress-1)/TERRACES.length:this.done('steps')?1:0;
  }
  get best(){return this.relay.best?.seconds??null;}
  constructor(storage?:Save,autoTrack=true){
    this.focus=autoTrack?JOBS[0]:null;
    this.storage=storage;
    try{
      const record=JSON.parse(storage?.getItem(STORAGE_KEY) || '{}');
      for(const job of JOBS){
        if(Array.isArray(record?.done)&&record.done.includes(job.id))this.cleared.add(job.id);
        if(job.kind==='air'&&Array.isArray(record?.flipped)&&record.flipped.includes(job.id))this.reversed.add(job.id);
      }
      // V1 accepted radius hits before the finish line. Only records from
      // the fixed starting line include splits and are comparable.
      this.relay.best=loadRun(record?.sprint);
      for(const id of ['bridge','steps'] as const){
        const step=record?.[id];
        const max=id==='bridge'?BRIDGE_NODES.length:TERRACES.length;
        if(Number.isInteger(step)&&step>0&&step<=max)this.checkpoints.set(id,step);
      }
      const stage=this.progress('steps');
      const scored=stage?stage-1:this.done('steps')?TERRACES.length:0;
      if(Number.isInteger(record?.hits)&&record.hits>=0&&record.hits<(1<<scored))this.hits=record.hits;
      if(this.done('steps')&&Number.isInteger(record?.centers)&&record.centers>=0&&record.centers<=TERRACES.length)
        this.record=record.centers;
      this.freight=JOBS.find(j=>j.kind==='air'&&j.id===record?.loaded)??null;
      if(this.freight)this.checkpoints.set(this.freight.id,1);
      if(record?.free)this.focus=null;
      else this.focus=JOBS.find(j=>j.id===record?.active)??(autoTrack?JOBS.find(j=>!this.done(j.id))??null:null);
      if(this.freight&&this.focus?.kind==='air')this.focus=this.freight;
    }catch{/* In-memory play remains available when storage is denied. */}
  }
  private save(){
    try{this.storage?.setItem(STORAGE_KEY,JSON.stringify({done:[...this.cleared],flipped:[...this.reversed],
      sprint:this.relay.best,bridge:this.progress('bridge'),steps:this.progress('steps'),hits:this.hits,centers:this.record,
      free:!this.focus,active:this.focus?.id,loaded:this.freight?.id}));}catch{}
  }
  get job(){return this.focus;}
  get completed(){return this.cleared.size;}
  get festival(){return this.completed===JOBS.length;}
  get suggested(){
    const next=JOBS.find(job=>!this.done(job.id));
    // The winch cannot collect a different parcel before this one lands.
    return next?.kind==='air'&&this.freight?this.freight:next;
  }
  done(id:JobId){return this.cleared.has(id);}
  progress(id:JobId){return this.checkpoints.get(id)??0;}
  get step(){return this.focus?this.progress(this.focus.id):0;}
  // Storage only controls a validated step number. A resume always starts
  // on an authored safe surface, facing the next goal.
  get checkpoint(){
    if(!this.step)return;
    if(this.focus?.id==='bridge')return this.step===1
      ?{x:19.86,z:-7.09,yaw:-1.47,pitch:.108,from:'Ada'}
      :{x:31,z:-11.8,yaw:-.093,pitch:.113,from:'South relay'};
    if(this.focus?.id==='steps'){
      const last=this.step-1;
      // A little forward of centre leaves room for the toes on takeoff,
      // and works for a walking jump from rest as well as a running jump.
      return {x:last?TERRACES[last-1].x-.37:25.76,z:-57,yaw:Math.PI/2,pitch:.136,
        from:last?'Terrace '+last:'River Steps'};
    }
  }
  get clock(){return this.relay.elapsed;}
  get racing(){return this.focus?.id==='relay'&&this.step>0;}
  replaySteps(){
    if(this.focus?.id!=='steps'||!this.done('steps')||this.step)return false;
    this.hits=0;this.checkpoints.set('steps',1);this.save();
    return true;
  }
  startRelay(){
    if(this.focus?.id!=='relay')return false;
    this.relay.reset();this.checkpoints.set('relay',1);this.save();
    return true;
  }
  cancelRace(){
    if(!this.racing)return false;
    this.relay.reset();
    this.checkpoints.delete('relay');
    return true;
  }
  get fraction(){return this.transfer/DOCK_TIME;}
  get busy(){return this.transfer>0;}
  get carrying(){return this.freight?.id;}
  get pickup(){return this.freight?this.port(this.freight):undefined;}
  get departure(){return this.pickup?.point;}
  get mass(){return this.freight?.id==='power'?1:this.freight?.id==='garden'?.48:this.freight?.id==='mail'?.24:0;}
  get celebration(){return this.done('bridge')||this.progress('bridge')>1;}
  nextMessage(){return this.messages.shift();}
  /** While loaded, peeking at the ground or another job is fine. Loading a
   * second box is not. A winch in motion must complete its short cycle. */
  select(id:JobId|null){
    const job=JOBS.find(j=>j.id===id)??null;
    if(this.busy&&job!==this.focus){this.messages.unshift('Finish docking before changing jobs.');return false;}
    if(this.freight&&job?.kind==='air'&&job!==this.freight){
      this.messages.unshift('Deliver the parcel for “'+this.freight.title+'” first.');return false;
    }
    if(this.focus!==job)this.cancelRace();
    this.focus=job;
    this.save();
    return true;
  }
  /** Returns the side holding the package before departure, or its destination. */
  port(job:Job,drop=false){
    const pair=(JOBS.indexOf(job)-3)*2;
    return PORTS[pair+Number(this.reversed.has(job.id)!==drop)];
  }
  get dock(){
    return this.focus?.kind==='air'?this.port(this.focus,Boolean(this.freight)):undefined;
  }
  get target():Target|undefined{
    const job=this.focus;
    if(!job)return;
    const step=this.step;
    if(job.kind==='air'){
      const dock=this.dock!;
      const task=(this.busy?(step?'Lowering cargo':'Hoisting cargo'):(step?'Deliver to ':'Collect at ')+dock.name)+' · '+dock.point.y+' m';
      return {point:dock.point,task,radius:4.8};
    }
    if(step===0){
      const bot=CREW[JOBS.indexOf(job)];
      return {point:bot.point,task:'Meet '+bot.name+' on the Riverwalk',action:job.id==='relay'?'Start race':'Talk to '+bot.name,radius:3.1};
    }
    switch(job.id){
      case 'bridge':return {point:BRIDGE_NODES[step-1],task:step===1?'Connect the south relay':'Cross the bridge to the north relay',action:'Connect',radius:2.7};
      case 'steps':return {point:TERRACES[step-1],task:'Jump to terrace '+step+' of 4',radius:2.5};
      case 'relay':return {point:RELAY[step-1],task:!this.clock?'Move to start · 8 gates':
        (this.relay.missed?'Turn back · Gate ':'Gate ')+step+' / '+RELAY.length+' · '+this.clock.toFixed(1)+' s',radius:GATE_HALF_WIDTH};
    }
  }
  // Free exploration can start a route by meeting the crew in person.
  // Existing objectives keep priority, including a partially raised load.
  encounter(position:Point){
    if(this.focus||Math.abs(position.y)>=1.9)return;
    const i=CREW.findIndex(b=>planar(position,b.point)<=3.1);
    if(i<0)return;
    const job=JOBS[i],bot=CREW[i];
    const resume=this.progress(job.id)>0;
    return {job,resume,action:resume?'Resume route':job.id==='relay'?'Start race':'Talk to '+bot.name};
  }
  canAct(position:Point){
    const dest=this.target;
    return !!(dest?.action&&planar(position,dest.point)<=dest.radius&&Math.abs(position.y-dest.point.y)<1.9);
  }
  private finish(){
    const job=this.focus!;
    const first=!this.done(job.id);
    let note=job.title+' complete';
    if(job.id==='relay'){
      note=(this.relay.fresh?'Personal best':'Finish')+' · '+this.clock.toFixed(2)+' s';
    }
    if(job.id==='bridge')note='Wabash Bridge is lit. Look back across the river.';
    if(job.id==='steps'){
      this.record=Math.max(this.record,this.centers);
      note=this.centers===TERRACES.length?'Perfect bloom · Four centers · Gold petals unlocked':
        'Garden in bloom · '+this.centers+' / 4 centers · Best '+this.bestCenters+' / 4';
    }
    this.cleared.add(job.id);this.checkpoints.delete(job.id);
    this.focus=null;this.save();
    this.messages.push(note);
    if(first&&this.festival)this.messages.push('All six complete · View the skyline show in Missions.');
    return true;
  }
  act(position:Point){
    if(!this.canAct(position)||!this.focus)return false;
    const id=this.focus.id;
    if(this.step===0){
      if(id==='relay')return this.startRelay();
      if(id==='steps')this.hits=0;
      const greeting={
        bridge:'Ada · Connect the two gold relays at Wabash Bridge.',
        steps:'Sol · Light all four terraces. Aim for the gold circles.',
      };
      this.messages.push(greeting[id as keyof typeof greeting]);
    }else if(id==='bridge'){
      if(this.step===2)return this.finish();
      this.messages.push('South relay linked · Cross Wabash Bridge.');
    }
    this.checkpoints.set(id,this.step+1);
    this.save();
    return true;
  }
  walk(position:Point,grounded:boolean,seconds:number){
    if(!this.focus||this.focus.kind==='air'||this.step===0||seconds<=0)return false;
    const id=this.focus.id;
    if(id==='bridge')return false;
    if(id==='relay'){
      if(!this.relay.sample(position,seconds))return false;
      if(this.step===RELAY.length)return this.finish();
    }else{
      const target=this.target!;
      if(!grounded||Math.abs(position.y-target.point.y)>.12||planar(position,target.point)>target.radius)return false;
      if(planar(position,target.point)<=CENTER_RADIUS)this.hits|=1<<(this.step-1);
      if(this.step===TERRACES.length)return this.finish();
    }
    this.checkpoints.set(id,this.step+1);
    if(id==='steps')this.save();
    return true;
  }
  /** Returns the magnet target only at the proper flight level. */
  assist(position:Point,level:number){
    const port=this.dock;
    return port&&port.level===level&&Math.abs(position.y-port.point.y)<1.5&&planar(position,port.point)<4.8 ? port.point : undefined;
  }
  fly(position:Point,speed:number,seconds:number,level:number,climb:number){
    const pad=this.dock;
    if(!this.focus||!pad||seconds<=0||level!==pad.level||Math.abs(climb)>.22)return false;
    // At transfer start the flight controller locks the airframe exactly over
    // the pad. Menus or returning to David suspend the physical transfer.
    if(planar(position,pad.point)>.28||Math.abs(position.y-pad.point.y)>.08||speed>.65)return false;
    this.transfer+=Math.min(.1,seconds);
    if(this.transfer+1e-8<DOCK_TIME)return false;
    this.transfer=0;
    if(!this.freight){
      this.freight=this.focus;
      this.checkpoints.set(this.focus.id,1);this.save();
      this.messages.push('Parcel secured · '+this.dock!.name+' at '+this.dock!.point.y+' m');
      return true;
    }
    const id=this.freight.id;
    if(this.reversed.has(id))this.reversed.delete(id);else this.reversed.add(id);
    this.freight=null;
    return this.finish();
  }
  /** x/z telescoping tray, then y winch. Travel is reversed at delivery. */
  parcel(job:Job,aircraft:Point,out:Vector3){
    const moving=this.focus===job&&this.busy;
    const airborne=this.freight===job;
    if(airborne&&!moving)return out.set(aircraft.x,aircraft.y-1.14,aircraft.z);
    const dock=this.port(job,airborne);
    const point=dock.point;
    const blend=moving?(airborne?1-this.fraction:this.fraction):0;
    const parkedZ=point.z+(dock.side==='north'?-TRAY_REACH:TRAY_REACH);
    return out.set(interpolate(point.x,aircraft.x,blend/TRAY_OUT),interpolate(point.y-2.72,aircraft.y-1.14,(blend-TRAY_OUT)/(WINCH_UP-TRAY_OUT)),
      interpolate(parkedZ,aircraft.z,blend/TRAY_OUT));
  }
}

/** Route walkers around the river instead of sending them through the railing.
 * Each 132 m section has a bridge centred at x = 31. */
export function footRoute(p:Point,d:Point):Point{
  const toNorth=d.z< -50&&p.z> -50;
  const toSouth=d.z> -10&&p.z< -10;
  if(!toNorth&&!toSouth)return d;
  const inChannel=p.z< -10&&p.z> -50;
  const ideal=inChannel?p.x:(p.x+d.x)*.5;
  const x=31+132*Math.round((ideal-31)/132);
  if(!inChannel&&Math.abs(p.x-x)>4.6)return site(x,toNorth?-6:-54);
  return site(x,toNorth?-53:-7);
}
