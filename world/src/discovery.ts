import * as THREE from 'three';
const key='dasura2047-projects-v1';
export const PROJECT_IDS=['drone','transit'] as const;
export function createDiscovery(storage?:Pick<Storage,'getItem'|'setItem'>){
  let visited:string[]=[];
  try{const value=JSON.parse(storage?.getItem(key)||'[]');if(Array.isArray(value))visited=PROJECT_IDS.filter(id=>value.includes(id));}catch{/* Discovery still works without storage. */}
  const save=()=>{try{storage?.setItem(key,JSON.stringify(visited));}catch{}};
  return {
    get completed(){return visited.length;},
    visible(id:string){return PROJECT_IDS.includes(id as typeof PROJECT_IDS[number])&&!visited.includes(id);},
    visit(id:string){if(this.visible(id)){visited.push(id);save();}},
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
  if(points.length!==2||Math.abs(points[0].x-points[1].x)>=150||Math.abs(points[0].y-points[1].y)>=64)return;
  const [upper,lower]=points[0].y<=points[1].y?points:[points[1],points[0]];
  upper.y=THREE.MathUtils.clamp((upper.y+lower.y)/2-32,128,Math.max(128,height*.5-64));lower.y=upper.y+64;
}
