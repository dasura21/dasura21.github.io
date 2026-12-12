import {PerspectiveCamera, Quaternion, Vector3} from 'three';
import {RAIL_LINES,sampleRail} from './transit.ts';

/** Tied to the same arc-length clock as the visible train. The camera rides
 * inside the clear tube, just ahead of the nose or facing it from the track. */
export class RailRide {
  active=false;
  facingTrain=true;
  index=0;
  private readonly home=new Vector3();
  private readonly rotation=new Quaternion();
  private readonly aim=new Vector3();
  private readonly tangent=new Vector3();
  private readonly future=new Vector3();
  get line(){return RAIL_LINES[this.index];}
  board(camera:PerspectiveCamera){
    if(this.active)return;
    this.active=true;
    this.home.copy(camera.position);this.rotation.copy(camera.quaternion);
  }
  leave(camera:PerspectiveCamera){
    if(!this.active)return;
    this.active=false;
    camera.position.copy(this.home);camera.quaternion.copy(this.rotation);
  }
  minimumFov(aspect:number){
    return this.active&&this.facingTrain?Math.min(99,Math.atan(.321/Math.max(aspect,.01))*360/Math.PI):0;
  }
  next(){this.index=(this.index+1)%RAIL_LINES.length;}
  timeScale(time:number,reduced:boolean){
    if(!this.active)return 1;
    const r=this.line;
    const path=time*r.speed+r.offset+7;
    sampleRail(r,path-12,this.aim,this.tangent);
    sampleRail(r,path+12,this.aim,this.future);
    const level=Math.max(0,Math.min(1,(this.tangent.dot(this.future)+1)*.5));
    return (reduced?.54:1)*(.14+.36*level**3);
  }
  update(camera:PerspectiveCamera,time:number,reduced:boolean){
    if(!this.active)return;
    const r=this.line,dist=time*r.speed+r.offset;
    sampleRail(r,dist+(this.facingTrain?(camera.aspect<.74?11.4:9.4):5.6),camera.position,this.tangent);
    sampleRail(r,dist+(this.facingTrain?1.6:13.2),this.aim,this.future);
    camera.position.y+=this.facingTrain?2.25:1.9;
    this.aim.y+=1.55;
    camera.lookAt(this.aim);
    if(!reduced)camera.rotateZ((this.tangent.z*this.future.x-this.tangent.x*this.future.z)*.105);
  }
}
