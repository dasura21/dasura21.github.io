// Licensed cyberpunk game tracks, shuffled without repeats per cycle.
import {MUSIC_CLIPS,INSTRUMENTAL_SEGMENTS} from './music-playlist.ts';
export const MUSIC_SEGMENTS = INSTRUMENTAL_SEGMENTS;

export class StormMusic {
  private audio:HTMLAudioElement|null=null;
  private storm=0;
  private allowed=true;
  private disposed=false;
  private revision=0;
  private bag:number[]=[];
  private current=-1;
  private segments=MUSIC_SEGMENTS;
  selectSoundtrack(game:boolean){
    this.segments=game?MUSIC_CLIPS.map(clip=>clip.src):MUSIC_SEGMENTS;
    this.bag=[];this.current=-1;
    if(this.audio){this.next();this.update();}
  }
  private makeAudio:()=>HTMLAudioElement;
  private random:()=>number;
  private onError:()=>void;
  private level:((value:number)=>void)|undefined;
  enabled=false;
  constructor(
    makeAudio:()=>HTMLAudioElement=()=>new Audio(),
    random:()=>number=Math.random,
    onError:()=>void=()=>{},
    level?:(value:number)=>void,
  ){this.makeAudio=makeAudio;this.random=random;this.onError=onError;this.level=level;}
  private setLevel(value:number){if(this.level)this.level(value);else if(this.audio)this.audio.volume=value;}
  private wanted(){return this.enabled&&this.allowed&&this.storm>.01&&!this.disposed;}
  private next(){
    if(!this.bag.length){
      this.bag=this.segments.map((_,i)=>i);
      for(let i=this.bag.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[this.bag[i],this.bag[j]]=[this.bag[j],this.bag[i]];}
      // A fresh shuffled cycle must not repeat the clip that just finished.
      if(this.bag.at(-1)===this.current)[this.bag[0],this.bag[this.bag.length-1]]=[this.bag[this.bag.length-1],this.bag[0]];
    }
    this.current=this.bag.pop()!;
    this.audio!.src=this.segments[this.current];
  }
  private initialize(){
    if(this.audio||this.disposed)return;
    const audio=this.makeAudio();this.audio=audio;
    audio.preload='none';audio.loop=false;this.setLevel(0);
    audio.onended=()=>{if(this.wanted()){this.next();this.update();}};
    audio.onerror=()=>{
      if(!this.enabled||this.disposed)return;
      this.enabled=false;this.revision++;this.setLevel(0);audio.pause();this.onError();
    };
    this.next();
  }
  private async reconcile(){
    const revision=++this.revision,audio=this.audio;
    if(!audio)return;
    if(!this.wanted()){this.setLevel(0);audio.pause();return;}
    // Some browsers do not send ended while paused at the end of a clip.
    if(audio.ended)this.next();
    this.setLevel(this.storm*.48);
    try{await audio.play();}
    catch(error){
      // Our own pause/mood changes may cancel an earlier play request.
      if(revision!==this.revision||!this.wanted())return;
      this.enabled=false;this.setLevel(0);audio.pause();this.onError();throw error;
    }
    // A delayed play promise must not restore sound after mute/hide/dispose.
    if(!this.wanted()){this.setLevel(0);audio.pause();}
  }
  private update(){void this.reconcile().catch(()=>{});}
  async toggle(){
    if(this.disposed)return false;
    this.initialize();this.enabled=!this.enabled;
    await this.reconcile();return this.enabled;
  }
  setStorm(value:number){
    const next=Math.min(1,Math.max(0,Number.isFinite(value)?value:0));
    if(next===this.storm)return;
    this.storm=next;this.update();
  }
  setAllowed(allowed:boolean){if(this.allowed===allowed)return;this.allowed=allowed;this.update();}
  dispose(){
    this.disposed=true;this.enabled=false;this.allowed=false;this.revision++;this.setLevel(0);
    if(this.audio){this.audio.onended=null;this.audio.onerror=null;this.audio.pause();this.audio.removeAttribute('src');this.audio.load();this.audio=null;}
  }
}
