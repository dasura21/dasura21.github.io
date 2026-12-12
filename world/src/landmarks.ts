import type {DetailView} from './detail-view.ts';
import * as THREE from 'three';
import type {AirGrid} from './airspace.ts';
import {reflectInRiver} from './river-layer.ts';
import {cluster,TAU} from './scenery.ts';

/**
 * Three distinctive North Michigan Avenue profiles, adapted to this
 * compressed map. All stonework, clocks and bracing share six batches.
 */
export function createLandmarks(parent:THREE.Object3D,grid?:AirGrid,details?:DetailView){
  const group=new THREE.Group();group.name='Michigan Avenue · terra cotta, Gothic and steel';parent.add(group);
  const kit=cluster(group,'North Bank · tracery and structure',{block:1780,light:355,rod:150,ring:25,glow:35});
  const {add,strut,glow}=kit;
  const hands=cluster(group,'Wrigley · four clock faces',{block:12},true);
  const stone=0xe2d6bd,ivory=0xf2e8d0,shade=0xae9e83,bronze=0x92613a,
        dark=0x192b33,gold=0xffb966,blue=0x285061,steel=0x18202c;
  const frames:THREE.Matrix4[]=[];
  const basis=new THREE.Object3D();
  function frame(x:number,y:number,z:number,angle:number){
    basis.position.set(x,y,z);basis.rotation.y=angle;basis.updateMatrix();return basis.matrix.clone();
  }
  // Wrigley. Increasingly pale tiers over a four-faced clock. The open
  // column galleries and the lantern above them are visible through the sky.
  for(const [base,h,w,c] of [
    [38,1.1,11.2,shade],[39,.48,11.7,ivory],[39.42,11.8,9.99,stone],
    [50.8,.78,10.2,shade],[51.42,.43,10.9,ivory],[51.84,.52,10.55,bronze],
    [52.2,7.6,9.45,ivory],[59.8,.38,10.2,shade],[60.18,.38,10.7,ivory],
    [60.56,.2,10.33,bronze],[60.76,.32,9.48,ivory],[61.08,.6,8.3,stone],
    [61.66,4.62,5.35,shade],[66.22,.43,8.64,stone],[66.64,.29,8.97,ivory],
    [66.91,.55,7.68,stone],[67.42,.51,6.44,ivory]
  ])add('block',c,-15,base+h/2,-85,w,h,w);
  for(let side=0;side<4;side++){
    const m=frame(-15,0,-85,side*TAU/4);
    frames.push(m);
    const front=(col:number,x:number,y:number,z:number,w:number,h:number,d:number,glint=false)=>
      add(glint?'light':'block',col,x,y,z,w,h,d,0,0,0,m);
    for(let col=-2;col<=2;col++){
      const cx=col*1.72;
      front(dark,cx,45.4,5.03,1.32,10.41,.16);
      for(let row=0;row<4;row++){
        const y=41.41+row*2.56;
        front((row*3+col*2+side)%5===0?0xedb268:blue,cx,y,5.14,1.09,1.91,.09);
        front(shade,cx,y,5.219,.072,1.96,.1);
        front(ivory,cx,y-1.046,5.205,1.24,.204,.27);
      }
    }
    for(let i=-2.5;i<=2.5;i++){
      front(ivory,i*1.72,45.46,5.144,.35,10.85,.5);
      front(gold,i*1.72,50.86,5.44,.29,.12,.22,true);
    }
    for(const s of [-1,1]){
      front(0x9d8963,s*4.12,56,4.86,.78,7.62,.32);
      front(ivory,s*4.12,56,5.03,.49,7.2,.54);
      for(const y of [52.78,59.13])front(shade,s*4.12,y,5.11,.87,.57,.71);
      front(gold,s*4.12,56,5.318,.068,5.91,.061,true);
    }
    front(shade,0,56,4.74,6.91,6.89,.18);
    front(dark,0,56,4.87,6.67,6.67,.17);
    for(let i=0;i<4;i++){
      const a=i*TAU/4+TAU/8;
      add('block',bronze,3.86*Math.sin(a),56+3.86*Math.cos(a),5.02,.52,.52,.21,0,0,TAU/8,m);
    }
    add('rod',shade,0,56,5.01,6.4,.17,6.4,Math.PI/2,0,0,m);
    add('rod',0xfee9b9,0,56,5.13,6.1,.18,6.1,Math.PI/2,0,0,m);
    for(const [r,c] of [[6.57,ivory],[6.23,bronze],[5.97,gold],[5.44,dark],[4.31,bronze]]){
      add('ring',c,0,56,5.26,r,r,.96,0,0,0,m);
    }
    for(let j=0;j<60;j++){
      const a=j*TAU/60,heavy=j%5===0,r=heavy?2.365:2.507;
      add('block',dark,r*Math.sin(a),56+r*Math.cos(a),5.26,heavy?.193:.057,heavy?.478:.146,.11,0,0,-a,m);
    }
    add('rod',bronze,0,56,5.486,.416,.22,.416,Math.PI/2,0,0,m);
    for(let col=-2;col<=2;col++){
      const cx=col*1.89;
      front(ivory,cx,63.95,3.79,.48,4.59,.48);
      front(shade,cx,62,3.79,.74,.75,.71);
      front(ivory,cx,65.93,3.79,.74,.52,.7);
      if(col<2){
        front(0xffcc88,cx*.62+.6,63.62,2.712,.73,3.32,.145,true);
        for(let j=-2;j<=2;j++){
          const a=j*.49;
          add('block',ivory,cx+.945+.939*Math.sin(a),64.79+.94*Math.cos(a),3.82,.55,.31,.34,0,0,-a,m);
        }
      }
    }
    for(let j=-6;j<=6;j++)front(ivory,j*.745,59.79,4.91,.305,.365,.455);
    front(gold,0,60.33,5.384,10.22,.063,.04,true);
  }
  for(const [y,r,h,c] of [[68.1,5.78,.63,bronze],[69.32,3.61,2.91,shade],
    [70.52,5.18,.43,stone],[70.91,4.51,.43,bronze],[71.35,3.78,.49,ivory],
    [71.79,2.98,.48,stone],[72.29,2.26,.59,ivory],[72.8,1.3,.77,bronze],
    [74.27,.195,3.45,bronze],[75.88,.39,.45,gold]]){
    add('rod',c,-15,y,-85,r,h,r);
  }
  for(let j=0;j<8;j++){
    const a=TAU*j/8;
    add('rod',ivory,-15+Math.sin(a)*2.21,69.35,-85+Math.cos(a)*2.21,.34,2.16,.34);
  }
  glow(gold,-15,69.4,-85,8,8,1.3);
  // Tribune. A ribbed octagon and eight flying buttresses, with a second
  // counter-curve underneath each arch to leave an open tracery silhouette.
  const hub=frame(13,0,-110,0);
  for(const [y,r,h,c] of [[81.7,8.31,8.4,shade],[87,8.34,3.5,dark],[89,9.21,.46,stone],
    [89.35,8.75,.28,bronze],[89.9,7.28,.89,stone],[91.21,6.7,1.96,dark],[92.2,7.55,.4,ivory]]){
    add('rod',c,0,y,0,r,h,r,0,0,0,hub);
  }
  for(let j=0;j<8;j++){
    const a=j*TAU/8+TAU/16,m=frame(13,0,-110,a);
    const buttress=(y:number,depth:number,w:number,h:number,c=stone)=>add('block',c,0,y,depth,w,h,w,0,0,0,m);
    buttress(64.66,8.38,1.98,8.4,shade);
    buttress(67.87,8.48,2.17,.81,stone);
    buttress(75.2,8.5,1.44,14.4);buttress(82.28,8.5,1.71,.37);
    buttress(83.31,8.5,1.12,1.74);buttress(84.92,8.5,.62,1.67);buttress(86.27,8.5,.2,1.12);
    buttress(87.54,4.27,.79,9.97,ivory);buttress(92.81,4.27,.45,1.25);buttress(94.02,4.27,.22,1.36,bronze);
    buttress(88.38,4.7,.25,2.75,shade);
    for(const s of [-1,1]){
      add('light',s>0?0xeca767:0xe3c38f,s*.88,87,4.036,.309,3.33,.404,0,0,0,m);
      add('block',stone,s*1.26,87.06,4.053,.33,4.53,.39,0,0,0,m);
    }
    for(let k=0;k<5;k++){
      const t=k/5,v=t+.2;
      for(const [height,bow,weight] of [[82.2,1.14,.51],[78.02,1.89,.36]]){
        const arch=(u:number)=>height+(88.48-height)*u+bow*Math.sin(Math.PI*u);
        strut(stone,[0,arch(t),8.5-4.23*t],[0,arch(v),8.5-4.23*v],weight,'block',m);
      }
    }
    glow(gold,13+4.7*Math.sin(a),86.7,-110+4.7*Math.cos(a),3.2,6,.89);
  }

  // The braced tower has a genuine tapered volume. Five diagonal bays over
  // banded curtain glass form its silhouette even on the low-detail path.
  const night={value:0};
  const curtain=new THREE.MeshStandardMaterial({color:0x243644,metalness:.34,roughness:.36});
  curtain.onBeforeCompile=shader=>{
    shader.uniforms.night=night;
    shader.fragmentShader='uniform float night;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec2 grid=bracedUv*vec2(12.,55.);
      vec2 edge=abs(fract(grid)-.5);
      float pane=(1.-smoothstep(.392,.46,edge.x))*(1.-smoothstep(.32,.404,edge.y));
      vec2 cell=floor(grid);
      float n=fract(sin(dot(cell,vec2(43.1,13.7)))*4159.1);
      diffuseColor.rgb*=.49+pane*(.46+.4*n);
      totalEmissiveRadiance+=vec3(.93,.58,.24)*pane*step(.79,n)*(.024+night*.61);
    `);
    shader.vertexShader='varying vec2 bracedUv;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n bracedUv=uv;');
    shader.fragmentShader='varying vec2 bracedUv;\n'+shader.fragmentShader;
  };
  const skin=new THREE.BoxGeometry(1,1,1);
  const p=skin.getAttribute('position');
  for(let j=0;j<p.count;j++){
    const t=p.getY(j)+.5;
    p.setXYZ(j,p.getX(j)*(30-13*t),t*139,p.getZ(j)*(26-13*t));
  }
  skin.computeVertexNormals();
  const volume=new THREE.Mesh(skin,curtain);
  volume.position.set(-47,0,-132);volume.name='875 North Michigan · taper';reflectInRiver(volume);group.add(volume);
  // Replace the full-height diagonal bounds with narrow slices following the taper.
  // The roof aerials remain individual solids and the other landmarks keep their instances.
  if(grid){
    volume.userData.flightInstanceLimit=0;
    for(const kind of ['block','light'] as const){
      const batch=kit.batches.get(kind)!;
      batch.userData.flightInstanceLimit=batch.count;
    }
    const n=24;
    for(let i=0;i<n;i++){
      grid.box(-47,(i+.5)*139/n,-132,31.15-13*i/n,139/n,27.15-13*i/n);
    }
    grid.box(-47,139.3,-132,18.35,1.52,14.38);
  }
  for(let j=0;j<4;j++){
    const m=frame(-47,0,-132,j*TAU/4);
    const front=(t:number)=>(j%2?15:13)-6.5*t;
    const span=(t:number)=>(j%2?13:15)-6.5*t;
    for(let k=0;k<5;k++){
      const t=k/5,next=t+.2;
      for(const s of [-1,1]){
        strut(steel,[s*span(t),139*t,front(t)],[-s*span(next),139*next,front(next)],.81,'block',m);
        strut(steel,[s*span(t),139*t,front(t)],[s*span(next),139*next,front(next)],.91,'block',m);
      }
      add('block',steel,0,139*t,front(t),2*span(t),1.21,1.037,0,0,0,m);
    }
    for(let i=-5;i<=5;i++)strut(steel,[span(0)*i/6,0,front(0)],[span(1)*i/6,139,front(1)],.196,'block',m);
    add('block',steel,0,138.8,front(1),2*span(1)+.6,2.39,.74,0,0,0,m);
    add('light',0xffb05a,0,138.64,front(1)+.425,2*span(1),.48,.16,0,0,0,m);
  }
  for(const x of [-52,-42]){
    add('rod',steel,x,143,-132,2.44,8,2.44);
    add('rod',ivory,x,158,-132,.79,27,.79);
    for(let k=0;k<4;k++)add('rod',0xc05244,x,151+k*5.47,-132,.82,2.64,.82);
    add('rod',steel,x,175,-132,.34,8,.34);
    add('light',0xff533d,x,179,-132,.49,.42,.49);
    glow(0xff4824,x,179,-132,6,6,2.82);
  }
  kit.flush();
  kit.batches.forEach(m=>{m.castShadow=false;details?.register(m);});
  let prev=-1;
  return (time:number,x:number,storm:number,reduced:boolean)=>{
    group.visible=Math.abs(x)<542;
    night.value=storm;
    const tick=reduced?0:Math.floor(time);
    if(!group.visible||prev===tick)return;
    prev=tick;hands.clear();
    const seconds=8*3600+47*60+tick;
    for(const m of frames)for(const [period,len,w,c,z] of [[43200,1.49,.222,dark,5.33],[3600,2.12,.158,dark,5.39],[60,2.25,.076,0xac311f,5.44]]){
      const a=TAU*(seconds%period)/period;
      hands.add('block',c,(len-.34)*.5*Math.sin(a),56+(len-.34)*.5*Math.cos(a),z,w,len+.34,.051,0,0,-a,m);
    }
    hands.flush();
  };
}
