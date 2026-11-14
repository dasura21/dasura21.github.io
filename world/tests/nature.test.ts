import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {readFile} from 'node:fs/promises';
import {loadModel} from './load-model.ts';
import {createNature,type PlantSpec} from '../src/nature.ts';
import {createEndlessDistrict} from '../src/endless.ts';
import {createPavement} from '../src/surfaces.ts';

const triangles=(root:THREE.Object3D)=>{let value=0;root.traverse(object=>{if(object instanceof THREE.Mesh)value+=(object.geometry.index?.count??object.geometry.attributes.position.count)/3;});return value;};

test('Blender trees export cutout branchlets, compact near/far topology and packed concrete PBR maps',async()=>{
  const template=await loadModel('nature');
  const bytes=await readFile(new URL('../public/models/nature.glb',import.meta.url));
  const doc=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  assert.ok(bytes.length<1_400_000,'nature download budget exceeded');
  assert.ok(doc.images.every((image:{bufferView?:number;uri?:string})=>image.bufferView!==undefined&&!image.uri));
  const foliage=doc.materials.find((material:{name:string})=>material.name.includes('Leaf'));
  assert.equal(foliage.alphaMode,'MASK','foliage must discard transparent pixels instead of sorting alpha blend');
  const paving=doc.materials.find((material:{name:string})=>material.name==='Riverwalk concrete PBR');
  assert.ok(paving.normalTexture&&paving.pbrMetallicRoughness.baseColorTexture&&paving.pbrMetallicRoughness.metallicRoughnessTexture);
  for(const kind of ['Elm','Maple','Shrub']){
    const near=template.getObjectByName(kind+'Near')!,far=template.getObjectByName(kind+'Far')!;
    assert.ok(near&&far);assert.ok(triangles(near)<2000&&triangles(far)<300);
    assert.ok(triangles(far)<triangles(near)*.4,'distant canopy saves too little geometry');
    const bounds=new THREE.Box3().setFromObject(near);
    assert.ok(bounds.min.y>=-.01&&bounds.max.y<6.3,'tree must remain rooted below the lowest transit deck');
  }
});

test('nature LOD preserves bounded pools and existing collisions across ten kilometres',async()=>{
  const template=await loadModel('nature'),scene=new THREE.Scene(),material=new THREE.MeshStandardMaterial();
  const palette={stone:material,shade:material,pavement:material,asphalt:material,glass:material,windows:material,steel:material,dark:material,leaves:material,trunk:material,warm:material};
  const district=createEndlessDistrict(scene,palette,true,true);
  const legacy=createEndlessDistrict(new THREE.Scene(),palette,true,false);
  const nature=createNature(scene,template);
  const central:PlantSpec[]=[{kind:'Elm',x:0,z:7,scale:1},{kind:'Maple',x:80,z:7,scale:1},{kind:'Shrub',x:3,z:7,scale:1}];
  const objects:THREE.Object3D[]=[];nature.root.traverse(object=>objects.push(object));
  const batches=objects.filter((object):object is THREE.InstancedMesh=>object instanceof THREE.InstancedMesh);
  const resources=batches.map(mesh=>[mesh.geometry,mesh.material,mesh.instanceMatrix]);
  assert.ok(batches.length<=12);
  let maximum=0;
  for(const x of [0,60,130,500,5000,-5000,0]){
    const player=new THREE.Vector3(x,0,4);district.update(player);legacy.update(player);
    assert.deepEqual(district.colliders,legacy.colliders,'foliage detail changed walking collisions');
    nature.setPlants([...central,...district.plants]);nature.update(player);
    const count=()=>batches.reduce((sum,mesh)=>sum+mesh.count*(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3,0);
    const high=count();nature.setLowQuality(true);nature.update(player);assert.ok(count()<=high);maximum=Math.max(maximum,count());
    for(const mesh of batches)assert.ok([...mesh.instanceMatrix.array].every(Number.isFinite));
    assert.deepEqual(batches.map(mesh=>[mesh.geometry,mesh.material,mesh.instanceMatrix]),resources);
    const after:THREE.Object3D[]=[];nature.root.traverse(object=>after.push(object));assert.deepEqual(after,objects);
    nature.setLowQuality(false);
  }
  assert.ok(maximum<35_000,'pooled mobile vegetation triangle budget exceeded');
  nature.dispose();district.dispose();legacy.dispose();material.dispose();
});

test('concrete uses metric world projection and stays non-metallic through weather shading',async()=>{
  const material=createPavement(await loadModel('nature'));
  assert.equal(material.metalness,0);assert.ok(material.map&&material.normalMap&&material.roughnessMap);
  for(const map of [material.map,material.normalMap,material.roughnessMap])assert.equal(map!.wrapS,THREE.RepeatWrapping);
  const shader={vertexShader:'#include <uv_vertex>\n#include <begin_vertex>',fragmentShader:'#include <map_fragment>',uniforms:{}};
  material.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms,{} as THREE.WebGLRenderer);
  assert.ok(shader.vertexShader.includes('instanceMatrix*pavingPosition'),'scaled district instances must contribute world coordinates');
  assert.ok(shader.vertexShader.includes('modelMatrix*pavingPosition'));
  assert.ok(shader.fragmentShader.includes('pavingWorld.xz/vec2(1.2,.6)'),'slab grid must use metre dimensions, not stretched tile UVs');
  material.dispose();
});
