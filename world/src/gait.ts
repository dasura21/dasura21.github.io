const clamp=(value:number)=>Math.max(0,Math.min(1,value));
export const WALK_STRIDE=1.55;
export const RUN_STRIDE=2.75;
export const WALK_DUTY=.565;
export const RUN_DUTY=.33;
export const ease=(value:number)=>{const u=clamp(value);return u*u*u*(10+u*(-15+6*u));};
/** Contact travels backwards at ground speed on both sides of touchdown/toe-off.
 * Zero endpoint acceleration avoids the old smoothstep -> linear velocity snap. */
export function footPath(cycle:number,duty:number,stride:number,run:number){
  const stance=cycle/duty,swing=clamp((cycle-duty)/(1-duty));
  const planted=cycle<duty,span=stride*duty/2;
  const followThrough=stride*(1-duty);
  // Integrate a smooth ramp up to swing speed, coast, and ramp down.
  // Quintic easing over the entire swing held the shoe near the previous
  // footprint for too long and forced a burst of speed in mid recovery.
  const ramp=.42;
  const endRamp=(t:number)=>ramp*(t**3-.5*t**4)/(1-ramp);
  const travel=swing<ramp?endRamp(swing/ramp):swing>1-ramp
    ?1-endRamp((1-swing)/ramp):(swing-ramp/2)/(1-ramp);
  const z=planted?span-stride*cycle:-span-followThrough*swing+(stride)*travel;
  const heel=-.14*(1-run),toe=.63+.37*run;
  const toeStart=.61-.21*run;
  const pitch=planted?(stance<.20?heel*(1-ease(stance/.20)):toe*ease((stance-toeStart)/(1-toeStart)))
    :toe+(heel-toe)*ease(swing);
  // Lift promptly after toe-off, then ease into landing. The C2 end ramps
  // remove the fractional-sine cusp without delaying running's flight phase.
  const walkClearance=64*swing**3*(1-swing)**3;
  const runClearance=(1-(1-walkClearance)**4)*(.9+.1*Math.sin(Math.PI*swing));
  const clearance=walkClearance+(runClearance-walkClearance)*run;
  // A closer landing and a longer trailing push put the hips over support.
  // Low walking clearance avoids the old high-stepping/marching silhouette.
  return {planted,z:z-span*(.135-.015*run),pitch,lift:planted?0:clearance*(.048+.228*run)};
}
/** Smooth lower envelope of reach limits; avoids a hip/knee jerk when support changes. */
export function softMinimum(a:number,b:number,width=.015){
  const low=Math.min(a,b);
  return low-width*Math.log(Math.exp((low-a)/width)+Math.exp((low-b)/width));
}
/** Metres per full left/right cycle; support occupies less than half a run cycle. */
export function gaitParameters(speed:number){
  const blend=clamp((speed-2.2)/2.4),run=blend*blend*(3-2*blend);
  const duty=WALK_DUTY+(RUN_DUTY-WALK_DUTY)*run;
  const stride=WALK_STRIDE+(RUN_STRIDE-WALK_STRIDE)*run;
  return {run,duty,stride,span:stride*duty/2};
}
