import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { movementVector, normalizeMove } from '../src/input.ts';
import { createMotor, createPlayer } from '../src/player.ts';
import { loadCharacter } from './load-character.ts';

test('diagonal and combined joystick input cannot exceed straight-line speed', () => {
  const diagonal = movementVector(1, 1, 0, 3.15);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 3.15) < 1e-10);
  const combined = normalizeMove(2, 2);
  assert.ok(Math.abs(Math.hypot(combined.x, combined.forward) - 1) < 1e-10);
  assert.deepEqual(movementVector(0, 1, 0, 3), { x: 0, z: -3 });
});

test('camera-relative forward rotates with the camera', () => {
  const west = movementVector(0, 1, Math.PI / 2, 3);
  assert.ok(Math.abs(west.x + 3) < 1e-10);
  assert.ok(Math.abs(west.z) < 1e-10);
});

test('capsule blocks a thin wall even at run speed and after a long frame', async () => {
  const motor = await createMotor([{ center: [0, 1, 0], half: [8, 1, 0.1] }]);
  try {
    for (let i = 0; i < 180; i++) motor.update(1 / 60, 0, -5.6);
    assert.ok(motor.position.z >= 0.38, `crossed wall at ${motor.position.z}`);
    motor.update(8, 0, -5.6);
    assert.ok(motor.position.z >= 0.38);
    assert.ok(motor.position.y > -0.02 && motor.position.y < 0.08, `floor position ${motor.position.y}`);
    motor.reset();
    assert.ok(Math.abs(motor.position.z - 4) < 1e-6);
  } finally { motor.dispose(); }
});

test('capsule slides along a wall and has bounded recovery after backgrounding', async () => {
  const motor = await createMotor([{ center: [0, 1, 0], half: [8, 1, 0.1] }]);
  try {
    for (let i = 0; i < 100; i++) motor.update(1 / 60, 0, -5.6);
    const beforeX = motor.position.x;
    for (let i = 0; i < 60; i++) motor.update(1 / 60, 2, -2);
    assert.ok(motor.position.x > beforeX + 1.8);
    assert.ok(motor.position.z >= 0.38);
    const beforeZ = motor.position.z;
    motor.update(20, 0, 5.6);
    assert.ok(motor.position.z - beforeZ < 0.57);
  } finally { motor.dispose(); }
});

test('120 Hz presentation is continuous while authoritative motion still matches 60 Hz physics', async () => {
  const fast = await createMotor([]);
  const sixty = await createMotor([]);
  try {
    const renderedSteps: number[] = [];
    const physicsSteps: number[] = [];
    for (let i = 0; i < 120; i++) {
      const previousRendered = fast.renderPosition.x;
      const previousPhysical = fast.position.x;
      fast.update(1 / 120, 3, 0);
      renderedSteps.push(fast.renderPosition.x - previousRendered);
      physicsSteps.push(fast.position.x - previousPhysical);
    }
    for (let i = 0; i < 60; i++) sixty.update(1 / 60, 3, 0);
    assert.ok(fast.position.distanceTo(sixty.position) < 1e-8, 'presentation changed simulation distance');
    assert.ok(Math.abs(fast.position.x - 3) < 1e-5);
    // Physics deliberately remains fixed-step: alternate display frames have
    // zero physical displacement. Presentation must not copy that staircase.
    assert.ok(physicsSteps.filter(step => step === 0).length >= 59);
    for (const step of renderedSteps.slice(2)) {
      assert.ok(Math.abs(step - 0.025) < 1e-6, `uneven display step ${step}`);
    }
    assert.ok(fast.renderPosition.x <= fast.position.x);
    fast.reset();
    assert.ok(fast.renderPosition.distanceTo(fast.position) < 1e-10, 'reset retained an old interpolated frame');
  } finally { fast.dispose(); sixty.dispose(); }
});

test('interpolation stays outside a collision wall and settles at the physical stop', async () => {
  const motor = await createMotor([{ center: [0, 1, 0], half: [8, 1, 0.1] }]);
  try {
    for (let i = 0; i < 360; i++) {
      motor.update(1 / 120, 0, -5.6);
      assert.ok(motor.position.z >= 0.38);
      assert.ok(motor.renderPosition.z >= 0.38, 'presentation extrapolated through the wall');
    }
    motor.update(1 / 60, 0, 0);
    assert.ok(motor.renderPosition.distanceTo(motor.position) < 1e-6);
  } finally { motor.dispose(); }
});

test('following camera retains its relative offset through changing movement-key combinations', async () => {
  class Surface extends EventTarget {
    style = { touchAction: '', transform: '' };
    closest() { return null; }
    focus() {}
    hasPointerCapture() { return false; }
    setPointerCapture() {}
    releasePointerCapture() {}
  }
  const oldGlobals = ['window', 'document', 'Element'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  const windowTarget = new EventTarget();
  Object.defineProperty(globalThis, 'window', { configurable: true, value: windowTarget });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: Object.assign(new EventTarget(), { hidden: false }) });
  Object.defineProperty(globalThis, 'Element', { configurable: true, value: Surface });
  const canvas = new Surface();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.7, 0.1, 300);
  let player: Awaited<ReturnType<typeof createPlayer>> | undefined;
  const key = (type: string, code: string) => windowTarget.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));
  try {
    player = await createPlayer(scene, camera, [], [], canvas as unknown as HTMLCanvasElement, new Surface() as unknown as HTMLElement, new Surface() as unknown as HTMLElement, await loadCharacter());
    player.setEnabled(true);
    player.update(0, 0);
    const initialOffset = camera.position.clone().sub(player.renderPosition);
    const initialDirection = camera.getWorldDirection(new THREE.Vector3());
    let elapsed = 0;
    for (const keys of [['KeyW'], ['KeyW', 'KeyD'], ['KeyD'], ['KeyS', 'KeyD'], []]) {
      for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) key('keyup', code);
      for (const code of keys) key('keydown', code);
      for (let i = 0; i < 40; i++) {
        elapsed += 1 / 120;
        player.update(1 / 120, elapsed);
        const offset = camera.position.clone().sub(player.renderPosition);
        assert.ok(offset.distanceTo(initialOffset) < 1e-8, 'camera translation lagged behind the character');
        assert.ok(camera.getWorldDirection(new THREE.Vector3()).distanceTo(initialDirection) < 1e-8, 'WASD changed the look direction');
      }
    }
    key('keydown', 'KeyW');
    for (let i = 0; i < 60; i++) player.update(1 / 60, elapsed += 1 / 60);
    player.setEnabled(false);
    const stopped = player.position.clone();
    for (let i = 0; i < 30; i++) player.update(1 / 60, elapsed += 1 / 60);
    assert.ok(player.position.equals(stopped), 'opening a menu retained movement inertia');
    player.setEnabled(true);
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0 }));
    canvas.dispatchEvent(Object.assign(new Event('pointermove'), { pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: -1000 }));
    const heightBeforeLook = camera.position.y;
    player.update(1 / 60, elapsed += 1 / 60);
    assert.ok(camera.position.y <= heightBeforeLook + .01, 'raising the aim point teleported the camera upward');
    for (let i = 0; i < 120; i++) player.update(1 / 60, elapsed += 1 / 60);
    assert.ok(camera.position.y >= .35, 'looking up pushed the camera underground');
    assert.ok(camera.getWorldDirection(new THREE.Vector3()).y > .65, 'mouse drag could not frame overhead tubes');
    player.reset();key('keydown','Space');let jumpHeight=0;
    for(let i=0;i<180;i++){
      player.update(1/120,elapsed+=1/120);jumpHeight=Math.max(jumpHeight,player.position.y);
    }
    assert.ok(jumpHeight>.84&&jumpHeight<.85,'Space did not reach the real player motor');
    assert.ok(player.position.y<.032,'holding Space triggered another jump after landing');key('keyup','Space');
  } finally {
    player?.dispose();
    for (const [name, descriptor] of oldGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

test('accelerated walking reaches a natural speed, brakes on release, and interrupts immediately', async () => {
  const motor = await createMotor([], true);
  try {
    motor.update(1 / 60, 1.7, 0);
    assert.ok(motor.position.x > 0 && motor.position.x < 1.7 / 60 * .2, 'movement jumped to full speed');
    for (let i = 1; i < 60; i++) motor.update(1 / 60, 1.7, 0);
    const cruise = motor.position.x;
    motor.update(1 / 60, 1.7, 0);
    assert.ok(Math.abs((motor.position.x - cruise) * 60 - 1.7) < 1e-4);
    const release = motor.position.x;
    motor.update(1 / 60, 0, 0);
    const firstBrake = motor.position.x - release;
    assert.ok(firstBrake > 0 && firstBrake < 1.7 / 60, 'release did not decelerate');
    for (let i = 0; i < 30; i++) motor.update(1 / 60, 0, 0);
    const stopped = motor.position.clone();
    motor.update(1 / 60, 0, 0);
    assert.ok(motor.position.equals(stopped));
    assert.ok(motor.position.x - release < .18, 'braking drifted too far');
    for (let i = 0; i < 60; i++) motor.update(1 / 60, 4.6, 0);
    motor.stop();
    const interrupted = motor.position.clone();
    motor.update(1 / 120, 0, 0);
    motor.update(1 / 120, 0, 0);
    assert.ok(motor.position.equals(interrupted));
    assert.ok(motor.renderPosition.equals(interrupted));
  } finally { motor.dispose(); }
});

test('accelerated motion is independent of 30/60/120 Hz rendering and still respects collisions', async () => {
  const positions: THREE.Vector3[] = [];
  for (const hz of [30, 60, 120]) {
    const motor = await createMotor([{ center: [0, 1, 0], half: [8, 1, .1] }], true);
    try {
      for (const [seconds, x, z] of [[2, 0, -4.6], [1, 1.7, -1.7], [.5, 0, 0]]) {
        for (let i = 0; i < seconds * hz; i++) motor.update(1 / hz, x, z);
      }
      assert.ok(motor.position.z >= .38 && motor.renderPosition.z >= .38, 'acceleration penetrated a wall');
      positions.push(motor.position.clone());
    } finally { motor.dispose(); }
  }
  for (const position of positions) assert.ok(position.distanceTo(positions[0]) < 1e-6, 'display frame partition changed movement');
});


test('streamed collision replacement works beyond the original district and removes stale walls', async () => {
  const motor=await createMotor([]);
  try {
    for(let i=0;i<400;i++)motor.update(.1,5.6,0);
    assert.ok(motor.position.x>220,'movement stopped outside the original floor');
    const wallX=motor.position.x+3;
    const streamed=[{center:[wallX,1,4] as [number,number,number],half:[.1,2,20] as [number,number,number]}];
    motor.setColliders(streamed);
    for(let i=0;i<60;i++)motor.update(1/60,5.6,0);
    assert.ok(motor.position.x<wallX-.37,'new chunk collision did not block');
    const stopped=motor.position.clone();
    motor.setColliders(streamed);
    assert.ok(motor.position.equals(stopped),'unchanged collision input moved the player');
    motor.setColliders([]);
    for(let i=0;i<60;i++)motor.update(1/60,5.6,0);
    assert.ok(motor.position.x>wallX+4,'old chunk collider remained after removal');
  } finally {motor.dispose();}
});
