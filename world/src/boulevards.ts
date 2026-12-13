import * as THREE from 'three';
import {AVENUES, CITY, DISTRICTS, NORTH, SOUTH, crossesRiver} from './streets.ts';
import {createAsphalt,type DrivingLights} from './surfaces.ts';
import type {BuildingSpec} from './architecture.ts';
import type {PlantSpec} from './nature.ts';
import type {Airspace} from './airspace.ts';
import type {DetailView} from './detail-view.ts';
import {cluster, randomSource} from './scenery.ts';
import {createFestivalSites} from './festival-sites.ts';

type Triple=[number,number,number];
export type Obstacle=(p:Triple,size:Triple,camera?:boolean,tread?:boolean)=>void;
const paint=0xe4e1c9,signal=0xffb64b,basalt=0x374654,zinc=0x71828b,cream=0xc6c1b4;

export function createBoulevards(scene:THREE.Scene,solid:Obstacle,paving:THREE.Material,details:DetailView,airspace:Airspace,lights:DrivingLights){
  const plants:PlantSpec[]=[],towers:BuildingSpec[]=[];
  const city=new THREE.Group();city.name='Chicago · the outer wards';scene.add(city);
  const asphalt=createAsphalt(true,lights);
  const ground=new THREE.InstancedMesh(new THREE.BoxGeometry(),paving,2);
  const street=new THREE.InstancedMesh(ground.geometry,asphalt,68);
  ground.name='Walkable city blocks';street.name='Seven avenues · four motor bridges';
  ground.count=street.count=0;
  ground.receiveShadow=street.receiveShadow=true;
  city.add(ground,street);
  const transform=new THREE.Object3D();
  function slab(mesh:THREE.InstancedMesh,x:number,z:number,w:number,d:number,y:number){
    transform.position.set(x,y-.064,z);transform.scale.set(w,.128,d);transform.updateMatrix();
    mesh.setMatrixAt(mesh.count++,transform.matrix);
  }
  const {left,right,top,bottom}=CITY;
  for(const [a,b] of [[top,-74],[31,bottom]])slab(ground,31,(a+b)/2,right-left,b-a,-.022);
  const kit=cluster(city,'Avenues · enamel, limestone and iron',{block:5350,rod:480,light:1150,shadow:620});
  const {add,strut,shadow}=kit;
  const rng=randomSource(2304);
  function tree(x:number,z:number){
    const scale=.92+.22*rng();
    plants.push({x,z,scale,kind:rng()>.48?'Elm':'Maple'});
    add('block',basalt,x,.007,z,1.64,.05,1.64);
    add('block',0x404a30,x,.039,z,1.38,.022,1.38);
    shadow(x,z,7.8,6.8,.61,-.006);
    solid([x,1.8,z],[.57,3.6,.57],false);
  }
  // Junctions belong to east/west streets. Vertical strips terminate at
  // the same edges, avoiding stacked surfaces and long-distance z fighting.
  for(const z of [...NORTH,...SOUTH])slab(street,31,z,806.7,15.6,-.006);
  for(const x of AVENUES){
    for(const [a,b] of [[-346.2,-263.8],[-248.2,-168.8],[27,74.2],[89.8,180.2],[195.8,286.2]]){
      slab(street,x,(a+b)/2,14.7,b-a,-.006);
    }
    if(crossesRiver(x)||x===31)slab(street,x,-113.6,14.7,79.2,-.006);
    if(crossesRiver(x)){
      slab(street,x,-62,14.7,24,.002);
      slab(street,x,-30,11.25,40,.041);
      slab(street,x,0,14.7,20,.002);
      for(const s of [-1,1]){
        const xx=x+s*5.34;
        add('block',paint,xx,.047,-30,.12,.009,40);
        for(let k=0;k<10;k++)add('light',0xffbf64,xx,.054,-48+k*4,.12,.014,.46);
        for(const z of [-54,-6])add('block',paint,x+6.35*s,.011,z,.135,.012,7,0,s*(z===-6?1:-1)*.29);
      }
    }
  }
  /** Recessed stop bars, a double amber line and zebra stripes. No paint
   * crosses a junction. One batch also holds the pavement below street lamps. */
  function run(east:boolean,axis:number,lo:number,hi:number,lights=true){
    const centre=(lo+hi)/2,length=hi-lo;
    function paintLine(along:number,across:number,w:number,d:number,color:number){
      add('block',color,east?along:axis+across,.006,east?axis+across:along,east?w:d,.014,east?d:w);
    }
    for(const s of [-1,1]){
      paintLine(centre,.123*s,length-25,.081,signal);
      const end=centre+s*length/2;
      paintLine(end-s*12.31,(east?1:-1)*s*3.28,.34,6.2,paint);
      for(let j=-5;j<=5;j++)paintLine(end-s*10.1,j*1.12,2.4,.48,paint);
      const off=(east?8.77:8.35)*s;
      const pos=end-s*15.3,x=east?pos:axis+off,z=east?axis+off:pos;
      if(!lights)continue;
      const dx=east?0:-s*1.53,dz=east?-s*1.53:0;
      add('rod',basalt,x,3,z,.144,6,.144);
      add('rod',zinc,x,.4,z,.302,.8,.302);
      strut(basalt,[x,5.44,z],[x+dx,6.13,z+dz],.138,'block');
      add('block',basalt,x+dx,6.17,z+dz,east?.44:1.4,.17,east?1.4:.44);
      add('light',0xfff3ce,x+dx,6.079,z+dz,east?.372:1.28,.04,east?1.28:.372);
      add('light',0xffce77,x,1.21,z,.166,.1,.166);
      solid([x,3,z],[.178,6,.178],false);
      // A recessed drainage grate and a low curb along the straight.
      const curb=east?7.83:7.39;
      add('block',cream,east?centre:axis+s*curb,.02,east?axis+s*curb:centre,east?length-28:.23,.083,east?.23:length-28);
      paintLine(pos,6.97*s,1.02,.43,basalt);
      for(let n=-3;n<=3;n++)paintLine(pos+n*.134,6.97*s,.053,.46,zinc);
    }
  }
  for(const z of [...NORTH,...SOUTH])for(let j=0;j<6;j++)run(true,z,AVENUES[j],AVENUES[j+1]);
  for(const x of AVENUES){
    for(const [lo,hi] of [[-354,-256],[-256,-161],[18.5,82],[82,188],[188,294]])run(false,x,lo,hi);
    if(crossesRiver(x)||x===31)run(false,x,-161,-74,false);
  }
  // The same concept of a city lot drives the floor plan, skyline, camera
  // obstruction and airspace. Leave the middle of each block walkable.
  function building(x:number,z:number,w:number,d:number,h:number,kind:BuildingSpec['kind']){
    towers.push({x,z,w,d,h,kind});
    solid([x,h/2,z],[w,h,d]);
    shadow(x,z,w*1.67,d*1.75,.75,-.016);
    const color=kind==='Glass'?0x81cfff:kind==='Brick'?0xff9753:0xffdb92;
    const s=z>0?-1:1;
    // Cantilevered shop canopies and a light under the soffit.
    add('block',basalt,x,3.93,z+s*(d/2+.96),w*.77,.21,2.11);
    add('light',color,x,3.827,z+s*(d/2+1.95),w*.76,.08,.075);
    for(const dir of [-1,1])add('block',zinc,x+w*.382*dir,4.07,z+s*(d/2+.98),.08,.2,2);
  }
  const kinds=['Glass','Limestone','Brick'] as const;
  for(const [a,b] of [[-354,-256],[-256,-161],[-161,-74],[82,188],[188,294]]){
    const z=(a+b)/2;
    for(let col=0;col<6;col++){
      const x=AVENUES[col]+66;
      const isSite=DISTRICTS.some(site=>site.x===x&&site.z===z);
      // Custom towers on the north bank already have their own lots.
      const river=a===-161||a===-256&&col>=1&&col<=3;
      if(!isSite&&!river){
        for(const s of [-1,1])for(const side of [-1,1]){
          const w=30+9*rng(),d=22+7*rng(),xx=x+side*30,zz=z+s*((b-a)/2-15-d/2);
          const kind=kinds[Math.floor(rng()*3)];
          const h=(kind==='Brick'?21:kind==='Limestone'?38:66)+rng()*(kind==='Glass'?80:27);
          building(xx,zz,w,d,h,kind);
        }
      }else if(!isSite&&a===-161&&(col===0||col===5||col===4)){
        for(const s of [-1,1])building(x+s*27,-132,26,22,43+rng()*62,kinds[col%3]);
      }else if(!isSite&&a===-256){
        for(const s of [-1,1])building(x+s*29,-230,28,20,46+rng()*62,kinds[(col+1)%3]);
      }
      if(a!==-161)for(const s of [-1,1]){
        for(const delta of [-38,0,38])tree(x+delta,z+s*((b-a)/2-11.45));
        tree(x+s*53.35,z);
      }
    }
  }
  // Low perimeter walls have visible crowns. Walkers can leave the new
  // neighborhoods on either bank and continue along the endless promenade.
  function boundary(x:number,z:number,w:number,d:number){
    add('block',zinc,x,.98,z,w,2,d);
    add('block',cream,x,2.02,z,w+.08,.11,d+.08);
    add('light',0xe5bb84,x,1.73,z,w+.013,.064,d+.013);
    solid([x,1,z],[w,2,d]);
  }
  for(const z of [top,bottom])boundary(31,z,right-left,.42);
  for(const x of [left,right])for(const [a,b] of [[top,-74],[31,bottom]])boundary(x,(a+b)/2,.42,b-a);
  // A screen of stepped buildings just beyond the last intersection.
  for(let i=0;i<23;i++){
    const x=-371+i*36;
    for(const z of [top-18,bottom+19]){
      const h=31+92*rng();
      towers.push({x,z,w:30,d:27,h,kind:kinds[(i+(z>0?0:1))%3]});
    }
  }
  kit.flush();
  for(const mesh of kit.batches.values()){mesh.castShadow=false;details.register(mesh);}
  const sites=createFestivalSites(city,solid,airspace);
  function update(view:THREE.Vector3,time:number,storm:number,low:boolean,reduced:boolean){
    asphalt.roughness=.9-.65*storm;asphalt.metalness=.3*storm;
    sites(view,time,storm,low,reduced);
  }
  return {towers,plants,update};
}
