import * as THREE from 'three';
import type Rapier from '@dimforge/rapier3d-compat';
import { SPAWN, type CollisionBox } from './contracts.ts';
import { PlayerInput, movementVector } from './input.ts';
import {Footing,pavingHeight} from './footing.ts';
import {cluster} from './scenery.ts';
import { createAvatar,type AvatarMotion } from './avatar.ts';
import {GRAVITY,JUMP_SPEED,PREPARATION_TIME,jumpPreparation} from './jump.ts';

const capsuleRadius = 0.29;
const capsuleHalfHeight = 0.65;
const capsuleCentre = capsuleRadius + capsuleHalfHeight;
const fixedStep = 1 / 60;
type TravelSample=(position:THREE.Vector3,grounded:boolean,seconds:number)=>void;
let initialized: Promise<typeof Rapier> | undefined;
export function initPhysics(){
  return initialized??=import('@dimforge/rapier3d-compat').then(async({default:engine})=>{
    await engine.init();
    return engine;
  });
}

function headingError(yaw: number, x: number, z: number) {
  const angle = Math.atan2(x, z) - yaw;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Shared by the browser controller and headless physics regression tests. */
export const RIVER_ENTRY:[number,number,number]=[10.8,0,-7.74];
export async function createMotor(colliders: CollisionBox[], smoothMovement = false, spawn=SPAWN) {
  const RAPIER=await initPhysics();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = fixedStep;
  // Infinite support survives district recycling; vertical movement is swept,
  // rather than pinning height or teleporting a visual-only jumping mesh.
  world.createCollider(new RAPIER.ColliderDesc(new RAPIER.HalfSpace({x:0,y:1,z:0})).setTranslation(0,spawn[1]+.015,0));
  let activeBoxes: CollisionBox[] | undefined;
  let environmentColliders: Rapier.Collider[] = [];
  const treads:{box:CollisionBox;collider:Rapier.Collider}[]=[];
  let dynamicColliders:{box:CollisionBox;collider:Rapier.Collider;half:{x:number;y:number;z:number};translation:{x:number;y:number;z:number}}[]=[];
  const syncDynamicColliders=()=>{
    let changed=false;
    for(const item of dynamicColliders){
      const [x,y,z]=item.box.center,t=item.translation;
      const h=item.half,size=item.box.half;
      if(Math.abs(h.x-size[0])>.002||Math.abs(h.z-size[2])>.002){
        h.x=size[0];h.z=size[2];item.collider.setHalfExtents(h);changed=true;
      }
      if(t.x===x&&t.y===y&&t.z===z)continue;
      t.x=x;t.y=y;t.z=z;item.collider.setTranslation(t);changed=true;
    }
    // Rapier refreshes its broad phase during step. Reuse the moving road
    // colliders; rebuilding every static building each frame would be costly.
    if(changed)world.step();
  };
  const setColliders = (boxes: CollisionBox[]) => {
    if (boxes === activeBoxes) return;
    for (const collider of environmentColliders) world.removeCollider(collider, false);
    dynamicColliders=[];treads.length=0;
    environmentColliders=boxes.map(box=>{
      const collider=world.createCollider(RAPIER.ColliderDesc.cuboid(...box.half).setTranslation(...box.center));
      if(box.tread)treads.push({box,collider});
      if(box.dynamic)dynamicColliders.push({box,collider,half:{x:box.half[0],y:box.half[1],z:box.half[2]},translation:{x:box.center[0],y:box.center[1],z:box.center[2]}});
      return collider;
    });
    activeBoxes = boxes;
    // Refresh the broad phase before the character's next sweep.
    world.step();
  };
  setColliders(colliders);
  const groundCentre = spawn[1] + capsuleCentre + 0.03;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn[0], groundCentre, spawn[2]));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(capsuleHalfHeight, capsuleRadius), body);
  const controller = world.createCharacterController(0.015);
  controller.disableAutostep();
  controller.disableSnapToGround();
  controller.setSlideEnabled(true);
  world.step();
  const position = new THREE.Vector3(...spawn);
  let accumulator = 0;
  const sync = () => {
    const p = body.translation();
    position.set(p.x, p.y - capsuleCentre, p.z);
  };
  sync();
  const previousPosition = position.clone();
  const renderPosition = position.clone();
  const velocity = new THREE.Vector2();
  const desiredVelocity = new THREE.Vector2();
  const velocityChange = new THREE.Vector2();
  const slide=new THREE.Vector2();
  let slideFloor=0;
  // A repeated downward sweep against an almost coplanar box can return
  // zero *horizontal* motion. Only ignore the tread already underfoot,
  // while the entire proposed path stays on its flat top. Edges, other
  // risers, moving traffic and ceilings still go through Rapier.
  function treadUnderfoot(dx:number,dz:number){
    for(const {box:{center:[x,y,z],half:[w,h,d]},collider:base} of treads){
      if(Math.abs(position.y-y-h-.015)>.002)continue;
      if(Math.max(Math.abs(position.x-x),Math.abs(position.x+dx-x))>w-.08)continue;
      if(Math.max(Math.abs(position.z-z),Math.abs(position.z+dz-z))<=d-.08)return base;
    }
  }
  // Rapier predicts ground within a small distance of the moving capsule.
  // Only accept a new landing when the contact skin actually reaches the
  // ground or a box top. Otherwise the next tick would discard fall speed.
  function supportedAt(px:number,centre:number,pz:number){
    if(centre<=groundCentre+.002)return true;
    const top=centre-capsuleCentre-.015;
    if(activeBoxes)for(const {center:[x,y,z],half:[w,h,d]} of activeBoxes){
      if(Math.abs(top-y-h)>.002)continue;
      if(Math.abs(px-x)<=w+.03&&Math.abs(pz-z)<=d+.03)return true;
    }
    return false;
  }
  const atRest={x:0,y:0,z:0};
  // Accept one fresh press during the last nine simulation ticks (150 ms) of
  // descent. A held key never repeats and this never grants an air jump.
  let queuedTicks=0,loadTime=PREPARATION_TIME;
  let grounded=true,verticalVelocity=0,airTime=0,preparing=false,preparationElapsed=0,groundHeight=position.y;
  function jump(){
    if(!grounded||preparing)return false;
    preparing=true;preparationElapsed=0;
    // The knees are already flexing on a landing. Reuse part of that
    // compression instead of making the player squat a second time.
    loadTime=queuedTicks>0?.10:PREPARATION_TIME;
    queuedTicks=0;
    return true;
  }
  function requestJump(){
    if(!jump()&&!grounded&&verticalVelocity<0)queuedTicks=9;
  }
  const stop = () => {
    queuedTicks=0;
    velocity.set(0, 0);
    accumulator = 0;
    previousPosition.copy(position);
    renderPosition.copy(position);
    preparing=false;preparationElapsed=0;
  };
  return {
    position,
    renderPosition,
    setColliders,
    stop,
    get grounded(){return grounded;},
    // Align the jump pose with the interpolated root rather than
    // alternating two identical arm/ankle poses on faster displays.
    get verticalVelocity(){return verticalVelocity+GRAVITY*Math.min(airTime,fixedStep-accumulator);},
    get airTime(){return Math.max(0,airTime+accumulator-fixedStep);},
    get preparation(){
      return preparing||(!grounded&&airTime===0&&verticalVelocity>0)
        ?jumpPreparation((preparationElapsed+accumulator-fixedStep)*PREPARATION_TIME/loadTime)*loadTime/PREPARATION_TIME:0;
    },
    get heightAboveGround(){return Math.max(0,renderPosition.y-groundHeight);},
    jump,requestJump,
    update(dt: number, velocityX: number, velocityZ: number, sample?:TravelSample) {
      syncDynamicColliders();
      // Never catch up an entire background-tab interval in one frame.
      accumulator += Math.min(0.1, Math.max(0, dt));
      while (accumulator + 1e-8 >= fixedStep) {
        previousPosition.copy(position);
        desiredVelocity.set(velocityX, velocityZ);
        if (smoothMovement) {
          // Integrate acceleration on the physics clock, not the display clock.
          // Vector acceleration also brakes a reversal before changing direction.
          const braking = desiredVelocity.lengthSq() < velocity.lengthSq() || desiredVelocity.dot(velocity) < 0;
          // Give a sprint a firmer initial brake, then ease back to the
          // walking stop. No change to launch, contacts or cruising speed.
          const acceleration=braking?9+4*THREE.MathUtils.smoothstep(velocity.lengthSq(),2.9,9):6;
          velocityChange.subVectors(desiredVelocity, velocity).clampLength(0, acceleration * fixedStep);
          velocity.add(velocityChange);
        } else velocity.copy(desiredVelocity);
        // Keep the tangent free and clear the failed landing at a walking pace.
        if(grounded||position.y<slideFloor)slide.set(0,0);
        if(slide.lengthSq()){
          velocity.addScaledVector(slide,Math.max(0,1-velocity.dot(slide)));
        }
        let launch=false,dy=0;
        if(preparing){
          // A downward support probe also avoids Rapier's degenerate zero-
          // length sweep while preparing a stationary jump.
          dy=-.002;
          preparationElapsed+=fixedStep;
          if(preparationElapsed+1e-8>=loadTime){preparing=false;launch=true;verticalVelocity=JUMP_SPEED;airTime=0;}
        }else{
          dy=verticalVelocity*fixedStep-.5*GRAVITY*fixedStep**2;
          verticalVelocity-=GRAVITY*fixedStep;
        }
        let dx=velocity.x*fixedStep,dz=velocity.y*fixedStep;
        if(!grounded&&dy<0){
          // After missing the top of a riser the rounded lower capsule can
          // hang on its corner. Keep the side clear so gravity can carry
          // the shoes down to the actual tread; tangential motion is free.
          const margin=capsuleRadius+.016;
          for(const {box:{center:[x,y,z],half:[w,h,d]}} of treads){
            if(position.y>y+h-.06)continue;
            const px=position.x-x,pz=position.z-z;
            const gapX=Math.abs(px)-w,gapZ=Math.abs(pz)-d;
            if(gapZ<0&&gapX>=margin&&gapX+dx*Math.sign(px)<margin)dx=(margin-gapX)*Math.sign(px);
            if(gapX<0&&gapZ>=margin&&gapZ+dz*Math.sign(pz)<margin)dz=(margin-gapZ)*Math.sign(pz);
          }
        }
        const support=grounded&&dy<=0?treadUnderfoot(dx,dz):undefined;
        let delta=atRest;
        if(!support||Math.abs(dx)+Math.abs(dz)>1e-7){
          controller.computeColliderMovement(collider,{x:dx,y:support?0:dy,z:dz},undefined,undefined,
            support?other=>other.handle!==support.handle:undefined);
          delta=controller.computedMovement();
        }
        // Do not accumulate speed into a wall while the capsule is blocked.
        if (smoothMovement) velocity.set(delta.x / fixedStep, delta.z / fixedStep);
        const p = body.translation();
        let nextY=support?p.y:Math.max(groundCentre,p.y+delta.y);
        if(!launch){
          // A shallow side scrape can trim an upward sweep by a fraction
          // of a millimetre. Cancel lift only on an overhead contact.
          if(dy>0&&delta.y<dy-1e-5){
            for(let i=0;i<controller.numComputedCollisions();i++){
              const collision=controller.computedCollision(i);
              if(collision&&collision.normal1.y<-.25){verticalVelocity=0;break;}
            }
          }
          const contact=!!support||nextY<=groundCentre+1e-6||controller.computedGrounded();
          grounded=dy<=0&&contact&&(!!support||supportedAt(p.x+delta.x,nextY,p.z+delta.z));
          if(grounded){
            verticalVelocity=0;airTime=0;
            // Remove the controller's sub-millimetre support nudge on the
            // infinite pavement only; never snap an airborne body or prop top.
            if(Math.abs(nextY-groundCentre)<.0002)nextY=groundCentre;
          }else{
            // The capsule can balance on a rounded corner outside the flat
            // support. If the sweep blocked most of the fall, keep only the
            // descent that actually happened. Otherwise gravity builds up
            // for seconds and Rapier redirects it sideways on stick release.
            if(dy<0&&delta.y>dy*.5){
              verticalVelocity=Math.min(0,delta.y/fixedStep);
              for(let i=0;i<controller.numComputedCollisions();i++){
                const n=controller.computedCollision(i)?.normal1;
                if(!n||n.y<.08||n.y>.9985)continue;
                // Apply the next correction through the ordinary collision
                // sweep. Upright walls and flat floors need no outward slide.
                slide.set(n.x,n.z).normalize();
                slideFloor=position.y-.19;
                break;
              }
            }
            airTime+=fixedStep;
          }
        }else grounded=false;
        body.setNextKinematicTranslation({ x: p.x + delta.x, y: nextY, z: p.z + delta.z });
        world.step();
        sync();
        if(grounded)groundHeight=position.y;
        if(queuedTicks>0){
          if(grounded)jump();
          else queuedTicks--;
        }
        accumulator = Math.max(0, accumulator - fixedStep);
        // A slow frame can contain a touchdown followed by several walking
        // ticks. Score the contact before that extra travel changes the result.
        sample?.(position,grounded,fixedStep);
      }
      // Present between the two most recent fixed states, one simulation tick
      // behind. Rendering the current state directly causes alternating 0/full
      // steps on 120 Hz displays. Interpolation never extrapolates past a wall.
      renderPosition.lerpVectors(previousPosition, position, accumulator / fixedStep);
    },
    reset(place?:{x:number;z:number}) {
      const p = { x: place?.x??spawn[0], y: groundCentre, z: place?.z??spawn[2] };
      // Start a raised checkpoint on the same contact skin Rapier uses
      // for a real landing. The visual wood cap is handled by Footing.
      if(place&&activeBoxes)for(const box of activeBoxes){
        if(!box.tread)continue;
        const [x,y,z]=box.center,[w,h,d]=box.half;
        if(Math.abs(p.x-x)+capsuleRadius<w&&Math.abs(p.z-z)+capsuleRadius<d)
          p.y=Math.max(p.y,capsuleCentre+y+h+.015);
      }
      body.setTranslation(p, true);
      body.setNextKinematicTranslation(p);
      world.step();
      accumulator = 0;
      sync();
      previousPosition.copy(position);
      renderPosition.copy(position);
      velocity.set(0, 0);
      queuedTicks=0;verticalVelocity=0;grounded=true;preparing=false;preparationElapsed=airTime=0;groundHeight=position.y;
    },
    dispose() { world.free(); },
  };
}

export interface PlayerController {
  position: THREE.Vector3;
  /** Smooth presentation position; `position` remains authoritative physics. */
  renderPosition: THREE.Vector3;
  readonly heading: number;
  readonly speed:number;
  readonly intent:Readonly<{x:number;z:number}>;
  readonly phase:number;
  readonly grounded:boolean;
  readonly facing:number;
  gesture(target?:{x:number;z:number}):void;
  update(dt: number, time: number, sample?:TravelSample, northUp?:boolean): void;
  setEnabled(enabled: boolean): void;
  setPassenger(aboard:boolean):void;
  reset(place?:{x:number;z:number;yaw:number;pitch?:number}): void;
  setRunning(running: boolean): void;
  jump(): void;
  setSensitivity(value: number): void;
  setStorm(storm: boolean): void;
  setColliders(colliders: CollisionBox[]): void;
  dispose(): void;
}

export async function createPlayer(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  colliders: CollisionBox[],
  obstacles: THREE.Object3D[],
  canvas: HTMLCanvasElement,
  joystick: HTMLElement,
  stick: HTMLElement,
  avatarAsset: THREE.Group,
): Promise<PlayerController> {
  return createWalker(scene,avatarAsset,new PlayerInput(canvas,joystick,stick),{camera,colliders,obstacles});
}

type WalkInput=Pick<PlayerInput,'yaw'|'pitch'|'getMove'> & Partial<Pick<PlayerInput,
  'onInterrupt'|'onJump'|'resetView'|'setEnabled'|'setRunning'|'setSensitivity'|'dispose'>>;

/** The motion studio sends scripted stick directions through the same motor
 * and rig as live play. Only the level, input bindings and camera differ. */
export async function createWalker(
  scene:THREE.Scene, avatarAsset:THREE.Group, input:WalkInput,
  world?:{camera:THREE.PerspectiveCamera;colliders:CollisionBox[];obstacles:THREE.Object3D[]},
):Promise<PlayerController>{
  const {camera,colliders=[],obstacles=[]}=world??{};
  const motor=await createMotor(colliders,true,RIVER_ENTRY);
  input.onInterrupt = () => motor.stop();
  input.onJump=motor.requestJump;
  const avatar = createAvatar(avatarAsset);
  const footing=new Footing(world?pavingHeight:()=>0);footing.setColliders(colliders);
  const contact=cluster(scene,'Shoes · ambient contact',{shadow:3},true);
  const shadowStrength=world?1:.58;
  function faceRiver(place?:{yaw:number;pitch?:number}){
    input.yaw=place?.yaw??-1.34;
    input.pitch=place?.pitch??.043;
    avatar.root.rotation.y=Math.PI+input.yaw;
  }
  faceRiver();
  scene.add(avatar.root);
  const position = motor.position;
  const renderPosition = motor.renderPosition;
  const target = new THREE.Vector3();
  const previousFollowPosition = new THREE.Vector3();
  const targetTranslation = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const oldPosition = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const origin = new THREE.Vector3();
  let enabled = false;
  let firstFrame = true;
  let aimHeight = 0,ledgeLift=0;
  let visualSpeed = 0;
  let intent={x:0,z:0};
  let turnVelocity = 0;
  let partner:{x:number;z:number}|undefined;
  const bodyMotion:AvatarMotion={footing,travelX:0,travelZ:0,lookAhead:0,acceleration:0,turnRate:0,grounded:true,verticalVelocity:0,preparation:0,airTime:0,heightAboveGround:0};

  function limitCamera(candidate: THREE.Vector3) {
    direction.subVectors(candidate, target);
    const distance = direction.length();
    if (distance < 0.001) return;
    direction.divideScalar(distance);
    side.crossVectors(direction, up).normalize().multiplyScalar(0.18);
    let safeDistance = distance;
    // Sample the camera's near-plane footprint, not only its centre line.
    for (let sample = 0; sample < 5; sample++) {
      origin.copy(target);
      if (sample === 1) origin.add(side);
      if (sample === 2) origin.sub(side);
      if (sample === 3) origin.y += 0.18;
      if (sample === 4) origin.y -= 0.18;
      ray.set(origin, direction);
      ray.near = 0;
      ray.far = distance + 0.25;
      const hit = ray.intersectObjects(obstacles, true)[0];
      if (hit) safeDistance = Math.min(safeDistance, Math.max(0.22, hit.distance - 0.25));
    }
    candidate.copy(target).addScaledVector(direction, safeDistance);
    candidate.y = Math.max(0.35, candidate.y);
    if (input.pitch < -0.1) {
      // Looking high must not lift the collision pivot over a nearby wall and
      // let the camera cross it. Keep a second tether to the character's body.
      origin.set(renderPosition.x, renderPosition.y + 1.45, renderPosition.z);
      direction.subVectors(candidate, origin);
      const bodyDistance = direction.length();
      if (bodyDistance > 0.001) {
        direction.divideScalar(bodyDistance);
        ray.set(origin, direction); ray.far = bodyDistance + 0.25;
        const hit = ray.intersectObjects(obstacles, true)[0];
        if (hit) candidate.copy(origin).addScaledVector(direction, Math.max(0.22, hit.distance - 0.25));
      }
    }
  }

  return {
    position,
    renderPosition,
    get heading() { return input.yaw; },
    get speed(){return visualSpeed;},
    get intent(){return intent;},
    get phase(){return avatar.phase;},
    get grounded(){return motor.grounded;},
    get facing(){return avatar.root.rotation.y;},
    gesture(target){
      partner=target;
      delete bodyMotion.pivot;
      if(!target)avatar.gesture();
    },
    update(dt, time, sample, northUp=false) {
      // The Echo Pavilion floor is a fixed compass. Swiping the camera
      // there must never rotate the stick relative to the pad symbols.
      if(northUp)input.yaw=0;
      dt = Math.min(0.1, Math.max(0, dt));
      const move = input.getMove();
      const velocity = movementVector(move.x, move.forward, input.yaw, move.run ? 4.6 : 1.7);
      intent=velocity;
      const yaw=avatar.root.rotation.y;
      const steering=enabled&&Math.hypot(velocity.x,velocity.z)>.15;
      let wish=steering?headingError(yaw,velocity.x,velocity.z):0;
      // A 180-degree cut is ambiguous within the physics skin. Commit to
      // the first shoulder until the input is clear of that dead zone.
      if(Math.abs(wish)>3.02)wish=Math.sign(turnVelocity||1)*Math.abs(wish);
      // Brake into the plant, then allow the next stride to lengthen as the
      // pelvis comes around. Avoid a full-speed sideways or backwards split.
      const stride=steering&&motor.grounded
        ?1-.88*THREE.MathUtils.smoothstep(Math.abs(wish),.46,1.60):1;
      oldPosition.copy(renderPosition);
      motor.update(dt,enabled?velocity.x*stride:0,enabled?velocity.z*stride:0,sample);
      avatar.root.position.copy(renderPosition);
      const floor=footing.surface(renderPosition.x,renderPosition.z,renderPosition.y);
      // Absorb the collision skin and the small height difference between
      // the river pavement and bridge deck, independently of camera motion.
      avatar.root.position.y+=(footing.ground(renderPosition.x,renderPosition.z)-.033)*
        (1-THREE.MathUtils.smoothstep(renderPosition.y,.04,.30))+(floor>.1?.011:0);
      const dx = renderPosition.x - oldPosition.x;
      const dz = renderPosition.z - oldPosition.z;
      const actualSpeed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
      const oldSpeed=visualSpeed;
      visualSpeed = THREE.MathUtils.lerp(visualSpeed, actualSpeed, 1 - Math.exp(-12 * dt));
      bodyMotion.travelX=dt>0?dx/dt:0;bodyMotion.travelZ=dt>0?dz/dt:0;
      bodyMotion.acceleration=dt>0?(visualSpeed-oldSpeed)/dt:0;
      bodyMotion.turnRate=0;bodyMotion.stepRate=0;
      bodyMotion.verticalVelocity=motor.verticalVelocity;
      bodyMotion.preparation=motor.preparation;
      bodyMotion.airTime=motor.airTime;
      // The motor commits a jump before the interpolated body visibly lifts.
      // Finish the last support step while the displayed sole is still on
      // the ground. Physics and scoring continue to use motor.grounded.
      bodyMotion.grounded=motor.grounded||(motor.verticalVelocity>0&&motor.airTime<1e-6);
      bodyMotion.heightAboveGround=motor.verticalVelocity<0
        ?Math.max(0,renderPosition.y-floor-.015):motor.heightAboveGround;
      // The gaze follows intent while the planted legs finish changing course.
      // Move the body toward its measured path so a blocked player never
      // spins against a wall. Gradual angular acceleration softens reversals.
      bodyMotion.lookAhead=THREE.MathUtils.clamp(wish,-.72,.72);
      if(Math.hypot(move.x,move.forward)>.075||!motor.grounded){
        if(partner&&!bodyMotion.pivot)avatar.gesture();
        partner=undefined;
        delete bodyMotion.pivot;
      }
      if(!partner)delete bodyMotion.pivot;
      if(partner&&actualSpeed<.035&&visualSpeed<.17&&!bodyMotion.pivot){
        const angle=headingError(yaw,partner.x-position.x,partner.z-position.z);
        if(Math.abs(angle)<.09){
          partner=undefined;avatar.gesture();
        }else{
          const steps=1+Math.ceil(Math.abs(angle)/.86);
          bodyMotion.pivot={start:yaw,angle,steps,progress:0};
          avatar.gesture(.143*steps);
        }
      }
      if(bodyMotion.pivot){
        const p=bodyMotion.pivot;
        p.progress=Math.min(p.steps,p.progress+dt/.223);
        const t=p.progress/p.steps;
        const heading=p.start+p.angle*(t-Math.sin(2*Math.PI*t)*.064);
        avatar.root.rotation.y=heading;
        bodyMotion.turnRate=dt>0?(heading-yaw)/dt:0;
        bodyMotion.lookAhead=THREE.MathUtils.clamp(p.start+p.angle-heading,-.7,.7);
        turnVelocity=0;
        if(p.progress===p.steps)partner=undefined;
      }else if(actualSpeed>.05||steering&&Math.abs(turnVelocity)>.12){
        const path=actualSpeed>.05?headingError(yaw,dx,dz):wish;
        // While braking for an about-face, lead the measured path with
        // the intended heading. Wall slides still follow real displacement.
        const lead=steering&&Math.abs(wish)>.08?
          (1-THREE.MathUtils.smoothstep(actualSpeed,1.1,2.68))*THREE.MathUtils.smoothstep(Math.abs(wish),.08,.68):0;
        const error=THREE.MathUtils.lerp(path,wish,lead);
        const targetRate = THREE.MathUtils.clamp(error * 10, -6.1, 6.1);
        const nextRate = THREE.MathUtils.damp(turnVelocity, targetRate, 16, dt);
        let change = (turnVelocity + nextRate) * .5 * dt;
        if (change * error > 0 && Math.abs(change) >= Math.abs(error)) {
          change = error;
          turnVelocity = 0;
        } else turnVelocity = nextRate;
        bodyMotion.stepRate=dt>0?change/dt:0;
        if(motor.grounded)change=avatar.turn(change);
        avatar.root.rotation.y += change;
        bodyMotion.turnRate = dt > 0 ? change / dt : 0;
      } else turnVelocity = 0;
      avatar.animate(time,visualSpeed,Math.hypot(dx,dz),bodyMotion);
      contact.clear();
      const gap=Math.max(0,renderPosition.y-floor);
      if(renderPosition.y<.1||floor>.1||!motor.grounded){
        contact.shadow(renderPosition.x,renderPosition.z,1.3+gap,.95+gap,.33*shadowStrength/(1+gap*4),floor+.008,avatar.root.rotation.y);
        for(const sole of avatar.solePivots){
          const at=footing.surface(sole.x,sole.z,sole.y),lift=Math.max(0,sole.y-at);
          contact.shadow(sole.x,sole.z,.36+lift,.58+lift,.86*shadowStrength/(1+lift*13),at+.009,avatar.root.rotation.y);
        }
      }
      contact.flush();
      if(!camera)return;
      // Upward look pivots toward the skyline while lifting the aim point, so
      // the camera can look overhead without burrowing under the pavement.
      const upward = Math.max(0, -input.pitch - 0.1) / 0.65;
      target.set(renderPosition.x, renderPosition.y + 1.45 + upward * 2.42, renderPosition.z);
      const distance = camera.aspect<.74 ? 5.15 : 4.15;
      desired.set(
        target.x + Math.sin(input.yaw) * Math.cos(input.pitch) * distance,
        target.y + Math.sin(input.pitch) * distance,
        target.z + Math.cos(input.yaw) * Math.cos(input.pitch) * distance,
      );
      // The boom pivots above the step while our attention stays on the
      // character. Release the assist when looking up at the trains.
      const overlook=footing.overlook(renderPosition,desired)*THREE.MathUtils.smoothstep(input.pitch,-.24,-.07);
      // Clear the lip promptly on a drop. Once past it, ease out over the
      // next few metres so a sprint past either side has no second dip.
      ledgeLift=firstFrame?overlook:Math.max(overlook,THREE.MathUtils.damp(ledgeLift,overlook,1.85,dt));
      target.y+=overlook*.38;
      desired.y+=ledgeLift*1.38;
      // Camera proxies have static world transforms or are updated by their
      // owning system. Avoid a full scene traversal before every draw.
      for(const obstacle of obstacles)if(obstacle.matrixWorldNeedsUpdate)obstacle.updateWorldMatrix(true,true);
      limitCamera(desired);
      // Follow horizontal input without lag, but let a jump play out within
      // the frame. The lens floats across the lip instead of plunging to
      // pavement level and snapping back over the ledge.
      if(firstFrame)aimHeight=renderPosition.y;
      else aimHeight=THREE.MathUtils.damp(aimHeight,renderPosition.y,11,dt);
      if (firstFrame) { camera.position.copy(desired); firstFrame = false; }
      else {
        // Translate with the avatar immediately. Damping only the remaining
        // relative offset smooths orbit/recovery without lagging behind WASD
        // direction changes and repeatedly rotating the lookAt direction.
        // Only player translation is immediate. A changed skyline aim height
        // belongs to the smoothed orbit and must not teleport the camera up.
        targetTranslation.subVectors(renderPosition, previousFollowPosition).y=0;
        camera.position.add(targetTranslation).lerp(desired, 1 - Math.exp(-9 * dt));
      }
      limitCamera(camera.position);
      // Frame the river over the left shoulder, easing back to centre when
      // a nearby wall shortens the boom.
      const offset=(camera.aspect<.74?.14:.61)*THREE.MathUtils.smoothstep(camera.position.distanceTo(target),1.2,3.5);
      target.x-=Math.cos(input.yaw)*offset;
      target.z+=Math.sin(input.yaw)*offset;
      target.y+=aimHeight-renderPosition.y-overlook*.38-ledgeLift*.1;
      camera.lookAt(target);
      // Near obstacles the collision-safe camera can enter the avatar's head.
      // Hide only that close body, so the view stays usable beside open doors.
      const bodyDistance=Math.hypot(camera.position.x-renderPosition.x,camera.position.z-renderPosition.z);
      avatar.root.visible=bodyDistance>(avatar.root.visible ? .65 : .85)||camera.position.y>renderPosition.y+2.15;

      previousFollowPosition.copy(renderPosition);
    },
    setEnabled(value) { enabled = value; input.setEnabled?.(value); },
    setPassenger(aboard) { avatar.root.visible=contact.group.visible=!aboard; },
    setRunning(value) { input.setRunning?.(value); },
    jump(){if(enabled)motor.requestJump();},
    setSensitivity(value) { input.setSensitivity?.(value); },
    setStorm(value) { avatar.setStorm(value); },
    setColliders(value) { motor.setColliders(value);footing.setColliders(value); },
    reset(place) {
      motor.reset(place);partner=undefined;delete bodyMotion.pivot;
      input.resetView?.();
      avatar.root.position.copy(renderPosition);
      faceRiver(place);
      visualSpeed = turnVelocity = 0;intent={x:0,z:0};
      avatar.reset();
      firstFrame = true;
    },
    dispose() { input.dispose?.(); motor.dispose(); scene.remove(avatar.root); contact.dispose();avatar.dispose(); },
  };
}
