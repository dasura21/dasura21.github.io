import {indexDetails} from './detail-view.ts';
import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';
import type { CollisionBox } from './contracts.ts';
import type { BuildingSpec } from './architecture.ts';
import type { PlantSpec } from './nature.ts';
import { createDistrictWayfinding } from './signage.ts';

export const CITY_TILE_WIDTH = 132;
export const CITY_POOL_SIZE = 9;

type V3 = [number, number, number];
type Palette = Record<'stone'|'shade'|'pavement'|'asphalt'|'glass'|'windows'|'steel'|'dark'|'leaves'|'trunk'|'warm', THREE.Material>&{truss?:THREE.Material};
type Part = { shape: 'box'|'cylinder'|'leaf'; material: THREE.Material; position: V3; scale: V3; pitch:number; curb?:boolean };

/** Fixed-capacity east/west district. The bespoke tile at zero remains in world.ts. */
export function createEndlessDistrict(scene: THREE.Scene, palette: Palette, detailedArchitecture = false, detailedNature = false) {
  const root = new THREE.Group(); root.name = 'Continuous Riverwalk — nine recycled districts'; scene.add(root);
  const wayfinding=createDistrictWayfinding(scene);
  const parts: Part[] = [];
  const localBuildings: BuildingSpec[] = [];
  // The northeast parcel of the west tile is occupied by Marina City.
  // Recess its entire block together, including its trim, camera and physics.
  const parcelZ=(tile:number,x:number,z:number)=>tile===-1&&x>38&&z<-74&&z>-103?z-24:z;
  const localPlants:PlantSpec[]=[];let plants:PlantSpec[]=[];
  let buildings: BuildingSpec[] = [];
  const localColliders: CollisionBox[] = [];
  const cameraBoxes: CollisionBox[] = [];
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(.5, .5, 1, 10),
    leaf: new THREE.IcosahedronGeometry(.5, 1),
  };
  const add = (material: THREE.Material, position: V3, scale: V3, shape: Part['shape'] = 'box',pitch=0) => parts.push({material,position,scale,shape,pitch});
  const collider = (position: V3, size: V3, camera = false) => {
    const box: CollisionBox = { center: position, half: [size[0]/2,size[1]/2,size[2]/2] };
    localColliders.push(box); if(camera)cameraBoxes.push(box);
  };
  collider([-63,1.35,8.6],[.13,2.7,.13]);
  const solid = (material: THREE.Material, position: V3, scale: V3) => { add(material,position,scale); collider(position,scale,true); };
  add(palette.shade,[0,-1.05,10.5],[132,2,41]);
  add(palette.pavement,[0,-.13,0],[132,.24,20]);
  add(palette.shade,[0,-1.2,-62],[132,2,24]);
  add(palette.pavement,[0,-.13,-62],[132,.24,24]);
  add(palette.asphalt,[0,-.08,18.5],[132,.14,17]);
  add(palette.pavement,[0,-.13,29],[132,.24,4]);
  for(const z of [10,27]){
    const d=z===10?.34:.45;
    add(palette.stone,[-21.5,.08,z],[89,.16,d]);
    add(palette.stone,[52.5,.08,z],[27,.16,d]);
    parts.push({material:palette.stone,position:[31,.08,z],scale:[16,.16,d],pitch:0,shape:'box',curb:true});
  }
  // Beyond the street grid, the original riverfront continues indefinitely.
  add(palette.shade,[0,.075,42],[132,.15,22]);collider([0,1,42],[132,2,22],true);
  add(palette.pavement,[0,.075,-85],[132,.15,24]);collider([0,3,-85],[132,6,24],true);
  for(let x=-64;x<=64;x+=8){
    add(palette.stone,[x,.009,19],[3,.02,.12]);
  }
  // Every tile has a level bridge and uninterrupted river edge protection.
  add(palette.pavement,[31,-.04,-30],[12,.15,42]);
  collider([-20.5,1,-30],[91,5,40]);collider([51.5,1,-30],[29,5,40]);
  for(const z of [-9.7,-50.5]){
    for(const [x,width] of [[-20.5,91],[51.5,29]]){
      add(palette.stone,[x,.1,z],[width,.2,.5]);
      add(palette.steel,[x,1.1,z],[width,.065,.075]);
      add(palette.steel,[x,.54,z],[width,.045,.06]);
      collider([x,.6,z],[width,1.2,.35]);
    }
    for(let x=-65;x<=65;x+=5)if(x<25||x>37){
      add(palette.steel,[x,.215,z],[.18,.03,.22]);
      add(palette.steel,[x,.715,z],[.075,.97,.075]);
    }
  }
  // Deep red Warren trusses with lit bearings, contrasted with the
  // cross-braced Wabash bridge in the centre. Keep the deck level for walking.
  const truss=palette.truss??palette.steel;
  for(const x of [25.1,36.9]){
    add(truss,[x,.315,-30],[.36,.72,41]);
    collider([x,1.34,-30],[.37,2.68,41],true);
    add(truss,[x,2.51,-30],[.21,.22,41]);
    add(palette.warm,[x,2.37,-30],[.10,.052,40.8]);
    const span=40.8/14;
    for(let j=0;j<14;j++){
      const mid=-50.4+(j+.5)*span;
      add(truss,[x,1.55,mid],[.168,.171,Math.hypot(span,1.89)],'box',(j%2?1:-1)*Math.atan2(1.89,span));
      add(truss,[x,j%2?2.44:.667,mid-span/2],[.245,.385,.44]);
    }
    for(const z of [-50.3,-30,-9.7]){
      add(truss,[x,1.4,z],[.24,2.53,.26]);
      add(palette.stone,[x,.12,z],[.81,.64,.96]);
      add(palette.warm,[x,2.76,z],[.21,.218,.208]);
    }
  }
  // Frontage windows and skyline are instanced across the entire pool, not per building.
  const blocks: [number,number,number,number,number][] = [
    [-48,44,28,24,39],[-15,46,29,28,61],[12,45,18,26,47],[53,46,20,28,77],
    [-48,-87,28,26,64],[-16,-89,28,28,43],[12,-91,18,32,87],[53,-88,20,27,54],
  ];
  for(const [i,[x,z,w,d,h]] of blocks.entries()){
    const material=i%3===0?palette.stone:palette.glass;
    localBuildings.push({x,z,w,d,h,kind:i%3===0?'Limestone':i%3===1?'Glass':'Brick'});
    collider([x,h/2,z],[w,h,d],true);
    if(detailedArchitecture)continue;
    add(material,[x,h/2,z],[w,h,d]);
    const front=z>0?z-d/2-.02:z+d/2+.02;
    for(let y=4;y<h-2;y+=4){
      add(palette.windows,[x,y,front],[w-.8,1.4,.06]);
      add(palette.steel,[x,y-1.5,front],[w,.13,.07]);
    }
    for(let dx=-w/2+3;dx<w/2;dx+=5)add(palette.steel,[x+dx,h/2,front],[.13,h,.12]);
    add(palette.dark,[x,h+.5,z],[w*.9,1,d*.9]);
  }
  for(let i=0;i<5;i++){
    const x=-55+i*27,z=-140-(i%2)*40,h=90+(i%3)*32;
    localBuildings.push({x,z,w:22,d:25,h,kind:'Glass'});
    if(detailedArchitecture)continue;
    add(palette.glass,[x,h/2,z],[22,h,25]);
    for(let y=4;y<h;y+=6)add(palette.windows,[x,y,z+12.6],[21,.65,.08]);
  }
  for(const x of [-52,-25,2,49]){
    solid(palette.stone,[x,.33,7],[3.3,.66,2.4]);
    localPlants.push({x,z:7,scale:1,kind:x%2?'Maple':'Elm'});
    for(const dx of [-.8,.8])localPlants.push({x:x+dx,z:7,scale:.75,kind:'Shrub',y:.65});
    if(!detailedNature){
      add(palette.leaves,[x,.8,7],[3,.5,2.2]);
      add(palette.trunk,[x,2,7],[.3,4,.3],'cylinder');
      add(palette.leaves,[x,4.1,7],[4,3.1,3.8],'leaf');
    }
    collider([x,2,7],[.7,4,.7]);
  }
  // A continuous north-bank promenade. Plantings stay behind the walking
  // lane and clear of workers travelling alongside the railing.
  for(const [i,x] of [-57,-35,-14,11,43,59].entries()){
    const z=i%3===2?-66.4:-60.25;
    const scale=.93+.094*(i%4);
    solid(palette.shade,[x,.25,z],[4,.52,2.5]);
    add(palette.stone,[x,.527,z],[4.1,.094,2.61]);
    add(palette.trunk,[x,.581,z],[3.78,.023,2.35]);
    add(palette.warm,[x,.29,z+1.26],[3.56,.05,.032]);
    localPlants.push({x,z,scale,kind:i%2?'Elm':'Maple'});
    if(!detailedNature){
      add(palette.trunk,[x,2.1,z],[.31,4.21,.31],'cylinder');
      add(palette.leaves,[x,4.7,z],[4.75,3.51,4.3],'leaf');
    }
    collider([x,1.9,z],[.68,3.8,.68]);
    // Facing the river with a recessed metal plinth and a cantilevered back.
    const seat=x-3.29;
    add(palette.shade,[seat,.208,z],[1.86,.43,.497]);
    add(palette.trunk,[seat,.48,z],[2.35,.12,.73]);
    add(palette.trunk,[seat,.829,z-.386],[2.35,.592,.082],'box',-.142);
    collider([seat,.547,z-.05],[2.35,1.12,.91],true);
    const pole=x+2.49;
    add(palette.steel,[pole,.135,z],[.312,.29,.31]);
    add(palette.steel,[pole,2.224,z],[.097,4.02,.097]);
    add(palette.dark,[pole,4.25,z],[.639,.119,.64]);
    add(palette.warm,[pole,4.12,z],[.469,.165,.462]);
    collider([pole,2,z],[.21,4,.21]);
  }
  // Leave the full bridge throat clear, including its turning arc.
  for(const x of [-60,-36,-12,12,42,60]){
    add(palette.steel,[x,.005,9.6],[.26,.03,.26]);
    add(palette.steel,[x,2.61,9.6],[.11,5.18,.11],'cylinder');
    add(palette.dark,[x+.7,5.1,9.6],[1.6,.1,.55]);
    collider([x,2.61,9.6],[.11,5.18,.11]);
    collider([x+.7,5.1,9.6],[1.6,.15,.55]);
    add(palette.warm,[x+.7,5.03,9.6],[1.4,.035,.42]);
  }
  const grouped = new Map<string,Part[]>();
  for(const part of parts){const key=part.shape+part.material.uuid;const list=grouped.get(key)??[];list.push(part);grouped.set(key,list);}
  const batches=[...grouped.values()].map(list=>{
    const mesh=new THREE.InstancedMesh(geometries[list[0].shape],list[0].material,list.length*CITY_POOL_SIZE);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.castShadow=list[0].material===palette.dark||list[0].material===palette.stone;mesh.receiveShadow=true;
    reflectInRiver(mesh);root.add(mesh);return {mesh,parts:list};
  });
  const proxyMaterial=new THREE.MeshBasicMaterial({visible:false});
  const proxySlots=Array.from({length:CITY_POOL_SIZE},()=>cameraBoxes.map(box=>{
    const proxy=new THREE.Mesh(geometries.box,proxyMaterial);proxy.scale.set(box.half[0]*2,box.half[1]*2,box.half[2]*2);root.add(proxy);return proxy;
  }));
  const cameraObstacles:THREE.Object3D[]=[];
  let colliders:CollisionBox[]=[];
  let centre=Number.NaN;
  const temp=new THREE.Object3D();
  const banks:ReturnType<typeof indexDetails>[]=[];
  function update(player:THREE.Vector3):boolean{
    const next=Math.floor((player.x+CITY_TILE_WIDTH/2)/CITY_TILE_WIDTH);
    if(next===centre)return false;
    centre=next;wayfinding.update(centre);colliders=[];buildings=[];plants=[];cameraObstacles.length=0;
    for(let slot=0;slot<CITY_POOL_SIZE;slot++){
      const tile=centre+slot-Math.floor(CITY_POOL_SIZE/2),offset=tile*CITY_TILE_WIDTH;
      // The same parcel decision is applied to fallback art, instancing,
      // Rapier and camera occluders. Do not leave invisible podium walls.
      const inner=Math.abs(tile)<=3;
      const skipped=([x,,z]:V3)=>tile===0||(inner&&(z<=-120||x===0&&(z===42||z===-85)));
      for(const batch of batches)batch.parts.forEach((part,i)=>{
        temp.position.set(part.position[0]+offset,part.position[1],parcelZ(tile,part.position[0],part.position[2]));
        temp.rotation.set(part.pitch,0,0);
        temp.scale.set(...part.scale);if(skipped(part.position)||(part.curb&&inner&&(part.position[2]===27||Math.abs(tile)>=2)))temp.scale.setScalar(0);
        temp.updateMatrix();batch.mesh.setMatrixAt(slot*batch.parts.length+i,temp.matrix);
      });
      proxySlots[slot].forEach((proxy,i)=>{
        const box=cameraBoxes[i];proxy.position.set(box.center[0]+offset,box.center[1],parcelZ(tile,box.center[0],box.center[2]));proxy.visible=!skipped(box.center);proxy.updateMatrixWorld(true);
        if(proxy.visible)cameraObstacles.push(proxy);
      });
      if(tile!==0)for(const plant of localPlants)plants.push({...plant,x:plant.x+offset});
      if(tile!==0)for(const building of localBuildings){
        if(inner&&building.z<=-120)continue;
        // Leave a recess for Marina City's twin corncobs. Vary the occupied
        // heights deterministically so consecutive districts differ in profile.
        const phase=tile*4.831+building.x*1.769+building.z*.67;
        buildings.push({...building,x:building.x+offset,z:parcelZ(tile,building.x,building.z),h:building.h*(.96+.25*Math.cos(phase))});
      }
      if(tile!==0)for(const box of localColliders)if(!skipped(box.center))colliders.push({center:[box.center[0]+offset,box.center[1],parcelZ(tile,box.center[0],box.center[2])],half:box.half});
    }
    banks.length=0;
    for(const {mesh} of batches){
      mesh.count=mesh.instanceMatrix.count;mesh.visible=true;
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingBox();mesh.computeBoundingSphere();
      banks.push(indexDetails(mesh,true));
    }
    root.updateMatrixWorld(true);return true;
  }
  update(new THREE.Vector3());
  return {root,cameraObstacles,get plants(){return plants;},get buildings(){return buildings;},get colliders(){return colliders;},get centreTile(){return centre;},update,
    prepareView(view:THREE.Frustum|null,eye:THREE.Vector3){
      for(const draw of banks)draw(view,eye);
      root.visible=batches.some(batch=>batch.mesh.visible);
    },
    dispose(){wayfinding.dispose();scene.remove(root);Object.values(geometries).forEach(geometry=>geometry.dispose());proxyMaterial.dispose();batches.forEach(({mesh})=>mesh.dispose());},
  };
}
