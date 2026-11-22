import assert from 'node:assert/strict';
import test from 'node:test';
import { StormMusic } from '../src/recorded-music.ts';

test('the album streams on opt-in, pauses when hidden, and resumes at the same position', async () => {
  let created=0;
  const media={src:'',preload:'',loop:false,volume:0,paused:true,currentTime:43,
    play(){this.paused=false;return Promise.resolve();}, pause(){this.paused=true;}};
  const music=new StormMusic(()=>{created++;return media as unknown as HTMLAudioElement;});
  music.setStorm(1);
  assert.equal(created,0);
  assert.equal(await music.toggle(),true);
  assert.match(media.src,/2093-instrumental\.mp3$/);
  assert.equal(media.paused,false);
  music.setAllowed(false);assert.equal(media.paused,true);
  music.setAllowed(true);assert.equal(media.paused,false);
  music.setStorm(0);assert.equal(media.paused,true);
  assert.equal(await music.toggle(),false);
  assert.equal(media.currentTime,43);
  assert.equal(created,1);
});
