import type {Point} from './missions.ts';
import {stoppingDistance,type CarPose} from './drive.ts';
import {AVENUES,DISTRICTS,NORTH,SOUTH,STREETS,bounded,closestStreet,type Street,type XZ} from './streets.ts';

const row=[SOUTH[0],NORTH[1],NORTH[1],SOUTH[1]];
export const DROP_OFFS=DISTRICTS.map(({x},i)=>({x,y:0,z:row[i]}));
const gap=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
function project(p:XZ,r:Street):Point{
  const s=bounded(r.east?p.x:p.z,r.lo,r.hi);
  return {x:r.east?s:r.axis,y:0,z:r.east?r.axis:s};
}
const along=(a:Point,b:Point)=>a.x===b.x?'z':'x';

/** Join only the roads that really intersect. Segments of a bridge share
 * endpoints with its approaches, while walking bridges remain disconnected.
 * Rebuild this small graph on a new request or missed turn, never per frame. */
export function directions(from:XZ,id:number){
  type Node=Point&{edges:Node[];cost:number;via?:Node};
  const junctions=new Map<string,Node>();
  function node(p:Point){
    const key=p.x+','+p.z;
    let n=junctions.get(key);
    if(!n){
      n={...p,cost:Infinity,edges:[]};
      junctions.set(key,n);
    }
    return n;
  }
  const road=closestStreet(from);
  const start=node(project(from,road)),end=node(DROP_OFFS[id]);
  for(const r of STREETS){
    const at=(s:number)=>node({x:r.east?s:r.axis,y:0,z:r.east?r.axis:s});
    if(Number.isFinite(r.lo))at(r.lo);
    if(Number.isFinite(r.hi))at(r.hi);
    if(r.east)for(const x of AVENUES)at(x);
  }
  for(const r of STREETS){
    const axis=r.east?'x':'z',cross=r.east?'z':'x';
    const nodes=[...junctions.values()].filter(p=>p[cross]===r.axis&&p[axis]>=r.lo&&p[axis]<=r.hi);
    nodes.sort((a,b)=>a[axis]-b[axis]);
    for(let i=1;i<nodes.length;i++){
      const a=nodes[i-1],b=nodes[i];
      a.edges.push(b);b.edges.push(a);
    }
  }
  end.cost=0;
  const pending=new Set(junctions.values());
  while(pending.size){
    let next=end,cost=Infinity;
    for(const j of pending)if(j.cost<cost){next=j;cost=j.cost;}
    if(!Number.isFinite(cost)||next===start)break;
    pending.delete(next);
    for(const n of next.edges){
      const turn=next.via&&along(n,next)!==along(next,next.via);
      const score=cost+gap(n,next)+(turn?9:0);
      if(score<n.cost){n.cost=score;n.via=next;}
    }
  }
  const path:Point[]=[];
  for(let n:Node|undefined=start;n;n=n.via){
    if(n!==start&&n.via&&along(path.at(-1)!,n)===along(n,n.via))continue;
    path.push({x:n.x,y:0,z:n.z});
  }
  return path;
}

/** Positive prefers east or north. A newly summoned car should leave
 * in the intended direction even if it needs the opposite travel lane. */
export function departure(p:XZ,id:number){
  const [a,b]=directions(p,id);
  return !b||b.x>a.x||b.z<a.z?1:-1;
}

function turnName(a:XZ,b:XZ,c:XZ){
  return (b.x-a.x)*(c.z-b.z)-(b.z-a.z)*(c.x-b.x)>0?'↱ Right':'↰ Left';
}

export class StreetTrip{
  readonly id:number;
  path:Point[];
  remaining=0;
  hint='';
  parking=false;
  private maneuver='';
  constructor(p:CarPose,id:number){
    this.id=id;this.path=directions(p,id);
    this.update(p);
  }
  get goal(){return this.path[1]??this.path[0];}
  get destination(){return DROP_OFFS[this.id];}
  get arrived(){return this.remaining<15;}
  parkNow(p:CarPose&{speed:number},rain:number){
    if(this.arrived)return true;
    if(this.path.length>2||p.speed<=0)return false;
    const d=stoppingDistance(p.speed,rain);
    const dx=p.x+Math.sin(p.heading)*d-this.destination.x;
    const dz=p.z-Math.cos(p.heading)*d-this.destination.z;
    return Math.hypot(dx,dz)<14;
  }
  update(p:CarPose,canReroute=true){
    // Lead the world pin into the new block before the front wheels get
    // there, but keep calling the turn until the nose points down it.
    if(this.path.length>2&&gap(p,this.goal)<9.5){
      this.maneuver=turnName(this.path[0],this.goal,this.path[2])+' now';
      this.path.shift();
    }
    const a=this.path[0],b=this.goal,dx=b.x-a.x,dz=b.z-a.z;
    const x=bounded(p.x,Math.min(a.x,b.x),Math.max(a.x,b.x)),z=bounded(p.z,Math.min(a.z,b.z),Math.max(a.z,b.z));
    if(canReroute&&Math.hypot(p.x-x,p.z-z)>12){
      this.maneuver='';this.path=directions(p,this.id);
      this.update(p,false);
      return;
    }
    const dist=gap(p,b);
    this.remaining=dist;
    for(let i=2;i<this.path.length;i++)this.remaining+=gap(this.path[i-1],this.path[i]);
    if(this.arrived){this.hint='Park near the marker';return;}
    const back=dx*Math.sin(p.heading)-dz*Math.cos(p.heading);
    if(this.maneuver){
      const length=Math.hypot(dx,dz);
      const along=((p.x-a.x)*dx+(p.z-a.z)*dz)/length;
      if(back<.76*length&&along<8){this.hint=this.maneuver;return;}
      this.maneuver='';
    }
    if(back<-.48*Math.hypot(dx,dz)&&dist>11){this.hint='Turn around';return;}
    const c=this.path[2];
    if(!c){this.hint='Continue to the pin';return;}
    this.hint=turnName(a,b,c)+(dist<13?' now':' in '+Math.round(dist)+' m');
  }
}
