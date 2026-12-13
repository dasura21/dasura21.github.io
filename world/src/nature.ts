import * as THREE from 'three';

export type PlantKind='Elm'|'Maple'|'Shrub';
export interface PlantSpec {x:number;z:number;scale:number;kind:PlantKind;y?:number}
const CAPACITY=190;

/** A fixed shared mesh pool: detailed branch/leaf geometry nearby, sparse crowns farther out. */
export function createNature(scene:THREE.Scene,template:THREE.Group){
  template.updateMatrixWorld(true);
  const root=new THREE.Group();root.name='Blender street trees and planted beds';scene.add(root);
  const windTime={value:0},windStrength={value:0};
  let reducedMotion=false;
  const ownedMaterials=new Map<THREE.Material,THREE.MeshStandardMaterial>();
  const batches:Array<{mesh:THREE.InstancedMesh;kind:PlantKind;far:boolean;local:THREE.Matrix4}>=[];
  for(const kind of ['Elm','Maple','Shrub'] as const)for(const far of [false,true]){
    const prototype=template.getObjectByName(kind+(far?'Far':'Near'));
    if(!prototype)throw new Error(`Nature kit is missing ${kind}${far?'Far':'Near'}`);
    const inverse=prototype.matrixWorld.clone().invert();
    prototype.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const original=object.material as THREE.MeshStandardMaterial;
      if(!ownedMaterials.has(original)){
        const material=original.clone();material.side=THREE.DoubleSide;material.transparent=false;material.alphaTest=original.name.includes('Leaf')?.5:0;
        if(material.alphaTest){
          material.color.multiplyScalar(1.32);material.roughness=.79;
          material.onBeforeCompile=shader=>{
            shader.uniforms.windTime=windTime;shader.uniforms.windStrength=windStrength;
            shader.vertexShader='uniform float windTime;\nuniform float windStrength;\n'+shader.vertexShader;
            shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
              vec2 rootXZ=instanceMatrix[3].xz;
              float gust=sin(windTime*1.24+dot(rootXZ,vec2(.25,.14))+position.y*.8);
              float flutter=sin(windTime*3.5+position.x*3.0+position.z*2.0);
              float tip=1.0-uv.y;
              transformed.x+=windStrength*(gust+.20*flutter)*tip*tip;`);
            shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
              float leafEdge=1.-abs(dot(normalize(vViewPosition),normal));
              totalEmissiveRadiance+=diffuseColor.rgb*(.31+leafEdge*.62)*vec3(1.5,1.15,.7);`);
          };
        }
        ownedMaterials.set(original,material);
      }
      const mesh=new THREE.InstancedMesh(object.geometry,ownedMaterials.get(original)!,CAPACITY);
      mesh.name=`${kind} ${far?'far':'near'} ${original.name}`;mesh.count=0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.castShadow=!far;mesh.receiveShadow=true;
      root.add(mesh);batches.push({mesh,kind,far,local:new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld)});
    });
  }
  let plants:PlantSpec[]=[],dirty=true,cellX=Infinity,cellZ=Infinity,nearDistance=100;
  const transform=new THREE.Object3D(),matrix=new THREE.Matrix4();
  const leafTone = new THREE.Color();
  const counts=new Map<typeof batches[number],number>();
  return {root,
    setReducedMotion(value:boolean){reducedMotion=value;if(value)windStrength.value=0;},
    setWind(time:number,storm:number){windTime.value=time;windStrength.value=reducedMotion?0:.032+.052*storm;},
    setPlants(value:PlantSpec[]){plants=value;dirty=true;},
    setLowQuality(low:boolean){nearDistance=low?60:100;dirty=true;},
    update(player:THREE.Vector3){
      const x=Math.floor(player.x/12),z=Math.floor(player.z/12);
      if(!dirty&&x===cellX&&z===cellZ)return;
      dirty=false;cellX=x;cellZ=z;for(const batch of batches)counts.set(batch,0);
      for(const plant of plants){
        const distance=Math.hypot(player.x-plant.x,player.z-plant.z);
        if(distance>300)continue;
        const far=distance>nearDistance;
        transform.position.set(plant.x,plant.y??0,plant.z);
        transform.rotation.set(0,plant.x*1.618+plant.z*.37,0);transform.scale.setScalar(plant.scale);transform.updateMatrix();
        for(const batch of batches){
          if(batch.kind!==plant.kind||batch.far!==far)continue;
          const index=counts.get(batch)!;if(index>=CAPACITY)throw new Error('Nature pool capacity exceeded');
          if(batch.mesh.name.includes('Leaf')){
            const seed=Math.sin(plant.x*3.1+plant.z*5.7);
            leafTone.setRGB(.90+.09*seed,.94+.045*seed,.81-.10*seed);
            batch.mesh.setColorAt(index,leafTone);
          }
          matrix.multiplyMatrices(transform.matrix,batch.local);batch.mesh.setMatrixAt(index,matrix);counts.set(batch,index+1);
        }
      }
      for(const batch of batches){batch.mesh.count=counts.get(batch)!;batch.mesh.instanceMatrix.needsUpdate=true;if(batch.mesh.instanceColor)batch.mesh.instanceColor.needsUpdate=true;batch.mesh.computeBoundingBox();batch.mesh.computeBoundingSphere();}
    },
    dispose(){scene.remove(root);batches.forEach(({mesh})=>mesh.dispose());ownedMaterials.forEach(material=>material.dispose());},
  };
}
