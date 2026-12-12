import {streetFinish} from './finish.ts';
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
const navy=0x122734, ivory=0xfffae6, gold=0xffb123, silver=0x829aa6;

/** Four outward-facing panes, drawn once. The opposite wall is culled
 * through the cabin, so glazing never needs a second transparency pass. */
function cabinWindows(){
  const vertices:number[]=[];
  function pane(a:number[],b:number[],c:number[],d:number[]){
    vertices.push(...a,...b,...c,...a,...c,...d);
  }
  const x=1.312, sill=1.18, lintel=2.35, stern=-3.704, bow=3.072, brow=2.708;
  pane([-x,sill,bow],[x,sill,bow],[x,lintel,brow],[-x,lintel,brow]);
  pane([x,sill,stern],[-x,sill,stern],[-x,lintel,stern],[x,lintel,stern]);
  pane([x,sill,bow],[x,sill,stern],[x,lintel,stern],[x,lintel,brow]);
  pane([-x,sill,stern],[-x,sill,bow],[-x,lintel,brow],[-x,lintel,stern]);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();
  const glass=new THREE.MeshStandardMaterial({color:0x153d45,roughness:.23,metalness:.21,
    transparent:true,opacity:.43,depthWrite:false});
  const storm={value:0};
  streetFinish(glass,storm,true);
  const panes=new THREE.InstancedMesh(geo,glass,TAXI_ROUTES.length);
  panes.name='Water taxi · panoramic windows';
  panes.frustumCulled=false;panes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return {panes,storm,dispose(){panes.dispose();geo.dispose();glass.dispose();}};
}

export function createRiverTaxis(scene:THREE.Scene){
  const craft=cluster(scene,'Electric water taxis',{round:34,block:268,rod:42,light:54,glow:28},true);
  const windows=cabinWindows();
  craft.group.add(windows.panes);
  reflectInRiver(craft.group);
  const {add,glow}=craft;
  const root=new THREE.Object3D(),ahead=new THREE.Vector3();
  const position=new THREE.Vector3(),dir=new THREE.Vector3(),tip=new THREE.Vector3();
  const wakes=TAXI_ROUTES.map(()=>new THREE.Vector4());
  const poses=TAXI_ROUTES.map(()=>new THREE.Matrix4());
  function update(time:number,storm:number,reduced:boolean,viewX=0){
    craft.group.visible=Math.abs(viewX)<710;
    if(!craft.group.visible)return;
    craft.clear();windows.storm.value=storm;
    for(let i=0;i<TAXI_ROUTES.length;i++){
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
      windows.panes.setMatrixAt(i,base);
      wakes[i].set(position.x,position.z,dir.x,dir.z);
      add('round',navy,0,.18,0,2.92,.68,8.37,0,0,0,base);
      add('round',paint,0,.43,0,3.11,.49,8.63,0,0,0,base);
      add('round',ivory,0,.68,0,3.02,.21,8.55,0,0,0,base);
      add('block',navy,0,.981,-.32,2.65,.43,6.82,0,0,0,base);
      add('block',0x8e6441,0,1.192,-.32,2.574,.031,6.73,0,0,0,base);
      // Raised upholstered seating flanks a teak aisle. The forward pod
      // steers autonomously. Twin radar readouts light up the windscreen.
      add('block',navy,0,1.383,2.583,1.53,.357,.43,0,0,0,base);
      add('block',silver,0,1.567,2.575,1.59,.069,.495,0,0,0,base);
      for(const s of [-1,1]){
        add('block',navy,s*.405,1.719,2.51,.623,.295,.077,.27,0,0,base);
        add('light',0x69eaff,s*.405,1.72,2.466,.563,.22,.015,.27,0,0,base,.5+storm*.27);
        add('light',0xffc574,s*.91,2.321,-.38,.046,.033,5.86,0,0,0,base,1.5+storm*.5);
        for(let j=0;j<5;j++){
          const z=-2.82+j*1.035,x=s*.831;
          add('block',0x244257,x,1.353,z,.785,.291,.485,0,0,0,base);
          add('block',0x366377,x,1.609,z-.224,.781,.574,.112,-.10,0,0,base);
          add('block',0xd6c2a3,x,1.844,z-.249,.79,.151,.134,-.10,0,0,base);
          add('block',paint,x,1.765,z-.31,.71,.032,.032,0,0,0,base);
        }
      }
      add('round',ivory,0,2.44,-.48,2.89,.21,6.99,0,0,0,base);
      add('round',paint,0,2.55,-.48,2.77,.137,6.92,0,0,0,base);
      add('block',navy,0,2.636,-.43,2.161,.073,5.66,0,0,0,base);
      for(const side of [-1,1])for(let n=0;n<6;n++){
        add('block',0x284664,side*.523,2.68,n*.931-2.756,1.004,.034,.891,0,0,0,base);
      }
      for(let n=-2;n<=2;n++)add('block',silver,0,2.698,n*.931-.43,2.083,.016,.019,0,0,0,base);
      add('rod',silver,0,2.85,-1.79,.082,.45,.082,0,0,0,base);
      add('rod',ivory,0,3.086,-1.79,.44,.12,.44,0,0,0,base);
      // Enclose the glazed saloon at the transom and under the brow.
      add('block',navy,0,2.336,-.315,2.69,.087,6.88,0,0,0,base);
      add('block',paint,0,1.108,-3.757,.912,.585,.062,0,0,0,base);
      add('block',paint,0,2.242,-3.757,.912,.167,.064,0,0,0,base);
      add('block',silver,.255,1.346,-3.827,.16,.047,.052,0,0,0,base);
      add('light',0xffedc1,0,2.33,-3.8,1.93,.037,.066,0,0,0,base,1.2+storm);
      for(const s of [-1,0,1]){
        add('block',navy,s*1.306,1.768,2.89,.11,1.287,.099,-.301,0,0,base);
        add('block',silver,s*1.306,1.778,2.943,.043,1.245,.029,-.301,0,0,base);
      }
      for(const s of [-1,1]){
        add('block',navy,s*1.306,1.707,-3.692,.118,1.309,.129,0,0,0,base);
        add('block',paint,s*.419,1.757,-3.748,.083,1.195,.069,0,0,0,base);
        add('rod',silver,s*.646,1.637,-3.136,.03,1.33,.03,0,0,0,base);
        add('light',0xff4640,s*1.044,.831,-3.886,.31,.11,.064,0,0,0,base,1.72);
        glow(0xff5440,s*1.044,.831,-3.94,1.05,.69,.61,base);
        add('round',paint,s*1.30,.97,-.32,.151,.49,6.79,0,0,0,base);
        add('light',0x56f7ff,s*1.38,1.15,-.338,.025,.049,6.59,0,0,0,base,1+storm);
        add('light',0xffd98c,s*1.333,2.25,-.521,.03,.047,6.32,0,0,0,base,.71+storm*.5);
        for(let j=0;j<6;j++){
          const z=-2.96+j*1.04;
          add('block',navy,s*1.326,1.736,z,.072,1.143,.098,0,0,0,base);
          add('block',silver,s*1.354,1.735,z,.036,1.074,.04,0,0,0,base);
          add('block',navy,s*1.31,2.254,z+.411,.1,.13,1.048,0,0,0,base);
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
    craft.flush();windows.panes.instanceMatrix.needsUpdate=true;
  }
  return {update,wakes,poses,dispose(){windows.dispose();craft.dispose();}};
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
