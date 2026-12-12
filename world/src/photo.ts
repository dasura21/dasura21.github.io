import {Euler,MathUtils,type PerspectiveCamera} from 'three';
import {frameSkyline} from './skyline-show.ts';
import {saveJPEG} from './postcards.ts';

type SceneView='bridge'|'garden'|'skyline';

export function frameReward(camera:PerspectiveCamera,scene:SceneView){
  if(scene==='skyline')frameSkyline(camera);
  else if(scene==='bridge'){
    camera.position.set(31-Math.max(35,41/camera.aspect),8,-31);
    camera.lookAt(31,2.4,-30);
  }else{
    // Leave room for the outer petals and the person on the far edge
    // of the fourth tread, including the narrow portrait crop.
    const distance=Math.max(8.7,1+5.56/(camera.aspect*Math.tan(camera.fov*Math.PI/360)));
    camera.position.set(12.65+.25*distance,3.44,-57+.968*distance);
    camera.lookAt(12.65,2.59,-57);
  }
}

/** Pause the simulation, keep the real camera in its collision-safe spot and
 * rotate the lens. All output comes from the current WebGL canvas. */
export function createPhotoMode(dialog:HTMLDialogElement,camera:PerspectiveCamera,frame:HTMLCanvasElement,
  render:(view?:SceneView,elapsed?:number)=>void,pause:()=>void,reduced:()=>boolean){
  const control=<T extends HTMLElement>(id:string)=>dialog.querySelector<T>('#'+id)!;
  const freeze=control<HTMLButtonElement>('freeze-show');
  let view:SceneView|undefined,clock=0,live=false;
  function play(value:boolean){
    live=value;freeze.textContent=live?'Freeze':'Play';
  }
  freeze.addEventListener('click',()=>{play(!live);area.focus({preventScroll:true});});
  const grid=control<HTMLButtonElement>('photo-grid');
  const info=control<HTMLElement>('photo-hint');
  const save=control<HTMLButtonElement>('photo-save');
  const zoom=control<HTMLInputElement>('photo-zoom');
  const area=control<HTMLDivElement>('viewfinder');
  const orientation=new Euler(0,0,0,'YXZ');
  const home=camera.quaternion.clone();
  const savedPosition=camera.position.clone(),savedRotation=camera.quaternion.clone();
  let homeZoom=1,dirty=false;
  let start:{id:number;x:number;y:number;lat:number;lon:number;moved:boolean}|undefined;
  function adjust(){
    orientation.x=MathUtils.clamp(orientation.x,-1.5,1.5);
    camera.quaternion.setFromEuler(orientation);
    camera.zoom=homeZoom*Number(zoom.value);
    camera.updateProjectionMatrix();
    control('photo-mag').textContent=Number(zoom.value).toFixed(1)+'×';
    dirty=true;
  }
  function reset(){
    zoom.value='1';
    orientation.setFromQuaternion(home,'YXZ');
    adjust();
  }
  function draw(dt:number){
    if(!dialog.open||(!dirty&&!live))return;
    if(live)clock+=Math.max(0,Math.min(dt,.1));
    dirty=false;render(view,clock);
  }
  function open(scene?:SceneView){
    view=scene;clock=0;
    freeze.hidden=view!=='skyline';
    play(view==='skyline'&&!reduced());
    savedPosition.copy(camera.position);savedRotation.copy(camera.quaternion);
    if(scene)frameReward(camera,scene);
    home.copy(camera.quaternion);homeZoom=camera.zoom;
    info.textContent=scene==='skyline'?'Skyline show · All six complete':'Drag to frame · Tap to hide controls';
    dialog.classList.remove('clean');
    document.body.classList.add('photographing');
    dialog.showModal();pause();reset();
    area.focus({preventScroll:true});
  }
  dialog.addEventListener('close',()=>{
    document.body.classList.remove('photographing');
    camera.position.copy(savedPosition);camera.quaternion.copy(savedRotation);camera.zoom=homeZoom;camera.updateProjectionMatrix();
    start=undefined;dirty=false;live=false;view=undefined;
  });
  zoom.addEventListener('input',adjust);
  grid.addEventListener('click',()=>grid.setAttribute('aria-pressed',String(dialog.classList.toggle('grid'))));
  control('photo-reset').addEventListener('click',reset);
  save.addEventListener('click',async()=>{
    save.disabled=true;
    try{
      if(live)play(false);
      render(view,clock);
      await saveJPEG(frame,'dasura-2047-chicago');
      info.textContent='Photo ready · JPEG without controls';
    }catch{info.textContent='Couldn’t save the photo. Try again.';}
    finally{
      save.disabled=false;
      if(dialog.open)area.focus({preventScroll:true});
    }
  });
  area.addEventListener('pointerdown',e=>{
    if(start||e.button!==0)return;
    area.setPointerCapture(e.pointerId);
    start={id:e.pointerId,x:e.clientX,y:e.clientY,lat:orientation.x,lon:orientation.y,moved:false};
  });
  area.addEventListener('pointermove',e=>{
    if(!start||start.id!==e.pointerId)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if(!start.moved&&Math.abs(dx)+Math.abs(dy)<4)return;
    start.moved=true;
    const scale=camera.getEffectiveFOV()*Math.PI/(180*area.clientHeight);
    orientation.x=start.lat-dy*scale;
    orientation.y=start.lon+dx*scale;
    adjust();
  });
  area.addEventListener('pointerup',e=>{
    if(start?.id!==e.pointerId)return;
    if(!start.moved)dialog.classList.toggle('clean');
    start=undefined;
  });
  area.addEventListener('lostpointercapture',e=>{if(start?.id===e.pointerId)start=undefined;});
  area.addEventListener('wheel',e=>{
    e.preventDefault();
    zoom.value=String(Number(zoom.value)*Math.exp(-e.deltaY*.002));adjust();
  },{passive:false});
  document.addEventListener('keydown',e=>{
    if(!dialog.open||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.code==='KeyP'){e.preventDefault();e.stopPropagation();if(!e.repeat)dialog.close();return;}
    if(e.code==='KeyH'){if(!e.repeat)dialog.classList.toggle('clean');area.focus({preventScroll:true});return;}
    if(e.target!==area)return;
    const rate=.063/camera.zoom;
    if(e.code==='ArrowRight')orientation.y-=rate;
    else if(e.code==='ArrowLeft')orientation.y+=rate;
    else if(e.code==='ArrowDown')orientation.x-=rate;
    else if(e.code==='ArrowUp')orientation.x+=rate;
    else if(e.code==='Space'){if(view==='skyline')play(!live);else dialog.classList.toggle('clean');}
    else return;
    e.preventDefault();adjust();
  });
  return {open:()=>open(),reveal:open,draw,refresh(){
    if(view&&view!=='skyline'){
      frameReward(camera,view);
      home.copy(camera.quaternion);
      reset();
    }
    dirty=true;draw(0);
  }};
}
