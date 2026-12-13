import type {Airspace} from './airspace.ts';
import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';
import {createSpaceport} from './spaceport.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

// The game compresses a stacked launch, booster recovery and restacking into
// one repeating harbor spectacle. All distances below are scene coordinates.
const STACK_JOINT = 28;
export function stageSeparation(time:number) {
  const t=THREE.MathUtils.euclideanModulo(time, LAUNCH_CYCLE);
  const opening=smooth((t-26)/16);
  const closing=1-smooth((t-60)/26);
  return opening*closing;
}

function createBooster() {
  const booster=new THREE.Group();
  booster.name='Recovery booster';
  const skin=new THREE.MeshStandardMaterial({color:0x9da8b1,roughness:.34,metalness:.78});
  const trim=new THREE.MeshStandardMaterial({color:0x46535c,roughness:.55,metalness:.65});
  const body=new THREE.Mesh(new THREE.CylinderGeometry(3.03,3.14,26,40),skin);
  body.position.y=13.4;
  booster.add(body);
  const fittings:THREE.BufferGeometry[]=[];
  function ring(radius:number,height:number,y:number) {
    fittings.push(new THREE.CylinderGeometry(radius,radius,height,32).translate(0,y,0));
  }
  ring(3.18,1.1,1.35);
  for(let y=4;y<26;y+=3)ring(3.14,.10,y);
  ring(3.09,1.3,26.3);
  // Short radial fins and vertical weld strips create a distinct lower-stage
  // silhouette. Bake the geometry together so all fittings cost one draw.
  for(let i=0;i<4;i++){
    const a=Math.PI*.5*i+Math.PI*.25;
    fittings.push(new THREE.BoxGeometry(.18,17,.15).translate(0,14,3.03).rotateY(a));
    fittings.push(new THREE.BoxGeometry(.24,1.8,1.4).translate(0,23.2,3.45).rotateY(a));
  }
  for(let i=0;i<7;i++){
    const a=i*Math.PI/3,r=i===6?0:1.78;
    fittings.push(new THREE.CylinderGeometry(.39,.63,1.2,12,1,true).translate(r*Math.sin(a),.05,r*Math.cos(a)));
  }
  const merged=mergeGeometries(fittings);
  for(const g of fittings)g.dispose();
  booster.add(new THREE.Mesh(merged,trim));
  return booster;
}

export function createLaunchSite(scene:THREE.Scene,assets:WorldAssets,space?:Airspace){
  const root=new THREE.Group();root.name='Starship harbor — speculative 2047 return-to-tower demonstration';root.position.set(LAUNCH_SITE.x,0,LAUNCH_SITE.z);scene.add(root);
  const concrete=new THREE.MeshStandardMaterial({color:0x8d9997,roughness:.88});
  const island=new THREE.Mesh(new THREE.BoxGeometry(45,2,35),concrete);island.position.set(4,-.1,0);island.receiveShadow=true;root.add(island);
  const pad=new THREE.Mesh(new THREE.CylinderGeometry(7,8,2,32),new THREE.MeshStandardMaterial({color:0x45565d,roughness:.65,metalness:.5}));pad.position.set(0,2.4,8);root.add(pad);
  const tower=assets.tower.clone(true);tower.position.set(0,0,-4);root.add(tower);
  const spacecraft=assets.starship.clone(true);spacecraft.name='Active Starship';spacecraft.position.set(0,8,8);root.add(spacecraft);
  const booster=createBooster();root.add(booster);
  root.traverse(object=>{if(object instanceof THREE.Mesh){object.castShadow=true;object.receiveShadow=true;}});
  const left=tower.getObjectByName('CatchArmLeft'),right=tower.getObjectByName('CatchArmRight');
  if(!left||!right)throw new Error('Launch tower GLB is missing catch-arm nodes');
  reflectInRiver(root);
  const quayside=createSpaceport(root);
  space?.fixed.capture(quayside);
  const burnTime={value:0};
  const plume=new THREE.Group();plume.name='Landing and ascent plume';booster.add(plume);
  const flameMaterial=new THREE.MeshBasicMaterial({color:0x83c8ff,transparent:true,opacity:.8,depthWrite:false});
  const coreMaterial=new THREE.MeshBasicMaterial({color:0xffedbe,transparent:true,opacity:.9,depthWrite:false});
  for(const material of [flameMaterial,coreMaterial]){
    material.blending=THREE.AdditiveBlending;
    material.side=THREE.DoubleSide;material.forceSinglePass=true;
    material.toneMapped=false;
    material.onBeforeCompile=shader=>{
      shader.uniforms.burnTime=burnTime;
      shader.vertexShader='varying vec2 gasUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        gasUV=uv;`);
      shader.fragmentShader='varying vec2 gasUV; uniform float burnTime;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float v=gasUV.y,u=gasUV.x*6.283185;
        float streak=.74+.26*sin(9.*u+2.*sin(u*18.+v*7.-burnTime*8.));
        float pulse=.76+.24*sin(v*34.-burnTime*16.);
        diffuseColor.rgb=mix(vec3(1.4,1.01,.62),diffuseColor.rgb,smoothstep(.02,.27,v));
        diffuseColor.a*=streak*pulse*(1.-smoothstep(.11,1.,v));
      `);
    };
  }
  const outer=new THREE.Mesh(new THREE.ConeGeometry(2.5,15,24,1,true),flameMaterial);outer.rotation.z=Math.PI;outer.position.y=-7.8;plume.add(outer);
  const inner=new THREE.Mesh(new THREE.ConeGeometry(1.4,10,20,1,true),coreMaterial);inner.rotation.z=Math.PI;inner.position.y=-5.3;plume.add(inner);
  const shipPlume=plume.clone();
  shipPlume.name='Upper stage plume';
  spacecraft.add(shipPlume);
  // The cloud bank is made of soft, overlapping vapour billboards. Age
  // displaces a noisy falloff, so a gust fades before the next cycle.
  const smokeMaterial=new THREE.ShaderMaterial({
    uniforms:{clock:burnTime,amount:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p; varying float seed;
      void main(){
        p=uv*2.-1.;seed=float(gl_InstanceID);
        vec4 mv=modelViewMatrix*instanceMatrix[3];
        mv.xy+=position.xy*length(instanceMatrix[0].xyz);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying vec2 p; varying float seed;
      uniform float clock,amount;
      float hash(vec2 a){return fract(sin(dot(a,vec2(26.12,31.49)))*32483.28);}
      float grain(vec2 v){
        vec2 i=floor(v),t=smoothstep(0.,1.,fract(v));
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),t.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),t.x),t.y);
      }
      void main(){
        vec2 xy=p*3.+seed+vec2(clock*.18,-clock*.4);
        float age=fract(clock*.21+seed/39.);
        float f=grain(xy)*.7+grain(xy*2.2)*.3;
        float a=(1.-smoothstep(.08,.94,dot(p,p)+.36*(f-.5)))*smoothstep(0.,.15,age)*(1.-smoothstep(.53,1.,age));
        gl_FragColor=vec4(mix(vec3(.31,.39,.48),vec3(.96,.91,.83),f),a*.43*amount);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const smoke=new THREE.InstancedMesh(new THREE.PlaneGeometry(),smokeMaterial,39);
  smoke.frustumCulled=false;root.add(smoke);
  const transform=new THREE.Object3D();
  return {update(time:number,_dt:number,player:THREE.Vector3){
    root.visible=Math.hypot(player.x-LAUNCH_SITE.x,player.z-LAUNCH_SITE.z)<(player.y>45?555:440);
    const pose=launchPose(time);burnTime.value=time;
    smokeMaterial.uniforms.amount.value=pose.flame*(1-smooth((pose.height-17)/11));
    booster.position.set(pose.drift,pose.height,8);
    booster.rotation.z=-pose.tilt;
    const separation=stageSeparation(time);
    spacecraft.position.set(
      pose.drift+Math.sin(pose.tilt)*STACK_JOINT+64*separation,
      pose.height+Math.cos(pose.tilt)*STACK_JOINT+78*separation,
      8-18*separation
    );
    spacecraft.rotation.z=-pose.tilt-.22*separation;
    shipPlume.visible=separation>.10;
    const upperBurn=smooth((separation-.10)/.3);
    shipPlume.scale.set(.72,upperBurn*(.73+.04*Math.sin(time*18)),.72);
    left.position.x=-pose.arms*CATCH_ARM_TRAVEL;right.position.x=pose.arms*CATCH_ARM_TRAVEL;
    if(space&&Math.abs(player.x-LAUNCH_SITE.x)<165)space.trackLaunch(booster,spacecraft,right.position.x);
    plume.visible=pose.flame>.01;plume.scale.set(1,pose.flame*(.94+.06*Math.sin(time*23)),1);
    smoke.visible=pose.flame>.01&&pose.height<28;
    if(smoke.visible)for(let i=0;i<smoke.count;i++){
      const progress=((time*.21+i/smoke.count)%1),angle=i*2.4;
      transform.position.set(Math.cos(angle)*(3+progress*21)-progress*3.7,3.69+progress*(2+i%5),8+Math.sin(angle)*(3+progress*14));
      transform.scale.setScalar(5+progress*12);transform.updateMatrix();smoke.setMatrixAt(i,transform.matrix);
    }
    if(smoke.visible)smoke.instanceMatrix.needsUpdate=true;
    root.userData.phase=pose.phase;
  }};
}
