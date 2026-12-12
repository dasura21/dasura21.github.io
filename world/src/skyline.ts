import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';

// Distant city blocks frame the view from the drone. One instanced mesh covers
// both banks. Only the columns outside the view recycle as the player travels.
export function createOuterSkyline(parent:THREE.Object3D,setBounds?:(blocks:THREE.InstancedMesh)=>void){
  const columns=27,rows=8,spacing=52;
  const material=new THREE.MeshStandardMaterial({color:0x798687,roughness:.77});
  const storm={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.cityNight=storm;
    shader.vertexShader='varying vec3 districtWorld;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      districtWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
    shader.fragmentShader='varying vec3 districtWorld; uniform float cityNight;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 frontage=vec2(districtWorld.x+districtWorld.z,districtWorld.y)/vec2(4.0,3.6);
      vec2 edge=abs(fract(frontage)-.5);
      float pane=(1.-smoothstep(.27,.39,edge.x))*(1.-smoothstep(.24,.38,edge.y));
      float wall=step(.001,fwidth(districtWorld.y));
      float lit=step(.81,fract(sin(dot(floor(frontage),vec2(12.3,45.7)))*4375.1));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.33,.43,.48),wall*pane);
      diffuseColor.rgb+=vec3(.12,.15,.18)*lit*pane*wall*cityNight;
      totalEmissiveRadiance+=mix(vec3(.64,.35,.14),vec3(.04,.34,.56),step(.68,fract(frontage.x*.037)))*lit*pane*wall*cityNight;`);
  };
  const blocks=new THREE.InstancedMesh(new THREE.BoxGeometry(),material,columns*rows);
  blocks.name='Distant Chicago blocks';blocks.receiveShadow=false;parent.add(blocks);
  reflectInRiver(blocks);
  const transform=new THREE.Object3D(),tone=new THREE.Color();
  let last=Infinity;
  function sample(x:number,z:number){const n=Math.sin(x*31.7+z*77.3)*43758.54;return n-Math.floor(n);}
  return (x:number,night:number)=>{
    storm.value=night;
    const cell=Math.round(x/spacing);
    if(last===cell)return;
    last=cell;
    for(let i=0;i<columns;i++)for(let row=0;row<rows;row++){
      const col=cell+i-13,n=sample(col,row+1),k=sample(col+3,row+12);
      const h=10+48*n*n+(row%4===3?30*k:0);
      transform.position.set(col*spacing+(k-.5)*12,h/2-.19,row<4?92+row*55:-240-(row-4)*55);
      transform.scale.set(18+21*k,h,19+18*n);transform.updateMatrix();
      const j=i*rows+row;blocks.setMatrixAt(j,transform.matrix);
      tone.setRGB(.64+.31*n,.65+.28*k,.64+.25*k);blocks.setColorAt(j,tone);
    }
    blocks.instanceMatrix.needsUpdate=true;blocks.instanceColor!.needsUpdate=true;blocks.computeBoundingSphere();
    setBounds?.(blocks);
  };
}
