import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Preserve exported topology, skin and material metadata without a browser image decoder. */
export async function loadModel(name: string) {
  const bytes = await readFile(new URL(`../public/models/${name}.glb`, import.meta.url));
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'HeadlessTextureMetadata', loadTexture: async () => new THREE.Texture() }));
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return gltf.scene;
}
