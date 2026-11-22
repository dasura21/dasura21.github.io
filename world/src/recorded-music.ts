/** User-supplied recording; streamed only after an explicit music request. */
export class StormMusic {
  enabled=false;
  private storm=0;
  private allowed=true;
  private audio:HTMLAudioElement|null=null;
  private revision=0;
  private readonly makeAudio: () => HTMLAudioElement;
  constructor(makeAudio: () => HTMLAudioElement = () => new Audio()) { this.makeAudio = makeAudio; }
  private async reconcile(){
    const version=++this.revision;
    if(!this.enabled||!this.allowed||this.storm<=.01){this.audio?.pause();return;}
    if(!this.audio){this.audio=this.makeAudio();this.audio.preload='none';this.audio.loop=true;this.audio.src='/2047/audio/2093-instrumental.mp3';}
    this.audio.volume=this.storm*.48;
    try{await this.audio.play();}
    catch(error){if(version===this.revision){this.enabled=false;throw error;}}
    if(!this.enabled||!this.allowed||this.storm<=.01)this.audio?.pause();
  }
  async toggle(){this.enabled=!this.enabled;await this.reconcile();return this.enabled;}
  setStorm(value:number){this.storm=Math.min(1,Math.max(0,Number.isFinite(value)?value:0));void this.reconcile().catch(()=>{});}
  setAllowed(value:boolean){this.allowed=value;void this.reconcile().catch(()=>{});}
  dispose(){this.enabled=false;this.allowed=false;this.revision++;this.audio?.pause();this.audio?.removeAttribute('src');this.audio?.load();this.audio=null;}
}
