import {Vector3, type PerspectiveCamera, MathUtils} from 'three';
import {RAIL_LINES,sampleRail} from './transit.ts';
import {taxiPosition} from './river-taxis.ts';
import {launchPose,LAUNCH_SITE} from './launch.ts';
import type {CityVehicle} from './city-traffic.ts';
import type {RoadVehicle} from './traffic.ts';
import type {Point} from './missions.ts';

export interface ListeningFrame {
  time:number;
  railTime:number;
  camera:PerspectiveCamera;
  player:Point;
  speed:number;
  phase:number;
  grounded:boolean;
  mode:'drive'|'walk'|'cab'|'taxi'|'train'|'drone'|'harbor';
  thrust:number;
  scrub?:number;
  traffic:readonly RoadVehicle[];
  cityTraffic?:readonly CityVehicle[];
  storm:number;
  transmitting:boolean;
}
export type Cue='route'|'link'|'complete'|'checkpoint'|'lift'|'arrival'|'jump'|'land'|'robot';
const clamp=MathUtils.clamp;
const approach=(p:AudioParam,v:number,time:number,rate=.078)=>p.setTargetAtTime(v,time,rate);
export function spatialMix(relative:Point,right:Point,forward:Point,speed:number,range:number){
  const distance=Math.max(.01,Math.hypot(relative.x,relative.y,relative.z));
  const radial=(relative.x*forward.x+relative.z*forward.z)*speed/distance;
  return {
    pan:clamp((relative.x*right.x+relative.z*right.z)/distance,-1,1),
    level:1/(1+(distance/range)**2),
    doppler:343/(343+clamp(radial,-85,85))
  };
}

/** Contact events follow the animation's right/left support transitions.
 * Ignore phase changes from turning in place, view changes and replanting. */
export class ContactClock {
  private phase=0;
  private supported=true;
  private lastTime=-1;
  private moving=false;
  tick(time:number,phase:number,speed:number,grounded:boolean){
    const step=Math.floor(this.phase*2)!==Math.floor(phase*2);
    const moving=speed>.32;
    const previousGround=this.supported;
    const changed=previousGround!==grounded;
    const footfall=step&&moving&&this.moving&&grounded&&time-this.lastTime>.19;
    this.supported=grounded;this.phase=phase;this.moving=moving;
    if(changed){this.lastTime=time;return grounded?'land':'jump';}
    if(footfall){this.lastTime=time;return phase<.5?'right':'left';}
    return null;
  }
}
type Bus={gain:GainNode;pan:StereoPannerNode;pitch:AudioParam};
export class Soundscape {
  private readonly ctx:AudioContext;
  private readonly out:GainNode;
  private readonly noise:AudioBuffer;
  private readonly random:()=>number;
  private readonly surf:Bus;
  private readonly taxis:Bus;
  private readonly wheels:Bus;
  private readonly turbine:Bus;
  private readonly wind:Bus;
  private readonly rocket:Bus;
  private readonly rails:Bus[];
  private readonly motors:Bus[];
  private readonly sourcePosition=new Vector3();
  private readonly heading=new Vector3();
  private readonly right=new Vector3();
  private readonly contact=new ContactClock();
  private last=-1;
  private birds=4;
  private horn=11;
  private latched=false;
  private mode='';
  constructor(ctx:AudioContext,master:GainNode,noise:AudioBuffer,random=Math.random){
    this.ctx=ctx;this.random=random;this.noise=noise;
    this.out=ctx.createGain();this.out.gain.value=.72;this.out.connect(master);
    this.surf=this.loop(640,1.1);
    this.taxis=this.loop(360,.72);
    this.wheels=this.loop(980,.64);
    this.turbine=this.loop(106,.43,'sine');
    this.rails=RAIL_LINES.map(()=>this.loop(380,.66));
    this.wind=this.loop(220,.83);
    this.rocket=this.loop(59,1.9);
    this.motors=[93,101,201].map(hz=>this.loop(hz,.82,'triangle'));
  }
  pause(paused:boolean){approach(this.out.gain,paused?.12:.72,this.ctx.currentTime,.12);}
  private loop(freq:number,q:number,wave?:OscillatorType){
    const c=this.ctx, gain=c.createGain(),pan=c.createStereoPanner();
    gain.gain.value=0;
    gain.connect(pan);pan.connect(this.out);
    if(wave){
      const o=c.createOscillator();
      o.type=wave;o.frequency.value=freq;o.connect(gain);o.start();
      return {gain,pan,pitch:o.frequency};
    }
    const source=c.createBufferSource(),filter=c.createBiquadFilter();
    source.buffer=this.noise;source.loop=true;source.playbackRate.value=.71+.52*this.random();
    filter.type='bandpass';filter.Q.value=q;filter.frequency.value=freq;
    source.connect(filter);filter.connect(gain);source.start(0,this.random()*2.4);
    return {gain,pan,pitch:filter.frequency};
  }
  private set(bus:Bus,volume:number,pitch:number,pan=0){
    const now=this.ctx.currentTime;
    approach(bus.gain.gain,clamp(volume,0,.55),now);
    approach(bus.pan.pan,clamp(pan,-1,1),now,.049);
    approach(bus.pitch,pitch,now,.052);
  }
  private note(freq:number,end:number,duration:number,volume:number,pan=0,delay=0,type:OscillatorType|'noise'='sine',attack=.009,hold=0){
    const ctx=this.ctx,start=ctx.currentTime+delay;
    const gain=ctx.createGain(),stereo=ctx.createStereoPanner();
    stereo.pan.value=clamp(pan,-1,1);
    gain.gain.setValueAtTime(.00001,start);
    gain.gain.linearRampToValueAtTime(volume,start+attack);
    if(hold>0)gain.gain.setValueAtTime(volume,start+attack+hold);
    gain.gain.exponentialRampToValueAtTime(.00001,start+duration);
    gain.connect(stereo);stereo.connect(this.out);
    let voice:OscillatorNode|AudioBufferSourceNode,filter:BiquadFilterNode|undefined;
    if(type==='noise'){
      const n=ctx.createBufferSource();n.buffer=this.noise;
      filter=ctx.createBiquadFilter();filter.type='bandpass';filter.frequency.value=freq;
      filter.Q.value=.86;filter.frequency.exponentialRampToValueAtTime(end,start+duration);
      n.connect(filter);filter.connect(gain);n.start(start,this.random()*1.3);voice=n;
    }else{
      const osc=ctx.createOscillator();osc.type=type;osc.frequency.value=freq;
      osc.frequency.exponentialRampToValueAtTime(end,start+duration);
      osc.connect(gain);osc.start(start);voice=osc;
    }
    voice.stop(start+duration+.015);
    voice.onended=()=>{voice.disconnect();filter?.disconnect();gain.disconnect();stereo.disconnect();};
  }
  /** Echo Pavilion has four pipe ranks. The two side pads pan toward
   * their arrow. A correct reply adds a low stop under Lyra's pitch. */
  organ(pad:number,reply:boolean){
    const f=[293.66,369.99,440,587.33][pad];
    if(!f)return;
    const pan=pad===0?-.54:pad===2?.54:0;
    this.note(f*4,f*2,.095,.025,pan,0,'noise');
    this.note(f*.994,f,.86,.068,pan,.008,'sine',.043,.165);
    this.note(2*f,2*f,.73,.022,pan,.015,'sine',.034,.122);
    this.note(3*f,3*f,.54,.009,pan,.021,'sine',.052,.092);
    this.note(f,f*1.001,1.08,.019,-pan*.51,.106,'sine',.105);
    if(reply)this.note(.5*f,.5*f,1.04,.041,pan*.48,0,'sine',.072,.127);
  }
  terrace(step:number,center:boolean){
    const f=[293.66,369.99,440,587.33][step-1];
    if(!f)return;
    this.note(f,f,.6,.065,0,.025,'sine',.012);
    this.note(f*2,f*2,.28,.029,.14,.025,'sine');
    if(center){
      this.note(f*3,f*3,.98,.034,-.18,.11,'sine',.016);
      this.note(f*4,f*4,1.15,.018,.18,.168,'sine',.016);
    }
  }
  cue(kind:Cue){
    switch(kind){
      case 'robot':
        this.note(478,781,.12,.045,-.15);this.note(909,667,.19,.037,.19,.09);break;
      case 'route':
        this.note(156,217,.32,.049);this.note(523,523,.38,.052,0,.074);break;
      case 'link':
      case 'lift':
        this.note(356,712,.43,.042);this.note(812,1223,.24,.026,.13,.1);
        this.note(1560,230,.23,.108,0,0,'noise');break;
      case 'checkpoint':
        this.note(784,791,.27,.047);this.note(1174,1150,.23,.02,0,.05);break;
      case 'arrival':
      case 'complete':
        [293.66,440,587.33,739.99,880].forEach((f,i)=>{
          this.note(f,f,.89,.058,i*.14-.28,i*.096,'sine',.03);
          this.note(f*.5,f*.5,1.06,.027,.28-i*.14,i*.096,'triangle',.027);
        });break;
      case 'jump':
        this.note(830,1840,.34,.106,0,0,'noise',.037);break;
      case 'land':
        this.note(112,40,.4,.12);this.note(683,145,.36,.28,0,.01,'noise');break;
    }
  }
  private foot(side:'left'|'right',speed:number,storm:number,onBridge:boolean){
    const pan=side==='left'?-.21:.21;
    const force=clamp(.58+speed*.109,.6,1.08);
    const pitch=.93+this.random()*.14;
    this.note((onBridge?155:101)*pitch,52,.19,.066*force,pan);
    this.note(395*pitch,137,.19,.234*force,pan,.003,'noise');
    this.note(1720*pitch,1040,.132,.083*force,pan,.029,'noise');
    if(onBridge)this.note(253*pitch,210,.29,.026,pan,.028,'triangle');
    if(storm>.07)this.note(2960*pitch,831,.27,.133*storm,pan,.04,'noise',.026);
  }
  sample(f:ListeningFrame){
    if(this.ctx.state!=='running')return;
    const {time,storm,camera,mode,player}=f;
    if(mode==='walk'){
      const event=this.contact.tick(time,f.phase,f.speed,f.grounded);
      if(event==='jump'||event==='land')this.cue(event);
      if(event==='left'||event==='right')this.foot(event,f.speed,storm,player.z< -10&&player.z> -50);
    }
    if(f.transmitting&&!this.latched)this.cue('lift');
    this.latched=f.transmitting;
    if(this.mode!==mode){if(this.mode)this.cue('route');this.mode=mode;}
    // Continuous emitters only need control-rate updates. AudioParams provide
    // the ramps between poses while the listener passes a source.
    if(time-this.last<1/24)return;
    this.last=time;
    this.right.set(1,0,0).applyQuaternion(camera.quaternion);
    const pos=camera.position;
    const air=mode==='drone',ride=mode==='train';
    const shore=clamp(1-Math.hypot(Math.max(0,Math.abs(pos.z+30)-20),pos.y*.62)/24,0,1);
    const swell=(.71+.22*Math.sin(time*1.12)+.08*Math.sin(time*2.71));
    this.set(this.surf,.16*shore*swell,590+246*swell,Math.sin(time*.8)*.64);
    let boat=0,boatPan=0;
    for(let i=0;i<2;i++){
      taxiPosition(i,time,this.sourcePosition,this.heading);
      this.sourcePosition.sub(pos);
      const s=spatialMix(this.sourcePosition,this.right,this.heading,5.1,13);
      if(s.level>boat){boat=s.level;boatPan=s.pan;}
    }
    this.set(this.taxis,boat*.19,516+175*swell,boatPan);
    for(let i=0;i<RAIL_LINES.length;i++){
      const l=RAIL_LINES[i];
      sampleRail(l,f.railTime*l.speed+l.offset-9.8,this.sourcePosition,this.heading);
      this.sourcePosition.sub(pos);
      const s=spatialMix(this.sourcePosition,this.right,this.heading,l.speed,17);
      this.set(this.rails[i],(.135+.058*Number(ride))*s.level,1270*s.doppler,s.pan*.86);
    }
    let road=0,pan=0,pitch=83;
    for(const v of f.traffic){
      this.heading.set(v.direction,0,0);this.sourcePosition.set(v.x,1,v.lane).sub(pos);
      const s=spatialMix(this.sourcePosition,this.right,this.heading,v.velocity??0,v.kind==='semi'?16:11);
      const intensity=s.level*clamp((v.velocity??0)*.2,.08,1.35);
      if(intensity>road){road=intensity;pan=s.pan;pitch=(v.kind==='semi'?68:123)*s.doppler;}
    }
    if(f.cityTraffic)for(const v of f.cityTraffic){
      if(Math.abs(v.x-pos.x)>70||Math.abs(v.z-pos.z)>70)continue;
      this.heading.set(Math.cos(v.angle),0,Math.sin(v.angle));
      this.sourcePosition.set(v.x,1,v.z).sub(pos);
      const s=spatialMix(this.sourcePosition,this.right,this.heading,v.velocity,11);
      const intensity=s.level*clamp(v.velocity*.18,.08,1.35);
      if(intensity>road){road=intensity;pan=s.pan;pitch=123*s.doppler;}
    }
    const cab=mode==='cab',car=mode==='drive';
    const speed=clamp(f.thrust,0,1);
    if(car){
      road=Math.max(road*.31,speed);pan*=.16;
    }
    // Road noise swells with the rolling speed, including during a requested stop.
    this.set(this.wheels,road*(.17+storm*.07)+(f.scrub??0)*.23,car?450+780*speed+920*(f.scrub??0):cab?500+352*f.thrust:845,pan);
    this.set(this.turbine,car?.006+.047*speed:cab?.009+.036*f.thrust:road*.034,car?59+317*speed:cab?65+119*f.thrust:pitch*(1+.24*road),cab||car?0:pan);
    this.set(this.wind,(.014+storm*.057+(ride?.12:car?speed*speed*.165:air?.085+f.thrust*.08:0)),187+storm*133+f.thrust*90);
    const power=clamp(f.thrust,0,1);
    [93,101,201].forEach((hz,i)=>this.set(this.motors[i],air?(.019+.009*power)/(1+i*.47):car?.009*speed/(1+i*.84):0,
      (car?127*(i+1)*(1+speed*3.31):hz*(1+power*.79))+Math.sin(time*6+i)*1.68,(i-1)*.43));
    const launch=launchPose(time);
    const distance=Math.hypot(pos.x-LAUNCH_SITE.x,pos.z-LAUNCH_SITE.z,pos.y-launch.height);
    this.set(this.rocket,.35*launch.flame/(1+(distance/185)**2),83+15*swell);
    if(time>this.birds){
      this.birds=time+6+this.random()*12;
      if(storm<.23&&mode==='walk'){
        const p=this.random()*1.6-.8;
        const root=1870+524*this.random();
        this.note(root,root*1.38,.148,.016,p,0,'sine',.03);
        this.note(root*1.18,root*.89,.249,.012,p,.19,'sine',.03);
        this.note(root,root*1.16,.17,.009,p,.42,'sine',.04);
      }
    }
    if(time>this.horn){
      this.horn=time+34+this.random()*32;
      const p=this.random()*1.2-.6;
      this.note(196,195,1.35,.026*shore+.001,p,0,'triangle',.14);
      this.note(294,292,1.43,.017*shore+.001,p,.01,'triangle',.18);
    }
  }
}
