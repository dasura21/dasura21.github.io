import {Box3,InstancedMesh,MathUtils,Matrix4,Mesh,Vector3,type Object3D} from 'three';
import {RAIL_LINES,TUNNEL_RADIUS,railSupports} from './transit.ts';
import {LAUNCH_SITE} from './launch.ts';
import {terraceHeight,type BuildingSpec} from './architecture.ts';
import type {PlantSpec} from './nature.ts';

// The far banks, roofs and antennas are reachable. East and west the same
// streaming districts are used as on foot, with a bound on replay coordinates.
export const AIRSPACE={west:-4096,east:4096,north:-405,south:345,min:2.9,max:205} as const;
export const canLaunch=(x:number)=>Number.isFinite(x)&&x>=AIRSPACE.west&&x<=AIRSPACE.east;
export const SURVEY_LEVELS=[36,58,82] as const;
export const TRAY_REACH=10.55;
const pad=(name:string,x:number,side:'north'|'south',level:number)=>
  ({name,point:{x,y:SURVEY_LEVELS[level],z:side==='north'?-45:-16},side,level});
export const PORTS=[
  pad('Wabash Pier',20,'south',0),pad('Marina Pier',-35,'north',0),
  pad('West Works',-88,'north',0),pad('Jackson',49,'south',1),
  pad('Launch Pier',85,'south',1),pad('Sky Garden',-19,'north',2)
];

// The aircraft is 2.33 m across the guards. Include the diagonals and
// the pitch of the outer rotor rings. Suspended freight hangs 1.4 m below.
const SPAN=1.42, TOP=.79, DEPTH=.89, LOADED=1.54;
const cell=(x:number)=>Math.floor(x/12);
const key=(a:number,b:number)=>a*16384+b;
const clamp=MathUtils.clamp;
type Block={left:number;right:number;bottom:number;top:number;near:number;far:number};

/** Static obstacles are indexed at district changes. Each bucket includes
 * the aircraft radius, so a flight step needs one lookup per layer. */
export class AirGrid {
  private readonly buckets=new Map<number,Block[]>();
  readonly footprints:Block[]=[];
  clear(){this.buckets.clear();this.footprints.length=0;}
  get(x:number,z:number){return this.buckets.get(key(cell(x),cell(z)));}
  box(x:number,y:number,z:number,w:number,h:number,d:number){
    const block={left:x-w*.5,right:x+w*.5,bottom:y-h*.5,top:y+h*.5,near:z-d*.5,far:z+d*.5};
    if(block.top<.6||block.bottom>AIRSPACE.max+10||block.near>AIRSPACE.south+12||block.far<AIRSPACE.north-12)return;
    if(w>=6&&d>=6&&h>5)this.footprints.push(block);
    for(let a=cell(block.left-2);a<=cell(block.right+2);a++){
      for(let b=cell(block.near-2);b<=cell(block.far+2);b++){
        const id=key(a,b),list=this.buckets.get(id);
        if(list)list.push(block);else this.buckets.set(id,[block]);
      }
    }
  }
  /** Extract individual instance bounds, never the enclosing box around a
   * whole block. Exclude purely optical effects, text and tiny fasteners. */
  capture(root:Object3D){
    const b=new Box3(),m=new Matrix4();
    root.updateWorldMatrix(true,true);
    root.traverse(object=>{
      if(!(object instanceof Mesh)||object.material.transparent||object.material.visible===false)return;
      const instanced=object instanceof InstancedMesh;
      if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
      const count=object.userData.flightInstanceLimit??(instanced?object.count:1);
      for(let i=0;i<count;i++){
        if(instanced){object.getMatrixAt(i,m);m.premultiply(object.matrixWorld);}
        else m.copy(object.matrixWorld);
        b.copy(object.geometry.boundingBox).applyMatrix4(m);
        if(b.max.y<1.65||b.min.y>AIRSPACE.max+10)continue;
        const w=b.max.x-b.min.x,h=b.max.y-b.min.y,d=b.max.z-b.min.z;
        if(Math.max(w,h,d)<.65||w>80||d>80)continue;
        this.box(b.min.x+w/2,b.min.y+h/2,b.min.z+d/2,w,h,d);
      }
    });
  }
  buildings(specs:readonly BuildingSpec[],plants:readonly PlantSpec[]){
    for(const {x,z,w,d,h,kind} of specs){
      if(kind.startsWith('Portal'))continue; // individual floors leave the passage open
      const top=terraceHeight(kind,h);
      this.box(x,top/2,z,w+.33,top+.24,d+.33);
      if(kind==='Brick'){
        this.box(x,top+h*.35/36,z,w,h*.7/36,d);
        for(const side of [-1,1])this.box(x+w*.25*side,(h+top)/2,z,w*.22,h-top,d*.30);
      }else if(kind==='Limestone'){
        this.box(x,top+h*1.4/48,z,w*.74,h*2.8/48,d*.74);
        this.box(x,(h+top)/2,z,w*.5,h-top,d*.5);
      }else this.box(x,(top+h)/2,z,w*.56,h-top,d*.68);
    }
    for(const {x,y=0,z,scale:s,kind} of plants)if(kind!=='Shrub'){
      this.box(x,y+1.8*s,z,.52*s,3.6*s,.52*s);
      this.box(x,y+4.54*s,z,5.21*s,4.51*s,5.21*s);
    }
  }
}

// Distance to the centreline of each continuous stadium, including turns.
// The extra 19 cm accounts for the hoop, guideway lip and curve tessellation.
const SHELL=TUNNEL_RADIUS+.19;
const tracks=RAIL_LINES.map(t=>({...t,c:Math.cos(t.rotation),s:Math.sin(t.rotation)}));
export function tubeOffset(x:number,y:number,z:number,t:typeof tracks[number],out:Vector3){
  const dx=x-t.centerX,dz=z-t.centerZ;
  const u=dx*t.c-dz*t.s,v=dz*t.c+dx*t.s;
  const w=u-clamp(u,-t.halfStraight,t.halfStraight);
  const span=Math.sqrt(w*w+v*v);
  const k=span>1e-7?1-t.radius/span:0;
  return out.set(k*(w*t.c+v*t.s),y-t.height-1.45,span>1e-7?k*(v*t.c-w*t.s):t.radius);
}

function slide(velocity:Vector3,axis:'x'|'y'|'z',out:number){
  if(velocity[axis]*out<0)velocity[axis]=0;
}

/** Resolve in short substeps to remove only inward speed. Tangential speed
 * survives contact with concrete, guideway hoops and the undersides of decks. */
export class Airspace{
  readonly fixed=new AirGrid();
  readonly district=new AirGrid();
  readonly skyline=new AirGrid();
  readonly harbor=new AirGrid();
  readonly rotors=new AirGrid();
  private readonly layers=[this.fixed,this.district,this.skyline,this.harbor,this.rotors];
  private readonly radial=new Vector3();
  couriers:readonly Vector3[]=[];
  constructor(){
    for(const line of RAIL_LINES)for(const pier of railSupports(line)){
      this.fixed.box(pier.x,(line.height-.8)/2,pier.z,1.5,line.height+.4,1.5);
    }
    for(const {point:{x,y,z},side} of PORTS){
      this.fixed.box(x,y-2.71,z+(side==='north'?-1:1)*(TRAY_REACH+1),5.95,2.98,3.12);
    }
    const {x,z}=LAUNCH_SITE;
    this.fixed.box(x+4,1,z,45,2.7,35);
    this.fixed.box(x-.3,31.5,z-4,9.8,62,9);
    this.fixed.box(x,5.5,z+8,11.6,5.24,11.6);
    // The open landing cradle is a keep-clear area even between cycles.
    this.fixed.box(x,24,z+8,8.2,34,8.2);
    this.fixed.box(161,2.44,-3.7,3.86,3.86,3.86);
  }

  /** Use the live poses of both stages. A few short bands follow their tilt
   * without walling off the empty space when the rocket has climbed away. */
  trackLaunch(booster:Object3D,ship:Object3D,arms:number){
    this.harbor.clear();
    const {x,z}=LAUNCH_SITE;
    for(const side of [-1,1])this.harbor.box(x+side*(3.72+arms),35.4,z+2.49,1.13,3.85,17.3);
    for(const stage of [booster,ship]){
      const dx=-Math.sin(stage.rotation.z),dy=Math.cos(stage.rotation.z);
      const count=stage===booster?3:4,step=stage===booster?9.5:10.32;
      for(let j=0;j<count;j++){
        const y=(j+.5)*step-1,hx=stage===booster?3.35:7.65;
        const cy=stage.position.y+dy*y;
        if(cy>AIRSPACE.max+15)break;
        this.harbor.box(x+stage.position.x+dx*y,cy,z+stage.position.z,2*hx*dy+step*Math.abs(dx),
          step*dy+2*hx*Math.abs(dx),6.64);
      }
    }
  }
  /** Low passes follow the water taxis and then rise smoothly above traffic. */
  floor(x:number,z:number,loaded=false){
    const overRoad=1-MathUtils.smoothstep(Math.abs(z-18.5),8.6,13.8);
    const basin=(1-MathUtils.smoothstep(Math.abs(x),99,109))*(1-MathUtils.smoothstep(Math.abs(z+29.2),9,16));
    return AIRSPACE.min+.46*basin+2.55*overRoad+(loaded?.7:0);
  }
  resolve(p:Vector3,v:Vector3,loaded=false,dt=0){
    const under=loaded?LOADED:DEPTH;
    // A low roof can be entirely below the flight floor. Resolve the
    // floor first, or the roof may eject a descending pilot sideways.
    const floor=this.floor(p.x,p.z,loaded);
    let touched=p.y<floor;
    if(touched){p.y=floor;v.y=Math.max(0,v.y);}
    if(p.y>AIRSPACE.max-21&&dt>0){
      // Above the tower the lead stage may be rising beneath an aircraft
      // already at maximum altitude. Peel away before it can trap the pilot.
      const parts=this.harbor.get(p.x,p.z);
      if(parts)for(const b of parts){
        const gap=p.y-b.top;
        if(gap>26||gap< -3||p.x<b.left-4||p.x>b.right+4)continue;
        const dz=p.z-(b.near+b.far)*.5,edge=(b.far-b.near)*.5+SPAN+.3;
        if(Math.abs(dz)>edge)continue;
        const influence=(1-MathUtils.smoothstep(gap,10,26))*MathUtils.smoothstep(p.y,184,193);
        p.z+=(dz>=0?1:-1)*Math.min(edge-Math.abs(dz),14*influence*dt);
        break;
      }
    }
    for(let pass=0;pass<4;pass++){
      let contact=false;
      for(const layer of this.layers){
        const blocks=layer.get(p.x,p.z);
        if(!blocks)continue;
        for(const box of blocks){
          if(p.y<=box.bottom-TOP||p.y>=box.top+under||p.x<=box.left-SPAN||p.x>=box.right+SPAN||
             p.z<=box.near-SPAN||p.z>=box.far+SPAN)continue;
          const x=p.x*2<box.left+box.right?box.left-SPAN-p.x:box.right+SPAN-p.x;
          const z=p.z*2<box.near+box.far?box.near-SPAN-p.z:box.far+SPAN-p.z;
          const y=p.y*2<box.bottom+box.top+under-TOP?box.bottom-TOP-p.y:box.top+under-p.y;
          const canLift=p.y+y<=AIRSPACE.max&&p.y+y>=this.floor(p.x,p.z,loaded);
          const axis=canLift&&Math.abs(y)<Math.min(Math.abs(x),Math.abs(z))?'y':Math.abs(x)<Math.abs(z)?'x':'z';
          const out=axis==='x'?x:axis==='y'?y:z;
          p[axis]+=out+Math.sign(out)*.0001;
          slide(v,axis,out);
          contact=true;
        }
      }
      for(const other of this.couriers){
        const n=this.radial.subVectors(p,other),r=loaded?2.87:2.64;
        const d=n.lengthSq();if(d>=r*r)continue;
        if(d<1e-7)n.set(1,0,0);else n.multiplyScalar(1/Math.sqrt(d));
        p.addScaledVector(n,r-Math.sqrt(d)+.0002);
        v.addScaledVector(n,-Math.min(0,n.dot(v)));
        contact=true;
      }
      for(const line of tracks){
        if(Math.abs(p.y-line.height-1.45)>4.5||Math.abs(p.z-line.centerZ)>line.radius+4.5)continue;
        const n=tubeOffset(p.x,p.y,p.z,line,this.radial);
        const r=SHELL+(loaded&&n.y>0?LOADED:SPAN);
        const d2=n.lengthSq();
        if(d2>=r*r)continue;
        const dist=Math.sqrt(d2);
        if(dist<1e-6)n.set(0,1,0);else n.multiplyScalar(1/dist);
        p.addScaledVector(n,r-dist+.0001);
        v.addScaledVector(n,-Math.min(0,v.dot(n)));
        contact=true;
      }
      const x=clamp(p.x,AIRSPACE.west,AIRSPACE.east),z=clamp(p.z,AIRSPACE.north,AIRSPACE.south);
      const y=clamp(p.y,this.floor(x,z,loaded),AIRSPACE.max);
      if(x!==p.x){slide(v,'x',x-p.x);p.x=x;contact=true;}
      if(z!==p.z){slide(v,'z',z-p.z);p.z=z;contact=true;}
      if(y!==p.y){slide(v,'y',y-p.y);p.y=y;contact=true;}
      if(!contact)break;
      touched=true;
    }
    // If two moving surfaces have pinched the craft, resolve against their
    // union. This path runs only after all four contact iterations failed.
    if(touched&&!this.fits(p.x,p.y,p.z,loaded)){
      for(let i=1;i<=56;i++){
        const d=i*.25;
        for(let j=0;j<10;j++){
          const a=j*Math.PI/4;
          const x=p.x+(j<8?Math.cos(a)*d:0),z=p.z+(j<8?Math.sin(a)*d:0);
          const y=j<8?p.y:p.y+(j===8?d:-d);
          if(!this.fits(x,y,z,loaded))continue;
          p.set(x,y,z);v.set(0,0,0);return true;
        }
      }
    }
    return touched;
  }
  private fits(x:number,y:number,z:number,loaded:boolean){
    if(x<AIRSPACE.west||x>AIRSPACE.east||z<AIRSPACE.north||z>AIRSPACE.south||
      y<this.floor(x,z,loaded)||y>AIRSPACE.max)return false;
    if(!this.clear(x,y,z,.12))return false;
    for(const layer of this.layers){
      const boxes=layer.get(x,z);
      if(!boxes)continue;
      for(const b of boxes)if(y>b.bottom-TOP&&y<b.top+(loaded?LOADED:DEPTH)&&x>b.left-SPAN&&x<b.right+SPAN&&z>b.near-SPAN&&z<b.far+SPAN)return false;
    }
    for(const line of tracks){
      const n=tubeOffset(x,y,z,line,this.radial);
      if(n.lengthSq()<(SHELL+(loaded&&n.y>0?LOADED:SPAN))**2)return false;
    }
    for(const o of this.couriers)if((o.x-x)**2+(o.y-y)**2+(o.z-z)**2<(loaded?2.87:2.64)**2)return false;
    return true;
  }
  // A swept, padded lens test. Adjacent samples overlap even at grazing
  // incidence. This avoids scene raycasts against tens of thousands of panes.
  clear(x:number,y:number,z:number,r=.27){
    if(y<.48+r)return false;
    for(const o of this.couriers)if((o.x-x)**2+(o.y-y)**2+(o.z-z)**2<(1.16+r)**2)return false;
    // The camera may dip under the aircraft, but not into the path of a
    // passing Semi or the roof of a moving water taxi.
    if(Math.abs(z-18.5)<8.62+r&&y<4.54+r)return false;
    if(Math.abs(x)<101+r&&Math.abs(z+29.2)<8.7+r&&y<2.6+r)return false;
    for(const line of tracks){
      if(Math.abs(y-line.height-1.45)>SHELL+r||Math.abs(z-line.centerZ)>line.radius+SHELL+r)continue;
      if(tubeOffset(x,y,z,line,this.radial).lengthSq()<(SHELL+r)**2)return false;
    }
    for(const layer of this.layers){
      const blocks=layer.get(x,z);
      if(!blocks)continue;
      for(const b of blocks)if(y>b.bottom-r&&y<b.top+r&&x>b.left-r&&x<b.right+r&&z>b.near-r&&z<b.far+r)return false;
    }
    return true;
  }
  boomFraction(from:Vector3,offset:Vector3){
    const n=Math.ceil(offset.length()/.38);
    for(let j=1;j<=n;j++){
      const f=j/n;
      if(!this.clear(from.x+offset.x*f,from.y+offset.y*f,from.z+offset.z*f))return (j-1)/n;
    }
    return 1;
  }
}
