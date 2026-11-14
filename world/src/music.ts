// Original sixteen-bar instrumental: no recordings, samples, or borrowed melodies.
const BPM = 144;
export const MUSIC_SECONDS = 16 * 4 * 60 / BPM;
export const MUSIC_SAMPLE_RATE = 24000;

/** Render once on first user request; playback needs only one looping source. */
export function renderStormMusic(sampleRate = MUSIC_SAMPLE_RATE) {
  const count = Math.round(MUSIC_SECONDS * sampleRate);
  const left = new Float32Array(count), right = new Float32Array(count);
  const beat = 60 / BPM;
  let seed = 2047;
  const noise = () => {seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;return seed / 2147483648 - 1;};
  const add = (start:number, duration:number, pan:number, voice:(t:number, u:number)=>number, echo=false) => {
    const first=Math.round(start*sampleRate), length=Math.round(duration*sampleRate);
    const l=Math.sqrt((1-pan)/2), r=Math.sqrt((1+pan)/2);
    for(let i=0;i<length;i++){
      const value=voice(i/sampleRate,i/length), at=(first+i)%count;
      left[at]+=value*l;right[at]+=value*r;
      if(echo){
        const delay=(at+Math.round(beat*.75*sampleRate))%count;
        left[delay]+=value*r*.24;right[delay]+=value*l*.24;
        const tail=(at+Math.round(beat*1.5*sampleRate))%count;
        left[tail]+=value*l*.1;right[tail]+=value*r*.1;
      }
    }
  };
  const hz=(midi:number)=>440*2**((midi-69)/12);
  const roots=[30,30,33,28,30,35,33,28];
  for(let bar=0;bar<16;bar++){
    const at=bar*4*beat, root=roots[bar%8], breakdown=bar===7||bar===15;
    // Widely spaced minor/ninth voicing, slow attack and a soft resonant shimmer.
    for(const [note,pan] of [[root+24,-.6],[root+31,.55],[root+39,-.2],[root+50,.3]]){
      const frequency=hz(note);
      add(at,beat*4,.7*pan,(t,u)=>{
        const envelope=Math.min(1,t/.22)*Math.sin(Math.PI*u)**1.3;
        return envelope*.034*(Math.sin(t*frequency*Math.PI*2)+.3*Math.sin(t*frequency*2.003*Math.PI*2)+.14*Math.sin(t*frequency*3.006*Math.PI*2))*(.8+.2*Math.sin(t*1.8));
      },true);
    }
    // Sub glides and clipped upper harmonics; leave room around the snare.
    for(const [step,length] of (breakdown?[[0,1.8]]:bar%2?[[0,.9],[1.25,.4],[2.75,.65],[3.5,.4]]:[[0,1.1],[1.5,.45],[2.75,.8]])){
      const frequency=hz(root);
      add(at+step*beat,length*beat,0,(t,u)=>{
        const phase=2*Math.PI*frequency*(t+.018*(1-Math.exp(-t*35)));
        return .25*Math.min(1,t/.009)*Math.exp(-u*2.4)*Math.tanh((Math.sin(phase)+.18*Math.sin(phase*2))*2.1);
      });
      add(at+step*beat,.21,0,t=>.19*Math.exp(-t*24)*Math.sin(2*Math.PI*(45*t+2.8*(1-Math.exp(-t*32)))));
    }
    add(at+2*beat,.18,.05,t=>{
      const envelope=Math.exp(-t*27), grain=noise();
      return envelope*(grain*.105+Math.sin(2*Math.PI*185*t)*.045);
    },true);
    for(let step=0;step<8;step++){
      if((bar+step)%5===3||(breakdown&&step>3))continue;
      add(at+step*beat*.5,.055,step%2?.35:-.35,t=>noise()*.027*Math.exp(-t*80));
    }
    if(bar%2===1)for(let step=0;step<3;step++)add(at+(3.5+step/6)*beat,.04,.5,t=>noise()*.022*Math.exp(-t*100));
    // Industrial chord hits and filtered noise give the second half a denser lift.
    if(bar%4===0||bar>=8&&!breakdown){
      const frequency=hz(root+24);
      add(at+(bar%2?1:0)*beat,beat*1.9,bar%2?.22:-.22,(t,u)=>{
        const phase=t*frequency*Math.PI*2;
        const brass=Math.sin(phase)+.42*Math.sin(phase*2.002)+.20*Math.sin(phase*3.007)+.09*Math.sin(phase*5);
        return .07*Math.min(1,t/.025)*Math.exp(-u*3.8)*Math.tanh(brass*1.5);
      },true);
    }
    if(breakdown)add(at+2*beat,2*beat,0,(t,u)=>noise()*.018*Math.sin(Math.PI*u)**2,true);
    // An original sparse signal motif, echoed across the stereo field.
    for(const [step,note] of [[.75,root+50],[3.25,root+(bar%2?46:43)]]){
      const frequency=hz(note);
      add(at+step*beat,beat*.65,bar%2?-.55:.55,(t,u)=>Math.sin(2*Math.PI*frequency*t)*.055*Math.min(1,t/.008)*Math.exp(-u*5),true);
    }
  }
  // Remove DC and reserve headroom; cross-loop echoes already wrap into the buffer.
  let meanL=0,meanR=0;for(let i=0;i<count;i++){meanL+=left[i];meanR+=right[i];}
  meanL/=count;meanR/=count;
  for(let i=0;i<count;i++){left[i]=Math.tanh((left[i]-meanL)*1.1)*.75;right[i]=Math.tanh((right[i]-meanR)*1.1)*.75;}
  // Tiny seam fade prevents clicks without masking the rhythm.
  const seam=Math.round(sampleRate*.004);
  for(let i=0;i<seam;i++){const gain=i/seam;left[i]*=gain;right[i]*=gain;left[count-1-i]*=gain;right[count-1-i]*=gain;}
  return {left,right,sampleRate};
}

export class StormMusic {
  private context:AudioContext|null=null;
  private master:GainNode|null=null;
  private source:AudioBufferSourceNode|null=null;
  private storm=0;
  private allowed=true;
  private pending:Promise<void>|null=null;
  private suspendTimer:ReturnType<typeof setTimeout>|undefined;
  enabled=false;
  private makeContext:()=>AudioContext;
  constructor(makeContext:()=>AudioContext=()=>new AudioContext()){this.makeContext=makeContext;}
  private initialize(){
    if(this.context)return;
    const context=this.makeContext(), samples=renderStormMusic();
    this.context=context;this.master=context.createGain();this.master.gain.value=0;this.master.connect(context.destination);
    const buffer=context.createBuffer(2,samples.left.length,samples.sampleRate);
    buffer.getChannelData(0).set(samples.left);buffer.getChannelData(1).set(samples.right);
    this.source=context.createBufferSource();this.source.buffer=buffer;this.source.loop=true;this.source.connect(this.master);this.source.start();
  }
  private wake(){
    const context=this.context!;
    if(context.state==='running')return Promise.resolve();
    if(!this.pending)this.pending=context.resume().finally(()=>{this.pending=null;});
    return this.pending;
  }
  private reconcile(){
    if(!this.context||!this.master)return;
    clearTimeout(this.suspendTimer);
    const audible=this.enabled&&this.allowed&&this.storm>.01;
    this.master.gain.setTargetAtTime(audible?this.storm*.48:0,this.context.currentTime,.045);
    if(audible){void this.wake().then(()=>{if(!this.enabled||!this.allowed||this.storm<=.01)this.reconcile();}).catch(()=>{});}
    else this.suspendTimer=setTimeout(()=>{
      if(!this.enabled||!this.allowed||this.storm<=.01)void this.context?.suspend().then(()=>{
        // A mode/visibility change may re-enable sound before suspend completes.
        if(this.enabled&&this.allowed&&this.storm>.01)this.reconcile();
      }).catch(()=>{});
    },220);
  }
  async toggle(){
    this.initialize();this.enabled=!this.enabled;
    const turningOn=this.enabled;
    this.reconcile();
    if(turningOn){
      try{await this.wake();}
      catch(error){this.enabled=false;this.reconcile();throw error;}
      this.reconcile();
    }
    return this.enabled;
  }
  setStorm(value:number){
    const next=Math.min(1,Math.max(0,Number.isFinite(value)?value:0));
    if(Math.abs(next-this.storm)<.01&&next!==0&&next!==1)return;
    if(next===this.storm)return;
    this.storm=next;this.reconcile();
  }
  setAllowed(allowed:boolean){if(this.allowed===allowed)return;this.allowed=allowed;this.reconcile();}
  dispose(){clearTimeout(this.suspendTimer);this.enabled=false;this.allowed=false;this.source?.stop();this.source?.disconnect();this.master?.disconnect();void this.context?.close();this.context=null;this.master=null;this.source=null;}
}
