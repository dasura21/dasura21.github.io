import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface WorldAssets {
  roadster: THREE.Group;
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

declare const __WORLD_MODELS__:Record<string,string>;

/** Some CDNs expand a .gz response on the way through. Only decompress
 * streams bearing the gzip magic bytes, and require a valid GLB header. */
export async function unpackModel(buffer:ArrayBuffer){
  const header=new Uint8Array(buffer,0,Math.min(4,buffer.byteLength));
  if(header[0]===31&&header[1]===139){
    const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    buffer=await new Response(stream).arrayBuffer();
  }
  const view=new DataView(buffer);
  if(view.byteLength<12||view.getUint32(0,true)!==0x46546c67||view.getUint32(8,true)!==view.byteLength)
    throw Error('Invalid city model');
  return buffer;
}

// Bound the entire transfer including the response body. The uncompressed
// fallback gets extra time on low-bandwidth networks. All GLBs are embedded.
export async function readAsset(url:URL,timeout:number){
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),timeout);
  try{
    const response=await fetch(url,{signal:abort.signal});
    if(!response.ok)throw Error('City model unavailable ('+response.status+')');
    return await response.arrayBuffer();
  }finally{clearTimeout(timer);}
}

export async function loadModelAsset(name:keyof WorldAssets,loader=new GLTFLoader()){
  const version=typeof __WORLD_MODELS__==='undefined'?undefined:__WORLD_MODELS__[name];
  const raw=new URL('./models/'+name+'.glb',document.baseURI);
  if(version)raw.searchParams.set('v',version);
  if(version&&typeof DecompressionStream!=='undefined'){
    const asset=new URL('./assets/'+name+'.'+version+'.glb.gz',document.baseURI);
    try{
      const bytes=await unpackModel(await readAsset(asset,45000));
      return await loader.parseAsync(bytes,new URL('.',raw).href);
    }catch{/* A failed transfer can still fall back to the public GLB. */}
  }
  const model=await unpackModel(await readAsset(raw,90000));
  return loader.parseAsync(model,new URL('.',raw).href);
}

/** Same-origin, Blender-exported models. Instances share immutable mesh resources. */
export async function loadWorldAssets(onProgress:(loaded:number,total:number)=>void):Promise<WorldAssets> {
  const loader=new GLTFLoader();
  const names=['roadster','cybercab','cybertruck','semi','train','starship','tower','drone','architecture','character','nature'] as const;
  let loaded=0;
  const entries=await Promise.all(names.map(async name=>{
    const gltf=await loadModelAsset(name,loader);
    gltf.scene.traverse(object=>{
      if(object instanceof THREE.Mesh){object.castShadow=true;object.receiveShadow=true;}
    });
    onProgress(++loaded,names.length);
    return [name,gltf.scene] as const;
  }));
  return Object.fromEntries(entries) as unknown as WorldAssets;
}
