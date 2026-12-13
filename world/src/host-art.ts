import {DISTRICTS} from './streets.ts';
export const paintHex=(n:number)=>'#'+n.toString(16).padStart(6,'0');

/** Hand-drawn pit credentials. The visors, chest LEDs, headphones,
 * flight goggles and hard hat match the four in-world robots. */
export function portrait(id:number){
  const c=document.createElement('canvas');
  c.width=c.height=288;c.setAttribute('aria-hidden','true');
  const g=c.getContext('2d')!;
  g.scale(3,3);
  const ink=paintHex(DISTRICTS[id].ink),black='#091627',shadow='#476171',white='#fff6de';
  const box=(color:string,x:number,y:number,w:number,h:number,r=0)=>{
    g.fillStyle=color;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
  };
  const oval=(color:string,x:number,y:number,w:number,h:number)=>{
    g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fill();
  };
  const path=(color:string,line:string)=>{
    g.fillStyle=color;g.fill(new Path2D(line));
  };
  const right=id===1||id===3;
  if(right){g.translate(96,0);g.scale(-1,1);}
  oval(ink,49,53,42,42);
  g.globalAlpha=.48;
  for(let i=0;i<4;i++)box(black,3,58+i*7,91,2+i);
  g.globalAlpha=1;
  for(const [x,y,s] of [[13,18,1.02],[86,29,.68],[80,8,.55]]){
    g.save();g.translate(x,y);g.scale(s,s);
    path(white,'M0 -7 L1 -2 L6 -3 L2 0 L6 3 L1 2 L0 7 L-1 2 L-6 3 L-2 0 L-6 -3 L-1 -2 Z');g.restore();
  }
  g.save();g.clip(new Path2D('M 3 8 H 93 V 53 A 44 44 0 0 1 5 53 Z'));
  box(black,30,59,32,19,4);box(shadow,38,65,17,9);
  path(black,'M4 98 Q4 75 26 72 L54 70 Q81 72 89 97Z');
  path(ink,'M8 98 Q8 76 25 76 L51 74 Q78 74 84 97Z');
  path(shadow,'M7 96 Q8 76 28 76 L44 96Z');
  path(white,'M57 74 L63 74 L55 98 L49 98Z');
  box(black,33,79,32,13,4);
  for(let j=0;j<5;j++)box(j%2===0?ink:white,37+5*j,82+(j%2)*2,3,7-(j%2)*3,1);
  g.translate(48,47);g.rotate([-.105,.13,-.057,.063][id]);g.translate(-48,-47);
  box(black,13,12,66,58,21);
  box('#849ca6',16,15,60,52,17);box(white,21,15,55,50,17);
  box(black,26,28,53,30,11);box('#1a3043',30,30,43,22,9);
  path('#435b65','M34 32 H52 L30 44 Q27 37 34 32');
  box(black,12,34,12,21,6);box(shadow,14,36,8,17,4);
  for(const x of [42,64]){
    if(id===2){oval(ink,x,43,11,11);oval(black,x,43,8.9,8.9);}
    box(ink,x-2.7,37,5.4,12,2.6);box(white,x-1.63,37.4,3,7.2,1.5);
  }
  for(let j=0;j<3;j++)box(black,37+4*j,60,2,3,1);
  if(id===0){
    path(black,'M14 30 Q13 9 43 8 Q74 8 77 26 L21 31Z');
    path('#b9462c','M17 27 Q20 10 42 11 Q66 10 74 23Z');
    path(ink,'M21 24 Q26 10 49 12 Q59 14 68 20Z');
    path(white,'M34 26 L45 10 L49 10 L42 25Z M45 25 L55 11 L58 12 L51 25Z');
    box(black,21,23,62,7,3);box(ink,24,24,56,3,1);
  }else if(id===1){
    g.strokeStyle=black;g.lineWidth=7;g.beginPath();g.ellipse(45,38,34,31,0,Math.PI,TAU);g.stroke();
    g.strokeStyle=ink;g.lineWidth=3;g.stroke();
    box(black,6,29,19,31,8);box(ink,8,32,14,25,7);box(black,12,37,6,15,3);
    box(black,77,34,7,23,5);box(ink,79,36,3,18,3);
  }else if(id===2){
    box(black,23,4,3,17);oval(ink,24,6,4,4);
    box(black,9,30,17,27,6);box(ink,12,33,11,19,4);
    path(ink,'M17 26 L45 18 L53 21 L45 23 L47 26 L31 23Z');
  }else{
    path(black,'M9 29 Q12 6 44 5 Q73 6 78 26 L87 28 L87 33 L10 33Z');
    path(ink,'M13 27 Q16 7 46 8 Q67 8 75 27 L83 27 L83 30 L13 30Z');
    box(black,43,4,10,20,3);box(ink,45,5,6,17,2);box(white,49,12,2,10,1);
    box(black,18,23,58,2,1);
  }
  g.restore();
  return c;
}
const TAU=2*Math.PI;
