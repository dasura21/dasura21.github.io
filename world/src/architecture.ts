import * as THREE from 'three';

export type BuildingKind = 'Limestone'|'Brick'|'Glass'|'PortalPink'|'PortalRed';
export interface BuildingSpec { x:number; z:number; w:number; d:number; h:number; kind:BuildingKind }
const CAPACITY=144;


/** Blender prototypes share atlas textures and material batches across the whole district. */
export function createArchitecture(scene:THREE.Scene,template:THREE.Group){
  template.updateMatrixWorld(true);
  const root=new THREE.Group();root.name='Blender Chicago architecture — pooled near/far facades';scene.add(root);
  const materials=new Map<THREE.Material,THREE.Material>();
  const batches:Array<{mesh:THREE.InstancedMesh;kind:BuildingKind;far:boolean;local:THREE.Matrix4}>=[];
  for(const kind of ['Limestone','Brick','Glass','PortalPink','PortalRed'] as const){
    for(const far of [false,true]){
      const prototype=template.getObjectByName(kind+(far?'Far':'Near'));
      if(!prototype)continue;
      const inverse=prototype.matrixWorld.clone().invert();
      prototype.traverse(object=>{
        if(!(object instanceof THREE.Mesh))return;
        const original=object.material as THREE.MeshStandardMaterial;
        if(!materials.has(original)){
          const material=original.clone();
          if(original.name.includes('glazing')){material.envMapIntensity=1.25;material.roughness=.9;}
          for(const texture of [material.map,material.normalMap,material.roughnessMap,material.metalnessMap,material.emissiveMap])if(texture)texture.anisotropy=4;
          materials.set(original,material);
        }
        const mesh=new THREE.InstancedMesh(object.geometry,materials.get(original)!,CAPACITY);
        mesh.name=`${kind} ${far?'far':'near'} ${original.name}`;mesh.count=0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.castShadow=!far;mesh.receiveShadow=true;root.add(mesh);
        batches.push({mesh,kind,far,local:new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld)});
      });
    }
  }
  const transform=new THREE.Object3D(),matrix=new THREE.Matrix4();
  let buildings:BuildingSpec[]=[],cellX=Infinity,cellZ=Infinity,dirty=true,nearDistance=180;
  const counts=new Map<typeof batches[number],number>();
  function update(player:THREE.Vector3){
    const nextX=Math.floor(player.x/20),nextZ=Math.floor(player.z/20);
    if(!dirty&&nextX===cellX&&nextZ===cellZ)return;
    cellX=nextX;cellZ=nextZ;dirty=false;
    for(const batch of batches)counts.set(batch,0);
    for(const building of buildings){
      const far=Math.hypot(building.x-player.x,building.z-player.z)>nearDistance;
      transform.position.set(building.x,0,building.z);transform.scale.set(building.w,building.h,building.d);transform.updateMatrix();
      for(const batch of batches){
        if(batch.kind!==building.kind||batch.far!==far)continue;
        const index=counts.get(batch)!;
        if(index>=CAPACITY)throw new Error('Architecture pool capacity exceeded');
        matrix.multiplyMatrices(transform.matrix,batch.local);batch.mesh.setMatrixAt(index,matrix);counts.set(batch,index+1);
      }
    }
    for(const batch of batches){batch.mesh.count=counts.get(batch)!;batch.mesh.instanceMatrix.needsUpdate=true;batch.mesh.computeBoundingBox();batch.mesh.computeBoundingSphere();}
  }
  return {root,
    setLowQuality(value:boolean){nearDistance=value?110:180;dirty=true;},
    setBuildings(value:BuildingSpec[]){buildings=value;dirty=true;},update,
    setMood(storm:number){
      const blend=THREE.MathUtils.clamp(storm,0,1);
      for(const material of materials.values())if(material instanceof THREE.MeshStandardMaterial&&material.emissiveMap){
        material.emissiveIntensity=.10+blend*3.4;
        material.envMapIntensity=1.25+blend*.85;
        material.roughness=.9-blend*.18;
      }
    },
    dispose(){scene.remove(root);batches.forEach(({mesh})=>mesh.dispose());materials.forEach(material=>material.dispose());},
  };
}
