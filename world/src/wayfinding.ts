import {footRoute, type Point} from './missions.ts';
import type {CollisionBox} from './contracts.ts';

// Ground routing is shared by the radar and the world marker. The cost field
// covers the authored neighbourhoods. Beyond them, use the repeating bridges.
const left=-198, north=-73, pitch=.5, width=793, height=209;
const cells=width*height;
const index=(x:number,z:number)=>Math.round((x-left)/pitch)+width*Math.round((z-north)/pitch);
const east=(n:number)=>left+(n%width)*pitch;
const south=(n:number)=>north+Math.floor(n/width)*pitch;
const inside=(p:Point)=>p.x>left+1&&p.x<196&&p.z>=north&&p.z<=31;

export function createGroundGuide(boxes:readonly CollisionBox[]){
  const blocked=new Uint8Array(cells);
  const parent=new Int32Array(cells),queue=new Int32Array(cells);
  // Moving people and vehicles should yield rather than reroute the player.
  for(const {center:[x,y,z],half:[w,h,d],dynamic} of boxes){
    if(dynamic||y+h<.04||y-h>1.91)continue;
    const x0=Math.max(1,Math.ceil((x-w-.48-left)/pitch));
    const x1=Math.min(width-2,Math.floor((x+w+.48-left)/pitch));
    const z0=Math.max(1,Math.ceil((z-d-.48-north)/pitch));
    const z1=Math.min(height-2,Math.floor((z+d+.48-north)/pitch));
    if(x0>x1)continue;
    for(let j=z0;j<=z1;j++)blocked.fill(1,j*width+x0,j*width+x1+1);
  }
  for(let i=0;i<width;i++)blocked[i]=blocked[cells-i-1]=1;
  for(let i=0;i<cells;i+=width)blocked[i]=blocked[i+width-1]=1;

  let target:Point|undefined;
  const offsets=[-width,1,width,-1];
  function prepare(goal:Point){
    target=goal;
    parent.fill(-1);
    let end=0;
    // Relay posts and robots are solid. Seed from all sides, inside the
    // interaction radius, so the pin doesn't send us around to the back.
    const seed=index(goal.x,goal.z);
    for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
      const n=seed+dx+dz*width;
      if(blocked[n]||Math.hypot(east(n)-goal.x,south(n)-goal.z)>1.49)continue;
      queue[end++]=n;parent[n]=n;
    }
    for(let head=0;head<end;head++){
      const n=queue[head];
      for(let i=0;i<4;i++){
        const next=n+offsets[i];
        if(blocked[next]||parent[next]>=0)continue;
        parent[next]=n;queue[end++]=next;
      }
    }
  }
  function clear(p:Point,x:number,z:number){
    const length=Math.hypot(x-p.x,z-p.z),steps=Math.ceil(length/.21);
    for(let i=steps-1;i>1;i--){
      const t=i/steps;
      if(blocked[index(p.x+(x-p.x)*t,p.z+(z-p.z)*t)])return false;
    }
    return true;
  }

  const turn={x:0,y:0,z:0};
  const stairs={x:25.65,y:0,z:-57};
  return (p:Point,d:Point):Point=>{
    if(!inside(p)||!inside(d))return footRoute(p,d);
    if(d.y>0&&(p.y>.15||Math.hypot(p.x-stairs.x,p.z-stairs.z)<1.8))return d;
    const goal=d.y>0?stairs:d;
    if(Math.hypot(p.x-goal.x,p.z-goal.z)<2.55||clear(p,goal.x,goal.z))return goal;
    if(goal!==target)prepare(goal);
    let here=index(p.x,p.z);
    if(parent[here]<0){
      // If standing flush against a wall, choose a nearby free square.
      let best=Infinity;
      for(let dz=-2;dz<=2;dz++)for(let dx=-2;dx<=2;dx++){
        const n=index(p.x,p.z)+dz*width+dx;
        if(!(parent[n]>=0))continue;
        const distance=Math.hypot(east(n)-p.x,south(n)-p.z);
        if(distance<best){here=n;best=distance;}
      }
      if(!Number.isFinite(best))return footRoute(p,goal);
    }
    // String-pull the field. Scan from the destination back toward us,
    // skipping most candidates on long straights. No graph work per frame.
    let last=0;
    queue[0]=here;
    while(parent[here]!==here){here=parent[here];queue[++last]=here;}
    for(let i=last;i>0;i-=i>32?4:1){
      const n=queue[i],x=east(n),z=south(n);
      if(clear(p,x,z)){turn.x=x;turn.z=z;return turn;}
    }
    turn.x=east(queue[Math.min(last,1)]);turn.z=south(queue[Math.min(last,1)]);
    return turn;
  };
}
