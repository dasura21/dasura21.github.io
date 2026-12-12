import { BufferGeometry, DoubleSide, Color, Float32BufferAttribute, InstancedMesh, Object3D, BoxGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, TorusGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { movementVector, type MoveInput } from './input.ts';

import { AIRSPACE, Airspace, canLaunch, SURVEY_LEVELS } from './airspace.ts';
export { AIRSPACE, canLaunch, SURVEY_LEVELS } from './airspace.ts';
const clamp = MathUtils.clamp;
const nearestLevel=(y:number)=>SURVEY_LEVELS.reduce<number>(
  (closest,h,i)=>Math.abs(h-y)<Math.abs(SURVEY_LEVELS[closest]-y)?i:closest,0);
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
  manual = false;
  private readonly space:Airspace;
  constructor(space=new Airspace()){this.space=space;}
  private cameraPitch=0;
  private boomScale=1;
  private blocked=false;
  get obstructed(){return this.blocked;}
  get atBoundary(){
    const {x,z}=this.position;
    return Math.min(x-AIRSPACE.west,AIRSPACE.east-x,z-AIRSPACE.north,AIRSPACE.south-z)<1;
  }
  atLevel(height:number,tolerance=1.4){return Math.abs(this.position.y-height)<tolerance;}
  altitudeCue(height:number){
    if(this.manual||SURVEY_LEVELS[this.level]!==height)return 'Set '+height+' m';
    return (this.position.y>height?'Descending to ':'Climbing to ')+height+' m';
  }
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
  closingSpeed(target:{x:number;z:number}){
    const x=target.x-this.position.x,z=target.z-this.position.z;
    return (x*this.velocity.x+z*this.velocity.z)/Math.max(.01,Math.hypot(x,z));
  }
  // A retry selected inside the start gate is a standing start. Take the
  // thrust out of the previous lap before we begin listening for movement.
  hold(){
    this.velocity.setScalar(0);this.acceleration.setScalar(0);
    this.manual=Math.abs(SURVEY_LEVELS[this.level]-this.position.y)>.002;
  }
  get heading(){return this.smoothYaw;}
  private readonly boom = new Vector3();
  private readonly groundPosition = new Vector3();
  private readonly groundRotation = new Quaternion();

  // Reconnect to the aircraft where it was left, including its load.
  connect(camera: PerspectiveCamera, padX = this.position.x) {
    if (this.active || !canLaunch(this.position.y ? this.position.x : padX)) return false;
    this.groundPosition.copy(camera.position);
    this.groundRotation.copy(camera.quaternion);
    if (!this.position.y) this.position.set(padX, SURVEY_LEVELS[0], -30);
    this.level=nearestLevel(this.position.y);
    this.manual=Math.abs(this.position.y-SURVEY_LEVELS[this.level])>.015;
    this.velocity.set(0, 0, 0);
    this.firstFrame=true;
    this.acceleration.set(0,0,0);
    this.active = true;
    return true;
  }

  recall(port?:Readonly<{x:number;y:number;z:number}>){
    if(port)this.position.copy(port);
    else this.position.set(0,SURVEY_LEVELS[0],-30);
    this.level=nearestLevel(this.position.y);
    this.hold();
    this.attitude.set(0,0,0);
    this.firstFrame=true;
  }

  preset(height?:number){
    // During a job one press should always mean the height on the marker.
    // In free flight, resume at the closest level before cycling presets.
    if(height!==undefined)return nearestLevel(height);
    return this.manual?nearestLevel(this.position.y):(this.level+1)%SURVEY_LEVELS.length;
  }
  changeLevel(height?:number){
    this.level=this.preset(height);
    this.manual=false;
  }

  update(camera: PerspectiveCamera, seconds: number, move: MoveInput, yaw: number, pitch: number, assist:FlightAssist={}) {
    if (!this.active) return;
    // A slow frame must advance the airframe by exactly the same interval
    // as the timer, winch and replay. Substep the attitude integrator.
    const duration=clamp(seconds,0,.1);
    const steps=Math.max(1,Math.ceil(duration*60));
    this.blocked=false;
    for(let i=0;i<steps;i++)this.integrate(duration/steps,move,yaw,pitch,assist);
    this.follow(camera,duration,assist);
    this.firstFrame=false;
  }

  private integrate(dt:number,move:MoveInput,yaw:number,pitch:number,assist:FlightAssist){
    this.clock+=dt;
    const load=clamp(assist.mass??0,0,1);
    const target=assist.target;
    const lift=assist.locked?0:clamp(move.climb??0,-1,1);
    const hover=target&&(assist.locked||(!lift&&Math.hypot(move.x,move.forward)<.08));
    if(lift)this.manual=true;
    if(hover){
      this.manual=false;
      this.level=nearestLevel(target.y);
    }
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
    if(dt>0){
      // A held thrust command takes over immediately from a preset. Releasing
      // the stick brakes to a hover here, without pulling back to a rail level.
      const climb=SURVEY_LEVELS[this.level]-this.position.y;
      const maxClimb=8-load*2;
      const desired=this.manual?lift*(move.run?17:9.5)*(1-load*.26):clamp(climb*3.8,-maxClimb,maxClimb);
      const vy=this.velocity.y,response=this.manual&&!lift?11:10;
      this.velocity.y=MathUtils.damp(vy,desired,response,dt);
      const dy=desired*dt+(vy-this.velocity.y)/response;
      if(!this.manual&&((Math.abs(climb)<.002&&Math.abs(this.velocity.y)<.04)||(dy*climb>0&&Math.abs(dy)>=Math.abs(climb)))){
        this.position.y=SURVEY_LEVELS[this.level];this.velocity.y=0;
      }else this.position.y+=dy;
      if(this.manual&&Math.abs(this.velocity.y)<.002)this.velocity.y=0;
      const before=this.position.y;
      if(this.space.resolve(this.position,this.velocity,load>0,dt)){
        this.blocked=true;
        if(!assist.locked&&Math.abs(before-this.position.y)>.00001)this.manual=true;
      }
      if(this.manual)this.level=nearestLevel(this.position.y);
      this.acceleration.x=MathUtils.damp(this.acceleration.x,clamp((this.velocity.x-oldX)/dt,-35,35),7,dt);
      this.acceleration.z=MathUtils.damp(this.acceleration.z,clamp((this.velocity.z-oldZ)/dt,-35,35),7,dt);
    }
    const k=this.firstFrame?1:1-Math.exp(-16*dt);
    const angle=yaw-this.smoothYaw;
    this.smoothYaw+=Math.atan2(Math.sin(angle),Math.cos(angle))*k;
    this.smoothPitch=MathUtils.lerp(this.smoothPitch,clamp(pitch,-1.36,1.36),k);
    const heading=this.smoothYaw,cos=Math.cos(heading),sin=Math.sin(heading);
    const right=this.velocity.x*cos-this.velocity.z*sin;
    const forward=-this.velocity.x*sin-this.velocity.z*cos;
    const roll=-right*.009-(this.acceleration.x*cos-this.acceleration.z*sin)*.006;
    const tilt=-forward*.008+(this.acceleration.x*sin+this.acceleration.z*cos)*.005;
    this.attitude.x=MathUtils.damp(this.attitude.x,tilt,9,dt);
    this.attitude.z=MathUtils.damp(this.attitude.z,roll,9,dt);
    this.attitude.y=heading;
  }

  private follow(camera:PerspectiveCamera,dt:number,assist:FlightAssist){
    // Test the whole boom, including the near plane. Pitch over a wall or
    // underneath a track before resorting to a close chase view. Heading and
    // input axes never flip. Extend only after the obstruction has passed.
    const distance=(camera.aspect<.75?7.1:5.7)+(assist.reduced?0:Math.min(.55,this.speed*.025));
    const roll=assist.reduced?0:this.attitude.z*.09;
    const probe=(pitch:number)=>{
      camera.rotation.set(-pitch,this.smoothYaw,roll,'YXZ');
      this.boom.set(0,.78,distance).applyQuaternion(camera.quaternion);
      return this.space.boomFraction(this.position,this.boom);
    };
    const fit=clamp(1.5/(distance*camera.aspect*Math.tan(camera.fov*Math.PI/360)),.55,.92);
    let pitch=this.smoothPitch,scale=probe(pitch);
    if(scale<.91){
      let best=scale;
      for(let n=1;n<=9&&best<.95;n++){
        for(const sign of [1,-1]){
          const candidate=this.smoothPitch+sign*n*.23;
          if(candidate>1.42||candidate< -1.48)continue;
          const allowed=probe(candidate);
          const score=allowed-.033*n-Math.abs(candidate-this.cameraPitch)*.02;
          if(score>best){best=score;pitch=candidate;scale=allowed;}
        }
        if(scale===1)break;
      }
    }
    // At a pier the only unobstructed ray can be directly beneath
    // the aircraft, between the last angular sample and the pitch stop.
    if(scale<fit){
      for(const limit of [this.cameraPitch,1.42,-1.48,-1.47,-1.45,-1.42]){
        const allowed=probe(limit);
        if(allowed>scale){pitch=limit;scale=allowed;}
        if(scale>=fit)break;
      }
    }
    this.cameraPitch=this.firstFrame?pitch:MathUtils.damp(this.cameraPitch,pitch,scale<this.boomScale?22:10,dt);
    let allowed=probe(this.cameraPitch);
    // On a narrow screen, turning away from a facade can force the lens
    // between the rotors before the pitch spring catches up. Use the
    // smallest additional tilt with room for the guards and near plane.
    if(allowed<fit&&scale>allowed){
      const from=this.cameraPitch;
      for(let n=1;n<=5;n++){
        this.cameraPitch=MathUtils.lerp(from,pitch,n/5);
        allowed=probe(this.cameraPitch);
        if(allowed>=fit)break;
      }
    }
    this.boomScale=this.firstFrame?allowed:Math.min(allowed,Math.max(fit,MathUtils.damp(this.boomScale,1,5.5,dt)));
    camera.position.copy(this.position).addScaledVector(this.boom,this.boomScale);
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
  const carbon=0x1d2932,brushed=0x96a3a2,copper=0xd88546,amber=0xff8141;
  const inset=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,light=false,angle=0)=>
    enamel(new BoxGeometry(w,h,d).rotateY(angle).translate(x,y,z),tint,light);
  const bezel=(x:number,y:number,z:number,r:number,t:number,color:number,emit=false)=>
    enamel(new TorusGeometry(r,t,5,24).rotateX(Math.PI/2).translate(x,y,z),color,emit);
  enamel(new RoundedBoxGeometry(.75,.26,.98,2,.09),0xe8e0d0);
  // Soft bumper, top-mounted battery pack and two flush release latches.
  enamel(new RoundedBoxGeometry(.773,.105,.994,1,.043).translate(0,-.039,0),carbon);
  enamel(new RoundedBoxGeometry(.603,.187,.135,1,.056).translate(0,.009,.469),0x2a383d);
  inset(0,.012,.539,.389,.037,.011,0x0b1014);
  for(const side of [-1,1]){
    inset(side*.239,.015,.538,.077,.023,.014,amber,true);
    inset(side*.155,.015,.546,.064,.023,.014,0xff6536,true);
    inset(side*.313,.032,.208,.137,.124,.161,0x354551);
    inset(side*.35,.102,.21,.039,.021,.123,copper);
    inset(side*.31,.127,.207,.03,.023,.155,0xc96927);
    // Slim landing shoes flank the moving payload cable.
    for(const end of [-1,1]){
      enamel(new BoxGeometry(.047,.253,.067).rotateZ(side*.356).translate(side*.329,-.182,end*.255),carbon);
      inset(side*.37,-.299,end*.27,.07,.051,.147,0x1a2327);
    }
    inset(side*.37,-.282,0,.049,.033,.664,brushed);
  }
  for(let k=0;k<5;k++)inset((k-2)*.034,.012,.549,.023,.016,.007,0x4af4bf,true);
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
    const dx=Math.sign(x),dz=Math.sign(z);
    // A duct with service braces and an anodized lip. Leave radial room
    // around the tips and vertical clearance for the entire swept disc.
    bezel(x,.079,z,.371,.043,carbon);
    bezel(x,.101,z,.373,.021,0x495965);
    bezel(x,.119,z,.372,.0062,brushed);
    bezel(x,.077,z,.415,.0055,dz>0?amber:0x57e8dc,true);
    for(let arm=0;arm<3;arm++){
      const a=arm*Math.PI*2/3+Math.PI*.5;
      inset(x+Math.cos(a)*.194,.045,z+Math.sin(a)*.194,.327,.032,.026,carbon,false,-a);
    }
    inset(x*.692,.061,z*.67,.657,.016,.047,carbon,false,-dx*dz*.65);
    enamel(new CylinderGeometry(.067,.067,.067,12).translate(x,.125,z),copper);
    enamel(new CylinderGeometry(.048,.062,.038,12).translate(x,.157,z),carbon);
    enamel(new CylinderGeometry(.019,.022,.014,8).translate(x,.182,z),brushed);
    inset(x,.089,z+dz*.378,.173,.084,.093,carbon);
    enamel(new BoxGeometry(.70,.085,.12).rotateY(-Math.sign(x*z)*.65).translate(x*.67,.015,z*.67),0xc3c6b9);
    enamel(new CylinderGeometry(.075,.09,.13,12).translate(x,.065,z),0x364852);
    inset(x,.118,z+dz*.403,.113,.038,.043,dz>0?amber:0x43e4d2,true);
  }
  inset(0,.19,.066,.34,.014,.336,carbon);
  for(let i=0;i<8;i++)inset(0,.199,i*.04-.07,.286,.01,.014,0x566468);
  for(const side of [-1,1]){
    inset(side*.20,.188,.068,.021,.017,.386,0x374041);
    for(const z of [-.158,.266])enamel(new CylinderGeometry(.014,.014,.01,6).translate(side*.182,.187,z),brushed);
  }
  inset(0,.15,.383,.219,.019,.021,0x38ffdb,true);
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
  // A rotating aerofoil with a short translucent arc behind each tip. The
  // exposure is local to the blades. The city and airframe remain crisp.
  const vertices:number[]=[],colors:number[]=[];
  const base=new Color(0x43505b),tip=new Color(0xeeb555);
  for(let blade=0;blade<3;blade++){
    const angle=blade*Math.PI*2/3;
    function section(t:number,r:number){
      const a=angle+r*.47-t;
      const y=t<=.23?.011*t:0;
      const c=r>.298?tip:base;
      vertices.push(r*Math.cos(a),y,r*Math.sin(a));
      colors.push(c.r,c.g,c.b,t>.22?.29*(1-t/1.49):.87);
    }
    const radii=[.042,.18,.298,.319];
    const sweep=[0,.143,.211,.227,.42,.69,.96,1.24,1.49];
    for(let k=0;k<radii.length-1;k++)for(let i=1;i<sweep.length;i++){
      const r=radii[k],R=radii[k+1],a=sweep[i-1],b=sweep[i];
      section(a,r);section(a,R);section(b,R);
      section(a,r);section(b,R);section(b,r);
    }
  }
  const bladeGeo=new BufferGeometry();
  bladeGeo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  bladeGeo.setAttribute('color',new Float32BufferAttribute(colors,4));
  bladeGeo.computeVertexNormals();
  const blades=new InstancedMesh(bladeGeo,new MeshStandardMaterial({vertexColors:true,side:DoubleSide,
    transparent:true,depthWrite:false,roughness:.44,metalness:.35}),4);
  blades.material.forceSinglePass=true;
  blades.frustumCulled=false;
  const motor=new Object3D();
  let phase=0,previous=0;
  function spin(time:number,airspeed=0,climb=0){
    const dt=Math.max(0,Math.min(.06,time-previous));previous=time;
    phase=time===0?0:(phase+dt*(25+Math.min(12,airspeed*.42)+MathUtils.clamp(climb*.29,-3,4)))%(Math.PI*2);
    hubs.forEach(([x,z],i)=>{
      motor.position.set(x,.145,z);motor.rotation.y=i+Math.sign(x*z)*phase;
      motor.updateMatrix();blades.setMatrixAt(i,motor.matrix);
    });
    blades.instanceMatrix.needsUpdate=true;
  }
  spin(0);aircraft.add(blades);aircraft.position.set(0,SURVEY_LEVELS[0],-30);
  return {aircraft,spin};
}
