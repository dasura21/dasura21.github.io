import {AVENUES,STREETS,CROSSINGS,DISTRICTS,NORTH,SOUTH,bounded} from './streets.ts';
import {RAIL_LINES,sampleRail} from './transit.ts';
import {Vector3} from 'three';
import {STREET_TREES} from './riverwalk.ts';
import {CREW,type Point} from './missions.ts';

export type Place={title:string;detail:string;x:number;z:number;yaw:number;pitch?:number;exhibit?:string};
export const PLACES:Place[]=[
  {title:'West Market',detail:'Night market',x:-116,z:-.14,yaw:1.55},
  {title:'Chicago',detail:'Payload drone',exhibit:'drone',x:-21.87,z:5.76,yaw:-.046,pitch:-.114},
  {title:'LaSalle',detail:'About David',exhibit:'vision',x:1.45,z:-1.3,yaw:-.054,pitch:-.108},
  {title:'River Steps',detail:'Kinetic garden',x:28,z:-57,yaw:Math.PI/2},
  {title:'Jackson',detail:'DasuraGo',exhibit:'transit',x:45.1,z:2.71,yaw:-.13,pitch:-.127},
  {title:'State–Lake',detail:'Research lab',exhibit:'research',x:59.32,z:4.32,yaw:-.045,pitch:-.1},
  {title:'Launch Harbor',detail:'Starship lookout',x:158.1,z:-7.02,yaw:-1.26,pitch:-.24},
];

export function nearestStop(target:Point){
  // Disallow a shortcut through the river. All current ground objectives
  // have a travel stop on their own bank.
  const distance=(place:Place)=>(place.z< -50)===(target.z< -50)?Math.hypot(target.x-place.x,target.z-place.z):Infinity;
  return PLACES.reduce((a,b)=>distance(a)<distance(b)?a:b);
}

/** The overview uses the same world coordinates as the street radar. Render
 * only on open. Road crossings line up with their real 132 m spacing. */
export function drawAtlas(canvas:HTMLCanvasElement,at:Point,railTime:number,goal?:Point,closest?:Place){
  const g=canvas.getContext('2d');
  if(!g)return;
  const w=canvas.width,h=canvas.height;
  const paint=(color:string,x:number,z:number,width:number,depth:number)=>{
    g.fillStyle=color;g.fillRect(x,z,width,depth);
  };
  // Include all air gates. Riders on a remote block get an edge chevron.
  const west=-230,east=207,span=east-west;
  g.setTransform(w/span,0,0,h/124,-w*west/span,h*93/124);
  paint('#142531',west,-93,span,124);
  for(let i=-7;i<8;i++){
    for(let j=0;j<6;j++){
      const left=i*33+1,top=j*22-107;
      paint('#253944',left,top,17,20);paint('#2a3d48',left+18,top,13,12);
      paint('#253944',left+18,top+13,13,7);
    }
  }
  paint('#415058',west,-71,span,83);
  paint('#276880',west,-50,span,40);
  paint('#1b2e36',west,12,span,14);
  paint('#96d2d5',west,-50,span,.54);paint('#96d2d5',west,-10,span,.54);
  for(const x of [-101,31,163]){
    paint('#a1aca8',x-6,-51,12,42);
    paint('#5e696c',x-5,-50,10,40);
  }
  for(const x of [-157,-130,-83,...STREET_TREES,80,107,134,181]){
    paint('#75977d',x-2,5,4,3);
  }
  const p=new Vector3(),dir=new Vector3();
  for(const line of RAIL_LINES){
    g.strokeStyle='#'+line.color.toString(16).padStart(6,'0');g.lineWidth=1.42;
    g.beginPath();g.roundRect(line.centerX-line.halfStraight-line.radius,line.centerZ-line.radius,
      (line.halfStraight+line.radius)*2,2*line.radius,line.radius);g.stroke();
    sampleRail(line,railTime*line.speed+line.offset,p,dir);
    g.lineCap='round';g.beginPath();g.moveTo(p.x,p.z);g.lineTo(p.x-dir.x*6,p.z-dir.z*6);
    g.lineWidth=2.04;g.strokeStyle='#ecf7ff';g.stroke();
  }
  g.fillStyle='#ddf5f7';g.font='bold 5px sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.fillText('C H I C A G O   R I V E R',-146,-29);
  g.fillText('N ↑',182,-82);
  if(at.x>west+4&&at.x<east-4&&at.z>-89&&at.z<27){
    g.fillStyle='#fff';g.strokeStyle='#041b28';g.lineWidth=1.24;
    g.beginPath();g.arc(at.x,at.z,2.6,0,Math.PI*2);g.fill();g.stroke();
  }else{
    const x=Math.max(west+5,Math.min(east-5,at.x)),z=Math.max(-88,Math.min(26,at.z));
    g.save();g.translate(x,z);g.rotate(Math.atan2(at.z-z,at.x-x));
    g.fillStyle='#fff';g.beginPath();g.moveTo(4,0);
    g.lineTo(-3,-3.5);g.lineTo(-3,3.5);g.closePath();g.fill();g.restore();
  }
  const stops=[-131,-56,-13,11,48,90,159];
  PLACES.forEach((place,i)=>{
    const x=stops[i],z=place.z< -50?-78:16;
    const nearest=place===closest;
    const color=nearest?'#83e8ea':'#ffce80';
    g.strokeStyle=color;g.lineWidth=nearest?1.6:.83;
    g.beginPath();g.moveTo(place.x,place.z);g.lineTo(x,z);g.stroke();
    g.beginPath();g.arc(x,z,7,0,Math.PI*2);g.fillStyle=color;g.fill();
    g.fillStyle='#162533';g.font='bold 8px sans-serif';g.fillText(String(i+1),x,z+.45);
  });
  // Offset the crew names so a player at the meet point can still read them.
  for(const [i,{point,name,paint:tint}] of CREW.entries()){
    const [x,z]=[[3,-21],[58,-64],[-49,-16]][i];
    const color='#'+tint.toString(16).padStart(6,'0');
    g.strokeStyle=color;g.lineWidth=.72;
    g.beginPath();g.moveTo(x,z);g.lineTo(point.x,point.z);g.stroke();
    g.beginPath();g.arc(point.x,point.z,1.85,0,2*Math.PI);g.fillStyle=color;g.fill();
    g.beginPath();g.roundRect(x-10,z-5.5,20,11,3);g.fillStyle='#0b202b';g.fill();g.stroke();
    g.fillStyle='#ffffff';g.font='bold 6.4px sans-serif';g.fillText(name,x,z+.37);
  }
  if(goal){
    const x=Math.min(east-7,Math.max(west+7,goal.x)),z=Math.min(24,Math.max(-86,goal.z));
    g.beginPath();g.moveTo(x,z-5);g.lineTo(x+5,z);g.lineTo(x,z+5);g.lineTo(x-5,z);g.closePath();
    g.strokeStyle='#092334';g.lineWidth=3;g.stroke();
    g.strokeStyle='#87fff3';g.lineWidth=1.75;g.stroke();
  }
}

// Normalized positions keep touch targets, the driving route and the river
// aligned even when portrait and landscape use different canvas proportions.
export const cityX=(x:number)=>(x+448)/958;
export const cityY=(z:number)=>(z+404)/752;

export function drawCity(canvas:HTMLCanvasElement,p:Point,goal?:Point,route?:readonly Point[]){
  const g=canvas.getContext('2d');if(!g)return;
  const w=canvas.width,h=canvas.height,compact=h>800;
  const u=(x:number)=>cityX(x)*w,v=(z:number)=>cityY(z)*h;
  const rect=(x:number,z:number,dx:number,dz:number,color:string)=>{
    g.fillStyle=color;g.fillRect(u(x),v(z),dx*w/958,dz*h/752);
  };
  const dot=(x:number,z:number,r:number,color:string)=>{
    g.fillStyle=color;g.beginPath();g.arc(u(x),v(z),r,0,Math.PI*2);g.fill();
  };
  g.fillStyle='#0e1a26';g.fillRect(0,0,w,h);
  // Block plan and courtyards follow the same avenue spacing as the city.
  const rows=[...NORTH,-74,18.5,...SOUTH];
  for(const [r,z] of rows.slice(0,-1).entries()){
    if(z===-74)continue;
    const depth=rows[r+1]-z;
    for(const [col,x] of AVENUES.slice(0,-1).entries()){
      const host=DISTRICTS.find(d=>d.x===x+66&&d.z===z+depth/2);
      rect(x+7,z+7,118,depth-14,host?'#20514e':'#1a2d39');
      if(host)continue;
      for(const side of [0,1])for(const end of [0,1]){
        const a=x+17+side*53,b=z+14+end*(depth-28)*.55;
        const size=(col+end+side)%2?43:36;
        rect(a,b,size,(depth-28)*.44,'#273d48');
        rect(a+3,b+3,size-9,(depth-28)*.34,'#213541');
      }
    }
  }
  rect(-460,-62,980,65,'#2e5261');rect(-460,-50,980,40,'#126d8c');
  for(const {east,axis,lo,hi,half} of STREETS){
    const thick=2*half,from=Number.isFinite(lo)?lo:-465,to=Number.isFinite(hi)?hi:520;
    if(east)rect(from-half,axis-half,to-from+thick,thick,'#617d88');
    else rect(axis-half,from,thick,to-from,'#617d88');
  }
  for(const x of [-101,31,163])rect(x-2,-54,4,53,'#a6bec6');
  for(const x of CROSSINGS){
    rect(x-7,-56,14,51,'#92aab1');
    rect(x-4,-56,8,51,'#4c6976');
  }
  g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='#d6f0f8';g.font='bold '+(compact?34:22)+'px Space, sans-serif';
  g.fillText('N ↑',u(-407),v(-351));
  g.fillText(compact?'RIVER':'CHICAGO RIVER',u(-167),v(-30),w*.112);
  if(!compact){
    g.fillStyle='#abc2ce';g.font='bold 20px Space, sans-serif';
    for(const [title,x,z] of [['KINZIE ST',-35,-196],['WACKER DR',228,48],['LAKE ST',-166,129],['MONROE ST',-35,240]] as const){
      g.fillText(title,u(x),v(z));
    }
  }
  if(route&&route.length>1){
    g.lineJoin='round';g.lineCap='round';
    g.beginPath();g.moveTo(u(p.x),v(p.z));
    for(let i=1;i<route.length;i++)g.lineTo(u(route[i].x),v(route[i].z));
    const width=compact?18:10;
    g.strokeStyle='#053e4a';g.lineWidth=width+5;g.stroke();
    g.strokeStyle='#67f5e5';g.lineWidth=width;g.stroke();
    for(let i=1;i<route.length;i++){
      const a=i>1?route[i-1]:p,b=route[i];
      const dx=u(b.x)-u(a.x),dz=v(b.z)-v(a.z),length=Math.hypot(dx,dz);
      const n=Math.round(length/(compact?192:148));
      g.save();g.translate(u(a.x),v(a.z));g.rotate(Math.atan2(dz,dx));
      g.fillStyle='#003441';
      for(let j=0;j<n;j++){
        const x=length*(j+.5)/n;
        g.beginPath();g.moveTo(x-width*.64,-width*.82);g.lineTo(x+width,0);g.lineTo(x-width*.64,width*.82);g.fill();
      }
      g.restore();
    }
  }
  if(goal){
    const x=bounded(goal.x,-424,487),z=bounded(goal.z,-382,322);
    dot(x,z,compact?23:16,'#101725');dot(x,z,compact?16:11,'#ffce6d');
  }
  const x=bounded(p.x,-424,487),z=bounded(p.z,-382,322);
  const r=compact?32:20;
  dot(x,z,r*1.42,'#82e7ff3a');dot(x,z,r,'#101824');dot(x,z,r*.78,'#f0fbff');dot(x,z,r*.44,'#068dbd');
}
