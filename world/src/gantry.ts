import * as THREE from 'three';
import type {Attempt} from './circuit.ts';
import {heading,type RoadLeg} from './courses.ts';
import type {Point} from './missions.ts';
import {cluster} from './scenery.ts';

const black=0x14232c,steel=0x3a5467,silver=0xbec8c7,white=0xfff4df;
const start=0xff8247,finish=0x79efd5;

/** A single portable gantry. Neither entry nor finish is visible from
 * the opposite end of the loop, so both share one sign and its batches. */
function assembly(parent:THREE.Scene){
  const set=cluster(parent,'Race staging · timing bridge',{block:280,light:134,rod:72,shadow:16,glow:10});
  const {add,glow,shadow,strut}=set;
  const fan=cluster(set.group,'Track marshals',{block:69,light:53,rod:62},true);
  for(const k of [set,fan])for(const mesh of k.batches.values())mesh.castShadow=false;

  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=128;
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  const banner=new THREE.Mesh(new THREE.PlaneGeometry(13.15,1.64),
    new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));
  banner.position.set(0,6.4,.386);set.group.add(banner);
  function sign(title:string,ink:string){
    const g=canvas.getContext('2d')!;
    g.fillStyle='#0b1922';g.fillRect(0,0,1024,128);
    g.fillStyle=ink;g.fillRect(0,0,1024,5);g.fillRect(0,123,1024,5);
    for(const start of [0,896])for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      if((i+j)%2===0){
        g.fillStyle=(i+j)%4===0?ink:'#ffefd6';g.fillRect(start+i*32,j*32,32,32);
      }
    }
    g.textAlign='center';g.textBaseline='middle';
    g.fillStyle='#fff7eb';g.font='italic 900 81px Space, sans-serif';g.fillText(title,510,67,695);
    texture.needsUpdate=true;
  }
  function stage(leg:RoadLeg,isEnd:boolean,relay:boolean){
    const last=leg.gates.at(-1)!;
    const yaw=isEnd?heading(last):leg.start.heading;
    const p=isEnd?last.point:leg.start;
    const dist=isEnd?12:16;
    const x=p.x+Math.sin(yaw)*dist,z=p.z-Math.cos(yaw)*dist;
    set.group.position.set(x,0,isEnd?z:relay?294:82);
    set.group.rotation.y=-yaw;
    const ink=isEnd?finish:relay?0xffc248:start;
    sign(isEnd?relay?'HANDOFF':'FINISH':relay?'BLACKOUT RELAY':'THE FULTON CUT','#'+ink.toString(16));
    set.clear();
    add('block',black,0,6.4,0,13.41,1.79,.764);
    for(const h of [5.64,7.18]){
      add('block',steel,0,h,0,18.4,.232,.52);
      add('light',ink,0,h,.272,18.35,.062,.023);
    }
    for(const side of [-1,1]){
      const x=side*8.65;
      shadow(x,0,3.68,5.46,.84,.036);
      for(const k of [-1,1]){
        add('rod',steel,x+k*.416,3.64,0,.231,7.3,.231);
        add('rod',silver,x+k*.416,1,0,.348,2,.348);
        add('light',ink,x+k*.416,4.335,.118,.084,5.93,.087);
        strut(steel,[x+k*.36,3.78,0],[x-side*2.31,5.78,0],.17);
        strut(steel,[x,1.75,0],[x,0,1.19*k],.17);
      }
      for(let j=0;j<8;j++){
        const from=x+(j%2?-.384:.384);
        strut(silver,[from,.4+.84*j,0],[2*x-from,1.24+.84*j,0],.087);
      }
      add('block',black,x,.53,0,1.47,1.11,2.71);
      add('block',black,x-side*.99,6.4,0,.714,1.58,.54);
      for(let j=0;j<4;j++){
        add('light',ink,x-side*.99,5.93+j*.32,.287,.53,.173,.05);
      }
      glow(ink,x-side,6.4,.36,4.5,5,.65);
      for(const dir of [-1,1]){
        // Narrow crash cushions and high flags keep the edge readable
        // through the rain. The entire assembly clears the drivable lanes.
        const u=dir*8;
        add('block',black,side*8.39,.496,u,.64,1,11.92);
        add('block',steel,side*8.39,.94,u,.725,.16,12);
        add('light',ink,side*8.39,.985,u,.762,.075,11.96);
        for(let j=-5;j<=5;j++){
          add('block',j%2?white:ink,side*8.39,.345,u+j*1.06,.685,.687,.985);
        }
        for(const k of [3.71,12.64]){
          const a=side*9.74,b=dir*k;
          add('rod',black,a,2.32,b,.088,4.65,.088);
          add('block',ink,a+side*.435,3.4,b,.84,2.47,.07);
          for(let h=0;h<3;h++)add('light',h===2?white:black,a+side*.435,2.62+h*.48,b,.866,.217,.082,0,0,side*.39);
          glow(ink,a,4.62,b,1.87,1.8,.54);
        }
        for(let j=0;j<2;j++)shadow(side*9.13,dir*(5.2+3.81*j),1.98,2.2,.64,.016);
      }
    }
    if(!isEnd){
      for(let i=-14;i<14;i++)for(let j=0;j<2;j++){
        add('block',(i+j)%2?white:black,(i+.5)*.481,.026,j*.48,.48,.018,.48);
      }
    }
    set.flush();
  }
  function fans(t:number,ink:number){
    fan.clear();
    for(const side of [-1,1])for(const dir of [-1,1])for(let j=0;j<2;j++){
      const x=side*9.13,z=dir*(5.2+3.81*j);
      const phase=Math.sin(t*4.28+j*3+z*.83),head=1.81+phase*.074+.14*j;
      fan.add('block',steel,x,1.12,z,.39,.79,.5);
      fan.add('block',ink,x,1.32,z,.43,.43,.59);
      fan.add('rod',black,x,(head+1.35)/2,z,.24,head-1.35,.24);
      fan.add('block',silver,x,1.49,z,.34,.12,.72);
      fan.add('block',j?silver:white,x,head,z,.47,.43,.58);
      fan.add('block',black,x-side*.233,head,z,.066,.322,.46);
      for(const d of [-1,1]){
        fan.add('rod',black,x,.52,z+.164*d,.163,.95,.163);
        fan.add('light',ink,x-side*.28,head,z+.105*d,.057,.125,.054);
        const lift=(j?d>0:d<0)?1.96+phase*.25:1.19;
        const h=z+d*(.691+phase*.15);
        fan.strut(silver,[x,1.48,z+.271*d],[x-side*.217,lift,h],.149);
        fan.strut(ink,[x-side*.217,lift,h],[x-side*.34,lift+.51,h+.137*d],.112,'light');
      }
    }
    fan.flush();
  }
  return {group:set.group,stage,fans};
}

export function createGantry(scene:THREE.Scene){
  let art:ReturnType<typeof assembly>|undefined,prior='',lastFrame=-1;
  return (p:Point,t:number,a?:Attempt,reduced=false)=>{
    if(!a?.playing||a.leg.kind!=='drive'){
      if(art)art.group.visible=false;
      return;
    }
    if(!art)art=assembly(scene);
    const end=a.index>=a.count-5,relay=a.id===3;
    const key=a.id+(end?'out':'in');
    if(key!==prior){art.stage(a.leg,end,relay);prior=key;lastFrame=-1;}
    const g=art.group;
    const range=Math.hypot(g.position.x-p.x,g.position.z-p.z);
    g.visible=range<192;
    if(!g.visible)return;
    const frame=reduced?0:Math.floor(t*24);
    if(lastFrame!==frame){
      art.fans(frame/24,end?finish:relay?0xffc248:start);
      lastFrame=frame;
    }
  };
}
