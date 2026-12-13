import * as THREE from 'three';
import {cluster} from './scenery.ts';
import {CITY_TILE_WIDTH} from './endless.ts';

// Fictional businesses on Wacker. The marquees and both faces of their
// projecting signs share one mipmapped atlas, even in a distant district.
const shops=[
  ['Halo', 'C I N E M A', 0xff6644],['Current', 'R E C O R D S', 0x49edee],
  ['LOOP', 'N I G H T   D I N E R', 0xff4899],['Marina', 'H O T E L', 0xfab659],
  ['Field', 'F L O R I S T S', 0xa1ea60],['Fulton', 'R A D I O',0xfa7455],
  ['FLUX', 'L I G H T   A R T',0xa489ff],['Daybreak', 'C O F F E E',0xffaa33],
  ['Lakeside', 'C Y C L E S',0x57b9ff],['Orbit','P H O T O   L A B',0xff6638],
  ['HUSH','L I S T E N I N G   B A R',0xd48cff],['Wells','B O O K S',0x9ddfbd],
  ['Onda','G E L A T O',0x61ffdf],['Relay','R U N   C L U B',0xfada44],
  ['MILL','B A K E R Y',0xffaa65],['Wabash','T H E A T R E',0xf45557],
] as const;
function makePrint(){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=1024;
  const g=canvas.getContext('2d')!;
  shops.forEach(([name,type,tint],i)=>{
    g.save();g.translate(i%2*512,Math.floor(i/2)*128);
    const color='#'+tint.toString(16).padStart(6,'0');
    g.fillStyle='#0d1420';g.fillRect(0,0,512,128);
    g.strokeStyle=color;g.fillStyle=color;
    g.lineWidth=2;
    g.beginPath();g.moveTo(12,9);g.lineTo(500,9);g.moveTo(12,119);g.lineTo(500,119);g.stroke();
    // Each shop carries one of four variants on the six-pointed city star.
    for(const x of [44,468]){
      g.save();g.translate(x,64);g.beginPath();
      for(let k=0;k<12;k++){
        const radius=k%2?7+i%4:20;
        g.lineTo(radius*Math.sin(k*Math.PI/6),radius*Math.cos(k*Math.PI/6));
      }
      g.closePath();g.fill();g.restore();
    }
    g.textAlign='center';g.textBaseline='middle';
    g.shadowBlur=9;g.shadowColor=color;
    g.font=['italic bold 75px Georgia','bold 67px Space, sans-serif','900 67px Inter, sans-serif','bold 68px Georgia'][i%4];
    g.fillStyle='#fffbef';g.fillText(name,256,53,345);
    g.fillStyle=color;g.shadowBlur=2;
    g.font='bold 18px Inter, sans-serif';g.fillText(type,256,98,351);
    g.restore();
  });
  const atlas=new THREE.CanvasTexture(canvas);
  atlas.colorSpace=THREE.SRGBColorSpace;atlas.anisotropy=4;
  return atlas;
}

export function createFrontages(scene:THREE.Scene){
  const kit=cluster(scene,'Wacker · illuminated shop canopies',{block:430,light:390,glow:96},true);
  const {add,glow}=kit;
  for(const batch of kit.batches.values())batch.castShadow=false;
  const panels=new THREE.PlaneGeometry();
  const slots=new THREE.InstancedBufferAttribute(new Float32Array(60),1);
  panels.setAttribute('shop',slots);
  const material=new THREE.MeshBasicMaterial({map:makePrint(),toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float shop;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      #ifdef USE_MAP
        vMapUv=(vec2(mod(shop,2.),7.-floor(shop*.5))+.02+uv*.96)/vec2(2.,8.);
      #endif
    `);
  };
  const type=new THREE.InstancedMesh(panels,material,60);
  type.name='Wacker · hand lettered marquees';type.count=0;type.frustumCulled=false;
  kit.group.add(type);
  const pose=new THREE.Object3D();
  function letter(id:number,x:number,y:number,z:number,w:number,h:number,ry:number,rz=0){
    slots.setX(type.count,id);
    pose.position.set(x,y,z);pose.rotation.set(0,ry,rz,'YXZ');
    pose.scale.set(w,h,1);pose.updateMatrix();type.setMatrixAt(type.count++,pose.matrix);
  }
  const trim=0x253445,metal=0x9f865f,edge=0x141f26;
  // Curb cutouts at the central Pink Line portal leave the rail columns clear.
  const central=[-55,-20,7,52],outer=[-48,-15,12,53];
  let last=Infinity;
  function update(viewX:number,storm:number){
    material.color.setScalar(.86+.7*storm);
    const tile=Math.floor(viewX/CITY_TILE_WIDTH+.5);
    if(tile===last)return;
    last=tile;kit.clear();type.count=0;
    for(let t=tile-2;t<=tile+2;t++)for(let index=0;index<4;index++){
      const x=t*CITY_TILE_WIDTH+(t?outer:central)[index];
      const z=t?31.73:31.23;
      const narrow=t===0&&index===0;
      const id=THREE.MathUtils.euclideanModulo(4*t+index,shops.length);
      const color=shops[id][2],w=narrow?10:16;
      const blade=x+w*.44;
      // Raised blade with two readable faces and its own brackets.
      const height=6.52+index*.6;
      for(const y of [height-1.89,height+1.89])
        add('block',metal,blade,y,z-.6,.17,.19,1.73);
      add('block',edge,blade,height,z-1.76,.34,5.92,1.55);
      for(const d of [-1,1]){
        letter(id,blade+d*.179,height,z-1.76,5.6,1.39,d*Math.PI/2,-Math.PI/2);
        add('light',color,blade,height,z-1.76+d*.768,.35,5.8,.042);
      }
      glow(color,blade,height,z-2.62,2.84,9,.45);
      // Recessed luminous soffit, bronze fins and a double skin at the fascia.
      add('block',trim,x,3.63,z-.89,w,.30,2.58);
      add('block',metal,x,3.78,z-.89,w+.12,.08,2.62);
      add('block',edge,x,4.34,z-2.01,5.4,1.32,.36);
      letter(id,x,4.34,z-2.199,5.20,1.27,Math.PI);
      for(const s of [-1,1]){
        add('light',color,x,3.55+s*.081,z-2.19,w,.041,.043);
        add('light',color,x+s*w*.499,3.6,z-.88,.056,.06,2.6);
        add('light',0xffe2ae,x+s*w*.236,3.46,z-1.8,w*.36,.045,.116);
        add('block',metal,x+s*w*.275,3.452,z-.93,.085,.11,2.46);
        add('block',trim,x+s*w*.42,3.411,z-1.53,.246,.167,.41);
        add('light',0xffcd8e,x+s*w*.42,3.31,z-1.53,.141,.04,.319);
        glow(color,x+s*w*.42,3.44,z-2.32,3.2,1.59,.48);
        for(let n=0;n<3;n++)
          add('block',metal,x+s*(w*.5-.152*n),3.792,z-.87,.079,.41,2.59);
      }
    }
    kit.flush();slots.needsUpdate=true;type.instanceMatrix.needsUpdate=true;
  }
  return Object.assign(update,{group:kit.group});
}
