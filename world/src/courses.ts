/** The Four Star Circuit. Each leg is authored in street coordinates. */
import {MathUtils} from 'three';
import type {Point} from './missions.ts';
import {CAR_RADIUS,type CarPose} from './drive.ts';

export type RoadGate={point:Point;axis:'x'|'z';direction:1|-1;half:number;turn?:'left'|'right';stop?:boolean};
export type AirGate={point:Point;type:'ring'|'sleeve'|'piston'|'shuttle'|'iris'|'rotor'|'dock';wind?:boolean};
export type RoadLeg={kind:'drive';start:CarPose&Point;gates:RoadGate[];limit:number;expert:number};
export type AirLeg={kind:'fly';start:Point;gates:AirGate[];limit:number;expert:number};
export type MusicLeg={kind:'echo';start:Point;limit:number;expert:number};
export type Leg=RoadLeg|AirLeg|MusicLeg;
type Brief={title:string;role:string;tag:string;hook:string;ask:string;hint:string;thanks:string;legs:Leg[]};
const road=(x:number,z:number,axis:'x'|'z',direction:1|-1,half:number,turn?:'left'|'right',stop=false):RoadGate=>
  ({point:{x,y:0,z},axis,direction,half,turn,stop});
const hoop=(x:number,y:number,z:number,type:AirGate['type']='ring',wind=false):AirGate=>({point:{x,y,z},type,wind});

export const STOP_SPEED=.7,STOP_TIME=.99;
export const FULTON:RoadLeg={
  kind:'drive',start:{x:-334,y:0,z:84,heading:Math.PI/2},limit:68,expert:43,
  gates:[
    road(-303,84,'x',1,4.3),road(-259,79,'x',1,3.38),road(-215,85,'x',1,3.38),
    road(-170,79,'x',1,3.44),road(-130,84,'x',1,4.8,'right'),
    road(-101,111,'z',1,5.87),road(-103,157,'z',1,4.62,'right'),
    road(-129,188,'x',-1,5.86),road(-174,191,'x',-1,3.42),
    road(-217,185,'x',-1,3.44),road(-264,190,'x',-1,3.7),road(-308,188,'x',-1,4,undefined,true),
  ]
};
export const ECHO:MusicLeg={kind:'echo',start:{x:-35,y:0,z:-305},limit:72,expert:52};
export const STAGE_RADIUS=5.05,PAD_RADIUS=1.37;
export const PADS=[
  {dx:-3,dz:0,ink:0x40d9ff,title:'Left',icon:'←'},
  {dx:0,dz:-3,ink:0xf9bb4f,title:'Up',icon:'↑'},
  {dx:3,dz:0,ink:0xff7199,title:'Right',icon:'→'},
  {dx:0,dz:3,ink:0x69efae,title:'Down',icon:'↓'},
];
export const PIER:AirLeg={
  kind:'fly',start:{x:401,y:18,z:-256},limit:66,expert:42,
  gates:[
    hoop(370,18,-256,'sleeve'),hoop(333,28,-253,'piston'),hoop(291,14,-258),
    hoop(246,25,-256,'shuttle'),hoop(203,32,-256,'iris'),hoop(166,18,-260,'ring',true),
    hoop(122,27,-256,'rotor'),hoop(73,43,-252,'piston'),hoop(26,34,-256,'sleeve',true),
    hoop(-15,18,-259,'iris'),hoop(-58,12,-256,'dock')
  ]
};
export const GRID:RoadLeg={
  kind:'drive',start:{x:45,y:0,z:294,heading:Math.PI/2},limit:66,expert:42,
  gates:[
    road(81,294,'x',1,4.3),road(135,297,'x',1,3.41),road(192,291,'x',1,3.26),
    road(239,296,'x',1,3.32),road(268,292,'x',1,4.9,'left'),
    road(295,264,'z',-1,5.8),road(292,213,'z',-1,3.26),road(298,156,'z',-1,3.21),
    road(292,112,'z',-1,3.38),road(296,57,'z',-1,4.4),
    road(295,-31,'z',-1,4.82),road(296,-91,'z',-1,3.69),road(295,-135,'z',-1,3.9,undefined,true),
  ]
};
export const RELIGHT:AirLeg={
  kind:'fly',start:{x:295,y:14,z:-161},limit:77,expert:48,
  gates:[
    hoop(264,15,-161,'shuttle'),hoop(221,27,-161,'rotor'),hoop(176,43,-164,'ring',true),
    hoop(130,31,-162,'sleeve'),hoop(84,21,-159,'iris'),hoop(44,35,-162,'piston',true),
    hoop(-1,53,-160,'rotor'),hoop(-47,39,-163,'shuttle'),hoop(-89,24,-161,'sleeve'),
    hoop(-132,34,-159,'iris',true),hoop(-174,21,-161,'rotor'),hoop(-220,13,-161,'dock'),
  ]
};
export const EVENTS:Brief[]=[
  {title:'The Fulton Cut',role:'Test driver',tag:'Drive',hook:'Chase Rafa down Lake, make two hard rights and stop in the box.',
    ask:'That orange ghost is my best lap. You can drive right through it. Clear my flags before time runs out for a star. Beat me for a second paint job.',
    hint:'My time is 48 seconds on Street and 36 on Pro. Turn right at Wells and again at Monroe. Hold still in the last box for a second.',
    thanks:'Nice line through Wells. That copper used to be the color of our first shop door. Looks better on your car.',legs:[FULTON]},
  {title:'Sound check',role:'Organ builder',tag:'Memory',hook:'Listen to the pipes, then play three phrases with your feet.',
    ask:'The organ reads footsteps now. I can play you the opening bars, but the crowd has to hear them from the floor.',
    hint:'Watch the pad order. When the floor opens, step on the same pads in order. A bad note replays the phrase.',
    thanks:'Hear that last chord? That’s the first time all the pipes have sung together since the freeze.',legs:[ECHO]},
  {title:'Thread the sky',role:'Drone racer',tag:'Flight',hook:'Dive through moving shutters, a turbine and a light tunnel.',
    ask:'My course changes while you fly. The fastest pilots wait for the iris, then accelerate through the long tube.',
    hint:'Fly west. Avoid the red bar, pass through each opening and hold over the landing pad. You control altitude.',
    thanks:'That last dive was clean. I’m painting our next pair of fairings the same blue as your car.',legs:[PIER]},
  {title:'Blackout relay',role:'Grid operator',tag:'Drive + fly',hook:'Carry a charge across the river, then switch to a drone above Kinzie.',
    ask:'The north bank is running on backup. I need a driver and a pilot. Can you get the inverter to the bridge and take the last leg by air?',
    hint:'Turn left at Columbus. Watch for traffic on Wacker. Stop on the north bank to hand off to a drone. The flight has its own clock.',
    thanks:'The north line is back. You’ve got a seat on my crew whenever you want it.',legs:[GRID,RELIGHT]},
];

export const heading=(g:RoadGate)=>g.axis==='x'?g.direction*Math.PI/2:g.direction===1?Math.PI:0;
export function turnCorner(g:RoadGate,next:RoadGate){
  return {x:g.axis==='x'?next.point.x:g.point.x,y:0,z:g.axis==='z'?next.point.z:g.point.z};
}
export function laneWidth(g:RoadGate,expert:boolean){return (g.half-CAR_RADIUS)*(expert?.79:1);}
export const SLEEVE_HALF=5,DRONE_SPAN=1.1;
export type Opening={x:number;y:number;z:number;radius:number;angle:number;shut:boolean;aim:Point};
/** One source of truth for moving apertures, hints and contact tests.
 * Radius here is usable centre clearance, after allowing for the rotors. */
export function opening(g:AirGate,t:number,expert:boolean):Opening{
  const {x}=g.point;
  let {y,z}=g.point;
  let radius=expert?2.78:3.85,shut=false;
  const phase=t*(expert?1.24:1);
  if(g.type==='piston')y+=Math.sin(phase*1.13)*3.94;
  if(g.type==='shuttle')z+=Math.sin(phase*1.08)*4.14;
  if(g.type==='sleeve')radius+=.53;
  if(g.type==='iris'){
    const f=MathUtils.smoothstep(Math.cos(phase*1.58),-.76,.47);
    shut=f<.215;radius*=f;
  }
  if(g.type==='rotor')radius+=1.05;
  const angle=phase*.96;
  // Aim above the painted H so the skids and a suspended pack clear it.
  const dy=g.type==='rotor'?Math.cos(angle)*radius*.63:g.type==='dock'?.7:0;
  const dz=g.type==='rotor'?-Math.sin(angle)*radius*.63:0;
  return {x,y,z,radius,angle,shut,aim:{x:x-(g.type==='sleeve'?SLEEVE_HALF:0),y:y+dy,z:z+dz}};
}
/** Test the whole crossing between frames. A boosted drone can't tunnel
 * through a shutter or go around an arch to collect it from the far side. */
export function airContact(g:AirGate,t:number,p:Point,expert:boolean){
  const a=opening(g,t,expert);
  const vertical=p.y-a.y,side=p.z-a.z;
  if(a.shut)return 'Iris closed';
  if(Math.hypot(vertical,side)>a.radius)return g.type==='sleeve'?'Tunnel wall':'Outside ring';
  if(g.type==='rotor'&&Math.abs(vertical*Math.cos(a.angle)-side*Math.sin(a.angle))<(expert?1.48:1.21))return 'Rotor contact';
  return '';
}
