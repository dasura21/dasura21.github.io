import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {loadModel} from './load-model.ts';
import {createArchitecture,type BuildingSpec} from '../src/architecture.ts';
import {createEndlessDistrict} from '../src/endless.ts';

async function fixture(){
  const bytes=await readFile(new URL('../public/models/architecture.glb',import.meta.url));
  const length=bytes.readUInt32LE(12),document=JSON.parse(bytes.subarray(20,20+length).toString());
  return {template:await loadModel('architecture'),document,bytes:bytes.length};
}

test('Blender building kit keeps every near/far facade inside its metre-scale placement contract',async()=>{
  const {template,document,bytes}=await fixture();
  assert.ok(bytes<1_700_000,'architectural download budget exceeded');
  assert.ok(document.images.length>=3,'facade atlas maps missing');
  assert.ok(document.images.every((image:{bufferView?:number;uri?:string})=>image.bufferView!==undefined&&!image.uri),'models must not fetch external maps');
  const triangles=(root:THREE.Object3D)=>{let total=0;root.traverse(object=>{if(object instanceof THREE.Mesh)total+=(object.geometry.index?.count??object.geometry.attributes.position.count)/3;});return total;};
  for(const kind of ['Limestone','Brick','Glass','PortalPink','PortalRed']){
    const near=template.getObjectByName(kind+'Near')!,far=template.getObjectByName(kind+'Far')!;
    assert.ok(near&&far,`${kind} detail variants missing`);
    for(const prototype of [near,far]){
      const bounds=new THREE.Box3().setFromObject(prototype);
      assert.ok(bounds.min.x>=-.501&&bounds.max.x<=.501&&bounds.min.z>=-.501&&bounds.max.z<=.501,`${prototype.name} escapes building footprint`);
      assert.ok(bounds.min.y>=-.001&&bounds.max.y<=1.001,`${prototype.name} escapes building height`);
      prototype.traverse(object=>{if(object instanceof THREE.Mesh){assert.ok(object.geometry.attributes.uv);assert.ok([...object.geometry.attributes.position.array].every(Number.isFinite));}});
    }
    assert.ok(triangles(near)<4000,`${kind} near geometry too large`);
    assert.ok(triangles(far)<triangles(near)*.65,`${kind} far geometry does not save enough work`);
  }
});

test('architectural LOD and streamed placement reuse batches and keep draw/triangle counts bounded',async()=>{
  const {template}=await fixture(),scene=new THREE.Scene(),material=new THREE.MeshStandardMaterial();
  const palette={stone:material,shade:material,pavement:material,asphalt:material,glass:material,windows:material,steel:material,dark:material,leaves:material,trunk:material,warm:material};
  const district=createEndlessDistrict(scene,palette,true),architecture=createArchitecture(scene,template);
  const central:BuildingSpec[]=[{x:0,z:44,w:24,d:24,h:48,kind:'Limestone'},{x:45,z:-63,w:18,d:12,h:46,kind:'PortalRed'}];
  const before:THREE.Object3D[]=[];architecture.root.traverse(object=>before.push(object));
  const batches=before.filter((object):object is THREE.InstancedMesh=>object instanceof THREE.InstancedMesh);
  const resources=batches.map(batch=>[batch.geometry,batch.material,batch.instanceMatrix]);
  assert.ok(batches.length<=20,'architecture material draw budget exceeded');
  architecture.setBuildings([{x:150,z:4,w:24,d:24,h:72,kind:'Glass'}]);
  const rendered=()=>batches.reduce((sum,batch)=>sum+batch.count*(batch.geometry.index?.count??batch.geometry.attributes.position.count)/3,0);
  architecture.update(new THREE.Vector3(0,0,4));const highTriangles=rendered();
  architecture.setLowQuality(true);architecture.update(new THREE.Vector3(0,0,4));
  assert.ok(rendered()<highTriangles*.1,'phone quality did not select the baked facade at medium distance');
  architecture.setLowQuality(false);
  let maximum=0;
  for(const x of [0,120,500,5000,-5000,0]){
    const player=new THREE.Vector3(x,0,4);district.update(player);architecture.setBuildings([...central,...district.buildings]);architecture.update(player);
    let triangles=0;
    for(const batch of batches){
      assert.ok([...batch.instanceMatrix.array].every(Number.isFinite));
      triangles+=batch.count*(batch.geometry.index?.count??batch.geometry.attributes.position.count)/3;
    }
    maximum=Math.max(maximum,triangles);
    const after:THREE.Object3D[]=[];architecture.root.traverse(object=>after.push(object));assert.deepEqual(after,before);
    assert.deepEqual(batches.map(batch=>[batch.geometry,batch.material,batch.instanceMatrix]),resources);
    assert.ok(batches.some(batch=>batch.name.includes('far')&&batch.count>0),'far buildings never select simplified geometry');
  }
  assert.ok(maximum<110_000,`architecture rendered ${maximum} triangles`);
  architecture.dispose();district.dispose();material.dispose();
});

test('street-level glazing is recessed behind projecting canopies and storm mood reuses reflective neon materials',async()=>{
  const {template}=await fixture();
  const prototype=template.getObjectByName('GlassNear')!.clone();
  prototype.scale.set(24,72,24);prototype.updateMatrixWorld(true);
  const ray=new THREE.Raycaster(new THREE.Vector3(-8.7,2,-15),new THREE.Vector3(0,0,1));
  const hit=ray.intersectObject(prototype,true)[0];
  assert.ok(hit,'display glass is missing');
  assert.ok(hit.point.z> -11.6&&hit.point.z< -11.4,'shop glazing needs a real recessed opening');
  ray.set(new THREE.Vector3(-8.7,3.91,-15),new THREE.Vector3(0,0,1));
  const canopy=ray.intersectObject(prototype,true)[0];
  assert.ok(canopy.point.z< -11.94,'canopy should project ahead of glass');
  assert.ok(((canopy.object as THREE.Mesh).material as THREE.Material).name.includes('glazing'),'canopy neon must not be hidden behind a facade band');
  const architecture=createArchitecture(new THREE.Scene(),template);
  const materials=new Set<THREE.MeshStandardMaterial>();
  architecture.root.traverse(object=>{if(object instanceof THREE.Mesh&&object.material instanceof THREE.MeshStandardMaterial)materials.add(object.material);});
  const glazing=[...materials].find(material=>material.name.includes('glazing'))!;
  assert.ok(glazing.normalMap&&glazing.emissiveMap&&glazing.roughnessMap);
  const before=[glazing.normalMap,glazing.emissiveMap,glazing.roughnessMap];
  architecture.setMood(0);const daylight=glazing.emissiveIntensity,reflection=glazing.envMapIntensity;
  for(let i=0;i<40;i++)architecture.setMood(i%2);
  assert.ok(glazing.emissiveIntensity>daylight*10&&glazing.envMapIntensity>reflection);
  assert.deepEqual([glazing.normalMap,glazing.emissiveMap,glazing.roughnessMap],before);
  architecture.dispose();
});

test('each window owns four vertices and exactly one atlas tile for its interior lighting',async()=>{
  const {template}=await fixture();
  let windows=0;
  template.traverse(mesh=>{
    if(!(mesh instanceof THREE.Mesh)||!mesh.material.name.includes('glazing'))return;
    const uv=mesh.geometry.getAttribute('uv'),idx=mesh.geometry.index!;
    for(let i=0;i<idx.count;i+=6){
      const ids=new Set<number>(),keys=new Set<number>(),tiles=new Set<number>();
      for(let j=i;j<i+6;j++){
        const v=idx.getX(j);ids.add(v);keys.add(Math.floor(v*.25));
        tiles.add(Math.floor(uv.getX(v)*4)+4*Math.floor((1-uv.getY(v))*4));
      }
      assert.equal(ids.size,4,mesh.name);
      assert.equal(keys.size,1,'an interior would change light across the diagonal of '+mesh.name);
      assert.equal(tiles.size,1,'an atlas border cuts through '+mesh.name);
      windows++;
    }
  });
  assert.ok(windows>1600);
});
