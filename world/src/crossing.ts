import type {RoadVehicle} from './traffic.ts';
import type {XZ} from './streets.ts';

/** Northbound approach to Wacker. Project the two cars' occupied intervals
 * through each lane to flag traffic hidden by the corner. A stationary
 * driver is assumed to start pulling away. This is an advisory only. */
export function crossingAlert(driver:XZ,northSpeed:number,traffic:readonly RoadVehicle[]){
  if(driver.z>65||driver.z<13||northSpeed< -1)return;
  const v=Math.max(0,northSpeed);
  let left=false,right=false;
  for(const car of traffic){
    const dz=driver.z-car.lane;
    if(dz< -3.6)continue;
    const x=(driver.x-car.x)*car.direction;
    const extent=car.length*.5+2.35;
    if(x< -extent||x>52+extent)continue;
    const arrival=(d:number)=>v>=9?Math.max(0,d)/v:(Math.sqrt(v*v+13*Math.max(0,d))-v)/6.5;
    const speed=car.velocity??car.speed;
    if(speed*arrival(dz+4.3)<x-extent-1.4||speed*arrival(dz-4.3)>x+extent+1.4)continue;
    if(car.direction>0)left=true;else right=true;
  }
  if(left&&right)return 'Yield · Both lanes';
  if(left)return 'Yield · From left';
  if(right)return 'Yield · From right';
}
