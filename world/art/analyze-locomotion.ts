// Run from world/ with: node --experimental-strip-types art/analyze-locomotion.ts
// Full controller -> interpolated root -> actual Blender rig/sole, on flat unobstructed pavement.
import {pathToFileURL} from 'node:url';
import * as THREE from 'three';
import {createAvatar} from '../src/avatar.ts';
import {createMotor} from '../src/player.ts';
import {loadCharacter} from '../tests/load-character.ts';

const hz=240,dt=1/hz;
function limits(xs:number[]){return [Math.min(...xs),Math.max(...xs)].map(x=>+x.toFixed(3));}
function derivative(xs:number[]){return xs.slice(1).map((x,i)=>(x-xs[i])*hz);}
const magnitude=(xs:number[])=>+Math.max(...xs.map(Math.abs)).toFixed(2);
export async function measureGait(speed:number){
  const avatar=createAvatar(await loadCharacter()); avatar.root.rotation.y=0;
  const motor=await createMotor([],true);
  const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const knee=avatar.root.getObjectByName('Knee_R')!,ankle=avatar.root.getObjectByName('Ankle_R')!;
  const head=avatar.root.getObjectByName('Head')!;
  const world=new THREE.Vector3(),point=new THREE.Vector3();
  const hip=avatar.root.getObjectByName('Hip_R')!;
  const hipPoint=new THREE.Vector3(),kneePoint=new THREE.Vector3();
  const samples:{root:number;head:number;pelvis:number;knee:number;thigh:number;phase:number;ankleZ:number;sole:number}[]=[];
  const pelvis=avatar.root.getObjectByName('Pelvis')!;
  let lastZ=motor.renderPosition.z,visualSpeed=0;
  for(let frame=0;frame<hz*8;frame++){
    motor.update(dt,0,speed);
    const z=motor.renderPosition.z;
    const distance=z-lastZ;lastZ=z;
    visualSpeed=THREE.MathUtils.damp(visualSpeed,Math.abs(distance)*hz,12,dt);
    avatar.root.position.copy(motor.renderPosition);
    avatar.animate(frame*dt,visualSpeed,Math.abs(distance));
    if(frame<hz*2)continue;
    avatar.root.updateMatrixWorld(true);soles.skeleton.update();let sole=Infinity;
    for(let i=0;i<soles.geometry.attributes.position.count;i++){
      if(soles.geometry.attributes.position.getX(i)>0)continue;
      soles.getVertexPosition(i,point).applyMatrix4(soles.matrixWorld);
      sole=Math.min(sole,point.y-avatar.root.position.y);
    }
    hip.getWorldPosition(hipPoint);knee.getWorldPosition(kneePoint);
    // Thigh inclination in the world sagittal plane. This excludes the
    // separate spine lean, and is not a clinical pelvic reference angle.
    const thigh=Math.atan2(kneePoint.z-hipPoint.z,hipPoint.y-kneePoint.y);
    samples.push({phase:avatar.phase,thigh,root:z,head:head.getWorldPosition(world).z,pelvis:pelvis.position.y,knee:knee.rotation.x,ankleZ:ankle.getWorldPosition(world).z,sole});
  }
  const series=(key:keyof typeof samples[number])=>samples.map(s=>s[key]);
  const sole=series('sole'),pelvisY=series('pelvis'),kneeAngles=series('knee'),ankleSpeed=derivative(series('ankleZ'));
  const contacts=sole.filter(h=>h<.012).length/sole.length;
  const result={speed,rootSpeed:limits(derivative(series('root'))),headForwardSpeed:limits(derivative(series('head'))),
    pelvisHeight:limits(pelvisY),pelvisVPeak:magnitude(derivative(pelvisY)),pelvisAPeak:magnitude(derivative(derivative(pelvisY))),
    kneeDegrees:limits(kneeAngles.map(a=>a*180/Math.PI)),kneeAngularVPeak:magnitude(derivative(kneeAngles)),kneeAngularAPeak:magnitude(derivative(derivative(kneeAngles))),
    thighDegrees:limits(series('thigh').map(v=>v*180/Math.PI)),
    loadingKneeDegrees:limits(samples.filter(s=>s.phase>=.05&&s.phase<.20).map(s=>s.knee*180/Math.PI)),
    ankleForwardSpeed:limits(ankleSpeed),shoeClearance:limits(sole),shoeBelow12mmPct:+(100*contacts).toFixed(1)};
  motor.dispose();avatar.dispose();return result;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  for(const speed of [1.7,4.6])console.log(JSON.stringify(await measureGait(speed)));
}
