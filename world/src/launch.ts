import * as THREE from 'three';
import type { WorldAssets } from './assets.ts';

export const LAUNCH_SITE={x:220,z:-30};
export const LAUNCH_CYCLE=90;
export const CATCH_ARM_TRAVEL=6;
export type LaunchPhase='Ready'|'Liftoff'|'Ascent'|'Return'|'Catch'|'Secured';
export interface LaunchPose {height:number;drift:number;tilt:number;flame:number;arms:number;phase:LaunchPhase}
const smooth=(value:number)=>{const t=THREE.MathUtils.clamp(value,0,1);return t*t*(3-2*t);};

/** A continuous speculative 2047 spacecraft cycle, not a real flight trajectory. */
export function launchPose(time:number):LaunchPose{
  const t=((time%LAUNCH_CYCLE)+LAUNCH_CYCLE)%LAUNCH_CYCLE;
  if(t<8)return {height:8,drift:0,tilt:0,flame:0,arms:0,phase:'Ready'};
  if(t<14){const u=(t-8)/6;return {height:8,drift:0,tilt:0,flame:smooth(u),arms:smooth(u),phase:'Liftoff'};}
  if(t<34){const u=(t-14)/20,height=8+230*smooth(u),clear=smooth((height-55)/100);return {height,drift:42*clear,tilt:.25*Math.sin(u*Math.PI)*clear,flame:1,arms:1,phase:'Ascent'};}
  if(t<44){const u=(t-34)/10;return {height:238+20*Math.sin(u*Math.PI),drift:42,tilt:0,flame:1-smooth(u),arms:1,phase:'Ascent'};}
  if(t<70){const u=(t-44)/26,height=238-230*smooth(u),clear=smooth((height-55)/100);return {height,drift:42*clear,tilt:-.22*Math.sin(u*Math.PI)*clear,flame:smooth(u*2),arms:1,phase:'Return'};}
  if(t<78){const u=(t-70)/8;return {height:8,drift:0,tilt:0,flame:1-smooth(u),arms:1-smooth(u),phase:'Catch'};}
  return {height:8,drift:0,tilt:0,flame:0,arms:0,phase:'Secured'};
}

export function createLaunchSite(scene:THREE.Scene,assets:WorldAssets){
  const root=new THREE.Group();root.name='Starship harbor — speculative 2047 return-to-tower demonstration';root.position.set(LAUNCH_SITE.x,0,LAUNCH_SITE.z);scene.add(root);
  const concrete=new THREE.MeshStandardMaterial({color:0x8d9997,roughness:.88});
  const island=new THREE.Mesh(new THREE.BoxGeometry(45,2,35),concrete);island.position.set(4,-.1,0);island.receiveShadow=true;root.add(island);
  const pad=new THREE.Mesh(new THREE.CylinderGeometry(7,8,2,32),new THREE.MeshStandardMaterial({color:0x45565d,roughness:.65,metalness:.5}));pad.position.set(0,2.4,8);root.add(pad);
  const tower=assets.tower.clone(true);tower.position.set(0,0,-4);root.add(tower);
  const spacecraft=assets.starship.clone(true);spacecraft.name='Active Starship';spacecraft.position.set(0,8,8);root.add(spacecraft);
  const standby=assets.starship.clone(true);standby.position.set(17,2,-5);root.add(standby);
  root.traverse(object=>{if(object instanceof THREE.Mesh){object.castShadow=true;object.receiveShadow=true;}});
  const left=tower.getObjectByName('CatchArmLeft'),right=tower.getObjectByName('CatchArmRight');
  if(!left||!right)throw new Error('Launch tower GLB is missing catch-arm nodes');
  const plume=new THREE.Group();plume.name='Landing and ascent plume';spacecraft.add(plume);
  const flameMaterial=new THREE.MeshBasicMaterial({color:0x83c8ff,transparent:true,opacity:.8,depthWrite:false});
  const coreMaterial=new THREE.MeshBasicMaterial({color:0xffedbe,transparent:true,opacity:.9,depthWrite:false});
  const outer=new THREE.Mesh(new THREE.ConeGeometry(2.5,15,24,1,true),flameMaterial);outer.rotation.z=Math.PI;outer.position.y=-7.8;plume.add(outer);
  const inner=new THREE.Mesh(new THREE.ConeGeometry(1.4,10,20,1,true),coreMaterial);inner.rotation.z=Math.PI;inner.position.y=-5.3;plume.add(inner);
  // One instanced ground plume instead of allocating smoke particles every frame.
  const smokeMaterial=new THREE.MeshStandardMaterial({color:0xa9b8ba,transparent:true,opacity:.28,roughness:1,depthWrite:false});
  const smoke=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),smokeMaterial,18);smoke.frustumCulled=false;root.add(smoke);
  const transform=new THREE.Object3D();
  return {update(time:number,_dt:number,_player:THREE.Vector3){
    const pose=launchPose(time);spacecraft.position.set(pose.drift,pose.height,8);spacecraft.rotation.z=-pose.tilt;
    left.position.x=-pose.arms*CATCH_ARM_TRAVEL;right.position.x=pose.arms*CATCH_ARM_TRAVEL;
    plume.visible=pose.flame>.01;plume.scale.set(1,pose.flame*(.94+.06*Math.sin(time*23)),1);
    smoke.visible=pose.flame>.01&&pose.height<28;
    if(smoke.visible)for(let i=0;i<18;i++){
      const progress=((time*.25+i/18)%1),angle=i*2.4;
      transform.position.set(Math.cos(angle)*(3+progress*16),2+progress*3,8+Math.sin(angle)*(3+progress*11));
      transform.scale.setScalar((1+progress*3)*pose.flame);transform.updateMatrix();smoke.setMatrixAt(i,transform.matrix);
    }
    if(smoke.visible)smoke.instanceMatrix.needsUpdate=true;
    root.userData.phase=pose.phase;
  }};
}
