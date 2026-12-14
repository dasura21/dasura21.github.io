import {includeMirror,regionVisible} from './detail-view.ts';
import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';
import type { WorldAssets } from './assets.ts';

export interface RailRoute { halfStraight:number; radius:number; height:number; centerZ:number; centerX?:number; rotation?:number }
export const RAIL_LINES = [
  {name:'Blue Line',color:0x2185df,halfStraight:96,radius:12,height:12,centerX:0,centerZ:-30,rotation:0,speed:60,offset:0},
  {name:'Pink Line',color:0xe16ba5,halfStraight:55,radius:14,height:20,centerX:0,centerZ:10,rotation:0,speed:68,offset:70},
  {name:'Red Line',color:0xd33d42,halfStraight:58,radius:12,height:29,centerX:10,centerZ:-51,rotation:0,speed:76,offset:78},
] as const;
export const CAR_SPACING=9.9;
export const TUNNEL_RADIUS=2.6;
export const TUNNEL_RADIAL_SEGMENTS=12;
export const TUNNEL_SEGMENT_LENGTH=3;
export const railLength=(route:RailRoute)=>route.halfStraight*4+Math.PI*2*route.radius;

/** Exact arc-length stadium path; reused for track segments and every carriage. */
export function sampleRail(route:RailRoute,distance:number,out=new THREE.Vector3(),tangent=new THREE.Vector3()) {
  const straight=route.halfStraight*2,turn=Math.PI*route.radius,total=straight*2+turn*2;
  let d=((distance%total)+total)%total;
  if(d<straight){out.set(-route.halfStraight+d,route.height,route.radius);tangent.set(1,0,0);}
  else if((d-=straight)<turn){const a=d/route.radius;out.set(route.halfStraight+Math.sin(a)*route.radius,route.height,Math.cos(a)*route.radius);tangent.set(Math.cos(a),0,-Math.sin(a));}
  else if((d-=turn)<straight){out.set(route.halfStraight-d,route.height,-route.radius);tangent.set(-1,0,0);}
  else{d-=straight;const a=Math.PI+d/route.radius;out.set(-route.halfStraight+Math.sin(a)*route.radius,route.height,Math.cos(a)*route.radius);tangent.set(Math.cos(a),0,-Math.sin(a));}
  const angle=route.rotation??0,c=Math.cos(angle),s=Math.sin(angle),x=out.x,z=out.z,tx=tangent.x,tz=tangent.z;
  out.x=(route.centerX??0)+x*c+z*s;out.z=route.centerZ-x*s+z*c;
  tangent.set(tx*c+tz*s,0,-tx*s+tz*c);
  return {position:out,tangent};
}

/** The render mesh and the flight collision index must use the same piers. */
export function railSupports(line:RailRoute) {
  const supports:THREE.Vector3[]=[];
  const position=new THREE.Vector3(),tangent=new THREE.Vector3();
  for(let d=0;d<railLength(line);d+=24){
    sampleRail(line,d,position,tangent);
    if(position.z>=-12||position.z<=-48||(position.x>23&&position.x<39))continue;
    // Upper guideway piers must not cut through a lower line's clear tube.
    const crossesLower=RAIL_LINES.some(lower=>{
      if(lower.height>=line.height)return false;
      const dx=position.x-lower.centerX,dz=position.z-lower.centerZ;
      const c=Math.cos(lower.rotation),s=Math.sin(lower.rotation);
      const x=dx*c-dz*s,z=dx*s+dz*c;
      return Math.abs(Math.hypot(x-THREE.MathUtils.clamp(x,-lower.halfStraight,lower.halfStraight),z)-lower.radius)<TUNNEL_RADIUS+1.2;
    });
    if(!crossesLower)supports.push(position.clone());
  }
  return supports;
}

export function createTransit(scene:THREE.Scene,assets:WorldAssets){
  const root=new THREE.Group();root.name='Blue, Pink and Red elevated rail loops';scene.add(root);
  const deckMaterial=new THREE.MeshStandardMaterial({color:0x899394,roughness:.75,metalness:.2});
  const railMaterial=new THREE.MeshStandardMaterial({color:0x3e5058,roughness:.3,metalness:.8});
  const pierMaterial=new THREE.MeshStandardMaterial({color:0xa9ada2,roughness:.9});
  const box=new THREE.BoxGeometry(1,1,1),cylinder=new THREE.CylinderGeometry(.55,.75,1,8);
  const transform=new THREE.Object3D(),position=new THREE.Vector3(),tangent=new THREE.Vector3();
  const tubeMaterial=new THREE.MeshStandardMaterial({color:0xb5dae0,roughness:.12,metalness:.12,transparent:true,opacity:.085,depthWrite:false,side:THREE.DoubleSide});
  const hoopGeometry=new THREE.TorusGeometry(TUNNEL_RADIUS+.05,.04,4,20),zAxis=new THREE.Vector3(0,0,1);
  // Fresnel wrap makes the cylindrical shell visible from the banks. The
  // clear centre stays transparent enough to read the passing trains.
  const weather={value:0};
  tubeMaterial.forceSinglePass=true;
  tubeMaterial.onBeforeCompile=shader=>{
    shader.uniforms.tubeNight=weather;
    shader.fragmentShader='uniform float tubeNight;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float silhouette=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.2);
      diffuseColor.a=.105+.44*silhouette;
      outgoingLight+=mix(vec3(.24,.51,.63),vec3(.018,.23,.45),tubeNight)*silhouette;
      #include <opaque_fragment>`);
  };
  const guideLights:THREE.MeshStandardMaterial[]=[];
  const tracks=RAIL_LINES.map(line=>{
    const route:RailRoute=line;
    const lineMaterial=new THREE.MeshStandardMaterial({color:line.color,emissive:line.color,emissiveIntensity:.55,roughness:.45});
    guideLights.push(lineMaterial);
    const count=Math.ceil(railLength(route)/2.4),length=railLength(route)/count;
    const deck=new THREE.InstancedMesh(box,deckMaterial,count),rails=new THREE.InstancedMesh(box,railMaterial,count*2),edge=new THREE.InstancedMesh(box,lineMaterial,count*2);
    deck.name=`${line.name} continuous guideway`;deck.receiveShadow=true;
    for(let i=0;i<count;i++){
      sampleRail(route,(i+.5)*length,position,tangent);
      transform.position.copy(position);transform.position.y-=.42;transform.rotation.set(0,Math.atan2(tangent.x,tangent.z),0);transform.scale.set(3.5,.5,length+.08);transform.updateMatrix();deck.setMatrixAt(i,transform.matrix);
      for(let side=0;side<2;side++){
        transform.position.copy(position);transform.position.addScaledVector(new THREE.Vector3(tangent.z,0,-tangent.x),(side?1:-1)*1.04);
        transform.position.y-=.1;transform.scale.set(.09,.14,length+.08);transform.updateMatrix();rails.setMatrixAt(i*2+side,transform.matrix);
      }
      for(let side=0;side<2;side++){
        transform.position.copy(position);transform.position.addScaledVector(new THREE.Vector3(tangent.z,0,-tangent.x),(side?1:-1)*1.772);
        transform.position.y-=.38;
        transform.scale.set(.094,.139,length+.11);transform.updateMatrix();edge.setMatrixAt(i*2+side,transform.matrix);
      }
    }
    for(const mesh of [deck,rails,edge]){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();root.add(mesh);}
    // One clear tube per route, sharing material; thin instanced hoops make the
    // tunnel legible without opaque walls or an expensive refraction pass.
    class TunnelCurve extends THREE.Curve<THREE.Vector3>{
      constructor(){super();}
      getPoint(t:number,target=new THREE.Vector3()){
        sampleRail(route,t*railLength(route),target,tangent);target.y+=1.45;return target;
      }
    }
    const tunnel=new THREE.Mesh(new THREE.TubeGeometry(new TunnelCurve(),Math.ceil(railLength(route)/TUNNEL_SEGMENT_LENGTH),TUNNEL_RADIUS,TUNNEL_RADIAL_SEGMENTS,true),tubeMaterial);
    tunnel.name=`${line.name} clear tunnel`;root.add(tunnel);
    const hoopCount=Math.ceil(railLength(route)/12),hoops=new THREE.InstancedMesh(hoopGeometry,railMaterial,hoopCount);
    for(let i=0;i<hoopCount;i++){
      sampleRail(route,i*railLength(route)/hoopCount,position,tangent);
      transform.position.copy(position);transform.position.y+=1.45;transform.quaternion.setFromUnitVectors(zAxis,tangent);transform.scale.set(1,1,1);transform.updateMatrix();hoops.setMatrixAt(i,transform.matrix);
    }
    hoops.instanceMatrix.needsUpdate=true;hoops.computeBoundingSphere();root.add(hoops);
    const supports=railSupports(line);
    const piers=new THREE.InstancedMesh(cylinder,pierMaterial,supports.length);
    piers.name=`${line.name} guideway piers`;
    supports.forEach((p,i)=>{
      transform.position.set(p.x,(line.height-.8)/2,p.z);transform.rotation.set(0,0,0);transform.scale.set(1,line.height+.4,1);transform.updateMatrix();piers.setMatrixAt(i,transform.matrix);
    });
    piers.instanceMatrix.needsUpdate=true;piers.computeBoundingSphere();root.add(piers);
    return {route,line};
  });
  // The rails bound every train, coupling and trail. Leave half a
  // carriage at the bends, independent of the train's current phase.
  const envelope=includeMirror(new THREE.Box3().setFromObject(root).expandByScalar(CAR_SPACING*.5));
  let inRange=true;
  // Two reusable car shapes, instanced across all lines and both train ends.
  // Car shapes, LED strips and storm halos remain shared instance batches.
  assets.train.updateMatrixWorld(true);
  const fleet: {mesh:THREE.InstancedMesh;local:THREE.Matrix4;carIndices:number[]}[]=[];
  const leds:THREE.MeshBasicMaterial[]=[],halos:THREE.InstancedMesh[]=[],runningLights:THREE.MeshStandardMaterial[]=[];
  for(const [name,carIndices] of [['TrainLead',[0,2]],['TrainMiddle',[1]]] as const){
    const prototype=assets.train.getObjectByName(name);
    if(!prototype)throw new Error(`Train GLB is missing ${name}`);
    const inverse=prototype.matrixWorld.clone().invert();
    prototype.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const source=object.material as THREE.MeshStandardMaterial;
      const accent=source.name==='LineAccent',led=source.name==='LineLED',halo=source.name==='LEDHalo';
      const lamp=source.name==='Train running lights';
      const material=led||halo?new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false,transparent:halo,opacity:halo?0:1,depthWrite:!halo,blending:halo?THREE.AdditiveBlending:THREE.NormalBlending}):accent||lamp?source.clone():source;
      material.name=source.name;
      if(accent)(material as THREE.MeshStandardMaterial).color.set(0xffffff);
      if(led)leds.push(material as THREE.MeshBasicMaterial);
      if(lamp)runningLights.push(material as THREE.MeshStandardMaterial);
      const mesh=new THREE.InstancedMesh(object.geometry,material,RAIL_LINES.length*carIndices.length);
      mesh.name=`${name} fleet ${object.name}`;mesh.castShadow=!(led||halo);mesh.receiveShadow=!(led||halo);mesh.frustumCulled=false;
      if(halo){mesh.visible=false;halos.push(mesh);}
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if(accent||led||halo)for(let line=0;line<RAIL_LINES.length;line++)for(let car=0;car<carIndices.length;car++)mesh.setColorAt(line*carIndices.length+car,new THREE.Color(RAIL_LINES[line].color));
      root.add(mesh);fleet.push({mesh,local:new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld),carIndices:[...carIndices]});
    });
  }
  // Six accordion gangways, each with nine deforming rings. The end rings
  // follow actual car sockets, so bends never leave a floating coupling.
  const ringCount=9,ringSides=8,connectionCount=RAIL_LINES.length*2;
  const jointPositions=new Float32Array(connectionCount*ringCount*ringSides*3),jointIndices:number[]=[];
  for(let joint=0;joint<connectionCount;joint++)for(let ring=0;ring<ringCount-1;ring++)for(let side=0;side<ringSides;side++){
    const a=(joint*ringCount+ring)*ringSides+side,b=(joint*ringCount+ring)*ringSides+(side+1)%ringSides;
    jointIndices.push(a,b+ringSides,b,a,a+ringSides,b+ringSides);
  }
  const jointGeometry=new THREE.BufferGeometry();jointGeometry.setAttribute('position',new THREE.BufferAttribute(jointPositions,3).setUsage(THREE.DynamicDrawUsage));jointGeometry.setIndex(jointIndices);
  const joints=new THREE.Mesh(jointGeometry,new THREE.MeshStandardMaterial({color:0x343d42,roughness:.84}));
  joints.name='Flexible carriage gangways';joints.frustumCulled=false;joints.castShadow=true;joints.receiveShadow=true;root.add(joints);
  const rear=new THREE.Vector3(),front=new THREE.Vector3(),rearTangent=new THREE.Vector3(),frontTangent=new THREE.Vector3(),axis=new THREE.Vector3(),centre=new THREE.Vector3();
  const ringShape=[[-.60,-1.0],[.60,-1.0],[.78,-.78],[.78,.78],[.60,1.0],[-.60,1.0],[-.78,.78],[-.78,-.78]];
  // Short exposure ribbons follow the actual rail, never blur the main view.
  const trailSteps=24,trailPositions=new Float32Array(3*2*(trailSteps+1)*2*3),trailColors=new Float32Array(3*2*(trailSteps+1)*2*4),trailIndices:number[]=[];
  for(let line=0;line<3;line++)for(let side=0;side<2;side++)for(let step=0;step<=trailSteps;step++){
    const color=new THREE.Color(RAIL_LINES[line].color),base=((line*2+side)*(trailSteps+1)+step)*2;
    for(let edge=0;edge<2;edge++){const i=(base+edge)*4;trailColors.set([color.r,color.g,color.b,(1-step/trailSteps)**1.5],i);}
    if(step<trailSteps)trailIndices.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  const trailGeometry=new THREE.BufferGeometry();trailGeometry.setAttribute('position',new THREE.BufferAttribute(trailPositions,3).setUsage(THREE.DynamicDrawUsage));trailGeometry.setAttribute('color',new THREE.BufferAttribute(trailColors,4));trailGeometry.setIndex(trailIndices);
  const trailMaterial=new THREE.MeshBasicMaterial({color:0xffffff,vertexColors:true,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false});
  const trails=new THREE.Mesh(trailGeometry,trailMaterial);trails.name='Rail-following neon exposure trails';trails.frustumCulled=false;root.add(trails);
  let stormLevel=0,reduced=false;
  const trailVisibility=()=>{trails.visible=stormLevel>.02&&!reduced;trailMaterial.opacity=stormLevel*.72;};
  const matrix=new THREE.Matrix4();
  reflectInRiver(root);
  const carPoses=Array.from({length:RAIL_LINES.length*3},()=>new THREE.Matrix4());
  return {
    setReducedMotion(value:boolean){reduced=value;trailVisibility();},
    setMood(storm:number){
      const blend=THREE.MathUtils.clamp(storm,0,1);stormLevel=blend;weather.value=blend;trailVisibility();
      for(const led of leds)led.color.setScalar(1.2+blend*2.8);
      for(const halo of halos){halo.visible=blend>.02;const material=halo.material as THREE.MeshBasicMaterial;material.opacity=blend*.20;material.color.setScalar(2.3);}
      for(const light of runningLights)light.emissiveIntensity=3+blend*4;
      for(const light of guideLights)light.emissiveIntensity=.43+blend*3.91;
    },
    prepareView(view:THREE.Frustum|null,eye:THREE.Vector3){
      root.visible=inRange&&regionVisible(view,envelope,eye);
    },
    update(time:number,_dt:number,view:THREE.Vector3){
      inRange=Math.abs(view.x)<720;
      root.visible=inRange;
      if(!root.visible)return;
    for(let lineIndex=0;lineIndex<tracks.length;lineIndex++){
      const {route,line}=tracks[lineIndex];
      for(let car=0;car<3;car++){
        sampleRail(route,time*line.speed+line.offset-car*CAR_SPACING,position,tangent);
        transform.position.copy(position);transform.rotation.set(0,Math.atan2(tangent.x,tangent.z)+(car===2?Math.PI:0),0);transform.scale.set(1,1,1);transform.updateMatrix();
        carPoses[lineIndex*3+car].copy(transform.matrix);
      }
    }
    for(const batch of fleet){
      for(let lineIndex=0;lineIndex<tracks.length;lineIndex++){
        for(let j=0;j<batch.carIndices.length;j++){
          const carIndex=batch.carIndices[j];
          matrix.multiplyMatrices(carPoses[lineIndex*3+carIndex],batch.local);batch.mesh.setMatrixAt(lineIndex*batch.carIndices.length+j,matrix);
        }
      }
      batch.mesh.instanceMatrix.needsUpdate=true;
    }
    for(let lineIndex=0;lineIndex<RAIL_LINES.length;lineIndex++){
      const line=RAIL_LINES[lineIndex],distance=time*line.speed+line.offset;
      for(let joint=0;joint<2;joint++){
        sampleRail(line,distance-joint*CAR_SPACING,rear,rearTangent);rear.addScaledVector(rearTangent,-4.64);rear.y+=1.5;
        sampleRail(line,distance-(joint+1)*CAR_SPACING,front,frontTangent);front.addScaledVector(frontTangent,joint===0?4.54:4.64);front.y+=1.5;
        for(let ring=0;ring<ringCount;ring++){
          const t=ring/(ringCount-1),fold=ring%2?.97:1;
          centre.lerpVectors(rear,front,t);axis.lerpVectors(rearTangent,frontTangent,t).normalize();
          for(let side=0;side<ringSides;side++){
            const [x,y]=ringShape[side],index=(((lineIndex*2+joint)*ringCount+ring)*ringSides+side)*3;
            jointPositions[index]=centre.x+axis.z*x*fold;
            jointPositions[index+1]=centre.y+y*fold;
            jointPositions[index+2]=centre.z-axis.x*x*fold;
          }
        }
      }
    }
    jointGeometry.attributes.position.needsUpdate=true;jointGeometry.computeVertexNormals();
    if(trails.visible){
      for(let line=0;line<RAIL_LINES.length;line++)for(let side=0;side<2;side++)for(let step=0;step<=trailSteps;step++){
        const route=RAIL_LINES[line],distance=time*route.speed+route.offset-2*CAR_SPACING-4.6-step/trailSteps*route.speed*.55;
        sampleRail(route,distance,position,tangent);
        for(let edge=0;edge<2;edge++){
          const i=(((line*2+side)*(trailSteps+1)+step)*2+edge)*3;
          trailPositions[i]=position.x+tangent.z*(side?1:-1)*1.47;
          trailPositions[i+1]=position.y+1.07+(edge?1:-1)*.085;
          trailPositions[i+2]=position.z-tangent.x*(side?1:-1)*1.47;
        }
      }
      trailGeometry.attributes.position.needsUpdate=true;
    }
  }};
}
