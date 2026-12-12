const clamp=(value:number)=>Math.max(0,Math.min(1,value));
export const WALK_STRIDE=1.55;
export const RUN_STRIDE=2.75;
export const WALK_DUTY=.55;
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
  const ramp=.383-.043*run;
  const endRamp=(t:number)=>ramp*(t**3-.5*t**4)/(1-ramp);
  const travel=swing<ramp?endRamp(swing/ramp):swing>1-ramp
    ?1-endRamp((1-swing)/ramp):(swing-ramp/2)/(1-ramp);
  const z=planted?span-stride*cycle:-span-followThrough*swing+(stride)*travel;
  // Carry the heel through toe-off. Peak plantar flexion comes in early
  // swing so the trailing thigh can extend before it starts forward.
  const heel=-.28+.14*run,toe=1.15+.08*run;
  const toeStart=duty*(.707-.21*run),peak=duty+.077;
  const pitch=stance<.22?heel*(1-ease(stance/.22))
    :cycle<peak?toe*ease((cycle-toeStart)/(peak-toeStart))
    :toe+(heel-toe)*ease((cycle-peak)/(1-peak));
  // Two modest clearance peaks bracket a walking foot's low pass. A runner
  // folds the heel up first, then unfolds the shin before the next strike.
  const bell=(4*swing*(1-swing))**3;
  const walk=(1-(1-bell)**3)*.074*(1-.71*bell);
  const sprint=(1-(1-bell)**4)*.341*(1-.57*ease(swing));
  return {planted,z:z-span*(.148+.053*run),pitch,lift:walk+(sprint-walk)*run};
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
  // Shorten a partial stick's stride before computing phase. Walking slowly
  // still needs regular weight shifts, even at the edge of the dead zone.
  const walkStride=WALK_STRIDE*(1-.87*(1-clamp(speed/1.7))**1.45);
  const stride=walkStride+(RUN_STRIDE-walkStride)*run;
  return {run,duty,stride,walkStride,span:stride*duty/2};
}
