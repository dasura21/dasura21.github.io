import * as THREE from 'three';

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
  const head = bone('Head');
  const hips = [bone('Hip_R'), bone('Hip_L')];
  const knees = [bone('Knee_R'), bone('Knee_L')];
  const ankles = [bone('Ankle_R'), bone('Ankle_L')];
  const shoulders = [bone('Shoulder_R'), bone('Shoulder_L')];
  const elbows = [bone('Elbow_R'), bone('Elbow_L')];
  const pelvisHeight = pelvis.position.y;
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
  let previousTime: number | undefined, phase = 0, gait = 0, lean = 0, turnLean = 0;
  const contacts=[new THREE.Vector3(),new THREE.Vector3()];
  const locked=[false,false],contactYaw=[0,0];
  const previousRoot=root.position.clone(),localContact=new THREE.Vector3();
  const parentRotation=new THREE.Quaternion(),footRotation=new THREE.Quaternion();
  const yawRotation=new THREE.Quaternion(),pitchRotation=new THREE.Quaternion();
  const yAxis=new THREE.Vector3(0,1,0),xAxis=new THREE.Vector3(1,0,0);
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
      const running = THREE.MathUtils.clamp((speed - 2.2) / 2.4, 0, 1);
      gait = THREE.MathUtils.damp(gait, walking, 12, dt);
      // Distance drives cadence. Shorter ground contact at a run leaves a
      // flight interval without forcing the legs to cycle four times a second.
      const stride = THREE.MathUtils.lerp(1.48, 2.62, running);
      const supportFraction = THREE.MathUtils.lerp(.54, .32, running);
      const span = stride * supportFraction / 2;
      phase = (phase + Math.max(0, traveledDistance ?? speed * dt) / stride) % 1;
      // Lower the hips at double support; rise over the planted leg. This keeps
      // the stride inside the actual rig's reach instead of silently clamping
      // overextended legs and sliding their feet along the pavement.
      const drop = THREE.MathUtils.lerp(.115, .135, running) * gait;
      const bob = (1 - Math.cos(phase * Math.PI * 4)) * .030 * gait;
      pelvis.position.y = pelvisHeight - drop + bob + Math.sin(time * 1.8) * (1 - gait) * .001;
      // A stopped stance can remain staggered. Keep a little knee flexion so
      // blending back to idle does not lift the hips beyond the planted leg.
      for(let i=0;i<2;i++)if(locked[i]){
        localContact.copy(contacts[i]).sub(root.position).applyAxisAngle(yAxis,-root.rotation.y);
        const yaw=contactYaw[i]-root.rotation.y;
        const x=localContact.x-Math.sin(yaw)*.048-hips[i].position.x,z=localContact.z-Math.cos(yaw)*.048;
        if(Math.hypot(x,z)<.4)pelvis.position.y=Math.min(pelvis.position.y,.1+Math.sqrt(.86**2-x*x-z*z));
      }
      for (let i = 0; i < 2; i++) {
        const cycle = (phase + i * .5) % 1, planted = cycle < supportFraction;
        const stance = cycle / supportFraction, swing = (cycle - supportFraction) / (1 - supportFraction);
        const contactZ = (planted ? span * (1 - stance * 2)
          : THREE.MathUtils.lerp(-span, span, swing * swing * (3 - 2 * swing))) * gait;
        const lift = planted ? 0 : Math.sin(swing * Math.PI) ** 1.45 * (1 + .2 * Math.cos(swing * Math.PI)) * THREE.MathUtils.lerp(.11, .19, running) * gait;
        // Heel strike -> flat support -> toe-off. A single ankle bone rolls
        // the rigid shoe while its actual ellipsoidal outsole stays on ground.
        const pitch = (planted ? (stance < .22 ? -.12 * (1 - stance / .22)
          : stance > .72 ? .24 * (stance - .72) / .28 : 0)
          : THREE.MathUtils.lerp(.24, -.12, swing)) * gait;
        const c = Math.cos(pitch), s = Math.sin(pitch);
        const support = Math.hypot(.020 * c, .124 * s);
        const soleZ = -.079 * s + .048 * c + (.124 ** 2 - .020 ** 2) * s * c / support;
        const ankleHeight = .006 + .079 * c + .048 * s + support;
        let lateral=0,z=contactZ-(soleZ-.048),footYaw=0;
        const y=ankleHeight+lift-pelvis.position.y;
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
          z=localContact.z-Math.cos(footYaw)*soleZ;
          // Very sharp reversals can pull a planted foot beyond anatomical reach.
          // Release for a new step rather than stretching the leg or crossing it.
          if(Math.hypot(lateral,y,z)>.864||Math.abs(lateral)>.28){
            locked[i]=false;lateral=0;z=contactZ-(soleZ-.048);footYaw=0;
          }
        }
        const upper = .44, lower = .425;
        const sagittalY=-Math.hypot(y,lateral);
        const reach = Math.min(upper + lower - .00005, Math.hypot(sagittalY,z));
        const knee = Math.PI - Math.acos(THREE.MathUtils.clamp((upper * upper + lower * lower - reach * reach) / (2 * upper * lower), -1, 1));
        const hip = Math.atan2(-z,-sagittalY) - Math.acos(THREE.MathUtils.clamp((upper * upper + reach * reach - lower * lower) / (2 * upper * reach), -1, 1));
        hips[i].rotation.set(hip,0,Math.atan2(lateral,-y),'ZYX');
        knees[i].rotation.x=knee;
        parentRotation.copy(hips[i].quaternion).multiply(knees[i].quaternion).invert();
        footRotation.copy(yawRotation.setFromAxisAngle(yAxis,footYaw)).multiply(pitchRotation.setFromAxisAngle(xAxis,pitch));
        ankles[i].quaternion.copy(parentRotation.multiply(footRotation));
        // Arms oppose the legs with relaxed elbow flexion, rather than copying
        // the IK hip offset (which pulled both arms behind the body).
        shoulders[i].rotation.x = Math.cos(cycle * Math.PI * 2 - .14) * (.28 + running * .25) * gait;
        const backswing = .5 + .5 * Math.cos(cycle * Math.PI * 2 - .38);
        elbows[i].rotation.x = -.10 - gait * (.09 + .23 * (1-backswing) + running * .62);
        shoulders[i].rotation.z = (i === 0 ? -1 : 1) * (.018 + gait * backswing * .035);
      }
      spine.rotation.set(running*gait*.045+lean,Math.cos(phase*Math.PI*2-.22)*gait*(.065+running*.04)-turnLean*.35,Math.sin(phase*Math.PI*2)*gait*.012-turnLean);
      // Keep the gaze level as the shoulders counter-rotate. A small
      // head lead makes a directional change legible before the root settles.
      head.rotation.set(-spine.rotation.x*.55, -spine.rotation.y*.65 + turnLean*.8, -spine.rotation.z*.7);
    },
    dispose() {
      geometry.forEach(resource => resource.dispose()); materials.forEach(resource => resource.dispose());
      textures.forEach(resource => resource.dispose()); skeletons.forEach(resource => resource.dispose());
      geometry.clear(); materials.clear(); textures.clear(); skeletons.clear();
    },
  };
}
