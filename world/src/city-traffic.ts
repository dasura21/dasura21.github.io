import {MathUtils} from 'three';
import {AVENUES,NORTH,SOUTH,type XZ} from './streets.ts';

const {clamp}=MathUtils;
const HALF_PI=Math.PI/2;
type Lane={length:number;sample:(s:number,result:Pose)=>void};
type Pose=XZ&{angle:number;bend:number};
export type CityVehicle=Pose&{
  kind:'cybercab'|'cybertruck';length:number;halfWidth?:number;velocity:number;
  station:number;odometer:number;lane:Lane;cruise:number;leader:number;
  signal:number;braking:boolean;
};

/** The inner lane turns clockwise. Going the other way uses the same arc
 * centers with a larger radius. Distance along the arc is always r * angle. */
export function loopLane(left:number,right:number,top:number,bottom:number,cw:boolean):Lane{
  const dir=cw?1:-1,offset=2.91*dir,base=10.2;
  const r=base-offset,width=right-left-2*base,height=bottom-top-2*base,arc=r*HALF_PI;
  const side=width+height+arc*2,length=side*2;
  function sample(s:number,p:Pose){
    let d=(s*dir%length+length)%length;
    const flip=d>=side;
    if(flip)d-=side;
    const vertical=d>=width+arc;
    if(vertical)d-=width+arc;
    const straight=vertical?height:width;
    const angle=clamp((d-straight)/r,0,HALF_PI);
    let x=left+base,z=top+base;
    if(!vertical){
      x+=Math.min(d,straight)+r*Math.sin(angle);z-=r*Math.cos(angle);
    }else{
      x+=width+r*Math.cos(angle);z+=Math.min(d,straight)+r*Math.sin(angle);
    }
    p.x=flip?right+left-x:x;p.z=flip?bottom+top-z:z;
    p.angle=angle+(vertical?HALF_PI:0)+(flip===cw?Math.PI:0);
    p.bend=angle>0?0:cw?straight-d:d;
  }
  return {length,sample};
}

export function createCityTraffic(){
  const cars:CityVehicle[]=[];
  // Circulate on neighboring blocks. Leave both street-race routes to the
  // marshals, except for the two existing live lanes on Wacker.
  const blocks=[
    [AVENUES[0],AVENUES[2],NORTH[0],NORTH[2],5],
    [AVENUES[3],AVENUES[6],NORTH[0],NORTH[2],7],
    [AVENUES[3],AVENUES[4],SOUTH[0],SOUTH[1],3],
  ];
  for(const [left,right,top,bottom,count] of blocks)for(const cw of [true,false]){
    const lane=loopLane(left,right,top,bottom,cw);
    const first=cars.length;
    for(let i=0;i<count;i++){
      const station=(i+(cw?.11:.73))*lane.length/count;
      const pickup=i%3===1;
      const car:CityVehicle={x:0,z:0,angle:0,bend:0,lane,station,kind:pickup?'cybertruck':'cybercab',
        length:pickup?5.7:4.7,cruise:pickup?8.2:9.7,velocity:6.3,odometer:0,leader:first+(i+1)%count,signal:cw?1:-1,braking:false};
      lane.sample(station,car);cars.push(car);
    }
  }
  const next=new Float64Array(cars.length);
  const ahead:Pose={x:0,z:0,angle:0,bend:0};
  let remainder=0;
  function update(dt:number,player:XZ,roadster?:XZ){
    const step=1/60;
    remainder+=clamp(dt,0,.1);
    while(remainder+1e-8>=step){
      for(const [i,v] of cars.entries()){
        const leader=cars[v.leader],length=v.lane.length;
        const room=(leader.station-v.station+length)%length-(v.length+leader.length)*.5-4;
        const turn=MathUtils.smoothstep(v.bend,0,17);
        const target=Math.min(4.85+turn*(v.cruise-4.85),Math.max(0,leader.velocity+(room-7)*.62));
        let clearance=room;
        const s=Math.sin(v.angle),c=Math.cos(v.angle);
        function yieldTo(p:XZ,margin:number){
          const dx=p.x-v.x,dz=p.z-v.z,along=dx*c+dz*s;
          if(along>27||along< -4)return;
          if(along>=0&&Math.abs(dx*s-dz*c)<=margin+1.28)
            clearance=Math.min(clearance,along-v.length*.5-margin-1.53);
          if(v.bend>12||Math.abs(dx)>19||Math.abs(dz)>19||clearance<=0)return;
          // The outside corner swings wide of the current tangent. Sweep
          // the same rotated bounds used by the character and car motors.
          const half=v.length*.5+.14,width=v.halfWidth??1.27;
          for(let d=.25;d<=Math.min(12,clearance+1.6);d+=.75){
            v.lane.sample(v.station+d,ahead);
            const ca=Math.abs(Math.cos(ahead.angle)),sa=Math.abs(Math.sin(ahead.angle));
            const x=Math.max(0,Math.abs(p.x-ahead.x)-ca*half-sa*width);
            const z=Math.max(0,Math.abs(p.z-ahead.z)-sa*half-ca*width);
            if(x*x+z*z<=margin*margin){clearance=Math.min(clearance,d-1.55);break;}
          }
        }
        yieldTo(player,.66);
        if(roadster)yieldTo(roadster,2.42);
        const safe=Math.min(target,Math.sqrt(2*3.3*Math.max(0,clearance)));
        const mps=v.velocity+clamp(safe-v.velocity,-4.6*step,2.3*step);
        next[i]=Math.max(0,Math.min(mps,clearance/step));
        v.braking=next[i]<v.velocity-.007||next[i]<.5;
      }
      for(let i=0;i<cars.length;i++){
        const v=cars[i];
        v.velocity=next[i];v.odometer+=v.velocity*step;
        v.station=(v.station+v.velocity*step)%v.lane.length;
        v.lane.sample(v.station,v);
      }
      remainder-=step;
    }
  }
  return {cars,update};
}
export type CityTraffic=ReturnType<typeof createCityTraffic>;
