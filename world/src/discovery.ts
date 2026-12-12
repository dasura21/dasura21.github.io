import * as THREE from 'three';
const key='dasura2047-projects-v1';
// All four exhibits earn a visit. Only project stations get a quest pin.
export const STATION_IDS:readonly string[]=['drone','transit','vision','research'];
export function createDiscovery(storage?:Pick<Storage,'getItem'|'setItem'>){
  let visited:string[]=[];
  try{const value=JSON.parse(storage?.getItem(key)||'[]');if(Array.isArray(value))visited=STATION_IDS.filter(id=>value.includes(id));}catch{/* Discovery still works without storage. */}
  const save=()=>{try{storage?.setItem(key,JSON.stringify(visited));}catch{}};
  return {
    get completed(){return visited.length;},
    visited(id:string){return visited.includes(id);},
    visible(id:string){return id!=='vision'&&STATION_IDS.includes(id)&&!visited.includes(id);},
    visit(id:string){if(STATION_IDS.includes(id)&&!visited.includes(id)){visited.push(id);save();}},
    reset(){visited=[];save();},
  };
}
/** Clamp off-screen destinations to a readable compass-like marker. */
export function markerPosition(point:THREE.Vector3,camera:THREE.PerspectiveCamera,width:number,height:number){
  const view=point.clone().applyMatrix4(camera.matrixWorldInverse),ndc=point.clone().project(camera);
  const behind=view.z>=0;
  const x=behind?(view.x<0?80:width-80):(ndc.x*.5+.5)*width;
  const y=behind?height*.4:(-.5*ndc.y+.5)*height;
  return {x:THREE.MathUtils.clamp(x,80,Math.max(80,width-80)),y:THREE.MathUtils.clamp(y,128,height*.5),offscreen:behind||Math.abs(ndc.x)>1||Math.abs(ndc.y)>1};
}

export function separateMarkers(points:Array<{x:number;y:number}>,height:number){
  const ordered=[...points].sort((a,b)=>a.y-b.y),maximum=Math.max(128,height*.5);
  for(let i=1;i<ordered.length;i++)for(let j=0;j<i;j++)if(Math.abs(ordered[i].x-ordered[j].x)<150)ordered[i].y=Math.max(ordered[i].y,ordered[j].y+64);
  for(let i=ordered.length-1;i>=0;i--){
    ordered[i].y=Math.min(maximum,ordered[i].y);
    for(let j=i+1;j<ordered.length;j++)if(Math.abs(ordered[i].x-ordered[j].x)<150)ordered[i].y=Math.min(ordered[i].y,ordered[j].y-64);
    ordered[i].y=Math.max(128,ordered[i].y);
  }
}

export function createStationReminder(){
  let elapsed=0,remaining=10,shown=false,dismissed=false;
  return {
    dismiss(){dismissed=true;},
    update(dt:number,active:boolean){
      if(!active||dismissed)return false;
      const step=Math.min(.25,Math.max(0,dt));
      if(!shown){elapsed+=step;if(elapsed+1e-8<15)return false;shown=true;return true;}
      remaining-=step;return remaining>0;
    },
  };
}
