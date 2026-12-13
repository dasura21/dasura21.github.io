import * as THREE from 'three';
import {cluster,TAU} from './scenery.ts';
import type {Airspace} from './airspace.ts';
import type {Obstacle} from './boulevards.ts';
import {WHEEL,SECTOR} from './pier-stunt.ts';
import {DISTRICTS} from './streets.ts';
import {createWayfindingSign} from './signage.ts';

const slate=0x253440,bronze=0xb17547,white=0xfff1d2,aluminum=0x97a7ae,wood=0x92603e;
export function createFestivalSites(scene:THREE.Object3D,solid:Obstacle,air:Airspace){
  const sets=DISTRICTS.map(({x,z,name,ink,sub},index)=>{
    const kit=cluster(scene,name,{block:index===3?560:360,rod:210,light:390,glow:86,ring:18,shadow:45,ball:24});
    const {add,strut,glow,shadow}=kit;
    const s=index===1||index===2?-1:1;
    // The north entrances look south. The two south entrances look north.
    const entry=z-19.5*s;
    const board=createWayfindingSign(name.toUpperCase(),sub.toUpperCase()+'     /     D A S U R A    4 7',11,ink);
    board.position.set(x,5.81,entry-.215*s);board.rotation.y=s===1?Math.PI:0;kit.group.add(board);
    for(const d of [-1,1]){
      const xx=x+5.91*d;
      add('block',slate,xx,3.58,entry,.39,7.2,.51);
      add('block',aluminum,xx,.55,entry,.58,1.1,.68);
      add('light',ink,xx,3.42,entry-.264*s,.16,4.56,.04);
      add('block',slate,xx,5.8,entry,1.6,.33,.18);
      solid([xx,3.55,entry],[.39,7.1,.51]);
      for(let i=0;i<14;i++){
        const zz=entry+(i-2)*s*2;
        add('block',slate,x+d*4,.001,zz,.294,.039,1.944);
        add('light',ink,x+d*4,.023,zz,.062,.012,1.49);
      }
      for(let i=0;i<3;i++){
        const cx=x+d*15,cz=entry+s*(1+i*7);
        add('block',slate,cx,.328,cz,5.34,.68,1.49);
        for(let n=-3;n<=3;n++)add('block',wood,cx,.7,cz+n*.191,5.39,.085,.172);
        add('light',ink,cx,.585,cz-.747*s,5.1,.059,.038);
        solid([cx,.36,cz],[5.36,.74,1.5]);
        shadow(cx,cz,10.6,4.3,.68,-.011);
      }
    }
    solid([x,5.81,entry],[11,2.24,.46]);
    shadow(x,entry,17,5,.44,-.012);
    if(index===0){
      // A brick service hall with five glazed roller doors and sawtooth lights.
      const back=z+15;
      add('block',0x793e30,x,4.9,back,73,9.84,23);
      solid([x,4.92,back],[73,9.84,23]);
      for(let i=-2;i<=2;i++){
        const xx=x+i*13;
        add('block',slate,xx,3.9,z+3.31,12,7.92,.42);
        add('block',aluminum,xx,.52,z+3.07,11.44,1.05,.15);
        for(let j=0;j<6;j++){
          add('block',j<3?0x20424f:0x4a6c78,xx,1.62+j*1.09,z+3.067,11.47,1,.11);
          add('block',0x70a0ad,xx,1.51+j*1.09,z+2.993,11.4,.07,.082);
        }
        for(let j=-2;j<=2;j++)add('block',slate,xx+j*1.99,4.11,z+2.977,.117,6.04,.17);
        add('block',slate,xx,8.26,z+2.4,12.9,.28,2.51);
        add('light',white,xx,8.07,z+1.73,9.1,.09,.33);
        add('light',ink,xx,8.249,z+1.113,12.76,.082,.085);
        glow(ink,xx,8.3,z+1,9,1.97,.74);
        add('block',aluminum,xx,11.2,back,13.51,.23,23.9,0,0,.31);
        add('block',slate,xx+5.91,11.57,back,.24,3.24,23.1);
        add('light',0xffbe64,xx+6.07,11.7,back,.08,2.18,22.2);
        shadow(xx,z+3,24,5.7,.69,-.014);
      }
      for(const side of [-1,1]){
        const xx=x+side*37;
        for(const shift of [-3,3]){
          add('rod',0x953f2b,xx,16.2,back+shift,3.43,32.4,3.43);
          for(const y of [2,10,19,29,31])add('rod',slate,xx,y,back+shift,3.61,.47,3.61);
          add('light',ink,xx,32.44,back+shift,3.42,.19,3.42);
        }
        solid([xx,16.2,back],[3.43,32.4,9.42]);
        for(let k=0;k<14;k++)for(let j=0;j<3;j++){
          add('block',(k+j)%2?slate:white,x+side*(22+1.14*k),.003,z-14+j*1.14,1.13,.042,1.13);
        }
      }
    }else if(index===1){
      // Curved zinc ribs and a row of illuminated organ pipes.
      for(let n=0;n<6;n++){
        const r=14+n*2.6,zz=z-14-n*2;
        for(let j=0;j<16;j++){
          const a=j*Math.PI/16,b=a+Math.PI/16;
          const from:[number,number,number]=[x+r*Math.cos(a),r*Math.sin(a),zz];
          const to:[number,number,number]=[x+r*Math.cos(b),r*Math.sin(b),zz];
          strut(n%2?slate:aluminum,from,to,.93,'block');
          strut(ink,[from[0],from[1],zz+.536],[to[0],to[1],zz+.536],.22,'light');
        }
        for(const d of [-1,1])solid([x+d*r,2,zz],[1.2,4,1.24]);
      }
      for(let j=-20;j<=20;j++){
        const h=6+16*(.5+.5*Math.cos(j*.45))*(1-Math.abs(j)/25);
        add('rod',j%2?bronze:0xc9aa87,x+j*1.09,h/2,z-29,.98,h,.98);
        add('light',ink,x+j*1.09,h+.2,z-29,.72,.48,.72);
        add('light',ink,x+j*1.09,3,z-28.42,.133,5,.21);
      }
      solid([x,3,z-29],[45,6,1.12]);
      for(let n=0;n<3;n++){
        add('ring',n===1?ink:slate,x,.008,z,20+n*.75,20+n*.75,.61,-Math.PI/2);
      }
    }else if(index===2){
      const {z:hubZ,y:height,radius}=WHEEL;
      for(const d of [-1,1])for(const end of [-1,1]){
        const xx=x+d*18,zz=hubZ+end*7;
        // Airspace indexes individual instance bounds. A single diagonal
        // member would wall off the whole span between the feet and axle.
        for(let i=0;i<16;i++){
          const point=(k:number,strip=false):[number,number,number]=>[
            xx+(x-xx)*k/16,height*k/16,zz-end*3.8*k/16+(strip?.79*end:0)
          ];
          strut(white,point(i),point(i+1),1.27);
          strut(ink,point(i,true),point(i+1,true),.17,'light');
        }
        add('block',slate,xx,1,zz,3.93,2.07,3.84);
        solid([xx,1.9,zz],[3.91,3.8,3.82]);
      }
      add('rod',slate,x,height,hubZ,4.12,9,4.12,Math.PI/2);
      for(const side of [-1,1]){
        const zz=hubZ+side*4.5;
        add('rod',aluminum,x,height,zz,4.36,.31,4.36,Math.PI/2);
        add('rod',slate,x,height,zz+side*.15,3.89,.32,3.89,Math.PI/2);
        for(let i=0;i<6;i++){
          const a=i*TAU/6;
          add('light',ink,x+.71*Math.sin(a),height+.71*Math.cos(a),zz+side*.37,.48,1.72,.108,0,0,-a);
        }
        glow(ink,x,height,zz+side*.69,6.6,6.6,.7);
      }
      // Rotor collision follows the actual annulus instead of blocking the sky below.
      for(let i=0;i<32;i++){
        const a=TAU*(i+.5)/32;
        const px=x+radius*Math.cos(a),py=height+radius*Math.sin(a);
        solid([px,py,hubZ],[5.98,5.99,6.2],false);
        air.fixed.box(px,py,hubZ,5.98,5.99,6.2);
      }
      for(let i=-2;i<=2;i++){
        add('rod',slate,x+i*5,1.8,z-20,.168,3.62,.168);
        add('light',ink,x+i*5,3.71,z-20,.49,.25,.49);
        solid([x+i*5,1.81,z-20],[.18,3.62,.18],false);
      }
    }else{
      for(const side of [-1,1])for(let j=0;j<4;j++){
        const xx=x+side*(28+j%2*15),zz=z+(Math.floor(j/2)-.5)*38;
        add('rod',aluminum,xx,4.5,zz,.82,9,.82);
        solid([xx,4.5,zz],[.83,9,.83]);
        const tilt=.3*side;
        for(let c=-2;c<=2;c++){
          add('block',0x1c3554,xx+c*2.36,9+Math.sin(tilt)*c*2.46,zz,2.4,.32,10,0,0,tilt);
          for(let t=-4;t<=4;t++)add('block',0x406882,xx+c*2.36,9.155+Math.sin(tilt)*c*2.46,zz+t*1.06,2.32,.04,.045,0,0,tilt);
        }
        add('light',ink,xx,9,zz-5.05,12.32,.21,.1,0,0,tilt);
        shadow(xx,zz,24,19,.72,-.01);
      }
      for(const dx of [-32,0,32]){
        const h=dx?33:41;
        add('rod',white,x+dx,h*.5,z+27,1.12,h,1.12);
        add('ball',slate,x+dx,h,z+27,2.5,2.5,4.3);
        add('light',ink,x+dx,h+1.4,z+27,.36,.41,.36);
        solid([x+dx,h*.5,z+27],[1.17,h,1.17]);
      }
    }
    kit.flush();
    return kit;
  });
  const wheel=cluster(scene,'Pier 47 · observation wheel',{ring:2,rod:92,block:183,light:130,glow:20},true);
  const fans=cluster(scene,'Burnham Field · wind garden',{rod:12,block:18,light:12},true);
  return function update(view:THREE.Vector3,time:number,storm:number,low:boolean,reduced:boolean){
    for(const [i,site] of DISTRICTS.entries()){
      sets[i].group.visible=Math.hypot(view.x-site.x,view.z-site.z)<(low?275:410);
    }
    const t=reduced?0:time;
    air.rotors.clear();
    // Only rasterise the moving pieces near a flight path or camera boom.
    // A single box around the swept circle would close all the gaps.
    function blade(x:number,y:number,z:number,a:number,r:number,w:number){
      if(Math.abs(view.z-z)>13||Math.hypot(view.x-x,view.y-y)>r+13)return;
      const dx=Math.sin(a),dy=Math.cos(a);
      for(let k=1;k<r;k+=2){
        const px=x+dx*k,py=y+dy*k;
        if(Math.hypot(view.x-px,view.y-py)>12)continue;
        air.rotors.box(px,py,z,w+Math.abs(dx)*2,w+Math.abs(dy)*2,w);
      }
    }
    wheel.group.visible=sets[2].group.visible;
    if(wheel.group.visible){
      const {x,z:zz,y:cy,radius}=WHEEL;
      wheel.clear();
      for(const s of [-1,1]){
        wheel.add('ring',0x445763,x,cy,zz+s*1.74,radius/.48,radius/.48,9);
      }
      for(let j=0;j<WHEEL.spokes;j++){
        const a=SECTOR*j+t*WHEEL.rate;
        const dx=Math.sin(a),dy=Math.cos(a),px=x+radius*dx,y=cy+radius*dy;
        const tint=j%2?0xff924a:0x58e6ef;
        for(const s of [-1,1]){
          blade(x,cy,zz+s*2,a,radius,.12);
          wheel.strut(white,[x,cy,zz+s*2.3],[px,y,zz+s*1.74],.123);
          wheel.strut(tint,[x+2*dx,cy+2*dy,zz+s*2.41],[px,y,zz+s*1.95],.057,'light');
          wheel.strut(0x53e5fa,[px,y,zz+s*2.04],[x+radius*Math.sin(a+SECTOR),cy+radius*Math.cos(a+SECTOR),zz+s*2.04],.114,'light');
        }
        // Suspended cabins stay upright as the pivots circle the axle.
        // Keep the occupied faces below the rim, inside the annular collider.
        wheel.add('rod',slate,px,y,zz,.29,4.8,.29,Math.PI/2);
        wheel.add('block',0x152a3d,px,y-1.56,zz,2.4,2.36,3.06);
        for(const h of [-.44,-2.66])wheel.add('block',white,px,y+h,zz,2.62,.24,3.22);
        for(const s of [-1,1]){
          wheel.add('block',aluminum,px+1.135*s,y-1.58,zz,.165,2.24,3.19);
          wheel.add('block',0x365864,px,y-1.43,zz+s*1.54,2.09,1.2,.05);
          wheel.add('block',slate,px,y-1.47,zz+s*1.591,.115,1.83,.13);
          wheel.add('light',tint,px,y-2.27,zz+s*1.555,2.39,.225,.135);
        }
        wheel.glow(tint,px,y-2.25,zz+1.92,4.8,3.8,storm*.95);
      }
      wheel.flush();
    }
    fans.group.visible=sets[3].group.visible;
    if(fans.group.visible){
      const {x,z}=DISTRICTS[3];fans.clear();
      for(const dx of [-32,0,32]){
        const h=dx?33:41,zz=z+24.8;
        for(let j=0;j<3;j++){
          const a=j*TAU/3+t*.67+dx;
          const px=x+dx+13*Math.sin(a),py=h+13*Math.cos(a);
          blade(x+dx,h,zz,a,14.4,.76);
          fans.strut(white,[x+dx,h,zz],[px,py,zz],.76,'block');
          fans.strut(0xff714f,[px,py,zz],[px+1.4*Math.sin(a),py+1.4*Math.cos(a),zz],.71,'light');
        }
      }
      fans.flush();
    }
  };
}
