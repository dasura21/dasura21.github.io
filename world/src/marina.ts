import * as THREE from 'three';
import type {AirGrid} from './airspace.ts';
import {reflectInRiver} from './river-layer.ts';
import {TAU} from './scenery.ts';

const towers=[-76,-94], z=-83;
const petals=16, rise=1.88, base=3.4, decks=10, levels=33, roof=base+rise*levels;
const concrete=0xe3d5bb, soffit=0x887864, railing=0xa39175, shade=0x594f45;
const screen=0x223c47, pane=1, rail=2, garage=3, lamp=4;

/** A ruled surface between two circular profiles. The first ten flights form
 * one continuous spiral. The apartments above them have individual projecting
 * petals. All the floors of both towers share a single instanced draw. */
function marinaSkin(close:boolean){
  const points:number[]=[],colors:number[]=[],channels:number[]=[],index:number[]=[];
  const color=new THREE.Color();
  type Profile=[radius:number,y:number,bulge?:number,pitch?:number];
  function ring(a:Profile,b:Profile,hex:number,finish=0,resolution=close?5:2){
    color.setHex(hex);
    const t=points.length/3;
    for(let i=0;i<=petals*resolution;i++){
      const u=i/resolution,angle=TAU*u/petals;
      const petal=Math.sin(Math.PI*(u%1))**.77;
      for(const [r,y,bulge=0,slope=0] of [a,b]){
        const width=r+petal*bulge;
        points.push(Math.sin(angle)*width,y+slope*u/petals,Math.cos(angle)*width);
        colors.push(color.r,color.g,color.b);
        channels.push(u,finish);
      }
      if(i){
        const v=t+(i-1)*2;
        index.push(v,v+2,v+1);
        if(b[0]>0)index.push(v+1,v+2,v+3);
      }
    }
  }
  function slab(y:number,parking=false){
    const pitch=parking?rise:0;
    const r=parking?7.23:6.48,b=parking?.26:1.09,inside=parking?4.76:5.32;
    ring([inside,y-.14,0,pitch],[r,y-.14,b,pitch],soffit);
    ring([r,y-.14,b,pitch],[r,y,b,pitch],concrete);
    ring([r,y,b,pitch],[inside,y,0,pitch],railing);
    if(close)ring([r-.06,y,b,pitch],[r-.06,y+.56,b,pitch],railing,rail);
  }
  ring([5.5,.1],[5.5,base],screen,pane,2);
  ring([6.44,.12],[6.44,.38],soffit);
  ring([6.44,.38],[5.45,.38],concrete);
  ring([5.45,base-.28],[7.3,base-.28],soffit);
  ring([7.3,base-.28],[7.3,base],concrete);
  ring([7.3,base],[4.7,base],railing);
  ring([4.9,base],[4.9,base+rise*decks],0x182a32,garage,2);
  for(let i=0;i<decks;i++)slab(base+i*rise,true);
  const gallery=base+rise*decks;
  ring([5.4,gallery],[5.4,roof-.06],screen,pane,1);
  ring([7.46,gallery-.46],[7.46,gallery-.37],0xffc681,lamp);
  ring([7.46,gallery-.37],[7.46,gallery],concrete);
  ring([4.72,gallery-.46],[7.46,gallery-.46],soffit);
  ring([7.46,gallery],[5.24,gallery],soffit);
  ring([5.24,gallery],[4.87,gallery-.25],soffit);
  for(let i=decks+1;i<=levels;i++)slab(base+i*rise);
  // The roof is an open observation deck around a fluted mechanical crown.
  ring([5.32,roof],[0,roof],concrete);
  ring([4.05,roof],[4.05,roof+1.48],shade,pane,2);
  ring([4.28,roof+1.45],[4.28,roof+1.54],0xffc681,lamp,2);
  ring([4.32,roof+1.53],[4.32,roof+1.8],concrete,0,2);
  ring([4.32,roof+1.8],[2.1,roof+1.8],railing,0,2);
  ring([2.1,roof+1.8],[2.1,roof+2.55],soffit,0,2);
  ring([2.1,roof+2.55],[0,roof+2.55],shade,0,2);
  // Deep radial walls bridge the air gap. Their outside edges read as
  // thin vertical ribs continuing down into the open parking levels.
  for(let j=0;j<petals;j++){
    const a=TAU*j/petals,c=Math.cos(a),s=Math.sin(a);
    const t=points.length/3;
    for(const [r,d] of [[4.83,-.086],[6.35,-.086],[6.35,.086],[4.83,.086]]){
      for(const y of [.16,roof-.02]){
        points.push(r*s+d*c,y,r*c-d*s);
        color.setHex(r<5?soffit:concrete);
        colors.push(color.r,color.g,color.b);channels.push(j,0);
      }
    }
    for(let k=t;k<t+6;k+=2)index.push(k,k+2,k+1,k+1,k+2,k+3);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(channels,2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function createMarina(parent:THREE.Object3D,grid:AirGrid){
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.64,metalness:.09,side:THREE.DoubleSide});
  const storm={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.marinaNight=storm;
    const bridge='varying vec4 balcony;\n';
    shader.vertexShader=bridge+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      balcony=vec4(uv,(position.y-${base})/${rise},instanceMatrix[3].x);`);
    shader.fragmentShader=bridge+'uniform float marinaNight;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      float u=balcony.x,f=balcony.z,finish=floor(balcony.y+.5);
      float stripe=fract(f);
      float gate=fract(u*13.);
      float door=fract(u*3.);
      float arcade=fract(f-u/16.);
      vec2 aliasing=fwidth(vec2(u,f));
      float blend=1.-smoothstep(.12,.36,max(aliasing.x,aliasing.y));
      if(finish==2.){
        // Thin crossbars and pickets. Above the spiral the datum is level.
        float high=f<9.999?arcade:stripe;
        if(high<.254&&high>.036&&(gate>.079||blend<.25))discard;
        diffuseColor.rgb*=.41;
      }else if(finish==1.){
        vec2 cell=vec2(floor(u)+balcony.w,floor(f));
        float id=fract(sin(dot(cell,vec2(41.3,18.72)))*3989.61);
        float mullion=1.-smoothstep(.433,.47,abs(door-.5));
        float edges=smoothstep(.07,.16,stripe)*(1.-smoothstep(.78,.93,stripe));
        float curtain=smoothstep(.26,.31,abs(fract(u)-.5));
        float room=mix(.63,edges*mullion,blend);
        float dusk=.08+marinaNight*.92;
        float rim=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);
        diffuseColor.rgb*=.68+.61*room+.24*curtain;
        totalEmissiveRadiance+=vec3(.23,.316,.414)*(.12+rim*.61)*room;
        totalEmissiveRadiance+=mix(vec3(.92,.58,.29),vec3(.49,.68,.86),step(.88,id))*
          step(.57,id)*room*dusk*mix(.81,.33,curtain);
      }else if(finish==3.){
        float light=(1.-smoothstep(.013,.066,abs(arcade-.77)))*step(.15,fract(u))*step(fract(u),.85);
        totalEmissiveRadiance+=vec3(.75,.58,.43)*light*(.13+.77*marinaNight);
      }else if(finish==4.)totalEmissiveRadiance+=vec3(1.,.63,.24)*(.37+marinaNight*2.1);
      `);
  };
  const near=marinaSkin(true),far=marinaSkin(false);
  const mesh=new THREE.InstancedMesh(near,material,2);
  const m=new THREE.Matrix4();
  mesh.name='Marina City · twin petal galleries';
  mesh.userData.flightInstanceLimit=0;
  towers.forEach((x,i)=>{
    mesh.setMatrixAt(i,m.makeTranslation(x,0,z));
    // Nested strips approximate the curved rims and allow close passes
    // around the outside corners and above the narrower rooftop crown.
    for(const [r,y,h] of [[7.57,(roof+.56)/2,roof+.56],[4.34,roof+1.3,2.64]]){
      for(let j=-4;j<=4;j++){
        const d=2*r/9;
        const half=Math.sqrt(r*r-Math.max(0,Math.abs(j*d)-d/2)**2);
        grid.box(x+j*d,y,z,d,h,2*half);
      }
    }
  });
  reflectInRiver(mesh);parent.add(mesh);
  return (eye:THREE.Vector3,night:number,low:boolean)=>{
    storm.value=night;
    const distance=Math.hypot(eye.x+85,Math.max(0,eye.y-roof),eye.z-z);
    mesh.visible=distance<570;
    mesh.geometry=distance<(low?94:168)?near:far;
  };
}
