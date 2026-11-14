import test from 'node:test';
import assert from 'node:assert/strict';
import {MUSIC_SECONDS,MUSIC_SAMPLE_RATE,renderStormMusic,StormMusic} from '../src/music.ts';

test('original music is a deterministic bounded stereo phrase with a quiet loop seam',()=>{
  const start=performance.now();const music=renderStormMusic();
  assert.equal(music.left.length,Math.round(MUSIC_SECONDS*MUSIC_SAMPLE_RATE));
  assert.ok(MUSIC_SECONDS>26&&MUSIC_SECONDS<28);
  let peak=0,power=0,difference=0;
  for(let i=0;i<music.left.length;i++){
    const l=music.left[i],r=music.right[i];assert.ok(Number.isFinite(l+r));
    peak=Math.max(peak,Math.abs(l),Math.abs(r));power+=l*l+r*r;difference+=Math.abs(l-r);
  }
  assert.ok(peak>.15&&peak<.75,`headroom: ${peak}`);
  assert.ok(Math.sqrt(power/music.left.length/2)>.02,'phrase should not be silence');
  assert.ok(difference/music.left.length>.002,'stereo ambience should have width');
  assert.ok(music.left[0]===0);assert.ok(music.left.at(-1)===0);
  assert.deepEqual(renderStormMusic(1000),renderStormMusic(1000),'fixed seed makes repeat builds reproducible');
  console.log(`Music generation ${(performance.now()-start).toFixed(0)} ms; ${(music.left.byteLength*2/1024/1024).toFixed(2)} MiB`);
});

class ContextDouble{
  state='suspended';currentTime=0;destination={};resumeCount=0;suspendCount=0;sourceCount=0;startCount=0;stopCount=0;values:number[]=[];
  resolveResume:(()=>void)|undefined;rejectResume:((error:Error)=>void)|undefined;
  gain={value:0,setTargetAtTime:(value:number)=>this.values.push(value)};
  createGain(){return{gain:this.gain,connect(){},disconnect(){}};}
  createBuffer(channels:number,length:number){const data=Array.from({length:channels},()=>new Float32Array(length));return{getChannelData:(i:number)=>data[i]};}
  createBufferSource(){this.sourceCount++;return{buffer:null,loop:false,connect(){},disconnect(){},start:()=>this.startCount++,stop:()=>this.stopCount++};}
  resume(){this.resumeCount++;return new Promise<void>((resolve,reject)=>{this.resolveResume=()=>{this.state='running';resolve();};this.rejectResume=reject;});}
  suspend(){this.suspendCount++;this.state='suspended';return Promise.resolve();}
  close(){this.state='closed';return Promise.resolve();}
}
const pause=()=>new Promise(resolve=>setTimeout(resolve,250));
test('music is opt-in, uses one source, and pending resume respects mute/visibility/mood',async()=>{
  const context=new ContextDouble();let created=0;
  const music=new StormMusic(()=>{created++;return context as unknown as AudioContext;});
  music.setStorm(1);music.setAllowed(false);assert.equal(created,0,'world setup must not create audio before user request');
  music.setAllowed(true);const enabling=music.toggle();assert.equal(created,1);assert.equal(context.resumeCount,1);
  await music.toggle();assert.equal(music.enabled,false);context.resolveResume!();await enabling;await pause();
  assert.equal(context.state,'suspended');assert.equal(context.values.at(-1),0,'late resume must not unmute');
  const again=music.toggle();context.resolveResume!();await again;assert.equal(context.sourceCount,1);assert.equal(context.startCount,1);
  assert.equal(context.values.at(-1),.48);
  music.setAllowed(false);await pause();assert.equal(context.state,'suspended');assert.equal(music.enabled,true,'hidden tab should preserve intent');
  music.setAllowed(true);context.resolveResume!();await new Promise(resolve=>setImmediate(resolve));assert.equal(context.values.at(-1),.48);
  music.setStorm(0);await pause();assert.equal(context.state,'suspended');assert.equal(context.values.at(-1),0);assert.equal(music.enabled,true);
  music.setStorm(1);context.resolveResume!();await new Promise(resolve=>setImmediate(resolve));assert.equal(context.values.at(-1),.48);
  music.dispose();assert.equal(context.stopCount,1);assert.equal(context.state,'closed');
});
test('audio permission failure leaves music off and can be retried without duplicating sources',async()=>{
  const context=new ContextDouble();const music=new StormMusic(()=>context as unknown as AudioContext);music.setStorm(1);
  const first=music.toggle();context.rejectResume!(new Error('permission denied'));await assert.rejects(first,/permission denied/);
  assert.equal(music.enabled,false);assert.equal(context.values.at(-1),0);
  const retry=music.toggle();context.resolveResume!();await retry;assert.equal(music.enabled,true);assert.equal(context.sourceCount,1);music.dispose();
});

test('returning to a visible storm during an unfinished suspend resumes music after it settles',async()=>{
  class DelayedSuspendContext extends ContextDouble{
    resolveSuspend:(()=>void)|undefined;
    suspend(){
      this.suspendCount++;
      return new Promise<void>(resolve=>{this.resolveSuspend=()=>{this.state='suspended';resolve();};});
    }
  }
  const context=new DelayedSuspendContext(),music=new StormMusic(()=>context as unknown as AudioContext);
  try{
    music.setStorm(1);const enabling=music.toggle();context.resolveResume!();await enabling;
    music.setAllowed(false);await pause();assert.equal(context.suspendCount,1);
    music.setAllowed(true);assert.equal(music.enabled,true);
    context.resolveSuspend!();await new Promise(resolve=>setImmediate(resolve));
    assert.equal(context.resumeCount,2,'late suspend stranded enabled music in a suspended context');
    context.resolveResume!();await new Promise(resolve=>setImmediate(resolve));
    assert.equal(context.state,'running');assert.equal(context.values.at(-1),.48);
    assert.equal(context.sourceCount,1,'resume must reuse the looping source');
  }finally{music.dispose();}
});
