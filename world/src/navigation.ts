import {STREETS, DISTRICTS, districtName} from './streets.ts';
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import {AIRSPACE, type Airspace} from './airspace.ts';
import { RAIL_LINES, sampleRail } from './transit.ts';
import {createGroundGuide} from './wayfinding.ts';
import type { Point } from './missions.ts';
import type { Exhibit, CollisionBox, WorldView } from './contracts.ts';

const TAU=Math.PI*2;
function circle(g:CanvasRenderingContext2D,x:number,z:number,r:number,color:string){
  g.fillStyle=color;g.beginPath();g.arc(x,z,r,0,TAU);g.fill();
}
export function location(p:Point){
  if(p.z<-74||p.z>31||Math.abs(p.x-31)>206&&p.z>-51&&p.z<0)return districtName(p);
  if(p.z>11)return 'Wacker Drive';
  if(p.z<-10&&p.z>-50)return Math.abs(p.x-31)<7?'Wabash Bridge':'Chicago River';
  if(p.x< -98&&p.x> -158)return 'West Market';
  if(p.x>150&&p.x<275)return 'Launch Harbor';
  if(p.z<=-50)return p.x>10&&p.x<29?'River Steps':'North Bank';
  if(p.x<-18&&p.x>-30)return 'Chicago Station';
  if(Math.abs(p.x-1.45)<4.5)return 'LaSalle Station';
  if(p.x>35&&p.x<52)return 'Jackson Station';
  if(p.x>=52&&p.x<65)return 'State–Lake';
  return 'The Riverwalk';
}
/** Leave the clock, rewind, lift and pedals reachable with both thumbs.
 * In short landscape views the strip between the panels remains open. */
export function courseMarkerTop(width:number,height:number,x:number,air:boolean){
  const left=x<Math.min(356,width*.5+16);
  const right=x>width-Math.min(255,width*.43+22);
  if(height<520){
    // In landscape the centre of the road is between the panels, even
    // at 667 × 375. Moving a centred flag down puts it over the player.
    const inGap=x>Math.min(279,width*.46)&&x<width-Math.min(247,width*.46);
    return height*(inGap?.27:.6);
  }
  if(left||right)return Math.min(height*.41,air&&right?304:257);
  return Math.min(height*.31,141);
}

export function createNavigation(canvas:HTMLCanvasElement,pin:HTMLElement,exhibits:Exhibit[],colliders:CollisionBox[],unseen:(id:string)=>boolean,airspace:Airspace,traffic:Pick<WorldView,'traffic'|'cityTraffic'>){
  const g=canvas.getContext('2d')!;
  const footRoute=createGroundGuide(colliders);
  const dest=new Vector3(),railPoint=new Vector3(),tangent=new Vector3();
  const value=pin.querySelector('span')!;
  const arrow=pin.querySelector('svg')!;
  let last=-1;
  return function draw(time:number,railTime:number,camera:PerspectiveCamera,p:Point,goal:Point|undefined,mode:'foot'|'air'|'rail'|'drive',canAct=false,circuit=false,rival?:Point,streets?:readonly Point[]){
    const next=mode==='foot'&&goal?footRoute(p,goal):goal;
    // The last walkable cell is often beside a solid relay or crew member.
    // A final approach inside that seed radius is already on the right path.
    const route=next&&goal&&next!==goal&&Math.hypot(next.x-goal.x,next.z-goal.z)>1.5?next:goal;
    pin.hidden=!route||canAct;
    if(route&&goal&&!canAct){
      // The arrow can point at a corner. The number always belongs to the
      // destination and only an available interaction replaces the marker.
      const turning=route!==goal;
      const dist=Math.hypot(p.x-goal.x,p.z-goal.z,p.y-goal.y);
      const label=(dist<10?dist.toFixed(1):Math.round(dist))+' m'+(turning?' to goal':'');
      pin.classList.toggle('turn',turning);
      if(value.textContent!==label)value.textContent=label;
      dest.set(route.x,route.y+(mode==='foot'?2.6:circuit&&mode==='air'?0:1),route.z).applyMatrix4(camera.matrixWorldInverse);
      const behind=dest.z>=0;
      const side=dest.x<0?-1:1;
      dest.applyMatrix4(camera.projectionMatrix);
      const off=behind||Math.abs(dest.x)>.88||Math.abs(dest.y)>.83;
      const margin=pin.parentElement?.classList.contains('takeoff')?82:turning?48:32;
      const x=behind?(side>0?innerWidth-margin:margin):MathUtils.clamp((.5+dest.x*.5)*innerWidth,margin,innerWidth-margin);
      const top=circuit?courseMarkerTop(innerWidth,innerHeight,x,mode==='air'):innerHeight<460?innerHeight*.38:Math.min(innerHeight*.32,190);
      const y=behind?innerHeight*.47:MathUtils.clamp((.5-.5*dest.y)*innerHeight,top,innerHeight*.66);
      pin.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) translate(-50%,-50%)';
      pin.classList.toggle('sight',circuit&&mode==='air'&&!off);
      arrow.style.transform='rotate('+(off?(behind||Math.abs(dest.x)>.88?side*90:dest.y>0?0:180):180)+'deg)';
    }
    if(time-last<1/20)return;
    last=time;
    const zoom=mode==='drive'?1.12:mode==='foot'?2.52:1.29;
    const range=160/zoom;
    g.setTransform(zoom,0,0,zoom,160-zoom*p.x,160-zoom*p.z);
    g.fillStyle='#101924e8';g.fillRect(p.x-range,p.z-range,2*range,2*range);
    g.fillStyle='#43515b';g.fillRect(p.x-range,-74,2*range,106);
    g.fillStyle='#19232a';g.fillRect(p.x-range,12,2*range,14);
    g.fillStyle='#19647b';g.fillRect(p.x-range,-50,2*range,40);
    let bridgeX=31+132*Math.round((p.x-31)/132);
    for(let i=bridgeX-132;i<=bridgeX+132;i+=132){
      g.fillStyle='#899197';g.fillRect(i-6,-50,12,40);
    }
    for(const r of STREETS){
      if(!Number.isFinite(r.lo))continue;
      const w=r.half*2;
      g.fillStyle=mode==='drive'?'#637482':'#273a45';
      if(r.east)g.fillRect(r.lo-r.half,r.axis-r.half,r.hi-r.lo+w,w);
      else g.fillRect(r.axis-r.half,r.lo,w,r.hi-r.lo);
    }
    if(mode==='drive')g.fillRect(p.x-range,10,2*range,17);
    for(const site of DISTRICTS)circle(g,site.x,site.z,4,'#'+site.ink.toString(16).padStart(6,'0'));
    // Draw the same footprint limits the drone collides with. Highlight
    // structures at the pilot's current height and mute roofs below it.
    for(const layer of [airspace.fixed,airspace.district,airspace.skyline,airspace.harbor]){
      for(const b of layer.footprints){
        if(b.left>p.x+range||b.right<p.x-range||b.near>p.z+range||b.far<p.z-range)continue;
        const w=b.right-b.left,d=b.far-b.near;
        const obstacle=mode==='air'&&p.y>b.bottom-1&&p.y<b.top+1;
        g.fillStyle=obstacle?'#637682':'#32414b';g.fillRect(b.left,b.near,w,d);
        g.fillStyle=obstacle?'#92aab2':'#42545e';g.fillRect(b.left,b.near,w,Math.min(d,1.8));
      }
    }
    if(mode==='air'){
      g.strokeStyle='#cbefec9e';g.lineWidth=1.75;g.setLineDash([5,5]);
      g.strokeRect(AIRSPACE.west,AIRSPACE.north,AIRSPACE.east-AIRSPACE.west,AIRSPACE.south-AIRSPACE.north);
      g.setLineDash([]);
    }
    if(mode!=='foot')for(const line of RAIL_LINES){
      g.strokeStyle='#'+line.color.toString(16).padStart(6,'0');g.lineWidth=2;g.beginPath();
      g.roundRect(line.centerX-line.halfStraight-line.radius,line.centerZ-line.radius,(line.halfStraight+line.radius)*2,2*line.radius,line.radius);
      g.stroke();
      sampleRail(line,railTime*line.speed+line.offset,railPoint,tangent);
      circle(g,railPoint.x,railPoint.z,3,g.strokeStyle);
    }
    if(mode==='drive'){
      if(streets){
        g.lineWidth=5/zoom;g.lineJoin='round';g.strokeStyle='#6df1dc';
        g.beginPath();g.moveTo(p.x,p.z);
        for(let i=1;i<streets.length;i++)g.lineTo(streets[i].x,streets[i].z);
        g.stroke();
      }
      // Paint moving headlights over the actual lanes. A long bar for a
      // semi shows why the gap behind it takes longer to open.
      const car=(x:number,z:number,dx:number,dz:number,length:number)=>{
        if(Math.abs(x-p.x)>range+10||Math.abs(z-p.z)>range+10)return;
        const half=Math.max(4.6,length)*.5;
        g.strokeStyle='#13212d';g.lineWidth=5.6;
        g.beginPath();g.moveTo(x-dx*half,z-dz*half);g.lineTo(x+dx*half,z+dz*half);g.stroke();
        g.strokeStyle='#c3dce5';g.lineWidth=3;g.stroke();
        circle(g,x+dx*half,z+dz*half,2.39,'#fff3b2');
      };
      for(const v of traffic.traffic)car(v.x,v.lane,v.direction,0,v.length);
      for(const v of traffic.cityTraffic)car(v.x,v.z,Math.cos(v.angle),Math.sin(v.angle),v.length);
      if(rival){
        circle(g,rival.x,rival.z,6.3,'#281822');
        circle(g,rival.x,rival.z,4.6,'#ff855d');
      }
    }
    if(mode==='foot')for(const item of exhibits){
      const [x,,z]=item.position;
      circle(g,x,z,3.7,'#10232c');
      circle(g,x,z,2.6,unseen(item.id)?'#89efff':'#81989c');
    }
    if(route){
      g.strokeStyle='#ffcc77';g.lineWidth=2.6/zoom;g.setLineDash([4/zoom,5/zoom]);
      g.beginPath();g.moveTo(p.x,p.z);g.lineTo(route.x,route.z);g.stroke();g.setLineDash([]);
      const d=Math.hypot(p.x-route.x,p.z-route.z);
      const q=Math.min(1,(range-13/zoom)/Math.max(d,.01));
      const x=p.x+(route.x-p.x)*q,z=p.z+(route.z-p.z)*q;
      if(route!==goal&&goal){
        circle(g,x,z,10/zoom,'#093440');circle(g,x,z,7/zoom,'#8bf5fb');
        const ratio=Math.min(1,(range-12/zoom)/Math.max(.01,Math.hypot(goal.x-p.x,goal.z-p.z)));
        circle(g,p.x+(goal.x-p.x)*ratio,p.z+(goal.z-p.z)*ratio,7/zoom,'#ffc863');
      }else{
        circle(g,x,z,11/zoom,'#382413');circle(g,x,z,8/zoom,'#ffc863');
      }
    }
    camera.getWorldDirection(dest);
    g.translate(p.x,p.z);g.rotate(Math.atan2(dest.x,-dest.z));g.scale(1/zoom,1/zoom);
    const cone=g.createLinearGradient(0,0,0,-80);cone.addColorStop(0,'#ffffff60');cone.addColorStop(1,'#ffffff00');
    g.fillStyle=cone;g.beginPath();g.moveTo(0,0);g.lineTo(-56,-80);g.lineTo(56,-80);g.fill();
    g.fillStyle='#fff';g.strokeStyle='#18232d';g.lineWidth=3;
    g.beginPath();g.moveTo(0,-18);g.lineTo(13,12);g.lineTo(0,7);g.lineTo(-13,12);g.closePath();g.stroke();g.fill();
  };
}
