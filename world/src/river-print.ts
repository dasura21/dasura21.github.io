import type {RiverPassport} from './passport.ts';
import {STATION_IDS} from './discovery.ts';

// An 8:5 two-ink travel print. Draw on opening the passport, never per frame.
// Coordinates are in half-size points so the exported lettering stays sharp.
const seals:Record<string,[string,string]>={
  drone:['#16679a','M-8 -3L-18 -11M8 -3L18 -11M-8 4L-18 10M8 4L18 10M-24 -11H-12M12 -11H24M-24 10H-12M12 10H24M-10 -5H10V4L5 9H-5L-10 4ZM-3 2A3 3 0 1 0 3 2A3 3 0 1 0 -3 2'],
  vision:['#147568','M-22 13V-9H-10V13M-8 13V-14H8V13M0 -22V-14M-5 -18H5M10 13V-5H20V13M-26 13H26M-2 -7H2M-2 -1H2M-2 5H2'],
  transit:['#bb4334','M-24 6V-11H6V6H-7M-23 6H-18M6 -7H16L24 3V6H20M7 6H10M11 -6V0H21M-17 7A4 4 0 1 0 -9 7A4 4 0 1 0 -17 7M11 7A4 4 0 1 0 19 7A4 4 0 1 0 11 7'],
  research:['#843a77','M-21 14H7V10H-21ZM-16 10L-21 -6L-13 -10L-3 10M-17 -5L1 -18L6 -12L-9 0M6 -13L20 -4L17 0L0 -8M13 4V-1H24V4M-18 -8A3 3 0 1 0 -12 -8A3 3 0 1 0 -18 -8']
};

export function drawRiverPrint(canvas:HTMLCanvasElement,book:RiverPassport,night:boolean){
  const g=canvas.getContext('2d');
  if(!g)return;
  canvas.width=1640;canvas.height=1024;g.scale(2,2);
  const paper='#f7eed8',blue=night?'#16162f':'#0b3045',red=night?'#ff809c':'#af3d36';
  const glint=night?'#55f7ea':'#ffe3a2',sun=night?'#ff919d':'#ffdf8a';
  const shore=night?'#353674':'#376276',lit=night?'#846391':'#cd6c53';
  const rect=(x:number,y:number,w:number,h:number,color:string|CanvasGradient)=>{
    g.fillStyle=color;g.fillRect(x,y,w,h);
  };
  const disk=(x:number,y:number,r:number,color:string)=>{
    g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill();
  };
  const line=(color:string,width:number,...xy:number[])=>{
    g.strokeStyle=color;g.lineWidth=width;g.beginPath();
    for(let i=0;i<xy.length;i+=2)g.lineTo(xy[i],xy[i+1]);
    g.stroke();
  };
  const shape=(color:string,...xy:number[])=>{
    g.fillStyle=color;g.beginPath();
    for(let i=0;i<xy.length;i+=2)g.lineTo(xy[i],xy[i+1]);
    g.fill();
  };
  const star=(x:number,y:number,r:number,color:string)=>{
    g.save();g.translate(x,y);g.beginPath();
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6,size=j%2?r*.36:r;g.lineTo(Math.sin(a)*size,Math.cos(a)*size);
    }
    g.fillStyle=color;g.fill();g.restore();
  };
  let seed=2047;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const gradient=(y:number,end:number,colors:string[])=>{
    const fade=g.createLinearGradient(0,y,0,end);
    colors.forEach((color,i)=>fade.addColorStop(i/(colors.length-1),color));return fade;
  };
  rect(0,0,820,512,paper);
  g.save();g.beginPath();g.rect(12,12,796,350);g.clip();
  rect(12,12,796,290,gradient(12,300,night?['#131831','#323878','#a553a0','#fd836c']:['#205578','#6aa0ad','#ffb76e','#fa764a']));
  if(night)for(let i=0;i<66;i++)disk(15+rand()*790,16+rand()*165,.24+rand()*.6,paper);
  disk(464,185,83,sun);
  if(night)for(let i=0;i<13;i++)rect(378,173+i*7.8,171,1+i*.25,'#934b88');
  for(let i=0;i<26;i++)rect(800*rand(),135+115*rand(),20+rand()*130,.5+rand()*3,night?'#ffadd52b':'#fff6c940');
  for(let i=0;i<3;i++){
    const tone=night?['#9b5888','#5c4783',shore][i]:['#b18170','#826377',shore][i];
    let x=6;
    while(x<812){
      const w=9+rand()*31,top=174+i*26+rand()*45-Math.abs(x-420)*.082;
      rect(x,top,w,300-top,tone);rect(x+w*.33,top-6,w*.47,9,tone);
      if(rand()>.72)line(tone,1,x+w*.43,top,x+w*.43,top-38);
      if(i>0)for(let y=top+5;y<265;y+=5)rect(x+2,y,w*.68,1,rand()>.63?glint+'88':blue+'48');
      x+=w+rand()*6;
    }
  }
  // Bundled tubes, twin antennae and the stepped roof of Willis Tower.
  for(const [x,y,w] of [[682,128,89],[695,82,62],[708,51,33],[745,165,38]]){
    rect(x,y,w,295-y,blue);rect(x,y,4,295-y,lit);
    for(let row=y+5;row<260;row+=6)rect(x+6,row,w-8,1.2,rand()>.9?glint:shore);
    for(let col=x+9;col<x+w-1;col+=8)rect(col,y,1,275-y,blue);
  }
  for(const x of [713,736]){rect(x,22,1.6,30,blue);rect(x-1,37,3.5,18,blue);disk(x+.8,21,1.3,red);}
  // Wrigley's clock and white terra-cotta setbacks.
  g.save();g.translate(597,0);
  for(const [y,w] of [[203,92],[182,70],[118,50],[100,32],[87,19]]){
    rect(-w/2,y,w,277-y,blue);rect(-w/2,y,w*.72,277-y,paper);
    for(let i=3;i<w*.7;i+=5)rect(i-w/2,y+6,2,270-y,shore);
    rect(-w/2-2,y-3,w+4,3,lit);rect(-w/2-3,y-5,w+6,2,paper);
  }
  shape(paper,-10,82,0,54,10,82);line(paper,1.4,0,38,0,63);disk(0,46,2,paper);
  rect(-24,121,34,39,paper);disk(-7,139,14,blue);disk(-7,139,11,glint);disk(-7,139,10,shore);
  line(paper,1.9,-13,136,-7,139,-3,132);
  for(const y of [159,177,202,215,237])rect(-25,y,50,2,paper);
  g.restore();
  // The scalloped, radiating balconies of Marina City.
  for(const [x,top,r] of [[107,166,28],[186,143,31]]){
    rect(x-r*.71,top-7,r*1.42,10,blue);rect(x-r,top,r*2,285-top,blue);
    for(let row=top;row<278;row+=6.5){
      for(let i=0;i<7;i++){
        const left=x-r+2*r*i/7;
        rect(left+1,row,2*r/7-2,4.6,i<4?shore:lit);
        g.fillStyle=i<3?shore:paper;g.beginPath();g.ellipse(left+r/7,row+4.7,r/6,1.45,0,0,2*Math.PI);g.fill();
      }
    }
  }
  rect(12,287,796,78,gradient(287,365,night?['#683d84','#142a50','#101932']:['#436f81','#13506a',blue]));
  for(let i=0;i<385;i++){
    const x=rand()*812,y=287+rand()*76,r=Math.abs(465-x);
    rect(x,y,rand()*31+2,.6+rand()*1.7,r<48+rand()*34?sun:rand()<.19?glint:shore);
  }
  // Riveted double-leaf truss and a steel blue train under glass.
  rect(12,277,796,13,blue);
  for(const x of [27,254,628,781]){
    rect(x-10,255,20,48,blue);rect(x-15,278,30,6,shore);rect(x-14,295,28,9,blue);rect(x-7,251,14,6,glint);
  }
  for(const [x,w] of [[0,254],[254,374],[628,196]]){
    for(let i=0;i<10;i++){
      const a=x+i*w/10,b=a+w/10,h=258-Math.sin(Math.PI*i/10)*15,k=258-Math.sin(Math.PI*(i+1)/10)*15;
      line(blue,3.8,a,h,b,k,b,279,a,h,a,279,b,k);line(red,1.7,a,h-1,b,k-1);
    }
  }
  rect(12,278,796,1.5,sun);
  for(let i=0;i<7;i++)rect(320+i*38,271,2,4,glint);
  for(const x of [21,235])rect(x,160+x*.32,8,159-x*.32,blue);
  shape(blue,0,133,354,256,354,262,0,159);
  shape(shore,0,113,354,251,354,256,0,148);
  for(let i=0;i<10;i++){
    const x=i*32;shape(paper,x,120+x*.369,x+29,130.6+x*.369,x+29,155.6+x*.296,x,147+x*.296);
    shape(blue,x,125+x*.354,x+26,134.2+x*.354,x+26,144.2+x*.316,x,136+x*.316);
    line(glint,2,x,144+x*.3,x+28,152.4+x*.3);
  }
  line(glint,2,0,110,357,251);line(glint,2,0,153,357,259);
  for(const x of [46,102,154,202,246,284,318])line(paper,1.6,x,110+x*.395,x+4,153+(x+4)*.297);
  // An evening water taxi and its wake.
  shape(glint,85,337,260,327,258,330);shape(blue,193,321,298,321,281,333,211,333);
  rect(212,309,61,12,paper);rect(207,307,71,3,red);rect(225,302,17,5,blue);
  for(let i=0;i<7;i++)rect(216+i*8,312,6,7,blue);
  line(red,2,204,328,287,328);
  g.fillStyle=paper;g.font='700 78px Space, sans-serif';g.fillText('CHICAGO',33,111,350);
  for(let i=0;i<4;i++)star(46+i*23,39,8.5,night?glint:sun);
  g.fillStyle=paper;g.font='600 15px Space, sans-serif';g.letterSpacing='3px';
  g.fillText('RIVERWALK   /   2047',145,45);g.letterSpacing='0px';
  g.font='600 11px Space, sans-serif';g.fillText('DASURA    /    2047',680,346);
  g.restore();
  g.setLineDash([3,4]);line('#948671',.8,16,375,804,375);g.setLineDash([]);
  // Each punch has a different line engraving, ink colour and angle.
  book.stops.forEach(({id,name},i)=>{
    const [ink,engraving]=seals[id],stamped=book.has(id);
    g.save();g.translate(106+202*i,442);g.rotate([-.075,.04,-.025,.06][i]);
    const color=stamped?ink:'#b5aa95';
    g.strokeStyle=color;g.lineWidth=2;
    if(!stamped)g.setLineDash([4,4]);
    g.beginPath();g.arc(0,0,54,0,Math.PI*2);g.stroke();g.setLineDash([]);
    if(stamped){
      g.lineWidth=1.3;g.beginPath();g.arc(0,0,50,0,Math.PI*2);g.stroke();
      g.lineWidth=2.25;g.lineJoin='round';g.lineCap='round';g.stroke(new Path2D(engraving));
      star(0,36,7,color);line(color,1.2,-26,35,-10,35);line(color,1.2,10,35,26,35);
      star(-37,0,4.7,color);star(37,0,4.7,color);
    }else{
      g.fillStyle=color;g.font='600 28px Space, sans-serif';g.textAlign='center';g.fillText('0'+(STATION_IDS.indexOf(id)+1),0,10);
    }
    g.fillStyle=color;g.font='700 13px Space, sans-serif';g.textAlign='center';
    const word=name.toUpperCase(),step=Math.min(.265,2.18/word.length);
    for(let j=0;j<word.length;j++){
      g.save();g.rotate((j-(word.length-1)/2)*step);g.fillText(word[j],0,-33);g.restore();
    }
    g.restore();
  });
}
