// Use the game input, Rapier, interpolated avatar and Blender bone transforms.
// Report the closest pass between the legs and lateral excursion during a cut.
import {pathToFileURL} from 'node:url';
import * as THREE from 'three';
import {createPlayer,createMotor} from '../src/player.ts';
import {loadCharacter} from '../tests/load-character.ts';

class Surface extends EventTarget{
  style={};
  closest(){return null;}
}
export async function measureTurns(hz=60){
  (await createMotor([])).dispose();
  const initial=['window','document','Element'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
  const keyboard=new EventTarget(),canvas=new Surface() as unknown as HTMLCanvasElement;
  Object.assign(globalThis,{window:keyboard,document:new EventTarget(),Element:Surface});
  const key=(code:string,on:boolean)=>keyboard.dispatchEvent(Object.assign(new Event(on?'keydown':'keyup',{cancelable:true}),{code}));
  const root=await loadCharacter();
  const player=await createPlayer(new THREE.Scene(), new THREE.PerspectiveCamera(),[],[],canvas,canvas,canvas,root);
  const [knees,ankles]=['Knee','Ankle'].map(joint=>['_R','_L'].map(side=>root.getObjectByName(joint+side)!));
  const v=new THREE.Vector3(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);
  const pos=()=>[new THREE.Vector3(),new THREE.Vector3()];
  const shoes=pos(),hinges=pos();
  const degrees=180/Math.PI,results=[];
  let frame=0;
  try{
    player.setEnabled(true);
    for(const run of [false,true])for(const action of ['backwards start','reverse','right','left','diagonal cut','left cut','zigzag']){
      let yaw=0,twist=0,cross=.3,spread=0,width=.3,hip=.3,sideSpeed=0,maxYaw=0;
      for(const extra of [0,.125,.242,.342,.44,.535,.69,.81]){
        player.reset({x:0,z:0,yaw:-1.34});
        key('ShiftLeft',run);
        for(let i=0;i<hz*.45;i++)player.update(1/hz,frame++/hz);
        if(action!=='backwards start'){
          key('KeyW',true);
          for(let i=0;i<(1.7+extra)*hz;i++)player.update(1/hz,frame++/hz);
          key('KeyW',false);
        }
        key('KeyS',action!=='right'&&action!=='left');
        key('KeyA',action==='left'||action==='left cut');
        key('KeyD',action==='right'||action==='diagonal cut');
        let last=player.facing;
        const previous=root.position.clone();
        for(let i=0;i<1.5*hz;i++){
          if(action==='zigzag'&&i===Math.round(.31*hz)){key('KeyS',false);key('KeyW',true);}
          player.update(1/hz,frame++/hz);
          root.updateMatrixWorld(true);
          const turn=player.facing-last;last=player.facing;
          maxYaw=Math.max(maxYaw,Math.abs(turn)*hz*degrees);
          const lateral=v.copy(root.position).sub(previous).applyAxisAngle(up,-last).x;
          previous.copy(root.position);
          sideSpeed=Math.max(sideSpeed,Math.abs(lateral*hz));
          for(let j=0;j<2;j++){
            root.worldToLocal(knees[j].getWorldPosition(hinges[j]));
            root.worldToLocal(ankles[j].getWorldPosition(shoes[j]));
            ankles[j].getWorldQuaternion(q);
            v.set(0,0,1).applyQuaternion(q).applyAxisAngle(up,-last);
            yaw=Math.max(yaw,degrees*Math.abs(Math.atan2(v.x,v.z)));
            ankles[j].getWorldQuaternion(q);v.set(1,0,0).applyQuaternion(q);
            const ankleYaw=Math.atan2(-v.z,v.x);
            knees[j].getWorldQuaternion(q);v.set(1,0,0).applyQuaternion(q);
            const angle=Math.atan2(-v.z,v.x)-ankleYaw;
            twist=Math.max(twist,degrees*Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle))));
          }
          cross=Math.min(cross,shoes[1].x-shoes[0].x);
          hip=Math.min(hip,hinges[1].distanceTo(hinges[0]));
          width=Math.min(width,shoes[1].distanceTo(shoes[0]));
          spread=Math.max(spread,Math.abs(shoes[1].x-shoes[0].x));
        }
        for(const k of ['KeyW','KeyS','KeyD','KeyA','ShiftLeft'])key(k,false);
      }
      const round=(n:number)=>+n.toFixed(3);
      results.push({run,action,maxYaw:Math.round(maxYaw),toeYaw:Math.round(yaw),ankleTwist:Math.round(twist),
        kneeGap:round(hip),ankleGap:round(width),minX:round(cross),maxX:round(spread),sideSpeed:round(sideSpeed)});
    }
  }finally{
    player.dispose();
    for(const [key,desc] of initial)if(desc)Object.defineProperty(globalThis,key,desc);else Reflect.deleteProperty(globalThis,key);
  }
  return results;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.table(await measureTurns(Number(process.argv[2])||60));
}
