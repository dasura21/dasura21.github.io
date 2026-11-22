import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {createMotor, createPlayer} from '../src/player.ts';
import {loadCharacter} from './load-character.ts';

class InputSurface extends EventTarget {
  style = {};
  closest() { return null; }
}

// Follow the same material point across adjacent frames. Looking up the
// lowest vertex independently in both frames mistakes rolling for skating.
function measureContacts(root: THREE.Group) {
  const sole = root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const pelvis = root.getObjectByName('Pelvis')!;
  const positions = sole.geometry.getAttribute('position');
  const points = Array.from({length: positions.count}, () => new THREE.Vector3());
  const previous = [0, 1].map(() => ({
    index: 0, point: new THREE.Vector3(), height: Infinity, travel: [] as number[],
  }));
  let maxFrame = 0, maxTenthSecond = 0, airborneFrames = 0, maxAirborneFrames = 0;
  let minPelvisHeight = Infinity;
  return {
    sample() {
      root.updateMatrixWorld(true);
      minPelvisHeight = Math.min(minPelvisHeight, pelvis.position.y);
      sole.skeleton.update();
      const lowest = [Infinity, Infinity], indices = [0, 0];
      for (let i = 0; i < points.length; i++) {
        const p = sole.getVertexPosition(i, points[i]).applyMatrix4(sole.matrixWorld);
        const side = positions.getX(i) > 0 ? 1 : 0;
        const height = p.y - root.position.y;
        if (height < lowest[side]) { lowest[side] = height; indices[side] = i; }
      }
      airborneFrames = Math.min(...lowest) > .015 ? airborneFrames + 1 : 0;
      maxAirborneFrames = Math.max(maxAirborneFrames, airborneFrames);
      for (let side = 0; side < 2; side++) {
        const old = previous[side], p = points[old.index];
        const slide = Math.hypot(p.x - old.point.x, p.z - old.point.z);
        if (Math.max(lowest[side], old.height) < .012) maxFrame = Math.max(maxFrame, slide);
        if (Math.max(lowest[side], old.height) < .008) {
          old.travel.push(slide);
          if (old.travel.length > 12) old.travel.shift();
          maxTenthSecond = Math.max(maxTenthSecond, old.travel.reduce((sum, d) => sum + d, 0));
        } else old.travel.length = 0;
        old.index = indices[side];
        old.point.copy(points[old.index]);
        old.height = lowest[side];
      }
    },
    results() { return {maxFrame, maxTenthSecond, maxAirborneFrames, minPelvisHeight}; },
  };
}

test('keyboard turns, reversals, braking and speed changes preserve outsole contact continuity', async () => {
  // Initialize Rapier in its normal Node environment before installing the
  // input event targets required by the browser controller.
  (await createMotor([])).dispose();
  const originals = ['window', 'document', 'Element'].map(key =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  const keyboard = new EventTarget();
  Object.assign(globalThis, {window: keyboard, document: new EventTarget(), Element: InputSurface});
  const key = (code: string, down: boolean) =>
    keyboard.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup', {cancelable: true}), {code}));
  try {
    for (const run of [false, true]) {
      for (const action of ['corner', 'reverse', 'toggle speed', 'stop', 'stop and restart']) {
        for (const phaseOffset of [0, 14, 28, 44]) {
          const root = await loadCharacter();
          const surface = new InputSurface() as unknown as HTMLCanvasElement;
          const player = await createPlayer(new THREE.Scene(), new THREE.PerspectiveCamera(),
            [], [], surface, surface, surface, root);
          const contacts = measureContacts(root);
          const changeAt = 240 + phaseOffset;
          try {
            player.setEnabled(true);
            key('KeyW', true);
            key('ShiftLeft', run);
            for (let frame = 0; frame < changeAt + 156; frame++) {
              if (frame === changeAt) {
                key('KeyW', action === 'toggle speed');
                if (action === 'corner') key('KeyD', true);
                if (action === 'reverse') key('KeyS', true);
                if (action === 'toggle speed') key('ShiftLeft', !run);
              }
              if (action === 'stop and restart' && frame === changeAt + 42) key('KeyW', true);
              player.update(1 / 120, frame / 120);
              if (frame >= changeAt - 1) contacts.sample();
            }
            const {maxFrame, maxTenthSecond, maxAirborneFrames, minPelvisHeight} = contacts.results();
            const context = `${run ? 'run' : 'walk'} ${action}, offset ${phaseOffset}`;
            assert.ok(maxFrame < .030, `${context} moved a near-ground sole ${maxFrame} m in one frame`);
            assert.ok(maxTenthSecond < .030, `${context} slid a grounded sole ${maxTenthSecond} m in 100 ms`);
            assert.ok(minPelvisHeight > .72, `${context} collapsed the pelvis to ${minPelvisHeight} m`);
            if (!run && action !== 'toggle speed') {
              assert.ok(maxAirborneFrames <= 8, `${context} left both feet airborne for ${maxAirborneFrames}/120 s`);
            }
          } finally { player.dispose(); }
        }
      }
    }
  } finally {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
