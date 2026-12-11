import { type BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Object3D, BoxGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, TorusGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { movementVector, type MoveInput } from './input.ts';

import { RAIL_LINES, TUNNEL_RADIUS } from './transit.ts';

const LOWEST_EYE = Math.max(...RAIL_LINES.map(r=>r.height)) + 1.45 + TUNNEL_RADIUS + .34;
// The river corridor keeps the lens above the rail tubes and clear of both banks.
export const SURVEY_LEVELS = [36, 58, 82] as const;
const clamp = MathUtils.clamp;
export type FlightAssist = {
  target?: Readonly<{x:number;y:number;z:number}>;
  locked?:boolean; // latch during the winch animation
  storm?:number;
  crosswind?:boolean;
  mass?:number;
  reduced?:boolean;
};
export class SurveyFlight {
  active = false;
  level = 0;
  readonly position = new Vector3();
  private readonly velocity = new Vector3();
  readonly attitude = new Vector3();
  private clock=0;
  private smoothYaw=0;
  private smoothPitch=0;
  private firstFrame=true;
  private readonly acceleration=new Vector3();
  get speed(){return Math.hypot(this.velocity.x,this.velocity.z);}
  get verticalSpeed(){return this.velocity.y;}
  get heading(){return this.smoothYaw;}
  private readonly boom = new Vector3();
  private readonly groundPosition = new Vector3();
  private readonly groundRotation = new Quaternion();

  connect(camera: PerspectiveCamera, visitorX: number) {
    if (this.active || Math.abs(visitorX) > 115) return false;
    this.groundPosition.copy(camera.position);
    this.groundRotation.copy(camera.quaternion);
    this.level = 0;
    if (!this.position.y) this.position.set(0, SURVEY_LEVELS[0], -30);
    this.level = SURVEY_LEVELS.reduce<number>((closest, height, index) => Math.abs(height - this.position.y) < Math.abs(SURVEY_LEVELS[closest] - this.position.y) ? index : closest, 0);
    this.velocity.set(0, 0, 0);
    this.firstFrame=true;
    this.acceleration.set(0,0,0);
    this.active = true;
    return true;
  }

  changeLevel() {
    this.level = (this.level + 1) % SURVEY_LEVELS.length;
  }

  update(camera: PerspectiveCamera, seconds: number, move: MoveInput, yaw: number, pitch: number, assist:FlightAssist={}) {
    if (!this.active) return;
    const dt = clamp(seconds, 0, .05);
    this.clock+=dt;
    const load=clamp(assist.mass??0,0,1);
    const target=assist.target;
    const hover=target && (assist.locked||Math.hypot(move.x,move.forward)<.08);
    const oldX=this.velocity.x,oldZ=this.velocity.z;
    const speed=(move.run?25:14)*(1-.22*load);
    const aim = movementVector(move.x, move.forward, yaw, speed);
    if(hover){
      // Critically damped approach. Once latched the input can't pull the cargo
      // away while it is still sitting on the extended pallet.
      const response=assist.locked?16:8;
      const k=Math.exp(-response*dt);
      for(const axis of ['x','z'] as const){
        const offset=this.position[axis]-target[axis];
        const rate=this.velocity[axis]+response*offset;
        this.position[axis]=target[axis]+(offset+rate*dt)*k;
        this.velocity[axis]=(this.velocity[axis]-response*rate*dt)*k;
      }
    }else{
      // A gyro stabilises a released stick. Wind changes the flight vector
      // under power, but the drone can still hold a station in the storm.
      const throttle=Math.min(1,Math.hypot(move.x,move.forward));
      const gust=((assist.storm??0)*1.1+(assist.crosswind?2.25:0))*throttle;
      const response=(throttle>0?3.9:5.4)/(1+.67*load);
      aim.z+=gust*Math.sin(this.clock*.94+this.position.x*.043);
      aim.x+=gust*.63*Math.cos(this.clock*1.3);
      for(const axis of ['x','z'] as const){
        const a=axis==='x'?aim.x:aim.z;
        const prev=this.velocity[axis];
        this.velocity[axis]=MathUtils.damp(prev,a,response,dt);
        this.position[axis]+=a*dt+(prev-this.velocity[axis])/response;
      }
    }
    if(this.position.x<=-104||this.position.x>=104)this.velocity.x=0;
    if(this.position.z<=-47||this.position.z>=-14)this.velocity.z=0;
    this.position.x=clamp(this.position.x,-104,104);
    this.position.z=clamp(this.position.z,-47,-14);
    const climb = SURVEY_LEVELS[this.level] - this.position.y;
    const maxClimb=8-load*2;
    if(dt>0){
      // Ease into a climb and flare before the destination. A reversal keeps
      // momentum rather than changing the sign of the climb rate in one tick.
      const desired=clamp(climb*3.8,-maxClimb,maxClimb);
      const vy=this.velocity.y;
      this.velocity.y=MathUtils.damp(vy,desired,10,dt);
      const dy=desired*dt+(vy-this.velocity.y)/10;
      if((Math.abs(climb)<.002&&Math.abs(this.velocity.y)<.04)||(dy*climb>0&&Math.abs(dy)>=Math.abs(climb))){
        this.position.y=SURVEY_LEVELS[this.level];this.velocity.y=0;
      }else this.position.y+=dy;
      this.acceleration.x=MathUtils.damp(this.acceleration.x,clamp((this.velocity.x-oldX)/dt,-35,35),7,dt);
      this.acceleration.z=MathUtils.damp(this.acceleration.z,clamp((this.velocity.z-oldZ)/dt,-35,35),7,dt);
    }
    const k=this.firstFrame?1:1-Math.exp(-16*dt);
    const angle=yaw-this.smoothYaw;
    this.smoothYaw+=Math.atan2(Math.sin(angle),Math.cos(angle))*k;
    this.smoothPitch=MathUtils.lerp(this.smoothPitch,clamp(pitch,-.63,.85),k);
    this.firstFrame=false;
    const heading=this.smoothYaw,cos=Math.cos(heading),sin=Math.sin(heading);
    const right=this.velocity.x*cos-this.velocity.z*sin;
    const forward=-this.velocity.x*sin-this.velocity.z*cos;
    const roll=-right*.009-(this.acceleration.x*cos-this.acceleration.z*sin)*.006;
    const tilt=-forward*.008+(this.acceleration.x*sin+this.acceleration.z*cos)*.005;
    this.attitude.x=MathUtils.damp(this.attitude.x,tilt,9,dt);
    this.attitude.z=MathUtils.damp(this.attitude.z,roll,9,dt);
    this.attitude.y=heading;
    // Express the boom in camera space so the aircraft never leaves the
    // frame when banking. Keep the near plane above the highest tube.
    const distance=(camera.aspect<.75?7.1:5.7)+(assist.reduced?0:Math.min(.55,this.speed*.025));
    const floor=assist.locked?Math.max(LOWEST_EYE,this.position.y-2.4):LOWEST_EYE;
    const minPitch=Math.asin(clamp((floor-this.position.y)/Math.hypot(.78,distance),-.99,.99))-Math.atan2(.78,distance);
    camera.rotation.set(-Math.max(this.smoothPitch,minPitch),heading,assist.reduced?0:this.attitude.z*.09,'YXZ');
    this.boom.set(0,.78,distance).applyQuaternion(camera.quaternion);
    camera.position.copy(this.position).add(this.boom);
  }

  disconnect(camera: PerspectiveCamera) {
    if (!this.active) return;
    camera.position.copy(this.groundPosition);
    camera.quaternion.copy(this.groundRotation);
    this.active = false;
  }
}

// Vertex colours keep the ceramic cowl, rubber mounts, optics and navigation
// lamps in one batch. The four counter-rotating blades share a second batch.
export function createSurveyAircraft() {
  const parts:BufferGeometry[]=[];
  function enamel(geometry:BufferGeometry,tint:number, light=false){
    if (geometry.index) {
      const indexed = geometry;
      geometry = indexed.toNonIndexed();
      indexed.dispose();
    }
    const rgb=new Color(tint),values=new Float32Array(geometry.attributes.position.count*3);
    for(let i=0;i<values.length;i+=3){values[i]=rgb.r;values[i+1]=rgb.g;values[i+2]=rgb.b;}
    geometry.setAttribute('color',new Float32BufferAttribute(values,3));
    const emission = new Float32Array(geometry.attributes.position.count);
    if (light) emission.fill(1);
    geometry.setAttribute('lamp',new Float32BufferAttribute(emission,1));
    parts.push(geometry);
  }
  enamel(new RoundedBoxGeometry(.75,.26,.98,2,.09),0xffe6b9);
  enamel(new RoundedBoxGeometry(.55,.18,.76,1,.06).translate(0,-.15,0),0x273944);
  enamel(new CylinderGeometry(.14,.14,.22,16).rotateX(Math.PI/2).translate(0,-.15,-.44),0x293744);
  enamel(new CylinderGeometry(.09,.10,.045,16).rotateX(Math.PI/2).translate(0,-.15,-.57),0x489eaf);
  // The service hatch, heat vents and antenna are visible from the chase camera.
  enamel(new RoundedBoxGeometry(.48,.047,.62,2,.023).translate(0,.144,.04),0x58696d);
  enamel(new RoundedBoxGeometry(.43,.032,.50,1,.016).translate(0,.17,.065),0xa7bbc0);
  for(const x of [-.24,.24]){
    for(const z of [-.27,-.19,-.11])
      enamel(new BoxGeometry(.12,.014,.022).translate(x,.128,z),0x39474a);
    enamel(new BoxGeometry(.032,.018,.28).translate(x,.131,.22),0xd67e35);
  }
  enamel(new CylinderGeometry(.10,.12,.052,16).translate(0,.158,-.32),0xe1e5de);
  const hubs:number[][]=[];
  for(const x of [-.73,.73])for(const z of [-.60,.60]){
    hubs.push([x,z]);
    enamel(new TorusGeometry(.37,.048,7,24).rotateX(Math.PI/2).translate(x,.08,z),0x324750);
    enamel(new BoxGeometry(.70,.085,.12).rotateY(-Math.sign(x*z)*.65).translate(x*.67,.015,z*.67),0xc3c6b9);
    enamel(new CylinderGeometry(.075,.09,.13,12).translate(x,.065,z),0x364852);
    enamel(new BoxGeometry(.13,.065,.10).translate(x,.105,z+Math.sign(z)*.36),z>0?0xff8547:0x43e4d2,true);
  }
  const shell=mergeGeometries(parts);parts.forEach(g=>g.dispose());
  const aircraft=new Group();aircraft.name='River survey quadrotor';
  const paint=new MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:.22});
  paint.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float lamp; varying float vLamp;\n'+shader.vertexShader
      .replace('#include <color_vertex>', '#include <color_vertex>\n vLamp = lamp;');
    shader.fragmentShader='varying float vLamp;\n'+shader.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLamp * vColor.rgb * 2.0;');
  };
  aircraft.add(new Mesh(shell,paint));
  const blades=new InstancedMesh(new BoxGeometry(.62,.022,.062),new MeshStandardMaterial({color:0x526b74,roughness:.58}),4);
  const motor=new Object3D();
  function spin(time:number){
    hubs.forEach(([x,z],i)=>{
      motor.position.set(x,.14,z);motor.rotation.y=i+Math.sign(x*z)*time*22;
      motor.updateMatrix();blades.setMatrixAt(i,motor.matrix);
    });
    blades.instanceMatrix.needsUpdate=true;
  }
  spin(0);aircraft.add(blades);aircraft.position.set(0,SURVEY_LEVELS[0],-30);
  return {aircraft,spin};
}
