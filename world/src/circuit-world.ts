import {Matrix4, type Object3D} from 'three';
import {createPavilionStage} from './pavilion-stage.ts';
import type {Point} from './missions.ts';
import {cluster,TAU,type Shape} from './scenery.ts';
import {DISTRICTS,HOST_POINTS} from './streets.ts';
import type {Attempt,CircuitBook} from './circuit.ts';
import {GAP,WHEEL,STUNT,RIM_DEPTH,THROAT} from './pier-stunt.ts';
import {CAR_RADIUS} from './drive.ts';
import {ECHO,PADS,SLEEVE_HALF,DRONE_SPAN,heading,laneWidth,opening,turnCorner,type AirGate,type RoadLeg} from './courses.ts';

const steel=0x284256,black=0x14212f,white=0xfff5db,ice=0x61f6fc,amber=0xffca51,red=0xff324e,green=0x4ff8be;
type V=[number,number,number];
type Kit=ReturnType<typeof cluster>;
const half=Math.PI/2;

/** The four hosts share assemblies and draw calls but wear the tools of
 * their trades. At street level the robot turns to follow the player. */
function meet(kit:Kit,i:number,p:Point,t:number,won:boolean,concert?:Attempt){
  const {x,z}=concert?{x:ECHO.start.x,z:ECHO.start.z-6.24}:HOST_POINTS[i];
  const dist=Math.hypot(x-p.x,z-p.z);
  if(dist>98)return;
  const key=concert&&concert.flash?PADS[concert.activePad]:undefined;
  const ink=key?.ink??DISTRICTS[i].ink;
  const {add,shadow,strut,glow}=kit;
  const facing=concert?0:dist<6?Math.atan2(p.x-x,p.z-z):z<0?0:Math.PI;
  const local=new Matrix4().makeRotationY(facing).setPosition(x,0,z);
  const shell=i===3?0x375060:i===0?0x933524:i===1?0x6b5792:0x288089;
  const stamp=(kind:Shape,tint:number,x:number,y:number,z:number,w:number,h:number,d:number,rz=0)=>
    add(kind,tint,x,y,z,w,h,d,0,0,rz,local);
  const color=won?amber:ink,top=2.47+Math.sin(t*2)*.044;
  const gesture=dist<7&&!won?Math.sin(t*4)*.145:Math.sin(t*2)*.022;
  if(!concert){
    for(let k=0;k<6;k++){
      const a=k*TAU/6;
      stamp('light',color,.112*Math.cos(a),top+.112*Math.sin(a),0,.214,.055,.06,a);
    }
    stamp('ring',white,0,top,0,.64,.64,.58);
    glow(color,x,top,z,1.48,1.54,.58);
  }
  shadow(x,z,1.4,1.13,.92,-.009);
  const bob=.009*Math.sin(t*2.2+i);
  stamp('rod',black,0,.96,0,.29,.37,.26);
  stamp('round',steel,0,.91,0,.343,.205,.23);
  stamp('round',shell,0,1.23+bob,0,.428,.425,.292);
  stamp('round',black,0,1.31+bob,.158,.291,.113,.065);
  for(let j=-2;j<=2;j++){
    const h=i===1?.039+.046*Math.abs(Math.sin(t*5+j*.8)):.049;
    stamp('light',i===0&&j%2===0?white:ink,j*.047,1.31+bob,.193,.029,h,.01);
  }
  stamp('rod',black,0,1.46,.008,.144,.192,.14);
  stamp('round',i===3?amber:white,0,1.678+bob,0,.427,.377,.353);
  stamp('round',black,0,1.687+bob,.097,.432,.233,.24);
  if(i===0)stamp('round',shell,0,1.832+bob,.019,.42,.096,.36);
  if(i===1)stamp('ring',black,0,1.721,0,.48,.47,2.44);
  if(i===3)stamp('round',amber,0,1.823+bob,.035,.473,.054,.47);
  const wink=(t+i*.37)%4.7<.124;
  for(const s of [-1,1]){
    stamp('light',ink,s*.083,1.69+bob,.22,.045,wink?.011:.073,.016);
    stamp('round',steel,.171*s,.073,.066,.176,.145,.353);
    stamp('round',black,.171*s,.034,.066,.182,.061,.359);
    stamp('light',ink,.171*s,.089,.242,.095,.023,.012);
    strut(white,[s*.17,.16,0],[s*.15,.514,.046],.132,'rod',local);
    strut(shell,[s*.15,.541,.044],[s*.107,.918,0],.162,'rod',local);
    stamp('ball',black,s*.15,.506,.044,.148,.161,.149);
    stamp('ball',steel,s*.231,1.36+bob,0,.162,.172,.185);
    const wave=!concert&&s===1&&dist<9;
    const elbow:V=[s*(wave?.47:.309),wave?1.236:1.04,0];
    const hand:V=[s*(wave?.528+gesture:.302),wave?1.555-Math.abs(gesture)*.31:.843,.19];
    if(concert){
      const beat=key&&concert.listen&&s===(key.dx<0?-1:1)?1:0;
      elbow[0]=s*(.34+.08*beat);elbow[1]=1.17+beat*.23;elbow[2]=.18;
      hand[0]=s*(.36+beat*.16);hand[1]=1.19+beat*.42;hand[2]=.46-beat*.052;
      strut(ink,hand,[hand[0]+s*.23,hand[1]+.27,hand[2]+.13],.036,'light',local);
    }
    strut(shell,[s*.227,1.36+bob,0],elbow,.14,'rod',local);
    stamp('ball',black,...elbow,.118,.12,.12);
    strut(white,elbow,hand,.119,'rod',local);
    stamp('round',steel,...hand,.123,.16,.117,wave?-gesture*2:0);
    if(i===1){
      stamp('round',ink,s*.236,1.695,0,.088,.208,.185);
    }else if(i===2){
      stamp('ring',ink,s*.083,1.689+bob,.227,.142,.142,.197);
      stamp('round',shell,s*.173,1.246,-.175,.204,.464,.188);
      stamp('light',ice,s*.173,1.06,-.26,.095,.028,.034);
    }else if(i===3){
      stamp('light',amber,s*.112,1.16+bob,.151,.034,.159,.015);
      stamp('round',steel,s*.16,.985,.07,.135,.193,.175);
    }else{
      stamp('light',red,s*.143,1.86+bob,.188,.067,.036,.023);
      stamp('round',white,s*.172,1.29,.122,.031,.234,.06);
    }
  }
}

/** Traffic pylons are holograms. The inner flag edges, finish area and
 * projected racing line use the actual scored dimensions. */
function rally(kit:Kit,a:Attempt,leg:RoadLeg){
  const {add,strut,glow}=kit;
  const i0=a.index,t=a.clock;
  const end=Math.min(leg.gates.length,i0+4);
  const mark=(x:number,z:number,w:number,h:number,l:number,yaw:number,c:number,y=.089)=>
    add('light',c,x,y,z,w,h,l,0,yaw);
  const line=(x:number,z:number,nx:number,nz:number,c:number)=>{
    const n=Math.max(1,Math.round(Math.hypot(nx-x,nz-z)/4.35));
    for(let k=0;k<n;k++){
      const f=(k+.5)/n;
      const color=(k-Math.floor(t*6))%5===0?white:c;
      mark(x*(1-f)+nx*f,z*(1-f)+nz*f,.164,.022,1.78,Math.atan2(nx-x,nz-z),color);
    }
  };
  for(let i=i0;i<end;i++){
    const g=leg.gates[i],last=leg.gates[i-1],p=g.point,prev=last?.point??leg.start;
    const active=i===i0,s=g.axis==='x'?1:0,r=laneWidth(g,a.expert)+CAR_RADIUS,turn=g.turn;
    const ink=active?g.stop?green:turn?amber:ice:0x518eab;
    const x=p.x,z=p.z,yaw=heading(g);
    if(last?.turn){
      const b=turnCorner(last,g);
      // Two tangent points and a quadratic corner stop the guide from
      // sending a player through the kerb at the apex.
      const v={x:prev.x*.4+b.x*.6,z:prev.z*.4+b.z*.6};
      const w={x:x*.4+b.x*.6,z:z*.4+b.z*.6};
      line(prev.x,prev.z,v.x,v.z,amber);
      let px=v.x,pz=v.z;
      for(let n=1;n<=6;n++){
        const f=n/6,h=1-f;
        const cx=h*h*v.x+2*h*f*b.x+f*f*w.x,cz=h*h*v.z+2*h*f*b.z+f*f*w.z;
        mark((px+cx)/2,(pz+cz)/2,.24,.022,1.78,Math.atan2(cx-px,cz-pz),amber);
        px=cx;pz=cz;
      }
      line(w.x,w.z,x,z,ink);
      const direction=g.direction;
      for(let n=-1;n<=1;n++){
        const cx=b.x+(s?n*2:0)+(s?0:last.direction*6),cz=b.z+(!s?n*2:0)+(s?last.direction*6:0);
        for(const d of [-1,1])strut(amber,[cx-direction*s*.62,2.41+d*.96,cz-direction*(1-s)*.62],
          [cx+direction*s*.56,2.41,cz+direction*(1-s)*.56],.29,'light');
      }
    }else line(prev.x,prev.z,x,z,ink);
    if(g.stop){
      for(const side of [-1,1]){
        mark(x+side*r*(1-s),z+side*r*s,.21,.04,10.6,yaw,green);
        mark(x+side*5.3*s,z+side*5.3*(1-s),r*2,.04,.23,yaw,green);
      }
      for(let n=-2;n<=2;n++){
        mark(x+n*s*1.52,z+n*(1-s)*1.52,r*1.45,.038,.32,yaw,green);
      }
    }else mark(x,z,r*2,.044,.174,yaw,ink);
    for(const side of [-1,1]){
      const cx=x+side*(r+.32)*(1-s),cz=z+side*(r+.32)*s;
      const h=active?4.47:3.1;
      add('rod',black,cx,h/2,cz,.237,h,.237);
      add('block',steel,cx,h*.61,cz,.61,h*.776,.133,0,yaw);
      mark(cx,cz,.25,h*.942,.21,yaw,ink,h*.52);
      mark(cx,cz,.69,.35,.28,yaw,ink,h);
      for(let n=0;n<3;n++)mark(cx,cz,.649,.141,.234,yaw,white,h-.35-n*.36);
      if(active){
        glow(ink,cx,h,cz,6,6,.98);
        glow(ink,cx,.41,cz,4.4,2,.8);
      }
    }
  }
}

function flightGate(kit:Kit,g:AirGate,t:number,expert:boolean,active:boolean,landed=false){
  const a=opening(g,t,expert);
  const {x,y,z}=a;
  const {add,glow,strut}=kit;
  const c=a.shut?red:active?g.type==='dock'?green:ice:0x499cb8;
  const structural=(expert?2.78:3.85)+DRONE_SPAN;
  const rim=g.type==='iris'?structural:a.radius+DRONE_SPAN;
  const ring=(x:number,r:number,color:number,thickness:number,n=28)=>{
    for(let i=0;i<n;i++){
      const f=TAU*i/n,b=TAU*(i+1)/n;
      strut(color,[x,y+r*Math.cos(f),z+r*Math.sin(f)],[x,y+r*Math.cos(b),z+r*Math.sin(b)],thickness,'light');
    }
  };
  const bulk=(x:number)=>add('ring',steel,x,y,z,rim*2.2,rim*2.2,12,0,half);
  if(g.type==='dock'){
    const d=expert?4.5:7;
    add('rod',black,x,y-.93,z,d+.5,.27,d+.5);
    add('rod',steel,x,y-1.51,z,d*.72,1.18,d*.72);
    for(let i=0;i<20;i++){
      const f=i*TAU/20;
      const px=x+Math.sin(f)*d*.5,pz=z+Math.cos(f)*d*.5;
      add('light',c,px,y-.78,pz,d*.139,.16,.18,0,f);
      if(!landed&&i%5===0){
        add('light',c,px,y+.38,pz,.12,2.44,.12);
        glow(c,px,y+1.61,pz,4,4,.66);
      }
    }
    for(const s of [-1,1])add('light',white,x+s*d*.168,y-.71,z,.38,.11,d*.46);
    add('light',white,x,y-.71,z,d*.3,.11,.37);
    return;
  }
  const sleeve=g.type==='sleeve';
  const front=x+(sleeve?SLEEVE_HALF:0);
  bulk(front);ring(front+.254,rim,c,active?.339:.22);
  if(active){
    for(let j=0;j<8;j++){
      const angle=j*TAU/8;
      const yn=y+Math.cos(angle)*rim,zn=z+Math.sin(angle)*rim;
      add('block',black,front+.16,yn,zn,.76,.74,.62,angle);
      add('light',a.shut?red:white,front+.564,yn,zn,.092,.43,.28,angle);
      glow(c,front+.655,yn,zn,4.8,4.8,1.16);
    }
  }
  if(sleeve){
    bulk(x-SLEEVE_HALF);ring(x-SLEEVE_HALF,rim,ice,.193);
    if(active){
      for(let j=0;j<16;j++){
        const angle=j*TAU/16;
        const yn=y+Math.cos(angle)*(rim+.26),zn=z+Math.sin(angle)*(rim+.26);
        add('block',steel,x,yn,zn,10,.23,rim*.23,angle);
        add('light',ice,x,yn-Math.cos(angle)*.16,zn-Math.sin(angle)*.16,9.76,.1,.104,angle);
      }
      ring(x+4.76-t*6%9.52,rim,white,.119);
    }
  }else if(g.type==='rotor'){
    const dy=rim*Math.sin(a.angle),dz=rim*Math.cos(a.angle);
    strut(black,[x,y+dy,z+dz],[x,y-dy,z-dz],.816,'block');
    strut(red,[x+.421,y+dy,z+dz],[x+.421,y-dy,z-dz],.43,'light');
    add('rod',black,x+.24,y,z,1.55,.87,1.55,0,0,half);
    add('light',red,x+.739,y,z,.21,.66,.66);
    glow(red,x+.93,y,z,6,6,.79);
  }else if(g.type==='iris'){
    // Blades extend radially inward. An illuminated edge tracks the
    // exact usable aperture plus the drone's 1.1 m allowance.
    const inside=a.shut?0:a.radius+DRONE_SPAN;
    const r=(inside+rim)*.5;
    for(let j=0;j<20;j++){
      const angle=TAU*j/20+t*.35;
      const yn=y+r*Math.cos(angle),zn=z+r*Math.sin(angle);
      add('block',j%2?steel:black,x+.07,yn,zn,.46,Math.max(.001,rim-inside),1.64,angle);
    }
    if(inside)ring(x+.4,inside,amber,.23);
    else for(const s of [-1,1])strut(red,[x+.4,y+2.15,z+s*2.15],[x+.4,y-2.15,z-s*2.15],.41,'light');
  }else if(g.type==='shuttle'||g.type==='piston'){
    const vertical=g.type==='piston',v=vertical?1:0;
    for(const side of [-1,1]){
      const yn=g.point.y+side*(rim+.58)*(1-v),zn=g.point.z+side*(rim+.58)*v;
      add('block',black,x,yn,zn,.58,v?13:.48,v?.48:13);
      add('light',amber,x+.308,yn,zn,.12,v?12.7:.174,v?.174:12.7);
      add('block',steel,x,vertical?y:yn,vertical?zn:z,.83,1.34,1.34);
    }
  }
  if(g.wind&&active){
    for(let j=0;j<16;j++){
      add('light',white,x+9+j*1.49,y-6+((j*17)%13),z-8+((t*7+j*5.84)%16),.048,.05,1.7);
    }
  }
}

// Lyra faces the instrument from a small illuminated music desk. Mark
// progress, keeping the actual sequence hidden during the player's turn.
function stage(kit:Kit,a:Attempt){
  const {add}=kit;
  const {x,z}=ECHO.start,n=a.melody.length;
  add('block',steel,x,.35,z-5.72,3.08,.69,.56);
  add('light',a.listen?0xb389e0:green,x,.38,z-5.425,2.94,.059,.045);
  for(let j=0;j<n;j++){
    const ink=j<a.phraseStep?a.listen?white:green:0x4b5870;
    add('light',ink,x+(j-.5*(n-1))*.459,.704,z-5.72,.333,.045,.335);
  }
}

function pierLights(kit:Kit,a:Attempt){
  const {add,glow,strut}=kit;
  function hoop(z:number,r:number,c:number){
    add('ring',black,GAP.x,GAP.y,z,r/.46,r/.46,9);
    add('ring',steel,GAP.x,GAP.y,z+.052,r/.48,r/.48,12);
    for(let i=0;i<32;i++){
      const angle=i*TAU/32;
      const x=GAP.x+r*Math.sin(angle),y=GAP.y+r*Math.cos(angle);
      add('light',i%4?c:white,x,y,z+.317,r*.181,.179,.132,0,0,-angle);
      if(i%8===0)glow(c,x,y,z+.412,3.4,3.4,.95);
    }
  }
  if(!a.index)hoop(STUNT.gates[0].point.z,opening(STUNT.gates[0],0,false).radius+DRONE_SPAN,ice);
  const ready=a.launchDelay===0,ink=a.index?ready?green:red:0xff63ad;
  const radius=THROAT+DRONE_SPAN;
  for(const s of [-1,1]){
    hoop(WHEEL.z+s*RIM_DEPTH,radius,s>0?ink:0xff63ad);
    if(!a.index)continue;
    const x=GAP.x+4.4*s,y=GAP.y,z=WHEEL.z+RIM_DEPTH;
    add('block',black,x,y,z,1.81,2.57,.32);
    // A play arrow and a pause symbol make the cue readable without colour.
    for(const sign of [-1,1]){
      if(ready)strut(green,[x-.37,y+sign*.58,z+.23],[x+.37,y,z+.23],.246,'light');
      else add('light',red,x+sign*.28,y,z+.23,.23,1.21,.17);
    }
  }
}

export function createCircuitScene(parent:Object3D){
  const host=cluster(parent,'Four Star Circuit · marshals',{block:25,rod:32,light:48,shadow:4,glow:8,round:76,ring:12,ball:18},true);
  const race=cluster(parent,'Four Star Circuit · course',{block:178,rod:30,light:349,ring:16,glow:54},true);
  for(const m of race.batches.values()){m.castShadow=false;m.receiveShadow=false;}
  const record=createPavilionStage(parent);
  return (p:Point,t:number,book:CircuitBook,a?:Attempt,reduced=false)=>{
    record(p,t,a,reduced);
    host.clear();
    if(!a)for(let i=0;i<HOST_POINTS.length;i++)meet(host,i,p,reduced?1:t,book.won(i));
    if(a?.playing&&a.leg.kind==='echo')meet(host,1,p,reduced?1:t,false,a);
    host.flush();
    race.clear();
    if(a?.state==='won'&&a.id===3&&a.leg.kind==='fly'){
      flightGate(race,a.leg.gates.at(-1)!,t,a.expert,true,true);
    }else if(a?.playing){
      const leg=a.leg;
      if(a.bonus)pierLights(race,a);
      else if(leg.kind==='echo')stage(race,a);
      else if(leg.kind==='drive')rally(race,a,leg);
      else for(let i=a.index;i<Math.min(a.index+3,leg.gates.length);i++)
        flightGate(race,leg.gates[i],a.clock,a.expert,i===a.index);
    }
    race.flush();
  };
}
