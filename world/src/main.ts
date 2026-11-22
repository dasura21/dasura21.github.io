import { installPostcards } from './postcards';
import * as THREE from 'three';
import { RiverSurvey, createSurveyBeacon } from './river-survey';
import { createSurveyAircraft, SurveyFlight, SURVEY_LEVELS } from './survey-flight';
import { PlayerInput } from './input';
import { createWorld } from './world';
import { createPlayer } from './player';
import { createAtmosphere } from './atmosphere';
import { Ambience } from './audio';
import { StormMusic } from './music.ts';
import { loadWorldAssets } from './assets';
import { createDiscovery, markerPosition, separateMarkers,PROJECT_IDS,createStationReminder } from './discovery';
import { createVideoPlayback } from './video-stand';
import type { Exhibit } from './contracts';

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
type Preferences={storm:boolean;quality:'auto'|'high'|'low';reduced:boolean;sensitivity:number};
const saved=(()=>{try{return JSON.parse(localStorage.getItem('dasura2047-settings-v1')||'{}');}catch{return {};}})();
const prefs:Preferences={storm:saved?.storm===true,quality:['high','low'].includes(saved?.quality)?saved.quality:'auto',reduced:saved?.reduced??matchMedia('(prefers-reduced-motion: reduce)').matches,sensitivity:Number.isFinite(saved?.sensitivity)?Math.max(.4,Math.min(1.8,saved.sensitivity)):1};
const save=()=>{try{localStorage.setItem('dasura2047-settings-v1',JSON.stringify(prefs));}catch{/* Private browsing/storage denial must not prevent play. */}};
const params=new URLSearchParams(location.search), debug=params.has('debug');
const touch=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0||params.has('touch');
document.body.classList.toggle('touch',touch);
$<HTMLInputElement>('touch-toggle').checked=touch;
$<HTMLInputElement>('motion').checked=prefs.reduced;
$<HTMLSelectElement>('quality').value=prefs.quality;
$<HTMLInputElement>('sensitivity').value=String(prefs.sensitivity);
$('diagnostics').hidden=!debug;
const guide=$<HTMLDialogElement>('guide'),exhibitDialog=$<HTMLDialogElement>('exhibit');
const canvas=$<HTMLCanvasElement>('world'), audio=new Ambience();
const music=new StormMusic(()=>$<HTMLAudioElement>('storm-music'),Math.random,()=>{
  $('music').setAttribute('aria-pressed','false');
  $('music').setAttribute('aria-label','Turn storm music on');$('music').title='Turn storm music on';
  $('mode-status').textContent='Music could not play. Tap MUSIC to try again.';
  $('mode-status').classList.add('show');setTimeout(()=>$('mode-status').classList.remove('show'),3000);
},level=>audio.setMusicLevel(level));
const stationReminder=createStationReminder();
$('dismiss-station-reminder').addEventListener('click',()=>{stationReminder.dismiss();$('station-reminder').hidden=true;});
let ready=false,playing=false,running=false,contextLost=false;
let controller:Awaited<ReturnType<typeof createPlayer>>;
let nearest:Exhibit|undefined;

function showError(message:string){$('error-detail').textContent=message;$('error').hidden=false;controller?.setEnabled(false);}
$('retry').addEventListener('click',()=>location.reload());

async function start(){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(56,innerWidth/innerHeight,.12,600);
  camera.position.set(0,3.8,10);camera.lookAt(0,1.2,0);
  installPostcards($<HTMLButtonElement>('postcard'), canvas, () => renderer.render(scene, camera),
    () => prefs.storm ? 'After dark · Storm edition' : 'By daylight · Optimistic edition');
  const atmosphere=createAtmosphere(scene,renderer);
  $('load-status').textContent='Loading the city fleet';
  const assets=await loadWorldAssets((loaded,total)=>$('load-status').textContent=`Loading Blender models · ${loaded} / ${total}`);
  const video=$<HTMLVideoElement>('trucking-video');
  const playback=createVideoPlayback(video,message=>$('stand-play').textContent=message);
  const world=createWorld(scene,assets,video);
  let storage:Storage|undefined;try{storage=localStorage;}catch{}
  const discovery=createDiscovery(storage);
  let activeExhibit:string|undefined;
  $('reset-discovery').addEventListener('click',()=>{discovery.reset();guide.close();});
  $('stand-play').addEventListener('click',()=>{playback.toggle();canvas.focus({preventScroll:true});});
  $('load-status').textContent='Preparing David and the walking controls';
  controller=await createPlayer(scene,camera,world.colliders,world.cameraObstacles,canvas,$('joystick'),$('stick'),assets.character);
  const flight = new SurveyFlight();
  const survey = new RiverSurvey(), beacon = createSurveyBeacon();
  scene.add(beacon.mesh);
  let surveying=false;
  const surveyInstruction=$('survey-instruction');
  const altitudeLabel=$('flight-altitude'), levelButton=$('flight-height');
  function surveyControls(){
    const button=$('survey-route');
    button.textContent=surveying?'End survey':'Start survey';
    button.setAttribute('aria-pressed',String(surveying));
    surveyInstruction.hidden=!surveying;
    beacon.update(survey,camera,flight.active&&surveying);
  }
  $('survey-route').addEventListener('click',()=>{
    surveying=!surveying;
    if(surveying)survey.reset();
    surveyControls();
    canvas.focus({preventScroll:true});
  });
  const {aircraft:surveyAircraft,spin} = createSurveyAircraft();
  scene.add(surveyAircraft);
  const flightInput = new PlayerInput(canvas, $('joystick'), $('stick'));
  flightInput.setSensitivity(prefs.sensitivity);
  controller.setSensitivity(prefs.sensitivity);
  controller.setEnabled(false);
  let actualDpr=1;
  const resize=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setPixelRatio(actualDpr);renderer.setSize(innerWidth,innerHeight,false);};
  const quality=()=>{
    const low=prefs.quality==='low'||(prefs.quality==='auto'&&touch);
    // Keep resolution stable during play; transient slow frames must not leave
    // the world permanently soft after movement stops.
    actualDpr=Math.min(devicePixelRatio||1,low?1.2:1.7);
    atmosphere.setLowQuality(low);world.setLowQuality(low);resize();
  };
  quality();addEventListener('resize',resize);
  atmosphere.setReducedMotion(prefs.reduced);world.setReducedMotion(prefs.reduced);
  const status=$('mode-status');let statusTimer:ReturnType<typeof setTimeout>;
  const setMood=(storm:boolean,announce=true)=>{
    prefs.storm=storm;save();atmosphere.setStorm(storm);controller.setStorm(storm);
    $('optimistic').classList.toggle('selected',!storm);$('optimistic').setAttribute('aria-pressed',String(!storm));
    $('storm').classList.toggle('selected',storm);$('storm').setAttribute('aria-pressed',String(storm));
    document.body.dataset.mood=storm?'storm':'optimistic';
    music.setStorm(storm?1:0);
    if(announce){status.textContent=storm?'THE CITY, AFTER THE STORM ROLLS IN':'A BRIGHTER TOMORROW';status.classList.add('show');clearTimeout(statusTimer);statusTimer=setTimeout(()=>status.classList.remove('show'),2400);if(playing&&!guide.open&&!exhibitDialog.open)canvas.focus({preventScroll:true});}
  };
  setMood(prefs.storm,false);
  $('optimistic').addEventListener('click',()=>setMood(false));$('storm').addEventListener('click',()=>setMood(true));
  const clearRun=()=>{running=false;controller.setRunning(false);$('run').setAttribute('aria-pressed','false');};
  const syncEnabled=()=>{const enabled=playing&&!guide.open&&!exhibitDialog.open&&!document.hidden&&!contextLost;controller.setEnabled(enabled && !flight.active);flightInput.setEnabled(enabled && flight.active);if(!enabled || flight.active)clearRun();};
  const updateFlightControls = () => {
    document.body.classList.toggle('flying', flight.active);
    if(!flight.active)surveyAircraft.rotation.set(0,surveyAircraft.rotation.y,0);
    if (flight.position.y) surveyAircraft.position.copy(flight.position);
    $('survey-toggle').textContent = flight.active ? 'End flight' : 'Fly drone';
    $('survey-toggle').setAttribute('aria-pressed', String(flight.active));
    $('flight-panel').hidden = !flight.active;
    surveyControls();
    syncEnabled();
    canvas.focus({preventScroll:true});
  };
  const toggleFlight = () => {
    if (!playing || guide.open || exhibitDialog.open || contextLost) return;
    if (flight.active) flight.disconnect(camera);
    else {
      if (!flight.connect(camera, controller.position.x)) return;
      flightInput.yaw = -1.12;
      flightInput.pitch = .38;
    }
    updateFlightControls();
  };
  const changeHeight = () => {
    if (flight.active) flight.changeLevel();
    canvas.focus({preventScroll:true});
  };
  $('survey-toggle').addEventListener('click', toggleFlight);
  $('flight-height').addEventListener('click', changeHeight);
  addEventListener('blur',clearRun);
  const openGuide=()=>{guide.showModal();syncEnabled();};
  $('menu-button').addEventListener('click',openGuide);
  $('resume').addEventListener('click',()=>guide.close());
  document.querySelectorAll<HTMLButtonElement>('dialog .close').forEach(button=>button.addEventListener('click',()=>button.closest('dialog')!.close()));
  for(const dialog of [guide,exhibitDialog])dialog.addEventListener('close',()=>{syncEnabled();if(playing)canvas.focus({preventScroll:true});});
  $('exhibit-back').addEventListener('click',()=>exhibitDialog.close());
  const openExhibit=(item:Exhibit)=>{
    if(guide.open)guide.close();
    activeExhibit=item.id;discovery.visit(item.id);$('trucking-player').hidden=item.id!=='transit';if(item.id==='transit')playback.prepare();
    $('exhibit-title').textContent=item.title;$('exhibit-subtitle').textContent=item.subtitle;$('exhibit-body').textContent=item.body;
    const link=$<HTMLAnchorElement>('exhibit-link');link.hidden=!item.link;
    if(item.link){link.href=item.link;link.textContent=(item.linkLabel||'View the project')+' ↗';}
    exhibitDialog.showModal();syncEnabled();
    dispatchEvent(new CustomEvent('portfolio:station',{detail:{id:item.id}}));
  };
  exhibitDialog.addEventListener('close',()=>{if(!exhibitDialog.open)dispatchEvent(new CustomEvent('portfolio:station',{detail:{id:null}}));});
  document.querySelectorAll<HTMLButtonElement>('[data-exhibit]').forEach(button=>button.addEventListener('click',()=>{
    const item=world.exhibits.find(e=>e.id===button.dataset.exhibit);if(item)openExhibit(item);
  }));
  $('interact').addEventListener('click',()=>{if(nearest)openExhibit(nearest);});
  addEventListener('keydown',event=>{
    const focused=event.target as HTMLElement;
    if(focused.closest('button,input,select,a,dialog'))return;
    if(event.code==='Escape'&&playing&&!guide.open&&!exhibitDialog.open){event.preventDefault();openGuide();}
    if (playing && !guide.open && !exhibitDialog.open && !event.repeat) {
      if (event.code==='KeyF') { event.preventDefault(); toggleFlight(); }
      if (event.code==='KeyR' && flight.active) { event.preventDefault(); changeHeight(); }
    }
    if(!flight.active&&event.code==='KeyE'&&!event.repeat&&playing&&!guide.open&&!exhibitDialog.open&&nearest){event.preventDefault();openExhibit(nearest);}
  });
  $('enter').addEventListener('click',()=>{if(!ready)return;playing=true;$('welcome').hidden=true;$('hud').hidden=false;syncEnabled();canvas.focus({preventScroll:true});dispatchEvent(new CustomEvent('portfolio:interaction',{detail:{action:'world_enter'}}));});
  $('reset').addEventListener('click',()=>{flight.disconnect(camera);updateFlightControls();controller.reset();running=false;controller.setRunning(false);$('run').setAttribute('aria-pressed','false');canvas.focus({preventScroll:true});});
  $('run').addEventListener('click',()=>{running=!running;controller.setRunning(running);$('run').setAttribute('aria-pressed',String(running));canvas.focus({preventScroll:true});});
  $('jump').addEventListener('click',()=>{controller.jump();canvas.focus({preventScroll:true});});
  $('sound').addEventListener('click',async()=>{try{const enabled=await audio.toggle();$('sound').setAttribute('aria-pressed',String(enabled));$('sound').setAttribute('aria-label',enabled?'Mute ambient sound':'Turn ambient sound on');$('sound').title=enabled?'Mute ambient sound':'Turn ambient sound on';document.querySelector<HTMLElement>('.mute-slash')!.hidden=enabled;canvas.focus({preventScroll:true});}catch{status.textContent='Audio is unavailable in this browser';status.classList.add('show');setTimeout(()=>status.classList.remove('show'),3000);}});
  $('music').addEventListener('click',async()=>{
    try{const waking=audio.prepareMusic($<HTMLAudioElement>('storm-music'));const toggling=music.toggle();const [,enabled]=await Promise.all([waking,toggling]);$('music').setAttribute('aria-pressed',String(enabled));$('music').setAttribute('aria-label',enabled?'Turn storm music off':'Turn storm music on');$('music').title=enabled?'Storm music on · plays in storm mode':'Turn storm music on';canvas.focus({preventScroll:true});}
    catch{status.textContent='Music is unavailable in this browser';status.classList.add('show');setTimeout(()=>status.classList.remove('show'),3000);}
  });
  $('touch-toggle').addEventListener('change',event=>document.body.classList.toggle('touch',(event.target as HTMLInputElement).checked));
  $('soundtrack').addEventListener('change',event=>music.selectSoundtrack((event.target as HTMLSelectElement).value==='game'));
  $('quality').addEventListener('change',event=>{prefs.quality=(event.target as HTMLSelectElement).value as Preferences['quality'];save();quality();});
  $('motion').addEventListener('change',event=>{prefs.reduced=(event.target as HTMLInputElement).checked;save();atmosphere.setReducedMotion(prefs.reduced);world.setReducedMotion(prefs.reduced);});
  $('sensitivity').addEventListener('input',event=>{prefs.sensitivity=Number((event.target as HTMLInputElement).value);controller.setSensitivity(prefs.sensitivity);flightInput.setSensitivity(prefs.sensitivity);save();});
  document.addEventListener('visibilitychange',()=>{syncEnabled();music.setAllowed(!document.hidden&&!contextLost);if(document.hidden){audio.suspend();playback.setAllowed(false);}else audio.resume();});
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;syncEnabled();music.setAllowed(false);playback.setAllowed(false);showError('The graphics connection was interrupted. If it does not recover automatically, choose Try again.');});
  canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;music.setAllowed(!document.hidden);$('error').hidden=true;syncEnabled();});

  world.update(0,0,controller.position);controller.update(0,0);
  atmosphere.update(3,0,controller.position);world.setMood(atmosphere.blend);
  renderer.render(scene,camera);
  ready=true;$<HTMLButtonElement>('enter').disabled=false;$('enter').innerHTML='Enter the world <span aria-hidden="true">↗</span>';
  $('load-status').textContent=touch?'Thumbstick to walk · drag the scene to look':'WASD to walk · drag to look · Shift to run';
  let previous=performance.now(),time=0,sampleStart=previous,frames=0,totalFrame=0,displayFps=60;
  const frameTimes:number[]=[];
  renderer.setAnimationLoop((now:number)=>{
    const raw=(now-previous)/1000;previous=now;
    if(document.hidden||contextLost)return;
    const dt=Math.min(Math.max(raw,0),.05);time+=dt;
    world.update(time,dt,controller.position);controller.setColliders(world.colliders);
    if (flight.active) {
      const flightDt = guide.open || exhibitDialog.open ? 0 : dt;
      flight.update(camera, flightDt, flightInput.getMove(), flightInput.yaw, flightInput.pitch);
      surveyAircraft.position.copy(flight.position);
      surveyAircraft.rotation.set(flight.attitude.x,flight.attitude.y,flight.attitude.z,'YXZ');
      spin(prefs.reduced?0:time);
      if(surveying){
        survey.sample(flight.position,flightDt);
        const instruction=survey.guidance(flight.position,flightInput.yaw);
        if(surveyInstruction.textContent!==instruction)surveyInstruction.textContent=instruction;
        beacon.update(survey,camera,true);
      }
      const altitude=Math.round(flight.position.y)+' m', level='Level '+SURVEY_LEVELS[flight.level]+' m ↕';
      if (altitudeLabel.textContent!==altitude) altitudeLabel.textContent=altitude;
      if (levelButton.textContent!==level) levelButton.textContent=level;
    } else controller.update(dt,time);
    atmosphere.update(dt,time,flight.active?flight.position:controller.position);world.setMood(atmosphere.blend);audio.setStorm(atmosphere.blend);
    audio.update(dt);
    $('station-reminder').hidden=!stationReminder.update(raw,playing&&!flight.active&&!guide.open&&!exhibitDialog.open);
    renderer.render(scene,camera);
    if(playing){
      $('survey-toggle').hidden = !flight.active && Math.abs(controller.position.x) > 115;
      nearest=flight.active ? undefined : world.exhibits.find(item=>Math.hypot(item.position[0]-controller.position.x,item.position[2]-controller.position.z)<4.2);
      $('interaction').hidden=!nearest;
      if(nearest)$('interaction-name').textContent=nearest.title;
      $('stand-play').hidden=nearest?.id!=='transit';
      $('quest-progress').hidden=discovery.completed===PROJECT_IDS.length;
      $('quest-progress').querySelector('span')!.textContent=`${discovery.completed} / ${PROJECT_IDS.length}`;
      const projected:Array<{marker:HTMLElement;place:{x:number;y:number;offscreen:boolean}}>=[];
      for(const id of PROJECT_IDS){
        const marker=$('marker-'+id),item=world.exhibits.find(e=>e.id===id)!;
        marker.hidden=!discovery.visible(id);
        if(!marker.hidden && !flight.active){
          const point=new THREE.Vector3(item.position[0],3,item.position[2]);
          const place=markerPosition(point,camera,innerWidth,innerHeight);
          projected.push({marker,place});
          marker.classList.toggle('offscreen',place.offscreen);
          marker.querySelector('small')!.textContent=`${Math.round(Math.hypot(point.x-controller.position.x,point.z-controller.position.z))} m`;
        }
      }
      separateMarkers(projected.map(entry=>entry.place),innerHeight);
      for(const {marker,place} of projected)marker.style.transform=`translate(${place.x}px,${place.y}px) translate(-50%,-50%)`;
      $('compass-arrow').style.transform=`rotate(${-(flight.active?flightInput.yaw:controller.heading)*180/Math.PI}deg)`;
    }
    playback.setAllowed(!document.hidden&&!contextLost&&!guide.open&&((exhibitDialog.open&&activeExhibit==='transit')||(playing&&!exhibitDialog.open&&Math.hypot(controller.position.x-43,controller.position.z+3.8)<35)));
    frames++;totalFrame+=raw;frameTimes.push(raw*1000);if(frameTimes.length>600)frameTimes.shift();
    if(now-sampleStart>1500){
      displayFps=Math.round(frames/Math.max(.001,totalFrame));
      if(debug){const sorted=[...frameTimes].sort((a,b)=>a-b);$('diagnostics').textContent=`${prefs.storm?'STORM':'OPTIMISTIC'} | ${displayFps} fps | p95 ${(sorted[Math.floor(sorted.length*.95)]||0).toFixed(1)} ms\nPosition ${controller.position.x.toFixed(2)}, ${controller.position.y.toFixed(2)}, ${controller.position.z.toFixed(2)}\nDraws ${renderer.info.render.calls} | Triangles ${renderer.info.render.triangles}\nTextures ${renderer.info.memory.textures} | Geometry ${renderer.info.memory.geometries} | DPR ${actualDpr.toFixed(2)}`;}
      frames=0;totalFrame=0;sampleStart=now;
    }
  });
}
start().catch(error=>{console.error('Dasura 2047 startup failed',error);$('load-status').textContent='Unable to load the world';showError('The world or its 3D assets could not load. Try again, or use an updated browser with WebGL 2 and hardware acceleration enabled.');});
