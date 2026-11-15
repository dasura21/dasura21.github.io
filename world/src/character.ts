import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createAvatar } from './avatar.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {sampleJump,PREPARATION_TIME,FLIGHT_TIME} from './jump.ts';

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
    camera.position.add(avatar.root.position);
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
  const view=(angle:number)=>{avatar.root.rotation.y=angle;canvas.focus({preventScroll:true});};
  document.querySelector('#front')!.addEventListener('click',()=>view(0));
  document.querySelector('#back')!.addEventListener('click',()=>view(Math.PI));
  document.querySelector('#side')!.addEventListener('click',()=>view(Math.PI/2));
  let targetSpeed=0,previewSpeed=0,previous=performance.now()/1000;
  for(const [id,speed,label] of [['idle',0,'Idle'],['walk',1.7,'Walk · 1.7 m/s'],['run',4.6,'Run · 4.6 m/s']] as const){
    document.querySelector('#'+id+'-preview')!.addEventListener('click',()=>{
      targetSpeed=speed;detail=false;document.body.classList.remove('detail-view');document.querySelector('#detail')!.setAttribute('aria-pressed','false');layout();
      for(const option of ['idle','walk','run'])document.querySelector('#'+option+'-preview')!.setAttribute('aria-pressed',String(option===id));
      document.querySelector('#motion-preview-status')!.textContent=label+' · Drag to rotate';
      canvas.focus({preventScroll:true});
    });
  }
  document.querySelector('#detail')!.addEventListener('click',()=>{detail=!detail;document.body.classList.toggle('detail-view',detail);document.querySelector('#detail')!.setAttribute('aria-pressed',String(detail));layout();});
  let pointer:number|null=null,lastX=0;
  canvas.addEventListener('pointerdown',event=>{if(pointer!==null)return;pointer=event.pointerId;lastX=event.clientX;canvas.setPointerCapture(pointer);});
  canvas.addEventListener('pointermove',event=>{if(event.pointerId!==pointer)return;avatar.root.rotation.y+=(event.clientX-lastX)*.01;lastX=event.clientX;});
  const stop=(event:PointerEvent)=>{if(event.pointerId===pointer)pointer=null;};
  canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);canvas.addEventListener('lostpointercapture',stop);
  let jumpElapsed=10;
  const jump=()=>{if(jumpElapsed<PREPARATION_TIME+FLIGHT_TIME+.2||detail)return;jumpElapsed=0;};
  document.querySelector('#jump-preview')!.addEventListener('click',()=>{jump();canvas.focus({preventScroll:true});});
  addEventListener('keydown',event=>{if(event.code==='Space'&&!event.repeat&&!(event.target as HTMLElement)?.closest('button,a,input,select')){event.preventDefault();jump();}});
  // Direct review links can start the existing controls in a useful pose.
  const preview=new URLSearchParams(location.search),initialMotion=preview.get('motion');
  if(preview.get('view')==='side')avatar.root.rotation.y=Math.PI/2;
  if(initialMotion==='walk'||initialMotion==='run')document.querySelector<HTMLButtonElement>('#'+initialMotion+'-preview')!.click();
  const displacement=new THREE.Vector3();
  renderer.setAnimationLoop(time=>{
    const seconds=time/1000,dt=Math.min(.05,Math.max(0,seconds-previous));previous=seconds;if(document.hidden)return;
    const oldSpeed=previewSpeed;previewSpeed=THREE.MathUtils.damp(previewSpeed,detail?0:targetSpeed,7,dt);
    jumpElapsed+=dt;const jumping=sampleJump(jumpElapsed),oldHeight=avatar.root.position.y;
    displacement.set(Math.sin(avatar.root.rotation.y),0,Math.cos(avatar.root.rotation.y)).multiplyScalar(previewSpeed*dt);
    avatar.root.position.add(displacement);camera.position.add(displacement);floor.position.add(displacement);
    avatar.root.position.y=jumping.height;camera.position.y+=jumping.height-oldHeight;
    avatar.animate(seconds,previewSpeed,previewSpeed*dt,{acceleration:dt?(previewSpeed-oldSpeed)/dt:0,turnRate:0,...jumping,heightAboveGround:jumping.height});renderer.render(scene,camera);
  });
} catch(error){console.error(error);document.querySelector<HTMLElement>('#error')!.hidden=false;}
