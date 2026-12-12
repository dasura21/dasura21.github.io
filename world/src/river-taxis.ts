import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';
import { cluster } from './scenery.ts';
import { railLength, sampleRail } from './transit.ts';

// The turning basins stop short of the low bridge decks. Both water taxis
// also leave clearance for the six piers along the edge of the channel.
export const TAXI_ROUTES=[
  {centerX:-34,centerZ:-29.2,halfStraight:46,radius:5.7,height:-.55,offset:87,speed:5.3},
  {centerX:70,centerZ:-29.2,halfStraight:18.4,radius:5.7,height:-.55,offset:9,speed:4.6}
] as const;
export function taxiPosition(index:number,time:number,out=new THREE.Vector3(),tangent=new THREE.Vector3()){
  const line=TAXI_ROUTES[index];
  return sampleRail(line,(time*line.speed+line.offset)%railLength(line),out,tangent);
}
const navy=0x122734, windowTint=0x193f50, ivory=0xfffae6, gold=0xffb123, silver=0x829aa6;

export function createRiverTaxis(scene:THREE.Scene){
  const craft=cluster(scene,'Electric water taxis',{round:34,block:164,rod:32,light:54,glow:28},true);
  reflectInRiver(craft.group);
  const {add,glow}=craft;
  const root=new THREE.Object3D(),ahead=new THREE.Vector3();
  const position=new THREE.Vector3(),dir=new THREE.Vector3(),tip=new THREE.Vector3();
  const wakes=TAXI_ROUTES.map(()=>new THREE.Vector4());
  const poses=TAXI_ROUTES.map(()=>new THREE.Matrix4());
  function update(time:number,storm:number,reduced:boolean,viewX=0){
    craft.group.visible=Math.abs(viewX)<710;
    if(!craft.group.visible)return;
    craft.clear();
    for(let i=0;i<2;i++){
      const paint=i?0x2aafa8:gold;
      taxiPosition(i,time,position,dir);
      taxiPosition(i,time+.31,tip,ahead);
      const yaw=Math.atan2(dir.x,dir.z);
      const bank=(ahead.x*dir.z-ahead.z*dir.x);
      const roll=reduced?0:.012*Math.sin(time*1.95+i)*(1+.6*storm)-bank*.14;
      const pitch=reduced?0:-.016+.009*Math.cos(time*2.5+i);
      root.position.copy(position);
      if(!reduced)root.position.y+=.048*Math.sin(time*2.26+i)+storm*.026*Math.sin(time*4.2);
      root.rotation.set(pitch,yaw,roll,'YXZ');root.updateMatrix();
      const base=poses[i].copy(root.matrix);
      wakes[i].set(position.x,position.z,dir.x,dir.z);
      add('round',navy,0,.18,0,2.92,.68,8.37,0,0,0,base);
      add('round',paint,0,.43,0,3.11,.49,8.63,0,0,0,base);
      add('round',ivory,0,.68,0,3.02,.21,8.55,0,0,0,base);
      add('round',navy,0,1.03,-.21,2.56,.78,6.82,0,0,0,base);
      add('round',windowTint,0,1.68,-.35,2.67,1.51,6.72,0,0,0,base);
      add('round',ivory,0,2.44,-.48,2.89,.21,6.99,0,0,0,base);
      add('round',paint,0,2.55,-.48,2.77,.137,6.92,0,0,0,base);
      add('round',navy,0,2.64,-.43,2.15,.09,5.65,0,0,0,base);
      for(let n=-2;n<=2;n++)add('block',silver,0,2.699,n*1.01-.44,1.97,.012,.032,0,0,0,base);
      add('rod',silver,0,2.85,-1.79,.082,.45,.082,0,0,0,base);
      add('rod',ivory,0,3.086,-1.79,.44,.12,.44,0,0,0,base);
      // Recessed stern hatch, transom lights and a glazed saloon.
      add('block',navy,0,1.61,-3.72,2.35,1.43,.05,0,0,0,base);
      add('block',paint,0,1.56,-3.76,.82,1.54,.052,0,0,0,base);
      add('round',windowTint,0,1.87,-3.79,.63,.68,.036,0,0,0,base);
      add('block',silver,.26,1.38,-3.82,.16,.047,.052,0,0,0,base);
      add('light',0xffedc1,0,2.33,-3.8,1.93,.037,.066,0,0,0,base,1.2+storm);
      // Angled wheelhouse glazing and the bow spray rail.
      add('round',navy,0,1.63,2.98,2.34,1.38,.161,-.35,0,0,base);
      add('block',silver,0,1.68,3.092,.066,1.32,.096,-.35,0,0,base);
      for(const s of [-1,1]){
        add('block',0x345762,s*.807,1.866,-3.751,.68,.81,.043,0,0,0,base);
        add('block',silver,s*.82,1.866,-3.78,.026,.83,.04,0,0,0,base);
        add('light',0xff4640,s*1.044,.831,-3.886,.31,.11,.064,0,0,0,base,1.72);
        glow(0xff5440,s*1.044,.831,-3.94,1.05,.69,.61,base);
        add('round',paint,s*1.30,.97,-.41,.151,.49,6.07,0,0,0,base);
        add('light',0x56f7ff,s*1.409,1.15,-.38,.025,.049,5.84,0,0,0,base,1+storm);
        add('light',0xffd98c,s*1.333,2.235,-.375,.03,.047,5.91,0,0,0,base,.71+storm*.5);
        for(let j=0;j<6;j++){
          const z=-2.96+j*1.04;
          add('block',navy,s*1.326,1.736,z,.072,1.143,.098,0,0,0,base);
          add('block',silver,s*1.354,1.735,z,.036,1.074,.04,0,0,0,base);
          add('block',0x406379,s*1.341,2.105,z+.335,.016,.058,.51,0,0,0,base);
        }
        for(let j=0;j<3;j++){
          add('rod',navy,s*1.506,.47,-2.96+2.79*j,.114,.59,.114,0,0,0,base);
        }
        const nav=s<0?0xff6038:0x42ffb9;
        add('light',nav,s*1.28,2.48,2.377,.166,.147,.14,0,0,0,base,1.65);
        glow(nav,s*1.29,2.47,2.411,.99,.99,.78,base);
        add('light',0xfff6dc,s*.82,.645,3.989,.424,.107,.133,0,0,0,base);
        glow(0xffedbc,s*.82,.689,4.087,1.5,.84,.73,base);
        for(const j of [-1,1]){
          add('rod',silver,s*.89,.962,j*3.87,.042,.42,.042,0,0,0,base);
          add('rod',silver,s*.45,1.17,j*3.87,.056,.98,.056,0,0,Math.PI/2,base);
        }
      }
    }
    craft.flush();
  }
  return {update,wakes,poses,dispose:craft.dispose};
}

export class RiverTour {
  active=false;
  deck=false;
  index=0;
  private readonly home=new THREE.Vector3();
  private readonly rotation=new THREE.Quaternion();
  private readonly eye=new THREE.Vector3();
  private readonly focus=new THREE.Vector3();
  private readonly course=new THREE.Vector3();
  board(camera:THREE.PerspectiveCamera,x:number){
    if(this.active)return;
    this.home.copy(camera.position);this.rotation.copy(camera.quaternion);
    this.active=true;this.index=x<31?0:1;
  }
  leave(camera:THREE.PerspectiveCamera){
    if(!this.active)return;
    this.active=false;camera.position.copy(this.home);camera.quaternion.copy(this.rotation);
  }
  update(camera:THREE.PerspectiveCamera,time:number){
    if(!this.active)return;
    taxiPosition(this.index,time,this.focus,this.course);
    if(this.deck){
      this.eye.copy(this.focus).addScaledVector(this.course,3.52);this.eye.y+=2.09;
      taxiPosition(this.index,time+2,this.focus,this.course);
      this.focus.y+=2.45;
    }else{
      // Hold the stern in frame. As the boat turns, trade a little distance
      // for height so the camera stays on the river side of the Blue piers.
      const portrait=THREE.MathUtils.smoothstep(1/camera.aspect,1.04,2.15);
      const reach=10.65+portrait*3,side=1.45-portrait*1.35;
      const limit=this.course.z>0?-40.35:-19.65;
      const straight=Math.abs(this.course.z)<.01?reach:Math.min(reach,(this.focus.z-limit-side*this.course.x)/this.course.z);
      this.eye.copy(this.focus).addScaledVector(this.course,-straight);
      this.eye.x+=this.course.z*side;this.eye.z-=this.course.x*side;
      const rise=THREE.MathUtils.smoothstep(reach-straight,0,5);
      this.eye.y+=5.1+rise*(3.8+portrait*2);
      this.focus.y+=1.62;
    }
    camera.position.copy(this.eye);camera.lookAt(this.focus);
  }
}
