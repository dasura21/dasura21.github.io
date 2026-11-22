import * as THREE from 'three';
import {gaitParameters,flightLift,footPath,softMinimum,ease,WALK_DUTY,RUN_DUTY} from './gait.ts';

export interface AvatarMotion {acceleration:number;turnRate:number;lookAhead?:number;grounded?:boolean;verticalVelocity?:number;preparation?:number;airTime?:number;heightAboveGround?:number}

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
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  if (!fleece.length || !shell.length) throw new Error('Character is missing a weather outfit');
  const setStorm = (storm: boolean) => {
    fleece.forEach(node => { node.visible = !storm; });
    shell.forEach(node => { node.visible = storm; });
  };
  setStorm(false);
  let previousTime: number | undefined, phase = 0, gait = 0, lean = 0, turnLean = 0, gaze = 0, runBlend=0;
  const contacts=[new THREE.Vector3(),new THREE.Vector3()];
  const locked=[false,false],contactYaw=[0,0];
  const previousRoot=root.position.clone(),localContact=new THREE.Vector3();
  const parentRotation=new THREE.Quaternion(),footRotation=new THREE.Quaternion();
  const yawRotation=new THREE.Quaternion(),pitchRotation=new THREE.Quaternion();
  const yAxis=new THREE.Vector3(0,1,0),xAxis=new THREE.Vector3(1,0,0);
  const feet=Array.from({length:2},()=>({lateral:0,z:0,height:0,pitch:0,yaw:0}));
  const settleFrom=Array.from({length:2},()=>({lateral:0,z:0,height:0,pitch:0,yaw:0}));
  const resumeFrom=Array.from({length:2},()=>({pitch:0})),resumeWorld=[new THREE.Vector3(),new THREE.Vector3()];
  const resumeLocal=new THREE.Vector3();let resumeAge=1,poseReady=false;
  let needsSettle=false,settling=false,settleTime=0,stopTime=0,firstSettleLeg=0;
  let wasGrounded=true,fallSpeed=0,landingTime=1,landingImpact=0;
  const reset=()=>{
    locked.fill(false);phase=gait=lean=turnLean=gaze=runBlend=0;previousTime=undefined;
    needsSettle=settling=false;settleTime=stopTime=0;wasGrounded=true;fallSpeed=0;landingTime=1;
    previousRoot.copy(root.position);
    resumeAge=1;poseReady=false;
  };
  return {
    root, setStorm,reset,
    animate(time: number, speed: number, traveledDistance?: number, motion?: AvatarMotion) {
      const dt = previousTime === undefined ? 0 : Math.min(.1, Math.max(0, time - previousTime));
      previousTime = time;
      if(root.position.distanceToSquared(previousRoot)>1){locked.fill(false);needsSettle=settling=false;}
      previousRoot.copy(root.position);
      const grounded=motion?.grounded!==false,moved=Math.max(0,traveledDistance??speed*dt);
      const moving=speed>.06||moved>1e-5;
      if(moving&&grounded&&poseReady&&(settling||!needsSettle)){
        resumeAge=0;locked.fill(false);
        const support=(i:number)=>{const foot=feet[i],c=Math.cos(foot.pitch),s=Math.sin(foot.pitch);return foot.height-(.006+.079*c+.048*s+Math.hypot(.020*c,.124*s));};
        // Start on the foot that is already supporting the body, rather than
        // snapping a recovering foot onto an arbitrary old gait phase.
        phase=support(0)<=support(1)?.30:.80;
        for(let i=0;i<2;i++){
          const old=feet[i],c=Math.cos(old.pitch),s=Math.sin(old.pitch);
          resumeFrom[i].pitch=old.pitch;
          resumeWorld[i].set(hips[i].position.x+old.lateral+pelvis.position.x-pelvisSide,old.height,old.z+pelvis.position.z)
            .applyAxisAngle(yAxis,root.rotation.y).add(root.position);
          const oldSupport=.006+.079*c+.048*s+Math.hypot(.020*c,.124*s);
          if(old.height-oldSupport<.008){
            const oldPivot=old.pitch>=0?.048-.172*(1-c)-.079*s:.048+.076*(1-c)-.079*s;
            contacts[i].set(oldPivot*Math.sin(root.rotation.y+old.yaw),0,oldPivot*Math.cos(root.rotation.y+old.yaw))
              .add(resumeWorld[i]);contactYaw[i]=root.rotation.y+old.yaw;locked[i]=true;
          }
        }
      }
      resumeAge=Math.min(1,resumeAge+dt);const resumeBlend=ease(resumeAge/.20);
      if(grounded&&!wasGrounded){landingTime=0;landingImpact=THREE.MathUtils.clamp(fallSpeed*.025,.04,.12);}
      else landingTime+=dt;
      fallSpeed=grounded?0:Math.max(fallSpeed,-(motion?.verticalVelocity??0));wasGrounded=grounded;
      if(moving||!grounded||(motion?.preparation??0)>0){needsSettle=true;settling=false;stopTime=0;}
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
      const target=gaitParameters(speed);
      runBlend=THREE.MathUtils.damp(runBlend,target.run,8,dt);
      const running=runBlend;
      const duty=THREE.MathUtils.lerp(WALK_DUTY,RUN_DUTY,running);
      const stride=THREE.MathUtils.lerp(1.55,2.75,running);
      gait = THREE.MathUtils.damp(gait, walking, 12, dt);
      if(grounded)phase = (phase + moved / stride) % 1;
      // Carry the body forward instead of leaving an upright torso behind the
      // stride. Foot targets below compensate for this pelvis translation.
      pelvis.position.z=pelvisForward+THREE.MathUtils.lerp(.018,.055,running)*gait;
      pelvis.position.x=pelvisSide+Math.sin(phase*Math.PI*2)*THREE.MathUtils.lerp(.008,.014,running)*gait;
      const upper=.44,lower=.425;
      const cushion=(.5+.5*Math.cos((phase-.075)*Math.PI*4))*(1-running)*.018*gait;
      const landing=landingTime<.34?Math.sin(Math.PI*landingTime/.34)**2*landingImpact:0;
      let height=pelvisHeight-.002-THREE.MathUtils.lerp(.016,.105,running)*gait-cushion
        +running*flightLift(phase,duty)*.08*gait+Math.sin(time*1.8)*(1-gait)*.0007
        -(motion?.preparation??0)*.075-landing;
      const air=grounded?0:ease((motion?.airTime??0)/.10)*ease((motion?.heightAboveGround??.5)/.18);
      for (let i = 0; i < 2; i++) {
        const cycle = (phase + i * .5) % 1;
        const path=footPath(cycle,duty,stride,running),planted=path.planted;
        const resting=!moving&&!needsSettle&&!settling;
        const contactZ=resting?-.025:path.z*gait,lift=resting?0:path.lift*gait;
        // Heel strike -> flat support -> toe-off. A single ankle bone rolls
        // the rigid shoe while its actual ellipsoidal outsole stays on ground.
        let pitch=resting?0:path.pitch*gait;
        if(resumeAge<.20)pitch=THREE.MathUtils.lerp(resumeFrom[i].pitch,pitch,resumeBlend);
        const settle=settleFrom[i],u=settling?Math.max(0,Math.min(1,(settleTime-(i===firstSettleLeg?0:.40))/.40)):0;
        const blend=ease(u);
        if(settling)pitch=THREE.MathUtils.lerp(settle.pitch,0,blend);
        pitch=THREE.MathUtils.lerp(pitch,.20,air);
        const c = Math.cos(pitch), s = Math.sin(pitch);
        const support = Math.hypot(.020 * c, .124 * s);
        // Pivot around the heel/toe, not the ellipsoid's instantaneous lowest
        // point. The latter swept the ankle backwards as the heel rose, forcing
        // a rapid knee bend and leaving the body visually behind each step.
        const soleZ=pitch>=0?.048-.172*(1-c)-.079*s:.048+.076*(1-c)-.079*s;
        const ankleHeight = .006 + .079 * c + .048 * s + support;
        let lateral=-(pelvis.position.x-pelvisSide),z=contactZ-(soleZ-.048)-pelvis.position.z,footYaw=0;
        // Store contact in the world, not in the turning torso's coordinates.
        // This preserves a planted shoe during acceleration and direction changes.
        if(!planted||!grounded||settling)locked[i]=false;
        if(planted&&grounded&&!settling&&resumeAge>=.20&&!locked[i]&&moved>.00001){
          contacts[i].set(hips[i].position.x,0,contactZ+.048).applyAxisAngle(yAxis,root.rotation.y).add(root.position);
          contactYaw[i]=root.rotation.y;locked[i]=true;
        }
        if(planted&&locked[i]){
          localContact.copy(contacts[i]).sub(root.position).applyAxisAngle(yAxis,-root.rotation.y);
          footYaw=contactYaw[i]-root.rotation.y;
          lateral=localContact.x-Math.sin(footYaw)*soleZ-hips[i].position.x-(pelvis.position.x-pelvisSide);
          z=localContact.z-Math.cos(footYaw)*soleZ-pelvis.position.z;
          // Very sharp reversals can pull a planted foot beyond anatomical reach.
          // Release for a new step rather than stretching the leg or crossing it.
          if(Math.hypot(lateral,z)>.62||Math.abs(lateral)>.28){
            locked[i]=false;lateral=-(pelvis.position.x-pelvisSide);z=contactZ-(soleZ-.048)-pelvis.position.z;footYaw=0;
          }
        }
        const foot=feet[i];foot.lateral=lateral;foot.z=z;foot.height=ankleHeight+lift;foot.pitch=pitch;foot.yaw=footYaw;
        if(settling){
          foot.z=THREE.MathUtils.lerp(settle.z,-.025,blend)-pelvis.position.z;
          foot.lateral=THREE.MathUtils.lerp(settle.lateral,0,blend)-(pelvis.position.x-pelvisSide);
          const oldC=Math.cos(settle.pitch),oldS=Math.sin(settle.pitch);
          const oldSupport=.006+.079*oldC+.048*oldS+Math.hypot(.020*oldC,.124*oldS);
          const reposition=Math.min(1,Math.hypot(settle.z+.025,settle.lateral)/.08+Math.abs(settle.yaw)/.3);
          foot.height=ankleHeight+Math.max(0,settle.height-oldSupport)*(1-blend)+64*u**3*(1-u)**3*.025*reposition;
          foot.yaw=settle.yaw*(1-blend);
        }
        if(air>0){
          const tuck=.10+.08*(1-Math.min(1,Math.abs(motion?.verticalVelocity??0)/4));
          foot.z=THREE.MathUtils.lerp(foot.z,-.025+(i?-.035:.035)*gait-pelvis.position.z,air);
          foot.lateral=THREE.MathUtils.lerp(foot.lateral,-(pelvis.position.x-pelvisSide),air);
          foot.height=THREE.MathUtils.lerp(foot.height,ankleHeight+tuck,air);foot.yaw*=1-air;
        }
        if(resumeAge<.20&&!locked[i]){
          resumeLocal.copy(resumeWorld[i]).sub(root.position).applyAxisAngle(yAxis,-root.rotation.y);
          foot.z=THREE.MathUtils.lerp(resumeLocal.z-pelvis.position.z,foot.z,resumeBlend);
          foot.lateral=THREE.MathUtils.lerp(resumeLocal.x-hips[i].position.x-(pelvis.position.x-pelvisSide),foot.lateral,resumeBlend);
          foot.height=Math.max(ankleHeight,THREE.MathUtils.lerp(resumeLocal.y,foot.height,resumeBlend));
        }
        // Solve pelvis height BEFORE IK. Keeping a small extension reserve
        // prevents the straight-knee singularity and repeated reach-clamp snaps.
        const extension=THREE.MathUtils.lerp(upper+lower-.00005,.858,gait);
        const ceiling=foot.height+Math.sqrt(Math.max(.01,extension**2-foot.lateral**2-foot.z**2));
        height=softMinimum(height,ceiling,THREE.MathUtils.lerp(.0001,.015,gait));
      }
      pelvis.position.y=height;
      for(let i=0;i<2;i++){
        const foot=feet[i],{lateral,z,pitch}=foot,y=foot.height-height;
        const sagittalY=-Math.hypot(y,lateral);
        const reach = Math.min(upper + lower - .00005, Math.hypot(sagittalY,z));
        const knee = Math.PI - Math.acos(THREE.MathUtils.clamp((upper * upper + lower * lower - reach * reach) / (2 * upper * lower), -1, 1));
        const hip = Math.atan2(-z,-sagittalY) - Math.acos(THREE.MathUtils.clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1));
        hips[i].rotation.set(hip,0,Math.atan2(lateral,-y),'ZYX');
        knees[i].rotation.x=knee;
        parentRotation.copy(hips[i].quaternion).multiply(knees[i].quaternion).invert();
        footRotation.copy(yawRotation.setFromAxisAngle(yAxis,foot.yaw)).multiply(pitchRotation.setFromAxisAngle(xAxis,pitch));
        ankles[i].quaternion.copy(parentRotation.multiply(footRotation));
        // Arms oppose the legs with relaxed elbow flexion, rather than copying
        // the IK hip offset (which pulled both arms behind the body).
        const armPhase=(phase+i*.5)*Math.PI*2+Math.PI/2-.16;
        shoulders[i].rotation.x = Math.sin(armPhase)*THREE.MathUtils.lerp(.28,.65,running)*gait-.05*(1-gait)-air*.25;
        shoulders[i].rotation.z = (i === 0 ? -1 : 1) * gait * (.014 + .032 * (1 + Math.sin(armPhase)));
        elbows[i].rotation.x = -.18-gait*(.15+running*.86-.14*Math.sin(armPhase-.24));
      }
      spine.rotation.set(gait*THREE.MathUtils.lerp(.075,.29,running)+lean+landing*.7,Math.sin(phase*Math.PI*2)*gait*(.065+running*.035)-turnLean*.35+gaze*.22,Math.sin(phase*Math.PI*2)*gait*.012-turnLean);
      // Share the look between the chest and upper neck so the rig can
      // acknowledge a side street ahead of the feet without twisting the hips.
      head.rotation.y = gaze * .55;
      poseReady=true;
    },
    dispose() {
      geometry.forEach(resource => resource.dispose()); materials.forEach(resource => resource.dispose());
      textures.forEach(resource => resource.dispose()); skeletons.forEach(resource => resource.dispose());
      geometry.clear(); materials.clear(); textures.clear(); skeletons.clear();
    },
  };
}
