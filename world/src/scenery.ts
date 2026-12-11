import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const TAU=2*Math.PI;
export type Shape = 'block'|'round'|'ball'|'rod'|'ring'|'shadow'|'light'|'glow';
type Dimensions = [number,number,number];
const up=new THREE.Vector3(0,1,0);
const cached=new Map<number,THREE.Color>();
function tint(hex:number){
  const c=cached.get(hex);if(c)return c;
  const value=new THREE.Color(hex);cached.set(hex,value);return value;
}

/** Instance clusters share one render item per primitive, regardless of the
 * number of actors/parts. Dynamic clusters reuse their arrays each tick. */
export function cluster(parent:THREE.Object3D,name:string,capacity:Partial<Record<Shape,number>>,moving=false){
  const group=new THREE.Group();
  group.name=name;
  parent.add(group);
  const metal=new THREE.MeshStandardMaterial({roughness:.47,metalness:.18});
  const bulb=new THREE.MeshBasicMaterial({toneMapped:false});
  const dummy=new THREE.Object3D(),matrix=new THREE.Matrix4();
  const colour=new THREE.Color(),delta=new THREE.Vector3();
  const batches=new Map<Shape,THREE.InstancedMesh>();
  const limits=new Map<Shape,number>();
  function soft(shadow:boolean){
    return new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      blending:shadow?THREE.NormalBlending:THREE.AdditiveBlending,
      vertexShader:`varying vec2 vP; varying vec3 vTint;
        void main(){
          vP=uv*2.0-1.0; vTint=instanceColor;
          ${shadow?
            'vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.0);':
            'vec4 p=modelViewMatrix*instanceMatrix[3]; p.xy+=position.xy*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));'}
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`varying vec2 vP; varying vec3 vTint;
        void main(){
          float r=dot(vP,vP);
          float f=max(0.0,1.-r);
          ${shadow?
            'gl_FragColor=vec4(.008,.012,.018,vTint.r*f*f);':
            'gl_FragColor=vec4(vTint,f*f*f/(1.+r*34.));'}
          #include <colorspace_fragment>
        }`
    });
  }
  for(const [key,count] of Object.entries(capacity)){
    const kind=key as Shape;
    const geometry=kind==='ball'?new THREE.SphereGeometry(.5,10,7):
      kind==='round'?new RoundedBoxGeometry(1,1,1,1,.22):
      kind==='rod'?new THREE.CylinderGeometry(.5,.5,1,10):
      kind==='ring'?new THREE.TorusGeometry(.48,.018,5,32):
      kind==='shadow'?new THREE.PlaneGeometry().rotateX(-Math.PI/2):
      kind==='glow'?new THREE.PlaneGeometry():new THREE.BoxGeometry();
    const material=kind==='glow'||kind==='shadow'?soft(kind==='shadow'):kind==='light'?bulb:metal;
    const mesh=new THREE.InstancedMesh(geometry,material,count);
    mesh.name=name+' · '+kind;mesh.count=0;
    mesh.castShadow=mesh.receiveShadow=material===metal;
    mesh.frustumCulled=!moving;
    mesh.setColorAt(0,colour);
    if(moving){
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    }
    if(kind==='shadow')mesh.renderOrder=1;
    if(kind==='glow')mesh.renderOrder=3;
    group.add(mesh);
    batches.set(kind,mesh);limits.set(kind,count);
  }
  function stamp(kind:Shape,color:number,base?:THREE.Matrix4,intensity=1){
    const batch=batches.get(kind);
    if(!batch||batch.count>=limits.get(kind)!)throw Error(name+' exceeded '+kind+' budget');
    dummy.updateMatrix();
    if(base)matrix.multiplyMatrices(base,dummy.matrix);else matrix.copy(dummy.matrix);
    batch.setMatrixAt(batch.count,matrix);
    colour.copy(tint(color)).multiplyScalar(intensity);batch.setColorAt(batch.count++,colour);
  }
  function add(kind:Shape,color:number,x:number,y:number,z:number,w:number,h:number,d:number,
               rx=0,ry=0,rz=0,base?:THREE.Matrix4,intensity=1){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(rx,ry,rz);
    stamp(kind,color,base,intensity);
  }
  function strut(color:number,start:Dimensions,end:Dimensions,radius:number,kind:Shape='rod',base?:THREE.Matrix4){
    dummy.position.set(...start);delta.set(...end).sub(dummy.position);
    dummy.position.addScaledVector(delta,.5);dummy.scale.set(radius,delta.length(),radius);
    dummy.quaternion.setFromUnitVectors(up,delta.normalize());stamp(kind,color,base);
  }
  function shadow(x:number,z:number,width:number,depth:number,alpha=.5,y=.003,angle=0){
    add('shadow',0xffffff,x,y,z,width,1,depth,0,angle,0,undefined,alpha);
  }
  function glow(color:number,x:number,y:number,z:number,w:number,h:number,brightness:number,base?:THREE.Matrix4){
    add('glow',color,x,y,z,w,h,1,0,0,0,base,brightness);
  }
  function clear(){for(const mesh of batches.values())mesh.count=0;}
  function flush(){
    for(const mesh of batches.values()){
      mesh.visible=mesh.count>0;
      if(mesh.count===0)continue;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor!.needsUpdate=true;
      if(!moving)mesh.computeBoundingSphere();
    }
  }
  function dispose(){
    parent.remove(group);
    const surfaces=new Set<THREE.Material>([metal,bulb]);
    for(const mesh of batches.values()){
      mesh.dispose();mesh.geometry.dispose();
      surfaces.add(mesh.material as THREE.Material);
    }
    for(const m of surfaces)m.dispose();
  }
  return {add,strut,shadow,glow,clear,flush,group,batches,dispose};
}

export function randomSource(seed:number){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
