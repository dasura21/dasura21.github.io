import { type BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Object3D, BoxGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, TorusGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { movementVector, type MoveInput } from './input.ts';

// The river corridor keeps the lens above the rail tubes and clear of both banks.
export const SURVEY_LEVELS = [36, 58, 82] as const;
const clamp = MathUtils.clamp;
export class SurveyFlight {
  active = false;
  level = 0;
  readonly position = new Vector3();
  private readonly velocity = new Vector3();
  readonly attitude = new Vector3();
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
    this.active = true;
    return true;
  }

  changeLevel() {
    this.level = (this.level + 1) % SURVEY_LEVELS.length;
  }

  update(camera: PerspectiveCamera, seconds: number, move: MoveInput, yaw: number, pitch: number) {
    if (!this.active) return;
    const dt = clamp(seconds, 0, .05);
    const aim = movementVector(move.x, move.forward, yaw, 16);
    // Damped acceleration lets go of the stick without a sudden dead stop.
    this.velocity.x = MathUtils.damp(this.velocity.x, aim.x, 4, dt);
    this.velocity.z = MathUtils.damp(this.velocity.z, aim.z, 4, dt);
    this.position.x = clamp(this.position.x + this.velocity.x * dt, -104, 104);
    this.position.z = clamp(this.position.z + this.velocity.z * dt, -47, -14);
    const climb = SURVEY_LEVELS[this.level] - this.position.y;
    this.position.y += clamp(climb, -8 * dt, 8 * dt);
    // Put the airframe low in the composition. The short boom stays within
    // the clear airspace between the banks, even while orbiting at the edge.
    camera.rotation.set(-clamp(pitch,-.65,.85), yaw, 0, 'YXZ');
    this.boom.set(0,.72,camera.aspect<.75?7.1:5.7).applyQuaternion(camera.quaternion);
    camera.position.copy(this.position).add(this.boom);
    const right = this.velocity.x*Math.cos(yaw)-this.velocity.z*Math.sin(yaw);
    const forward = -this.velocity.x*Math.sin(yaw)-this.velocity.z*Math.cos(yaw);
    this.attitude.set(-forward*.011,yaw,-right*.014);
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
