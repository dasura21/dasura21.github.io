import {PerspectiveCamera,Vector3} from 'three';
import type {CollisionBox} from './contracts.ts';
import {centerTraffic,type RoadVehicle} from './traffic.ts';

type Side=1|-1;

/** An entrance point on the same side as the passenger door. Allow for all
 * of David's capsule, pillars, traffic, approaching robots and foliage. */
export function findDropOff(v:RoadVehicle,boxes:readonly CollisionBox[]){
  const free=(x:number,z:number)=>!boxes.some(({center:c,half:h})=>
    c[1]-h[1]<2&&c[1]+h[1]>.05&&Math.abs(x-c[0])<h[0]+.56&&Math.abs(z-c[2])<h[2]+.56);
  for(const z of v.direction===1?[28.4,29.6]:[8.98,8.65]){
    for(let step=0;step<36;step++){
      const x=v.x+(step%2===1?1:-1)*Math.ceil(step/2)*.5;
      if(free(x,z))return {x,z,yaw:v.direction===1?-.37:Math.PI-.37,pitch:.095};
    }
  }
  return undefined;
}

/** A passenger rides one of the cars in the same fixed-step queue seen from
 * the ground. The cab, following traffic and brake lights share one speed. */
export class CabRide {
  private car:RoadVehicle|undefined;
  private dwell=0;
  private boom=0;
  private readonly focus=new Vector3();
  private readonly fleet:readonly RoadVehicle[];
  hood=false;
  constructor(fleet:readonly RoadVehicle[]){this.fleet=fleet;}
  get active(){return !!this.car;}
  get speed(){return this.car?.velocity??this.car?.speed??0;}
  get direction(){return this.car?.direction??1;}
  get stopping(){return this.car?.requestedStop===true;}
  // Recycle traffic around the passenger, without telling the driving model
  // that there is a pedestrian standing in front of the moving car.
  get passenger(){
    return this.focus.set(this.car?.x??0,0,0);
  }
  board(x:number,direction?:Side){
    centerTraffic(this.fleet,x);
    let selected:RoadVehicle|undefined;
    for(const v of this.fleet){
      if(v.kind!=='cybercab'||(direction&&v.direction!==direction))continue;
      if(!selected||Math.abs(v.x-x)<Math.abs(selected.x-x))selected=v;
    }
    if(!selected)return;
    this.release();
    this.car=selected;
  }
  change(){
    if(this.car)this.board(this.car.x,this.car.direction===1?-1:1);
  }
  request(){
    if(this.car)this.car.requestedStop=!this.stopping;
    this.dwell=0;
  }
  private release(){
    if(this.car)delete this.car.requestedStop;
    this.car=undefined;this.dwell=0;this.boom=0;
  }
  dropOff(boxes:readonly CollisionBox[]){
    return this.car&&findDropOff(this.car,boxes);
  }
  leave(boxes:readonly CollisionBox[]){
    const dest=this.dropOff(boxes);
    this.release();
    return dest;
  }
  /** Returns true only after coming fully to rest. */
  update(camera:PerspectiveCamera,dt:number,reduced:boolean){
    const v=this.car;
    if(!v)return false;
    const {x,lane,direction:d}=v;
    this.dwell=this.stopping&&this.speed<.005?this.dwell+dt:0;
    if(this.hood){
      // Over the windshield. The camera stays just above the curved glass.
      camera.position.set(x+d*.54,1.57,lane+.24*d);
      camera.lookAt(x+d*17,.61,lane+.24*d);
    }else{
      const portrait=camera.aspect<.74;
      let limit=portrait?8.8:6.8;
      // Even a Semi tight behind us cannot obstruct the chase camera.
      for(const behind of this.fleet){
        const span=(x-behind.x)*d;
        if(behind.lane===lane&&span>0)limit=Math.min(limit,span-behind.length*.5-.62);
      }
      const ideal=Math.max(4.35,limit);
      this.boom=this.boom?Math.min(ideal,this.boom+(ideal-this.boom)*(1-Math.exp(-4*dt))):ideal;
      const rise=portrait?.62:0;
      // When the next vehicle closes up, look down over the passenger car.
      // Re-centering avoids losing the rear corners on a narrow phone.
      const snug=Math.max(0,Math.min(1,(6.8-this.boom)/2));
      camera.position.set(x-d*this.boom,3.15+rise+2*snug+(reduced?0:this.speed*.034),lane+d*(portrait?.56:1.31)*(1-snug));
      camera.lookAt(x+d*1.7*(1-snug),.83+(.72+rise*.42)*(1-snug),lane);
    }
    return this.dwell>.5;
  }
}
