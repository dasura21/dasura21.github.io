import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAvatar } from './avatar.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

try {
  const canvas=document.querySelector<HTMLCanvasElement>('#character')!;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.95;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#e2e4db');
  const camera=new THREE.PerspectiveCamera(34,1,.05,30);
  const room=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(renderer);
  const env=pmrem.fromScene(room,.04);scene.environment=env.texture;scene.environmentIntensity=.65;
  room.dispose();pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xe6f3ff,0x6b6656,1.4));
  const key=new THREE.DirectionalLight(0xffecd2,2.5);key.position.set(-3,5,5);scene.add(key);
  const rim=new THREE.DirectionalLight(0xc8e2ff,2);rim.position.set(3,3,-3);scene.add(rim);
  const model=await new GLTFLoader().loadAsync(new URL('./models/character.glb',document.baseURI).href);
  const avatar=createAvatar(model.scene);avatar.root.rotation.y=-.2;scene.add(avatar.root);
  const floor=new THREE.Mesh(new THREE.CylinderGeometry(.52,.55,.035,64),new THREE.MeshStandardMaterial({color:0xb9c3b6,roughness:.9}));
  floor.position.y=-.025;scene.add(floor);
  let detail=false;
  const layout=()=>{
    const mobile=innerWidth<700;
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    if(detail){camera.position.set(0,1.68,1.35);camera.lookAt(0,1.64,0);}
    else{camera.position.set(0,1.5,mobile?4.8:3.7);camera.lookAt(0,mobile?1.04:.94,0);}
    camera.setViewOffset(innerWidth,innerHeight,detail?0:innerWidth*(mobile?-.12:-.2),detail?0:innerHeight*(mobile?-.03:0),innerWidth,innerHeight);
    renderer.setSize(innerWidth,innerHeight,false);
  };
  addEventListener('resize',layout);layout();
  const setStorm=(storm:boolean)=>{
    avatar.setStorm(storm);
    document.querySelector('#day')!.setAttribute('aria-pressed',String(!storm));
    document.querySelector('#rain')!.setAttribute('aria-pressed',String(storm));
    document.querySelector('#outfit')!.textContent=storm?'Graphite Arc’teryx rain shell. Hood up, ready for the storm.':'Cream Patagonia fleece, teal trim. A brighter Chicago.';
  };
  document.querySelector('#day')!.addEventListener('click',()=>setStorm(false));
  document.querySelector('#rain')!.addEventListener('click',()=>setStorm(true));
  document.querySelector('#front')!.addEventListener('click',()=>avatar.root.rotation.y=0);
  document.querySelector('#back')!.addEventListener('click',()=>avatar.root.rotation.y=Math.PI);
  document.querySelector('#detail')!.addEventListener('click',()=>{detail=!detail;document.body.classList.toggle('detail-view',detail);document.querySelector('#detail')!.setAttribute('aria-pressed',String(detail));layout();});
  let pointer:number|null=null,lastX=0;
  canvas.addEventListener('pointerdown',event=>{if(pointer!==null)return;pointer=event.pointerId;lastX=event.clientX;canvas.setPointerCapture(pointer);});
  canvas.addEventListener('pointermove',event=>{if(event.pointerId!==pointer)return;avatar.root.rotation.y+=(event.clientX-lastX)*.01;lastX=event.clientX;});
  const stop=(event:PointerEvent)=>{if(event.pointerId===pointer)pointer=null;};
  canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);canvas.addEventListener('lostpointercapture',stop);
  renderer.setAnimationLoop(time=>{if(document.hidden)return;avatar.animate(time/1000,0);renderer.render(scene,camera);});
} catch(error){console.error(error);document.querySelector<HTMLElement>('#error')!.hidden=false;}
