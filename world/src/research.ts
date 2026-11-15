import * as THREE from 'three';
import type {CollisionBox,Exhibit} from './contracts';
import {createWayfindingSign} from './signage.ts';

export const RESEARCH_EXHIBIT:Exhibit={
  id:'research',title:'Research, with a feedback loop.',subtitle:'04 / STATE–LAKE · UNDERGRADUATE RESEARCH',
  body:'At UIC, I analyze rheometer data to understand how non-Newtonian materials respond to flow. My work connects Python analysis, repeatability checks, transient response and careful questions about sample preparation. What excites me next is a laboratory that learns: robots handle repeatable experiments, simulations predict what to try, and real measurements continually correct the models. Scientists set the questions and decide what counts as convincing evidence. This pavilion imagines that closed loop—hypothesize, simulate, measure, update.',
  position:[58,0,.6],link:'../projects/research/index.html',linkLabel:'My research and the future of the lab',
};

/** Enclosed benchtop demonstration of a future lab, rather than live lab data. */
export function createResearchLab(scene:THREE.Scene){
  const root=new THREE.Group();root.name='State–Lake — autonomous research pavilion';root.position.set(58,0,-3.6);scene.add(root);
  const white=new THREE.MeshStandardMaterial({color:0xd9e6e3,roughness:.44,metalness:.25});
  const dark=new THREE.MeshStandardMaterial({color:0x182b38,roughness:.48,metalness:.5});
  const purple=new THREE.MeshStandardMaterial({color:0xc1a2f9,emissive:0x7855d7,emissiveIntensity:.45,roughness:.38});
  const cyan=new THREE.MeshStandardMaterial({color:0x8be8e6,emissive:0x4caac3,emissiveIntensity:.4,roughness:.35});
  const glass=new THREE.MeshStandardMaterial({color:0x9cd5df,transparent:true,opacity:.13,depthWrite:false,roughness:.16});
  const cube=new THREE.BoxGeometry(1,1,1),cylinder=new THREE.CylinderGeometry(.5,.5,1,20);
  const part=(geometry:THREE.BufferGeometry,material:THREE.Material,p:number[],s:number[],parent=root)=>{
    const mesh=new THREE.Mesh(geometry,material);mesh.position.set(p[0],p[1],p[2]);mesh.scale.set(s[0],s[1],s[2]);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  };
  part(cube,white,[0,4.15,0],[10,.25,4.2]);part(cube,purple,[0,4.3,2.06],[9.8,.045,.07]);
  for(const x of [-4.6,4.6]){part(cube,dark,[x,2.02,-1.6],[.16,4.04,.16]);part(cube,white,[x,.02,-1.6],[.4,.04,.4]);}
  const title=createWayfindingSign('STATE / LAKE','RESEARCH / AUTONOMOUS LABS',8.8,'#c3a2ff');title.position.set(0,3.55,2.12);root.add(title);
  part(cube,dark,[0,.56,0],[7.8,1.12,2.3]);part(cube,white,[0,1.17,0],[8,.1,2.45]);
  part(cube,glass,[0,2.0,1.14],[8,1.55,.025]);
  for(const x of [-3.8,3.8])part(cube,glass,[x,2,0],[.025,1.55,2.3]);
  part(cylinder,dark,[-2.5,1.45,0],[1.1,.45,1.1]);part(cylinder,cyan,[-2.5,1.72,0],[.8,.09,.8]);
  part(cube,white,[-2.5,2,-.4],[.24,1.3,.24]);part(cube,white,[-2.5,2.65,-.08],[.9,.16,.75]);
  const spindle=part(cylinder,dark,[-2.5,2.16,.05],[.045,.78,.045]);
  part(cylinder,purple,[0,1.35,0],[.75,.25,.75]);
  const shoulder=new THREE.Group();shoulder.position.set(0,1.48,0);root.add(shoulder);
  part(cube,white,[0,.4,0],[.16,.8,.16],shoulder);
  const elbow=new THREE.Group();elbow.position.y=.8;shoulder.add(elbow);
  part(cylinder,purple,[0,0,0],[.25,.22,.25],elbow);
  part(cube,white,[.35,0,0],[.7,.13,.13],elbow);
  for(const side of [-1,1])part(cube,dark,[.72,-.13,side*.08],[.04,.25,.035],elbow);
  for(let i=0;i<5;i++)part(cylinder,i%2?cyan:purple,[1.35+i*.36,1.4,.28],[.18,.36,.18]);
  const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(.51,1),new THREE.MeshBasicMaterial({color:0xa7a7ff,wireframe:true}));mesh.position.set(2.8,2.28,-.1);root.add(mesh);
  const label=createWayfindingSign('SIMULATE / MEASURE / LEARN','A VISION OF THE FUTURE LAB',5,'#a7e9e2');label.position.set(0,.62,1.2);root.add(label);
  root.updateMatrixWorld(true);
  const colliders:CollisionBox[]=[
    {center:[58,.65,-3.6],half:[4,.65,1.25]},
    {center:[58,4.15,-3.6],half:[5,.15,2.1]},
    ...[-4.6,4.6].map(x=>({center:[58+x,2.02,-5.2] as [number,number,number],half:[.1,2.02,.1] as [number,number,number]})),
  ];
  return {root,colliders,
    update(time:number){shoulder.rotation.z=Math.sin(time*.55)*.26;elbow.rotation.z=-.6+Math.sin(time*.55+.8)*.28;spindle.rotation.y=time*.7;mesh.rotation.y=time*.14;},
    setMood(storm:number){purple.emissiveIntensity=.45+storm*.8;cyan.emissiveIntensity=.4+storm*.7;},
  };
}
