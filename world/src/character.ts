import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadModelAsset } from './assets.ts';
import { initPhysics } from './player.ts';
import { HISTORY_SECONDS } from './footfalls.ts';
import { createStudio, frameStudy, motions, rates, views, type Crop } from './studio.ts';

const byId=(id:string)=>document.getElementById(id)!;
const press=(id:string,active:boolean)=>byId(id).setAttribute('aria-pressed',String(active));

/** The grid stays put in world space so a sliding contact is easy to spot.
 * Fade the far lines before they become thinner than one screen pixel. */
function studioFloor(){
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(14,14).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`
        varying vec2 ground;
        varying vec2 away;
        void main(){
          ground=(modelMatrix*vec4(position,1.)).xz;
          away=position.xz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,fragmentShader:`
        varying vec2 ground;
        varying vec2 away;
        void main(){
          vec2 stepSize=max(fwidth(ground),vec2(.0001));
          vec2 interval=abs(fract(ground*2.+.5)-.5)*.5;
          vec2 line=(1.-smoothstep(vec2(.14),vec2(.94),interval/stepSize))
            *(1.-smoothstep(vec2(.016),vec2(.11),stepSize));
          float fade=1.-smoothstep(.45,3.2,length(away));
          gl_FragColor=vec4(.035,.12,.12,.22*max(line.x,line.y)*fade);
          #include <colorspace_fragment>
        }
      `,
    }));
  floor.renderOrder=-2;
  const shadow=new THREE.Mesh(floor.geometry,new THREE.ShadowMaterial({opacity:.14,color:0x132527}));
  shadow.renderOrder=-1;shadow.receiveShadow=true;floor.add(shadow);
  return floor;
}

async function openStudio(){
  const canvas=byId('character') as HTMLCanvasElement;
  const stage=byId('stage'),pause=byId('pause'),speed=byId('speed'),readout=byId('motion-preview-status');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.91;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(32,1,.04,40);
  const room=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(renderer);
  const env=pmrem.fromScene(room,.04);
  scene.environment=env.texture;scene.environmentIntensity=.42;
  room.dispose();pmrem.dispose();
  const key=new THREE.DirectionalLight(0xffeed6,2.45);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-1.75,right:1.75,bottom:-1.75,top:1.75,near:.3,far:14});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.0003;key.shadow.normalBias=.006;key.shadow.radius=4;
  const rim=new THREE.DirectionalLight(0xc8e2ff,2.1);
  const sky=new THREE.HemisphereLight(0xe6f3ff,0x6b6656,1.08);
  rim.position.set(3,3,-3);
  const floor=studioFloor();
  scene.add(sky,key,key.target,rim,floor);

  const [model]=await Promise.all([loadModelAsset('character'),initPhysics()]);
  const studio=await createStudio(scene,model.scene);
  const {walker,trace}=studio;
  const chart=byId('footfalls'),cadence=byId('cadence');
  const lanes=['left','right'].map((side,i)=>({
    status:byId(side+'-phase'),path:byId(side+'-steps'),foot:trace.feet[i]
  }));
  const updateChart=()=>{
    const value=trace.cadence?String(trace.cadence):'–';
    if(cadence.textContent!==value)cadence.textContent=value;
    const x=(t:number)=>Math.max(0,200*(1+(t-trace.time)/HISTORY_SECONDS)).toFixed(1);
    for(const {foot,status,path} of lanes){
      if(status.textContent!==foot.phase)status.textContent=foot.phase;
      const bars=foot.intervals.map(span=>'M'+x(span.start)+' 4H'+x(span.end)).join('');
      path.setAttribute('d',bars);
    }
  };
  let angle=0,crop:Crop='body',dirty=true;
  const resize=()=>{
    const {clientWidth:w,clientHeight:h}=stage;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    camera.aspect=w/h;camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);dirty=true;
  };
  new ResizeObserver(resize).observe(stage);
  resize();
  function outfit(storm:boolean){
    walker.setStorm(storm);
    // Keep soft frontal fill for reading facial motion. Let the city lights
    // catch the hood and shoulder from behind when the weather changes.
    sky.color.set(storm?0x82aeff:0xe6f3ff);
    sky.groundColor.set(storm?0x583365:0x6b6656);
    key.color.set(storm?0xc1e6ff:0xffeed6);key.intensity=storm?2.1:2.78;
    rim.color.set(storm?0xff559c:0xc8e2ff);rim.intensity=storm?4.55:2.2;
    scene.environmentIntensity=storm?.30:.42;
    stage.classList.toggle('storm',storm);
    press('day',!storm);press('rain',storm);
    byId('outfit').textContent=storm?'Arc’teryx rain shell in graphite':'Patagonia fleece in cream and teal';
    dirty=true;
  }
  byId('day').onclick=()=>outfit(false);
  byId('rain').onclick=()=>outfit(true);

  function orient(){
    for(const [i,id] of views.entries()){
      const delta=angle+walker.facing-i*Math.PI*.5;
      const active=Math.cos(delta)>.9998;
      if(byId(id).getAttribute('aria-pressed')!==String(active))press(id,active);
    }
    dirty=true;
  }
  for(const [i,id] of views.entries()){
    byId(id).onclick=()=>{angle=i*Math.PI*.5-walker.facing;orient();};
  }
  function focus(value:Crop){
    crop=value;chart.hidden=value!=='feet';
    press('feet',crop==='feet');press('detail',crop==='face');dirty=true;
  }
  byId('detail').onclick=()=>focus(crop==='face'?'body':'face');
  byId('feet').onclick=()=>focus(crop==='feet'?'body':'feet');
  let pointer:number|null=null,lastX=0;
  canvas.onpointerdown=event=>{
    if(pointer!==null)return;
    pointer=event.pointerId;lastX=event.clientX;
    canvas.setPointerCapture(pointer);
  };
  canvas.onpointermove=event=>{
    if(event.pointerId!==pointer)return;
    angle+=(event.clientX-lastX)*Math.PI*2/Math.max(460,canvas.clientWidth);
    lastX=event.clientX;orient();
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=event=>{
    if(event.pointerId===pointer)pointer=null;
  };

  function updateTransport(){
    pause.textContent=studio.paused?'Play':'Pause';
    pause.classList.toggle('play',studio.paused);
    stage.classList.toggle('paused',studio.paused);
    for(const id of motions)press(id+'-preview',studio.motion===id);
    for(const rate of rates)press('rate-'+rate,studio.rate===rate);
    dirty=true;
  }
  for(const id of motions){
    byId(id+'-preview').onclick=()=>{studio.setMotion(id);updateTransport();};
  }
  const jump=()=>{walker.jump();dirty=true;};
  byId('turn-preview').onclick=()=>{studio.turn();updateTransport();};
  byId('jump-preview').onclick=jump;
  for(const rate of rates)byId('rate-'+rate).onclick=()=>{studio.rate=rate;updateTransport();};
  function toggle(){studio.paused=!studio.paused;updateTransport();}
  function step(){studio.step();updateTransport();orient();}
  pause.onclick=toggle;byId('step').onclick=step;
  // A pointer click should not turn the next Space into another button
  // press. Keep native keyboard activation for tab-focused controls.
  byId('panel').addEventListener('click',event=>{
    if(event.detail&&(event.target as Element)?.closest('button'))canvas.focus({preventScroll:true});
  });
  addEventListener('keydown',event=>{
    if(event.altKey||event.metaKey||event.ctrlKey||event.defaultPrevented)return;
    if(event.code==='ArrowRight'){event.preventDefault();step();}
    if(event.repeat)return;
    if(event.code==='KeyK')toggle();
    if(event.code==='Escape')focus('body');
    if(event.code==='Space'&&!(event.target as HTMLElement)?.closest('button,a,input,select')){
      event.preventDefault();jump();
    }
  });

  const params=new URLSearchParams(location.search);
  outfit(params.get('outfit')==='storm');
  const motion=motions.find(id=>id===params.get('motion'));
  if(motion)studio.setMotion(motion);
  const view=views.findIndex(id=>id===params.get('view'));
  if(view>=0)angle=view*Math.PI*.5;
  const zoom=params.get('focus');
  if(zoom==='feet'||zoom==='face')focus(zoom);
  studio.rate=rates.find(r=>r===Number(params.get('rate')))??1;
  orient();updateTransport();
  let previous=performance.now();
  renderer.setAnimationLoop(time=>{
    const dt=(time-previous)/1000;previous=time;
    if(document.hidden||studio.paused&&!dirty)return;
    const before=walker.facing;
    studio.play(dt);
    if(before!==walker.facing)orient();
    const position=walker.renderPosition;
    floor.position.set(position.x,0,position.z);
    key.position.set(position.x-4.3,5,position.z+4);
    key.target.position.set(position.x,1,position.z);
    frameStudy(camera,position,angle,crop,crop==='face'?studio.faceTarget:undefined);
    const label=studio.paused?'Paused':!walker.grounded&&position.y>.033?'Airborne'
      :studio.motion==='idle'?(walker.speed>.05?'Stopping':'Standing')
      :studio.motion==='walk'?'Walking':'Running';
    const value=walker.speed.toFixed(2)+' m/s';
    if(readout.textContent!==label)readout.textContent=label;
    if(speed.textContent!==value)speed.textContent=value;
    if(!chart.hidden)updateChart();
    renderer.render(scene,camera);
    dirty=false;
  });
}
openStudio().catch(error=>{
  console.error(error);
  byId('motion-preview-status').textContent='Offline';
  byId('error').hidden=false;
});
