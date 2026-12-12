import * as THREE from 'three';
import type { WorldAssets } from './assets.ts';
import { cluster } from './scenery.ts';
import type { CollisionBox } from './contracts.ts';

export interface RoadVehicle {
  kind: 'cybercab' | 'semi' | 'cybertruck';
  x: number;
  lane: number;
  direction: 1 | -1;
  speed: number;
  length: number;
  /** Actual speed; `speed` is the free-flow target. */
  velocity?: number;
  requestedStop?: boolean;
  /** Road distance before any district recentering, in metres. */
  odometer?: number;
}
export const TRAFFIC_RADIUS = 720;
const trafficRadius = TRAFFIC_RADIUS;
const trafficSpan = trafficRadius * 2;
const gap = 3;

// Chicago right-hand traffic: eastbound uses the southern lane (+Z).
export function createTrafficState(): RoadVehicle[] {
  const block:RoadVehicle[]=[
    { kind: 'cybercab', x: -65, lane: 22, direction: 1, speed: 6.7, length: 4.7 },
    { kind: 'cybercab', x: 4, lane: 22, direction: 1, speed: 6.4, length: 4.7 },
    { kind: 'semi', x: 65, lane: 22, direction: 1, speed: 5.2, length: 17.7 },
    { kind: 'cybertruck', x: 125, lane: 22, direction: 1, speed: 6.5, length: 5.70 },
    { kind: 'cybercab', x: -120, lane: 15.5, direction: -1, speed: 6.5, length: 4.7 },
    { kind: 'semi', x: -40, lane: 15.5, direction: -1, speed: 5.2, length: 17.7 },
    { kind: 'cybercab', x: 45, lane: 15.5, direction: -1, speed: 6.7, length: 4.7 },
  ];
  // Keep traffic arriving after the first convoy leaves the Riverwalk.
  // The unbroken 1,440 m circuit recycles only past the camera's far plane.
  const crews=[0,1,-1,2,-2,-3];
  return crews.flatMap((district,k)=>block.map((v,i)=>{
    const phase=v.x+district*trafficSpan/crews.length+(k?11*Math.sin(i+k*32):0);
    const x=phase< -trafficRadius?phase+trafficSpan:phase;
    return {...v,x};
  }));
}

export const FLEET_DETAIL_RADIUS=126;

// Only complete circuits are added. Relative lane order, wheel phase and
// velocities survive a camera cut between distant districts.
export function centerTraffic(vehicles:readonly RoadVehicle[],focusX:number){
  for(const vehicle of vehicles){
    const x=vehicle.x-focusX;
    if(x>trafficRadius)vehicle.x-=Math.ceil((x-trafficRadius)/trafficSpan)*trafficSpan;
    else if(x< -trafficRadius)vehicle.x+=Math.ceil((-x-trafficRadius)/trafficSpan)*trafficSpan;
  }
}

const trafficClocks = new WeakMap<RoadVehicle[], number>();
/** Fixed-step longitudinal following: full vehicle bounds, time gaps and smooth queues. */
export function stepTraffic(vehicles: RoadVehicle[], dt: number, player: { x: number; z: number },focusX=player.x) {
  const fixedStep=1/120;
  let remaining=(trafficClocks.get(vehicles)??0)+Math.min(.05,Math.max(0,dt));
  while(remaining+1e-9>=fixedStep){
    const moves=vehicles.map((vehicle,index)=>{
      const current=vehicle.velocity??vehicle.speed;
      const acceleration=vehicle.kind==='semi'?.9:1.8, braking=vehicle.kind==='semi'?2.2:3.5;
      let target=vehicle.requestedStop?0:vehicle.speed,clearance=Infinity;
      const follow=(available:number,leaderSpeed:number)=>{
        clearance=Math.min(clearance,Math.max(0,available));
        // Reserve a time gap in addition to the static bumper clearance. The
        // square-root term begins braking early instead of snapping at the nose.
        const reaction=1.2;
        const safe=-braking*reaction+Math.sqrt((braking*reaction)**2+2*braking*Math.max(0,available)+leaderSpeed**2);
        target=Math.min(target,Math.max(0,safe));
      };
      for(let j=0;j<vehicles.length;j++){
        if(j===index)continue;
        const other=vehicles[j];if(other.lane!==vehicle.lane||other.direction!==vehicle.direction)continue;
        const ahead=((other.x-vehicle.x)*vehicle.direction+trafficSpan)%trafficSpan;
        follow(ahead-(vehicle.length+other.length)/2-gap,other.velocity??other.speed);
      }
      const offset=player.x-vehicle.x;
      const pedestrianAhead=(offset-trafficSpan*Math.round(offset/trafficSpan))*vehicle.direction;
      // Yield before a visitor reaches the lane, including the full truck width.
      if(Math.abs(player.z-vehicle.lane)<3.1&&pedestrianAhead>-vehicle.length/2-1)
        follow(pedestrianAhead-vehicle.length/2-1.3,0);
      const next=current+THREE.MathUtils.clamp(target-current,-braking*fixedStep,acceleration*fixedStep);
      const distance=Math.min(clearance,Math.max(0,(current+next)*.5*fixedStep));
      return {distance,velocity:distance+1e-8<(current+next)*.5*fixedStep?0:next};
    });
    vehicles.forEach((vehicle,index)=>{
      const {distance,velocity}=moves[index];
      vehicle.x+=distance*vehicle.direction;
      vehicle.velocity=velocity;
      vehicle.odometer=(vehicle.odometer??0)+distance;
    });
    remaining-=fixedStep;
  }
  centerTraffic(vehicles,focusX);
  trafficClocks.set(vehicles,Math.max(0,remaining));
}

export const VEHICLE_DISPLAYS = [
  {kind:'cybertruck' as const,x:38,z:3.0,entryOffset:.05,direction:1 as const,length:5.70,height:1.85},
  {kind:'semi' as const,x:71.5,z:2.7,entryOffset:-5.45,direction:-1 as const,length:17.7,height:4.25},
];

/** Blender bakes each marked wheel vertex's hub height, longitudinal offset and
 * inverse radius. Rotate those details within their existing material batch. */
function createWheelBatch(source: THREE.Mesh, count: number) {
  const geometry = source.geometry.clone();
  const travel = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  travel.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('wheelTravel', travel);
  const material = (source.material as THREE.MeshStandardMaterial).clone();
  material.onBeforeCompile = shader => {
    shader.vertexShader = `attribute vec3 _axle;
      attribute float wheelTravel;
      ` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        mat2 roll = mat2(1.);
        if (_axle.z > 0.) {
          float angle = wheelTravel * _axle.z;
          float c = cos(angle), s = sin(angle);
          roll = mat2(c, s, -s, c);
          objectNormal.yz = roll * objectNormal.yz;
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (_axle.z > 0.) transformed.yz = _axle.xy + roll * (transformed.yz - _axle.xy);`);
  };
  return {geometry, material, travel};
}

// Window reflections project the view ray onto the two actual street walls
// and a distant cross-wall. Translation changes the reflected building and
// the window grid, without a cube camera or screen-space history buffer.
function streetFinish(material:THREE.MeshStandardMaterial,wet:{value:number},glass:boolean){
  const previous=material.onBeforeCompile;
  const cache=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>cache+(glass?'·city-glass':'·clearcoat');
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer);
    shader.uniforms.roadWet=wet;
    shader.fragmentShader='uniform float roadWet;\n'+shader.fragmentShader
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 eyeRay=-normalize(vViewPosition);
        vec3 worldDir=inverseTransformDirection(reflect(eyeRay,normal),viewMatrix);
        vec3 carPos=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        float wall=worldDir.z>0.?32.:-73.;
        float path=min(86.,abs(wall-carPos.z)/max(.01,abs(worldDir.z)));
        vec3 hit=carPos+path*worldDir;
        float scaleX=smoothstep(64.,85.,path);
        vec2 tiles=vec2(mix(hit.x,hit.z+carPos.x*.11,scaleX),hit.y)*vec2(.37,.33);
        vec2 id=floor(tiles);
        float tower=fract(sin(floor(tiles.x/9.1)*73.21)*234.27);
        float sky=smoothstep(9.+tower*13.,9.5+tower*13.,tiles.y);
        vec2 pane=abs(fract(tiles)-.5);
        vec2 deriv=fwidth(tiles);
        float aliasFade=1.-smoothstep(.28,.78,max(deriv.x,deriv.y));
        float lights=(1.-smoothstep(.35,.44,pane.x))*(1.-smoothstep(.28,.42,pane.y))*aliasFade;
        float lamp=fract(sin(dot(id,vec2(34.7,78.3)))*248.93);
        vec3 sunGlass=mix(vec3(.026,.042,.06),vec3(.155,.24,.335),sky);
        sunGlass+=vec3(.16,.154,.126)*(.4+.6*lamp)*lights*(1.-sky);
        vec3 nightGlass=mix(vec3(.009,.016,.041),vec3(.075,.114,.204),sky);
        nightGlass+=mix(vec3(.78,.33,.114),vec3(.18,.43,.76),step(.6,tower))*
          lights*step(.63,lamp)*(1.-sky)*.5;
        float signLine=(1.-smoothstep(.06,.215,abs(tiles.y-1.41)))*aliasFade;
        nightGlass+=signLine*mix(vec3(.25,.87,1.),vec3(1.,.15,.42),step(.48,tower));
        float glaze=pow(1.-abs(dot(eyeRay,normal)),3.);
        vec3 image=mix(sunGlass,nightGlass,roadWet)*smoothstep(-.16,.09,worldDir.y);
        totalEmissiveRadiance+=image*${glass?'(.66+.41*glaze)':'(.074+.275*glaze+.042*roadWet)'};
      `);
  };
}

/** Parked exhibits share the same mesh batches as road traffic. Only their hinges move. */
export function createTraffic(scene: THREE.Scene, assets: WorldAssets) {
  const vehicles = createTrafficState();
  const rain={value:0};
  const finishesInUse=new Set<THREE.MeshStandardMaterial>();
  const root = new THREE.Group(); root.name = 'Electric road traffic'; scene.add(root);
  const actors=[...vehicles.map(vehicle=>({kind:vehicle.kind})),...VEHICLE_DISPLAYS.map(display=>({kind:display.kind}))];
  const poses=actors.map(()=>new THREE.Matrix4());
  const batches: {mesh:THREE.InstancedMesh;local:THREE.Matrix4;indices:number[];body:boolean;wheels?:ReturnType<typeof createWheelBatch>;hinge?:{pivot:THREE.Vector3;side:number}}[]=[];
  for(const kind of ['cybercab','semi','cybertruck'] as const){
    const indices=actors.flatMap((actor,index)=>actor.kind===kind?[index]:[]);
    const asset=assets[kind];asset.updateMatrixWorld(true);
    asset.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const wheels=object.geometry.hasAttribute('_axle') ? createWheelBatch(object,indices.length) : undefined;
      const body=/Champagne gold|Brushed stainless|Pearl white|Satin freight/.test(object.material.name);
      const glass=/glazing|glass/i.test(object.material.name);
      const finish=glass||body&&!object.material.name.includes('freight');
      const material=wheels?.material??(finish?object.material.clone():object.material);
      if(finish){
        streetFinish(material,rain,glass);
        if(!wheels)finishesInUse.add(material);
      }
      const mesh=new THREE.InstancedMesh(wheels?.geometry??object.geometry,material,indices.length);
      mesh.name=`${kind} shared traffic and display ${object.name}`;
      mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(mesh);
      let ancestor:THREE.Object3D|null=object,hinge;
      while(ancestor){
        if(ancestor.name==='DoorLeft'||ancestor.name==='DoorRight'){
          hinge={pivot:ancestor.getWorldPosition(new THREE.Vector3()),side:ancestor.userData.doorSide as number};break;
        }
        ancestor=ancestor.parent;
      }
      batches.push({mesh,local:object.matrixWorld.clone(),indices,hinge,wheels,body});
    });
  }
  const displayColliders:CollisionBox[]=VEHICLE_DISPLAYS.map(display=>({center:[display.x,display.height/2,display.z],half:[display.length/2+.08,display.height/2,display.kind==='semi'?1.41:1.22]}));
  // Entry apertures are at the front of each parked vehicle. Reserve their full
  // door sweep even while closed, so animated doors cannot intersect the player.
  const entryPoints=VEHICLE_DISPLAYS.map(v=>new THREE.Vector3(v.x+v.entryOffset,0,v.z));
  entryPoints.forEach((p,i)=>{
    const large=VEHICLE_DISPLAYS[i].kind==='semi';
    displayColliders.push({center:[p.x,large?1.8:1,p.z],half:large?[1.6,1.8,2.85]:[1.45,1,2.48]});
  });
  const displayCameraObstacles:THREE.Object3D[]=[];
  const proxyMaterial=new THREE.MeshBasicMaterial({visible:false}),proxyGeometry=new THREE.BoxGeometry(1,1,1);
  for(const box of displayColliders){const proxy=new THREE.Mesh(proxyGeometry,proxyMaterial);proxy.position.fromArray(box.center);proxy.scale.set(...box.half.map(x=>x*2) as [number,number,number]);proxy.updateMatrixWorld();root.add(proxy);displayCameraObstacles.push(proxy);}
  const roadBounds=new Map(['cybercab','semi','cybertruck'].map(kind=>{
    const bounds=new THREE.Box3().setFromObject(assets[kind as RoadVehicle['kind']]);
    return [kind,{center:bounds.getCenter(new THREE.Vector3()),half:bounds.getSize(new THREE.Vector3()).multiplyScalar(.5)}] as const;
  }));
  const roadColliders:CollisionBox[]=vehicles.map(vehicle=>{
    const b=roadBounds.get(vehicle.kind)!;
    return {center:[vehicle.x+vehicle.direction*b.center.z,.025+b.center.y,vehicle.lane-vehicle.direction*b.center.x],half:[b.half.z+.06,b.half.y+.025,b.half.x+.06],dynamic:true};
  });
  const roadCameraObstacles=roadColliders.map((box,index)=>{
    const proxy=new THREE.Mesh(proxyGeometry,proxyMaterial);proxy.name=`Road vehicle collision ${index}`;
    proxy.scale.set(box.half[0]*2,box.half[1]*2,box.half[2]*2);root.add(proxy);return proxy;
  });
  // Distant cars have just a body, glass silhouette and running lights.
  // Full bodywork, wheels and doors stay within the close view.
  const count=vehicles.length;
  const lights=cluster(root,'Wacker Drive light and shade',{
    block:count*4,shadow:11*(count+VEHICLE_DISPLAYS.length),light:count*2,glow:count*8
  },true);
  const finishes=[0xffffff,0x947061,0xffffff,0x5c748a,0xc6b5a9,0xfcfaec];
  let storm=0,detail=FLEET_DETAIL_RADIUS;
  // Wheel patches keep the vehicle grounded even outside the shadow cascade.
  // Axle locations are in Blender's longitudinal coordinates, from the GLBs.
  const axles={
    cybercab:[-1.43,1.43],
    cybertruck:[-1.9632,1.6718],
    semi:[-6.92,-3.87,-2.55,6.54,7.78],
  };
  function contact(kind:RoadVehicle['kind'],x:number,z:number,direction:number){
    for(const axle of axles[kind]){
      const w=kind==='semi'?(axle>0?1.19:1.12):kind==='cybercab'?.96:.90;
      const length=kind==='semi'?1.33:.96;
      lights.shadow(x-direction*axle,z+w,length,.64,1,.031);
      lights.shadow(x-direction*axle,z-w,length,.64,1,.031);
    }
  }
  function lightVehicle(v:RoadVehicle,detailed:boolean){
    const {x,lane:z,direction:d,kind,length}=v;
    const truck=kind==='semi',cab=kind==='cybercab';
    const {add,glow}=lights;
    const b=roadBounds.get(kind)!;
    const front=x+d*(b.center.z+b.half.z),back=x+d*(b.center.z-b.half.z);
    const w=truck?2.56:cab?1.91:2.05;
    if(!detailed){
      if(truck){
        add('block',0xb4c5c9,x-d*2.22,2.48,z,13,3.32,w);
        add('block',0xe3e4d7,x+d*6.15,1.98,z,3.81,3.3,w*.95);
        add('block',0x162f3c,x+d*7.07,2.38,z,2.04,1.29,w*.96);
      }else{
        add('block',cab?0xb79552:0x95a1a7,x,.63,z,length,.68,w);
        add('block',0x284250,x-.18*d,cab?1.12:1.31,z,length*.55,cab?.56:.88,w*.82);
      }
      add('block',0x16191c,x,.36,z,length*.81,.46,w*.91);
    }
    lights.shadow(x,z,length*1.58,w*1.82,.9,.028);
    if(detailed)contact(kind,x,z,d);
    const brake=v.requestedStop||(v.velocity??v.speed)<v.speed*.82;
    const hi=truck?1.06:cab?.755:1.05;
    if(!detailed){
      add('light',0xbefaff,front+d*.018,hi,z,.084,.095,w*.8);
      add('light',0xf32c18,back-d*.018,hi,z,.085,.1,w*.82,0,0,0,undefined,brake?2.3:.94);
    }
    if(storm<.025&&!brake)return;
    for(const side of [-1,1]){
      const l=z+side*w*.39;
      const hot=brake?1.42:.43;
      if(storm>.025){
        glow(0xc8edff,front+.06*d,hi,l,1.6,1.21,storm*.52);
        if(detailed)glow(0x94dafa,front+d*2.04,.08,l,6.8,.9,storm*.38);
      }
      glow(0xff2210,back-.07*d,hi,l,1.45,1.13,hot*(storm+.28));
      if(detailed&&storm>.025)glow(0xff381a,back-d*1.19,.09,l,4.4,.65,storm*hot*.65);
    }
  }
  const paint=new THREE.Color();
  const pose=new THREE.Object3D(),matrix=new THREE.Matrix4(),hingeMatrix=new THREE.Matrix4(),translation=new THREE.Matrix4();
  const opening=VEHICLE_DISPLAYS.map(()=>0);
  const ranges=new Float32Array(actors.length);
  const present=(focus=0,viewY=0,viewZ=18.5)=>{
    const displayVisible=(x:number,z:number)=>Math.hypot(x-focus,viewY,z-viewZ)<=(detail===FLEET_DETAIL_RADIUS?285:130);
    lights.clear();
    vehicles.forEach((vehicle,index)=>{
      const range=ranges[index]=Math.hypot(vehicle.x-focus,viewY,vehicle.lane-viewZ);
      if(range<410)lightVehicle(vehicle,range<=detail);
      pose.position.set(vehicle.x,.025,vehicle.lane);pose.rotation.y=vehicle.direction*Math.PI/2;pose.updateMatrix();poses[index].copy(pose.matrix);
      const box=roadColliders[index],b=roadBounds.get(vehicle.kind)!;
      box.center[0]=vehicle.x+vehicle.direction*b.center.z;box.center[2]=vehicle.lane-vehicle.direction*b.center.x;
      roadCameraObstacles[index].position.fromArray(box.center);roadCameraObstacles[index].updateMatrixWorld();
    });
    for(const display of VEHICLE_DISPLAYS)if(displayVisible(display.x,display.z)){
      lights.shadow(display.x,display.z,display.length*1.5,4.55,.8,.029);
      contact(display.kind,display.x,display.z,display.direction);
    }
    lights.flush();
    VEHICLE_DISPLAYS.forEach((display,index)=>{pose.position.set(display.x,.025,display.z);pose.rotation.y=display.direction*Math.PI/2;pose.updateMatrix();poses[vehicles.length+index].copy(pose.matrix);});
    for(const batch of batches){
      let instanceIndex=0;
      for(const actorIndex of batch.indices){
        const actor=vehicles[actorIndex];
        if(actor&&ranges[actorIndex]>detail)continue;
        if(!actor){
          const display=VEHICLE_DISPLAYS[actorIndex-vehicles.length];
          if(!displayVisible(display.x,display.z))continue;
        }
        if(batch.body){
          const tint=actor?finishes[actorIndex%finishes.length]:0xffffff;
          batch.mesh.setColorAt(instanceIndex,paint.set(tint));
        }
        batch.wheels?.travel.setX(instanceIndex,vehicles[actorIndex]?.odometer??0);
        matrix.copy(batch.local);
        if(batch.hinge&&actorIndex>=vehicles.length){
          const displayIndex=actorIndex-vehicles.length,display=VEHICLE_DISPLAYS[displayIndex];
          // Semi entry is rear-hinged; Cybertruck front doors hinge at the A-pillar.
          const angle=opening[displayIndex]*batch.hinge.side*(display.kind==='semi'?1:-1);
          const p=batch.hinge.pivot;
          hingeMatrix.makeTranslation(p.x,p.y,p.z).multiply(translation.makeRotationY(angle)).multiply(translation.makeTranslation(-p.x,-p.y,-p.z));
          matrix.premultiply(hingeMatrix);
        }
        matrix.premultiply(poses[actorIndex]);batch.mesh.setMatrixAt(instanceIndex,matrix);
        instanceIndex++;
      }
      batch.mesh.visible=instanceIndex>0;
      batch.mesh.count=instanceIndex;
      if(batch.mesh.instanceColor)batch.mesh.instanceColor.needsUpdate=true;
      batch.mesh.instanceMatrix.needsUpdate=true;
      if(batch.wheels)batch.wheels.travel.needsUpdate=true;
    }
  };
  present();
  return {vehicles,displayColliders,displayCameraObstacles,roadColliders,roadCameraObstacles,
    setMood(value:number){storm=rain.value=value;},
    setLowQuality(value:boolean){
      detail=value?64:FLEET_DETAIL_RADIUS;
      for(const batch of batches)batch.mesh.castShadow=!value||batch.body;
    },
    update(_time:number,dt:number,player:THREE.Vector3,focusX=player.x,viewY=0,viewZ=18.5){
      stepTraffic(vehicles,dt,player,focusX);
      const delta=THREE.MathUtils.clamp(dt,0,.05);
      opening.forEach((angle,index)=>{
        const distance=Math.hypot(player.x-entryPoints[index].x,player.z-entryPoints[index].z);
        const target=distance<6?Math.PI*.35:0;
        opening[index]=THREE.MathUtils.damp(angle,target,3,delta);
      });present(focusX,viewY,viewZ);
    },
    dispose(){scene.remove(root);lights.dispose();finishesInUse.forEach(m=>m.dispose());for(const batch of batches){batch.mesh.dispose();batch.wheels?.geometry.dispose();batch.wheels?.material.dispose();}proxyGeometry.dispose();proxyMaterial.dispose();},
  };
}
