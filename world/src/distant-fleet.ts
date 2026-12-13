import * as THREE from 'three';
import type {RoadVehicle} from './traffic.ts';

type Kind=RoadVehicle['kind'];
// Hub coordinates in the exported +Z-forward frames. Blender recentres
// the complete tractor / trailer assembly by 0.39275 m during export.
export const HUBS={
  semi:[7.31275,4.26275,2.94275,-6.14725,-7.38725],
  cybercab:[1.43,-1.43],
  cybertruck:[1.9632,-1.6718]
} as const;

type Point=[number,number,number];
// Position along body, half width, sill height, roof height, top half width.
type Section=[number,number,number,number,number];
const glass=0x1d3641,tyre=0x161b21,alloy=0x8b949a,frame=0x353d44;
const white=0xe5eae7,freight=0xd4dddc,gold=0xd79f5b,steel=0xadb7b9;

/** The same wheelbase, roof breaks and ground clearance as the nearby
 * Blender vehicles. A single reusable batch covers all three silhouettes. */
export function roadProfile(kind:Kind){
  const points:number[]=[],colors:number[]=[],paint=new THREE.Color();
  function face(a:Point,b:Point,c:Point,d?:Point){
    points.push(...a,...b,...c);
    if(d)points.push(...a,...c,...d);
    for(let i=0;i<(d?6:3);i++)colors.push(paint.r,paint.g,paint.b);
  }
  function body(tint:number,...sections:Section[]){
    paint.set(tint);
    const rings=sections.map(([z,w,y,h,u]):Point[]=>[[-w,y,z],[w,y,z],[u,h,z],[-u,h,z]]);
    const start=rings[0],end=rings[rings.length-1];
    face(start[3],start[2],start[1],start[0]);
    for(let i=1;i<rings.length;i++)for(let j=0;j<4;j++){
      const n=(j+1)%4;
      face(rings[i-1][j],rings[i-1][n],rings[i][n],rings[i][j]);
    }
    face(end[0],end[1],end[2],end[3]);
  }
  const box=(color:number,z:number,y:number,w:number,h:number,d:number)=>
    body(color,[z-d/2,w/2,y-h/2,y+h/2,w/2],[z+d/2,w/2,y-h/2,y+h/2,w/2]);
  if(kind==='semi'){
    body(white,[4.61,1.16,.39,3.37,1],[5.06,1.21,.4,3.66,1.04],
      [6.81,1.23,.34,3.66,1.04],[7.47,1.23,.34,3.04,1.02],
      [8.37,1.15,.36,1.57,.99],[8.79,.94,.42,1.24,.83]);
    body(glass,[5.73,1.226,1.84,3.37,1.103],[7.16,1.18,1.79,3.49,1.058],
      [7.65,1.167,1.79,2.94,1.053],[8.39,1.026,1.79,1.86,1.004]);
    box(frame,4.17,.72,1.93,.57,5.26);
    box(freight,-2.92,2.68,2.55,2.96,11.68);
    box(white,-2.92,4.16,2.58,.099,11.745);
    box(frame,-2.92,1.124,2.574,.153,11.75);
    box(freight,-1.15,.83,2.56,.63,6.2);
    box(alloy,-8.52,.507,2.4,.118,.158);
    // A centre seam, twin locking bars and hinges remain legible from a cab.
    const panel=(x:number,y:number,w:number,h:number,tint:number)=>{
      const a=x-w/2,b=x+w/2,p=y-h/2,q=y+h/2,z=-8.819;
      paint.set(tint);face([a,p,z],[a,q,z],[b,q,z],[b,p,z]);
    };
    panel(0,2.66,.056,2.895,frame);
    for(const s of [-1,1]){
      panel(s*.65,2.69,.041,2.68,alloy);
      for(const y of [1.45,2.56,3.89])panel(s*1.151,y,.222,.075,frame);
    }
  }else if(kind==='cybertruck'){
    body(steel,[-2.84,.99,.38,1.17,.95],[-1.05,1.016,.3,1.42,.948],
      [1.61,1.016,.3,1.11,.94],[2.84,.94,.36,1.01,.94]);
    body(glass,[-2.77,.795,1.11,1.197,.764],[-.56,.993,1.13,1.61,.891],
      [.46,.987,1.073,1.812,.85],[1.77,.96,1.01,1.073,.94]);
    box(frame,0,.302,1.95,.185,5.59);
  }else{
    body(gold,[-2.3,.87,.33,.919,.869],[-2.07,.97,.243,.971,.911],[-1.43,1.01,.21,1.01,.914],
      [-.22,.987,.2,1,.908],[1.27,1,.2,1.009,.913],[1.67,1,.2,.94,.922],
      [2.09,.971,.21,.861,.916],[2.31,.879,.32,.796,.853]);
    body(glass,[-1.074,.933,.973,1.306,.742],[-.545,.939,.975,1.423,.692],
      [.069,.931,.955,1.472,.675],[.47,.931,.92,1.414,.686],[1.255,.919,.881,1.014,.799]);
    // The gold canopy continues into the solid liftgate, with no rear glass.
    body(gold,[-2.299,.874,.893,.977,.79],[-1.43,.943,.984,1.204,.774],
      [-1.07,.943,.985,1.309,.747],[-.545,.708,1.372,1.43,.696],[.065,.686,1.422,1.48,.681]);
    box(frame,0,.22,1.74,.082,3.76);
  }
  for(const z of HUBS[kind])for(const side of [-1,1]){
    const r=kind==='semi'?(z<0?.48:.52):kind==='cybercab'?.345:.43;
    const width=kind==='semi'?(z<0?1.334:1.28):kind==='cybercab'?.99:1.083;
    const rim=(angle:number,x:number):Point=>[x,r+r*Math.cos(angle),z+side*r*Math.sin(angle)];
    const outer=side*width,inner=side*(width-.29);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,b=(i+1)*Math.PI/4;
      paint.set(tyre);
      face(rim(a,inner),rim(b,inner),rim(b,outer),rim(a,outer));
      face([outer,r,z],rim(a,outer),rim(b,outer));
    }
    paint.set(kind==='cybercab'?gold:kind==='semi'?alloy:frame);
    const hub=side*(width+.012),h=r*.48;
    if(kind==='cybercab'){
      const disc=(i:number):Point=>[hub,r+.284*Math.cos(i*Math.PI/4),z+side*.284*Math.sin(i*Math.PI/4)];
      for(let i=1;i<7;i++)face(disc(0),disc(i),disc(i+1));
      continue;
    }
    face([hub,r-h,z],[hub,r,z-h*side],[hub,r+h,z],[hub,r,z+h*side]);
  }
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  shape.computeVertexNormals();
  return shape;
}

export function createDistantFleet(parent:THREE.Object3D,cars:readonly Pick<RoadVehicle,'kind'>[],finishes:number[]){
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.21});
  const shapes={semi:roadProfile('semi'),cybertruck:roadProfile('cybertruck'),cybercab:roadProfile('cybercab')};
  const capacity=Object.values(shapes).reduce((n,g)=>n+g.attributes.position.count,0);
  const mesh=new THREE.BatchedMesh(cars.length,capacity,0,material);
  mesh.name='Wacker Drive · distant fleet';
  mesh.sortObjects=false;mesh.frustumCulled=false; // BatchedMesh culls each actor against the current camera.
  const keys={semi:mesh.addGeometry(shapes.semi),cybertruck:mesh.addGeometry(shapes.cybertruck),cybercab:mesh.addGeometry(shapes.cybercab)};
  for(const g of Object.values(shapes))g.dispose();
  const ids=cars.map(({kind},i)=>{
    const id=mesh.addInstance(keys[kind]);
    mesh.setColorAt(id,new THREE.Color(finishes[i%finishes.length]));
    return id;
  });
  parent.add(mesh);
  return {
    set(i:number,matrix:THREE.Matrix4,visible:boolean){
      mesh.setVisibleAt(ids[i],visible);
      if(visible)mesh.setMatrixAt(ids[i],matrix);
    },
    dispose(){mesh.dispose();material.dispose();}
  };
}
