import {developed} from './streets.ts';
import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';

// Distant city blocks frame the view from the drone. One instanced mesh covers
// both banks. Only the columns outside the view recycle as the player travels.
export function createOuterSkyline(parent:THREE.Object3D,setBounds?:(blocks:THREE.InstancedMesh)=>void){
  const columns=31,rows=16,spacing=52;
  const material=new THREE.MeshStandardMaterial({color:0x889098,roughness:.67});
  const storm={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.cityNight=storm;
    const varyings='varying vec3 districtWorld; varying vec3 districtLocal; flat varying vec3 districtSize;\n';
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      districtWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
      districtSize=vec3(instanceMatrix[0].x,instanceMatrix[1].y,instanceMatrix[2].z);
      districtLocal=(transformed+.5)*districtSize;`);
    shader.fragmentShader=varyings+'uniform float cityNight;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float wall=step(.0001,fwidth(districtLocal.y));
      float height=districtLocal.y;
      float edgeY=districtSize.y-height;
      float block=fract(sin(dot(floor(districtSize.xz*10.),vec2(54.3,77.5)))*4375.1);
      float seed=fract(dot(districtSize.xz,vec2(1.4,3.3)));
      vec2 frontage=vec2(districtWorld.x+districtWorld.z,districtLocal.y)/vec2(1.85+1.8*block,3.33);
      vec2 xy=abs(fract(frontage)-.5);
      vec2 delta=fwidth(frontage);
      float lod=1.-smoothstep(.27,.92,max(delta.x,delta.y));
      float pane=(1.-smoothstep(.352,.452,xy.x))*(1.-smoothstep(.22+block*.087,.37,xy.y));
      float lit=step(.835,fract(sin(dot(floor(frontage),vec2(12.3,45.7)))*4375.1));
      float windows=mix(.54,pane,lod)*wall*smoothstep(.14,.7,edgeY);
      float jamb=1.-smoothstep(.016,.052,abs(fract(frontage.x*.5)-.5));
      float reveal=1.-smoothstep(.0,.25,xy.y);
      vec3 brick=mix(vec3(.92,.762,.56),vec3(.293,.435,.53),seed);
      vec3 glass=mix(vec3(.09,.17,.192),vec3(.32,.447,.518),block);
      float reflection=fract(sin(floor(frontage.x*.154)*87.3)*729.932);
      float sky=smoothstep(8.+reflection*23.,8.4+reflection*23.,height);
      diffuseColor.rgb*=mix(brick,glass*(.51+.71*sky),windows)*(1.-.17*lod*jamb*wall);
      diffuseColor.rgb*=mix(.43,1.,smoothstep(0.,4.6,height));
      vec3 lamp=mix(vec3(.71,.4,.19),vec3(.086,.434,.695),step(.685,block));
      totalEmissiveRadiance+=windows*(.62+.38*reveal)*cityNight*mix(.12,lit,lod)*lamp;
      float rim=(1.-smoothstep(.04,.24,abs(edgeY-.46)))*step(.7,seed)*wall*lod;
      totalEmissiveRadiance+=lamp*rim*cityNight*(.52+.72*block);
      // Pavers and solar collectors break up the view straight down.
      vec2 border=min(districtLocal.xz,districtSize.xz-districtLocal.xz);
      vec2 solar=abs(fract(districtWorld.xz/vec2(1.1,2.04))-.5);
      float cells=(1.-smoothstep(.397,.475,max(solar.x,solar.y)))*lod;
      float roof=1.-wall;
      float edge=min(border.x,border.y);
      float collector=step(1.45,edge)*step(.56,seed)*roof;
      diffuseColor.rgb*=1.-.50*collector*cells-.30*roof*(1.-smoothstep(.28,.45,edge));`);
  };
  const blocks=new THREE.InstancedMesh(new THREE.BoxGeometry(),material,columns*rows*3);
  blocks.name='Distant Chicago blocks';blocks.receiveShadow=false;parent.add(blocks);
  reflectInRiver(blocks);
  const transform=new THREE.Object3D(),tone=new THREE.Color();
  let last=Infinity;
  function sample(x:number,z:number){const n=Math.sin(x*31.7+z*77.3)*43758.54;return n-Math.floor(n);}
  function section(x:number,base:number,z:number,w:number,h:number,d:number){
    transform.position.set(x,base+h/2,z);
    transform.scale.set(w,h,d);transform.updateMatrix();
    blocks.setMatrixAt(blocks.count,transform.matrix);
    blocks.setColorAt(blocks.count++,tone);
  }
  return (x:number,night:number)=>{
    storm.value=night;
    const cell=Math.round(x/spacing);
    if(last===cell)return;
    last=cell;blocks.count=0;
    for(let i=0;i<columns;i++)for(let row=0;row<rows;row++){
      const col=cell+i-15,n=sample(col,row+1),k=sample(col+3,row+12);
      const depth=row%8,centre=col*spacing+(k-.5)*3.4,z=row<8?92+depth*55:-240-depth*55;
      const w=18+21*k,d=19+18*n;
      if(developed(centre,z,w/2,d/2))continue;
      // A second row of taller buildings softens the transition to the
      // distant silhouettes when a pilot climbs above the central district.
      const h=depth===0?12+60*n*n:26+72*k+78*n*n+(depth>2?14:0);
      tone.setRGB(.64+.31*n,.65+.28*k,.64+.25*k);
      section(centre,-.19,z,w,h,d);
      if(n<.15)continue;
      tone.multiplyScalar(.79);
      const crown=2.6+Math.floor(n*3)*3.33;
      section(centre,h-.2,z,w*(.47+k*.34),crown,d*(.57+n*.26));
      if(k>.57)section(centre,h+crown-.21,z,w*.32,2.41+n*5,d*.37);
    }
    blocks.instanceMatrix.needsUpdate=true;blocks.instanceColor!.needsUpdate=true;blocks.computeBoundingSphere();
    setBounds?.(blocks);
  };
}
