import * as THREE from 'three';

/** Concrete is sampled in metres, including instanced transforms, not stretched box UVs. */
export function createPavement(template?:THREE.Group){
  const carrier=template?.getObjectByName('PavementMaterial') as THREE.Mesh|undefined;
  const material=carrier?(carrier.material as THREE.MeshStandardMaterial).clone():new THREE.MeshStandardMaterial({color:0xa2a59b,roughness:.9});
  material.name='World-space concrete slabs';material.metalness=0;
  for(const texture of [material.map,material.normalMap,material.roughnessMap])if(texture){
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;texture.needsUpdate=true;
  }
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 pavingWorld;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 pavingPosition=vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        pavingPosition=instanceMatrix*pavingPosition;
      #endif
      pavingWorld=(modelMatrix*pavingPosition).xyz;
      #ifdef USE_MAP
        vMapUv=pavingWorld.xz*.5;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv=pavingWorld.xz*2.0;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv=pavingWorld.xz*.5;
      #endif`);
    shader.fragmentShader='varying vec3 pavingWorld;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 pavingCell=pavingWorld.xz/vec2(1.2,.6);
      pavingCell.x+=mod(floor(pavingCell.y),2.0)*.5;
      vec2 pavingEdge=min(fract(pavingCell),1.0-fract(pavingCell))*vec2(1.2,.6);
      // Feather and fade thin joints before they become subpixel at grazing angles.
      float footprint=max(fwidth(pavingWorld.x),fwidth(pavingWorld.z));
      float joint=(1.0-smoothstep(.004,.014+footprint*.35,min(pavingEdge.x,pavingEdge.y)))
                  *(1.0-smoothstep(.015,.09,footprint));
      float slabVariation=fract(sin(dot(floor(pavingCell),vec2(127.1,311.7)))*43758.5453);
      diffuseColor.rgb*=mix(.94,1.04,slabVariation)*mix(1.0,.48,joint);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      // Shallow pooled water settles in broad irregular patches between dry slabs.
      float poolField=sin(pavingWorld.x*.57+sin(pavingWorld.z*.91))+
                      .65*sin(pavingWorld.z*1.18+pavingWorld.x*.33);
      float pool=smoothstep(.12,1.23,poolField)*clamp((1.0-roughness)*2.2,0.0,1.0);
      roughnessFactor=mix(roughnessFactor,.105,pool);
      diffuseColor.rgb*=1.0-.18*pool;`);
  };
  material.customProgramCacheKey=()=> 'riverwalk-concrete-world-v2';
  return material;
}
