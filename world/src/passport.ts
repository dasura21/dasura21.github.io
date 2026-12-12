import type {Exhibit} from './contracts.ts';
import type {Point} from './missions.ts';
import {PLACES} from './atlas.ts';

const key='dasura-river-passport-v1';
type StorageAccess=Pick<Storage,'getItem'|'setItem'>;
const STAND_REACH=4.2;
function withinReach(p:Point,x:number,z:number){
  return Math.hypot(x-p.x,z-p.z)<STAND_REACH;
}
export type Stamp={id:string;name:string;point:Point};

export function standAt(exhibits:Exhibit[],p:Point){
  return exhibits.find(e=>withinReach(p,e.position[0],e.position[2]));
}

/** Guide shortcuts track exhibit views. Only interactions at an actual
 * stand earn a passport stamp. Earned stamps survive pausing the walk. */
export class RiverPassport{
  private storage?:StorageAccess;
  readonly stops:Stamp[];
  private earned=new Set<string>();
  private next?:Stamp;

  constructor(exhibits:Exhibit[],storage?:StorageAccess){
    this.storage=storage;
    this.stops=PLACES.flatMap(place=>{
      const exhibit=exhibits.find(e=>e.id===place.exhibit);
      if(!exhibit)return [];
      const [x,y,z]=exhibit.position;
      return [{id:exhibit.id,name:place.title,point:{x,y,z}}];
    }).sort((a,b)=>a.point.x-b.point.x);
    try{
      const data=JSON.parse(storage?.getItem(key)||'null');
      if(Array.isArray(data?.earned)){
        for(const stop of this.stops)if(data.earned.includes(stop.id))this.earned.add(stop.id);
        this.next=this.stops.find(stop=>data.next===stop.id&&!this.has(stop.id));
      }
    }catch{/* A private session can collect the whole set in memory. */}
  }
  private save(){
    try{this.storage?.setItem(key,JSON.stringify({earned:[...this.earned],next:this.next?.id}));}catch{}
  }
  get count(){return this.earned.size;}
  get complete(){return this.stops.length>0&&this.count===this.stops.length;}
  get target(){return this.next;}
  has(id:string){return this.earned.has(id);}
  // Walking from the nearer remaining end avoids backtracking along the
  // south bank. A visitor already at a stand gets that stamp first.
  first(p:Point){
    const open=this.stops.filter(stop=>!this.has(stop.id));
    if(!open.length)return;
    const distance=(s:Stamp)=>Math.hypot(s.point.x-p.x,s.point.z-p.z);
    const west=open[0],east=open[open.length-1];
    return open.find(stop=>distance(stop)<STAND_REACH)??(distance(west)<=distance(east)?west:east);
  }
  start(p:Point){this.next=this.first(p);this.save();return this.next;}
  stop(){if(this.next){this.next=undefined;this.save();}}
  stamp(id:string,p:Point){
    if(this.has(id))return false;
    const stop=this.stops.find(stop=>stop.id===id);
    if(!stop||!withinReach(p,stop.point.x,stop.point.z))return false;
    this.earned.add(id);
    if(this.next)this.next=this.first(p);
    this.save();
    return true;
  }
}
