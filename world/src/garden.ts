import type {Sightline} from './sightline.ts';
import * as THREE from 'three';
import {TAU,type cluster} from './scenery.ts';

type Parts=ReturnType<typeof cluster>;
const rows=[10,8,6,4];
const colours=[0x297d79,0x41b5a0,0xffaf55,0xff7550];
const counts=rows.reduce((sum,n)=>sum+n,0);

// A rolled metal leaf with a fluted spine, turned edges and a curled tip.
// The same surface is driven by 28 hinges in four concentric whorls.
function blade(){
  const surface=new THREE.PlaneGeometry(1,1,8,15);
  const {position,uv}=surface.attributes;
  for(let i=0;i<position.count;i++){
    const t=uv.getY(i),s=uv.getX(i)*2-1;
    const swell=Math.sin(t*Math.PI)**.78;
    const width=.015+.082*(1-t)+.392*swell;
    const curl=.34*swell-.22*t**3;
    const fold=.09*s*s+.034*Math.exp(-s*s*44)+.018*Math.cos(s*14);
    position.setXYZ(i,s*width,t*2.29,curl+fold*swell);
  }
  surface.computeVertexNormals();
  return surface;
}
export function createGarden(scene:THREE.Scene,base:Parts,sightline?:Sightline){
  const steel=0x324257,bronze=0xc88848,trim=0xf6c687;
  // A recessed drum carries the spindle. All the moving surfaces clear
  // head height even when a visitor walks under the outermost petals.
  base.add('rod',steel,11,.091,-57,2.3,.18,2.3);
  base.add('rod',0x546465,11,.373,-57,2.15,.41,2.15);
  base.add('rod',bronze,11,.618,-57,2.23,.095,2.23);
  base.add('rod',steel,11,.718,-57,2.08,.105,2.08);
  base.add('ring',trim,11,.787,-57,1.93,1.93,.74,Math.PI/2);
  base.add('rod',steel,11,1.47,-57,.49,1.53,.49);
  for(let i=0;i<20;i++){
    const a=TAU*(i+.5)/20,c=Math.cos(a),s=Math.sin(a);
    base.add('block',bronze,11+s*1.066,.368,-57+c*1.066,.068,.393,.057,0,a);
    if(i%2)continue;
    base.strut(i%4===1?bronze:trim,[11+.64*s,.75,-57+.64*c],[11+.20*s,1.92,-57+.20*c],.084);
    base.add('light',0xffbd62,11+s*.8,.78,-57+c*.8,.06,.019,.126,0,a);
  }
  for(let i=0;i<3;i++)base.add('rod',i===1?steel:bronze,11,2.03+.143*i,-57,.67+.16*i,.142,.67+.16*i);
  base.shadow(11,-57,5.6,4.16,.63);
  const finish=new THREE.Vector3(); // activation, rain, perfect score
  const metal=new THREE.MeshStandardMaterial({metalness:.53,roughness:.28,side:THREE.DoubleSide});
  metal.onBeforeCompile=shader=>{
    shader.uniforms.finish={value:finish};
    shader.vertexShader='varying vec2 leaf;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      leaf=uv;
    `);
    shader.fragmentShader='varying vec2 leaf;uniform vec3 finish;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float t=leaf.y,edge=abs(leaf.x*2.-1.);
      float rim=smoothstep(.87,.96,edge);
      float rib=1.-smoothstep(.006,.044,edge);
      float etch=.5+.5*cos(65.*edge+6.*t);
      vec3 gold=vec3(1.,.52,.135);
      vec3 body=mix(diffuseColor.rgb,gold,finish.z*.84);
      vec3 led=mix(body,body.g>body.r?vec3(.05,.94,1.):vec3(1.,.08,.46),finish.y);
      led=mix(led,gold,finish.z);
      diffuseColor.rgb=mix(body*(.43+t*.81+.09*etch),gold,.88*max(rim,rib));
      totalEmissiveRadiance+=led*(.026+finish.x*(.10+.36*finish.y))*(.33+t);
      totalEmissiveRadiance+=mix(gold,led,.77)*(rib+rim+smoothstep(.85,1.,t))*(.15+finish.x*(.65+finish.y*1.65));
    `);
  };
  sightline?.guard(metal,true);
  const flowers=new THREE.InstancedMesh(blade(),metal,counts);
  flowers.name='Sol · River lotus';
  flowers.position.set(11,0,-57);
  flowers.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,3.34,0),3);
  flowers.castShadow=true;flowers.receiveShadow=true;
  flowers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const hub=new THREE.Object3D(),tint=new THREE.Color();
  for(let row=0,i=0;row<rows.length;row++)for(let j=0;j<rows[row];j++){
    flowers.setColorAt(i++,tint.set(colours[row]).multiplyScalar(j%2?.8:1));
  }
  scene.add(flowers);
  const states=[0,0,0,0];
  let initialized=false;
  return (lights:Parts,time:number,dt:number,open:number,storm:number,gold:boolean,instant:boolean,near:boolean)=>{
    flowers.visible=near;
    if(!near){initialized=false;return;}
    const full=open===1;
    finish.set(open,storm,gold?1:0);
    const pulse=full?Math.sin(time*1.2)*.044:0;
    const light=gold?0xffba46:storm>.5?0x88efff:0xffd769;
    lights.add('ball',light,11,2.63,-57,.91,.95,.91);
    lights.glow(light,11,2.87,-57,1.68,1.86,.56+.32*open);
    for(let row=0,i=0;row<rows.length;row++){
      const goal=open*rows.length>row?1:0;
      const spread=states[row]=instant||!initialized?goal:THREE.MathUtils.damp(states[row],goal,4.5,dt);
      const level=2.49+.157*row;
      const lean=.30-.048*row+spread*(1.11-.176*row);
      const length=1-row*.118,r=.32-row*.071;
      for(let j=0;j<rows[row];j++){
        const yaw=TAU*j/rows[row]+row*.46+open*.19*Math.sin(time*.38+row*.64);
        hub.position.set(r*Math.sin(yaw),level,r*Math.cos(yaw));
        hub.scale.set(1-row*.057,length,length);
        hub.rotation.set(lean+pulse*Math.cos(yaw*2+time),yaw,.068,'YXZ');
        hub.updateMatrix();
        flowers.setMatrixAt(i++,hub.matrix);
      }
      const lamp=goal?light:0x476572;
      lights.add('ring',lamp,11,1.96-row*.15,-57,.712+row*.10,.712+row*.10,.83,Math.PI/2);
    }
    initialized=true;flowers.instanceMatrix.needsUpdate=true;
  };
}
