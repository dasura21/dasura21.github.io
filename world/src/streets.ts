/** The city survey. North is -Z, east is +X. Street lengths and widths are
 * in metres. Paint, collision, the travel atlas and the radar share these. */
export type XZ = { x:number; z:number };
export type Street = { east:boolean; axis:number; lo:number; hi:number; half:number; name:string };
export const AVENUES=[-365,-233,-101,31,163,295,427];
export const NORTH=[-354,-256,-161], SOUTH=[82,188,294];
export const CITY={left:-395,right:457,top:-383,bottom:323};
export const crossesRiver=(x:number)=>x<=-233||x>=295;
const crossNames=['Canal','Clinton','Wells','Wabash','Michigan','Columbus','Lake Shore'];
export const WACKER:Street={east:true,axis:18.5,lo:-Infinity,hi:Infinity,half:8.5,name:'Wacker Drive'};
export const STREETS:Street[]=[WACKER];
for(const [i,z] of [...NORTH,...SOUTH].entries()){
  const name=['Chicago Avenue','Ontario Street','Kinzie Street','Lake Street','Monroe Street','Ida B. Wells Drive'][i];
  STREETS.push({east:true,axis:z,lo:AVENUES[0],hi:AVENUES.at(-1)!,half:7.8,name});
}
for(const [i,x] of AVENUES.entries()){
  const name=crossNames[i]+(i===6?' Drive':i===3||i===4?' Avenue':' Street');
  const street={axis:x,half:7.35,name,east:false,lo:NORTH[0],hi:SOUTH[2]};
  if(crossesRiver(x)){
    // The vintage trusses narrow the carriageway to two unmarked lanes.
    STREETS.push({...street,hi:-50},{...street,lo:-50,hi:-10,half:5.64},{...street,lo:-10});
  }else{
    STREETS.push({...street,hi:x===31?-74:NORTH[2]},{...street,lo:18.5});
  }
}
export function nearStreet(p:XZ,street:Street){
  const s=street.east?p.x:p.z,d=(street.east?p.z:p.x)-street.axis;
  return Math.hypot(d,Math.max(street.lo-s,s-street.hi,0))-street.half;
}
export function closestStreet(p:XZ){
  let distance=Infinity,street=WACKER;
  for(const road of STREETS){
    const d=nearStreet(p,road);
    if(d<distance){distance=d;street=road;}
  }
  return street;
}
export const CROSSINGS=AVENUES.filter(crossesRiver);
export const bounded=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
/** Signed road clearance. At a junction the union of the two carriageways
 * is driveable, so a turn can start before reaching the centre of the box. */
export function roadClearance(x:number,z:number){
  let margin=WACKER.half-Math.abs(z-WACKER.axis);
  if(x<CITY.left||x>CITY.right)return margin;
  for(let i=1;i<STREETS.length;i++){
    const r=STREETS[i],s=r.east?x:z;
    const along=Math.max(r.lo-s,s-r.hi,0);
    if(along>r.half-margin)continue;
    const across=Math.abs((r.east?z:x)-r.axis);
    const free=r.half-(along>0?Math.sqrt(along*along+across*across):across);
    if(free>margin)margin=free;
  }
  return margin;
}
export const DISTRICTS=[
  {name:'Fulton Motor Works',sub:'Time attack',x:-299,z:135,ink:0xff8256},
  {name:'Echo Pavilion',sub:'Sound garden',x:-35,z:-305,ink:0xc6a1ff},
  {name:'Pier 47',sub:'Flight academy',x:361,z:-305,ink:0x53e5fa},
  {name:'Burnham Field',sub:'Solar farm',x:97,z:241,ink:0xffc85b},
] as const;
export function districtName(p:XZ){
  const landmark=DISTRICTS.find(h=>Math.abs(h.x-p.x)<55&&Math.abs(h.z-p.z)<40);
  if(landmark)return landmark.name;
  const street=closestStreet(p);
  if(nearStreet(p,street)<5)return street.name;
  if(p.x<-210)return 'West Loop';
  if(p.x>270)return 'Lakefront';
  return p.z<0?'River North':'South Loop';
}
/** Keep the skyline outside developed parcels even when distant columns recycle. */
export function developed(x:number,z:number,halfW:number,halfD:number){
  return x+halfW>CITY.left-1&&x-halfW<CITY.right+1&&z+halfD>CITY.top-1&&z-halfD<CITY.bottom+1;
}

export const HOSTS=['Rafa','Lyra','Jun','Beck'] as const;
export const HOST_POINTS=DISTRICTS.map(({x,z})=>({x:x+Math.sign(z)*1.27,y:0,z:z-27*Math.sign(z)}));
export const CITY_STOPS=DISTRICTS.map(({name,sub,x,z},i)=>({
  title:name,detail:HOSTS[i]+' · '+sub,x,z:z-29.65*Math.sign(z),
  yaw:z>0?Math.PI:0,pitch:-.08
}));
