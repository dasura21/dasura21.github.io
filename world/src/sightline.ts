import {Vector4,type Material} from 'three';

/** Screen-door occlusion for third person. Work out which fragments lie on
 * rays to the player's silhouette. The rest of a bridge span or a crowd stays
 * opaque, including in depth and the reflection. No transparent draw copies. */
export function createSightline(){
  const actor={value:new Vector4(0,0,0,0)},seen=new Set<Material>();
  return {
    follow(p?:{x:number;y:number;z:number}){
      if(p)actor.value.set(p.x,p.y,p.z,1);else actor.value.w=0;
    },
    guard(material:Material){
      if(seen.has(material))return;
      seen.add(material);
      const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
      material.customProgramCacheKey=()=>key+'-sightline';
      material.onBeforeCompile=(shader,renderer)=>{
        previous.call(material,shader,renderer);
        shader.uniforms.rider=actor;
        const shared='uniform vec4 rider; varying vec3 crowdRay;\n';
        shader.vertexShader=shared+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
          crowdRay=mvPosition.xyz*mat3(viewMatrix);`);
        shader.fragmentShader=shared+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
          if(rider.w>.5 && cameraPosition.y>0.){
            vec3 ray=rider.xyz-cameraPosition;
            float t=dot(crowdRay.xz,ray.xz)/max(dot(ray.xz,ray.xz),.01);
            if(t>0. && t<.988){
              vec3 gap=crowdRay-t*ray;
              float radius=length(vec2(length(gap.xz),max(abs(gap.y-.98*t)-.73*t,0.)));
              float mask=1.-smoothstep(.045+.30*t,.22+.51*t,radius);
              float pattern=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
              if(pattern<mask*.93)discard;
            }
          }`);
      };
    }
  };
}
export type Sightline=ReturnType<typeof createSightline>;
