// Run with node --experimental-strip-types art/analyze-shoes.ts
import {pathToFileURL} from 'node:url';
import * as THREE from 'three';
import {createWalker} from '../src/player.ts';
import {loadCharacter} from '../tests/load-character.ts';

type Facet={tri:THREE.Triangle;box:THREE.Box3};
const ray=new THREE.Ray(),hit=new THREE.Vector3();

function crosses(a:THREE.Triangle,b:THREE.Triangle){
  for(let i=0;i<3;i++){
    const start=i===0?a.a:i===1?a.b:a.c;
    const end=i===0?a.b:i===1?a.c:a.a;
    ray.origin.copy(start);ray.direction.subVectors(end,start);
    const length=ray.direction.length();
    if(length<1e-8)continue;
    ray.direction.divideScalar(length);
    if(ray.intersectTriangle(b.a,b.b,b.c,false,hit)&&hit.distanceTo(start)<=length+1e-8)return true;
  }
  return false;
}

// Build one collision mesh for each rigid shoe, in its own ankle's local
// coordinates. Ignore sock and trouser vertices that flex with the shin.
function shoeGeometry(root:THREE.Group,ankle:THREE.Object3D){
  const local:THREE.Vector3[]=[],points:THREE.Vector3[]=[],facets:Facet[]=[];
  const inv=ankle.matrixWorld.clone().invert(),bound=new THREE.Box3();
  for(const name of ['Rubber_sole','Charcoal_trail_shoe','Deep_detail']){
    const mesh=root.getObjectByName('Common__'+name) as THREE.SkinnedMesh;
    mesh.skeleton.update();
    const {index,attributes:{position,skinIndex,skinWeight}}=mesh.geometry;
    const vertices=new Map<number,THREE.Vector3>();
    for(let i=0;i<position.count;i++){
      if(mesh.skeleton.bones[skinIndex.getX(i)]!==ankle||skinWeight.getX(i)<.999)continue;
      local.push(mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv));
      const world=new THREE.Vector3();vertices.set(i,world);points.push(world);
    }
    const vertex=(i:number)=>vertices.get(index?index.getX(i):i);
    for(let i=0;i<(index?.count??position.count);i+=3){
      const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
      if(a&&b&&c)facets.push({tri:new THREE.Triangle(a,b,c),box:new THREE.Box3()});
    }
  }
  if(facets.length<100)throw Error('Missing rigid shoe geometry');
  return {facets,bound,update:(inverse:THREE.Matrix4)=>{
    bound.makeEmpty();
    relative.multiplyMatrices(inverse,ankle.matrixWorld);
    for(let i=0;i<points.length;i++)bound.expandByPoint(points[i].copy(local[i]).applyMatrix4(relative));
  }};
}
const relative=new THREE.Matrix4();

export function shoesIntersect(root:THREE.Group){
  root.updateMatrixWorld(true);
  const shoes=['Ankle_R','Ankle_L'].map(name=>shoeGeometry(root,root.getObjectByName(name)!));
  const inverse=new THREE.Matrix4();
  return ()=>{
    root.updateMatrixWorld(true);
    inverse.copy(root.matrixWorld).invert();
    for(const shoe of shoes)shoe.update(inverse);
    if(!shoes[0].bound.intersectsBox(shoes[1].bound))return false;
    for(const shoe of shoes)for(const {tri,box} of shoe.facets){
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
    }
    for(const a of shoes[0].facets){
      if(!a.box.intersectsBox(shoes[1].bound))continue;
      for(const b of shoes[1].facets){
        if(a.box.intersectsBox(b.box)&&(crosses(a.tri,b.tri)||crosses(b.tri,a.tri)))return true;
      }
    }
    return false;
  };
}

export async function sweepShoes(rates:number[],speeds:number[],actions:number[],starts:number[]){
  const root=await loadCharacter();
  let speed=0,time=0,episodes=0,hits=0,frames=0,first;
  const input={yaw:0,pitch:0,getMove:()=>({forward:speed/4.6,x:0,run:true})};
  const walker=await createWalker(new THREE.Scene(),root,input);
  try{
    const intersects=shoesIntersect(root);
    walker.setEnabled(true);
    for(const hz of rates)for(const approach of speeds)for(const degrees of actions)for(const start of starts){
      // An angle of zero means release, wait for a partial stop and walk off to the left.
      episodes++;
      speed=0;walker.reset({x:0,z:0,yaw:-Math.PI});walker.update(1/60,time+=1/60);
      speed=approach;
      for(let i=0;i<Math.floor(hz*start);i++)walker.update(1/hz,time+=1/hz);
      if(degrees)input.yaw+=degrees*Math.PI/180;
      else speed=0;
      for(let i=0;i<hz*2;i++){
        if(!degrees&&i===Math.round(hz*.435)){speed=approach;input.yaw+=Math.PI/2;}
        walker.update(1/hz,time+=1/hz);frames++;
        if(intersects()){first??={hz,approach,degrees,start,i};hits++;}
      }
    }
  }finally{walker.dispose();}
  return {episodes,frames,hits,first};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=await sweepShoes([20,60,120],[.18,.37,.54,.79,1.17,1.4,1.7,2.2,2.7,3.3,3.9,4.6],
    [45,90,-90,135,-135,180,0],Array.from({length:10},(_,i)=>1.12+.127*i));
  console.log(result);
  if(result.hits)process.exitCode=1;
}
