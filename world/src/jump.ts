export const GRAVITY=9.81,JUMP_SPEED=4,PREPARATION_TIME=.15;
export const FLIGHT_TIME=2*JUMP_SPEED/GRAVITY;
export function jumpPreparation(elapsed:number){return elapsed>=0&&elapsed<PREPARATION_TIME?Math.sin(Math.PI*elapsed/PREPARATION_TIME)**2:0;}
/** Obstacle-free review trajectory; the actual motor sweeps every vertical step. */
export function sampleJump(elapsed:number){
  const age=Math.max(0,elapsed-PREPARATION_TIME),grounded=elapsed<PREPARATION_TIME||age>=FLIGHT_TIME;
  return {grounded,preparation:jumpPreparation(elapsed),airTime:grounded?0:age,
    height:grounded?0:JUMP_SPEED*age-.5*GRAVITY*age*age,verticalVelocity:grounded?0:JUMP_SPEED-GRAVITY*age};
}
