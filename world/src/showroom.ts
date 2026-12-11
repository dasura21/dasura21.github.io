import * as THREE from 'three';
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js';
import type {WorldAssets} from './assets.ts';
import {createAvatar} from './avatar.ts';
import {createResearchLab} from './research.ts';

const inventory={
  drone:[['drone','Payload drone']],
  transit:[['semi','Semi'],['cybertruck','Truck'],['cybercab','Cab'],['train','Hyperloop']],
  vision:[['day','Fleece'],['night','Shell']],
  research:[['research','Research lab']]
} as const;

type Item=typeof inventory[keyof typeof inventory][number][0];
export function posePortrait(original:THREE.Group){
  const copy=cloneRig(original) as THREE.Group;
  // Quaternion-to-Euler conversion during cloning can put a half turn on
  // both X and Z. Reset all three axes before measuring this independent rig.
  copy.position.set(0,0,0);copy.visible=true;
  copy.traverse(child=>{
    if(child instanceof THREE.Mesh)child.material=Array.isArray(child.material)
      ?child.material.map(m=>m.clone()):child.material.clone();
  });
  const avatar=createAvatar(copy);
  copy.quaternion.identity();avatar.animate(0,0);
  return avatar;
}
export function stageModel(model:THREE.Object3D){
  const frame=new THREE.Group();frame.add(model);
  // A rig cloned on the street keeps its old bone transforms until a full
  // update. Measure the posed vertices in studio coordinates.
  frame.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(model,true);
  const center=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
  const unit=1/Math.max(size.x,size.y,size.z,.001);
  frame.scale.setScalar(unit);
  frame.position.set(-center.x,-bounds.min.y,-center.z).multiplyScalar(unit);
  return {frame,height:size.y*unit,width:size.x*unit,depth:size.z*unit};
}

/** One renderer, two scenes. Opening a case study pauses the actual city
 * and uses the same models, textures and lighting probe on a turntable. */
export function createShowroom(renderer:THREE.WebGLRenderer,city:THREE.Scene,assets:WorldAssets){
  const studio=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(38,1,.012,50);
  const stage=document.getElementById('rotator')!;
  const options=document.getElementById('models')!;
  const zoomButton=document.getElementById('magnify')!;
  const items=new Map<Item,ReturnType<typeof stageModel>>();
  const bg=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 pos;
      void main(){pos=position.xy;gl_Position=vec4(pos,1.,1.);}`,
    fragmentShader:`varying vec2 pos;
      void main(){
        vec2 d=(pos-vec2(.1,.2))*vec2(.93,.85);
        float light=pow(max(0.,1.1-dot(d,d)*.64),2.);
        gl_FragColor=vec4(vec3(.003,.008,.014)+light*vec3(.044,.08,.113),1.);
        #include <colorspace_fragment>
      }`
  }));
  bg.frustumCulled=false;bg.renderOrder=-99;studio.add(bg);
  const footprint={value:new THREE.Vector2(1,1)};
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(9,9).rotateX(-Math.PI/2),new THREE.ShaderMaterial({
    uniforms:{footprint},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 coord;
      void main(){coord=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 coord;uniform vec2 footprint;
      void main(){
        float r=length(coord);
        vec2 d=coord/footprint;
        float contact=exp(-dot(d,d)*3.1);
        vec3 color=mix(vec3(.034,.059,.085),vec3(.002,.005,.01),contact);
        float edge=max(.0013,fwidth(r)*.7);
        float angle=atan(coord.x,coord.y);
        float marks=step(.78,fract(angle*15.2789))*step(.619,r)*step(r,.635);
        float ring=1.-smoothstep(.0,edge,abs(r-.602));
        color+=vec3(.24,.47,.51)*(.32*ring+.17*marks);
        color+=vec3(.11,.25,.27)*.18*exp(-abs(r-.602)*52.);
        gl_FragColor=vec4(color,1.-smoothstep(.66,1.54,r));
        #include <colorspace_fragment>
      }`
  }));
  floor.position.y=-.005;studio.add(floor);
  const turntable=new THREE.Group();studio.add(turntable);
  studio.add(new THREE.HemisphereLight(0xf4fbff,0x8a7973,1.31));
  for(const [x,y,z,color,strength] of [[-3,5,4,0xffe4be,2.55],[3,2,-3,0x60dfff,3.19],[-2,2,-1,0xff9554,1.33]]){
    const light=new THREE.DirectionalLight(color,strength);light.position.set(x,y,z);studio.add(light);
  }
  let avatar:ReturnType<typeof createAvatar>|undefined,lab:ReturnType<typeof createResearchLab>|undefined;
  function get(item:Item){
    const cached=items.get(item);
    if(cached)return cached;
    let model:THREE.Object3D;
    if(item==='day'||item==='night'){
      // Separate skeleton and materials. Inspecting the other outfit must not
      // alter the player's weather, pose or locomotion state.
      avatar=posePortrait(assets.character);
      model=avatar.root;
    }else if(item==='research'){
      lab=createResearchLab(studio);
      model=lab.root;
      model.position.set(0,0,0);
      for(const child of model.children)if(child.position.y>3||child.position.z< -1.2)child.visible=false;
    }else if(item==='train')model=assets.train.getObjectByName('TrainLead')!.clone();
    else model=assets[item].clone();
    const entry=stageModel(model);items.set(item,entry);
    if(item==='day'||item==='night'){items.set('day',entry);items.set('night',entry);}
    return entry;
  }

  let current:Item='drone',yaw=0,tilt=.27,height=.6,zoom=1,previous=0;
  let auto=true,pointer:number|undefined,lastX=0,lastY=0,dragSpeed=0;
  let reduced=false;
  const setZoom=(active:boolean)=>{
    zoom=active?1.68:1;
    zoomButton.setAttribute('aria-pressed',String(active));
    zoomButton.setAttribute('aria-label',active?'Zoom out':'Zoom in');
    zoomButton.textContent=active?'−':'+';
  };
  zoomButton.addEventListener('click',()=>setZoom(zoom===1));
  function show(item:Item){
    current=item;
    const entry=get(item);
    turntable.clear();turntable.add(entry.frame);
    avatar?.setStorm(item==='night');
    height=entry.height;
    footprint.value.set(Math.max(.28,entry.width*.9),Math.max(.28,entry.depth*.82));
    const person=item==='day'||item==='night';
    yaw=person?-.3:item==='research'?-.33:item==='drone'?.55:-1.0;
    tilt=person?.105:item==='drone'?.48:.22;
    auto=true;dragSpeed=0;setZoom(false);
    for(const el of options.querySelectorAll('button'))el.setAttribute('aria-pressed',String(el.dataset.model===item));
  }
  stage.addEventListener('pointerdown',e=>{
    if(pointer!==undefined)return;
    auto=false;dragSpeed=0;lastX=e.clientX;lastY=e.clientY;pointer=e.pointerId;stage.setPointerCapture(pointer);
  });
  stage.addEventListener('pointermove',e=>{
    if(pointer!==e.pointerId)return;
    dragSpeed=(e.clientX-lastX)*.012;
    yaw+=dragSpeed;tilt=THREE.MathUtils.clamp(tilt+(e.clientY-lastY)*.007,-.035,1.39);
    lastX=e.clientX;lastY=e.clientY;
  });
  const release=(e:PointerEvent)=>{if(pointer===e.pointerId)pointer=undefined;};
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)stage.addEventListener(name,release);
  stage.addEventListener('keydown',e=>{
    if(!e.key.startsWith('Arrow'))return;
    auto=false;e.preventDefault();
    yaw+=e.key==='ArrowLeft'?-.2:e.key==='ArrowRight'?.2:0;
    tilt=THREE.MathUtils.clamp(tilt+(e.key==='ArrowUp'?.12:e.key==='ArrowDown'?-.12:0),-.035,1.39);
  });
  const size=new THREE.Vector2();
  return {
    open(id:string,storm:boolean,reduce:boolean){
      const list=inventory[id as keyof typeof inventory];
      reduced=reduce;previous=0;pointer=undefined;
      studio.environment=city.environment;studio.environmentIntensity=.85;
      options.replaceChildren();options.hidden=list.length===1;
      document.body.classList.add('inspecting');
      for(const [model,label] of list){
        const button=document.createElement('button');button.type='button';
        button.textContent=label;button.dataset.model=model;
        button.addEventListener('click',()=>show(model));options.append(button);
      }
      show(id==='vision'&&storm?'night':list[0][0]);
    },
    close(){
      document.body.classList.remove('inspecting');
      pointer=undefined;
    },
    update(now:number){
      if(previous&&now-previous<1000/46)return;
      const delta=previous?Math.min(.06,(now-previous)/1000):0;previous=now;
      const area=stage.getBoundingClientRect();
      if(area.width<1||area.height<1)return;
      const person=current==='day'||current==='night';
      if(!reduced&&auto&&!person)yaw+=delta*.122;
      if(pointer===undefined&&!reduced){dragSpeed*=Math.exp(-13*delta);yaw+=dragSpeed*delta*24;}
      if(person)avatar!.animate(reduced?0:now*.001,0);
      if(current==='research')lab!.update(reduced?0:now*.001);
      turntable.rotation.y=yaw;
      camera.aspect=area.width/area.height;camera.updateProjectionMatrix();
      const focus=height*(person&&zoom>1?.72:.48);
      const distance=(person?1.89:Math.max(1.97,1.93/camera.aspect))/zoom;
      camera.position.set(0,focus+distance*Math.sin(tilt),distance*Math.cos(tilt));camera.lookAt(0,focus,0);
      renderer.getSize(size);
      renderer.setViewport(area.x,size.y-area.bottom,area.width,area.height);
      renderer.render(studio,camera);
      renderer.setViewport(0,0,size.x,size.y);
    }
  };
}
