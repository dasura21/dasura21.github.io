// Original synthesized ambience. No downloaded recordings or runtime services.
export class Ambience {
  private context: AudioContext | null=null;
  private master: GainNode | null=null;
  private rain: GainNode | null=null;
  enabled=false;
  async toggle(){
    if(!this.context){
      this.context=new AudioContext();const ctx=this.context;
      this.master=ctx.createGain();this.master.gain.value=0;this.master.connect(ctx.destination);
      const buffer=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate),data=buffer.getChannelData(0);
      let last=0;
      for(let i=0;i<data.length;i++){last=(last+Math.random()*.02-.01)/1.015;data[i]=last*4;}
      const source=ctx.createBufferSource();source.buffer=buffer;source.loop=true;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=650;
      source.connect(filter);filter.connect(this.master);source.start();
      const rainSource=ctx.createBufferSource(),rainBuffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
      const rd=rainBuffer.getChannelData(0);for(let i=0;i<rd.length;i++)rd[i]=Math.random()*2-1;
      rainSource.buffer=rainBuffer;rainSource.loop=true;this.rain=ctx.createGain();this.rain.gain.value=0;
      const high=ctx.createBiquadFilter();high.type='highpass';high.frequency.value=900;
      rainSource.connect(high);high.connect(this.rain);this.rain.connect(this.master);rainSource.start();
    }
    this.enabled=!this.enabled;
    await this.context.resume();
    this.master!.gain.setTargetAtTime(this.enabled?.28:0,this.context.currentTime,.15);
    return this.enabled;
  }
  setStorm(value:number){if(this.context&&this.rain)this.rain.gain.setTargetAtTime(value*.17,this.context.currentTime,.15);}
  suspend(){void this.context?.suspend();}
  resume(){if(this.enabled)void this.context?.resume();}
}
