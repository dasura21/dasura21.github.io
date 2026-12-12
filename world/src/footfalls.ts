import * as THREE from 'three';

type Contact='Heel'|'Flat'|'Toe'|'Air';
type Plant={start:number;end:number};
export const HISTORY_SECONDS=2;

// The web model binds every rubber vertex to one ankle. Measure that
// actual outsole and cache the local hull once. Reading the vertical row
// of the ankle matrix avoids CPU skinning an entire mesh each frame.
function measureSole(mesh:THREE.SkinnedMesh,ankle:THREE.Object3D){
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes;
  const vertices:THREE.Vector3[]=[];
  const inverse=ankle.matrixWorld.clone().invert();
  for(let i=0;i<position.count;i++){
    if(mesh.skeleton.bones[skinIndex.getX(i)]!==ankle||skinWeight.getX(i)<.999)continue;
    const p=mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
    vertices.push(p);
  }
  if(!vertices.length)throw Error('The motion viewer needs rigid soles');
  return ()=>{
    ankle.updateWorldMatrix(true,false);
    const m=ankle.matrixWorld.elements;
    let low=Infinity;
    for(const p of vertices)low=Math.min(low,m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13]);
    // A small tolerance accounts for the collision skin and tread relief.
    if(low>.012)return 'Air';
    if(m[9]>.082)return 'Heel';
    if(m[9]<-.082)return 'Toe';
    return 'Flat';
  };
}

/** A time window in simulation seconds. The studio can pause and single-step
 * this trace without making a quarter-speed walk report a quarter of its cadence. */
export function footfalls(root:THREE.Group){
  const mesh=root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  root.updateMatrixWorld(true);mesh.skeleton.update();
  const feet=['Ankle_L','Ankle_R'].map(name=>({
    phase:'Flat' as Contact,intervals:[] as Plant[],
    sample:measureSole(mesh,root.getObjectByName(name)!),
  }));
  const strikes:number[]=[];
  let lastFoot=-1,now=0;
  function clear(){strikes.length=0;lastFoot=-1;}
  return {
    feet,
    get time(){return now;},
    get cadence(){
      if(strikes.length<3)return 0;
      return Math.round(60*(strikes.length-1)/(strikes.at(-1)!-strikes[0]));
    },
    record(time:number,walking:boolean){
      now=time;
      if(!walking||time-(strikes.at(-1)??time)>1.42)clear();
      for(const [side,foot] of feet.entries()){
        const before=foot.phase,phase=foot.sample();
        const log=foot.intervals;
        foot.phase=phase;
        if(phase!=='Air'){
          if(!log.length||before==='Air')log.push({start:now,end:now});
          else log.at(-1)!.end=now;
          if(before==='Air'&&walking){
            if(side===lastFoot||now-(strikes.at(-1)??-1)<.16)clear();
            strikes.push(now);lastFoot=side;
            if(strikes.length>5)strikes.shift();
          }
        }
        while(log.length&&log[0].end<now-HISTORY_SECONDS)log.shift();
      }
    },
  };
}
