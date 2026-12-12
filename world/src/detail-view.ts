import {Box3,Frustum,Matrix4,type Camera,type InstancedMesh} from 'three';
import {RIVER_LAYER} from './river-layer.ts';

// Nearby pieces are authored consecutively. Keep one draw per material,
// with a small bounding box for each run of parts. The index is rebuilt
// only when a district is recycled. World collisions use the full set.
function indexDetails(mesh:InstancedMesh){
  const matrix=new Matrix4(),box=new Box3();
  const matrices=mesh.instanceMatrix.array.slice(0,16*mesh.count);
  const rgb=mesh.instanceColor?.array.slice(0,3*mesh.count);
  const chunks:{bounds:Box3;visible:boolean;size:number;matrices:typeof matrices;rgb:typeof rgb}[]=[];
  mesh.updateWorldMatrix(true,false);
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  for(let start=0;start<mesh.count;start+=16){
    const end=Math.min(start+16,mesh.count),bounds=new Box3();
    for(let i=start;i<end;i++){
      mesh.getMatrixAt(i,matrix);
      bounds.union(box.copy(mesh.geometry.boundingBox!).applyMatrix4(matrix.premultiply(mesh.matrixWorld)));
    }
    chunks.push({bounds,visible:true,size:end-start,
      matrices:matrices.subarray(16*start,16*end),rgb:rgb?.subarray(3*start,3*end)});
  }
  return function draw(frustum:Frustum|null){
    let changed=false;
    for(const part of chunks){
      const visible=!frustum||frustum.intersectsBox(part.bounds);
      if(part.visible!==visible){changed=true;part.visible=visible;}
    }
    if(!changed)return;
    let count=0;
    for(const part of chunks){
      if(!part.visible)continue;
      mesh.instanceMatrix.array.set(part.matrices,16*count);
      if(part.rgb)mesh.instanceColor!.array.set(part.rgb,3*count);
      count+=part.size;
    }
    mesh.count=count;
    mesh.visible=count>0;
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  };
}

export class DetailView{
  private readonly groups=new Map<InstancedMesh,ReturnType<typeof indexDetails>>();
  private filtered=false;
  private readonly frustum=new Frustum();
  private readonly projection=new Matrix4();
  // Only for fixed, opaque pieces whose reflections and shadows are not
  // sampled on low. The full set is restored for the desktop mirror camera.
  register(mesh:InstancedMesh){
    this.groups.delete(mesh);
    if(mesh.count<48||mesh.castShadow||mesh.layers.isEnabled(RIVER_LAYER))return;
    if(Array.isArray(mesh.material)||mesh.material.transparent)return;
    this.groups.set(mesh,indexDetails(mesh));
  }
  prepare(camera:Camera,low:boolean){
    if(!this.filtered&&!low)return null;
    this.filtered=low;
    if(low){
      camera.updateWorldMatrix(true,false);
      this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    const view=low?this.frustum:null;
    this.groups.forEach(draw=>draw(view));
    return view;
  }
}
