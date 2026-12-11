import * as THREE from 'three';

export type BuildingKind = 'Limestone'|'Brick'|'Glass'|'PortalPink'|'PortalRed';
export interface BuildingSpec { x:number; z:number; w:number; d:number; h:number; kind:BuildingKind }
const CAPACITY=144;


/** Blender prototypes share atlas textures and material batches across the whole district. */
export function createArchitecture(scene:THREE.Scene,template:THREE.Group){
  template.updateMatrixWorld(true);
  const root=new THREE.Group();root.name='Blender Chicago architecture — pooled near/far facades';scene.add(root);
  const dusk={value:0};
  // World-space reflected skyline, with per-room mullions and reflected
  // sunset. One shared program across the whole instanced glazing atlas.
  const glazing=(material:THREE.MeshStandardMaterial)=>{
    material.envMapIntensity=1.25;material.roughness=.61;
    material.onBeforeCompile=shader=>{
      shader.uniforms.dusk=dusk;
      shader.vertexShader='varying vec3 facadeP; varying vec3 facadeN; varying vec2 facadeID;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        facadeP=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
        facadeN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal);
        facadeID=instanceMatrix[3].xz;`);
      shader.fragmentShader=`varying vec3 facadeP; varying vec3 facadeN; varying vec2 facadeID;
        uniform float dusk;
        float roomHash(vec2 v){
          vec3 p=fract(vec3(v.xyx)*vec3(.1891,.11969,.16787));
          p+=dot(p,p.yzx+18.12);
          return fract((p.x+p.y)*p.z);
        }
      `+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 ray=normalize(facadeP-cameraPosition);
        float depthFade=smoothstep(0.,9.,facadeP.y);
        float f=pow(1.-abs(dot(facadeN,ray)),3.);
        vec2 wall=vec2(facadeP.x+facadeP.z,facadeP.y);
        vec2 cell=wall/vec2(2.64,3.17);
        float room=roomHash(floor(cell)+facadeID);
        float seed=roomHash(facadeID);
        vec3 bounce=reflect(ray,facadeN);
        float angle=atan(bounce.x,bounce.z);
        float line=angle*7.+seed;
        float block=roomHash(vec2(floor(line),1.));
        float skyline=smoothstep(.20,.26,bounce.y+facadeP.y*.009-block*.44);
        float sunlight=pow(max(0.,dot(bounce,normalize(vec3(1.,.22,-.46)))),24.);
        vec3 glassSky=mix(vec3(.54,.76,.98),vec3(.026,.11,.24),dusk);
        vec3 glint=glassSky*(.08+.42*skyline)*(.4+.6*f);
        glint+=vec3(1.,.54,.21)*sunlight*(1.-dusk)*1.3;
        float arc=step(.80,roomHash(floor(vec2(line*8.,bounce.y*38.))));
        glint+=mix(vec3(.35,.12,.03),vec3(.01,.16,.37),block)*arc*(1.-skyline)*dusk;
        vec3 interior=mix(vec3(1.,.54,.21),vec3(.38,.77,1.),smoothstep(.67,.8,roomHash(floor(cell)+13.)));
        float activeRoom=smoothstep(.57,.66,room);
        float blinds=mix(.38,1.,smoothstep(.17,.26,fract(cell.y+room*.14)));
        float mullion=smoothstep(.035,.06,min(fract(cell.x),1.-fract(cell.x)));
        float wallMask=1.-smoothstep(.36,.6,abs(facadeN.y));
        float depth=clamp(.75+seed*.41,.73,1.08);
        vec3 night=interior*activeRoom*blinds*mullion*dusk*(.23+seed*.68);
        totalEmissiveRadiance*=mix(vec3(1.),mix(vec3(1.),interior,.5),dusk);
        totalEmissiveRadiance+=(glint*depth+night)*wallMask*(.42+.58*depthFade);
        diffuseColor.rgb*=mix(.72,1.05,room)*mix(vec3(.85,.99,1.0),vec3(.5,.76,1.),seed);
      `);
    };
  };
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
          if(original.name.includes('glazing'))glazing(material);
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
      const blend=THREE.MathUtils.clamp(storm,0,1);dusk.value=blend;
      for(const material of materials.values())if(material instanceof THREE.MeshStandardMaterial&&material.emissiveMap){
        material.emissiveIntensity=.16+blend*5.25;
        material.envMapIntensity=1.25+blend*.85;
        material.roughness=.61-blend*.21;
      }
    },
    dispose(){scene.remove(root);batches.forEach(({mesh})=>mesh.dispose());materials.forEach(material=>material.dispose());},
  };
}
