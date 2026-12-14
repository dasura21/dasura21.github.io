import type {AirLeg} from './courses.ts';
import type {Point} from './missions.ts';
import {DISTRICTS} from './streets.ts';

// The stunt, moving geometry and airspace must use the same axle and phase.
export const WHEEL={x:DISTRICTS[2].x,y:29,z:DISTRICTS[2].z-12,radius:24,spokes:18,rate:.064};
export const SECTOR=Math.PI*2/WHEEL.spokes;
export const GAP={x:WHEEL.x+16.35*Math.sin(SECTOR/2),y:WHEEL.y+16.35*Math.cos(SECTOR/2),z:WHEEL.z};
export const RIM_DEPTH=4;
export const THROAT=1.78;
export const STUNT:AirLeg={
  kind:'fly',start:{x:GAP.x,y:GAP.y-12,z:GAP.z+50},limit:24,expert:24,
  gates:[{point:{...GAP,z:GAP.z+23},type:'ring'},{point:GAP,type:'ring'}]
};

function spokeOffset(x:number,y:number,time:number){
  const phase=Math.atan2(x-WHEEL.x,y-WHEEL.y)-time*WHEEL.rate;
  return phase-SECTOR*Math.round(phase/SECTOR);
}

/** The signal predicts the gap when the pilot arrives, allowing for
 * acceleration out of a hover. Reduced motion leaves a fixed open slot. */
export function launchWindow(p:Point,forward:number,time?:number,yaw=0,lit=false){
  if(p.z<GAP.z+RIM_DEPTH)return 0;
  const z=p.z-GAP.z;
  // Face gate aims at the rear hoop. Predict where the nose will be
  // halfway through the wheel, including an oblique approach in rain.
  const speed=14*Math.cos(yaw);
  if(speed<1)return Infinity;
  const lead=z/speed+Math.max(0,1-forward/speed)/3.9;
  const slope=Math.tan(yaw),x=p.x-z*slope;
  if(Math.hypot(Math.abs(x-GAP.x)+RIM_DEPTH*Math.abs(slope),p.y-GAP.y)>THROAT-.13)return Infinity;
  const phase=spokeOffset(x,p.y,time===undefined?0:time+lead);
  const radius=Math.hypot(x-WHEEL.x,p.y-WHEEL.y);
  if(time===undefined)return Math.abs(Math.sin(phase))*radius>2.04?0:Infinity;
  // A green light needs space for both ends of the fuselage, the rear
  // spoke plane and the pilot's reaction. Close the signal before the
  // middle of the gap reaches the projected crossing.
  const until=(phase+SECTOR*.5)/WHEEL.rate,period=SECTOR/WHEEL.rate;
  const open=Math.min(.56,(SECTOR*.5-Math.asin(1.94/radius))/WHEEL.rate-.285);
  // Don't flash green during the last fraction of an opening. Once the
  // light is on, allow for a reaction and the first frames of acceleration.
  if(lit){
    const late=forward>.5?.42:.275;
    if(until>=period-late||until<=open+.07)return 0;
  }
  if(until<Math.min(.43,open-.125))return until+period-open;
  return Math.max(0,until-open);
}

/** Check both spoke planes, even when a boost or a low frame rate carries
 * the aircraft over a plane between frames. A side entry cannot score. */
export function wheelPass(from:Point,to:Point,dt:number,time?:number){
  const a=from.z-GAP.z,b=to.z-GAP.z;
  if(b>42||Math.abs(to.x-GAP.x)>21||Math.abs(to.y-GAP.y)>20)return 'Off course';
  if(Math.min(a,b)>RIM_DEPTH||Math.max(a,b)<-RIM_DEPTH)return;
  for(const edge of [RIM_DEPTH,-RIM_DEPTH]){
    const u=a===b?Number(edge<0):Math.max(0,Math.min(1,(a-edge)/(a-b)));
    const x=from.x+(to.x-from.x)*u,y=from.y+(to.y-from.y)*u;
    if(Math.hypot(x-GAP.x,y-GAP.y)>THROAT)return 'Missed the gap';
    const phase=spokeOffset(x,y,time===undefined?0:time-dt*(1-u));
    if(Math.abs(Math.sin(phase))*Math.hypot(x-WHEEL.x,y-WHEEL.y)<1.87)return 'Spoke clipped';
  }
  if(a>b&&b<=-RIM_DEPTH)return 'clear';
}
