import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createDiscovery,markerPosition,separateMarkers,createStationReminder} from '../src/discovery.ts';
import {createVideoPlayback} from '../src/video-stand.ts';
import {byteRange} from '../preview-range.mjs';

test('existing visits survive upgrades and LaSalle counts without a project pin',()=>{
  let saved='["vision","unknown","drone","drone"]';
  const storage={getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value;}};
  const progress=createDiscovery(storage);
  assert.equal(progress.completed,2);
  assert.ok(progress.visited('vision')&&progress.visited('drone'));
  assert.ok(progress.visible('transit')&&progress.visible('research'));
  assert.equal(progress.visible('vision'),false);
  progress.visit('transit');progress.visit('transit');progress.visit('unknown');
  assert.equal(progress.completed,3);
  assert.deepEqual(JSON.parse(saved),['drone','vision','transit']);
  progress.visit('research');
  assert.equal(createDiscovery(storage).completed,4);
  progress.reset();
  assert.ok(progress.visible('drone')&&!progress.visible('vision'));
  assert.equal(createDiscovery(storage).completed,0);
  progress.visit('vision');
  assert.equal(createDiscovery(storage).completed,1);
  const blocked=createDiscovery({getItem(){throw new Error('denied');},setItem(){throw new Error('denied');}});
  blocked.visit('drone');assert.equal(blocked.completed,1);
});

test('three project markers remain separated inside a portrait viewport',()=>{
  const points=[{x:310,y:330},{x:310,y:330},{x:310,y:330}];separateMarkers(points,844);
  for(let i=0;i<3;i++){assert.ok(points[i].y>=128&&points[i].y<=422);for(let j=0;j<i;j++)assert.ok(Math.abs(points[i].y-points[j].y)>=64);}
});
test('project reminder appears after fifteen active seconds, expires, and can be dismissed',()=>{
  const reminder=createStationReminder();for(let i=0;i<300;i++)assert.equal(reminder.update(.1,false),false);
  for(let i=0;i<149;i++)assert.equal(reminder.update(.1,true),false);
  assert.equal(reminder.update(.1,true),true);assert.equal(reminder.update(.1,false),false);
  assert.equal(reminder.update(.1,true),true);for(let i=0;i<101;i++)reminder.update(.1,true);assert.equal(reminder.update(.1,true),false);
  const dismissed=createStationReminder();for(let i=0;i<150;i++)dismissed.update(.1,true);dismissed.dismiss();assert.equal(dismissed.update(.1,true),false);
});
test('project markers remain finite and visible for destinations behind a portrait camera',()=>{
  const camera=new THREE.PerspectiveCamera(56,390/844,.1,600);camera.position.set(0,2,4);camera.lookAt(0,1,0);camera.updateMatrixWorld();
  for(const point of [new THREE.Vector3(-5000,3,4),new THREE.Vector3(5000,3,100),new THREE.Vector3(0,3,-4)]){
    const p=markerPosition(point,camera,390,844);assert.ok(Number.isFinite(p.x+p.y));assert.ok(p.x>=80&&p.x<=310&&p.y>=128&&p.y<=422);
  }
});
class VideoDouble{
  paused=true;src='local.mp4';handlers:Record<string,Array<()=>void>>={};pendingReject:((error:Error)=>void)|undefined;playCount=0;
  addEventListener(name:string,handler:()=>void){(this.handlers[name]??=[]).push(handler);}
  emit(name:string){this.handlers[name]?.forEach(fn=>fn());}
  play(){this.playCount++;this.paused=false;this.emit('play');if(this.playCount===1)return new Promise<void>((_resolve,reject)=>this.pendingReject=reject);return Promise.resolve();}
  pause(){if(this.paused)return;this.paused=true;this.emit('pause');this.pendingReject?.(Object.assign(new Error('interrupted'),{name:'AbortError'}));this.pendingReject=undefined;}
}
test('video survives pending-play disallow/reallow, and native pause clears playback intent',async()=>{
  const video=new VideoDouble();const playback=createVideoPlayback(video as unknown as HTMLVideoElement,()=>{});
  playback.setAllowed(true);playback.toggle();playback.setAllowed(false);assert.equal(video.paused,true);assert.equal(playback.wanted,true);
  playback.setAllowed(true);await new Promise(resolve=>setImmediate(resolve));assert.equal(video.paused,false);assert.equal(video.playCount,2);
  video.pause();assert.equal(playback.wanted,false);playback.setAllowed(true);assert.equal(video.paused,true);
});
test('local video serving honors bounded, open and suffix byte ranges',()=>{
  assert.deepEqual(byteRange('bytes=0-99',1000),{start:0,end:99});assert.deepEqual(byteRange('bytes=900-',1000),{start:900,end:999});assert.deepEqual(byteRange('bytes=-50',1000),{start:950,end:999});
  for(const h of ['bytes=1000-','bytes=5-3','bytes=-0','bytes=0-1,4-5','bytes=a-b'])assert.equal(byteRange(h,1000),null);
});

test('off-screen project destinations do not overlap on the same phone edge',()=>{
  const camera=new THREE.PerspectiveCamera(56,390/844,.1,600);camera.position.set(-50,3.68,10);camera.lookAt(-50,1.48,4);camera.updateMatrixWorld();
  const points=[new THREE.Vector3(-23,3,2),new THREE.Vector3(43,3,-.8)].map(p=>markerPosition(p,camera,390,844));
  separateMarkers(points,844);assert.ok(Math.abs(points[0].y-points[1].y)>=64);assert.ok(points.every(p=>p.y>=128&&p.y<=422));
});
