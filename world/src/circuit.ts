import {STUNT,GAP,RIM_DEPTH,launchWindow,wheelPass} from './pier-stunt.ts';
import {beatsRafa,splitAt} from './pace.ts';
import {MathUtils,Vector3} from 'three';
import {airContact,STOP_SPEED,STOP_TIME,ECHO,SLEEVE_HALF,EVENTS,heading,laneWidth,opening,PADS,turnCorner,type Leg} from './courses.ts';
import type {Point} from './missions.ts';

type Save=Pick<Storage,'getItem'|'setItem'>;
const KEY='dasura-circuit-v1';
export type Route=number|'wheel';
export type Start=Point&{heading?:number};
export type Signal=
  |{kind:'pass';perfect:boolean}
  |{kind:'note';pad:number}
  |{kind:'penalty';message:string;reset?:Start}
  |{kind:'round';pad:number}
  |{kind:'won';pad?:number}
  |{kind:'play'|'lost'|'transfer'};
export type AttemptState='armed'|'active'|'won'|'lost'|'transfer';
export const seconds=(s:number)=>s.toFixed(1)+' s';

function readRecord(t:unknown,min:number,max:number){
  return typeof t==='number'&&Number.isFinite(t)&&t>=min&&t<=max?t:0;
}
/** Each event can earn one star. Pro times never overwrite street times.
 * Save the completed road leg of the relay separately from medal records. */
export class CircuitBook {
  private readonly storage?:Save;
  private readonly times=EVENTS.map(()=>[0,0]);
  private transfer=[0,0];
  paint=0;
  wheelBest=0;
  persisted=false;
  constructor(storage?:Save){
    this.storage=storage;
    try{
      const raw=storage?.getItem(KEY);
      if(!raw||raw.length>2048)return;
      const obj=JSON.parse(raw);
      for(const [i,{legs}] of EVENTS.entries())for(const e of [0,1]){
        const limit=legs.reduce((sum,leg)=>sum+(e?leg.expert:leg.limit),0);
        this.times[i][e]=readRecord(obj?.times?.[i]?.[e],i===3?28:11,limit);
        if(i===3)this.transfer[e]=readRecord(obj?.transfer?.[e],14,e?legs[0].expert:legs[0].limit);
      }
      this.wheelBest=readRecord(obj?.wheelBest,1.8,STUNT.limit);
      if(this.unlocked(obj?.paint))this.paint=obj.paint;
    }catch{/* Local progress is optional in private browsing. */}
  }
  private save(){
    this.persisted=false;
    if(!this.storage)return;
    try{
      this.storage.setItem(KEY,JSON.stringify({times:this.times,paint:this.paint,transfer:this.transfer,wheelBest:this.wheelBest}));
      this.persisted=true;
    }catch{/* Show session-only status on the result sheet. */}
  }
  best(id:number,expert=false){return this.times[id]?.[Number(expert)]??0;}
  won(id:number){return this.best(id)>0||this.best(id,true)>0;}
  get stars(){return EVENTS.filter((_,i)=>this.won(i)).length;}
  beatRafa(pro:boolean){
    return beatsRafa(this.best(0,pro),pro);
  }
  unlocked(i:number){
    if(i===7)return this.wheelBest>0;
    if(i===6)return this.beatRafa(false)||this.beatRafa(true);
    return Number.isInteger(i)&&(i===0||(i===5?this.stars===4:this.won(i-1)));
  }
  repaint(i:number){if(this.unlocked(i)){this.paint=i;this.save();}}
  firstLeg(expert:boolean){return this.transfer[Number(expert)];}
  store(attempt:Attempt){
    const {id,expert,state,total}=attempt,e=Number(expert);
    if(state==='transfer'){
      this.transfer[e]=total;this.save();
      return false;
    }
    if(state!=='won')return false;
    if(attempt.bonus){
      const record=!this.wheelBest||total<this.wheelBest;
      if(record)this.wheelBest=total;
      this.save();
      return record;
    }
    if(id===3)this.transfer[e]=0;
    const record=!this.best(id,expert)||total<this.best(id,expert);
    if(record)this.times[id][e]=total;
    this.save();
    return record;
  }
}
export class Attempt {
  readonly id:number;
  readonly expert:boolean;
  readonly leg:Leg;
  readonly prior:number;
  readonly previous=new Vector3();
  readonly melody:number[]=[];
  readonly random:()=>number;
  state:AttemptState='armed';
  clock=0;
  penalties=0;
  split?:number;
  index=0;
  misses=0;
  perfect=0;
  hold=0;
  activePad=-1;
  flash=0;
  private standing=-1;
  private playHead=-1;
  private beatTime=0;
  private notesSeen=-1;
  private message='';
  private messageTime=0;

  private settling=false;
  launchDelay=Infinity;
  readonly route:Route;
  constructor(route:Route,expert=false,prior=0,random=Math.random){
    this.route=route;
    this.id=route==='wheel'?2:route;
    this.prior=route===3?prior:0;
    this.leg=route==='wheel'?STUNT:EVENTS[route].legs[this.prior?1:0];
    this.expert=expert&&route!=='wheel';
    this.previous.copy(this.leg.start);
    this.random=random;
    if(this.leg.kind==='echo'){
      this.state='active';
      this.phrase();
    }
  }
  get bonus(){return this.route==='wheel';}
  get limit(){return this.expert?this.leg.expert:this.leg.limit;}
  get time(){return this.clock+this.penalties;}
  get total(){return this.prior+this.time;}
  get remaining(){return Math.max(0,this.limit-this.time);}
  get count(){return this.leg.kind==='echo'?3:this.leg.gates.length;}
  get listen(){return this.leg.kind==='echo'&&this.playHead<0;}
  get stage(){return this.id===3?(this.prior?'2 / 2':'1 / 2'):'';}
  get playing(){return this.state==='armed'||this.state==='active';}
  // The wheel's final approach is sheltered. Keep normal wind on the
  // climb, and let the pilot time the gap from a stable hover.
  windExposure(storm:number){return this.bonus&&this.index?0:storm;}
  get wind(){return this.leg.kind==='fly'&&this.leg.gates[this.index]?.wind;}
  get activeGate(){return this.leg.kind==='echo'?undefined:this.leg.gates[this.index];}
  get goal():Point|undefined{
    if(!this.playing)return;
    const leg=this.leg;
    if(this.bonus&&this.index)return {...GAP,z:GAP.z-RIM_DEPTH};
    if(leg.kind==='fly')return opening(leg.gates[this.index],this.clock,this.expert).aim;
    if(leg.kind==='drive'){
      const previous=leg.gates[this.index-1],gate=leg.gates[this.index];
      if(previous?.turn){
        const corner=turnCorner(previous,gate);
        if((corner[previous.axis]-this.previous[previous.axis])*previous.direction>11)return corner;
      }
      return gate.point;
    }
  }
  get nextPoint():Point|undefined{
    if(this.leg.kind==='echo')return;
    return this.leg.gates[this.index+1]?.point;
  }
  private phrase(){
    this.melody.length=0;
    const length=3+this.index+Number(this.expert);
    for(let j=0;j<length;j++){
      const prev=this.melody.at(-1)??-1;
      const step=Math.floor(this.random()*(prev<0?4:3));
      this.melody.push(prev<0||step<prev?step:step+1);
    }
    this.listenAgain();
  }
  private listenAgain(){
    this.beatTime=-.9;this.playHead=-1;this.standing=-1;this.notesSeen=-1;this.flash=0;this.activePad=-1;
  }
  private flashNote(pad:number){
    this.activePad=pad;this.flash=this.expert?.39:.52;
    return {kind:'note',pad} as Signal;
  }
  private fault(why:string,cost:number,reset?:Start):Signal{
    this.penalties+=cost;this.misses++;this.hold=0;
    this.message=why+' +'+cost+' s';this.messageTime=1.65;
    if(!this.remaining){this.state='lost';return {kind:'lost'};}
    if(reset){
      this.previous.copy(reset);
      if(this.bonus){this.settling=false;this.launchDelay=Infinity;}
      // Restaging releases pointer capture. Do not spend any more time
      // while a touch player puts both thumbs back on the controls.
      if(this.leg.kind!=='echo')this.state='armed';
    }
    return {kind:'penalty',message:this.message,reset};
  }
  private success():Signal{
    this.state=this.id===3&&!this.prior?'transfer':'won';
    return {kind:this.state};
  }
  private pass(perfect:boolean):Signal{
    if(this.id===0)this.split=this.time-splitAt(this.index,this.expert);
    this.hold=0;this.index++;
    if(perfect)this.perfect++;
    if(this.index>=this.count)return this.success();
    this.message=perfect?'Clean line':'Cleared';this.messageTime=.42;
    return {kind:'pass',perfect};
  }
  /** Continue from the last earned marker. A wrong turn can never earn
   * another gate by cutting across a parallel street. */
  checkpoint():Start{
    const leg=this.leg;
    if(leg.kind==='echo'||!this.index)return leg.start;
    const last=leg.gates[this.index-1].point;
    if(this.bonus)return {...last,z:last.z-3};
    if(leg.kind==='fly')return {...last,x:last.x-7};
    return {...last,heading:heading(leg.gates[this.index-1])};
  }
  rewind():Signal|undefined{
    if(!this.playing||this.state==='armed')return;
    if(this.leg.kind==='echo'){
      if(this.listen)return;
      this.listenAgain();
      return this.fault('Replay',2,ECHO.start);
    }
    return this.fault('Rewind',3,this.checkpoint());
  }
  /** Pass inputs only while the game is running. All moving obstacles,
   * clocks and demonstration notes freeze together when a sheet opens. */
  advance(p:Point,dt:number,speed=0,contact=0,grounded=true,wheelTime?:number,flightYaw=0):Signal|undefined{
    if(!this.playing)return;
    if(this.bonus&&this.index){
      const forward=dt?(this.previous.z-p.z)/dt:0;
      // Braking after the blue ring changes ETA by almost half a second.
      // Let the pilot settle before predicting a launch from a hover.
      if(forward<.35||p.z<GAP.z+17)this.settling=false;
      if(!this.settling)this.launchDelay=launchWindow(p,forward,wheelTime,flightYaw,this.launchDelay===0);
    }
    if(this.state==='armed'){
      if(this.bonus)this.messageTime=Math.max(0,this.messageTime-dt);
      if(this.previous.distanceToSquared(p)<.000004&&Math.abs(speed)<.02)return;
      this.state='active';
    }
    const before=this.clock;
    this.clock+=dt;this.flash=Math.max(0,this.flash-dt);
    this.messageTime=Math.max(0,this.messageTime-dt);
    if(this.time>=this.limit){this.state='lost';return {kind:'lost'};}
    const signal=this.leg.kind==='echo'?this.echo(p,dt,grounded):
      this.leg.kind==='drive'?this.road(p,dt,speed,contact):this.bonus?this.pier(p,dt,wheelTime):this.flight(p,before,speed);
    if(signal?.kind!=='penalty'||!signal.reset)this.previous.copy(p);
    return signal;
  }
  private road(p:Point,dt:number,speed:number,contact:number):Signal|undefined{
    if(this.leg.kind!=='drive')return;
    const g=this.leg.gates[this.index],side=g.axis==='x'?'z':'x';
    const along=(p[g.axis]-g.point[g.axis])*g.direction;
    const cross=Math.abs(p[side]-g.point[side]);
    const radius=laneWidth(g,this.expert);
    if(contact>3.65)return this.fault('Impact',this.expert?5:2,this.checkpoint());
    if(g.stop){
      const parked=Math.abs(along)<=5.3&&cross<=radius&&Math.abs(speed)<STOP_SPEED;
      this.hold=parked?this.hold+dt:0;
      if(this.hold>=STOP_TIME)return this.pass(true);
      if(along>19)return this.fault('Past the box',3,this.checkpoint());
      return;
    }
    const old=(this.previous[g.axis]-g.point[g.axis])*g.direction;
    if(old<=0&&along>=0&&along>old){
      const u=-old/(along-old);
      const error=Math.abs(this.previous[side]+(p[side]-this.previous[side])*u-g.point[side]);
      if(error>radius)return this.fault('Missed flags',this.expert?5:3,this.checkpoint());
      return this.pass(error<radius*.42);
    }
    const last=this.leg.gates[this.index-1];
    const far=last?.turn?Math.abs(this.previous[side]-g.point[side])>65:cross>18;
    if(far||along>9||along< -113)return this.fault('Off course',3,this.checkpoint());
  }
  private pier(p:Point,dt:number,time?:number):Signal|undefined{
    if(this.index){
      const result=wheelPass(this.previous,p,dt,time);
      if(result==='clear')return this.pass(true);
      if(result)return this.fault(result,3,this.checkpoint());
    }else{
      const ring=STUNT.gates[0].point;
      if(this.previous.z>=ring.z&&p.z<=ring.z&&p.z<this.previous.z){
        const u=(this.previous.z-ring.z)/(this.previous.z-p.z);
        const x=MathUtils.lerp(this.previous.x,p.x,u),y=MathUtils.lerp(this.previous.y,p.y,u);
        const miss=Math.hypot(x-ring.x,y-ring.y);
        if(miss>opening(STUNT.gates[0],0,false).radius)return this.fault('Missed the ring',3,this.checkpoint());
        this.settling=true;
        return this.pass(miss<1.4);
      }
      if(p.z>STUNT.start.z+12||Math.abs(p.x-ring.x)>20)return this.fault('Off course',3,this.checkpoint());
    }
  }
  private dockHeight(y:number,pad:number){
    return y>=pad-(this.prior?.095:.37)&&y<pad+1.63;
  }
  private lift(p:Point,aim:Point){
    if(this.leg.kind!=='fly')return 0;
    const g=this.leg.gates[this.index],dy=aim.y-p.y;
    const level=g.type==='dock'?this.dockHeight(p.y,g.point.y):Math.abs(dy)<(g.type==='rotor'||this.bonus?.78:1.45);
    return level?0:dy;
  }
  liftCue(p:Point,aim=this.goal){
    const d=aim?this.lift(p,aim):0;
    return d?(d>0?'↑ ':'↓ ')+Math.max(1,Math.round(Math.abs(d)))+' m':'On level';
  }
  private flight(p:Point,before:number,speed:number):Signal|undefined{
    if(this.leg.kind!=='fly')return;
    const g=this.leg.gates[this.index],q=g.point;
    const from=this.previous.x-q.x,to=p.x-q.x;
    if(g.type==='dock'){
      if(Math.hypot(to,p.z-q.z)<(this.expert?2.25:3.5)&&this.dockHeight(p.y,q.y)&&speed<1.7){
        this.hold+=this.clock-before;
        if(this.hold>=1.12)return this.pass(true);
      }else this.hold=0;
      if(to< -26)return this.fault('Past the pad',3,this.checkpoint());
      return;
    }
    const half=g.type==='sleeve'?SLEEVE_HALF:0;
    // Intersect the full flight segment with the tunnel, including hover,
    // sideways motion and backing out. Only a westbound exit scores.
    if(Math.max(from,to)>=-half&&Math.min(from,to)<=half){
      const d=from-to;
      let clean=false;
      for(const entering of [true,false]){
        const edge=(d>=0?1:-1)*(entering?half:-half);
        const u=d===0?Number(!entering):MathUtils.clamp((from-edge)/d,0,1);
        const t=before+u*(this.clock-before);
        const pos={x:q.x,y:this.previous.y+(p.y-this.previous.y)*u,z:this.previous.z+(p.z-this.previous.z)*u};
        const reason=airContact(g,t,pos,this.expert);
        if(reason)return this.fault(reason,this.expert?5:3,this.checkpoint());
        if(!entering){
          const a=opening(g,t,this.expert),dy=pos.y-a.y,dz=pos.z-a.z;
          const error=g.type==='rotor'?Math.min(Math.hypot(pos.y-a.aim.y,pos.z-a.aim.z),
            Math.hypot(pos.y+a.aim.y-2*a.y,pos.z+a.aim.z-2*a.z)):Math.hypot(dy,dz);
          clean=error<a.radius*(g.type==='rotor'?.32:.58);
        }
      }
      if(to<=-half&&from>to)return this.pass(clean);
    }
    if(Math.abs(p.z-q.z)>24||to>89||to< -half-.5)return this.fault('Off course',3,this.checkpoint());
  }
  private echo(p:Point,dt:number,grounded:boolean):Signal|undefined{
    if(this.listen){
      this.beatTime+=dt;
      const note=Math.floor(this.beatTime/(this.expert?.59:.77));
      if(note>=this.melody.length){this.playHead=0;this.activePad=-1;return {kind:'play'};}
      if(note>=0&&this.notesSeen!==note){this.notesSeen=note;return this.flashNote(this.melody[note]);}
      return;
    }
    if(Math.hypot(p.x-ECHO.start.x,p.z-ECHO.start.z)>5.05){
      this.listenAgain();
      return this.fault('Off stage',2,ECHO.start);
    }
    const under=grounded?PADS.findIndex(({dx,dz})=>Math.hypot(p.x-ECHO.start.x-dx,p.z-ECHO.start.z-dz)<=1.37):-1;
    if(under===this.standing)return;
    this.standing=under;
    if(under<0)return;
    if(this.melody[this.playHead]!==under){
      this.listenAgain();
      return this.fault('Wrong note',this.expert?4:2,ECHO.start);
    }
    this.playHead++;
    if(this.playHead<this.melody.length)return this.flashNote(under);
    this.index++;
    if(this.index>=3){this.state='won';return {kind:'won',pad:under};}
    this.phrase();
    return {kind:'round',pad:under};
  }
  hint(p:Point,crossing?:string){
    if(this.state==='armed'&&this.misses&&this.messageTime>0)return this.message;
    if(!(this.listen&&this.flash)&&this.messageTime>0&&this.message!=='Clean line'&&this.message!=='Cleared')return this.message;
    const leg=this.leg;
    if(leg.kind==='echo'){
      if(this.listen){
        return this.flash&&this.activePad>=0?'Watch  '+PADS[this.activePad].icon+'  '+PADS[this.activePad].title:'Watch the floor';
      }
      return 'Your turn · '+this.playHead+' / '+this.melody.length;
    }
    if(this.bonus){
      if(!this.index)return 'Climb through blue';
      if(this.settling)return 'Hover · Release forward';
      if(this.launchDelay===Infinity)return 'Line up · Face gate';
      if(this.launchDelay>0)return 'Wait · '+seconds(this.launchDelay);
      return 'Go through now';
    }
    if(this.state==='armed')return leg.kind==='fly'?'Fly forward to start':'Accelerate to start';
    if(this.hold>0)return 'Hold · '+Math.floor(this.hold/(leg.kind==='fly'?1.12:STOP_TIME)*100)+'%';
    if(leg.kind==='drive'){
      const g=leg.gates[this.index];
      if(crossing)return crossing;
      if(this.id===3&&p.z>=24&&p.z<65)return 'Watch Wacker traffic';
      const d=Math.hypot(g.point.x-p.x,g.point.z-p.z);
      if(g.stop)return d<7?'Brake and hold':'Stop in the box';
      const prev=leg.gates[this.index-1];
      if(prev?.turn){
        const corner=turnCorner(prev,g),s=prev.axis;
        if((corner[s]-p[s])*prev.direction>6){
          const r=Math.round(Math.abs(corner[s]-p[s]));
          return (prev.turn==='right'?'↱ Right':'↰ Left')+' in '+r+' m';
        }
      }
      if(g.turn)return 'Brake · '+g.turn+' ahead';
      return this.messageTime>0?this.message:'Through the flags';
    }
    const gate=leg.gates[this.index],a=opening(gate,this.clock,this.expert);
    if(a.shut)return 'Iris closed · Wait';
    const dy=this.lift(p,a.aim);
    if(dy)return (dy>0?'↑ Climb to ':'↓ Dive to ')+Math.round(a.aim.y)+' m';
    return ({ring:'Through the ring',shuttle:'Track it sideways',sleeve:'Hold through tube',piston:'Follow the lift',rotor:'Avoid the red bar',iris:'Iris open',dock:'Hover over the pad'})[gate.type];
  }
}
