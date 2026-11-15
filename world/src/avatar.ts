import * as THREE from 'three';
import {gaitParameters,flightLift,footPath,softMinimum,WALK_DUTY,RUN_DUTY} from './gait.ts';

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
  const pelvis = bone('Pelvis'), spine = bone('Spine');
  const hips = [bone('Hip_R'), bone('Hip_L')];
  const knees = [bone('Knee_R'), bone('Knee_L')];
  const ankles = [bone('Ankle_R'), bone('Ankle_L')];
  const shoulders = [bone('Shoulder_R'), bone('Shoulder_L')];
  const elbows = [bone('Elbow_R'), bone('Elbow_L')];
  const pelvisHeight = pelvis.position.y,pelvisForward=pelvis.position.z;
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
  let previousTime: number | undefined, phase = 0, gait = 0, lean = 0, turnLean = 0, runBlend=0;
  const contacts=[new THREE.Vector3(),new THREE.Vector3()];
  const locked=[false,false],contactYaw=[0,0];
  const previousRoot=root.position.clone(),localContact=new THREE.Vector3();
  const parentRotation=new THREE.Quaternion(),footRotation=new THREE.Quaternion();
  const yawRotation=new THREE.Quaternion(),pitchRotation=new THREE.Quaternion();
  const yAxis=new THREE.Vector3(0,1,0),xAxis=new THREE.Vector3(1,0,0);
  const feet=Array.from({length:2},()=>({lateral:0,z:0,height:0,pitch:0,yaw:0}));
  return {
    root, setStorm,
    animate(time: number, speed: number, traveledDistance?: number, motion?: {acceleration:number;turnRate:number}) {
      const dt = previousTime === undefined ? 0 : Math.min(.1, Math.max(0, time - previousTime));
      previousTime = time;
      if(root.position.distanceToSquared(previousRoot)>1)locked.fill(false);
      previousRoot.copy(root.position);
      lean=THREE.MathUtils.damp(lean,THREE.MathUtils.clamp((motion?.acceleration??0)*.012,-.06,.08),10,dt);
      turnLean=THREE.MathUtils.damp(turnLean,THREE.MathUtils.clamp((motion?.turnRate??0)*speed*.012,-.085,.085),9,dt);
      const walking = Math.min(1, Math.max(0, speed) / 1.2);
      const target=gaitParameters(speed);
      runBlend=THREE.MathUtils.damp(runBlend,target.run,8,dt);
      const running=runBlend;
      const duty=THREE.MathUtils.lerp(WALK_DUTY,RUN_DUTY,running);
      const stride=THREE.MathUtils.lerp(1.55,2.75,running);
      gait = THREE.MathUtils.damp(gait, walking, 12, dt);
      phase = (phase + Math.max(0, traveledDistance ?? speed * dt) / stride) % 1;
      // Carry the body forward instead of leaving an upright torso behind the
      // stride. Foot targets below compensate for this pelvis translation.
      pelvis.position.z=pelvisForward+THREE.MathUtils.lerp(.018,.035,running)*gait;
      const upper=.44,lower=.425;
      let height=pelvisHeight-THREE.MathUtils.lerp(.018,.145,running)*gait
        +running*flightLift(phase,duty)*.045*gait+Math.sin(time*1.8)*(1-gait)*.001;
      for (let i = 0; i < 2; i++) {
        const cycle = (phase + i * .5) % 1;
        const path=footPath(cycle,duty,stride,running),planted=path.planted;
        const contactZ=path.z*gait,lift=path.lift*gait;
        // Heel strike -> flat support -> toe-off. A single ankle bone rolls
        // the rigid shoe while its actual ellipsoidal outsole stays on ground.
        const pitch=path.pitch*gait;
        const c = Math.cos(pitch), s = Math.sin(pitch);
        const support = Math.hypot(.020 * c, .124 * s);
        // Pivot around the heel/toe, not the ellipsoid's instantaneous lowest
        // point. The latter swept the ankle backwards as the heel rose, forcing
        // a rapid knee bend and leaving the body visually behind each step.
        const soleZ=pitch>=0?.048-.172*(1-c)-.079*s:.048+.076*(1-c)-.079*s;
        const ankleHeight = .006 + .079 * c + .048 * s + support;
        let lateral=0,z=contactZ-(soleZ-.048)-pelvis.position.z,footYaw=0;
        // Store contact in the world, not in the turning torso's coordinates.
        // This preserves a planted shoe during acceleration and direction changes.
        if(!planted)locked[i]=false;
        if(planted&&!locked[i]&&(traveledDistance??speed*dt)>.00001){
          contacts[i].set(hips[i].position.x,0,contactZ+.048).applyAxisAngle(yAxis,root.rotation.y).add(root.position);
          contactYaw[i]=root.rotation.y;locked[i]=true;
        }
        if(planted&&locked[i]){
          localContact.copy(contacts[i]).sub(root.position).applyAxisAngle(yAxis,-root.rotation.y);
          footYaw=contactYaw[i]-root.rotation.y;
          lateral=localContact.x-Math.sin(footYaw)*soleZ-hips[i].position.x;
          z=localContact.z-Math.cos(footYaw)*soleZ-pelvis.position.z;
          // Very sharp reversals can pull a planted foot beyond anatomical reach.
          // Release for a new step rather than stretching the leg or crossing it.
          if(Math.hypot(lateral,z)>.62||Math.abs(lateral)>.28){
            locked[i]=false;lateral=0;z=contactZ-(soleZ-.048)-pelvis.position.z;footYaw=0;
          }
        }
        const foot=feet[i];foot.lateral=lateral;foot.z=z;foot.height=ankleHeight+lift;foot.pitch=pitch;foot.yaw=footYaw;
        // Solve pelvis height BEFORE IK. Keeping a small extension reserve
        // prevents the straight-knee singularity and repeated reach-clamp snaps.
        const extension=THREE.MathUtils.lerp(upper+lower-.00005,.858,gait);
        const ceiling=foot.height+Math.sqrt(Math.max(.01,extension**2-lateral**2-z**2));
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
        shoulders[i].rotation.x = Math.sin((phase+i*.5) * Math.PI * 2 + Math.PI / 2) * THREE.MathUtils.lerp(.30,.65,running) * gait;
        elbows[i].rotation.x = -.08 - gait * (.16 + running * 1.03);
      }
      spine.rotation.set(gait*THREE.MathUtils.lerp(.075,.16,running)+lean,Math.sin(phase*Math.PI*2)*gait*(.04+running*.025)-turnLean*.35,Math.sin(phase*Math.PI*2)*gait*.012-turnLean);
    },
    dispose() {
      geometry.forEach(resource => resource.dispose()); materials.forEach(resource => resource.dispose());
      textures.forEach(resource => resource.dispose()); skeletons.forEach(resource => resource.dispose());
      geometry.clear(); materials.clear(); textures.clear(); skeletons.clear();
    },
  };
}
