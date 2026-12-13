import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {samplePace,targetLap} from './pace.ts';
import type {Attempt} from './circuit.ts';
import type {Point} from './missions.ts';

/** Reuse the player's actual body stampings. Only the outer skin, tire
 * shoulders and lighting are needed for a hologram. The close-up mask
 * shares the same geometry and drops out beyond a block. */
function echoOf(asset:THREE.Group){
  const pieces:THREE.BufferGeometry[]=[];
  asset.updateMatrixWorld(true);
  // A smooth cap reads as a spinning rim without copying all 40 spokes.
  for(const hub of ['FrontLeft','FrontRight','RearLeft','RearRight']){
    const cap=new THREE.CylinderGeometry(.273,.273,.27,20).rotateZ(Math.PI/2);
    cap.deleteAttribute('uv');
    cap.applyMatrix4(asset.getObjectByName(hub)!.matrixWorld);
    cap.setAttribute('lightLevel',new THREE.BufferAttribute(new Float32Array(cap.attributes.position.count).fill(.09),1));
    pieces.push(cap);
  }
  asset.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh))return;
    const name=obj.material.name;
    const trim=name==='Carbon trim'&&obj.parent?.name==='Coachwork';
    if(obj.parent===asset||!trim&&!['Velocity enamel','Solar glazing','Tail ribbon','Running lights','Performance rubber'].includes(name))return;
    const g=obj.geometry.clone() as THREE.BufferGeometry;
    for(const key of Object.keys(g.attributes))if(key!=='position'&&key!=='normal')g.deleteAttribute(key);
    g.applyMatrix4(obj.matrixWorld);
    const amount=trim?.24:name==='Velocity enamel'?.57:name==='Solar glazing'?.25:name==='Performance rubber'?.39:1.5;
    g.setAttribute('lightLevel',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(amount),1));
    pieces.push(g);
  });
  const geometry=mergeGeometries(pieces);
  for(const g of pieces)g.dispose();
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{fade:{value:1}},
    vertexShader:`
      attribute float lightLevel;
      varying float level;
      varying vec3 gaze;
      varying vec3 surface;
      varying float y;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gaze=-eye.xyz;
        surface=normalMatrix*normal;
        level=lightLevel;
        y=position.y;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float fade;
      varying float level;
      varying vec3 gaze;
      varying vec3 surface;
      varying float y;
      void main(){
        float rim=1.-abs(dot(normalize(gaze),normalize(surface)));
        float scan=.5+.5*cos(76.*y)*(1.-smoothstep(.015,.065,fwidth(y)));
        float hot=smoothstep(.64,1.27,level+.57*rim);
        vec3 orange=mix(vec3(.61,.078,.014),vec3(1.,.41,.058),rim);
        vec3 col=mix(orange,vec3(1.,.88,.48),hot);
        col*=mix(.22,1.,smoothstep(.04,.49,level));
        gl_FragColor=vec4(col,fade*min(1.,.23+.43*level+.16*scan+.36*rim));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Rafa · time trial projection';mesh.renderOrder=2;
  // Resolve the nearest surface first. Otherwise the far wheels are
  // visible through the trunk when looking straight down the grid.
  const mask=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:true,colorWrite:false
  }));
  mask.name='Rafa · silhouette';mask.renderOrder=1.9;mesh.add(mask);
  return mesh;
}

export function createPaceCar(scene:THREE.Scene,asset:THREE.Group){
  let car:ReturnType<typeof echoOf>|undefined;
  return (player:Point,attempt?:Attempt,observer?:THREE.Vector3)=>{
    if(!attempt?.playing||attempt.id!==0||attempt.time>targetLap(attempt.expert)+1){
      if(car)car.visible=false;
      return;
    }
    if(!car){car=echoOf(asset);scene.add(car);}
    const t=attempt.time;
    car.rotation.y=Math.PI-samplePace(t,attempt.expert,car.position);
    car.position.y=.02;
    const dx=car.position.x-player.x,dz=car.position.z-player.z;
    // Fade when overlapped, never obscure the chase or hood camera.
    const distance=Math.hypot(dx,dz);
    const opacity=THREE.MathUtils.smoothstep(distance,2.61,4.55)
      *(observer?THREE.MathUtils.smoothstep(car.position.distanceTo(observer),2.95,5.3):1)
      *(1-THREE.MathUtils.smoothstep(t,targetLap(attempt.expert),targetLap(attempt.expert)+1));
    car.material.uniforms.fade.value=opacity;
    car.visible=opacity>0&&distance<182;
    car.children[0].visible=distance<48;
    return car.position;
  };
}
