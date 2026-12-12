import * as THREE from 'three';
import {gaitParameters,footPath,softMinimum,ease,WALK_DUTY,RUN_DUTY,RUN_STRIDE} from './gait.ts';

import {GRAVITY} from './jump.ts';
import type {Footing} from './footing.ts';
export interface Pivot {start:number;angle:number;steps:number;progress:number;}
export interface AvatarMotion { pivot?:Pivot;footing?:Footing; travelX?:number;travelZ?:number;acceleration:number;turnRate:number;stepRate?:number;lookAhead?:number;grounded?:boolean;verticalVelocity?:number;preparation?:number;airTime?:number;heightAboveGround?:number}

// The rigid shoe rolls from heel to toe around a fixed contact. Using
// the lowest point as a pivot instead pulls the ankle back during lift.
function soleHeight(c:number,s:number){
  return .006+.079*c+.048*s+Math.hypot(.020*c,.124*s);
}
function rollPivot(pitch:number,c:number,s:number){
  return pitch>=0?.048-.172*(1-c)-.079*s:.048+.076*(1-c)-.079*s;
}

function innerReach(yaw:number){
  const inward=Math.sin(yaw);
  return 0.061*Math.abs(Math.cos(yaw))+Math.max(0.17*inward,-0.084*inward);
}

// Low-frequency tailoring stays in bind coordinates. It follows the garment
// when skinned and complements the much finer Blender weave normals.
function tailor(m:THREE.MeshStandardMaterial,storm:{value:number}){
  const cloth=/Fleece warm|Rain shell|Charcoal woven/.test(m.name);
  const hair=/hair/.test(m.name),skin=m.name==='Skin warm natural';
  const reflect=m.name==='Shell taped seams';
  const fade=m.name==='Sandy blonde hair',eyes=m.name==='Grey blue iris'||m.name==='Eye ivory';
  if(eyes){
    const sclera=m.name==='Eye ivory';
    m.customProgramCacheKey=()=>sclera?'sclera':'iris';
    m.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 vEye;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\n vEye=position;');
      shader.fragmentShader='varying vec3 vEye;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        // A soft upper lid shadow and falloff toward the tear ducts.
        vec2 p=vec2(abs(vEye.x)-.0326,vEye.y-1.6928);
        float occlusion=.38*smoothstep(-.0028,.004,p.y)+.19*smoothstep(.005,.014,abs(p.x));
        diffuseColor.rgb*=1.-occlusion;
        ${sclera?'if(vEye.z>.09775)diffuseColor.rgb=vec3(1.12,1.16,1.20);':''}
      `);
    };
    return;
  }
  if(!cloth&&!hair&&!skin&&!reflect)return;
  m.customProgramCacheKey=()=>cloth?'outerwear':fade?'hairFade':hair?'blond': skin?'skin':'reflective';
  m.onBeforeCompile=shader=>{
    shader.uniforms.rainLight=storm;
    shader.vertexShader='varying vec3 vRestBody;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vRestBody=position;');
    shader.fragmentShader='varying vec3 vRestBody; uniform float rainLight;\n'+shader.fragmentShader;
    if(fade||skin)shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      // Both sides of the clipper fade meet at the same colour, even when
      // the scalp cutout changes mip levels. The brow uses a separate UV row.
      vec3 q=vRestBody;
      if(q.y>1.60 && abs(q.x)<.078 ${fade?'&& vMapUv.y>.065':''}){
        float edge=1.655+.10*clamp((q.z-.009)/.092,0.,1.)-.012*max(0.,-q.z/.095);
        float h=q.y-edge;
        float t=smoothstep(-.024,.017,h);
        vec3 fuzz=fract(q*vec3(836.3,946.7,687.5));
        float grain=fract(dot(fuzz,fuzz.yzx+2.67)*21.87)-.5;
        float closeUp=1.-smoothstep(.0008,.003,fwidth(h));
        vec3 stubble=vec3(.337,.153,.088)*(1.+.13*grain*closeUp);
        ${fade?`
          float density=smoothstep(.029,.073,h+.005*grain*closeUp+.004*cos(78.*q.x));
          diffuseColor.rgb=mix(stubble,diffuseColor.rgb*.87,density);
        `:`
          // Keep the ears, brow ridge and forehead free of stubble.
          float coverage=t*(1.-smoothstep(.071,.078,abs(q.x)))*(1.-smoothstep(.062,.085,q.z));
          diffuseColor.rgb=mix(diffuseColor.rgb,stubble,coverage);
        `}
      }
    `);
    else if(hair)shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float lock=sin(dot(vRestBody.xz,vec2(433.,239.)));
      diffuseColor.rgb*=mix(vec3(.53,.48,.42),vec3(.81,.77,.72),smoothstep(1.759,1.856,vRestBody.y))*(1.+.14*lock);
    `);
    // Card normals are combed out from the crown on both faces. Reversing
    // them on the backs of double-sided strands produces black peppering.
    if(hair&&!fade)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
      #ifdef DOUBLE_SIDED
        normal *= faceDirection;
      #endif
    `);
    if(cloth)shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 q=vRestBody;
      float cuff=sin(q.y*107.+q.z*27.+q.x*48.);
      float bend=sin(q.y*80.+q.x*12.+q.z*61.+cuff*.85);
      float waist=1.-smoothstep(.025,.139,abs(q.y-1.047));
      float knee=1.-smoothstep(.013,.19,abs(q.y-.52));
      float elbows=smoothstep(.173,.244,abs(q.x))*(1.-smoothstep(.04,.18,abs(q.y-1.15)));
      float fold=max(max(knee,waist),elbows);
      float wrinkle=.18*fold*bend+.049*sin(q.y*33.+q.z*28.+q.x*72.+cuff*.42);
      float ao=(1.-smoothstep(.012,.080,abs(q.y-.944)))*step(q.y,.945);
      float inseam=(1.-smoothstep(.89,.964,q.y))*(1.-smoothstep(.02,.105,abs(q.x)));
      float jacket=step(.946,q.y);
      float armhole=jacket*smoothstep(1.,1.34,q.y)*(1.-smoothstep(.01,.057,abs(abs(q.x)-.192)));
      diffuseColor.rgb*=1.+wrinkle-.205*ao-.16*inseam-.28*armhole;
      // Water beads sit in garment space. A derivative mask fades them out
      // at normal gameplay distance before they can produce specular shimmer.
      if(rainLight>.01){
        vec2 surface=vec2(q.x+.46*q.z,q.y-.73*q.z)*vec2(93.,75.);
        vec2 tile=floor(surface);
        vec2 rand=fract(sin(vec2(dot(tile,vec2(73.,39.)),dot(tile,vec2(4.,86.))))*460.41);
        vec2 p=(fract(surface)-.5-(rand-.5)*.62)*vec2(1.,.95);
        float coverage=1.-smoothstep(.13,.67,max(fwidth(surface.x),fwidth(surface.y)));
        float bead=coverage*step(.43,rand.y)*(1.-smoothstep(.077,.156,length(p)));
        diffuseColor.rgb+=rainLight*bead*(vec3(.061,.086,.116)*smoothstep(-.02,.095,p.y)-.011);
      }
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec3 viewDir=normalize(vViewPosition);
      float facing=clamp(dot(viewDir,normal),0.,1.);
      float edge=pow(1.-facing,2.4);
      vec3 skyBounce=mix(vec3(1.,.83,.62),vec3(.34,.67,1.),rainLight);
      vec3 neonRim=mix(vec3(1.,.60,.29),mix(vec3(.035,.55,1.28),vec3(1.,.207,.37),smoothstep(-.56,.64,normal.x)),rainLight);
      float rimWeight=edge*(.48+.52*max(0.,normal.y));
      ${hair?`totalEmissiveRadiance+=skyBounce*diffuseColor.rgb*.205+neonRim*rimWeight*.061;`:
        skin?`totalEmissiveRadiance+=diffuseColor.rgb*vec3(.185,.161,.15)*(.89+.28*normal.y)+neonRim*rimWeight*.051;`:
        reflect?`totalEmissiveRadiance+=mix(skyBounce,neonRim,.41)*(.28+.47*edge);`:
        `totalEmissiveRadiance+=neonRim*rimWeight*(.128+.24*rainLight)+skyBounce*diffuseColor.rgb*.09;`}
    `);
  };
}

/** Consumes one loaded Blender character; both outfits share anatomy and rig. */
export function createAvatar(template: THREE.Group) {
  const root = template;
  root.name = 'David — Blender character';
  root.rotation.y = Math.PI;
  const bone = (name: string) => {
    const node = root.getObjectByName(name);
    if (!(node instanceof THREE.Bone)) throw new Error(`Character rig is missing ${name}`);
    return node;
  };
  const pelvis = bone('Pelvis'), spine = bone('Spine'), head = bone('Head');
  const hips = [bone('Hip_R'), bone('Hip_L')];
  const knees = [bone('Knee_R'), bone('Knee_L')];
  const ankles = [bone('Ankle_R'), bone('Ankle_L')];
  const shoulders = [bone('Shoulder_R'), bone('Shoulder_L')];
  const elbows = [bone('Elbow_R'), bone('Elbow_L')];
  const wrists = [bone('Wrist_R'), bone('Wrist_L')];
  const rainLight={value:0};
  const face=root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
  const keys=face.morphTargetDictionary,expression=face.morphTargetInfluences;
  // Use a quick close and slower release, with irregular intervals. Derive
  // these from simulation time so pausing, the studio and replays agree.
  const blinkAt=(s:number)=>{
    const t=s%17;
    const age=t-(t>=14.32?14.32:t>=9.74?9.74:t>=6.55?6.55:t>=6.2?6.2:2.05);
    return age>=0&&age<.184?ease(age/.062)*ease((.184-age)/.116):0;
  };
  const pelvisHeight = pelvis.position.y,pelvisForward=pelvis.position.z,pelvisSide=pelvis.position.x;
  const fleece: THREE.Object3D[] = [], shell: THREE.Object3D[] = [];
  const geometry = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>(), skeletons = new Set<THREE.Skeleton>();
  root.traverse(node => {
    if (node.name.startsWith('Outfit_Fleece__')) fleece.push(node);
    if (node.name.startsWith('Outfit_Shell__')) shell.push(node);
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = true; node.receiveShadow = true;
    // Animated bounds otherwise remain in the bind pose and can cull a foot.
    if (node instanceof THREE.SkinnedMesh) { node.frustumCulled = false; skeletons.add(node.skeleton); }
    geometry.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if(!materials.has(material)&&material instanceof THREE.MeshStandardMaterial)tailor(material,rainLight);
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  if (!fleece.length || !shell.length) throw new Error('Character is missing a weather outfit');
  const setStorm = (storm: boolean) => {
    rainLight.value=storm?1:0;
    fleece.forEach(node => { node.visible = !storm; });
    shell.forEach(node => { node.visible = storm; });
  };
  setStorm(false);
  let previousTime: number | undefined, phase = 0, gait = 0, lean = 0, turnLean = 0, gaze = 0, runBlend=0, stepScale=1;
  const wasLocked=[false,false];
  const contacts=[new THREE.Vector3(),new THREE.Vector3()];
  const locked=[false,false],contactYaw=[0,0];
  // Offset the start of recovery from the actual toe-off point on a turn.
  // Keep the correction in world space while the body rotates underneath it.
  const lastPivot=[new THREE.Vector3(),new THREE.Vector3()],correctiveLift=[0,0];
  const releaseOffset=[new THREE.Vector3(),new THREE.Vector3()];
  const releaseAge=[1,1],releaseYaw=[0,0],releaseTime=[.18,.18],earlyRelease=[false,false];
  const travelHeading=new THREE.Vector2(0,0);
  const previousRoot=root.position.clone(),localContact=new THREE.Vector3();
  const parentRotation=new THREE.Quaternion(),footRotation=new THREE.Quaternion();
  const yawRotation=new THREE.Quaternion(),pitchRotation=new THREE.Quaternion();
  const yAxis=new THREE.Vector3(0,1,0),xAxis=new THREE.Vector3(1,0,0);
  const feet=Array.from({length:2},()=>({lateral:0,z:0,height:0,pitch:0,yaw:0}));
  const settleFrom=feet.map(foot=>({...foot}));
  const takeoff=feet.map(foot=>({...foot}));
  let passingShare=.5,opening=0,passAge=1;
  let launchPhase=0,landingShift=0,jumping=false;
  const resumeFrom=Array.from({length:2},()=>({pitch:0})),resumeWorld=[new THREE.Vector3(),new THREE.Vector3()];
  const resumeLocal=new THREE.Vector3();let resumeAge=1,poseReady=false;
  let needsSettle=false,settling=false,settleTime=0,stopTime=0,firstSettleLeg=0;
  let wasGrounded=true,fallSpeed=0,landingTime=1,landingImpact=0;
  let gestureTime=2,leadLeg=0;
  const reset=()=>{
    gestureTime=2;jumping=false;passingShare=.5;opening=0;passAge=1;
    correctiveLift.fill(0);releaseAge.fill(1);earlyRelease.fill(false);locked.fill(false);phase=gait=lean=turnLean=gaze=runBlend=0;previousTime=undefined;
    stepScale=1;needsSettle=settling=false;settleTime=stopTime=0;wasGrounded=true;fallSpeed=0;landingTime=1;
    previousRoot.copy(root.position);travelHeading.set(0,0);
    resumeAge=1;poseReady=false;
  };
  return {
    root, setStorm,reset,solePivots:lastPivot,
    gesture(delay=0){gestureTime=-delay;},
    get phase(){return phase;},
    // Share the available turn between this support and the next. Test the
    // planted ankle in the proposed pelvis frame, before committing the yaw.
    turn(change:number){
      if(!poseReady||Math.abs(change)<.00001)return change;
      let share=1;
      for(let i=0;i<2;i++)if(locked[i]){
        const sign=i?1:-1,f=feet[i];
        const x=hips[i].position.x+f.lateral+pelvis.position.x-pelvisSide;
        const z=f.z+pelvis.position.z;
        if(sign*change*z>0){
          share=Math.min(share,THREE.MathUtils.smoothstep(sign*x,.062,.115));
        }
        if(change*f.yaw<0)share=Math.min(share,1-THREE.MathUtils.smoothstep(Math.abs(f.yaw),.46,.79));
      }
      return change*(.09+.91*share);
    },
    animate(time: number, speed: number, traveledDistance?: number, motion?: AvatarMotion) {
      const dt = previousTime === undefined ? 0 : Math.min(.1, Math.max(0, time - previousTime));
      previousTime = time;
      if(root.position.distanceToSquared(previousRoot)>1){locked.fill(false);releaseAge.fill(1);earlyRelease.fill(false);needsSettle=settling=false;}
      previousRoot.copy(root.position);
      const grounded=motion?.grounded!==false,moved=Math.max(0,traveledDistance??speed*dt);
      const moving=speed>.06||moved>Math.max(1e-5,dt*.012);
      if(moving&&grounded&&poseReady&&(settling||!needsSettle)){
        resumeAge=0;locked.fill(false);releaseAge.fill(1);earlyRelease.fill(false);
        const support=(i:number)=>{const foot=feet[i],c=Math.cos(foot.pitch),s=Math.sin(foot.pitch);return foot.height-soleHeight(c,s);};
        // Start on the foot that is already supporting the body, rather than
        // snapping a recovering foot onto an arbitrary old gait phase.
        phase=support(0)<=support(1)?.30:.80;
        for(let i=0;i<2;i++){
          const old=feet[i],c=Math.cos(old.pitch),s=Math.sin(old.pitch);
          resumeFrom[i].pitch=old.pitch;
          resumeWorld[i].set(hips[i].position.x+old.lateral+pelvis.position.x-pelvisSide,old.height,old.z+pelvis.position.z)
            .applyAxisAngle(yAxis,root.rotation.y).add(root.position);
          const oldSupport=soleHeight(c,s);
          if(old.height-oldSupport<.008){
            const oldPivot=rollPivot(old.pitch,c,s);
            contacts[i].set(oldPivot*Math.sin(root.rotation.y+old.yaw),0,oldPivot*Math.cos(root.rotation.y+old.yaw))
              .add(resumeWorld[i]);contactYaw[i]=root.rotation.y+old.yaw;locked[i]=true;
          }
        }
      }
      resumeAge=Math.min(1,resumeAge+dt);const resumeBlend=ease(resumeAge/.20);
      const velocity=motion?.verticalVelocity??0;
      const age=motion?.airTime??0;
      if(!grounded&&wasGrounded){
        jumping=velocity>0;
        leadLeg=feet[0].z>feet[1].z?0:1;
        launchPhase=phase;
        // Set up a heel plant with the leading leg, even when the last
        // running frame before takeoff was a flight phase.
        landingShift=THREE.MathUtils.euclideanModulo(leadLeg*.5+.028-phase+.5,1)-.5;
        for(let i=0;i<2;i++){
          const from=Object.assign(takeoff[i],feet[i]);
          from.z+=pelvis.position.z;
          from.lateral+=pelvis.position.x-pelvisSide;
          const c=Math.cos(from.pitch),s=Math.sin(from.pitch);
          from.height=Math.max(0,from.height-soleHeight(c,s));
        }
      }
      if(grounded&&!wasGrounded){landingTime=0;landingImpact=THREE.MathUtils.clamp(fallSpeed*.025,.04,.12);}
      else landingTime+=dt;
      fallSpeed=grounded?0:Math.max(fallSpeed,-(motion?.verticalVelocity??0));wasGrounded=grounded;
      if(motion?.pivot){needsSettle=settling=false;stopTime=0;}
      else if(moving||!grounded||(motion?.preparation??0)>0){needsSettle=true;settling=false;stopTime=0;}
      else{
        stopTime+=dt;
        if(needsSettle&&!settling&&stopTime>.07){
          settling=true;settleTime=0;locked.fill(false);
          for(let i=0;i<2;i++){
            Object.assign(settleFrom[i],feet[i]);
            settleFrom[i].z+=pelvis.position.z;settleFrom[i].lateral+=pelvis.position.x-pelvisSide;
          }
          // Bring the airborne or farthest trailing foot in first, then the other.
          const score=(i:number)=>Math.max(0,feet[i].height-.11)*4+Math.abs(settleFrom[i].z+.025);
          firstSettleLeg=score(0)>=score(1)?0:1;
        }
      }
      if(settling){settleTime=Math.min(.80,settleTime+dt);if(settleTime>=.80)needsSettle=false;}
      lean=THREE.MathUtils.damp(lean,THREE.MathUtils.clamp((motion?.acceleration??0)*.012,-.06,.08)*Math.min(1,speed/.5),10,dt);
      turnLean=THREE.MathUtils.damp(turnLean,THREE.MathUtils.clamp((motion?.turnRate??0)*speed*.012,-.085,.085),9,dt);
      gaze = THREE.MathUtils.damp(gaze, THREE.MathUtils.clamp(motion?.lookAhead ?? 0, -.72, .72), 10, dt);
      const walking = Math.min(1, Math.max(0, speed) / 1.2);
      let pathX=0,pathZ=1;
      if(motion?.travelX!==undefined && motion.travelZ!==undefined){
        const response=1-Math.exp(-24*dt);
        travelHeading.x+=(motion.travelX-travelHeading.x)*response;
        travelHeading.y+=(motion.travelZ-travelHeading.y)*response;
        // On a reversal the filtered vector crosses zero before speed catches
        // up. Shorten the free step through that crossing to avoid a whip.
        const threshold=.12+.21*THREE.MathUtils.smoothstep(speed,.22,1.1);
        const length=-softMinimum(-threshold,-travelHeading.length(),.018),yaw=root.rotation.y;
        pathX=(Math.cos(yaw)*travelHeading.x-Math.sin(yaw)*travelHeading.y)/length;
        pathZ=(Math.sin(yaw)*travelHeading.x+Math.cos(yaw)*travelHeading.y)/length;
      }
      const target=gaitParameters(speed);
      runBlend=THREE.MathUtils.damp(runBlend,target.run,8,dt);
      const running=runBlend;
      const duty=THREE.MathUtils.lerp(WALK_DUTY,RUN_DUTY,running);
      const stride=THREE.MathUtils.lerp(target.walkStride,RUN_STRIDE,running);
      gait = THREE.MathUtils.damp(gait, walking, 12, dt);
      // Use shorter, quicker steps while braking or pivoting. The body can
      // turn at nearly zero ground speed; its feet still need to exchange support.
      const turnDemand=Math.min(1,Math.abs(motion?.turnRate??0)/3.4);
      const brakeDemand=Math.min(1,Math.max(0,-(motion?.acceleration??0))/5);
      stepScale=THREE.MathUtils.damp(stepScale,1-.50*Math.max(turnDemand,brakeDemand),20,dt);
      if(grounded)phase=(phase+Math.hypot(moved/(stride*stepScale),Math.abs(motion?.stepRate??motion?.turnRate??0)*dt*.378))%1;
      else if(jumping)phase=(1+launchPhase+landingShift*ease((age-.07)/.31))%1;
      // Carry the body forward instead of leaving an upright torso behind the
      // stride. Foot targets below compensate for this pelvis translation.
      pelvis.position.z=pelvisForward+THREE.MathUtils.lerp(.018,.055,running)*gait;
      pelvis.position.x=pelvisSide+Math.sin(phase*Math.PI*2)*THREE.MathUtils.lerp(.008,.014,running)*gait;
      // Pivot on one planted shoe and step the other around the body.
      // Keep the support foot stationary in world coordinates, even while
      // the pelvis shifts over it and the chest turns toward the speaker.
      const pivot=motion?.pivot;
      const step=pivot?Math.min(pivot.steps-1,Math.floor(pivot.progress)):0;
      const swingLeg=pivot?(step+(pivot.angle>0?1:0))%2:0;
      const uTurn=pivot?pivot.progress-step:0;
      const weight=Math.sin(uTurn*Math.PI)**2;
      pelvis.position.x+=weight*(swingLeg===0?.019:-.019);
      const upper=.44,lower=.425;
      // One continuous load/unload per footfall. Walking rises over the
      // planted leg; running compresses during support and rises toward flight.
      const stepAngle=phase*4*Math.PI;
      const walkY=-.019-.026*Math.cos(stepAngle+.027);
      const runY=-.086-.016*Math.cos(stepAngle-.23);
      // When a second jump uses the landing compression, taper the
      // impact pose before pushing off again instead of stacking two dips.
      if((motion?.preparation??0)>0&&landingTime<.34)landingImpact*=Math.exp(-24*dt);
      const landing=landingTime<.34?Math.sin(Math.PI*landingTime/.34)**2*landingImpact:0;
      let height=pelvisHeight-.002+THREE.MathUtils.lerp(walkY,runY,running)*gait
        +Math.sin(time*1.8)*(1-gait)*.0007-(motion?.preparation??0)*.075-landing;
      const desiredHeight=height;
      // Release the arms before the shoes. Estimate impact from rendered
      // clearance so a late physics tick cannot collapse the entire tuck.
      const gap=Math.max(0,motion?.heightAboveGround??.5);
      const remaining=(Math.sqrt(velocity*velocity+2*GRAVITY*gap)+velocity)/GRAVITY;
      const air=grounded?0:ease(age/.16)*ease(remaining/.245);
      const armAir=grounded?0:ease(age/.23)*ease(remaining/.36);
      const liftBlend=grounded?1:ease(age/.18);
      // Steering stops on the chosen heading. Let the trailing foot ease
      // back under the pelvis instead of snapping the whole stance closed.
      const width=Math.min(1,Math.abs(motion?.stepRate??0)/3.2);
      opening=THREE.MathUtils.damp(opening,width,width>opening?48:24,dt);
      for (let i = 0; i < 2; i++) {
        const cycle = (phase + i * .5) % 1;
        const path=footPath(cycle,duty,stride*stepScale,running);
        // Commit the landing footprint just before impact on sharp course
        // changes. The recovering ankle can then descend onto that fixed point.
        const planted=path.planted||(cycle>.955-.023*turnDemand&&(turnDemand>.08||brakeDemand>.10));
        const resting=!moving&&!needsSettle&&!settling;
        const side=i===0?-1:1,reachX=path.z*pathX;
        const reach=side*reachX>0?.128:.020;
        let contactX=resting?0:reach*Math.tanh(reachX/reach);
        // Bring the stance under the body in a straight line. Open out on
        // a cut to leave room for the planted leg to turn.
        contactX+=side*(.048*opening-(.024+.011*running)*gait*(1-opening));
        const contactZ=resting?-.025:path.z*pathZ,lift=resting?0:path.lift*gait;
        // Heel strike -> flat support -> toe-off. A single ankle bone rolls
        // the rigid shoe while its actual ellipsoidal outsole stays on ground.
        let pitch=resting?0:path.pitch*gait;
        if(resumeAge<.20)pitch=THREE.MathUtils.lerp(resumeFrom[i].pitch,pitch,resumeBlend);
        const settle=settleFrom[i],u=settling?Math.max(0,Math.min(1,(settleTime-(i===firstSettleLeg?0:.40))/.40)):0;
        const blend=ease(u);
        if(settling)pitch=THREE.MathUtils.lerp(settle.pitch,0,blend);
        pitch=THREE.MathUtils.lerp(pitch,i===leadLeg?.095:.29+.20*gait,air);
        const from=takeoff[i];
        if(liftBlend<1)pitch=THREE.MathUtils.lerp(from.pitch,pitch,liftBlend);
        if(pivot)pitch=0;
        const c = Math.cos(pitch), s = Math.sin(pitch);
        const soleZ=rollPivot(pitch,c,s);
        const ankleHeight=soleHeight(c,s);
        let lateral=contactX-(pelvis.position.x-pelvisSide),z=contactZ-(soleZ-.048)-pelvis.position.z,footYaw=0;
        wasLocked[i]=locked[i];
        // Store contact in the world, not in the turning torso's coordinates.
        // This preserves a planted shoe during acceleration and direction changes.
        const restLateral=lateral,restZ=z;
        if(!grounded||settling){locked[i]=false;earlyRelease[i]=false;releaseAge[i]=1;}
        if(!planted)earlyRelease[i]=false;
        if(planted&&grounded&&!settling&&!earlyRelease[i]&&resumeAge>=.20&&!locked[i]&&moved>.00001){
          // Finish the current recovery before planting. Early changes of
          // direction can put the previous footprint off the nominal straight path.
          const remaining=1-ease(releaseAge[i]/releaseTime[i]);
          localContact.copy(releaseOffset[i]).applyAxisAngle(yAxis,-root.rotation.y).multiplyScalar(remaining);
          footYaw=releaseYaw[i]*remaining;
          contacts[i].set(hips[i].position.x+contactX+localContact.x+Math.sin(footYaw)*soleZ,0,
            contactZ+.048+localContact.z+(Math.cos(footYaw)-1)*soleZ).applyAxisAngle(yAxis,root.rotation.y).add(root.position);
          contactYaw[i]=root.rotation.y+footYaw;locked[i]=true;
        }
        if(locked[i]){
          localContact.copy(contacts[i]).sub(root.position).applyAxisAngle(yAxis,-root.rotation.y);
          footYaw=THREE.MathUtils.euclideanModulo(contactYaw[i]-root.rotation.y+Math.PI,2*Math.PI)-Math.PI;
          lateral=localContact.x-Math.sin(footYaw)*soleZ-hips[i].position.x-(pelvis.position.x-pelvisSide);
          z=localContact.z-Math.cos(footYaw)*soleZ-pelvis.position.z;
          const across=(lateral+pelvis.position.x-pelvisSide)*side;
          // A planted shoe cannot be dragged around the other knee as the
          // body turns. Release before it crosses centre or binds the ankle.
          const backup=cycle>.45&&cycle<.7;
          const cutting=(across<-.052||Math.abs(footYaw)>.48)&&(backup||running>.4||across<-.081);
          const needsNewStep=cutting||Math.hypot(lateral,z)>.59;
          if(!planted||needsNewStep){
            locked[i]=false;earlyRelease[i]=planted;
            releaseOffset[i].set(lateral-restLateral,0,z-restZ).applyAxisAngle(yAxis,root.rotation.y);
            releaseAge[i]=0;releaseYaw[i]=footYaw;
            releaseTime[i]=cutting?.127:.18;
          }
        }
        let recoveryLift=0;
        if(releaseAge[i]<releaseTime[i]){
          const remaining=1-ease(releaseAge[i]/releaseTime[i]);
          // Reserve the landing point on a cut while the ankle finishes its arc.
          if(!locked[i]){
            localContact.copy(releaseOffset[i]).applyAxisAngle(yAxis,-root.rotation.y);
            lateral=restLateral+localContact.x*remaining;z=restZ+localContact.z*remaining;
            footYaw=releaseYaw[i]*remaining;
          }
          // A corrective step should clear the ground as it changes direction.
          recoveryLift=.06*Math.min(1,releaseOffset[i].length()/.18)*4*remaining*(1-remaining);
          releaseAge[i]+=dt;
        }
        const foot=feet[i];foot.lateral=lateral;foot.z=z;foot.height=ankleHeight+lift+recoveryLift;foot.pitch=pitch;foot.yaw=footYaw;
        if(settling){
          foot.z=THREE.MathUtils.lerp(settle.z,-.025,blend)-pelvis.position.z;
          foot.lateral=THREE.MathUtils.lerp(settle.lateral,0,blend)-(pelvis.position.x-pelvisSide);
          const oldC=Math.cos(settle.pitch),oldS=Math.sin(settle.pitch);
          const oldSupport=soleHeight(oldC,oldS);
          const reposition=Math.min(1,Math.hypot(settle.z+.025,settle.lateral)/.08+Math.abs(settle.yaw)/.3);
          foot.height=ankleHeight+Math.max(0,settle.height-oldSupport)*(1-blend)+64*u**3*(1-u)**3*.025*reposition;
          foot.yaw=settle.yaw*(1-blend);
        }
        if(air>0){
          const arc=1-Math.min(1,Math.abs(motion?.verticalVelocity??0)/4);
          const lead=i===leadLeg;
          const tuck=.096+.068*arc+(lead?.064+.058*gait:0);
          const stride=(.064+.105*gait)*(lead?1:-1);
          foot.z=THREE.MathUtils.lerp(foot.z,-.025+stride-pelvis.position.z,air);
          foot.lateral=THREE.MathUtils.lerp(foot.lateral,-(pelvis.position.x-pelvisSide),air);
          foot.height=THREE.MathUtils.lerp(foot.height,ankleHeight+tuck,air);foot.yaw*=1-air;
        }
        if(resumeAge<.20&&!locked[i]){
          resumeLocal.copy(resumeWorld[i]).sub(root.position).applyAxisAngle(yAxis,-root.rotation.y);
          foot.z=THREE.MathUtils.lerp(resumeLocal.z-pelvis.position.z,foot.z,resumeBlend);
          foot.lateral=THREE.MathUtils.lerp(resumeLocal.x-hips[i].position.x-(pelvis.position.x-pelvisSide),foot.lateral,resumeBlend);
          foot.height=Math.max(ankleHeight,THREE.MathUtils.lerp(resumeLocal.y,foot.height,resumeBlend));
        }
        if(liftBlend<1){
          // A shoe primed against a riser keeps its actual takeoff pose
          // until visible lift, then follows the knee into the tuck.
          foot.z=THREE.MathUtils.lerp(from.z-pelvis.position.z,foot.z,liftBlend);
          foot.lateral=THREE.MathUtils.lerp(from.lateral-pelvis.position.x+pelvisSide,foot.lateral,liftBlend);
          foot.height=THREE.MathUtils.lerp(ankleHeight+from.height,foot.height,liftBlend);
          foot.yaw=THREE.MathUtils.lerp(from.yaw,foot.yaw,liftBlend);
        }
        if(pivot){
          const {start,angle,steps}=pivot;
          const swing=i===swingLeg;
          const index=swing?THREE.MathUtils.lerp(Math.max(0,step-1),Math.min(steps-1,step+1),ease(uTurn)):step;
          const relative=start+angle*index/(steps-1)-root.rotation.y;
          const c=Math.cos(relative),s=Math.sin(relative),width=hips[i].position.x;
          foot.yaw=relative;
          foot.lateral=width*(c-1)-.025*s-(pelvis.position.x-pelvisSide);
          foot.z=-width*s-.025*c-pelvis.position.z;
          foot.height=ankleHeight+(swing?.062*weight:0);
          locked[i]=false;correctiveLift[i]=0;
        }
      }
      // Solve both ankles before committing either knee. Give each runner
      // room for its toe and heel as it passes a turned support shoe.
      const fixedRight=locked[0]&&wasLocked[0],fixedLeft=locked[1]&&wasLocked[1];
      // At a changeover the incoming shoe can plant on the same frame
      // that the other releases. Carry the previous split through that frame.
      passingShare=fixedRight?0:fixedLeft?1:THREE.MathUtils.damp(passingShare,.5,14,dt);
      // Two planted soles cannot move apart. Ease in their clearance
      // after the rear foot lifts rather than kicking it sideways on release.
      passAge=locked[0]&&locked[1]?0:Math.min(1,passAge+dt/.04);
      if(grounded&&!pivot&&!(fixedRight&&fixedLeft)){
        const [right,left]=feet;
        const gap=hips[1].position.x-hips[0].position.x+left.lateral-right.lateral;
        const across=innerReach(right.yaw)+innerReach(-left.yaw);
        if(gap<across+.016){
          const near=(1-THREE.MathUtils.smoothstep(Math.abs(right.z-left.z),.25,.41))
            *(1-THREE.MathUtils.smoothstep(Math.abs(right.height-left.height),.18,.34));
          const amount=Math.max(0,-softMinimum(0,gap-across,.005))*near*(wasLocked[0]&&wasLocked[1]||passAge>0?ease(passAge):1);
          const share=passingShare;
          right.lateral-=share*amount;
          left.lateral+=(1-share)*amount;
          // Carry a corrected landing into the next frame's world-space lock.
          for(let i=0;i<2;i++)if(locked[i]&&!wasLocked[i]){
            const dx=(i-share)*amount;
            contacts[i].x+=Math.cos(root.rotation.y)*dx;
            contacts[i].z-=Math.sin(root.rotation.y)*dx;
          }
        }
      }
      for(let i=0;i<2;i++){
        const foot=feet[i],cycle=(phase+i*.5)%1;
        const c=Math.cos(foot.pitch),s=Math.sin(foot.pitch);
        const soleZ=rollPivot(foot.pitch,c,s),ankleHeight=soleHeight(c,s);
        // Near the ground, an unplanted foot that must travel sideways needs
        // clearance. Measure the intended sole pivot in world space, including
        // body yaw and the actual restart/stop target, before solving the leg.
        localContact.set(hips[i].position.x+foot.lateral+pelvis.position.x-pelvisSide+Math.sin(foot.yaw)*soleZ,
          0,foot.z+pelvis.position.z+Math.cos(foot.yaw)*soleZ).applyAxisAngle(yAxis,root.rotation.y).add(root.position);
        if(motion?.footing){
          const x=localContact.x,z0=localContact.z;
          const rise=motion.footing.adjust(localContact,root.position,foot.height-ankleHeight,velocity>0);
          foot.height=Math.max(foot.height,ankleHeight+rise);
          const dx=localContact.x-x,dz=localContact.z-z0;
          const c=Math.cos(root.rotation.y),s=Math.sin(root.rotation.y);
          foot.lateral+=dx*c-dz*s;
          foot.z+=dx*s+dz*c;
        }
        const correcting=earlyRelease[i]||Math.abs(motion?.turnRate??0)>.1||settling||resumeAge<.20||Math.abs(motion?.acceleration??0)>.65;
        const pivotSpeed=poseReady&&dt>0?Math.hypot(localContact.x-lastPivot[i].x,localContact.z-lastPivot[i].z)/dt:0;
        const targetClearance=!pivot&&correcting&&!locked[i]&&grounded?Math.min(.050,Math.max(0,pivotSpeed-.2)*.028):0;
        // Anticipate contact before damping. An unlocked shoe may still
        // be sliding sideways at phase zero on a restart. Keep its lift
        // continuous through heel strike and any early horizontal lock.
        const fade=THREE.MathUtils.smoothstep(opening,.08,.55);
        const contactWeight=cycle<duty?ease(cycle/.082):ease((1-.028*fade-cycle)/(.080+.022*fade));
        const clearance=targetClearance*contactWeight;
        correctiveLift[i]=THREE.MathUtils.damp(correctiveLift[i],clearance,clearance>correctiveLift[i]?60:58,dt);
        foot.height=Math.max(foot.height,ankleHeight+correctiveLift[i]);
        lastPivot[i].copy(localContact);lastPivot[i].y+=foot.height-ankleHeight;
        // Solve pelvis height BEFORE IK. Keeping a small extension reserve
        // prevents the straight-knee singularity and repeated reach-clamp snaps.
        const extension=THREE.MathUtils.lerp(upper+lower-.00005,.863+.001*running,gait);
        const verticalReach=Math.sqrt(Math.max(.01,extension**2-foot.lateral**2-foot.z**2));
        if(cycle>=duty && moving && grounded && !settling){
          // Flex the recovering leg as it approaches full extension. Let support
          // control body height while preserving heel strike and toe-off exactly.
          const release=ease((cycle-duty)/.075)*ease((1-cycle)/.075)*resumeBlend;
          const minimumFoot=desiredHeight-verticalReach+.012+.020*running;
          foot.height+=release*(.118+.24*running)*(minimumFoot-softMinimum(minimumFoot,foot.height,.024));
        }
        const ceiling=foot.height+verticalReach;
        height=softMinimum(height,ceiling,THREE.MathUtils.lerp(.0001,.0165+.0035*running,gait));
      }
      pelvis.position.y=height;
      for(let i=0;i<2;i++){
        const foot=feet[i],{lateral,z,pitch}=foot,y=foot.height-height;
        // Solve flexion in a plane directed toward the toe, with a little
        // outward tracking on the inside step. The hips share turning load
        // with the ankles and the knee bends toward the toe during a cut.
        const sign=i===0?-1:1;
        const pole=foot.yaw*.57+sign*(opening*.122+.196*(1-THREE.MathUtils.smoothstep(sign*lateral,-.102,-.026)));
        const c=Math.cos(pole),s=Math.sin(pole);
        const offset=c*lateral-s*z,forward=c*z+s*lateral;
        const sagittalY=-Math.hypot(y,offset);
        const reach = Math.min(upper + lower - .00005, Math.hypot(sagittalY,forward));
        const knee = Math.PI - Math.acos(THREE.MathUtils.clamp((upper * upper + lower * lower - reach * reach) / (2 * upper * lower), -1, 1));
        const hip = Math.atan2(-forward,-sagittalY) - Math.acos(THREE.MathUtils.clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1));
        hips[i].rotation.set(hip,pole,Math.atan2(offset,-y),'YZX');
        knees[i].rotation.x=knee;
        parentRotation.copy(hips[i].quaternion).multiply(knees[i].quaternion).invert();
        footRotation.copy(yawRotation.setFromAxisAngle(yAxis,foot.yaw)).multiply(pitchRotation.setFromAxisAngle(xAxis,pitch));
        ankles[i].quaternion.copy(parentRotation.multiply(footRotation));
        // Arms oppose the legs with relaxed elbow flexion, rather than copying
        // the IK hip offset (which pulled both arms behind the body).
        const armPhase=(phase+i*.5)*Math.PI*2+Math.PI/2-.16;
        shoulders[i].rotation.x = Math.sin(armPhase)*THREE.MathUtils.lerp(.28,.65,running)*gait-.05*(1-gait)-armAir*.25;
        shoulders[i].rotation.z = (i === 0 ? -1 : 1) * gait * (.014 + .032 * (1 + Math.sin(armPhase)));
        elbows[i].rotation.x = -.18-gait*(.15+running*.86-.14*Math.sin(armPhase-.24));
      }
      spine.rotation.set(gait*THREE.MathUtils.lerp(.075,.29,running)+lean+landing*.7,Math.sin(phase*Math.PI*2)*gait*(.065+running*.035)-turnLean*.35+gaze*.22,Math.sin(phase*Math.PI*2)*gait*.012-turnLean);
      // Share the look between the chest and upper neck so the rig can
      // acknowledge a side street ahead of the feet without twisting the hips.
      // Keep the gaze at the horizon as the trunk leans into a sprint.
      // The hands trail the trunk on a turn, with a small inward sweep.
      const idle=1-gait;
      const breathe=Math.sin(time*2.05)*idle;
      const restShift=Math.sin(time*.81+.5)*idle;
      spine.rotation.y+=.024*breathe-.028*idle;
      spine.rotation.z+=.018*restShift+.013*idle;
      head.rotation.y=gaze*.55;
      head.rotation.x=-spine.rotation.x*.74+.017*breathe+landing*.28;
      head.rotation.z=turnLean*.45-spine.rotation.z*.22;
      for(let side=0;side<2;side++){
        const sign=side===0?-1:1;
        const swing=Math.sin((phase+side*.5)*Math.PI*2+Math.PI/2-.16);
        shoulders[side].rotation.y=sign*gait*(.045+.12*running)*(1-swing)*.5-turnLean*.75;
        shoulders[side].rotation.z+=sign*(-.025*idle+.009*breathe+.05*armAir);
        shoulders[side].rotation.x+=idle*(.167+.058*sign)+.028*restShift;
        // Sweep back while loading the jump. As the leading knee drives
        // up, the opposite arm swings forward and the trailing elbow opens.
        const lead=side===leadLeg;
        shoulders[side].rotation.x+=(motion?.preparation??0)*.42;
        shoulders[side].rotation.x=THREE.MathUtils.lerp(shoulders[side].rotation.x,
          lead?.38+.14*gait:-.68-.37*gait,armAir);
        elbows[side].rotation.x-=(.14+.056*sign)*idle+.09*armAir;
        elbows[side].rotation.x=THREE.MathUtils.lerp(elbows[side].rotation.x,lead?-.83:-1.18,armAir);
        wrists[side].rotation.set(.128*idle-.084*gait*swing+.079*running,sign*(.16+.13*gait+.12*running),sign*(.049+.017*breathe-.059*running));

      }
      gestureTime+=dt;
      if(keys&&expression){
        expression[keys.Blink]=blinkAt(time);
        expression[keys.Grip]=.18+.115*gait+.64*gait*running;
        expression[keys.Smile]=.13+.09*idle+.74*ease(gestureTime/.29)*ease((1.7-gestureTime)/.63);
      }
      if(gestureTime<1.05){
        const reach=ease(gestureTime/.32)*ease((1.05-gestureTime)/.39)*(1-.85*gait);
        shoulders[0].rotation.x-=reach*1.00;
        shoulders[0].rotation.z-=reach*.22;
        elbows[0].rotation.x-=reach*(.75+.13*Math.sin(gestureTime*12));
        wrists[0].rotation.z+=reach*Math.sin(gestureTime*17)*.38;
        wrists[0].rotation.y-=reach*.66;
        head.rotation.x+=reach*.12;
        spine.rotation.y+=reach*.14;
      }
      poseReady=true;
    },
    dispose() {
      geometry.forEach(resource => resource.dispose()); materials.forEach(resource => resource.dispose());
      textures.forEach(resource => resource.dispose()); skeletons.forEach(resource => resource.dispose());
      geometry.clear(); materials.clear(); textures.clear(); skeletons.clear();
    },
  };
}
