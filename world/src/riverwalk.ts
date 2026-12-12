import type {Sightline} from './sightline.ts';
import type {DetailView} from './detail-view.ts';
import * as THREE from 'three';
import {cluster,randomSource,TAU} from './scenery.ts';

const brass=0xb9803a, iron=0x273a3b, verdigris=0x2d665d, gold=0xffc56b, blue=0x71eee7;
export const STREET_TREES=[-56,-43,-30,-15,15,47.95,54.1] as const;
const palms=[-54,-37,-17,4,22,44,60];

/** Inset brass clocks on the bridge houses. The visible hands show 20:47
 * at entry, then advance with the city clock while the player explores. */
function tenderHouses(parent:THREE.Object3D){
  const body=cluster(parent,'Wabash · bronze and terracotta',{block:410,rod:26,ring:26,light:120,glow:28});
  const hands=cluster(parent,'Wabash · clockwork',{block:12},true);
  const root=new THREE.Object3D(),faces:THREE.Matrix4[]=[];
  const {add,glow}=body;
  for(const x of [23.8,38.2]){
    for(const s of [-1,1]){
      root.position.set(x+.894*s,2.32,-9);
      root.rotation.y=s*Math.PI/2;root.updateMatrix();
      const m=root.matrix.clone();faces.push(m);
      add('block',iron,0,0,.016,1.838,2.303,.06,0,0,0,m);
      add('block',verdigris,0,.018,.051,1.714,2.2,.024,0,0,0,m);
      for(const sign of [-1,1]){
        add('block',brass,sign*.864,.008,.077,.037,2.213,.056,0,0,0,m);
        add('block',brass,0,sign*1.106,.079,1.76,.039,.056,0,0,0,m);
        add('block',brass,0,sign*.965,.081,1.412,.024,.036,0,0,0,m);
        for(let j=0;j<3;j++){
          add('block',brass,sign*(.749-.059*j),0,.087,.023,1.99,.037,0,0,0,m);
        }
        add('block',gold,0,sign*.93,.09,.119,.119,.033,0,0,Math.PI/4,m);
      }
      // Sunburst relief and oxidised bronze bezel.
      for(let i=0;i<24;i++){
        const angle=TAU*i/24;
        add('block',brass,.709*Math.sin(angle),.709*Math.cos(angle),.099,.018,.224,.036,0,0,-angle,m);
      }
      add('rod',iron,0,0,.138,1.49,.109,1.49,Math.PI/2,0,0,m);
      add('ring',brass,0,0,.184,1.46,1.46,1.22,0,0,0,m);
      add('ring',gold,0,0,.198,1.283,1.283,.38,0,0,0,m);
      add('ring',verdigris,0,0,.205,.875,.875,.31,0,0,0,m);
      for(let j=0;j<12;j++){
        const a=TAU*j/12;
        add('light',gold,.526*Math.sin(a),.526*Math.cos(a),.222,j%3===0?.052:.031,j%3===0?.122:.071,.018,0,0,-a,m,1.36);
      }
      add('rod',gold,0,0,.272,.128,.052,.128,Math.PI/2,0,0,m);
      add('block',brass,0,-1.48,.053,1.68,.368,.079,0,0,0,m);
      for(let i=-6;i<=6;i++)add('block',iron,i*.118,-1.48,.101,.059,.261,.034,0,0,0,m);
      add('light',gold,0,3.074,.036,1.619,.049,.048,0,0,0,m);
      glow(0xffc160,0,3.045,.12,3.31,1.5,.79,m);
      // The lantern room projects from the masonry. Bronze glazing bars
      // and the open gallery railing follow the setbacks of its stone base.
      for(const h of [4.34,4.5,5.28]){
        add('block',brass,x+s*.89,h,-9,.058,.039,2.08);
        add('block',brass,x,h,-9+1.072*s,1.729,.036,.052);
      }
      for(let i=-3;i<=3;i++)add('block',iron,x+s*.993,4.405,-9+.287*i,.047,.51,.042);
      add('block',iron,x+s*.993,4.668,-9,.061,.058,2.289);
      for(const z of [-10.1,-7.9]){
        add('rod',brass,x+s*.958,4.76,z,.067,1.01,.067);
        add('light',gold,x+s*.958,5.017,z,.115,.302,.115,0,0,0,undefined,1.8);
        glow(0xffab57,x+s*.965,5.03,z,1.26,1.29,.96);
      }
    }
  }
  body.flush();
  let last=-1;
  return (t:number)=>{
    const tick=Math.floor(t*8);
    if(tick===last)return;
    last=tick;hands.clear();
    const seconds=8*3600+47*60+tick/8;
    for(const m of faces){
      for(const [period,len,w,tint,z] of [[43200,.325,.066,gold,.219],[3600,.486,.04,0xffecb7,.238],[60,.531,.019,0xff6035,.255]]){
        const a=TAU*(seconds%period)/period;
        hands.add('block',tint,(len-.099)*.5*Math.sin(a),(len-.099)*.5*Math.cos(a),z,w,len+.099,.026,0,0,-a,m);
      }
    }
    hands.flush();
  };
}

function quay(parent:THREE.Object3D,sightline?:Sightline,details?:DetailView){
  const deck=cluster(parent,'Riverside foundry · railings and tree grilles',{block:1320,rod:94,ring:28,shadow:60,light:128,glow:102});
  sightline?.guard(deck.batches.get('block')!.material as THREE.Material);
  const {add,shadow,glow}=deck;
  const south=[-48,17,53];
  for(const z of [-9.7,-50.5]){
    const side=z>-25?1:-1;
    for(const [x,len] of [[-20,90],[51,28]]){
      const lip=z+side*.242;
      add('block',0x744524,x,1.151,z,len,.064,.109);
      add('block',0xc8945c,x,1.182,z,len,.017,.098);
      add('block',brass,x,.178,lip,len,.035,.04);
      add('block',iron,x,.013,z+side*.396,len,.024,.074);
      add('block',0x909498,x,.023,z+side*.396,len,.011,.024);
      for(let pos=x-len/2+.7;pos<x+len/2;pos+=1.39){
        add('block',0x65635c,pos,.101,z,.016,.208,.511);
        add('block',iron,pos,.033,z+side*.396,.049,.013,.094);
      }
    }
    let j=0;
    for(let x=-64;x<=64;x+=2.8){
      if(x>=25&&x<=37)continue;
      add('block',brass,x,.272,z,.106,.071,.107);
      add('block',brass,x,1.105,z,.121,.065,.121);
      add('block',iron,x,.788,z,.019,.658,.019);
      const col=side===1?gold:blue;
      if(j++%2===0){
        add('light',col,x,.129,z+side*.264,.384,.051,.036,0,0,0,undefined,1.4);
        glow(col,x,.128,z+side*.29,1.12,.47,.69);
      }
      if(x<22||x>37){
        for(let n=1;n<=3;n++)add('block',0x46524e,x+.70*n,.672,z,.024,.882,.031);
      }
    }
  }
  for(const x of palms){
    add('block',iron,x,.005,-65,1.73,.026,1.73);
    for(let i=0;i<24;i++){
      const a=i*TAU/24;add('block',0x85664b,x+.63*Math.sin(a),.024,-65+.63*Math.cos(a),.068,.023,.491,0,a);
    }
    for(const r of [1.74,1.066,.786])add('ring',brass,x,.037,-65,r,r,.328,Math.PI/2);
    shadow(x,-65,4.45,3.45,.76,.053);
    add('rod',0x493523,x,.039,-65,.847,.037,.847);
  }
  for(const x of south){
    const z=-4.77;
    shadow(x,z,10,5.8,.678,.007);
    add('block',iron,x,.105,z,6.026,.189,3.01);
    add('block',0x725439,x,.526,z,6.059,.094,3.033);
    add('block',0x574335,x,.604,z,5.813,.057,2.802);
    for(const s of [-1,1]){
      add('light',gold,x,.176,z+1.52*s,5.73,.029,.028);
      add('light',gold,x+3.023*s,.176,z,.035,.029,2.736);
      for(let i=-3;i<=3;i++)add('block',0x6b665a,x+.756*i,.322,z+1.502*s,.017,.42,.018);
      add('block',brass,x+s*2.989,.579,z,.132,.084,3.098);
      add('block',brass,x,.579,z+s*1.481,6,.082,.134);
    }
  }
  for(const x of STREET_TREES){
    shadow(x,7,6.27,4.68,.72,.002);
    shadow(x+3.1,7,4.44,1.79,.64,.004);
    for(let i=-2;i<=2;i++){
      add('block',0x704125,x+3.1,.63,7+i*.119,2.418,.017,.098);
      add('block',0x714826,x+3.1,1+i*.143,7.179,2.417,.124,.031);
    }
    for(const s of [-1,1])add('rod',iron,x+3.1+s*.98,.84,7.264,.045,.89,.045);
    add('block',brass,x,.591,7,3.386,.088,2.457);
    add('light',gold,x,.132,5.787,3.021,.025,.036);
  }
  for(let x=-60;x<=60;x+=12){
    for(const [y,w,h] of [[.135,.232,.27],[.304,.19,.11],[4.935,.179,.144]]){
      add('rod',iron,x,y,9.6,w,h,w);
    }
    add('block',brass,x+.756,5.187,9.6,1.561,.049,.471);
    glow(gold,x+.78,4.938,9.6,2.56,1.11,.87);
  }
  // Steel base shoes, cross bolts and load plates break up the broad chords.
  for(const x of [25.1,36.9])for(let z=-49;z< -12;z+=5){
    add('block',0x662e22,x,.97,z,.381,.61,.54);
    for(const dx of [-.202,.202])for(const dz of [-.17,.17])
      add('block',0xb06446,x+dx,1.015,z+dz,.047,.091,.091,Math.PI/4);
    add('block',brass,x,2.951,z,.253,.053,.292);
  }
  deck.flush();
  // The long rail and contact shadows already read at street scale.
  deck.batches.forEach(m=>{m.castShadow=false;details?.register(m);});
}

/** Folded grass and coneflower heads share a single mesh and wind field. */
function plantings(parent:THREE.Object3D){
  const rng=randomSource(6287),p:number[]=[],c:number[]=[],bend:number[]=[];
  const colors=[0x325447,0x53804c,0x86a746,0xc8bc6d,0xffb51d,0xd75c55,0xffdb96,0x4e3422,0xda87ae].map(i=>new THREE.Color(i));
  const vertex=(x:number,y:number,z:number,i:number,t:number)=>{
    p.push(x,y,z);const color=colors[i];c.push(color.r,color.g,color.b);bend.push(t);
  };
  const boxes=[[-48,-4.77,6,3],[17,-4.77,6,3],[53,-4.77,6,3],
    ...STREET_TREES.map(x=>[x,7,3.3,2.4])];
  for(const [bx,bz,w,d] of boxes){
    for(let j=0;j<(w>5?119:51);j++){
      const t=rng(),s=j%2===0?1:-1;
      const x=bx+(j%3===0?s*(w*.5-.17-rng()*.19):(t-.5)*(w-.46));
      const z=bz+(j%3===0?(t-.5)*(d-.42):s*(d*.5-.14-rng()*.23));
      const base=w>5?.61:.669;
      for(let k=0;k<5;k++){
        const a=TAU*rng(),sn=Math.sin(a),cs=Math.cos(a);
        const h=.16+.39*rng(),l=.19+.25*rng(),b=.017+rng()*.014;
        const left=x+cs*b,right=z-sn*b;
        vertex(left,base,right,0,0);vertex(x-cs*b,base,z+sn*b,1,0);
        vertex(x+sn*l*.35,base+h*.78,z+cs*l*.35,2,.5);
        vertex(x+sn*l*.35,base+h*.78,z+cs*l*.35,2,.5);vertex(left,base,right,1,0);vertex(x+sn*l,base+h,z+cs*l,rng()<.3?3:2,1);
      }
      if(rng()<.45){
        const y=base+.42+.26*rng(),color=j%4===1?8:j%4+4;
        vertex(x-.009,base,z,0,0);vertex(x+.009,base,z,1,0);vertex(x,y,z,2,1);
        for(let petal=0;petal<9;petal++){
          const a=TAU*petal/9,cs=Math.cos(a),sn=Math.sin(a),r=.053+rng()*.026;
          vertex(x,y,z,7,1);
          vertex(x+cs*r-sn*.026,y-.028,z+sn*r+cs*.026,color===7?4:color,1);
          vertex(x+cs*r+sn*.026,y-.025,z+sn*r-cs*.026,color===7?4:color,1);
        }
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  g.setAttribute('tip',new THREE.Float32BufferAttribute(bend,1));g.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84,side:THREE.DoubleSide});
  const t={value:0},wind={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.seconds=t;shader.uniforms.gust=wind;
    shader.vertexShader='uniform float seconds; uniform float gust; attribute float tip;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        transformed.x+=gust*tip*sin(seconds*2.+position.x+position.z*.72);
        transformed.z+=gust*.54*tip*cos(seconds*2.7-position.z*2.);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*.24;');
  };
  const mesh=new THREE.Mesh(g,material);mesh.name='Riverwalk · dune grass and coneflowers';
  mesh.receiveShadow=true;parent.add(mesh);
  return (clock:number,storm:number,reduced:boolean)=>{t.value=clock;wind.value=reduced?0:.03+storm*.08;};
}

export function createRiverwalk(scene:THREE.Scene,sightline?:Sightline,details?:DetailView){
  const local=new THREE.Group();local.name='Riverwalk · detail';scene.add(local);
  const clocks=tenderHouses(local),flowers=plantings(local);
  quay(local,sightline,details);
  return (time:number,x:number,storm:number,reduced:boolean,low:boolean)=>{
    local.visible=Math.abs(x)<(low?113:181);
    if(local.visible){clocks(reduced?0:time);flowers(time,storm,reduced);}
  };
}
