// Estimate the base scene's geometry in a portrait frustum independently of
// GPU speed. --circuit visits typical routes without the player or event props.
import * as THREE from 'three';
import {createWorld} from '../src/world.ts';
import {createCrew} from '../src/crew.ts';
import {createSurveyAircraft} from '../src/survey-flight.ts';
import {Dispatch} from '../src/missions.ts';
import {createDispatchScene} from '../src/dispatch-scene.ts';
import {loadModel} from '../tests/load-model.ts';
import type {WorldAssets} from '../src/assets.ts';
const names=['nature','drone','train','cybercab','cybertruck','semi','starship','tower','architecture'] as const;
const assets=Object.fromEntries(await Promise.all(names.map(async n=>[n,await loadModel(n)]))) as unknown as WorldAssets;
const scene=new THREE.Scene();
const world=createWorld(scene,assets);
const crew=createCrew(scene,world),missions=new Dispatch(),dispatch=createDispatchScene(scene,missions);
const {aircraft}=createSurveyAircraft();scene.add(aircraft);
const camera=new THREE.PerspectiveCamera(61,390/844,.12,600);
const origin=new THREE.Vector3(10.8,0,-7.74);
const sun=new THREE.OrthographicCamera(-24,24,24,-24,1,180);
const circuit=process.argv.includes('--circuit');
// X, Y, Z and heading from north in radians. Fixed poses make before/after
// comparisons independent of chase damping, traffic and a pilot's line.
const views:[number,number,number,number?][]=circuit?[
  [10,0,-7,1.57],[12,0,22,1.57],[-321,0,84,1.57],[401,18,-256,-1.57],
  [364,33,-267,0],[45,0,294,1.57],[-35,22,-305,0],[295,0,10,0]
]:[[origin.x,origin.y,origin.z],[-38,0,15.5],[25,58,-31]];
for(const [x,y,z,yaw] of views){
  const eye=new THREE.Vector3(x,y,z);
  if(yaw===undefined){
    camera.position.set(x-4.94,y+2.33,z+1.1);
    camera.lookAt(x,y+1.45,z);
  }else{
    camera.position.set(x-7*Math.sin(yaw),y+2.33,z+7*Math.cos(yaw));
    camera.lookAt(x,y+1.25,z);
  }
  camera.updateMatrixWorld();
  sun.position.set(eye.x+94,eye.y+43,eye.z-44);sun.lookAt(eye);
  world.setLowQuality(true);
  world.update(0,0,origin,0,eye);crew(0,0,eye,origin,missions,0,false,true);
  if(circuit){
    aircraft.position.copy(eye);
    aircraft.visible=y>0;
  }else dispatch(0,0,0,eye,aircraft.position,y>0,false);
  world.prepareView(camera);
  scene.updateMatrixWorld(true);
  sun.updateMatrixWorld();
  const volume=(c:THREE.Camera)=>new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));
  const primary=volume(camera),shadow=volume(sun);
  type Load={name:string;items:number;direct:number;depth:number};
  const rows:Record<string,Load>={};
  scene.traverseVisible(m=>{
    if(!(m instanceof THREE.Mesh)||Array.isArray(m.material)||!m.material.visible)return;
    const faces=(m.geometry.index?.count??m.geometry.getAttribute('position').count)/3*(m instanceof THREE.InstancedMesh?m.count:1);
    const name=m.name||m.parent?.name||m.material.name||'other';
    const item=rows[name]??(rows[name]={name,items:0,direct:0,depth:0});
    if(m instanceof THREE.BatchedMesh){
      // WebGL multi-draw submits only the active submeshes in this view.
      const sphere=new THREE.Sphere(),pose=new THREE.Matrix4();
      for(let i=0;i<m.instanceCount;i++){
        if(!m.getVisibleAt(i))continue;
        const type=m.getGeometryIdAt(i);
        m.getBoundingSphereAt(type,sphere);m.getMatrixAt(i,pose);
        sphere.applyMatrix4(pose.premultiply(m.matrixWorld));
        const triangles=m.getGeometryRangeAt(type).count/3;
        if(primary.intersectsSphere(sphere)){item.direct+=triangles;item.items=1;}
        if(m.castShadow&&shadow.intersectsSphere(sphere))item.depth+=triangles;
      }
      return;
    }
    if(!m.frustumCulled||primary.intersectsObject(m)){item.direct+=faces;item.items++;}
    if(m.castShadow&&(!m.frustumCulled||shadow.intersectsObject(m)))item.depth+=faces;
  });
  const sorted=Object.values(rows).sort((a,b)=>(b.direct+b.depth)-(a.direct+a.depth));
  console.log('Eye',eye.toArray(),'calls, triangles in color and depth (excludes avatar, UI, reflection and sky)',
    ['items','direct','depth'].map(k=>sorted.reduce((sum,v)=>sum+(v[k] as number),0)));
  if(!process.argv.includes('--brief'))console.table(sorted.slice(0,16));
}
