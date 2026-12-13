import * as THREE from 'three';
import {cluster,TAU} from './scenery.ts';
import {RELIGHT} from './courses.ts';
import type {Attempt} from './circuit.ts';
import type {CarPose} from './drive.ts';
import type {Point} from './missions.ts';

const {lerp,smootherstep}=THREE.MathUtils;
const amber=0xffba29,white=0xfff4d8,matte=0x17202d,alloy=0x7a8c95;
const height=1.369,underside=.385;
const dock=RELIGHT.gates.at(-1)!.point;
export const LATCH=1.36;
export const PICKUP_SECONDS=4.25;
export const RETURN_SECONDS=3.67;

/** One physical pack on the car roof, on the aircraft and in the
 * receiver. Magnetic shoes fit within the two landing skids. */
function inverter(scene:THREE.Scene){
  const kit=cluster(scene,'Blackout relay · inverter',{block:36,light:12});
  const {add}=kit;
  add('block',matte,0,0,0,.478,.188,.54);
  for(const side of [-1,1]){
    add('block',alloy,0,.102*side,0,.448,.026,.554);
    for(const s of [-1,1]){
      add('block',matte,side*.201,s*.111,0,.05,.04,.578);
      add('block',alloy,side*.201,0,s*.265,.062,.241,.072);
    }
    add('block',0xdc7322,side*.232,0,0,.034,.197,.449);
    add('light',amber,side*.25,0,0,.008,.077,.417);
    add('light',amber,0,.058,side*.274,.332,.043,.016);
    add('light',white,0,-.018,side*.274,.27,.031,.02);
  }
  for(let i=-3;i<=3;i++)add('block',matte,i*.041,.121,.044,.018,.021,.24);
  for(let j=-1;j<=1;j++)add('light',amber,j*.094,.123,-.152,.068,.017,.051);
  kit.flush();
  return kit.group;
}

function rack(box:THREE.Group,pose:CarPose){
  box.position.set(pose.x,height,pose.z);
  box.rotation.set(0,Math.PI-pose.heading,0);
  box.translateZ(-.32);
}
function attached(box:THREE.Group,drone:THREE.Object3D){
  box.position.copy(drone.position);box.quaternion.copy(drone.quaternion);
  box.translateY(-underside);
}

export function createInverter(scene:THREE.Scene){
  let pack:THREE.Group|undefined;
  const get=()=>{
    if(!pack)pack=inverter(scene);
    pack.visible=true;
    return pack;
  };
  const target=new THREE.Vector3(),pivot=new THREE.Vector3(),follow=new THREE.Vector3();
  let pulse:ReturnType<typeof cluster>|undefined;
  function carry(a:Attempt|undefined,car:CarPose,drone:THREE.Object3D){
    if(pulse)pulse.group.visible=false;
    if(a?.id!==3){if(pack)pack.visible=false;return;}
    if(a.prior)attached(get(),drone);
    else rack(get(),car);
  }

  function pickup(t:number,car:CarPose,drone:THREE.Object3D,camera:THREE.PerspectiveCamera){
    const box=get();
    rack(box,car);
    const side=car.x>295?-1:1;
    const land=smootherstep(t,0,LATCH),lift=smootherstep(t,LATCH+.11,2.49);
    const leave=smootherstep(t,2.13,PICKUP_SECONDS);
    const yaw=Math.PI-car.heading;
    const turn=Math.PI*.5-yaw;
    drone.position.copy(box.position);
    drone.position.x+=side*.71*(1-land);
    drone.position.y+=underside+3.39*(1-land)+lift*2.11;
    drone.position.lerp(RELIGHT.start,leave);
    drone.rotation.set(-.158*Math.sin(leave*Math.PI),
      yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*smootherstep(t,1.88,3.47),0,'YXZ');
    if(t>=LATCH)attached(box,drone);

    // The first shot stays inside the two curbs. Pull out as the pilot
    // climbs toward Kinzie and turn west to see the next flight corridor.
    const portrait=camera.aspect<.86;
    const inset=Math.max(0,3.61/camera.aspect-7.45);
    const pull=smootherstep(t,1.97,PICKUP_SECONDS);
    camera.position.set(car.x+side*(portrait?4.65:3.92),2.21+.82*lift,car.z+(portrait?6.4:4.32)+inset+.57*(1-land)-t*.4);
    follow.copy(drone.position).add(pivot.set(5.49+inset,2.29,2.74));
    camera.position.lerp(follow,pull);
    target.copy(drone.position);target.y=lerp(height,target.y,.58+.33*lift);
    camera.lookAt(target);camera.updateMatrixWorld();
  }

  function deliver(t:number,from:Point,drone:THREE.Object3D,camera:THREE.PerspectiveCamera,pro:boolean){
    const box=get();
    const settle=smootherstep(t,0,LATCH);
    const lift=smootherstep(t,LATCH+.12,2.81);
    const power=smootherstep(t,LATCH+.06,RETURN_SECONDS);
    const y=dock.y-.521;
    drone.position.copy(from).lerp(pivot.set(dock.x,y+underside,dock.z),settle);
    drone.position.y+=lift*2.42;
    drone.rotation.set(0,Math.PI*.5,0);
    attached(box,drone);
    if(t>=LATCH)box.position.y=y;
    if(!pulse)pulse=cluster(scene,'Kinzie · power returns',{light:91,glow:20},true);
    const {add,glow}=pulse;
    pulse.group.visible=power>0;pulse.clear();
    if(power>0){
      const r=pro?2.25:3.5;
      for(let i=0;i<16;i++){
        const angle=TAU*i/16;
        const x=Math.cos(angle),z=Math.sin(angle);
        const radius=.45+power*(r-.45);
        const h=6*power*(1+.4*Math.sin(i*3));
        add('light',amber,dock.x+x*radius,dock.y-.57,dock.z+z*radius,.09,.11,radius*.4,0,-angle);
        // Leave the camera-side arc open so the charge remains visible.
        if(i<=2)continue;
        add('light',amber,dock.x+x*r,dock.y-.68+h*.5,dock.z+z*r,.058,h,.058);
        glow(amber,dock.x+x*r,dock.y-.68+h,dock.z+z*r,2.3,2.3,power);
        for(let j=1;j<=3;j++)add('light',white,dock.x+x*(r+j*.38),dock.y+(i%4+1)*power*j,dock.z+z*(r+j*.38),.078,.19,.08);
      }
    }
    pulse.flush();
    const dist=Math.max(5.1,3.05/camera.aspect)+5.66*power;
    camera.position.set(drone.position.x+dist,dock.y+1.47+power*2.11,drone.position.z+2.7+2.05*power);
    target.copy(drone.position).lerp(pivot.copy(dock),.07+.42*settle);target.y+=.59*power;
    camera.lookAt(target);camera.updateMatrixWorld();
  }
  return {carry,pickup,deliver};
}
