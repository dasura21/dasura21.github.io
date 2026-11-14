import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { SPAWN, type CollisionBox } from './contracts.ts';
import { PlayerInput, movementVector } from './input.ts';
import { createAvatar } from './avatar.ts';

const capsuleRadius = 0.29;
const capsuleHalfHeight = 0.56;
const capsuleCentre = capsuleRadius + capsuleHalfHeight;
const fixedStep = 1 / 60;
let initialized: Promise<void> | undefined;

/** Shared by the browser controller and headless physics regression tests. */
export async function createMotor(colliders: CollisionBox[], smoothMovement = false) {
  await (initialized ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = fixedStep;
  // Height is pinned below; finite ground geometry would not cover the streamed city.
  let activeBoxes: CollisionBox[] | undefined;
  let environmentColliders: RAPIER.Collider[] = [];
  let dynamicColliders:{box:CollisionBox;collider:RAPIER.Collider;translation:{x:number;y:number;z:number}}[]=[];
  const syncDynamicColliders=()=>{
    let changed=false;
    for(const item of dynamicColliders){
      const [x,y,z]=item.box.center,t=item.translation;
      if(t.x===x&&t.y===y&&t.z===z)continue;
      t.x=x;t.y=y;t.z=z;item.collider.setTranslation(t);changed=true;
    }
    // Rapier refreshes its broad phase during step. Reuse the seven road
    // colliders; rebuilding every static building each frame would be costly.
    if(changed)world.step();
  };
  const setColliders = (boxes: CollisionBox[]) => {
    if (boxes === activeBoxes) return;
    for (const collider of environmentColliders) world.removeCollider(collider, false);
    dynamicColliders=[];
    environmentColliders=boxes.map(box=>{
      const collider=world.createCollider(RAPIER.ColliderDesc.cuboid(...box.half).setTranslation(...box.center));
      if(box.dynamic)dynamicColliders.push({box,collider,translation:{x:box.center[0],y:box.center[1],z:box.center[2]}});
      return collider;
    });
    activeBoxes = boxes;
    // Refresh the broad phase before the character's next sweep.
    world.step();
  };
  setColliders(colliders);
  const groundCentre = SPAWN[1] + capsuleCentre + 0.03;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(SPAWN[0], groundCentre, SPAWN[2]));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(capsuleHalfHeight, capsuleRadius), body);
  const controller = world.createCharacterController(0.015);
  // This first block has a single walkable elevation. Pin height explicitly;
  // Rapier resolves horizontal capsule sweeps against rails/buildings/props.
  // A future multilevel district must replace this with a tested ground motor.
  controller.disableAutostep();
  controller.disableSnapToGround();
  controller.setSlideEnabled(true);
  world.step();
  const position = new THREE.Vector3(...SPAWN);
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
  const stop = () => {
    velocity.set(0, 0);
    accumulator = 0;
    previousPosition.copy(position);
    renderPosition.copy(position);
  };
  return {
    position,
    renderPosition,
    setColliders,
    stop,
    update(dt: number, velocityX: number, velocityZ: number) {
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
          const acceleration = braking ? 9 : 6;
          velocityChange.subVectors(desiredVelocity, velocity).clampLength(0, acceleration * fixedStep);
          velocity.add(velocityChange);
        } else velocity.copy(desiredVelocity);
        controller.computeColliderMovement(collider, { x: velocity.x * fixedStep, y: 0, z: velocity.y * fixedStep });
        const delta = controller.computedMovement();
        // Do not accumulate speed into a wall while the capsule is blocked.
        if (smoothMovement) velocity.set(delta.x / fixedStep, delta.z / fixedStep);
        const p = body.translation();
        body.setNextKinematicTranslation({ x: p.x + delta.x, y: groundCentre, z: p.z + delta.z });
        world.step();
        sync();
        accumulator = Math.max(0, accumulator - fixedStep);
      }
      // Present between the two most recent fixed states, one simulation tick
      // behind. Rendering the current state directly causes alternating 0/full
      // steps on 120 Hz displays. Interpolation never extrapolates past a wall.
      renderPosition.lerpVectors(previousPosition, position, accumulator / fixedStep);
    },
    reset() {
      const p = { x: SPAWN[0], y: groundCentre, z: SPAWN[2] };
      body.setTranslation(p, true);
      body.setNextKinematicTranslation(p);
      world.step();
      accumulator = 0;
      sync();
      previousPosition.copy(position);
      renderPosition.copy(position);
      velocity.set(0, 0);
    },
    dispose() { world.free(); },
  };
}

export interface PlayerController {
  position: THREE.Vector3;
  /** Smooth presentation position; `position` remains authoritative physics. */
  renderPosition: THREE.Vector3;
  readonly heading: number;
  update(dt: number, time: number): void;
  setEnabled(enabled: boolean): void;
  reset(): void;
  setRunning(running: boolean): void;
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
  const motor = await createMotor(colliders, true);
  const input = new PlayerInput(canvas, joystick, stick);
  input.onInterrupt = () => motor.stop();
  const avatar = createAvatar(avatarAsset);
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
  let visualSpeed = 0;
  const bodyMotion={acceleration:0,turnRate:0};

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
    update(dt, time) {
      dt = Math.min(0.1, Math.max(0, dt));
      const move = input.getMove();
      const velocity = movementVector(move.x, move.forward, input.yaw, move.run ? 4.6 : 1.7);
      oldPosition.copy(renderPosition);
      motor.update(dt, enabled ? velocity.x : 0, enabled ? velocity.z : 0);
      avatar.root.position.copy(renderPosition);
      const dx = renderPosition.x - oldPosition.x;
      const dz = renderPosition.z - oldPosition.z;
      const actualSpeed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
      const oldSpeed=visualSpeed;
      visualSpeed = THREE.MathUtils.lerp(visualSpeed, actualSpeed, 1 - Math.exp(-12 * dt));
      bodyMotion.acceleration=dt>0?(visualSpeed-oldSpeed)/dt:0;
      bodyMotion.turnRate=0;
      if (actualSpeed > 0.05) {
        const angle = Math.atan2(dx, dz);
        const delta = Math.atan2(Math.sin(angle - avatar.root.rotation.y), Math.cos(angle - avatar.root.rotation.y));
        const turn = delta * (1 - Math.exp(-10 * dt));
        const appliedTurn=THREE.MathUtils.clamp(turn,-4.5*dt,4.5*dt);
        avatar.root.rotation.y+=appliedTurn;
        bodyMotion.turnRate=dt>0?appliedTurn/dt:0;
      }
      avatar.animate(time,visualSpeed,Math.hypot(dx,dz),bodyMotion);
      // Upward look pivots toward the skyline while lifting the aim point, so
      // the camera can look overhead without burrowing under the pavement.
      const upward = Math.max(0, -input.pitch - 0.1) / 0.65;
      target.set(renderPosition.x, renderPosition.y + 1.45 + upward * 3.25, renderPosition.z);
      const distance = 6.6;
      desired.set(
        target.x + Math.sin(input.yaw) * Math.cos(input.pitch) * distance,
        target.y + Math.sin(input.pitch) * distance,
        target.z + Math.cos(input.yaw) * Math.cos(input.pitch) * distance,
      );
      scene.updateMatrixWorld(true);
      limitCamera(desired);
      if (firstFrame) { camera.position.copy(desired); firstFrame = false; }
      else {
        // Translate with the avatar immediately. Damping only the remaining
        // relative offset smooths orbit/recovery without lagging behind WASD
        // direction changes and repeatedly rotating the lookAt direction.
        // Only player translation is immediate. A changed skyline aim height
        // belongs to the smoothed orbit and must not teleport the camera up.
        targetTranslation.subVectors(renderPosition, previousFollowPosition);
        camera.position.add(targetTranslation).lerp(desired, 1 - Math.exp(-9 * dt));
      }
      limitCamera(camera.position);
      camera.lookAt(target);
      // Near obstacles the collision-safe camera can enter the avatar's head.
      // Hide only that close body, so the view stays usable beside open doors.
      const bodyDistance=Math.hypot(camera.position.x-renderPosition.x,camera.position.z-renderPosition.z);
      avatar.root.visible=bodyDistance>(avatar.root.visible ? .65 : .85)||camera.position.y>renderPosition.y+2.15;

      previousFollowPosition.copy(renderPosition);
    },
    setEnabled(value) { enabled = value; input.setEnabled(value); },
    setRunning(value) { input.setRunning(value); },
    setSensitivity(value) { input.setSensitivity(value); },
    setStorm(value) { avatar.setStorm(value); },
    setColliders(value) { motor.setColliders(value); },
    reset() {
      motor.reset();
      input.resetView();
      avatar.root.position.copy(renderPosition);
      avatar.root.rotation.y = Math.PI;
      visualSpeed = 0;
      firstFrame = true;
    },
    dispose() { input.dispose(); motor.dispose(); scene.remove(avatar.root); avatar.dispose(); },
  };
}
