import * as THREE from 'three';
import {cluster,TAU} from './scenery.ts';

/** River-facing architectural details on the floating 2047 exhibit. */
export function createSpaceport(island:THREE.Group){
  const deck=cluster(island,'Launch Harbor · striped quay and signal gallery',
    {block:728,rod:124,ring:16,light:139,glow:53});
  const {add,strut,glow}=deck;
  const steel=0x40535b,black=0x162333,red=0xaa3c27,white=0xced4c6,
        caution=0xe6a332,brass=0x9c6432,amber=0xffb655,ice=0x93e9ff;
  // Stripe the concrete expansion joints and cap its perimeter with a steel
  // fender, mooring buffers, warm deck lights and a slim rail.
  for(let n=1;n<9;n++)add('block',steel,-18.5+5*n,.902,0,.057,.023,35);
  for(let n=1;n<7;n++)add('block',steel,4,.904,-17.5+5*n,45,.026,.055);
  const node=new THREE.Object3D();
  for(let side=0;side<4;side++){
    const a=TAU*side/4,along=side%2?35:45,across=side%2?22.5:17.5;
    node.position.set(4+across*Math.sin(a),0,across*Math.cos(a));
    node.rotation.y=a;node.updateMatrix();const m=node.matrix;
    add('block',steel,0,.38,0,along,1.32,.37,0,0,0,m);
    add('block',black,0,-.69,0,along,1.24,.35,0,0,0,m);
    add('block',caution,0,1.014,-.14,along,.055,.58,0,0,0,m);
    add('block',white,0,2.19,-.24,along,.073,.09,0,0,0,m);
    add('block',steel,0,1.68,-.24,along,.081,.058,0,0,0,m);
    const count=along/2.5;
    for(let i=0;i<count;i++){
      const u=-along/2+i*2.5;
      add('block',steel,u,1.61,-.24,.085,1.2,.089,0,0,0,m);
      add('block',black,u+1.07,.41,.195,.71,1.32,.08,0,0,.41,m);
      if(i%2===0){
        add('rod',black,u+.56,.05,.32,.92,2.56,.92,0,0,0,m);
        add('rod',red,u+.56,.96,.32,.95,.33,.95,0,0,0,m);
        add('light',ice,u+.56,1.33,.32,.26,.22,.26,0,0,0,m,2.8);
        glow(ice,u+.56,1.63,.32,3,3,1.73,m);
      }
    }
  }
  // Raised circular stage under the booster. Break up the old solid puck
  // with open radial bays and an inset illuminated rim.
  for(const [r,y,color] of [[15.43,2.52,black],[14.02,3.43,brass],[11.47,3.49,white],[9.6,7.65,steel],[9.81,7.3,caution]]){
    add('ring',color,0,y,8,r,r,4.21,Math.PI/2);
  }
  for(let n=0;n<12;n++){
    const a=TAU*n/12,x=Math.sin(a),z=Math.cos(a);
    add('block',steel,x*7.28,2.17,8+z*7.28,1.03,2.44,1.21,-.35,a);
    strut(steel,[x*6.3,3.14,8+z*6.3],[x*4.13,7.71,8+z*4.13],.74,'block');
    add('block',black,x*4.12,7.37,8+z*4.12,2.3,.83,1.33,0,a);
    add('block',caution,x*4.22,7.89,8+z*4.22,2.29,.27,1.14,0,a);
    add('light',amber,x*5.94,3.79,8+z*5.94,1.45,.092,.27,0,a,0,undefined,1.62);
  }
  // The visitor gallery on the east side overlooks the return. Recessed
  // night glazing, an accessible skybridge, ducts and service lifts.
  for(const [x,z,w,d,y] of [[18.6,-8.62,11.3,13.1,4.8],[19.4,7.25,8.57,11,3.2]]){
    add('block',white,x,.95+y/2,z,w,y,d);
    add('block',steel,x,y+1.05,z,w+.47,.59,d+.54);
    add('block',black,x-.44,y+2.3,z,w-1.45,2.05,d-1.19);
    add('block',white,x-.44,y+3.41,z,w-.31,.29,d-.42);
    add('block',steel,x,y+3.81,z,w*.56,.64,d*.61);
    for(let i=-3;i<=3;i++){
      add('light',i%3===0?ice:amber,x-w*.5+.249,y+2.38,z+i*d*.117,.21,1.54,d*.094);
      add('block',steel,x-w*.5,y*.5+.86,z+i*d*.125,.46,y*.89,.43);
      add('block',white,x,y+4.27,z+i*d*.074,w*.5,.23,.39);
    }
  }
  for(let i=0;i<3;i++){
    const x=9+i*1.3;
    add('rod',i===0?red:white,x,3.1,-12.53,1.15,4.8,1.15);
    add('rod',black,x,5.5,-12.53,1.24,.3,1.24);
    for(let k=1;k<4;k++)add('rod',steel,x,k+1.42,-12.53,1.19,.09,1.19);
  }
  for(let n=0;n<4;n++){
    const x=-13.67+3*(n%2),z=-7.3-5.32*Math.floor(n/2);
    add('block',n%3?0x2a5a6a:red,x,2.39,z,2.83,2.94,4.83);
    for(let j=-4;j<=4;j++)add('block',steel,x,2.46,z+j*.5,2.96,2.62,.067);
    add('block',white,x,3.91,z,2.94,.122,4.92);
  }
  for(const s of [-1,1]){
    add('light',ice,s*3.91,28,-7.46,.23,53,.18,0,0,0,undefined,2.23);
    add('light',0xff6246,s*3.84,62,-7.55,.37,.36,.37,0,0,0,undefined,3.2);
    glow(0xff4e34,s*3.84,62,-7.55,7,7,6.4);
    for(let i=0;i<9;i++)add('light',amber,s*3.88,3+i*6,-4,.056,.24,6.71,0,0,0,undefined,1.87);
  }
  deck.flush();
  deck.batches.forEach(m=>m.castShadow=false);
  return deck.group;
}
