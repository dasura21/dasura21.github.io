import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,statSync} from 'node:fs';
import {MUSIC_SEGMENTS,StormMusic} from '../src/music.ts';
import {MUSIC_CLIPS} from '../src/music-playlist.ts';

class AudioDouble{
  preload='auto';loop=true;volume=1;paused=true;ended=false;
  onended:(()=>void)|null=null;onerror:(()=>void)|null=null;
  playCount=0;pauseCount=0;loads=0;deferred=false;
  requests:Array<{resolve:()=>void;reject:(error:Error)=>void}>=[];
  private source='';
  get src(){return this.source;}
  set src(value:string){this.source=value;this.ended=false;this.paused=true;}
  play(){
    this.playCount++;
    if(!this.deferred){this.paused=false;return Promise.resolve();}
    return new Promise<void>((resolve,reject)=>this.requests.push({resolve:()=>{this.paused=false;resolve();},reject}));
  }
  pause(){this.pauseCount++;this.paused=true;}
  removeAttribute(name:string){if(name==='src')this.src='';}
  load(){this.loads++;}
  finish(){this.ended=true;this.paused=true;this.onended?.();}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const fixture=(audio=new AudioDouble())=>({audio,music:new StormMusic(()=>audio as unknown as HTMLAudioElement,()=>.5)});

test('all mix segments are local MP3s small enough for individual on-demand loads',()=>{
  assert.equal(new Set(MUSIC_SEGMENTS).size,MUSIC_CLIPS.length);
  for(const source of MUSIC_SEGMENTS){
    const file=new URL('../../'+source.replace('../',''),import.meta.url);
    assert.ok(existsSync(file),source);assert.ok(statSync(file).size<6*1024*1024,source);
  }
});
test('waveform edits preserve the whole mix as varied musical sections',()=>{
  let elapsed=0;
  for(const clip of MUSIC_CLIPS){
    assert.ok(Math.abs(clip.start-elapsed)<.002,'no gaps or overlaps in the source edit');
    assert.ok(clip.duration>100&&clip.duration<360);elapsed+=clip.duration;
  }
  assert.ok(Math.abs(elapsed-4230.722)<.02);
  assert.ok(new Set(MUSIC_CLIPS.map(clip=>Math.round(clip.duration))).size>15,'edits should follow the audio, not a fixed time grid');
});
test('setup and mood changes do not create or download audio before opt-in',async()=>{
  const audio=new AudioDouble();let created=0;
  const music=new StormMusic(()=>{created++;return audio as unknown as HTMLAudioElement;});
  music.setStorm(1);music.setAllowed(false);music.setAllowed(true);assert.equal(created,0);
  await music.toggle();assert.equal(created,1);assert.equal(audio.preload,'none');assert.equal(audio.playCount,1);
  assert.equal(audio.loop,false);assert.equal(audio.volume,.48);music.dispose();
});
test('music pauses in daylight and hidden tabs and resumes the same segment and intent',async()=>{
  const {audio,music}=fixture();await music.toggle();assert.equal(audio.playCount,0);
  music.setStorm(1);await flush();const source=audio.src;assert.equal(audio.paused,false);
  music.setAllowed(false);assert.equal(audio.paused,true);assert.equal(music.enabled,true);
  music.setAllowed(true);await flush();assert.equal(audio.src,source);assert.equal(audio.paused,false);
  music.setStorm(0);assert.equal(audio.paused,true);assert.equal(audio.volume,0);
  music.setStorm(1);await flush();assert.equal(audio.src,source);assert.equal(audio.volume,.48);
  await music.toggle();assert.equal(audio.paused,true);music.dispose();
});
test('shuffle plays every segment once before refilling and never immediately repeats',async()=>{
  const {audio,music}=fixture();music.setStorm(1);await music.toggle();
  const played=[audio.src];
  const count=MUSIC_SEGMENTS.length;
  for(let i=0;i<count*2;i++){audio.finish();await flush();assert.notEqual(audio.src,played.at(-1));played.push(audio.src);}
  assert.equal(new Set(played.slice(0,count)).size,count);assert.equal(new Set(played.slice(count,count*2)).size,count);
  music.dispose();
});
test('a late play completion cannot unmute hidden or disabled music',async()=>{
  const audio=new AudioDouble();audio.deferred=true;const {music}=fixture(audio);music.setStorm(1);
  const enabling=music.toggle();music.setAllowed(false);await music.toggle();
  audio.requests[0].resolve();await enabling;
  assert.equal(music.enabled,false);assert.equal(audio.paused,true);assert.equal(audio.volume,0);music.dispose();
});
test('cancelling a play request does not disable a newer successful request',async()=>{
  const audio=new AudioDouble();audio.deferred=true;const {music}=fixture(audio);music.setStorm(1);
  const first=music.toggle();await music.toggle();const newer=music.toggle();
  audio.requests[1].resolve();await newer;audio.requests[0].reject(new Error('old play aborted'));await first;
  assert.equal(music.enabled,true);assert.equal(audio.paused,false);music.dispose();
});
test('playback failure resets state, reports the problem, and allows retry',async()=>{
  const audio=new AudioDouble();audio.deferred=true;let errors=0;
  const music=new StormMusic(()=>audio as unknown as HTMLAudioElement,()=>.5,()=>errors++);music.setStorm(1);
  const first=music.toggle();audio.requests[0].reject(new Error('permission denied'));await assert.rejects(first,/permission denied/);
  assert.equal(music.enabled,false);assert.equal(errors,1);
  const retry=music.toggle();audio.requests[1].resolve();await retry;assert.equal(music.enabled,true);
  audio.onerror?.();assert.equal(music.enabled,false);assert.equal(audio.paused,true);assert.equal(errors,2);music.dispose();
});
test('dispose releases media and ignores pending play completion',async()=>{
  const audio=new AudioDouble();audio.deferred=true;const {music}=fixture(audio);music.setStorm(1);
  const enabling=music.toggle();music.dispose();audio.requests[0].resolve();await enabling;
  assert.equal(music.enabled,false);assert.equal(audio.paused,true);assert.equal(audio.src,'');assert.equal(audio.loads,1);
  assert.equal(audio.onended,null);assert.equal(await music.toggle(),false);
});
