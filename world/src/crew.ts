import type {Attempt} from './circuit.ts';
import {DISTRICTS} from './streets.ts';
import type {Sightline} from './sightline.ts';
import * as THREE from 'three';
import type {CollisionBox} from './contracts.ts';
import { CREW, type Dispatch, type Point, JOBS } from './missions.ts';
import { cluster, TAU } from './scenery.ts';

const dark=0x18232e, joint=0x374758, shell=0xe3e5de, silver=0xacbfca, teal=0x5cfbfa;
const riverRoutes=[
  [-6,5.12,32,5.12], [29.2,-12,29.2,-47], [-75,-53,12,-53],
  [57,-55,139,-55], [-118,3.2,-67,3.2],[-43,4.98,-12,4.98],
  [72,-6.8,145,-6.8], [32.7,-48,32.7,-13],
  [-128,4.13,-109,4.13],[-151,-3.87,-134,-3.87],[-145,2.5,-135,2.5]
];

// The walking paths stay behind the trees and the racing barriers. Keep
// both ends of each route out of the road even when a walker steps aside.
const routes=[
  ...riverRoutes,
  // Lake, Monroe and Wells
  [-348,95.5,-311,95.5], [-300,68.5,-258,68.5], [-341,174.5,-290,174.5],
  [-312,201.5,-269,201.5], [-208,95.5,-131,95.5], [-215,174.5,-147,174.5],
  [-90.5,103,-90.5,165],
  // Echo Pavilion and Pier 47
  [-79,-269.5,-50,-269.5], [-15,-269.5,9,-269.5], [-42,-309,-42,-304],
  [-28,-304,-28,-309], [310,-269.5,349,-269.5], [378,-269.5,404,-269.5],
  [314,-340.5,376,-340.5], [345,-242.5,395,-242.5], [203,-269.5,275,-269.5],
  // Burnham, Columbus and Kinzie
  [49,280.5,107,280.5], [76,307.5,146,307.5], [179,280.5,271,280.5],
  [284.5,212,284.5,273], [305.5,108,305.5,166], [305.5,39,305.5,66],
  [214,-147.5,268,-147.5], [-127,-147.5,-206,-147.5],
];
const liveries=[0x65a3ab,0xfdb952,0x659de1];

/** Curved velocity at route ends leaves time to swivel, with a distance
 * driven stride. The toe stays planted through the support half-cycle. */
export function patrol(route:number,time:number){
  const [x,z,x1,z1]=routes[route],length=Math.hypot(x1-x,z1-z);
  const angle=(time+Math.abs(route-4)*12.1)*(2.6/length);
  const travel=length*(.5-.5*Math.cos(angle));
  const yaw=Math.atan2(x1-x,z1-z)+Math.PI*(1-Math.tanh(8*Math.sin(angle)))*.5;
  const lap=Math.floor(angle/Math.PI);
  const distance=lap*length+(lap%2===0?travel:length-travel);
  return {x:x+(x1-x)*travel/length,z:z+(z1-z)*travel/length,yaw,
    walk:Math.abs(Math.sin(angle)),phase:distance/1.28};
}
const matrix=(shape:THREE.Object3D,x:number,y:number,z:number,yaw:number,pitch=0,roll=0,base?:THREE.Matrix4)=>{
  shape.position.set(x,y,z);shape.rotation.set(pitch,yaw,roll,'YXZ');shape.updateMatrix();
  if(base)shape.matrix.premultiply(base);
  return shape.matrix;
};
export function createCrew(scene:THREE.Scene,environment?:{colliders:readonly CollisionBox[]},sightline?:Sightline){
  const colliders=routes.map((_,i):CollisionBox=>{
    const p=patrol(i,0);
    return {center:[p.x,.87,p.z],half:[.23,.87,.208],dynamic:true};
  });
  const robot=cluster(scene,'River crew · articulated service robots',
    {round:312,rod:342,ball:158,block:342,light:126,shadow:55,glow:32},true);
  sightline?.guardBatches(robot.batches.values());
  const {add,shadow,glow,strut}=robot;
  const root=new THREE.Object3D(),torch=new THREE.Object3D(),visor=new THREE.Object3D(),arm=new THREE.Object3D(),forearm=new THREE.Object3D();
  const pos=new THREE.Vector3();
  const angles=CREW.map(()=>-Math.PI*.45);
  const waves=CREW.map(()=>0);
  const clocks=routes.map(()=>0);
  const interest=new Float32Array(routes.length);
  const passing=routes.map(()=>({side:0,target:0,heading:0,steps:0}));
  // A passing space lasts until the visitor has cleared the original line.
  // Sweep the whole move so a robot can't step through furniture or a railing.
  function available(i:number,x:number,z:number,dx:number,dz:number){
    const clear=({center:[a,y,b],half:[w,h,d]}:CollisionBox)=>y-h>1.77||y+h<.04||
      Math.abs(x+.5*dx-a)>w+.27+.5*Math.abs(dx)||Math.abs(z+.5*dz-b)>d+.27+.5*Math.abs(dz);
    return (!environment||environment.colliders.every(clear))&&colliders.every((box,n)=>n===i||clear(box));
  }
  const white=[0xeff6ed,0xaccbd4,0xe2d8c2,0x767e87];
  let eyePoint:Point;
  function animate(index:number,x:number,z:number,yaw:number,look:number,walk:number,phase:number,wave:number,time:number,paint:number,full:boolean,storm:number){
    const visitor=index>=CREW.length, ceramic=visitor?white[index%4]:shell;
    const cycle=TAU*phase;
    const base=matrix(root,x,0,z,yaw);
    const bob=-Math.cos(cycle*2)*.021*walk+.004*Math.sin(time*2+index);
    const hips=.899+bob;
    const body=matrix(torch,0,hips,0,Math.sin(cycle)*.11*walk,.065*walk,Math.sin(cycle)*.028*walk,base);
    const head=matrix(visor,0,.739,.027,look,Math.sin(time*1.53+index)*.039,.05*wave,body);
    const chest=full?'round':'block';
    add(chest,joint,0,.035,0,.30,.174,.213,0,0,0,body);
    add(chest,dark,0,.195,-.025,.223,.27,.156,0,0,0,body);
    add(chest,ceramic,0,.396,0,.386,.365,.237,-.09,0,0,body);
    add(chest,paint,0,.516,0,.411,.111,.248,-.1,0,0,body);
    add('rod',joint,0,.6,0,.108,.11,.108,0,0,0,body);
    add(chest,ceramic,0,0,0,.237,.237,.228,0,0,0,head);
    add(chest,0x0b1924,0,.005,.067,.239,.142,.136,0,0,0,head);
    add('light',teal,0,.012,.136,.152,.012,.008,0,0,0,head,1.55);
    if(full){
      for(const side of [-1,1]){
        add('rod',joint,side*.119,0,-.008,.081,.026,.081,0,0,Math.PI*.5,head);
        add('rod',paint,side*.135,0,-.008,.048,.01,.048,0,0,Math.PI*.5,head);
        add('light',0xbffff9,side*.042,.013,.139,.025,.023,.005,0,0,0,head);
      }
      add('block',joint,0,-.089,.106,.076,.029,.025,.14,0,0,head);
      // The visor light is already emissive. Avoid a loose billboard over
      // David's face when a passing robot fades near the player.
      const flare=THREE.MathUtils.smoothstep(Math.hypot(eyePoint.x-x,eyePoint.z-z),3.6,5.8);
      if(flare>0)glow(teal,0,0,.16,.48,.139,(.65+storm*.65)*flare,head);
      add('round',joint,0,.382,-.15,.28,.322,.118,0,0,0,body);
      for(let i=0;i<3;i++){
        add('block',silver,0,.31+i*.048,-.214,.177,.017,.012,0,0,0,body);
        add('block',silver,0,.119+i*.037,.061,.172,.012,.023,0,0,0,body);
      }
      add('round',dark,0,.42,.115,.236,.099,.033,0,0,0,body);
      add('light',teal,-.044,.428,.134,.092,.014,.006,0,0,0,body);
      for(const side of [-1,1])add('block',paint,side*.143,.277,.108,.033,.103,.03,0,0,side*-.42,body);
    }
    const onBridge=x>25&&x<37&&z>-50&&z<-10;
    shadow(x,z,1.23,.94,.49,onBridge?.044:.006,yaw);
    for(const side of [-1,1]){
      const t=((phase+(side===1?.5:0))%1+1)%1;
      const u=Math.min(1,Math.max(0,(t-.54)/.46));
      const support=(.27-t)*1.28;
      const footZ=THREE.MathUtils.smoothstep(walk,0,.27)*(support+1.28*THREE.MathUtils.smootherstep(u,0,1));
      const footY=.104+.134*Math.sin(u*Math.PI)**2*walk;
      const px=side*.107,dy=hips-footY;
      const length=Math.max(.01,Math.hypot(dy,footZ));
      const flex=Math.sqrt(Math.max(.0009,.422**2-length**2*.25));
      const kz=footZ*.5+flex*dy/length,ky=hips-dy*.5+flex*footZ/length;
      strut(dark,[px,hips,0],[px,ky,kz],.103,'rod',base);
      strut(ceramic,[px,hips-.042,.011],[px,ky+.05,kz-.013],.138,chest,base);
      strut(joint,[px,ky,kz],[px,footY,footZ],.072,'rod',base);
      strut(ceramic,[px,ky-.04,kz],[px,footY+.058,footZ],.104,chest,base);
      add('rod',dark,px,ky,kz,.116,.132,.116,0,0,Math.PI/2,base);
      add(chest,dark,px,.05+footY-.104,footZ+.041,.131,.088,.266,0,0,0,base);
      if(full){
        add('round',ceramic,px,footY-.01,footZ+.076,.14,.071,.18,0,0,0,base);
        add('rod',paint,px+side*.071,ky,kz,.064,.016,.064,0,0,Math.PI/2,base);
        strut(silver,[px,ky-.018,kz-.047],[px,footY+.015,footZ-.036],.037,'rod',base);
        pos.set(px,.007,footZ+.05).applyMatrix4(base);
        shadow(pos.x,pos.z,.34,.5,.77-.62*u,onBridge?.045:.007,yaw);
      }
      const greet=side<0?wave:0;
      const swing=Math.cos(t*TAU-.19)*.42*walk;
      const a=matrix(arm,side*.243,.471,0,0,swing-.12-greet*1.16,side*(.1+.21*greet),body);
      const b=matrix(forearm,0,-.29,0,.04,-.33-greet*1.65-.18*walk,greet*.38*Math.sin(9*time),a);
      add('ball',joint,0,0,0,.135,.14,.14,0,0,0,a);
      add(chest,ceramic,0,-.125,0,.111,.211,.132,0,0,0,a);
      add('rod',dark,0,-.29,0,.099,.104,.099,0,0,Math.PI/2,a);
      add(chest,ceramic,0,-.136,0,.097,.235,.101,0,0,0,b);
      add(chest,joint,0,-.315,0,.075,.141,.091,0,0,0,b);
      if(full){
        add('rod',paint,0,-.196,0,.115,.034,.115,0,0,0,b);
        add('block',silver,0,-.26,0,.055,.042,.055,0,0,0,b);
        add('round',paint,0,-.028,.016,.153,.087,.132,0,0,0,a);
        for(let finger=0;finger<4;finger++)add('block',joint,0,-.4,finger*.021-.031,.028,.064,.015,-.18,0,side*.11,b);
        add('block',dark,side*-.029,-.351,.052,.036,.066,.027,-.33,0,0,b);
      }
    }
  }
  const update=(time:number,dt:number,eye:Point,visitor:Point,dispatch:Dispatch,storm:number,reduced:boolean,low:boolean,event?:Attempt)=>{
    robot.clear();eyePoint=eye;
    for(const [i,bot] of CREW.entries()){
      const {x,z}=bot.point;
      const distance=Math.hypot(x-visitor.x,z-visitor.z);
      const aim=distance<14?Math.atan2(visitor.x-x,visitor.z-z):i===0?-1.2:i===1?.8:1.29;
      const diff=aim-angles[i];
      angles[i]+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-dt*3.6));
      const greeting=(dispatch.job===JOBS[i]&&dispatch.step===0&&distance<12)||(!dispatch.job&&distance<6);
      waves[i]=THREE.MathUtils.damp(waves[i],greeting&&time%5<2.4&&!reduced?1:0,6,dt);
      const d=Math.hypot(eye.x-x,eye.z-z,eye.y);
      if(d<(low?54:90))animate(i,x,z,angles[i],Math.sin(diff)*.48,0,0,waves[i],time,bot.paint,d<23,storm);
    }
    for(let i=0;i<routes.length;i++){
      const p=patrol(i,clocks[i]),pass=passing[i];
      const horizontal=routes[i][0]!==routes[i][2];
      const along=horizontal?visitor.x-p.x:visitor.z-p.z;
      const across=horizontal?visitor.z-p.z:visitor.x-p.x;
      const dist=Math.hypot(along,across);
      if(pass.target&&dist>3.5)pass.target=0;
      if(!pass.target&&!pass.side&&Math.abs(across)<.67&&Math.abs(along)>.41&&dist<2.95){
        const away=across>0?-1:1;
        for(const offset of [away*1.08,-away*1.08,away*.79]){
          if(Math.abs(across-offset)<.78)continue;
          if(!available(i,p.x,p.z,horizontal?0:offset,horizontal?offset:0))continue;
          pass.target=offset;break;
        }
      }
      const delta=THREE.MathUtils.clamp(pass.target-pass.side,-1.47*dt,1.47*dt);
      const travel=Math.hypot(along,across-pass.side-delta);
      const sidestep=travel<.64&&travel<Math.hypot(along,across-pass.side)?0:delta;
      pass.side+=sidestep;
      pass.steps+=Math.abs(sidestep)/1.28;
      const x=p.x+(horizontal?0:pass.side),z=p.z+(horizontal?pass.side:0);
      const center=colliders[i].center;
      center[0]=x;center[2]=z;
      const d=Math.hypot(eye.x-x,eye.z-z,eye.y);
      const near=Math.hypot(x-visitor.x,z-visitor.z);
      // Spectators follow the driver or pilot, even when the avatar is
      // parked elsewhere. Keep moving the collision proxy while off camera.
      const watch=i>=riverRoutes.length&&event?.playing&&d<32;
      const attention=watch?1-THREE.MathUtils.smoothstep(d,16,32):0;
      interest[i]=THREE.MathUtils.damp(interest[i],attention,6,dt);
      const pace=pass.side||pass.target||sidestep?0:THREE.MathUtils.smoothstep(near,.75,1.95)*(1-interest[i]);
      clocks[i]+=dt*pace;
      const face=sidestep?Math.atan2(horizontal?0:sidestep,horizontal?sidestep:0):
        watch?Math.atan2(eye.x-x,eye.z-z):p.yaw;
      const deltaYaw=face-p.yaw-pass.heading;
      const turn=Math.atan2(Math.sin(deltaYaw),Math.cos(deltaYaw));
      pass.heading+=THREE.MathUtils.damp(0,turn,watch?5:10,dt);
      const yaw=p.yaw+pass.heading,phase=p.phase+pass.steps;
      const walk=sidestep?1:p.walk*pace;
      if(d>(low?43:84))continue;
      const look=watch?Math.sin(face-yaw)*.49:near<5?Math.sin(Math.atan2(visitor.x-x,visitor.z-z)-yaw)*.6:0;
      const wave=reduced?0:interest[i]*(event?.leg.kind==='echo'?.44+.48*event.flash:.79+.16*Math.sin(4*time+i));
      const color=i<riverRoutes.length?liveries[i%3]:DISTRICTS[i%4].ink;
      animate(i+3,x,z,yaw,look,walk,phase,wave,time,color,d<(low?10:21),storm);
    }
    // Shopkeepers turn toward the visitor from behind their counters.
    if(Math.abs(eye.x+130)<70)for(const [i,x] of [-110,-124,-136,-150].entries()){
      const s=x>-130?1:-1,z=7.22*s;
      const delta=Math.hypot(eye.x-x,eye.z-z,eye.y);
      if(delta>(low?25:47))continue;
      const watching=Math.hypot(visitor.x-x,visitor.z-z)<6;
      animate(i+15,x,z,s>0?Math.PI:0,watching?THREE.MathUtils.clamp((x-visitor.x)*s*.26,-.79,.79):Math.cos(time+i)*.15,
        0,0,watching&&!reduced?.45*(1+Math.sin(time*1.7)):0,time,0xff7651,delta<14,storm);
    }
    robot.flush();
  };
  return Object.assign(update,{colliders});
}
