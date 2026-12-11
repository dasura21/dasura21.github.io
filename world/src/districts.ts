import * as THREE from 'three';
import {cluster, randomSource, TAU} from './scenery.ts';
import {createWayfindingSign} from './signage.ts';
import {LAUNCH_CYCLE, LAUNCH_SITE, launchPose, stageSeparation} from './launch.ts';

type Triple=[number,number,number];
type Obstacle=(at:Triple,size:Triple,camera?:boolean,tread?:boolean)=>void;
const charcoal=0x17282e,bronze=0x8f6448,linen=0xffedc9,brass=0xe49a53,teal=0x1d715f,
  rose=0xd74b3e,navy=0x295167,slate=0x475763,blue=0x56e2ff;
function sign(scene:THREE.Object3D,text:string,sub:string,width:number,x:number,y:number,z:number,yaw:number){
  const casing=createWayfindingSign(text,sub,width,'#ffb34a');
  casing.position.set(x,y,z);casing.rotation.y=yaw;scene.add(casing);
}

/** All parts are local to the two distinct destinations. In the central
 * district each cluster can be frustum culled as a unit. */
export function createDestinations(scene:THREE.Scene,obstacle:Obstacle){
  const market=cluster(scene,'West Market · fruit, flowers and hot coffee',
    {block:910,rod:128,ball:330,light:204,shadow:48,glow:144});
  const {add,glow,strut,shadow}=market;
  const random=randomSource(4077);
  const paint=[teal,rose,navy,rose,teal,navy];
  const fruit=[0xf29132,0xe33918,0xbac638,0xffc847,0xe8927a,0x6f993e];
  const names=['CIDER','CAFÉ','ORCHARD','MELROSE','FRESH','BLOOM'];
  for(const [index,x] of [-110,-117,-124,-136,-143,-150].entries()){
    const s=index<3?1:-1,z=6.98*s,hue=paint[index];
    // Each stall has a counter, shutters, pitched canvas and a scalloped valance.
    add('block',hue,x,.52,z,4.65,1.06,2.02);
    shadow(x,z,8.7,5.6,.68,.005);
    add('block',charcoal,x,.105,z,4.7,.18,2.1);
    add('block',bronze,x,1.07,z,4.86,.12,2.29);
    add('block',brass,x,1.132,z,4.78,.014,2.24);
    add('block',charcoal,x,1.77,z+s*.94,4.58,1.48,.16);
    for(let i=-9;i<=9;i++)add('block',i%3===0?0xb37a4b:0x945e37,x+i*.232,.567,z-s*1.025,.213,.81,.053);
    for(const dx of [-2.23,2.23])for(const dz of [-.96,.96])add('block',brass,x+dx,1.95,z+dz,.112,1.95,.11);
    for(let j=0;j<11;j++){
      const xx=x+(j-5)*.458;
      const stripe=j%2===0?hue:linen;
      add('block',stripe,xx,2.945,z-.19*s,.46,.078,3.34,-.148*s);
      add('block',stripe,xx,2.59,z-1.817*s,.46,.265,.085);
    }
    for(const side of [-1,1]){
      add('block',bronze,x+side*2.19,2.941,z-.18*s,.12,.124,3.49,-.148*s);
      strut(brass,[x+side*2.23,2.17,z-.96*s],[x+side*2.23,2.62,z-1.74*s],.047);
    }
    add('light',linen,x,2.58,z-1.52*s,4.88,.06,.085,0,0,0,undefined,1.9);
    add('light',0xffbc60,x,.207,z-1.07*s,4.65,.046,.04);
    add('block',bronze,x,2,z+.547*s,4.42,.099,.54);
    for(let k=-6;k<=6;k++)if(Math.abs(k)>1||index===1||index===4)add('rod',fruit[(k+index+6)%6],x+k*.301,2.181,z+.49*s,.183,.29,.18);
    for(let crate=-1;crate<=1;crate++){
      if(crate===0&&index!==1&&index!==4)continue;
      const cx=x+crate*1.48,cz=z-.5*s;
      add('block',0xc69359,cx,1.205,cz,1.37,.15,.97);
      add('block',0xb57944,cx,1.315,cz-.45*s,1.37,.075,.057);
      add('block',linen,cx,1.223,cz-.501*s,.32,.127,.022);
      for(let j=0;j<12;j++){
        const yy=1.36+.072*random();
        const color=fruit[(index+crate+1+(random()>.85?1:0))%6];
        add('ball',color,cx+((j%4)-1.5)*.291,yy,cz+(Math.floor(j/4)-1)*.265,.286,.29,.281);
      }
      glow(0xffc277,cx,2.53,cz-.65*s,1.73,1.32,.29);
    }
    sign(market.group,names[index],'WEST MARKET   /   0'+(1+index),2.9,x,2.846,z-1.91*s,s<0?0:Math.PI);
    obstacle([x,1.48,z],[4.72,2.96,2.21]);
    obstacle([x,2.76,z-.37*s],[5,.5,3.06]);
  }
  for(const x of [-106,-114,-134,-140,-148,-154]){
    const curve=(t:number)=>3.56+.86*(2*t-1)**2;
    for(const z of [-5.13,5.13]){
      add('rod',charcoal,x,2.7,z,.114,5.42,.114);
      add('rod',bronze,x,.28,z,.26,.57,.26);
      add('light',linen,x,5.455,z,.212,.158,.212,0,0,0,undefined,2);
      obstacle([x,2.61,z],[.17,5.22,.17],false);
    }
    for(let j=0;j<15;j++){
      const t=j/15,zz=(t-.5)*10.26;
      strut(charcoal,[x,curve(t),zz],[x,curve(t+1/15),zz+.684],.025,'block');
      if(!j)continue;
      const h=curve(t)-.144;
      const accent=(j+Math.round(x))%3===0;
      const color=accent?0xff653b:0xffc168;
      add('block',charcoal,x,h+.077,zz,.055,.21,.058);
      add('light',color,x,h-.077,zz,.17,.255,.17,0,.76,0,undefined,1.8);
      glow(color,x,h-.061,zz,1.192,1.25,1.02);
    }
  }
  // A permanent entry arch above the finish, with a clear path beneath it.
  for(const z of [-4.93,4.93]){
    add('block',bronze,-131,2.76,z,.314,5.58,.275);
    add('light',brass,-130.837,2.675,z,.036,5.268,.089);
    obstacle([-131,2.74,z],[.313,5.48,.285]);
  }
  add('block',charcoal,-131,5.453,0,.432,.31,10.79);
  sign(market.group,'WEST MARKET','CHICAGO   /   THE NIGHT MARKET',7.86,-130.72,5.425,0,Math.PI*.5);
  obstacle([-131,5.44,0],[.65,1.68,10.38]);
  market.flush();

  const harbor=cluster(scene,'Launch Harbor · observatory',{block:190,rod:34,ring:26,light:112,shadow:16,glow:34});
  // Brass meridian instrument and compass rose, surrounded by terraces.
  const x=161,z=-3.7;
  harbor.add('rod',navy,x,.26,z,4.55,.54,4.55);
  harbor.add('rod',brass,x,.576,z,4.14,.094,4.14);
  harbor.add('rod',charcoal,x,1.41,z,.46,1.72,.46);
  harbor.add('rod',0xffc365,x,2.252,z,.81,.47,.81);
  harbor.shadow(x,z,8.4,8.4,.75,.009);
  obstacle([x,1.91,z],[4.42,3.82,4.42]);
  for(let j=0;j<36;j++){
    const angle=j/36*TAU;
    const major=j%3===0;
    const xx=x+Math.sin(angle)*3.2,zz=z+Math.cos(angle)*3.2;
    harbor.add(major?'light':'block',major?0xffb463:bronze,xx,.01,zz,.081,.016,major?.821:.325,0,angle);
  }
  for(let j=0;j<3;j++){
    const h=(j+1)*.347;
    const xx=153.6-j*1.72;
    harbor.add('block',0xb4aea1,xx,h/2,-1.6,1.72,h,10);
    harbor.add('block',bronze,xx,h-.07,-1.6,1.74,.125,9.86);
    harbor.add('light',0xffc767,xx+.877,h-.16,-1.6,.025,.038,9.79);
    for(let k=-4;k<=4;k++)harbor.add('block',0xdb9955,xx,h+.014,-1.59+k*1.05,1.58,.028,1.014);
    obstacle([xx,h/2,-1.6],[1.72,h,10],true,true);
  }
  for(const xx of [155.5,165.9]){
    harbor.add('rod',slate,xx,2.8,4.52,.22,5.6,.22);
    harbor.add('rod',brass,xx,.3,4.52,.44,.61,.44);
    harbor.add('light',blue,xx,5.65,4.52,.261,.35,.26);
    harbor.glow(blue,xx,5.63,4.52,1.21,1.27,.91);
    obstacle([xx,2.87,4.52],[.31,5.74,.31]);
  }
  harbor.add('block',slate,160.7,4.386,4.52,10.41,.22,.24);
  sign(harbor.group,'LAUNCH HARBOR','EAST BANK    /    OBSERVATION TERRACE',9.75,160.7,4.38,4.319,Math.PI);
  obstacle([160.7,4.37,4.43],[10.46,1.98,.39]);
  harbor.flush();
  const moving=cluster(scene,'The orrery',{ring:8,light:8,glow:8},true);
  return (time:number,viewX:number,low:boolean,reduced:boolean)=>{
    const range=low?120:215;
    market.group.visible=Math.abs(viewX+131)<range+20;
    harbor.group.visible=Math.abs(viewX-x)<range;
    moving.group.visible=harbor.group.visible;
    if(!moving.group.visible)return;
    const t=reduced?0:time;
    moving.clear();
    for(let j=0;j<4;j++){
      const a=t*(.18+j*.08)+j*2.7;
      moving.add('ring',j%2?brass:navy,x,2.44,z,3.7-j*.486,3.7-j*.486,2.36,.25+j*.58,a,.1);
      const r=(3.7-j*.486)*.48;
      const px=x+Math.cos(a)*r,pz=z-Math.sin(a)*r;
      const color=j%2?0xff9b47:blue;
      moving.add('light',color,px,2.44,pz,.22,.22,.22,0,a,0,undefined,2);
      moving.glow(color,px,2.44,pz,1.35,1.35,.85);
    }
    moving.flush();
  };
}

/** Both stages stay in the frame through separation, recovery and docking.
 * The view follows the same clock as the spectacle seen from the river. */
export class HarborCamera {
  active=false;
  wide=false;
  private readonly focus=new THREE.Vector3();
  private readonly home=new THREE.Vector3();
  private readonly rotation=new THREE.Quaternion();
  board(camera:THREE.PerspectiveCamera){
    if(this.active)return;
    this.active=true;this.home.copy(camera.position);this.rotation.copy(camera.quaternion);
  }
  leave(camera:THREE.PerspectiveCamera){
    if(!this.active)return;
    this.active=false;camera.position.copy(this.home);camera.quaternion.copy(this.rotation);
  }
  update(camera:THREE.PerspectiveCamera,time:number,reduced:boolean){
    const stage=launchPose(time),split=stageSeparation(time);
    const angle=this.wide?-.115:.26+(reduced?0:.08*Math.sin(time*TAU/LAUNCH_CYCLE));
    // 28 m booster and 40 m spacecraft. Compensate for the perspective
    // difference between a closer booster and the receding upper stage.
    this.focus.set(LAUNCH_SITE.x+stage.drift+32*split,stage.height+34+25*split,LAUNCH_SITE.z+8-9*split);
    const lift=THREE.MathUtils.smoothstep(stage.height,8,70);
    const distance=(this.wide?151:106)+split*117+Math.max(0,.82-camera.aspect)*102;
    camera.position.set(this.focus.x-Math.cos(angle)*distance,Math.max(this.wide?25:11,this.focus.y-28+lift*31),
      this.focus.z+Math.sin(angle)*Math.min(distance,78));
    camera.lookAt(this.focus);
  }
}
