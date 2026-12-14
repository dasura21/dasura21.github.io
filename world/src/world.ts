import {createBoulevards} from './boulevards.ts';
import {DetailView} from './detail-view.ts';
import type {Sightline} from './sightline.ts';
import {createMarina} from './marina.ts';
import {Airspace} from './airspace.ts';
import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';
import { createDeliveryDrones } from './delivery-drones.ts';
import { createVideoStand } from './video-stand.ts';
import { createOuterSkyline } from './skyline.ts';
import { createRiver,riverCoverage } from './water.ts';
import { createNature, type PlantSpec } from './nature.ts';
import { createLandmarks } from './landmarks.ts';
import { createRoofscape } from './city-details.ts';
import {createCityGround, DrivingLights, createAsphalt, createPavement, createTimber } from './surfaces.ts';
import { createArchitecture, type BuildingSpec } from './architecture.ts';
import { createWayfindingSign } from './signage.ts';
import { RAIL_PORTALS } from './rail-portals.ts';
import type { CollisionBox, WorldView } from './contracts';
import type { WorldAssets } from './assets.ts';
import { CITY_TILE_WIDTH, createEndlessDistrict } from './endless.ts';
import {createCityTraffic} from './city-traffic.ts';
import { createTraffic } from './traffic.ts';
import { createTransit } from './transit.ts';
import { createLaunchSite } from './launch.ts';
import {createFrontages} from './frontages.ts';
import {createResearchLab,RESEARCH_EXHIBIT} from './research.ts';

import { createRiverwalk, STREET_TREES } from './riverwalk.ts';
import { createDestinations } from './districts.ts';
import {HOST_POINTS} from './streets.ts';
import { BRIDGE_NODES, CREW, TERRACES } from './missions.ts';

type V3 = [number, number, number];
type Part = { shape: 'box' | 'cylinder' | 'leaf'; material: THREE.Material; p: V3; s: V3; r?: V3 };

/** Bespoke central district, pooled city extensions and Blender-authored vehicles. */
export function createWorld(scene: THREE.Scene, assets?: WorldAssets, video?:HTMLVideoElement,sightline?:Sightline): WorldView {
  const airspace=new Airspace(),details=new DetailView();
  const firstObject=scene.children.length;
  const root = new THREE.Group();
  root.name = 'Chicago Riverwalk — four discovery stations';
  scene.add(root);
  const buildingSpecs:BuildingSpec[]=[];
  const plantSpecs:PlantSpec[]=[];
  const nature=assets?.nature?createNature(scene,assets.nature):undefined;
  const architecture=assets?.architecture?createArchitecture(scene,assets.architecture):undefined;
  const colliders: CollisionBox[] = [];
  const cameraObstacles: THREE.Object3D[] = [];
  const unit = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 16),
    leaf: new THREE.IcosahedronGeometry(0.5, 1),
  };
  const mat = (color: number, roughness = 0.7, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const stone = mat(0xcac4af), lightStone = mat(0xe9dec5), stoneShade = mat(0xa29e8f);
  const glass = mat(0x34545c, 0.28, 0.55), glassLight = mat(0x719393, 0.32, 0.55);
  const dark = mat(0x24363b, 0.54, 0.4), steel = mat(0x4e6667, 0.38, 0.7);
  const rivet=mat(0x8c3527,.5,.4);
  const drivingLights=new DrivingLights();
  const pavement = createPavement(assets?.nature), asphalt = createAsphalt(false,drivingLights);
  const wood = createTimber(), leaves = mat(0x526e46, 0.98), leavesLight = mat(0x7a8c56, 1);
  const leavesDark = mat(0x314c3c, 1), trunk = mat(0x514936, 0.95);
  const white = mat(0xe6ebdf), gold = mat(0xb79d60, 0.34, 0.7);
  const neon = new THREE.MeshStandardMaterial({ color: 0xc5fff2, emissive: 0x70e8cc, emissiveIntensity: 0.7, roughness: 0.5 });
  const warm = new THREE.MeshStandardMaterial({ color: 0xffdfad, emissive: 0xffb75f, emissiveIntensity: 0.5 });
  const windows = new THREE.MeshStandardMaterial({ color: 0x60777b, emissive: 0xd6b981, emissiveIntensity: 0.08, metalness: 0.45, roughness: 0.38 });
  for(const m of [rivet,steel,warm,stoneShade])sightline?.guard(m);
  const proxyMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const batches = new Map<string, { shape: Part['shape']; material: THREE.Material; matrices: THREE.Matrix4[] }>();
  const temp = new THREE.Object3D();

  function part(shape: Part['shape'], material: THREE.Material, p: V3, s: V3, r: V3 = [0, 0, 0]) {
    const key = `${shape}-${material.uuid}`;
    if (!batches.has(key)) batches.set(key, { shape, material, matrices: [] });
    temp.position.set(...p); temp.scale.set(...s); temp.rotation.set(...r); temp.updateMatrix();
    batches.get(key)!.matrices.push(temp.matrix.clone());
  }
  const box = (m: THREE.Material, p: V3, s: V3, r?: V3) => part('box', m, p, s, r);
  const cylinder = (m: THREE.Material, p: V3, s: V3, r?: V3) => part('cylinder', m, p, s, r);
  function beam(m: THREE.Material, from: V3, to: V3, width: number) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), delta = b.sub(a);
    temp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
    const e = new THREE.Euler().setFromQuaternion(temp.quaternion);
    box(m, a.addScaledVector(delta, 0.5).toArray() as V3, [width, delta.length(), width], [e.x, e.y, e.z]);
  }
  function collider(p: V3, size: V3, camera = true,tread=false) {
    colliders.push({ center: p, half: [size[0] / 2, size[1] / 2, size[2] / 2],tread });
    if (camera) {
      const proxy = new THREE.Mesh(unit.box, proxyMaterial);
      proxy.position.set(...p); proxy.scale.set(...size); proxy.updateMatrixWorld();
      root.add(proxy); cameraObstacles.push(proxy);
    }
  }
  function solid(m: THREE.Material, p: V3, size: V3) { box(m, p, size); collider(p, size); }
  function sign(text: string, sub: string, p: V3, width: number, color = '#cae7d5', rotation = 0) {
    const mesh=createWayfindingSign(text,sub,width,color);
    mesh.position.set(...p);mesh.rotation.y=rotation;root.add(mesh);
  }

  // A level walking ribbon, a real gap for the river, and one connected bridge.
  box(stoneShade, [0, -1.05, 10.5], [132, 2, 41]);
  box(pavement, [0, -0.13, 0], [132, 0.24, 20]);
  box(pavement, [0, -0.13, -62], [132, 0.24, 24]);
  box(stoneShade, [0, -1.2, -62], [132, 2, 24]);
  box(asphalt, [0, -0.08, 18.5], [132, 0.14, 17]);
  box(pavement,[0,-.13,29],[132,.24,4]);
  box(stone, [0, 0.08, 10], [132, 0.16, 0.34]);
  box(stone, [-21.5,.08,27],[89,.16,.45]);
  box(stone, [52.5,.08,27],[27,.16,.45]);
  for (let x = -64; x < 64; x += 8) box(white, [x, 0.009, 19], [3, 0.02, 0.12]);
  // Marked raised-table crossing at the bridge.
  for (let z = 12.7; z < 25.5; z += 1.5) box(white, [31, 0.015, z], [10, 0.022, 0.65]);
  // River collision fills its actual area, split around the bridge corridor.
  collider([-21, 1, -30], [92, 5, 40], false);
  collider([53, 1, -30], [32, 5, 40], false);
  for (const z of [-9.7, -50.5]) {
    for (const [cx, length] of [[-20, 90], [51, 28]]) {
      box(stone, [cx, 0.1, z], [length, 0.2, 0.5]);
      box(steel, [cx, 1.1, z], [length, 0.065, 0.075]);
      box(steel, [cx, 0.54, z], [length, 0.045, 0.06]);
      collider([cx, 0.6, z], [length, 1.2, 0.35], false);
    }
    for (let x = -64; x <= 64; x += 2.8) if (x < 25 || x > 37) {
      // Mount on the curb top, rather than burying the post through its face.
      box(steel,[x,.215,z],[.18,.03,.22]);
      box(steel,[x,.715,z],[.075,.97,.075]);
    }
  }

  // Seen from the survey aircraft, the rear skyline needs continuous ground
  // between towers. Extend two banks beneath the streamed city without closing the river.
  const cityGround=createCityGround();
  const bankGeometry=new THREE.PlaneGeometry(1584,700);
  const groundBanks=[381,-423].map(z=>{
    const bank=new THREE.Mesh(bankGeometry,cityGround.material);
    bank.rotation.x=-Math.PI/2;bank.position.set(0,-.18,z);bank.receiveShadow=true;root.add(bank);return bank;
  });
  const updateOuterSkyline=createOuterSkyline(root,blocks=>{
    airspace.skyline.clear();airspace.skyline.capture(blocks);
  });
  const river=createRiver(scene);
  const updateRiverwalk=createRiverwalk(scene,sightline,details);
  // Floating planting beds, inspired by the Riverwalk Jetty. Each folded
  // sedge blade has a dark root, a midrib and a sunlit tip in one shared mesh.
  const reeds:number[]=[],reedColors:number[]=[];
  const palette=[new THREE.Color(0x414c2d),new THREE.Color(0x80884d),new THREE.Color(0xa7a16d)];
  let reedSeed=924;
  const sample=()=>{reedSeed=(1664525*reedSeed+1013904223)>>>0;return reedSeed/4294967296;};
  for(let bed=0;bed<4;bed++){
    const x=-16+3.6*bed,z=-11.2;
    box(dark,[x,-.50,z],[3.3,.25,1.18]);
    box(wood,[x,-.38,z],[3.08,.08,1.02]);
    for(let clump=0;clump<17;clump++){
      const cx=x+(sample()-.5)*2.85,cz=z+(sample()-.5)*.90;
      const height=.4+.55*sample();
      for(let blade=0;blade<6;blade++){
        const angle=sample()*Math.PI*2,dx=Math.cos(angle),dz=Math.sin(angle);
        const width=.014+.018*sample(),bend=.09+.23*sample(),h=height*(.62+.38*sample());
        const base:V3=[cx,-.34,cz],tip:V3=[cx+dx*bend,-.34+h,cz+dz*bend];
        const mx=cx+dx*bend*.27,mz=cz+dz*bend*.27,my=-.34+h*.68;
        const left:V3=[mx-dz*width,my,mz+dx*width],right:V3=[mx+dz*width,my,mz-dx*width];
        reeds.push(...base,...right,...left,...left,...right,...tip);
        for(const index of [0,1,0,0,1,2])palette[index].toArray(reedColors,reedColors.length);
      }
    }
  }
  const reedsGeometry=new THREE.BufferGeometry();
  reedsGeometry.setAttribute('position',new THREE.Float32BufferAttribute(reeds,3));
  reedsGeometry.setAttribute('color',new THREE.Float32BufferAttribute(reedColors,3));
  reedsGeometry.computeVertexNormals();
  const sedges=new THREE.Mesh(reedsGeometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,side:THREE.DoubleSide}));
  sedges.name='Floating wetland sedges';root.add(sedges);
  box(stoneShade, [0, -1, -9.85], [132, 1, 0.3]);
  box(stoneShade, [0, -1, -50.2], [132, 1, 0.3]);

  // Wabash-inspired steel bridge: a continuous deck with side trusses.
  box(pavement, [31, -0.04, -30], [12, 0.15, 42]);
  for (const x of [25.1, 36.9]) {
    box(rivet, [x, 0.5, -30], [0.32, 1, 41]);
    box(rivet, [x, 2.8, -30], [0.2, 0.22, 41]);
    collider([x, 1.5, -30], [0.4, 3, 41]);
    for (let z = -49; z < -12; z += 5) {
      beam(rivet, [x, 0.9, z], [x, 2.8, z + 5], 0.24);
      beam(rivet, [x, 2.8, z], [x, 0.9, z + 5], 0.16);
      box(rivet, [x, 1.8, z], [0.2, 2.4, 0.2]);
    }
  }
  for (const x of [23.8,38.2]) {
    solid(stone,[x,2,-9],[1.7,4,2.1]);
    // Bascule bridge tender houses with a setback lantern gallery.
    for(const side of [-1,1]){
      box(lightStone,[x+.73*side,2,-9],[.24,4.2,2.29]);
      for(const end of [-1,1])box(lightStone,[x+.86*side,4.83,-9+end*1.06],[.14,1.44,.14]);
    }
    for(const h of [.23,.46,3.57,3.8,4.11,5.69])box(lightStone,[x,h,-9],[2.08,.13,2.5]);
    for(const h of [1.25,2,2.75,3.5])box(stoneShade,[x,h,-9],[1.74,.04,2.17]);
    box(glass,[x,4.86,-9],[1.64,1.32,2.05]);
    for(const side of [-1,1]){
      box(warm,[x,5.39,-9+side*1.04],[1.6,.12,.06]);
      box(warm,[x+side*.84,5.39,-9],[.06,.12,2.05]);
      for(const offset of [-.52,0,.52]){
        box(steel,[x+side*.84,4.86,-9+offset],[.064,1.34,.06]);
        box(steel,[x+offset,4.86,-9+side*1.04],[.045,1.34,.04]);
      }
    }
    for(let k=0;k<6;k++)box(steel,[x,5.86+k*.12,-9],[2.39-.31*k,.14,2.76-.32*k]);
    cylinder(gold,[x,6.79,-9],[.082,.81,.082]);
  }
  for(const x of [25.1,36.9]){
    for(let j=0;j<39;j++){
      const h=(i:number)=>3.03+.20*(1-Math.cos(i*Math.PI/5));
      beam(steel,[x,h(j),-49.5+j],[x,h(j+1),-48.5+j],.018);
      if(j%5===0)box(rivet,[x,3.07,-49.5+j],[.074,.62,.074]);
    }
    box(rivet,[x,3.8,-10],[.28,2.3,.34]);
    beam(rivet,[x,3.25,-10],[31,4.66,-10],.18);
    box(rivet,[x,3.8,-50],[.28,2.3,.34]);
    for(const z of [-10,-50]){
      beam(rivet,[x,3,z],[x+(x<30?1.65:-1.65),4.45,z],.27);
      box(warm,[x,4.98,z],[.36,.24,.38]);
    }
  }
  for(const z of [-10,-50]){
    box(rivet,[31,4.5,z],[12,.31,.6]);
    for(const x of [28.85,33.15])box(steel,[x,3.94,z],[.08,.94,.09]);
  }
  // Faces straddle the suspension brackets. Each announces the bank ahead.
  sign('RIVERWALK','WABASH / SOUTH BANK',[31,3.15,-50.16],4.8,'#b0e6de',Math.PI);
  sign('RIVER STEPS','NORTH BANK / KINETIC GARDEN',[31,3.15,-49.84],4.8,'#ffc578');
  sign('WABASH','CHICAGO RIVER / 2047',[31,3.15,-9.84],4.8);
  sign('WACKER DRIVE','SOUTH BANK / JACKSON',[31,3.15,-10.16],4.8,'#ff9289',Math.PI);

  function facade(x: number, z: number, w: number, d: number, h: number, material: THREE.Material, spacing = 3.2) {
    buildingSpecs.push({x,z,w,d,h,kind:material===glass?'Glass':material===stone?'Brick':'Limestone'});
    if(architecture)return;
    box(material, [x, h / 2, z], [w, h, d]);
    // Windows and floor cornices are instances, not one draw call per pane.
    for (let y = 3; y < h - 1; y += spacing) {
      box(stoneShade, [x, y - 1.25, z + d / 2 + 0.08], [w + 0.16, 0.13, 0.18]);
      for (let xx = x - w / 2 + 1.3; xx < x + w / 2 - 0.5; xx += 2.4) {
        box(windows, [xx, y, z + d / 2 + 0.12], [1.05, 1.65, 0.09]);
        box(glass, [xx, y, z - d / 2 - 0.08], [1.05, 1.65, 0.09]);
      }
      for (let zz = z - d / 2 + 1.2; zz < z + d / 2 - 0.5; zz += 2.4) {
        box(windows, [x + w / 2 + 0.1, y, zz], [0.09, 1.65, 1.05]);
        box(glass, [x - w / 2 - 0.1, y, zz], [0.09, 1.65, 1.05]);
      }
    }
    box(lightStone, [x, h + 0.2, z], [w + 0.7, 0.65, d + 0.7]);
  }

  // The final deck gives a full-speed landing room to brake. Its takeoff
  // edge and all scoring circles stay at the original jump intervals.
  const limestone=lightStone.clone();
  sightline?.guard(limestone);sightline?.guard(wood);
  for(const [tier,{x:mark,y:height,z}] of TERRACES.entries()){
    const extra=tier===TERRACES.length-1?.8:0;
    const x=mark-extra/2,width=2.5+extra;
    box(limestone,[x,height/2,z],[width,height,5.6]);
    collider([x,height/2,z],[width,height,5.6],true,true);
    box(wood,[x,height+.015,z],[width-.04,.03,5.56]);
    box(warm,[mark+1.254,height-.09,z],[.016,.035,5.25]);
    for(const edge of [z-2.8,z+2.8]){
      box(dark,[x,height-.069,edge],[width-.01,.116,.031]);
      box(warm,[x,height-.073,edge],[width-.23,.026,.047]);
      box(stoneShade,[x,.063,edge],[width-.02,.102,.036]);
      const end=width/2-.031;
      for(const dx of [-end,0,end])box(stoneShade,[x+dx,height*.5,edge],[.021,height-.221,.021]);
    }
  }
  // Put the directions at the start of the route, off the landing surface.
  sign('RIVER STEPS','LAND IN THE GOLD CIRCLES',[25.5,1.8,-60.55],2.8,'#ffc578');
  for(const x of [24.604,26.396]){
    box(steel,[x,.91,-60.706],[.105,1.84,.123]);
    box(dark,[x,.064,-60.706],[.295,.151,.298]);
  }
  collider([25.5,1.03,-60.64],[2.8,2.1,.33]);

  // North-bank Chicago silhouettes: terracotta clock towers and Gothic crown.
  facade(-12, -86, 22, 16, 42, lightStone);
  facade(-15, -85, 10, 10, 59, lightStone, 3.4);
  const updateLandmarks=createLandmarks(root,airspace.fixed,details);
  facade(-30, -89, 10, 12, 43, lightStone);
  // The narrow office annex steps back to a louvred rooftop plant room.
  box(stoneShade, [-30,43.02,-89],[7.96,.41,8.31]);
  box(dark,[-30,45.2,-89],[6.73,4.1,7.12]);
  for(const s of [-1,1]){
    for(let i=-2;i<=2;i++){
      box(gold,[-30+s*3.4,45.25,-89+i*1.47],[.18,4.14,.11]);
      box(gold,[-30+i*1.45,45.25,-89+s*3.57],[.13,4.14,.21]);
    }
    for(let j=0;j<9;j++){
      box(steel,[-30+s*3.49,43.47+j*.43,-89],[.36,.115,7.41]);
      box(steel,[-30,43.47+j*.43,-89+s*3.68],[7.28,.115,.38]);
    }
  }
  box(warm,[-30,47.26,-89],[7.26,.092,7.66]);
  box(lightStone,[-30,47.49,-89],[7.55,.422,7.94]);
  box(steel,[-30,47.86,-89],[5.66,.36,5.86]);
  for(const s of [-1,1]){
    cylinder(dark,[-30+s*1.31,48.19,-89],[2.38,.48,2.38]);
    cylinder(stoneShade,[-30+s*1.31,48.45,-89],[.52,.19,.52]);
    for(let i=0;i<5;i++)box(steel,[-30+s*1.31,48.446,-89],[.087,.037,2.29],[0,i*Math.PI/5,0]);
  }
  facade(13, -110, 19, 18, 74, lightStone);
  facade(13, -110, 12, 12, 81, stoneShade, 3.4);
  const updateMarina=createMarina(root,airspace.fixed);
  // Modern vertical glass skyline, layered behind the landmarks.
  const towerSpecs: [number, number, number, number, number][] = [
    [51.8, -133, 23, 25, 92], [79, -114, 19, 19, 62],
    [104, -140.5, 24, 22, 120], [-109, -139, 19, 25, 86], [-133, -187, 21, 30, 110],
    [131, -193, 23, 23, 80], [-5, -192, 24, 24, 125], [52, -200, 22, 28, 155],
    [-76, -184, 30, 20, 145], [83, -208, 25, 25, 110], [187, -190, 27, 30, 104],
  ];
  towerSpecs.forEach(([x, z, w, d, h], i) => {
    buildingSpecs.push({x,z,w,d,h,kind:'Glass'});
    if(architecture)return;
    box(i % 2 ? glassLight : glass, [x, h / 2, z], [w, h, d]);
    for (let xx = x - w / 2; xx <= x + w / 2; xx += 2.5) box(steel, [xx, h / 2, z + d / 2 + 0.03], [0.16, h, 0.15]);
    for (let y = 4; y < h; y += 3.2) box(steel, [x, y, z + d / 2 + 0.1], [w, 0.12, 0.1]);
    box(dark, [x, h + 0.8, z], [w * 0.85, 1.6, d * 0.85]);
  });
  // South street facades, sheltering the pedestrian promenade.
  for (const [x, w, h, material] of [[-50, 24, 35, stone], [-20, 22, 48, lightStone], [7, 24, 55, glass], [52, 21, 40, stone]] as const) {
    facade(x, 44, w, 25, h, material);
    collider([x, h / 2, 44], [w, h, 25]);
    if(!architecture){
      box(dark, [x, 2, 31.4], [w, 4, 0.2]);
      for (let xx = x - w / 2 + 2; xx < x + w / 2; xx += 4) box(warm, [xx, 1.9, 31.25], [2.8, 2.5, 0.1]);
    }
  }

  // Occupied skyport floors frame a genuine open train passage on both routes.
  for(const portal of RAIL_PORTALS){
    buildingSpecs.push({x:portal.x,z:portal.z,w:portal.width,d:portal.depth,h:portal.height,kind:portal.line==='Pink Line'?'PortalPink':'PortalRed'});
    for(const dx of [-7.5,7.5]){
      const x=portal.x+dx;
      if(portal.line==='Pink Line'){
        // These frames carry the Pink Line across Wacker. The lower
        // piers, collision shapes and drone bounds sit on both pavements.
        for(const z of [8.82,29.3]){
          const side=z<18.5?1:-1;
          solid(steel,[x,3.52,z],[.92,7.04,.92]);
          airspace.fixed.box(x,3.52,z,.92,7.04,.92);
          box(stoneShade,[x,.426,z],[1.08,.853,1.08]);
          box(white,[x,1.12,z],[.955,.115,.955]);
          box(warm,[x,1.31,z],[.963,.064,.963]);
          beam(steel,[x,4.76,z],[x,6.91,z+3.16*side],.41);
          airspace.fixed.box(x,5.96,z+1.61*side,.47,2.61,3.48);
        }
        solid(dark,[x,7.47,19.06],[1.04,1.06,21.51]);
        airspace.fixed.box(x,7.47,19.06,1.04,1.06,21.51);
        for(const h of [7.02,7.92])box(steel,[x,h,19.06],[1.36,.16,21.77]);
        for(let j=0;j<5;j++)box(warm,[x,6.92,11.86+j*3.64],[.26,.052,2.19]);
      }else for(const dz of [-5.3,5.3]){
        airspace.fixed.box(x,4,portal.z+dz,.8,8,.8);
        if(!architecture)box(lightStone,[x,4,portal.z+dz],[.8,8,.8]);
        collider([x,4,portal.z+dz],[.8,8,.8]);
      }
    }
    const sections:[V3,V3][]=[
      [[portal.x,(8+portal.openingBottom)/2,portal.z],[18,portal.openingBottom-8,12]],
      [[portal.x,(portal.openingTop+portal.height)/2,portal.z],[18,portal.height-portal.openingTop,12]],
      [[portal.x,(portal.openingBottom+portal.openingTop)/2,portal.z-5.65],[18,portal.openingTop-portal.openingBottom,.7]],
      [[portal.x,(portal.openingBottom+portal.openingTop)/2,portal.z+5.65],[18,portal.openingTop-portal.openingBottom,.7]],
    ];
    for(const [position,size] of sections){
      airspace.fixed.box(...position,...size);
      if(!architecture)box(lightStone,position,size);
      const proxy=new THREE.Mesh(unit.box,proxyMaterial);proxy.position.set(...position);proxy.scale.set(...size);proxy.updateMatrixWorld();root.add(proxy);cameraObstacles.push(proxy);
    }
  }

  function tree(x: number, z: number, scale = 1) {
    plantSpecs.push({x,z,scale,kind:Math.abs(x)%2?'Maple':'Elm'});
    if(!nature){
      cylinder(trunk, [x, 1.8 * scale, z], [0.32 * scale, 3.6 * scale, 0.32 * scale]);
      for (let i = 0; i < 4; i++) {
        const a = i * 2.4;
        part('leaf', i % 2 ? leaves : leavesLight, [x + Math.cos(a) * 0.7 * scale, (3.4 + i * 0.25) * scale, z + Math.sin(a) * 0.7 * scale], [3 * scale, 2.6 * scale, 3 * scale]);
      }
    }
    collider([x, 1, z], [0.7 * scale, 2, 0.7 * scale], false);
  }
  for (const x of STREET_TREES) {
    box(stoneShade, [x, 0.33, 7], [3.3, 0.66, 2.4]);
    collider([x,.52,7],[3.3,1.04,2.4]);
    if(!nature)box(leavesDark, [x, 0.7, 7], [3, 0.15, 2.2]);
    for(const dx of [-.8,.8])plantSpecs.push({x:x+dx,z:7,scale:.75,kind:'Shrub',y:.65});
    tree(x, 7, 1.05);
    box(wood, [x + 3.1, 0.55, 7], [2.4, 0.15, 0.6]);
    box(wood, [x + 3.1, 1, 7.25], [2.4, 0.7, 0.12]);
    for(const dx of [-.85,.85]){box(dark,[x+3.1+dx,.2475,7],[.09,.455,.5]);box(dark,[x+3.1+dx,.005,7],[.25,.03,.56]);}
    collider([x + 3.1, 0.5, 7], [2.5, 1, 0.8]);
  }
  for (const x of [-54, -37, -17, 4, 22, 44, 60]) tree(x, -65, 1.2);
  // Low planted islands give the riverside a generous, optimistic public realm.
  for (const x of [-48, 17, 53]) {
    box(stone, [x, 0.3, -4.77], [6, 0.6, 3]);
    collider([x,.57,-4.77],[6,1.14,3]);
    for (let i = 0; i < 6; i++){
      plantSpecs.push({x:x-2.5+i,z:-4.77,scale:1.1,kind:'Shrub',y:.6});
      if(!nature)part('leaf', i % 2 ? leavesLight : leaves, [x - 2.5 + i, 0.9, -4.77], [1.4, 1, 2.4]);
    }
  }
  for (let x = -60; x <= 60; x += 12) {
    box(steel,[x,.005,9.6],[.26,.03,.26]);
    cylinder(steel, [x, 2.61, 9.6], [0.11, 5.18, 0.11]);
    box(dark, [x + 0.7, 5.1, 9.6], [1.6, 0.1, 0.55]);
    box(warm, [x + 0.7, 5.03, 9.6], [1.4, 0.035, 0.42]);
  }

  // Solar canopy and delivery pavilion; no inaccessible exhibit interior.
  for (const x of [-29, -18]) {solid(steel,[x,2.21,2],[.2,4.38,.2]);box(steel,[x,.005,2],[.4,.03,.4]);}
  box(dark, [-23.5, 4.5, 2], [12.2, 0.23, 4.7]);
  box(glass, [-23.5, 4.66, 2], [11.9, 0.09, 4.4]);
  for (let x = -29; x < -18; x += 1.2) box(steel, [x, 4.72, 2], [0.045, 0.02, 4.4]);
  // Cover the roof, panels and ribs without filling the walkable space below.
  collider([-23.5, 4.56, 2], [12.2, 0.36, 4.7]);
  // A transparent museum case keeps the actual project assembly visible and protected.
  box(stone, [-23.5, .4, -.7], [4, .8, 3.7]);
  box(dark, [-23.5, .82, -.7], [4.06, .04, 3.76]);
  box(neon, [-23.5, .85, -.7], [3.8, .025, 3.5]);
  collider([-23.5, 1.5, -.7], [4, 3, 3.7]);
  const caseGlass = new THREE.MeshStandardMaterial({color:0xb9e8ed,transparent:true,opacity:.13,roughness:.12,metalness:.18,envMapIntensity:1.2,side:THREE.DoubleSide,depthWrite:false});
  const paneGeometry = new THREE.PlaneGeometry(1,1);
  const pane = (name:string,p:V3,size:[number,number],r:V3=[0,0,0]) => {
    const mesh = new THREE.Mesh(paneGeometry,caseGlass);
    mesh.name = `Drone display case — ${name}`;mesh.position.set(...p);mesh.scale.set(size[0],size[1],1);mesh.rotation.set(...r);root.add(mesh);
  };
  pane('front',[-23.5,1.925,1.15],[4,2.15]);
  pane('rear',[-23.5,1.925,-2.55],[4,2.15]);
  pane('left',[-25.5,1.925,-.7],[3.7,2.15],[0,Math.PI/2,0]);
  pane('right',[-21.5,1.925,-.7],[3.7,2.15],[0,Math.PI/2,0]);
  pane('top',[-23.5,3,-.7],[4,3.7],[-Math.PI/2,0,0]);
  for(const x of [-25.5,-21.5])for(const z of [-2.55,1.15])box(steel,[x,1.925,z],[.035,2.15,.035]);
  for(const y of [.85,3]){
    for(const z of [-2.55,1.15])box(steel,[-23.5,y,z],[4,.035,.035]);
    for(const x of [-25.5,-21.5])box(steel,[x,y,-.7],[.035,.035,3.7]);
  }
  sign('PAYLOAD DRONE','DAVID SURA / ENGINEERING ASSEMBLY',[-23.5,.43,1.17],2.7,'#d7f4ed');
  sign('CHICAGO', 'BLUE LINE   /   PAYLOAD DRONE', [-23.5, 3.75, 1.39], 4.47, '#7dbaff');
  for(const x of [-24.93,-22.07])box(steel,[x,4.265,1.23],[.063,.42,.07]);
  sign('DASURA 2047', 'A FUTURE WORTH EXPLORING', [-7, 2.2, -8.8], 7);
  // Each station has a recognizable, level-entry pavilion and a single editorial purpose.
  for(const x of [-4.3,4.3]){solid(steel,[x,2.11,-7.7],[.18,4.18,.18]);box(steel,[x,.005,-7.7],[.36,.03,.36]);}
  box(lightStone,[0,4.25,-5.8],[10.4,.3,4.5]);
  box(neon,[0,4.43,-3.54],[10.4,.05,.07]);
  collider([0,4.25,-5.8],[10.4,.3,4.5]);
  sign('LASALLE','PINK LINE   /   ABOUT DAVID',[0,3.59,-5.87],4.45,'#f1a4d0');
  for(const x of [-1.42,1.42])box(steel,[x,3.99,-6.02],[.063,.39,.07]);
  for(const x of [37,51]){solid(steel,[x,2.36,-5.7],[.2,4.68,.2]);box(steel,[x,.005,-5.7],[.4,.03,.4]);}
  box(dark,[44,4.78,-3],[16,.25,5.8]);
  box(warm,[44,4.94,-.08],[16,.045,.07]);
  collider([44,4.78,-3],[16,.25,5.8]);
  sign('JACKSON','RED LINE   /   DASURAGO',[43.69,4.16,-1.99],4.69,'#ff9289');
  for(const x of [42.19,45.19])box(steel,[x,4.51,-2.14],[.068,.45,.07]);
  box(steel,[44,.55,-5.2],[8,.12,1]);
  for(const x of [40.5,47.5])box(dark,[x,.3,-5.2],[.15,.6,.8]);
  // Pedestrian-readable exhibit markers.
  const markerLocations: [number, number, string, string][] = [[-3.49, -6.5, '03', 'LASALLE'], [-26.7, 2.4, '01', 'CHICAGO'], [36, -5.5, '02', 'JACKSON']];
  for (const [x, z, number, title] of markerLocations) {
    solid(dark, [x, 0.8, z], [0.42, 1.6, 0.34]);
    box(neon, [x, 1.66, z], [0.46, 0.045, 0.38]);
    sign(number, title, [x, 1.15, z + 0.19], 1.5);
  }

  const videoStand=createVideoStand(scene,video);
  collider([43,1.8,-3.8],[4.9,3.6,.5]);
  const research=createResearchLab(scene);
  for(const item of research.colliders)collider(item.center,[item.half[0]*2,item.half[1]*2,item.half[2]*2]);

  // The pedestal is solid to visitors. The camera can pass through it,
  // with the same local cutaway as the bridge truss and robot crews.
  collider([11,1.1,-57],[2.24,2.2,2.24],false);
  // Low planted borders behind the kinetic garden leave a continuous
  // walking lane past the rear of the stairs on the north bank.
  for(const x of [7.2,14.8]){
    box(stoneShade,[x,.31,-62.1],[6.3,.57,1.64]);
    box(dark,[x,.069,-62.1],[6.46,.115,1.76]);
    box(warm,[x,.47,-61.272],[6.13,.041,.034]);
    box(wood,[x,.615,-61.354],[6.33,.116,.338]);
    collider([x,.57,-62.1],[6.35,1.14,1.8]);
    for(let i=0;i<7;i++)plantSpecs.push({x:x+(i-3)*.9,z:-62.18,scale:i%2?.82:1,kind:'Shrub',y:.577});
  }
  for(const {x,z} of HOST_POINTS)collider([x,.94,z],[.57,1.88,.5],false);
  for(const bot of CREW)collider([bot.point.x,.85,bot.point.z],[.55,1.7,.49],false);
  for(const post of BRIDGE_NODES)collider([post.x,.65,post.z],[.43,1.3,.43],false);

  const updateDestinations=createDestinations(scene,collider);
  // These walls used to be inaccessible behind solid podiums.
  for(const b of buildingSpecs)if(b.z<-74)collider([b.x,b.h/2,b.z],[b.w,b.h,b.d]);
  collider([-47,69,-132],[31.15,138,27.15]);
  for(const x of [-76,-94])collider([x,32,-83],[11.2,64,11.2]);
  const city=createBoulevards(scene,collider,pavement,details,airspace,drivingLights);
  plantSpecs.push(...city.plants);
  let economical=false,reduced=false;
  // Bake the static instance batches once.
  for (const { shape, material, matrices } of batches.values()) {
    const mesh = new THREE.InstancedMesh(unit[shape], material, matrices.length);
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = material !== windows && material !== neon && material !== warm;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere(); reflectInRiver(mesh);root.add(mesh);
  }

  // Index fixed scenery once, before adding vehicles and the streaming pool.
  for(const object of scene.children.slice(firstObject))airspace.fixed.capture(object);
  airspace.fixed.buildings(buildingSpecs,plantSpecs);
  airspace.fixed.box(11,2.7,-57,5.6,5.4,5.6);
  airspace.fixed.buildings(city.towers,[]);
  const endless = createEndlessDistrict(scene, {stone:lightStone,shade:stoneShade,pavement,asphalt,glass,windows,steel,dark,leaves,trunk,warm,truss:rivet},Boolean(architecture),Boolean(nature));
  let stormBlend=0;
  const shopLights=createFrontages(scene);
  const roofs=architecture&&createRoofscape(scene,details);
  function populateDistrict(){
    shopLights(endless.centreTile*CITY_TILE_WIDTH,stormBlend);
    airspace.district.clear();
    airspace.district.capture(shopLights.group);
    airspace.district.buildings(endless.buildings,endless.plants);
    // Lamp standards and trusses rise above the travelling street.
    for(const {center:[x,y,z],half:[w,h,d]} of endless.colliders){
      if(y+h>1.8&&w<1&&h<5)airspace.district.box(x,y,z,w*2,h*2,d*2);
    }
    nature?.setPlants([...plantSpecs,...endless.plants]);
    if(!architecture)return;
    const buildings=[...buildingSpecs,...endless.buildings];
    architecture.setBuildings([...buildings,...city.towers]);
    roofs!.build(buildings,endless.centreTile*CITY_TILE_WIDTH);
    airspace.district.capture(roofs!.group);
  }
  populateDistrict();
  const loopTraffic=assets?createCityTraffic():undefined;
  const traffic = assets ? createTraffic(scene,assets,loopTraffic) : undefined;
  if(traffic){colliders.push(...traffic.displayColliders);cameraObstacles.push(...traffic.displayCameraObstacles);}
  // Validate delivery corridors against scene bounds, including non-colliding foliage.
  const deliveryObstacles:CollisionBox[]=[...colliders];
  for(const building of buildingSpecs)deliveryObstacles.push({center:[building.x,building.h/2,building.z],half:[building.w/2,building.h/2,building.d/2]});
  for(const plant of plantSpecs){
    const shrub=plant.kind==='Shrub',s=plant.scale;
    deliveryObstacles.push({center:[plant.x,(plant.y??0)+(shrub?.6:3.5)*s,plant.z],half:shrub?[.8*s,.6*s,.8*s]:[2.8*s,3*s,2.8*s]});
  }
  for(const object of cameraObstacles){
    const bounds=new THREE.Box3().setFromObject(object),center=bounds.getCenter(new THREE.Vector3()),half=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
    deliveryObstacles.push({center:center.toArray() as V3,half:half.toArray() as V3});
  }
  const deliveries=createDeliveryDrones(scene,deliveryObstacles);
  airspace.couriers=deliveries.simulation.drones.map(drone=>drone.position);
  for(const pad of deliveries.colliders){
    const size:V3=[pad.half[0]*2,pad.half[1]*2,pad.half[2]*2];
    collider(pad.center,size);airspace.fixed.box(...pad.center,...size);
  }
  for(const item of traffic?.displayColliders??[]){
    airspace.fixed.box(...item.center,item.half[0]*2,item.half[1]*2,item.half[2]*2);
  }
  if(traffic){colliders.push(...traffic.roadColliders);cameraObstacles.push(...traffic.roadCameraObstacles);}
  const centralCameraCount = cameraObstacles.length;
  cameraObstacles.push(...endless.cameraObstacles);
  let activeColliders = [...colliders,...endless.colliders];
  const transit = assets ? createTransit(scene,assets) : undefined;
  const launch = assets ? createLaunchSite(scene,assets,airspace) : undefined;
  if(assets){
    const droneDisplay = assets.drone.clone(true);
    droneDisplay.name = 'David’s payload drone — project station display';
    droneDisplay.position.set(-23.5,.86,-.7);root.add(droneDisplay);
  }


  const dayLeaves = new THREE.Color(0x526e46), stormLeaves = new THREE.Color(0x304d47);
  return {
    airspace,drivingLights,
    get colliders(){return activeColliders;}, cameraObstacles,traffic:traffic?.vehicles??[],cityTraffic:loopTraffic?.cars??[],
    exhibits: [
      RESEARCH_EXHIBIT,
      { id: 'vision', title: 'David Sura', subtitle: '03 / LASALLE · ABOUT ME', body: 'I study mechanical engineering at UIC. I built this stretch of Chicago to explore a question I keep coming back to. What would it feel like to live alongside the machines I’m designing? You’ll find my drone at Chicago and my freight simulation at Jackson.', position: [0, 0, -5], link: '../portfolio.html#about', linkLabel: 'More about David' },
      { id: 'drone', title: 'Payload drone', subtitle: '01 / CHICAGO · BLUE LINE', body: 'The challenge was to retrieve a 1–2 kg bucket and fly it back within ten minutes. Rotate this simplified version of my CAD assembly to see how the landing skids leave room for the gripper. The full design review takes you inside all 932 meshes.', position: [-23, 0, 2], link: '../projects/drone/index.html', linkLabel: 'Open the full assembly' },
      { id: 'transit', title: 'DasuraGo', subtitle: '02 / JACKSON · RED LINE', body: 'Can an electric truck finish a route on time and still have charge to spare? I built DasuraGo to test how payload, terrain and charging stops change that answer. Watch a simulated run below, or rotate the vehicles I imagined for Chicago.', position: [43, 0, -.8], link: '../projects/dasurago/index.html', linkLabel: 'Explore DasuraGo' },
    ],
    prepareView(camera){
      const frustum=details.prepare(camera,economical||riverCoverage(camera.position)===0);
      if(frustum)traffic?.pack(frustum);
      endless.prepareView(frustum,camera.position);
      transit?.prepareView(frustum,camera.position);
    },
    refreshReflection:river.invalidate,
    setLowQuality(value) { economical=value;traffic?.setLowQuality(value);river.setLowQuality(value); architecture?.setLowQuality(value); nature?.setLowQuality(value); },
    setReducedMotion(value) { reduced=value;river.setReducedMotion(value); nature?.setReducedMotion(value); transit?.setReducedMotion(value); },
    setMood(storm) {
      architecture?.setMood(storm);
      transit?.setMood(storm);traffic?.setMood(storm);
      stormBlend = THREE.MathUtils.clamp(storm, 0, 1);
      windows.emissiveIntensity = 0.08 + stormBlend * 1.6;
      deliveries.setMood(stormBlend);
      research.setMood(stormBlend);
      warm.emissiveIntensity = 0.5 + stormBlend * 2.3;
      neon.emissiveIntensity = 0.7 + stormBlend * 2;
      pavement.roughness = 1 - stormBlend * .56;
      pavement.metalness = 0;
      wood.roughness = .83 - stormBlend * .52;
      cityGround.wet.value=stormBlend;
      cityGround.material.roughness=.95-stormBlend*.56;
      asphalt.roughness = 0.9 - stormBlend * 0.65;
      asphalt.metalness = stormBlend * 0.3;
      leaves.color.copy(dayLeaves).lerp(stormLeaves, stormBlend);
    },
    update(time, dt, player, railTime=time, view=player,pilot,roadster) {
      shopLights(view.x,stormBlend);
      updateOuterSkyline(view.x,stormBlend);
      city.update(view,time,stormBlend,economical,reduced);
      updateLandmarks(time,view.x,stormBlend,reduced);
      updateMarina(view,stormBlend,economical);
      updateRiverwalk(time,view.x,stormBlend,reduced,economical);
      updateDestinations(time,view.x,economical,reduced);
      river.update(time,stormBlend,view);
      for(const bank of groundBanks)bank.position.x=river.mesh.position.x;
      videoStand.update();
      research.root.visible=Math.hypot(view.x-58,view.z)<(economical?133:246);
      if(research.root.visible)research.update(time);
      if(endless.update(view)){
        populateDistrict();
        activeColliders = [...colliders,...endless.colliders];
        cameraObstacles.length = centralCameraCount;
        cameraObstacles.push(...endless.cameraObstacles);
      }
      architecture?.update(view);
      nature?.setWind(time,stormBlend);
      nature?.update(view);
      deliveries.update(dt,player,pilot);
      traffic?.update(time,dt,player,view.x,view.y,view.z,economical,roadster);transit?.update(railTime,dt,view);launch?.update(time,dt,view);
    },
  };
}
