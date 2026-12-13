import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createRiver } from '../src/water.ts';

test('river reflection caches matching projection, refreshes streamed positions, and restores renderer state', () => {
  const scene = new THREE.Scene();
  const river = createRiver(scene);
  const camera = new THREE.PerspectiveCamera(56, 1.5, .12, 600);
  camera.position.set(0, 4, 5);
  camera.lookAt(0, 0, -30);
  camera.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const originalTarget = new THREE.WebGLRenderTarget(8, 8);
  let currentTarget = originalTarget;
  let captures = 0;
  // Exercise Three's actual Reflector hook without pretending to test WebGL
  // shaders: only the renderer boundary is replaced by this instrumented stub.
  const renderer = {
    xr: { enabled: true },
    shadowMap: { autoUpdate: true },
    autoClear: true,
    state: { buffers: { depth: { setMask() {} } } },
    getRenderTarget() { return currentTarget; },
    setRenderTarget(target: THREE.WebGLRenderTarget) { currentTarget = target; },
    render() {
      captures++;
      assert.equal(river.mesh.visible, false, 'reflection recursively includes itself');
      assert.equal(this.xr.enabled, false);
      assert.equal(this.shadowMap.autoUpdate, false);
      assert.equal(currentTarget, river.mesh.getRenderTarget());
    },
  };
  const draw = () => river.mesh.onBeforeRender(
    renderer as unknown as THREE.WebGLRenderer, scene, camera,
    river.mesh.geometry, river.mesh.material, null as unknown as THREE.Group,
  );
  const player = new THREE.Vector3();
  let geometryDisposals = 0, materialDisposals = 0, targetDisposals = 0;
  try {
    river.update(0, 0, player);
    draw();
    assert.equal(captures, 1);
    const projection = river.mesh.material.uniforms.textureMatrix.value.clone();
    river.update(.01, 0, player);
    draw();
    assert.equal(captures, 1, 'unchanged view bypassed reflection throttling');
    assert.deepEqual(river.mesh.material.uniforms.textureMatrix.value, projection,
      'cached texture was paired with a different projection');
    river.update(.04, 0, player);
    draw();
    assert.equal(captures, 2);

    player.x = 140;
    river.update(.041, 0, player);
    scene.updateMatrixWorld(true);
    draw();
    assert.equal(captures, 3, 'recycled plane retained its old capture');
    assert.notDeepEqual(river.mesh.material.uniforms.textureMatrix.value, projection);
    assert.equal(currentTarget, originalTarget);
    assert.equal(renderer.xr.enabled, true);
    assert.equal(renderer.shadowMap.autoUpdate, true);
    assert.equal(river.mesh.visible, true);

    const target = river.mesh.getRenderTarget();
    river.setLowQuality(true);
    assert.equal(river.mesh.getRenderTarget(), target, 'quality allocated another target');
    assert.equal(target.width, 256);
    assert.equal(target.height, 256);
    draw();
    assert.equal(captures, 4, 'resized reflection was not invalidated');
    assert.equal(river.mesh.getReflectionCamera(camera).layers.mask,2);
    assert.equal(camera.layers.mask,1,'the primary camera must keep all street details');
    river.update(.08, 0, player);
    draw();
    assert.equal(captures, 4, 'low quality ignored its 15 Hz capture interval');

    for(let i=1;i<=120;i++){
      camera.position.x+=76/30;
      camera.updateMatrixWorld();
      river.update(.041+i/30,0,player);
      draw();
    }
    assert.equal(captures,64,'a fast train bypassed the 15 Hz budget');
    for(const zoom of [4,1]){
      const previous=waterProjection();
      camera.zoom=zoom;
      camera.updateProjectionMatrix();
      river.invalidate();
      draw();
      assert.notDeepEqual(previous,waterProjection(),'photo zoom retained stale projection');
    }
    function waterProjection(){return river.mesh.material.uniforms.textureMatrix.value.clone();}
    assert.equal(captures,66);
    camera.position.set(10.8,2,-7.74);
    camera.lookAt(10.8,1,20);camera.updateMatrixWorld();
    river.invalidate();draw();
    assert.equal(captures,66,'computed an entire mirror scene with the river behind the observer');
    camera.lookAt(10.8,1,-30);camera.updateMatrixWorld();draw();
    assert.equal(captures,67,'mirror did not recover immediately on return');
    camera.position.set(-302,2.7,84);
    camera.lookAt(0,0,-30);camera.updateMatrixWorld();
    river.invalidate();draw();
    assert.equal(captures,67,'captured the full river mirror from an inland road');
    assert.equal(river.mesh.material.uniforms.mirror.value,0);
    camera.position.y=38;camera.lookAt(0,0,-30);camera.updateMatrixWorld();draw();
    assert.equal(captures,68,'a high drone did not see the river reflection');
    assert.equal(river.mesh.material.uniforms.mirror.value,1);
    river.setReducedMotion(true);
    river.update(20, .5, player);
    assert.equal(river.mesh.material.uniforms.time.value, 0);
    assert.equal(river.mesh.material.uniforms.storm.value, .5);
    river.mesh.geometry.addEventListener('dispose', () => geometryDisposals++);
    river.mesh.material.addEventListener('dispose', () => materialDisposals++);
    target.addEventListener('dispose', () => targetDisposals++);
  } finally {
    river.dispose();
    originalTarget.dispose();
  }
  assert.equal(scene.children.length, 0);
  assert.equal(geometryDisposals, 1);
  assert.equal(materialDisposals, 1);
  assert.equal(targetDisposals, 1);
});
