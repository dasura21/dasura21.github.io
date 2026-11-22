import { type BufferGeometry, BoxGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, TorusGeometry, Vector3 } from 'three';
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
    camera.position.copy(this.position);
    camera.rotation.set(-pitch, yaw, 0, 'YXZ');
  }

  disconnect(camera: PerspectiveCamera) {
    if (!this.active) return;
    camera.position.copy(this.groundPosition);
    camera.quaternion.copy(this.groundRotation);
    this.active = false;
  }
}

// A single draw call for the survey quadrotor. The rotors sit inside four
// ducts; the camera switches into its gimbal when the operator connects.
export function createSurveyAircraft() {
  const body = new BoxGeometry(.95,.32,.78);
  const cameraPod = new CylinderGeometry(.14,.14,.2,8).rotateX(Math.PI/2).translate(0,-.12,-.43);
  const parts:BufferGeometry[] = [body, cameraPod];
  for (const x of [-.72,.72]) {
    for (const z of [-.58,.58]) {
      parts.push(new TorusGeometry(.33,.045,5,18).rotateX(Math.PI/2).translate(x,.07,z));
      parts.push(new BoxGeometry(.58,.035,.07).rotateY(x*z).translate(x,.07,z));
      parts.push(new BoxGeometry(.56,.075,.10).rotateY(-Math.sign(x*z)*.58).translate(x*.7,.02,z*.7));
    }
  }
  const geometry = mergeGeometries(parts);
  for(const part of parts)part.dispose();
  const aircraft = new Group();
  aircraft.name = 'River survey quadrotor';
  aircraft.add(new Mesh(geometry,new MeshStandardMaterial({color:0xabc5ba,metalness:.45,roughness:.45})));
  aircraft.position.set(0,SURVEY_LEVELS[0],-30);
  return aircraft;
}
