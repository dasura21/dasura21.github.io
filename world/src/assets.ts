import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface WorldAssets {
  cybercab: THREE.Group;
  cybertruck: THREE.Group;
  semi: THREE.Group;
  train: THREE.Group;
  starship: THREE.Group;
  tower: THREE.Group;
  drone: THREE.Group;
  architecture: THREE.Group;
  character: THREE.Group;
  nature: THREE.Group;
}

/** Same-origin, Blender-exported models. Instances share immutable mesh resources. */
export async function loadWorldAssets(onProgress:(loaded:number,total:number)=>void):Promise<WorldAssets> {
  const loader=new GLTFLoader();
  const names=['cybercab','cybertruck','semi','train','starship','tower','drone','architecture','character','nature'] as const;
  let loaded=0;
  const entries=await Promise.all(names.map(async name=>{
    const url=new URL(`./models/${name}.glb`,document.baseURI).href;
    const gltf=await loader.loadAsync(url);
    gltf.scene.traverse(object=>{
      if(object instanceof THREE.Mesh){object.castShadow=true;object.receiveShadow=true;}
    });
    onProgress(++loaded,names.length);
    return [name,gltf.scene] as const;
  }));
  return Object.fromEntries(entries) as unknown as WorldAssets;
}
