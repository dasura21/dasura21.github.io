import {Soundscape,type ListeningFrame,type Cue} from './soundscape.ts';

/** Small distant-rumble waveform, generated once; no recordings or timers. */
export function renderThunder(sampleRate:number,random:()=>number=Math.random){
  const data=new Float32Array(Math.round(sampleRate*8));let brown=0;
  for(let i=0;i<data.length;i++){
    const t=i/sampleRate;
    brown=(brown+(random()*2-1)*.035)/1.006;
    const envelope=Math.min(1,t/.18)*Math.exp(-t*.52)*(1+.28*Math.sin(t*5.1)+.18*Math.sin(t*9.7));
    data[i]=Math.tanh((brown*3+Math.sin(t*2*Math.PI*(37-1.2*t))*.10)*envelope)*.65;
  }
  const fade=Math.round(sampleRate*.1);
  for(let i=0;i<fade;i++)data[data.length-1-i]*=i/fade;
  data[0]=0;data[data.length-1]=0;
  return data;
}
export const thunderInterval=(random:()=>number=Math.random)=>22+random()*28;

/** One shared mixer: independent music/environment buses, gentle peak limiting. */
export class Ambience {
  private context:AudioContext|null=null;
  private environment:GainNode|null=null;
  private rain:GainNode|null=null;
  private music:GainNode|null=null;
  private musicSource:MediaElementAudioSourceNode|null=null;
  private thunder:AudioBuffer|null=null;
  private rumble:AudioBufferSourceNode|null=null;
  private score?:Soundscape;
  private field?:AudioBuffer;
  private storm=0;
  private musicLevel=0;
  private allowed=true;
  private untilThunder=12;
  private duckSeconds=0;
  private revision=0;
  private makeContext:()=>AudioContext;
  private random:()=>number;
  enabled=false;
  constructor(makeContext:()=>AudioContext=()=>new AudioContext(),random:()=>number=Math.random){this.makeContext=makeContext;this.random=random;}
  private initialize(){
    if(this.context)return;
    const ctx=this.makeContext();this.context=ctx;
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-12;limiter.knee.value=12;limiter.ratio.value=6;limiter.attack.value=.008;limiter.release.value=.3;
    limiter.connect(ctx.destination);
    this.environment=ctx.createGain();this.environment.gain.value=0;this.environment.connect(limiter);
    this.music=ctx.createGain();this.music.gain.value=0;this.music.connect(limiter);
    const city=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate),data=city.getChannelData(0);let last=0;
    for(let i=0;i<data.length;i++){last=(last+(this.random()*2-1)*.02)/1.018;data[i]=last;}
    const citySource=ctx.createBufferSource(),cityFilter=ctx.createBiquadFilter(),cityGain=ctx.createGain();
    citySource.buffer=city;citySource.loop=true;cityFilter.type='lowpass';cityFilter.frequency.value=480;cityGain.gain.value=.47;
    citySource.connect(cityFilter);cityFilter.connect(cityGain);cityGain.connect(this.environment);citySource.start();
    const rainBuffer=ctx.createBuffer(2,ctx.sampleRate*4,ctx.sampleRate);
    for(let ch=0;ch<2;ch++){const channel=rainBuffer.getChannelData(ch);for(let i=0;i<channel.length;i++)channel[i]=this.random()*2-1;}
    const rainSource=ctx.createBufferSource(),high=ctx.createBiquadFilter(),low=ctx.createBiquadFilter();
    this.field=rainBuffer;rainSource.buffer=rainBuffer;rainSource.loop=true;high.type='highpass';high.frequency.value=650;low.type='lowpass';low.frequency.value=5200;
    this.rain=ctx.createGain();this.rain.gain.value=0;
    rainSource.connect(high);high.connect(low);low.connect(this.rain);this.rain.connect(this.environment);rainSource.start();
    const samples=renderThunder(ctx.sampleRate,this.random);this.thunder=ctx.createBuffer(1,samples.length,ctx.sampleRate);this.thunder.getChannelData(0).set(samples);
    this.untilThunder=12+this.random()*8;this.mix();
  }
  private mix(){
    if(!this.context)return;const time=this.context.currentTime;
    this.environment!.gain.setTargetAtTime(this.enabled&&this.allowed ? .8 : 0,time,.18);
    this.rain!.gain.setTargetAtTime(this.storm*(this.musicLevel>0 ? .075 : .11),time,.3);
    this.music!.gain.setTargetAtTime(this.allowed ? this.musicLevel*(this.duckSeconds>0 ? .76 : 1) : 0,time,.2);
  }
  /** Called only from MUSIC's click gesture; music stays independent of ambience. */
  prepareMusic(element:HTMLAudioElement){
    this.initialize();
    if(!this.musicSource){this.musicSource=this.context!.createMediaElementSource(element);this.musicSource.connect(this.music!);element.volume=1;}
    return this.context!.resume();
  }
  setMusicLevel(level:number){this.musicLevel=Math.min(.6,Math.max(0,level));this.mix();}
  async toggle(){
    this.initialize();this.enabled=!this.enabled;const revision=++this.revision;
    if(!this.enabled){this.rumble?.stop();this.rumble=null;}this.mix();
    if(this.enabled)try{await this.context!.resume();}catch(error){if(revision===this.revision){this.enabled=false;this.mix();}throw error;}
    this.mix();return this.enabled;
  }
  setStorm(value:number){const next=Math.max(0,Math.min(1,Number.isFinite(value)?value:0));if(Math.abs(next-this.storm)<.002&&next!==0&&next!==1)return;if(next===this.storm)return;this.storm=next;if(this.storm<.2){this.rumble?.stop();this.rumble=null;this.duckSeconds=0;}this.mix();}
  get lightning(){
    // One low-contrast illumination pulse before the delayed thunder.
    return this.storm>.7&&this.allowed&&this.enabled?Math.exp(-(((this.untilThunder-1.8)/.137)**2)):0;
  }
  listen(frame:ListeningFrame){
    if(!this.enabled||!this.allowed||!this.context||this.context.state!=='running'||!this.field)return;
    if(!this.score)this.score=new Soundscape(this.context,this.environment!,this.field,this.random);
    this.score.sample(frame);
  }
  setPaused(value:boolean){this.score?.pause(value);}
  organ(pad:number,reply:boolean){
    if(this.allowed&&this.enabled)this.score?.organ(pad,reply);
  }
  terrace(step:number,center:boolean){
    if(this.allowed&&this.enabled)this.score?.terrace(step,center);
  }
  cue(event:Cue){
    if(this.allowed&&this.enabled)this.score?.cue(event);
  }
  update(dt:number){
    if(!this.context||!this.allowed||!this.enabled||this.storm<.65||this.context.state!=='running')return;
    const step=Math.min(.1,Math.max(0,dt));
    if(this.duckSeconds>0){this.duckSeconds=Math.max(0,this.duckSeconds-step);if(this.duckSeconds===0)this.mix();}
    this.untilThunder-=step;if(this.untilThunder>0)return;
    this.untilThunder=thunderInterval(this.random);
    const source=this.context.createBufferSource(),filter=this.context.createBiquadFilter(),gain=this.context.createGain();
    source.buffer=this.thunder;source.playbackRate.value=.9+this.random()*.2;filter.type='lowpass';filter.frequency.value=220;
    const time=this.context.currentTime;gain.gain.setValueAtTime(0,time);gain.gain.linearRampToValueAtTime(.32*this.storm,time+.2);gain.gain.exponentialRampToValueAtTime(.0001,time+9);
    source.connect(filter);filter.connect(gain);gain.connect(this.environment!);source.start();this.rumble=source;
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();if(this.rumble===source)this.rumble=null;};
    this.duckSeconds=6;this.mix();
  }
  suspend(){this.allowed=false;this.rumble?.stop();this.rumble=null;this.duckSeconds=0;this.mix();void this.context?.suspend().then(()=>{if(this.allowed&&(this.enabled||this.musicLevel>0))void this.context?.resume().catch(()=>{});}).catch(()=>{});}
  resume(){this.allowed=true;this.mix();if(this.enabled||this.musicLevel>0)void this.context?.resume().catch(()=>{});}
}
