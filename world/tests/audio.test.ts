import test from 'node:test';
import assert from 'node:assert/strict';
import {Soundscape} from '../src/soundscape.ts';
import {Ambience,renderThunder,thunderInterval} from '../src/audio.ts';

class Param{
  value=0;values:number[]=[];
  setTargetAtTime(value:number){this.value=value;this.values.push(value);}
  setValueAtTime(value:number){this.value=value;}
  linearRampToValueAtTime(value:number){this.values.push(value);}
  exponentialRampToValueAtTime(value:number){this.values.push(value);}
}
class ContextDouble{
  state='suspended';sampleRate=1000;currentTime=0;destination={};sources:Array<any>=[];gains:Array<any>=[];mediaCount=0;
  createGain(){const node={gain:new Param(),connect(){},disconnect(){}};this.gains.push(node);return node;}
  createDynamicsCompressor(){return {threshold:new Param(),knee:new Param(),ratio:new Param(),attack:new Param(),release:new Param(),connect(){}};}
  createBiquadFilter(){return {type:'',Q:new Param(),frequency:new Param(),connect(){},disconnect(){}};}
  createBuffer(channels:number,length:number){const data=Array.from({length:channels},()=>new Float32Array(length));return {getChannelData:(index:number)=>data[index]};}
  createBufferSource(){const node={buffer:null,loop:false,playbackRate:new Param(),startCount:0,stopCount:0,onended:null,connect(){},disconnect(){},start(){this.startCount++;},stop(){this.stopCount++;}};this.sources.push(node);return node;}
  createMediaElementSource(){this.mediaCount++;return {connect(){}};}
  async resume(){this.state='running';}
  async suspend(){this.state='suspended';}
}
test('distant thunder is bounded and fades to silence; event spacing stays occasional',()=>{
  let seed=7;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const data=renderThunder(8000,random);let power=0,peak=0;
  for(const value of data){assert.ok(Number.isFinite(value));power+=value*value;peak=Math.max(peak,Math.abs(value));}
  assert.equal(data.length,64000);assert.ok(peak<.65&&peak>.05);assert.ok(Math.sqrt(power/data.length)>.005);
  assert.equal(data[0],0);assert.equal(data.at(-1),0);
  assert.equal(thunderInterval(()=>0),22);assert.equal(thunderInterval(()=>1),50);
});
test('music and rain share one context but their controls remain independent',async()=>{
  const context=new ContextDouble();let created=0;
  const audio=new Ambience(()=>{created++;return context as unknown as AudioContext;},()=>.5);
  audio.setStorm(1);for(let i=0;i<400;i++)audio.update(.1);assert.equal(created,0);
  const element={volume:1} as HTMLAudioElement;await audio.prepareMusic(element);await audio.prepareMusic(element);
  assert.equal(created,1);assert.equal(context.mediaCount,1);assert.equal(audio.enabled,false);
  audio.setMusicLevel(.48);assert.equal(context.gains[1].gain.value,.48);
  assert.equal(context.gains[0].gain.value,0,'music must not turn environment sound on');
  await audio.toggle();assert.equal(context.gains[0].gain.value,.8);assert.equal(context.gains[3].gain.value,.075);
  await audio.toggle();assert.equal(context.gains[0].gain.value,0);assert.equal(context.gains[1].gain.value,.48);
});
test('thunder only occurs in an audible storm, ducks music, and stops on mute',async()=>{
  const context=new ContextDouble(),audio=new Ambience(()=>context as unknown as AudioContext,()=>.5);
  await audio.toggle();audio.setMusicLevel(.48);
  for(let i=0;i<500;i++)audio.update(.1);assert.equal(context.sources.length,2,'daylight must not produce thunder');
  audio.setStorm(1);for(let i=0;i<170;i++)audio.update(.1);
  assert.equal(context.sources.length,3);assert.equal(context.gains[1].gain.value,.48*.76);
  const thunder=context.sources[2];await audio.toggle();assert.equal(thunder.stopCount,1);
  for(let i=0;i<500;i++)audio.update(.1);assert.equal(context.sources.length,3);
});
test('a late suspended-context completion cannot strand newly enabled sound',async()=>{
  class SlowContext extends ContextDouble{
    finishSuspend:(()=>void)|undefined;
    suspend(){return new Promise<void>(resolve=>{this.finishSuspend=()=>{this.state='suspended';resolve();};});}
  }
  const context=new SlowContext(),audio=new Ambience(()=>context as unknown as AudioContext,()=>.5);
  await audio.toggle();audio.suspend();audio.resume();context.finishSuspend!();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(context.state,'running');
});

test('Lyra plays four distinct pitches and the visitor answers with the same spatial cue plus a bass pipe',()=>{
  class StageAudio extends ContextDouble{
    tones:Param[]=[];
    pans:Param[]=[];
    createStereoPanner(){
      const pan=new Param();this.pans.push(pan);
      return {pan,connect(){},disconnect(){}};
    }
    createOscillator(){
      const frequency=new Param();this.tones.push(frequency);
      return {frequency,connect(){},disconnect(){},start(){},stop(){}};
    }
  }
  const c=new StageAudio();
  const score=new Soundscape(c as unknown as AudioContext,c.createGain() as unknown as GainNode,{} as AudioBuffer);
  for(const [i,pan] of [-.54,0,.54,0].entries()){
    const f=[293.66,369.99,440,587.33][i];
    c.tones.length=c.pans.length=0;
    score.organ(i,false);
    assert.equal(c.pans[1].value,pan);
    assert.equal(c.tones[0].values[0],f);
    const count=c.tones.length;
    score.organ(i,true);
    assert.equal(c.tones.length,2*count+1);
    assert.equal(c.tones[count].values[0],f);
    assert.equal(c.tones.at(-1)!.values[0],f*.5);
    assert.equal(c.sources.at(-1).stopCount,1);
  }
});
