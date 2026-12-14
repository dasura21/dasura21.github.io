import {createInverter,LATCH,PICKUP_SECONDS,RETURN_SECONDS} from './inverter.ts';
import {createGantry} from './gantry.ts';
import {crossingAlert} from './crossing.ts';
import {createPaceCar} from './pace-car.ts';
import {targetLap} from './pace.ts';
import {createCircuitBoard} from './circuit-board.ts';
import {createCircuitScene} from './circuit-world.ts';
import {EVENTS,ECHO,RELIGHT} from './courses.ts';
import {Attempt,CircuitBook,seconds,type Route,type Signal,type Start} from './circuit.ts';
import {Roadster} from './roadster.ts';
import {driveSpawn,type CarPose} from './drive.ts';
import {departure,StreetTrip} from './directions.ts';
import {createPacer} from './runner-ghost.ts';
import {START,splitText} from './relay.ts';
import {createSkylineShow} from './skyline-show.ts';
import {createPhotoMode} from './photo.ts';
import {createShowroom} from './showroom.ts';
import { installPostcards } from './postcards';
import {createSightline} from './sightline.ts';
import * as THREE from 'three';
import { RiverSurvey, createSurveyBeacon } from './river-survey';
import {SkyTrial, type Course, createTrialDisplay} from './sky-trial.ts';
import { createSurveyAircraft, SurveyFlight, SURVEY_LEVELS } from './survey-flight';
import { PlayerInput } from './input';
import { createWorld } from './world';
import { createPlayer,initPhysics } from './player';
import { createLens } from './lens.ts';
import { createAtmosphere } from './atmosphere';
import { Ambience } from './audio';
import { StormMusic } from './music.ts';
import { loadWorldAssets } from './assets';
import {RiverPassport,standAt} from './passport.ts';
import {bindPassportPanel} from './passport-panel.ts';
import { createDiscovery, STATION_IDS } from './discovery';
import { Dispatch, JOBS, takeoffGuide, type JobId, type Point } from './missions.ts';
import { createDispatchScene } from './dispatch-scene.ts';
import { createCrew } from './crew.ts';
import { createNavigation, location as districtName } from './navigation.ts';
import { RiverTour, TAXI_ROUTES } from './river-taxis.ts';
import { CabRide } from './cab.ts';
import { RailRide } from './rail-ride.ts';
import {CITY_STOPS,DISTRICTS,HOSTS,HOST_POINTS} from './streets.ts';
import {cityX,cityY,drawAtlas,drawCity, nearestStop, PLACES, type Place} from './atlas.ts';
import {HarborCamera} from './districts.ts';
import {launchPose} from './launch.ts';
import { createVideoPlayback } from './video-stand';
import type { Exhibit } from './contracts';

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
type Preferences={storm:boolean;quality:'auto'|'high'|'low';reduced:boolean;sensitivity:number;sound:boolean};
const saved=(()=>{try{return JSON.parse(localStorage.getItem('dasura2047-settings-v1')||'{}');}catch{return {};}})();
const prefs:Preferences={storm:saved?.storm===true,quality:['high','low'].includes(saved?.quality)?saved.quality:'auto',reduced:saved?.reduced??matchMedia('(prefers-reduced-motion: reduce)').matches,sensitivity:Number.isFinite(saved?.sensitivity)?Math.max(.4,Math.min(1.8,saved.sensitivity)):1,sound:saved?.sound!==false};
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
const dispatch=$<HTMLDialogElement>('dispatch');
const atlas=$<HTMLDialogElement>('atlas');
const photoDialog=$<HTMLDialogElement>('photo-mode');
const passportDialog=$<HTMLDialogElement>('passport');
const dialogs=[guide,dispatch,exhibitDialog,atlas,photoDialog,passportDialog,$<HTMLDialogElement>('challenge')];
const paused=()=>dialogs.some(d=>d.open)||document.hidden||contextLost;
const focusGame=()=>{if(playing&&!paused())canvas.focus({preventScroll:true});};
const status=$('mode-status');
let statusTimer:ReturnType<typeof setTimeout>;
const announce=(text:string,delay=3000)=>{
  status.textContent=text;status.classList.add('show');clearTimeout(statusTimer);
  statusTimer=setTimeout(()=>status.classList.remove('show'),delay);
};
const label=(id:string,text:string)=>{const el=$(id);if(el.textContent!==text)el.textContent=text;};
const pressed=(id:string,state:boolean)=>$(id).setAttribute('aria-pressed',String(state));
const soundUI=()=>{
  pressed('sound',prefs.sound);
  $('sound').title=prefs.sound?'Mute ambient sound':'Enable ambient sound';
  $('sound').setAttribute('aria-label',$('sound').title);
  $('sound').querySelector('.sound-label')!.textContent=prefs.sound?'Sound on':'Sound off';
};
soundUI();
async function syncSound(){
  soundUI();
  if(prefs.sound===audio.enabled)return;
  try{await audio.toggle();}catch{prefs.sound=false;soundUI();announce('Audio is unavailable in this browser');}
}
$('sound').addEventListener('click',()=>{
  prefs.sound=!prefs.sound;save();soundUI();
  if(playing)void syncSound();
  focusGame();
});
const music=new StormMusic(()=>$<HTMLAudioElement>('storm-music'),Math.random,()=>{
  pressed('music',false);
  $('music').setAttribute('aria-label','Turn storm music on');$('music').title='Turn storm music on';
  announce('Music could not play. Select the music note to try again.');
},level=>audio.setMusicLevel(level));
function selectMood(storm:boolean){
  for(const [id,value] of [['optimistic',!storm],['storm',storm]] as const){
    $(id).classList.toggle('selected',value);pressed(id,value);
  }
  document.body.dataset.mood=storm?'storm':'optimistic';
}
selectMood(prefs.storm);
document.body.classList.toggle('reduced',prefs.reduced);
let applyMood=(storm:boolean)=>{prefs.storm=storm;save();selectMood(storm);};
$('optimistic').addEventListener('click',()=>applyMood(false));
$('storm').addEventListener('click',()=>applyMood(true));
let ready=false,playing=false,running=false,contextLost=false;
let controller:Awaited<ReturnType<typeof createPlayer>>;
let nearest:Exhibit|undefined;

function showError(message:string){$('error-detail').textContent=message;$('error').hidden=false;controller?.setEnabled(false);}
$('retry').addEventListener('click',()=>location.reload());

function bindGuideTabs(){
  const tabs=Array.from(guide.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  function selectTab(index:number){
    tabs.forEach((tab,i)=>{
      const selected=i===index;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex=selected?0:-1;
      $(tab.getAttribute('aria-controls')!).hidden=!selected;
    });
    guide.scrollTop=0;
  }
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>selectTab(i));
    tab.addEventListener('keydown',event=>{
      const next={ArrowLeft:(i-1+tabs.length)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
      if(next===undefined)return;
      event.preventDefault();selectTab(next);tabs[next].focus();
    });
  });
  return selectTab;
}

async function start(){
  let storage:Storage|undefined;try{storage=localStorage;}catch{}
  const discovery=createDiscovery(storage);
  const book=new CircuitBook(storage);
  let attempt:Attempt|undefined,trip:StreetTrip|undefined;
  let shot:{run:Attempt;best:boolean;fresh:boolean;elapsed:number}|undefined;
  const missions=new Dispatch(storage,false);
  const selectTab=bindGuideTabs();
  const stations=guide.querySelectorAll<HTMLButtonElement>('[data-exhibit]');
  const openGuide=()=>{
    selectTab(0);
    for(const station of stations){
      const visited=discovery.visited(station.dataset.exhibit!);
      station.querySelector('.station-state')!.textContent=visited?'✓':'↗';
      station.setAttribute('aria-description',visited?'Visited':'Open exhibit');
      station.classList.toggle('visited',visited);
    }
    label('guide-progress',discovery.completed+' of '+STATION_IDS.length+' exhibits opened · '+missions.completed+' of '+JOBS.length+' Riverwalk jobs · '+book.stars+' / 4 stars');
    $('guide-book').hidden=$('postcard').hidden=$('show-map').hidden=!playing;
    label('resume',playing?'Back to Chicago →':'Back to the title →');
    guide.showModal();
    if(playing)syncEnabled();
  };
  $('menu-button').addEventListener('click',openGuide);
  $('controls').addEventListener('click',openGuide);
  $('resume').addEventListener('click',()=>guide.close());
  document.querySelectorAll<HTMLButtonElement>('dialog .close').forEach(button=>button.addEventListener('click',()=>button.closest('dialog')!.close()));
  const guideActions=guide.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('.settings input,.settings select,[data-exhibit],#reset-discovery');
  for(const el of guideActions)el.disabled=true;
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(56,innerWidth/innerHeight,.12,600);
  camera.position.set(0,3.8,10);camera.lookAt(0,1.2,0);
  const lens=createLens(renderer,scene,camera);
  const atmosphere=createAtmosphere(scene,renderer);
  installPostcards($<HTMLButtonElement>('postcard'), canvas, () => drawWorld(),
    () => prefs.storm ? 'After dark · Storm edition' : 'By daylight · Optimistic edition');
  $('load-status').textContent='Loading the city fleet';
  const [,assets]=await Promise.all([initPhysics(),loadWorldAssets((loaded,total)=>{
    label('load-status',loaded===total?'Starting the city':'Loading city models · '+loaded+' / '+total);
  })]);
  const showroom=createShowroom(renderer,scene,assets);
  const video=$<HTMLVideoElement>('trucking-video');
  const playback=createVideoPlayback(video,message=>$('stand-play').textContent=message);
  const sightline=createSightline();
  const world=createWorld(scene,assets,video,sightline);

  function drawWorld(){
    world.prepareView(camera);
    lens.render(atmosphere.blend);
  }
  const rail=new RailRide();
  const cruise=new RiverTour();
  const harbor=new HarborCamera();
  const cab=new CabRide(world.traffic);
  const car=new Roadster(scene,assets.roadster);
  car.paint(book.paint);
  const drawCircuit=createCircuitScene(scene);
  const gantry=createGantry(scene);
  const inverter=createInverter(scene);
  const paceCar=createPaceCar(scene,assets.roadster);
  const charge=$('charge').querySelector('i')!;
  const riding=()=>car.active||rail.active||cruise.active||harbor.active||cab.active;
  const updateCrew=createCrew(scene,world,sightline);
  let district=world.colliders;
  const withCrew=()=>district.concat(updateCrew.colliders,car.parked);
  const showOrders=createDispatchScene(scene,missions,sightline);
  const skyShow=createSkylineShow(scene);
  const passport=new RiverPassport(world.exhibits,storage);
  if(missions.job)passport.stop();
  function updateBookLinks(){
    const title=passport.complete?'Chicago print':'Riverwalk passport · '+passport.count+' / '+passport.stops.length;
    label('guide-book',title);label('dispatch-book',title);
  }
  updateBookLinks();
  const navigate=createNavigation($<HTMLCanvasElement>('map'),$('waypoint'),world.exhibits,world.colliders,id=>discovery.visible(id),world.airspace,world);
  const titleButton=(id:string,message:string)=>{
    const span=$(id).querySelector('span')!;
    if(span.textContent!==message)span.textContent=message;
  };
  let activeExhibit:string|undefined;
  $('reset-discovery').addEventListener('click',()=>{discovery.reset();guide.close();});
  $('stand-play').addEventListener('click',()=>{playback.toggle();canvas.focus({preventScroll:true});});
  $('load-status').textContent='Preparing David and the walking controls';
  controller=await createPlayer(scene,camera,withCrew(),world.cameraObstacles,canvas,$('joystick'),$('stick'),assets.character);
  const pacer=createPacer(scene,assets.character,missions.relay);
  const flight = new SurveyFlight(world.airspace);
  if(missions.departure)flight.position.copy(missions.departure);
  const survey = new RiverSurvey(), beacon = createSurveyBeacon();
  scene.add(beacon.mesh);
  const trial=new SkyTrial(storage);
  const aimAt=(point:Point)=>{
    flightInput.yaw=Math.atan2(flight.position.x-point.x,flight.position.z-point.z);
    const offset=flight.position.y-point.y;
    const range=Math.hypot(flight.position.x-point.x,flight.position.z-point.z);
    flightInput.pitch=attempt||trial.active&&trial.course==='canyon'?
      THREE.MathUtils.clamp(.12+Math.atan2(offset,range),-1.35,1.35):.25;
    focusGame();
  };
  let surveying=false;
  const surveyFace=$('survey-face');
  surveyFace.addEventListener('click',()=>{if(surveying&&survey.target)aimAt(survey.target.point);});

  function surveyControls(){
    const button=$('survey-route');
    const precise=!!attempt||trial.active&&trial.course==='canyon';
    $('altitude-hint').hidden=precise;
    $('flight-height').hidden=precise;$('canyon-lift').hidden=!precise;
    button.classList.remove('reverse');
    button.textContent=attempt||trial.active?'Face gate':missions.dock?'Face pad':surveying?'End survey':'Start survey';
    for(const key of ['sky','canyon'] as const){
      const active=trial.active&&trial.course===key;
      const name=key==='sky'?'Time trial':'Canyon run';
      const id=key+'-trial';
      $(id).hidden=trial.active&&!active;
      label(id,active?'End trial':name);
      pressed(id,active);
    }
    $('courses').hidden=!!attempt||surveying||!!missions.carrying||missions.busy;
    button.setAttribute('aria-pressed',String(surveying));
    surveyFace.hidden=!surveying||!survey.target;
    beacon.update(survey,camera,flight.active&&surveying);
  }
  $('survey-route').addEventListener('click',()=>{
    if(attempt?.goal){aimAt(attempt.goal);return;}
    if(trial.guide){aimAt(trial.guide);return;}
    if(missions.dock){aimAt(missions.dock.point);return;}
    surveying=!surveying;
    if(surveying&&missions.job?.kind==='air'&&!missions.select(null)){
      surveying=false;announce(missions.nextMessage()!);return;
    }
    if(surveying){
      survey.reset();aimAt(survey.target.point);
      announce('Hover inside each beacon until its ring fills.',2600);
    }
    clearReward();
    surveyControls();
    canvas.focus({preventScroll:true});
  });
  const {aircraft:surveyAircraft,spin} = createSurveyAircraft();
  if(flight.position.y)surveyAircraft.position.copy(flight.position);
  scene.add(surveyAircraft);
  const paintRace=createTrialDisplay(scene,trial,surveyAircraft);
  const toggleTrial=(course:Course='sky')=>{
    if(attempt||!flight.active||paused()||surveying||missions.carrying||missions.busy)return;
    clearReward();
    if(trial.active)trial.stop();
    else{
      if(missions.job?.kind==='air'&&!missions.select(null))return;
      trial.start(flight.position,course);
      const staged=trial.staged;
      if(staged)flight.hold();
      aimAt(trial.guide!);
      const challenge=trial.best?'Best '+trial.best.seconds.toFixed(2)+' s':'Gold under '+trial.info.medals[0]+' s';
      const cue=staged?'Move to start':course==='sky'?'Cross the start ring':
        document.body.classList.contains('touch')?'↓ to dive · ↑ to climb':'Q to dive · Space to climb';
      announce(cue+' · '+challenge,3250);
      audio.cue('route');
    }
    surveyControls();focusGame();
  };
  $('sky-trial').addEventListener('click',()=>toggleTrial());
  $('canyon-trial').addEventListener('click',()=>toggleTrial('canyon'));
  const flightInput = new PlayerInput(canvas, $('joystick'), $('stick'));
  flightInput.bindPedals($('pedal-go'),$('pedal-back'),$('pedal-stop'));
  flightInput.bindAltitude($('climb'),$('descend'));
  flightInput.setSensitivity(prefs.sensitivity);
  controller.setSensitivity(prefs.sensitivity);
  controller.setEnabled(false);
  let actualDpr=1,lowDetail=false;
  const resize=()=>{
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setPixelRatio(actualDpr);renderer.setSize(innerWidth,innerHeight,false);lens.setSize(lowDetail);
    world.refreshReflection();
    if(ready&&playing&&paused()&&!document.hidden&&!contextLost&&!exhibitDialog.open){
      if(photoDialog.open){photo.refresh();return;}
      const eye=car.active?car.position:flight.active?flight.position:riding()?camera.position:controller.position;
      world.update(time,0,car.active?car.position:cab.active?cab.passenger:controller.position,railTime,eye,surveyAircraft.position,car.present?car.drive:undefined);
      atmosphere.update(0,time,eye,audio.lightning);
      updateCrew(time,0,eye,controller.position,missions,atmosphere.blend,prefs.reduced,lowDetail,attempt);
      drawWorld();
    }
  };
  const quality=()=>{
    const low=prefs.quality==='low'||(prefs.quality==='auto'&&touch);
    // Keep resolution stable during play; transient slow frames must not leave
    // the world permanently soft after movement stops.
    actualDpr=Math.min(devicePixelRatio||1,low?1.2:1.7);
    lowDetail=low;atmosphere.setLowQuality(low);world.setLowQuality(low);resize();
  };
  quality();addEventListener('resize',resize);
  atmosphere.setReducedMotion(prefs.reduced);world.setReducedMotion(prefs.reduced);
  const setMood=(storm:boolean,notify=true)=>{
    prefs.storm=storm;save();selectMood(storm);
    atmosphere.setStorm(storm);controller.setStorm(storm);
    music.setStorm(storm?1:0);
    if(playing&&notify){announce(storm?'Storm · Chicago after dark':'Golden hour · Chicago Riverwalk',1800);focusGame();}
  };
  applyMood=setMood;setMood(prefs.storm,false);
  const clearRun=()=>{running=false;controller.setRunning(false);flightInput.setRunning(false);pressed('run',false);};
  const syncEnabled=()=>{
    const enabled=playing&&!paused();
    audio.setPaused(!enabled);
    controller.setEnabled(enabled&&!shot&&!flight.active&&!riding()&&!attempt?.listen);
    flightInput.setEnabled(enabled&&!shot&&(flight.active||car.active));
    if(!enabled||riding())clearRun();
  };
  let screening=false;
  const photo=createPhotoMode(photoDialog,camera,canvas,(view,elapsed=0)=>{
    if(view){
      if(!screening){
        // The pilot may have flown several kilometres away. Stream the
        // central district for the shot without advancing any mission.
        surveyAircraft.visible=false;
        world.update(time,0,controller.position,railTime,camera.position,surveyAircraft.position);
        showOrders(time,0,atmosphere.blend,camera.position,surveyAircraft.position,false,prefs.reduced,view);
        world.refreshReflection();screening=true;
      }
      atmosphere.update(0,time+elapsed,camera.position);
      if(view==='skyline')skyShow(true,elapsed,camera);
    }else world.refreshReflection();
    drawWorld();
  },syncEnabled,()=>prefs.reduced);
  photoDialog.addEventListener('close',()=>{
    if(screening)surveyAircraft.visible=true;
    screening=false;world.refreshReflection();
  });
  $('photo').addEventListener('click',photo.open);
  // Keep a completion action handy without stopping the world or moving
  // the player until they explicitly choose to replay or view a reward.
  let reward:JobId|'trial'|null=null;
  let nextJob:JobId|null=null;
  function clearReward(){
    reward=nextJob=null;
    $('rewards').hidden=true;
  }
  function offer(completed:JobId|'trial'){
    reward=completed;
    const next=completed==='trial'?null:missions.suggested;
    nextJob=next?.id??null;
    $('rewards').hidden=false;
    const action=completed==='bridge'?'View bridge':completed==='steps'?'View garden':
      completed==='relay'?'Race again':completed==='trial'?'Retry trial':null;
    $('reward-action').hidden=!action;label('reward-action',action??'');
    const verb=next&&missions.progress(next.id)?'Resume':'Next';
    const finale=missions.festival&&completed!=='trial';
    $('next-job').hidden=!next&&!finale;
    label('next-job',finale?'View skyline show':next?verb+' · '+next.title:'');
  }
  function restartAction(){
    label('reward-action','Restart race');$('reward-action').hidden=false;
    $('rewards').hidden=false;$('next-job').hidden=true;
  }
  function stageSprint(){
    clearReward();clearRun();status.classList.remove('show');
    controller.reset(START);nearest=undefined;restartAction();
    announce(missions.relay.best?.path.length?'Pip · Beat your blue ghost. Move to start.':'Pip · Run between the gold posts. Move to start.',2250);
    focusGame();
  }
  function watchShow(){
    if(!missions.festival&&book.stars<4)return;
    if(dispatch.open)dispatch.close();
    photo.reveal('skyline');
  }
  $('watch-show').addEventListener('click',watchShow);
  $('night-show').addEventListener('click',watchShow);
  $('next-job').addEventListener('click',()=>{if(nextJob)choose(nextJob);else watchShow();});
  $('reward-action').addEventListener('click',()=>{
    if(reward==='bridge'||reward==='steps')photo.reveal(reward==='bridge'?'bridge':'garden');
    else if(reward==='trial')toggleTrial(trial.course);
    else if(missions.racing||reward==='relay')choose('relay');
  });
  function rideControls(name:string,route:string,view:string){
    label('rail-name',name);
    label('rail-switch',route);
    label('rail-camera',view);
  }
  const updateControls=()=>{
    clearReward();
    if(missions.racing&&!riding()&&!flight.active)restartAction();
    world.refreshReflection();
    document.body.classList.toggle('flying',flight.active);
    document.body.classList.toggle('riding',riding());
    document.body.classList.toggle('driving',car.active);
    titleButton('drive-toggle',car.active?car.stopping?'Keep driving':'Park':'Drive');
    pressed('drive-toggle',car.active);
    $('dashboard').hidden=!car.active;
    $('pace').hidden=attempt?.id!==0;
    label('drive-view',car.hood?'Chase view':'Hood view');
    document.body.classList.toggle('rail-ride',rail.active);
    document.body.classList.toggle('boat-ride',cruise.active);
    document.body.classList.toggle('cab-ride',cab.active);
    document.body.classList.toggle('launch-ride',harbor.active);
    titleButton('cab-toggle',cab.active?cab.stopping?'Keep riding':'Stop here':'Cybercab');
    pressed('cab-toggle',cab.active);
    if(!flight.active)trial.stop();
    if(!flight.active)surveyAircraft.rotation.set(0,surveyAircraft.rotation.y,0);
    if(flight.position.y)surveyAircraft.position.copy(flight.position);
    titleButton('survey-toggle',flight.active?'End flight':'Fly drone');
    titleButton('rail-toggle',rail.active?'Exit train':'Ride train');
    titleButton('boat-toggle',cruise.active?'Leave taxi':'Water taxi');
    pressed('boat-toggle',cruise.active);
    pressed('survey-toggle',flight.active);pressed('rail-toggle',rail.active);
    $('flight-panel').hidden=!flight.active;
    $('rail-panel').hidden=!riding()||car.active;
    $('interaction').hidden=true;
    label('run',flight.active||car.active?'Boost':'Run');label('run-hint',flight.active?'Boost':'Run');
    label('move-hint',flight.active?'Fly':'Walk');
    $('joystick').setAttribute('aria-label',car.active?'Drag to steer':flight.active?'Drag to fly':'Drag to walk');
    if(cab.active)rideControls(cab.direction>0?'Eastbound':'Westbound','Switch cabs',cab.hood?'Chase view':'Hood view');
    else if(harbor.active)rideControls('Starship','Exit view',harbor.wide?'Follow view':'Wide view');
    else if(cruise.active)rideControls(cruise.index?'East basin':'West basin','Change basin',cruise.deck?'Chase view':'Deck view');
    else rideControls(rail.line.name,'Change line',rail.facingTrain?'Cab view':'Train view');
    clearRun();surveyControls();syncEnabled();focusGame();
  };
  function leaveCab(){
    if(!cab.active)return;
    controller.reset(cab.leave(withCrew()));
    controller.setPassenger(false);
  }
  function parkCar(keep=true){
    if(!car.active)return;
    const host=keep&&trip&&(trip.parking||trip.remaining<=36)?HOST_POINTS[trip.id]:undefined;
    const destination=car.leave(withCrew(),keep,host);
    if(!destination||!host)trip=undefined;
    else{
      destination.yaw=Math.atan2(destination.x-host.x,destination.z-host.z);
      if(trip)trip.parking=false;
    }
    controller.reset(destination);controller.setPassenger(false);
  }
  function leaveRides(){
    parkCar(false);
    leaveCab();
    harbor.leave(camera);rail.leave(camera);cruise.leave(camera);
  }
  const setFlight=(on:boolean)=>{
    status.classList.remove('show');
    leaveRides();
    if(!on)flight.disconnect(camera);
    else if(!flight.active){
      if(!flight.connect(camera)){
        updateControls();announce('Drone unavailable · Try reconnecting from the map.');
        return false;
      }
      flightInput.yaw=-1.16;flightInput.pitch=.28;
    }
    updateControls();
    return true;
  };
  const toggleFlight=()=>{
    if(!playing||paused())return;
    if(attempt){openBoard();return;}
    if(setFlight(!flight.active)&&flight.active){
      announce(document.body.classList.contains('touch')?'Hold ↑ or ↓ to fly higher or lower':'Hold Space to climb · Q to descend · R for presets',3500);
    }
  };
  function toggleRide(ride:RailRide|RiverTour|HarborCamera|CabRide){
    if(!playing||paused())return;
    status.classList.remove('show');
    if(attempt){openBoard();return;}
    if(ride===cab&&cab.active){
      cab.request();
    }else{
      const board=!ride.active;
      leaveRides();flight.disconnect(camera);
      if(board){
        if(ride instanceof CabRide){
          if(missions.cancelRace())announce('Race reset · Return to Pip to start again.');
          cab.board(controller.position.x);
          controller.setPassenger(cab.active);
          cab.update(camera,0,prefs.reduced);
        }else ride.board(camera,controller.position.x);
      }
    }
    updateControls();
  }
  function followCar(dt:number){
    const lineup=attempt?.leg.kind==='drive'&&(!attempt.index||prefs.reduced)?
      (attempt.id===0&&!attempt.misses?'duel':'solo'):undefined;
    car.view(camera,flightInput,dt,world.colliders,prefs.reduced,lineup,innerHeight);
  }
  function drive(pose?:CarPose){
    leaveRides();flight.disconnect(camera);
    missions.cancelRace();
    if(!car.call(controller.position,withCrew(),flightInput,pose)){
      updateControls();announce('No clear lane here. Try the next corner.');return false;
    }
    followCar(0);
    controller.setPassenger(true);updateControls();
    return true;
  }
  function toggleCar(){
    if(!playing||paused())return;
    if(attempt){openBoard();return;}
    if(car.active){
      if(Math.abs(car.drive.speed)<.04){parkCar();announce('Parked · Drive to get back in',2100);}
      else{
        car.stopping=!car.stopping;
        if(trip)trip.parking=car.stopping&&trip.parkNow(car.drive,atmosphere.blend);
      }
      updateControls();
    }else if(drive()){
      announce(document.body.classList.contains('touch')?'Steer left or right · Hold Go or Rev':'W to accelerate · A / D steer · Space brakes · R parks',3300);
    }
  }
  function carView(){
    if(!car.active)return;
    car.hood=!car.hood;car.recenter(flightInput);
    label('drive-view',car.hood?'Chase view':'Hood view');focusGame();
  }
  $('drive-toggle').addEventListener('click',toggleCar);
  $('drive-view').addEventListener('click',carView);
  const toggleRail=()=>toggleRide(rail);
  const toggleBoat=()=>toggleRide(cruise);
  const toggleCab=()=>toggleRide(cab);
  const toggleHarbor=()=>toggleRide(harbor);
  function changeRoute(){
    if(cab.active){cab.change();cab.update(camera,0,prefs.reduced);}
    else if(harbor.active)harbor.leave(camera);
    else if(cruise.active)cruise.index=1-cruise.index;
    else rail.next();
    updateControls();
  }
  const flightGoal=()=>attempt?.goal??trial.guide??missions.dock?.point??(surveying?survey.target?.point:undefined);
  const changeHeight=()=>{
    if(flight.active&&!attempt&&!missions.busy&&!(trial.active&&trial.course==='canyon'))flight.changeLevel(flightGoal()?.y);
    focusGame();
  };
  $('survey-toggle').addEventListener('click',toggleFlight);
  $('flight-height').addEventListener('click',changeHeight);
  $('rail-toggle').addEventListener('click',toggleRail);
  $('boat-toggle').addEventListener('click',toggleBoat);
  $('cab-toggle').addEventListener('click',toggleCab);
  $('rail-switch').addEventListener('click',changeRoute);
  $('rail-camera').addEventListener('click',()=>{
    if(cab.active)cab.hood=!cab.hood;
    else if(harbor.active)harbor.wide=!harbor.wide;
    else if(cruise.active)cruise.deck=!cruise.deck;
    else rail.facingTrain=!rail.facingTrain;
    updateControls();
  });
  addEventListener('blur',clearRun);
  for(const dialog of dialogs)dialog.addEventListener('close',()=>{syncEnabled();focusGame();});
  $('exhibit-back').addEventListener('click',()=>exhibitDialog.close());
  function resumeCheckpoint(){
    const stop=missions.checkpoint;
    if(!stop)return;
    controller.reset(stop);nearest=undefined;world.refreshReflection();
    announce('Resumed · '+stop.from,1900);
  }
  const choose=(id:JobId|null)=>{
    if(!missions.select(id)){
      const message=missions.nextMessage()!;
      if(dispatch.open)label('board-intro',message);else announce(message);
      return;
    }
    trip=undefined;clearAttempt();passport.stop();clearReward();trial.stop();
    surveying=false;surveyControls();audio.cue('route');dispatch.close();
    if(id){
      const airborne=missions.job!.kind==='air';
      if(!setFlight(airborne))return;
      if(id==='steps')missions.replaySteps();
      if(!airborne)resumeCheckpoint();
      if(id==='relay'&&(missions.racing||missions.done(id))){
        missions.startRelay();stageSprint();
      }
      if(airborne){
        const goal=missions.dock!.point;
        flightInput.yaw=Math.atan2(flight.position.x-goal.x,flight.position.z-goal.z);
        flightInput.pitch=.27;
        announce('Release the controls over the pad to dock.',3400);
      }
    }
    focusGame();
  };
  $('free-roam').addEventListener('click',()=>choose(null));
  $('resume-cargo').addEventListener('click',()=>{if(missions.carrying)choose(missions.carrying);});
  $('recover-cargo').addEventListener('click',()=>{
    if(!missions.carrying||!missions.departure||missions.busy)return;
    // A deliberate fast-travel with the load still attached. The winch,
    // parcel direction and permanent pad ownership remain untouched.
    flight.recall(missions.departure);
    choose(missions.carrying);
    announce('At '+missions.pickup!.name+' · Cargo still aboard',2600);
  });
  bindPassportPanel(passportDialog,passport,{
    open(){
      for(const page of [guide,dispatch,atlas,exhibitDialog])if(page.open)page.close();
      passportDialog.showModal();syncEnabled();
    },
    next(){
      // The passenger will step onto the curb here, not at the place they hailed the cab.
      const exit=cab.active?cab.dropOff(withCrew()):undefined;
      return passport.target?.name??passport.first(exit?{...exit,y:0}:controller.position)?.name;
    },
    night:()=>prefs.storm,
    warning:()=>passport.target?'':missions.busy?'Finish docking to start the walk.':
      attempt||missions.racing||trial.active?'Starting a walk ends the current race.':
      missions.job?'Your current mission will pause.':'',
    toggle(){
      if(passport.target){passport.stop();announce('Walk paused · Stamps saved');return;}
      if(missions.busy){announce('Finish docking to start the walk.');return;}
      choose(null);setFlight(false);
      const first=passport.start(controller.position);
      if(first)announce('Riverwalk passport · Walk to '+first.name);
    },
  });
  const openBoard=()=>{
    board.populate(attempt,!!missions.carrying||!!missions.job);
    const list=$('mission-list');list.replaceChildren();
    label('mission-count',missions.completed+' / '+JOBS.length);
    $('watch-show').hidden=!missions.festival;
    const cargo=JOBS.find(j=>j.id===missions.carrying);
    $('resume-cargo').hidden=!cargo;
    $('recover-cargo').hidden=!cargo||missions.busy;
    if(cargo){
      label('resume-cargo','Resume · '+cargo.title);
      label('recover-cargo','Return with cargo to '+missions.pickup!.name);
    }
    label('board-intro',missions.busy?'A transfer is in progress. Resume the drone to finish docking.':
      cargo?'Resume where you left off or fly again from pickup with your parcel aboard.':
      missions.festival?'All six complete. Watch the skyline show or replay any route.':
      'Finish all six routes to light up the skyline.');
    for(const [i,job] of JOBS.entries()){
      const row=document.createElement('button');
      row.dataset.kind=job.kind;row.setAttribute('aria-pressed',String(missions.job===job));
      const copy=document.createElement('span');
      const head=document.createElement('small'),title=document.createElement('strong'),desc=document.createElement('span'),action=document.createElement('b');
      head.textContent=(job.kind==='foot'?'On foot':'Drone')+'  /  0'+(i+1)+(missions.done(job.id)?'  ·  Completed':'')+(missions.job===job?'  ·  Tracking':'');
      title.textContent=job.title;
      desc.className='description';
      desc.textContent=job.kind==='air'&&missions.done(job.id)?'Return run · '+missions.port(job).name+' to '+missions.port(job,true).name:job.description;
      if(job.id==='relay'&&(missions.best!==null||missions.racing)){
        desc.textContent='Return to the start and race again.'+(missions.best?' Best '+missions.best.toFixed(2)+' s.':'');
      }else if(job.kind==='foot'&&missions.progress(job.id))desc.textContent='Resume · '+(job.id==='bridge'?
        'Connect the '+(missions.progress(job.id)===1?'south':'north')+' relay.':'Start from the last landing. Jump to terrace '+missions.progress(job.id)+' of 4.');
      if(job.id==='steps'&&missions.done('steps')){
        if(!missions.progress('steps'))desc.textContent='Replay from the steps. Hit all four gold centers.';
        desc.textContent+=' Best '+missions.bestCenters+' / 4.';
      }
      action.textContent=missions.done(job.id)?'↻':'→';action.setAttribute('aria-hidden','true');
      copy.append(head,title,desc);row.append(copy,action);row.addEventListener('click',()=>choose(job.id));list.append(row);
    }
    dispatch.showModal();dispatch.scrollTop=0;syncEnabled();
  };
  // Keep the timing and delivery panels available while their runs are in
  // progress. In free flight, Jun can brief the pilot over the radio.
  const canCallJun=()=>flight.active&&!attempt&&!trial.active&&!surveying&&reward!=='trial'&&!missions.job&&!missions.carrying;
  function callJun(){
    audio.cue('robot');board.detail(2);syncEnabled();
  }
  $('assignment').addEventListener('click',()=>canCallJun()?callJun():openBoard());
  $('pause-race').addEventListener('click',openBoard);
  const arrive=(place?:Place)=>{
    if(atlas.open)atlas.close();
    trip=undefined;clearAttempt();
    status.classList.remove('show');
    leaveRides();flight.disconnect(camera);
    if(!place&&!missions.busy&&!missions.carrying){
      flight.recall();
      surveying=false;survey.reset();
    }
    const interrupted=missions.cancelRace();
    controller.reset(place);nearest=undefined;updateControls();
    // Animate the canvas itself. A cancelled or disabled animation cannot
    // leave an opaque overlay covering the game.
    if(!prefs.reduced&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      canvas.animate?.([{opacity:.26},{opacity:1}],{duration:430,easing:'ease-out'});
    if(interrupted)announce('Race reset · Return to Pip to start again.');
    else if(place)announce(place.title+' · '+place.detail,1950);
    audio.cue('route');
  };
  // A circuit attempt owns exactly one controller. Stop the previous
  // mode before staging a leg, including a retry from a results sheet.
  const board=createCircuitBoard(book,{
    travel:id=>arrive(CITY_STOPS[id]),paint:i=>{car.paint(i);audio.cue('link');},
    start:beginChallenge,abandon:()=>{clearAttempt();updateControls();announce('Challenge ended · Explore freely');},
    pause:openBoard,recover,
    blocked:id=>missions.busy?'Finish docking before starting another challenge.':
      missions.carrying&&id>=2?'Deliver your parcel first. The course needs an empty drone.':'',
    resumeCargo:()=>{if(missions.carrying)choose(missions.carrying);else setFlight(true);}
  });
  function hostHere(){
    if(attempt||flight.active||riding())return -1;
    const p=controller.position;
    return HOST_POINTS.findIndex(({x,z})=>Math.hypot(p.x-x,p.z-z)<4.3&&p.y<2.3);
  }
  function clearAttempt(){
    if(!attempt)return;
    attempt=undefined;
    document.body.classList.remove('circuit','echo');
    $('assignment').classList.remove('urgent');
    $('race-tools').hidden=true;
    $('pace').hidden=true;
    surveyControls();syncEnabled();
  }
  function stage(point:Start){
    if(!attempt)return;
    clearRun();flightInput.clear();
    const mode=attempt.leg.kind;
    if(mode==='drive'){
      const pose={...point,heading:point.heading!};
      if(!drive(pose))clearAttempt();
    }else if(mode==='fly'){
      flight.recall(point);
      if(!setFlight(true)){clearAttempt();return;}
      flight.manual=true;flightInput.yaw=attempt.bonus?0:Math.PI/2;
      flightInput.pitch=attempt.bonus&&!attempt.index?-.23:.115;
    }else{
      if(riding()||flight.active)setFlight(false);
      controller.reset({...point,yaw:0,pitch:.19});nearest=undefined;
      updateControls();
    }
  }
  function beginChallenge(id:Route,expert:boolean,prior:number){
    if(missions.busy||missions.carrying&&(id==='wheel'||id>=2)||!missions.select(null))return;
    trip=undefined;clearAttempt();clearReward();passport.stop();trial.stop();surveying=false;
    attempt=new Attempt(id,expert,prior);
    const echo=attempt.leg.kind==='echo';
    document.body.classList.add('circuit');
    document.body.classList.toggle('echo',echo);
    $('race-tools').hidden=false;
    label('recover-text',echo?'Replay · +2 s':'Rewind · +3 s');
    status.classList.remove('show');
    stage(attempt.leg.start);
    audio.cue('route');
  }
  function recover(){
    respond(attempt?.rewind());
    focusGame();
  }
  function respond(event?:Signal){
    const a=attempt;
    if(!event||!a)return;
    if(event.kind==='pass'){audio.cue(event.perfect?'link':'checkpoint');return;}
    if(event.kind==='play'){syncEnabled();return;}
    if(event.kind==='note'){audio.organ(event.pad,!a.listen);return;}
    if('pad' in event&&event.pad!==undefined)audio.organ(event.pad,true);
    if(event.kind==='round'){stage(ECHO.start);audio.cue('checkpoint');return;}
    if(event.kind==='penalty'){
      if(event.reset)stage(event.reset);
      audio.cue('land');return;
    }
    const fresh=a.state==='won'&&(a.bonus?!book.wheelBest:!book.won(a.id));
    const best=book.store(a);
    if(a.state==='lost'){
      if(a.leg.kind==='drive')stage(a.checkpoint());
      if(a.leg.kind==='fly')flight.hold();
    }
    clearAttempt();updateControls();
    audio.cue(a.state==='lost'?'land':a.state==='transfer'?'arrival':'complete');
    if(a.id===3&&a.state!=='lost'){
      // The time or checkpoint was saved above. Skipping, pausing in
      // another tab or reloading here can never cost the player the leg.
      shot={run:a,best,fresh,elapsed:0};
      if(prefs.reduced){endShot();return;}
      document.body.classList.add('transferring');
      $('handoff').hidden=false;
      label('handoff-line',a.prior?'Connecting the grid':'Inverter pickup');
      syncEnabled();focusGame();
      return;
    }
    board.detail(a.route,a,best,fresh);syncEnabled();
  }
  function endShot(){
    if(!shot)return;
    const {run,best,fresh}=shot;
    shot=undefined;
    if(run.prior){
      const dock=RELIGHT.gates.at(-1)!.point;
      flight.recall({...dock,y:dock.y+2.28});
    }else{
      parkCar();
      flight.recall(RELIGHT.start);
    }
    surveyAircraft.position.copy(flight.position);
    surveyAircraft.rotation.set(0,Math.PI*.5,0);
    document.body.classList.remove('transferring');
    $('handoff').hidden=true;
    updateControls();
    board.detail(run.route,run,best,fresh);syncEnabled();
  }
  $('handoff-skip').addEventListener('click',endShot);
  function routeTo(id:number){
    if(!car.active){
      const p=controller.position;
      const pose=driveSpawn(p,withCrew(),departure(p,id));
      if(!pose){label('map-info','No clear lane here. Try another corner or use fast travel.');return;}
      atlas.close();
      if(!drive(pose))return;
    }else atlas.close();
    car.stopping=false;
    trip=new StreetTrip(car.drive,id);
    updateControls();audio.cue('route');focusGame();
    // The destination and next maneuver are already beside the road.
    // Announce them to screen readers without obscuring the world pin.
    status.classList.remove('show');
    status.textContent='Directions to '+HOSTS[id]+' · '+CITY_STOPS[id].title;
  }
  function showMap(city:boolean,byRoad=!!trip){
    if(guide.open)guide.close();
    const at=car.active?car.position:flight.active?flight.position:riding()?camera.position:controller.position;
    const target=missions.target;
    const walk=flight.active?undefined:passport.target;
    const waypoint=trip&&(car.active?trip.destination:HOST_POINTS[trip.id]);
    const goal=attempt?.goal??waypoint??(flight.active?flightGoal():target?.point??walk?.point);
    const canRoute=city&&!attempt&&!missions.job&&!missions.carrying&&!passport.target&&!trial.active&&!flight.active&&(!riding()||car.active);
    const driveThere=canRoute&&byRoad;
    $('travel-method').hidden=!canRoute;$('end-route').hidden=!trip;
    pressed('by-road',driveThere);pressed('arrive-now',!driveThere);
    const closest=walk?PLACES.find(place=>place.exhibit===walk.id):
      goal&&!flight.active&&missions.job?.kind==='foot'&&!missions.racing?nearestStop(goal):undefined;
    const sheet=$<HTMLCanvasElement>('river-map');
    sheet.height=city?(innerWidth<560?978:684):496;
    sheet.setAttribute('aria-label',city?'Street grid and four challenge districts':'Riverwalk landmarks and the three elevated rail lines');
    atlas.classList.toggle('city-sheet',city);
    pressed('city-view',city);pressed('river-view',!city);
    if(city)drawCity(sheet,at,goal,car.active?trip?.path:undefined);else drawAtlas(sheet,at,railTime,goal,closest);
    label('map-info',attempt?'Travelling ends this challenge. Close the map to keep playing.':trial.active?'Travelling or opening the launch camera ends this flight trial.':
      missions.racing?'Travelling to a stop ends this race.':
      driveThere?trip?'Route to '+HOSTS[trip.id]+' · Choose a new destination or close the map to continue.':
        'Pick a host. Follow the route in your Roadster, park by the pin and finish on foot.':
      city?'Meet a host at their district or switch to the Riverwalk for local stops.':
      walk?'Riverwalk passport · Open the exhibit at '+walk.name+' to earn a stamp.':
      closest?target!.task+' · Nearest stop · '+closest.title:
      flight.active?'Travel on foot. Your drone will wait here.':'Select a stop to travel instantly.');
    const list=$('stops'),pins=$('district-pins');
    list.replaceChildren();pins.replaceChildren();
    for(const [n,place] of (city?CITY_STOPS:PLACES).entries()){
      const button=document.createElement('button');
      const stop=document.createElement('b'),description=document.createElement('span'),detail=document.createElement('small');
      stop.textContent=String(n+1);description.textContent=place.title;
      const select=()=>driveThere?routeTo(n):arrive(place);
      if(city){
        const d=DISTRICTS[n],ink='#'+d.ink.toString(16).padStart(6,'0');
        button.style.setProperty('--district',ink);
        const pin=document.createElement('button');
        pin.style.setProperty('--district',ink);
        pin.style.left=cityX(d.x)*100+'%';pin.style.top=cityY(d.z)*100+'%';
        pin.setAttribute('aria-label',(driveThere?'Navigate to ':'Travel to ')+d.name+' on map');
        if(trip?.id===n)pin.setAttribute('aria-current','location');
        pin.append(stop.cloneNode(true),HOSTS[n]);pin.addEventListener('click',select);
        pins.append(pin);
      }
      if(place===closest)button.className='closest';
      detail.textContent=(driveThere?'Drive to ':place===closest?walk?'Next · ':'Nearest · ':'')+place.detail;description.append(detail);
      button.append(stop,description);button.addEventListener('click',select);
      list.append(button);
    }
    label('launch-view-label',harbor.active?'Exit launch camera':'Launch camera');
    if(!atlas.open)atlas.showModal();
    atlas.scrollTop=0;syncEnabled();
  }
  const openMap=()=>showMap(!passport.target);
  $('arrive-now').addEventListener('click',()=>showMap(true,false));
  $('by-road').addEventListener('click',()=>showMap(true,true));
  $('end-route').addEventListener('click',()=>{trip=undefined;showMap(true,false);});
  $('city-view').addEventListener('click',()=>showMap(true));
  $('river-view').addEventListener('click',()=>showMap(false));
  $('radar').addEventListener('click',openMap);
  $('show-map').addEventListener('click',openMap);
  $('launch-view').addEventListener('click',()=>{atlas.close();toggleHarbor();});
  $('map-jobs').addEventListener('click',()=>{atlas.close();openBoard();});
  const openExhibit=(item:Exhibit,atStand=false)=>{
    const stampButton=$('exhibit-book');
    stampButton.hidden=!atStand;
    if(atStand){
      const fresh=passport.stamp(item.id,controller.position);
      if(fresh){audio.cue(passport.complete?'complete':'checkpoint');updateBookLinks();}
      label('exhibit-book',passport.complete?'All four stamps · Get your Chicago print →':
        (fresh?'Stamp collected':'Stamped')+' · '+passport.count+' / '+passport.stops.length+' · View passport →');
    }
    if(guide.open)guide.close();
    activeExhibit=item.id;discovery.visit(item.id);$('trucking-player').hidden=item.id!=='transit';if(item.id==='transit')playback.prepare();
    $('exhibit-title').textContent=item.title;$('exhibit-subtitle').textContent=item.subtitle;$('exhibit-body').textContent=item.body;
    const link=$<HTMLAnchorElement>('exhibit-link');link.hidden=!item.link;
    if(item.link){link.href=item.link;link.textContent=(item.linkLabel||'View the project')+' ↗';}
    showroom.open(item.id,prefs.storm,prefs.reduced);
    exhibitDialog.showModal();exhibitDialog.querySelector('article')!.scrollTop=0;
    syncEnabled();
    dispatchEvent(new CustomEvent('portfolio:station',{detail:{id:item.id}}));
  };
  exhibitDialog.addEventListener('close',()=>{
    if(!exhibitDialog.open){
      showroom.close();
      dispatchEvent(new CustomEvent('portfolio:station',{detail:{id:null}}));
    }
  });
  stations.forEach(button=>button.addEventListener('click',()=>{
    const item=world.exhibits.find(e=>e.id===button.dataset.exhibit);if(item)openExhibit(item);
  }));
  // As with a tracked mission, walking past another host should never
  // replace the objective or capture the action key.
  const crewVisit=()=>passport.target?undefined:missions.encounter(controller.position);
  const interact=()=>{
    if(!playing||paused())return;
    if(car.active){carView();return;}
    if(riding())return;
    if(flight.active){
      const target=flightGoal();
      if(target)aimAt(target);
      else if(canCallJun())callJun();
      return;
    }
    if(attempt)return;
    const host=hostHere();
    if(host!==-1){
      trip=undefined;controller.gesture(HOST_POINTS[host]);audio.cue('robot');
      board.detail(host);syncEnabled();return;
    }
    const visit=crewVisit();
    if(visit){
      if(visit.resume){choose(visit.job.id);return;}
      if(!missions.select(visit.job.id))return;
      clearReward();
    }
    const target=missions.target?.point;
    const job=missions.job;
    if(missions.act(controller.position)){
      if(missions.racing){audio.cue('route');stageSprint();return;}
      if(!missions.job&&job)offer(job.id);
      audio.cue(missions.job?(missions.step===1?'robot':'link'):'complete');
      controller.gesture(target);
      focusGame();
    }else if(nearest)openExhibit(nearest,true);
  };
  $('interact').addEventListener('click',interact);
  addEventListener('keydown',event=>{
    if(shot){
      if(!event.repeat&&!paused()&&['KeyE','Space','Escape','Enter'].includes(event.code)){
        event.preventDefault();endShot();
      }
      return;
    }
    const focused=event.target as HTMLElement;
    if(focused.closest('button,input,select,a,dialog')||event.repeat||event.altKey||event.ctrlKey||event.metaKey||paused())return;
    if(!playing){
      if(event.code==='Enter'&&ready)$('enter').click();
      return;
    }
    const keys:Record<string,()=>void>={
      Escape:attempt?openBoard:openGuide,KeyG:openMap,KeyV:toggleHarbor,KeyM:openBoard,KeyP:photo.open,KeyF:toggleFlight,KeyT:toggleRail,KeyB:toggleBoat,KeyC:toggleCab,KeyX:()=>toggleTrial(),KeyZ:()=>toggleTrial('canyon'),KeyE:interact,
      KeyR:()=>{if(car.active||(!riding()&&!flight.active))toggleCar();else if(riding())changeRoute();else changeHeight();}
    };
    if(attempt&&event.code==='Backspace'){event.preventDefault();recover();return;}
    if(keys[event.code]){event.preventDefault();keys[event.code]();}
  });
  $('enter').addEventListener('click',()=>{
    if(!ready||playing)return;
    playing=true;document.body.classList.add('playing');
    $('welcome').hidden=true;$('hud').hidden=false;
    if(missions.job?.kind==='air'&&setFlight(true)){
      const p=missions.dock!.point;
      flightInput.yaw=Math.atan2(flight.position.x-p.x,flight.position.z-p.z);
    }else resumeCheckpoint();
    syncEnabled();focusGame();void syncSound();
    dispatchEvent(new CustomEvent('portfolio:interaction',{detail:{action:'world_enter'}}));
  });
  $('reset').addEventListener('click',()=>arrive());
  $('run').addEventListener('click',()=>{
    running=!running;
    if(flight.active||car.active)flightInput.setRunning(running);else controller.setRunning(running);
    pressed('run',running);focusGame();
  });
  $('jump').addEventListener('click',()=>{controller.jump();focusGame();});
  $('music').addEventListener('click',async()=>{
    try{const waking=audio.prepareMusic($<HTMLAudioElement>('storm-music'));const toggling=music.toggle();const [,enabled]=await Promise.all([waking,toggling]);$('music').setAttribute('aria-pressed',String(enabled));$('music').setAttribute('aria-label',enabled?'Turn storm music off':'Turn storm music on');$('music').title=enabled?'Storm music on · plays in storm mode':'Turn storm music on';canvas.focus({preventScroll:true});}
    catch{status.textContent='Music is unavailable in this browser';status.classList.add('show');setTimeout(()=>status.classList.remove('show'),3000);}
  });
  $('touch-toggle').addEventListener('change',event=>document.body.classList.toggle('touch',(event.target as HTMLInputElement).checked));
  $('soundtrack').addEventListener('change',event=>music.selectSoundtrack((event.target as HTMLSelectElement).value==='game'));
  $('quality').addEventListener('change',event=>{prefs.quality=(event.target as HTMLSelectElement).value as Preferences['quality'];save();quality();});
  $('motion').addEventListener('change',event=>{prefs.reduced=(event.target as HTMLInputElement).checked;document.body.classList.toggle('reduced',prefs.reduced);save();atmosphere.setReducedMotion(prefs.reduced);world.setReducedMotion(prefs.reduced);});
  $('sensitivity').addEventListener('input',event=>{prefs.sensitivity=Number((event.target as HTMLInputElement).value);controller.setSensitivity(prefs.sensitivity);flightInput.setSensitivity(prefs.sensitivity);save();});
  document.addEventListener('visibilitychange',()=>{syncEnabled();music.setAllowed(!document.hidden&&!contextLost);if(document.hidden){audio.suspend();playback.setAllowed(false);}else audio.resume();});
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;syncEnabled();music.setAllowed(false);playback.setAllowed(false);showError('The graphics connection was interrupted. If it does not recover automatically, choose Try again.');});
  canvas.addEventListener('webglcontextrestored',()=>{atmosphere.restore();contextLost=false;resize();music.setAllowed(!document.hidden);$('error').hidden=true;syncEnabled();});

  world.update(0,0,controller.position);controller.update(0,0);
  atmosphere.update(3,0,controller.position);world.setMood(atmosphere.blend);
  drawWorld();
  for(const el of guideActions)el.disabled=false;
  ready=true;$<HTMLButtonElement>('enter').disabled=false;titleButton('enter','Enter the world');
  label('load-status','');
  let previous=performance.now(),time=0,railTime=0,sampleStart=previous,frames=0,totalFrame=0,displayFps=60;
  let nextNotice=0;
  const frameTimes:number[]=[];
  const showObjective=(goal:Point|undefined,push:boolean)=>{
    const host=hostHere(),touch=document.body.classList.contains('touch');
    if(attempt){
      const a=attempt,mode=a.leg.kind,echo=mode==='echo';
      const p=car.active?car.position:flight.active?flight.position:controller.position;
      const suffix=a.stage?' · '+a.stage:'';
      label('job-category',(a.bonus?'Pier 47':HOSTS[a.id])+suffix+' · '+(a.expert?'Pro ':'')+(echo?'Round ':'Gate ')+(a.index+1)+'/'+a.count);
      const ready=a.misses?(flight.active?touch?'Fly':'W':touch?'Tap Go':'W'):'Ready';
      label('job-title',seconds(a.remaining)+(a.state==='armed'?' · '+ready:''));
      const alert=a.id===3&&car.active?crossingAlert(p,-car.drive.velocity.z,world.traffic):undefined;
      label('job-task',a.hint(p,alert));
      if(a.id===0){
        const gap=a.split,lap=targetLap(a.expert),done=a.time>=lap;
        label('pace',done?'Rafa finished':gap===undefined?'Rafa · '+lap+' s':
          Math.abs(gap)<.05?'Level with Rafa':seconds(Math.abs(gap))+(gap<0?' ahead':' behind'));
        $('pace').classList.toggle('ahead',!done&&gap!==undefined&&gap<0);
      }
      $('assignment').classList.toggle('urgent',a.remaining<=10||!!alert);
      $('recover').toggleAttribute('disabled',a.listen||a.state==='armed');
      return;
    }
    if(host!==-1){
      label('job-category','Missions · '+book.stars+' / 4 stars');
      label('job-title','Four Star Circuit');
      label('job-task','Change challenge');
      return;
    }
    if(trip){
      const walk=!car.active,park=trip.parkNow(car.drive,atmosphere.blend);
      const parkKey=touch?'Tap Park to get out':'R to park';
      label('job-category','Meet '+HOSTS[trip.id]+(walk?'':' · '+Math.round(trip.remaining)+' m'));
      label('job-title',walk?'On foot':car.stopping?'Stopping…':trip.arrived?'You’re here':park?'Brake for the pin':trip.hint);
      label('job-task',walk?'Walk to the host':car.stopping?touch?'Tap Keep driving to cancel':'R to cancel':park?parkKey:CITY_STOPS[trip.id].title);
      return;
    }
    if(car.active){
      label('job-category','Missions · Roadster');
      label('job-title',car.stopping?'Stopping…':'Free drive');
      label('job-task',car.stopping?touch?'Tap Keep driving to cancel':'R to cancel':touch?'Tap Park to get out':'R to park · E for camera');
      return;
    }
    if(trial.target){
      const {name,gates,radius}=trial.info;
      const height=trial.target.y;
      const inside=trial.staged;
      const horizontal=Math.hypot(flight.position.x-trial.target.x,flight.position.z-trial.target.z);
      const steep=trial.course==='canyon'&&Math.abs(flight.position.y-height)>radius&&
        horizontal<Math.max(radius,flight.closingSpeed(trial.target)*.45);
      const altitude=flight.position.y>height?'Dive to ':'Climb to ';
      const level=trial.course==='sky'?flight.altitudeCue(height):altitude+height+' m';
      const turn=inside?'':trial.turn;
      const courseLabel=turn||touch?(trial.course==='sky'?'Sky':'Canyon'):name;
      label('job-category',courseLabel+' · '+(trial.index+1)+'/'+gates.length+(turn?' · '+turn:''));
      label('job-title',trial.index?trial.elapsed.toFixed(1)+' s'+splitText(trial.split):inside?'Move to start':'Start ring');
      const cue=steep?'Release forward · '+level.toLowerCase():flight.atLevel(height,radius*.64)?'Fly through · '+height+' m':level;
      label('job-task',inside?'Next ring · '+trial.guide!.y+' m':cue);
      return;
    }
    if(reward==='trial'&&flight.active){
      label('job-category',trial.info.name+' · '+trial.medal);
      label('job-title',trial.elapsed.toFixed(2)+' seconds');
      label('job-task',trial.best?'Best · '+trial.best.seconds.toFixed(2)+' s':'Course complete');
      return;
    }
    if(canCallJun()){
      label('job-category','Pier 47 · Moving gates');
      label('job-title',EVENTS[2].title);
      label('job-task',touch?'Tap to call Jun':'E · Call Jun');
      return;
    }
    if(flight.active&&surveying){
      label('job-category','River survey · '+Math.min(3,survey.progress+1)+'/3');
      label('job-title',survey.target?.name??'Survey complete');
      label('job-task',survey.target?survey.guidance(flight.position,flight.heading,flight.closingSpeed(survey.target.point)):'Save a postcard in the field guide');
      return;
    }
    const stop=passport.target;
    if(stop&&!flight.active&&!riding()){
      label('job-category','Passport · '+passport.count+' / '+passport.stops.length);
      label('job-title',stop.name);
      label('job-task',nearest?.id===stop.id?'Open the exhibit':'Walk to the stand');
      return;
    }
    const job=missions.job;
    const position=flight.active?flight.position:controller.position;
    if(!flight.active&&!riding()&&!missions.carrying&&!job){
      label('job-category','Missions  ·  '+book.stars+' / 4 stars');
      label('job-title','Four Star Circuit');
      label('job-task',book.firstLeg(false)||book.firstLeg(true)?'Resume Beck’s relay':
        touch?'Tap to meet the crew':'M · Meet the crew');
      return;
    }
    let task=missions.carrying?'Resume delivery':missions.festival?'View skyline show':'Choose a mission';
    if(job){
      if(push)task='Push the stick farther';
      else if(flight.active&&job.kind==='foot')task='End flight to continue on foot';
      else if(!flight.active&&job.kind==='air')task='Fly drone to continue';
      else if(flight.active&&goal){
        const height=missions.dock!.point.y;
        task=missions.target!.task;
        if(missions.busy)task+=' · '+Math.floor(missions.fraction*100)+'%';
        else if(!flight.atLevel(height))task=flight.altitudeCue(height)+' · '+missions.dock!.name;
        else if(Math.hypot(goal.x-position.x,goal.z-position.z)<4.8)task='Release controls to dock';
      }else task=missions.target!.task;
    }
    label('job-category',job?.id==='steps'&&missions.step?'Gold centers · '+missions.centers+' / 4':job?(job.kind==='foot'?'Missions  ·  On foot':'Missions  ·  Drone'):'Missions  ·  '+missions.completed+' / '+JOBS.length);
    label('job-title',missions.racing?'West bank'+splitText(missions.relay.delta):job?.title??(missions.carrying?'Cargo aboard':missions.festival?'All six complete':'River dispatch'));
    label('job-task',task);
  };
  const scoreTravel=(point:Point,grounded:boolean,seconds:number)=>{
    const job=missions.job,step=missions.step;
    if(!job||!missions.walk(point,grounded,seconds))return;
    if(job.id==='steps')audio.terrace(step,missions.centered(step-1));
    if(job.id!=='steps'||!missions.job)audio.cue(missions.job?'checkpoint':'complete');
    if(!missions.job)offer(job.id);
  };
  renderer.setAnimationLoop((now:number)=>{
    const raw=(now-previous)/1000;previous=now;
    if(!playing||paused()){
      if(exhibitDialog.open&&!document.hidden&&!contextLost)showroom.update(now);
      if(photoDialog.open&&!document.hidden&&!contextLost)photo.draw(raw);
      playback.setAllowed(exhibitDialog.open&&activeExhibit==='transit'&&!document.hidden&&!contextLost);
      sampleStart=now;totalFrame=frames=0;
      return;
    }
    const dt=Math.min(Math.max(raw,0),flight.active?.1:.075);
    time+=dt;railTime+=dt*rail.timeScale(railTime,prefs.reduced);
    const streetFocus=car.active?car.position:cab.active?cab.passenger:controller.position;
    const focus=car.active?car.position:riding()?camera.position:flight.active?flight.position:controller.position;
    world.update(time,dt,streetFocus,railTime,focus,surveyAircraft.position,car.present?car.drive:undefined);
    if(!flight.active&&world.colliders!==district){
      district=world.colliders;
      controller.setColliders(withCrew());
    }
    if(shot){
      const delivering=!!shot.run.prior,before=shot.elapsed,t=shot.elapsed+=dt;
      if(delivering)inverter.deliver(t,flight.position,surveyAircraft,camera,shot.run.expert);
      else inverter.pickup(t,car.drive,surveyAircraft,camera);
      if(before<LATCH&&t>=LATCH){
        label('handoff-line',delivering?'Kinzie is back online':'Next stop · Kinzie Street');
        audio.cue('link');
      }
      spin(time,9,3);
      drawCircuit(camera.position,time,book,shot.run);
      atmosphere.update(dt,time,camera.position);world.setMood(atmosphere.blend);
      audio.update(dt);
      audio.listen({time,railTime,camera,player:controller.position,speed:7,phase:0,grounded:false,mode:'drone',
        thrust:.74,traffic:world.traffic,cityTraffic:world.cityTraffic,storm:atmosphere.blend,transmitting:t>=LATCH});
      drawWorld();
      if(t>=(delivering?RETURN_SECONDS:PICKUP_SECONDS))endShot();
      return;
    }
    let goal:Point|undefined;
    if(car.active){
      if(car.advance(dt,flightInput.getDrive(),atmosphere.blend,world.colliders,attempt?undefined:world)){
        parkCar();updateControls();controller.update(0,time);
        announce('Parked · Drive to get back in',1900);
      }else{
        followCar(dt);
        const motor=car.drive;
        label('drive-speed',String(Math.round(Math.abs(motor.speed)*2.23694)));
        label('drive-gear',motor.following?'Follow':motor.speed<-.02?'R':motor.braking?'B':'D');
        $('dashboard').classList.toggle('power',motor.boost);
        charge.style.transform='scaleX('+motor.energy.toFixed(3)+')';
        if(motor.impact>3.5)audio.cue('land');
      }
    }else if(cab.active){
      if(cab.update(camera,dt,prefs.reduced)){
        leaveCab();updateControls();controller.update(0,time);
        announce('Wacker Drive · Journey complete',2000);
      }else{
        label('rail-speed',Math.round(cab.speed*3.6)+' km/h · '+(cab.stopping?'Stopping':'Autonomous'));
      }
    }else if(harbor.active){
      harbor.update(camera,time,prefs.reduced);
      label('rail-speed',launchPose(time).phase);
    }else if(cruise.active){
      cruise.update(camera,time);
      label('rail-speed',Math.round(TAXI_ROUTES[cruise.index].speed*3.6)+' km/h · Electric');
    }else if(rail.active){
      rail.update(camera,railTime,prefs.reduced);
      label('rail-speed',Math.round(rail.line.speed*3.6)+' km/h · Scenic replay');
    }else if(flight.active){
      const controls=flightInput.getMove();
      $('lift-down').classList.toggle('held',controls.climb===-1);
      $('lift-up').classList.toggle('held',controls.climb===1);
      flight.update(camera,dt,controls,flightInput.yaw,flightInput.pitch,{
        target:missions.assist(flight.position,flight.level),locked:missions.busy,
        storm:attempt?.windExposure(atmosphere.blend)??atmosphere.blend,mass:missions.mass,crosswind:!!attempt?.wind||missions.job?.id==='garden',reduced:prefs.reduced
      });
      surveyAircraft.position.copy(flight.position);
      surveyAircraft.rotation.set(flight.attitude.x,flight.attitude.y,flight.attitude.z,'YXZ');
      spin(prefs.reduced?0:time,flight.speed,flight.verticalSpeed);
      if(missions.job?.kind==='air'){
        const id=missions.job.id;
        if(missions.fly(flight.position,flight.speed,dt,flight.level,flight.verticalSpeed)){
          if(!missions.job)offer(id);
          audio.cue(missions.job?'link':'arrival');surveyControls();
        }
        goal=missions.target?.point;
      }
      $('courses').hidden=!!attempt||surveying||!!missions.carrying||missions.busy;
      if(trial.active){
        const result=trial.sample(flight.position,flight.heading,dt);
        goal=trial.guide;
        if(goal){
          const dx=goal.x-flight.position.x,dz=goal.z-flight.position.z;
          const behind=dx*Math.sin(flight.heading)+dz*Math.cos(flight.heading)>Math.max(.5,Math.hypot(dx,dz)*.27);
          $('survey-route').classList.toggle('reverse',behind);
          if(trial.course==='canyon'){
            const dy=goal.y-flight.position.y;
            const touch=document.body.classList.contains('touch');
            label('canyon-lift',Math.abs(dy)<1.9?'On level':(dy>0?(touch?'↑ ':'Space ↑ '):(touch?'↓ ':'Q ↓ '))+Math.round(Math.abs(dy))+' m');
          }
        }
        if(result){
          if(!trial.active){
            const detail=result==='record'?'Personal best':'Course complete';
            announce(detail+' · '+trial.medal+' · '+trial.elapsed.toFixed(2)+' s',4350);
            surveyControls();offer('trial');audio.cue('complete');
          }else audio.cue('checkpoint');
        }
      }
      if(surveying){
        const count=survey.progress;
        survey.sample(flight.position,dt,Math.hypot(flight.speed,flight.verticalSpeed));
        if(count!==survey.progress){
          audio.cue(survey.target?'checkpoint':'complete');
          surveyControls();
        }
        beacon.update(survey,camera,true);
        goal=survey.target?.point;
      }
      label('flight-altitude',Math.round(flight.position.y)+' m');
      label('speed',Math.round(flight.speed*3.6)+' km/h');
      const targetHeight=flightGoal()?.y;
      const preset=flight.preset(targetHeight);
      const tracking=targetHeight!==undefined&&!flight.manual&&preset===flight.level;
      const heightText=SURVEY_LEVELS[preset]+' m';
      const autoLabel=flight.atLevel(SURVEY_LEVELS[preset],.1)?'Level '+heightText+' ✓':'Auto → '+heightText;
      label('flight-height',tracking?autoLabel:'Set '+heightText+' ↕');
      label('climb-rate',flight.atBoundary?'Map edge':Math.abs(flight.verticalSpeed)>.35?(flight.verticalSpeed>0?'↑ ':'↓ ')+Math.abs(flight.verticalSpeed).toFixed(1)+' m/s':flight.obstructed?'Hold':flight.manual?'Hover':'Level');
      $('flight-height').toggleAttribute('disabled',missions.busy||tracking);
    }else{
      controller.update(dt,time,missions.job?.kind==='foot'?scoreTravel:undefined,attempt?.leg.kind==='echo');
      if(missions.job?.kind==='foot')goal=missions.target?.point;
      else if(passport.target)goal=passport.target.point;
    }
    const eye=car.active?car.position:flight.active?flight.position:riding()?camera.position:controller.position;
    if(trip){
      if(attempt||missions.job||passport.target||flight.active||riding()&&!car.active)trip=undefined;
      else if(car.active){trip.update(car.drive);goal=trip.goal;}
      else goal=HOST_POINTS[trip.id];
    }
    // Resolving a finish can open a sheet or start a transfer. Hold the
    // physical load on the last scored frame as the camera changes.
    const scored=attempt;
    if(attempt){
      const speed=car.active?car.drive.speed:flight.active?Math.hypot(flight.speed,flight.verticalSpeed):controller.speed;
      respond(attempt.advance(eye,dt,speed,car.active?car.drive.impact:0,controller.grounded,prefs.reduced?undefined:time,flightInput.yaw));
      goal=attempt?.goal;
      if(attempt?.leg.kind==='echo'){
        // Keep all four pads in frame even on a narrow portrait display.
        const center=ECHO.start;
        camera.position.set(center.x,Math.max(12.64,9.76/camera.aspect),center.z+Math.max(5.5,4.9/camera.aspect));
        camera.lookAt(center.x,0,center.z-.66);
        camera.updateMatrixWorld();
      }else if(flight.active&&goal&&attempt){
        label('canyon-lift',attempt.liftCue(flight.position,goal));
      }
    }
    drawCircuit(eye,time,book,attempt,prefs.reduced);
    gantry(eye,time,attempt,prefs.reduced);
    const rival=paceCar(car.position,attempt,camera.position);
    car.draw(atmosphere.blend,prefs.reduced);
    inverter.carry(scored,car.drive,surveyAircraft);
    world.drivingLights.aim(car.active?car.position:undefined,car.drive.heading,car.drive.braking||Math.abs(car.drive.speed)<.1);
    const fov=car.active?(car.hood?68:camera.aspect<.8?63:55)+(prefs.reduced?0:Math.abs(car.drive.speed)*.25):(camera.aspect<.8?61:55)+(prefs.reduced?0:rail.active?8:flight.active?flight.speed*.34:Math.max(0,controller.speed-1.7)*1.7);
    // A constant angular margin keeps the nose in the frame even without
    // speed-based FOV effects on narrow phones or in reduced-motion mode.
    const next=Math.max(rail.minimumFov(camera.aspect),THREE.MathUtils.damp(camera.fov,fov,5.2,dt));
    if(Math.abs(camera.fov-next)>.001){camera.fov=next;camera.updateProjectionMatrix();}
    atmosphere.update(dt,time,eye,audio.lightning);world.setMood(atmosphere.blend);
    audio.setStorm(atmosphere.blend);audio.update(dt);
    audio.listen({time,railTime,camera,player:controller.position,speed:controller.speed,
      phase:controller.phase,grounded:controller.grounded,mode:car.active?'drive':cab.active?'cab':harbor.active?'harbor':flight.active?'drone':rail.active?'train':cruise.active?'taxi':'walk',
      scrub:car.active?Math.min(.62,Math.abs(car.drive.slip)*3.4+car.drive.impact*.032):0,
      thrust:car.active?Math.abs(car.drive.speed)/40:cab.active?cab.speed/7:flight.active?(flight.speed+Math.abs(flight.verticalSpeed)*1.5)*.042:0,
      traffic:world.traffic,cityTraffic:world.cityTraffic,storm:atmosphere.blend,transmitting:missions.busy&&flight.active});
    pacer(missions.racing&&!riding()&&!flight.active);
    paintRace(camera,flight.active,time,prefs.reduced);
    const takeoff=missions.job?.id==='steps'&&!flight.active&&!riding()&&controller.grounded
      ?takeoffGuide(missions.step,eye,controller.speed,-controller.intent.x):undefined;
    $('hud').classList.toggle('takeoff',!!takeoff?.ready);
    showOrders(time,dt,atmosphere.blend,eye,surveyAircraft.position,flight.active,prefs.reduced,undefined,takeoff);
    skyShow(missions.festival||book.stars===4,prefs.reduced?0:time);
    sightline.follow(riding()||flight.active?undefined:controller.renderPosition);
    updateCrew(time,dt,eye,controller.position,missions,atmosphere.blend,prefs.reduced,lowDetail,attempt);
    drawWorld();
    nearest=flight.active||riding()?undefined:standAt(world.exhibits,controller.position);
    const atStamp=!!nearest&&!!passport.target&&!passport.has(nearest.id);
    const visit=!flight.active&&!riding()?crewVisit():undefined;
    const host=hostHere();
    const action=host!==-1?'Talk to '+HOSTS[host]:visit?.action??(goal&&!flight.active&&missions.canAct(controller.position)?missions.target?.action:undefined);
    $('interaction').hidden=!nearest&&!action;
    if(action||nearest){
      label('interaction-name',host!==-1?EVENTS[host].title:visit?.job.title??(action?missions.job!.title:nearest!.title));
      titleButton('interact',action||(atStamp?'Collect stamp':'Explore'));
    }
    $('stand-play').hidden=nearest?.id!=='transit'||!!action;
    label('place-name',cab.active?'Wacker Drive':harbor.active?'Launch Harbor':cruise.active?'Water taxi':rail.active?rail.line.name:flight.active?'Chicago airspace':districtName(eye));
    showObjective(goal,!!takeoff?.push);
    navigate(time,railTime,camera,eye,goal,car.active?'drive':flight.active?'air':rail.active?'rail':'foot',!!action||(atStamp&&nearest?.id===passport.target?.id),!!attempt,rival,car.active?trip?.path:undefined);
    if(!attempt&&time>nextNotice){
      const note=missions.nextMessage();
      if(note){announce(note,3200);nextNotice=time+3.3;}
    }
    playback.setAllowed(!flight.active&&!riding()&&Math.hypot(controller.position.x-43,controller.position.z+3.8)<35);
    frames++;totalFrame+=raw;frameTimes.push(raw*1000);if(frameTimes.length>600)frameTimes.shift();
    if(now-sampleStart>1500){
      displayFps=Math.round(frames/Math.max(.001,totalFrame));
      if(debug){const sorted=[...frameTimes].sort((a,b)=>a-b);$('diagnostics').textContent=`${prefs.storm?'STORM':'OPTIMISTIC'} | ${displayFps} fps | p95 ${(sorted[Math.floor(sorted.length*.95)]||0).toFixed(1)} ms\nPosition ${eye.x.toFixed(2)}, ${eye.y.toFixed(2)}, ${eye.z.toFixed(2)}\nDraws ${renderer.info.render.calls} | Triangles ${renderer.info.render.triangles}\nTextures ${renderer.info.memory.textures} | Geometry ${renderer.info.memory.geometries} | DPR ${actualDpr.toFixed(2)} · ${lens.active?"HDR":"direct"}`;}
      frames=0;totalFrame=0;sampleStart=now;
    }
  });
}
start().catch(error=>{console.error('Dasura 2047 startup failed',error);$('load-status').textContent='Unable to load the world';showError('The world or its 3D assets could not load. Try again, or use an updated browser with WebGL 2 and hardware acceleration enabled.');});
