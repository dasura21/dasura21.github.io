import * as THREE from 'three';
import {createWalker} from './player.ts';
import {footfalls} from './footfalls.ts';

export const motions=['idle','walk','run'] as const;
export const views=['front','side','back'] as const;
export type Crop='body'|'feet'|'face';
export const rates=[1,.5,.25] as const;
export type Motion=typeof motions[number];

export async function createStudio(scene:THREE.Scene,asset:THREE.Group){
  let motion:Motion='idle',elapsed=0;
  const input={
    yaw:-Math.PI,pitch:0,
    getMove:()=>({x:0,forward:motion==='idle'?0:1,run:motion==='run'}),
  };
  const walker=await createWalker(scene,asset,input);
  walker.reset({x:0,z:0,yaw:-Math.PI});
  walker.setEnabled(true);
  const trace=footfalls(asset);
  const head=asset.getObjectByName('Head')!,faceTarget=new THREE.Vector3();
  function advance(dt:number){
    if(dt<=0)return;
    elapsed+=dt;
    walker.update(dt,elapsed);
    trace.record(elapsed,walker.grounded&&walker.speed>.15);
  }
  advance(1/60);
  return {
    walker,trace,
    paused:false,rate:1 as typeof rates[number],
    get motion(){return motion;},
    get faceTarget(){return head.localToWorld(faceTarget.set(0,.096,.02));},
    setMotion(value:Motion){motion=value;},
    turn(){
      if(motion==='idle')motion='walk';
      input.yaw+=Math.PI*.5;
    },
    step(){this.paused=true;advance(1/60);},
    play(seconds:number){
      if(!this.paused)advance(Math.min(seconds,.08)*this.rate);
    },
  };
}

// Orbit the camera. Rotating the rig would drag a planted shoe out from
// under the hip. Track only part of a leap so its height stays legible.
export function frameStudy(camera:THREE.PerspectiveCamera,position:THREE.Vector3,angle:number,crop:Crop,faceTarget?:THREE.Vector3){
  const air=Math.max(0,position.y-.03);
  const face=crop==='face',feet=crop==='feet';
  const height=face?.62:feet?1.07+air:2.26+air;
  const width=face?.65:feet?1.71:1.78;
  const span=Math.max(height,width/camera.aspect);
  const lens=feet?22:face?32:25;
  if(camera.fov!==lens){camera.fov=lens;camera.updateProjectionMatrix();}
  const range=span/(2*Math.tan(THREE.MathUtils.degToRad(lens*.5)));
  const center=face&&faceTarget?faceTarget:position;
  // A vertical phone must fit both shoes at full extension. Use the
  // extra height for the knees and hips instead of empty foreground.
  const legCenter=.31+Math.min(.38,Math.max(0,span-height)*.29);
  const focus=face?(faceTarget?.y??1.63+air):(feet?legCenter:.89)+air*.5;
  camera.position.set(center.x-Math.sin(angle)*range,focus+(face?.025:feet?.21:.38),center.z+Math.cos(angle)*range);
  camera.lookAt(center.x,focus,center.z);
}
