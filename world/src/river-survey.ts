import { Mesh, MeshBasicMaterial, TorusGeometry, Vector3, type Camera } from 'three';

const landmarks = [
  { name: 'Wabash Bridge', point: new Vector3(31, 36, -30) },
  { name: 'River Steps', point: new Vector3(16, 58, -43) },
  { name: 'Launch tower overlook', point: new Vector3(90, 82, -26) },
];
const surveyRadius = 5;
const compassPoints = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export class RiverSurvey {
  progress = 0;
  private dwell = 0;

  get target() { return landmarks[this.progress]; }

  reset() {
    this.progress = 0;
    this.dwell = 0;
  }

  sample(position: Vector3, dt: number) {
    if (!this.target) return;
    const inside = position.distanceToSquared(this.target.point) <= surveyRadius ** 2;
    this.dwell = inside ? this.dwell + Math.max(0, Math.min(dt, .05)) : 0;
    if (this.dwell >= .65) {
      this.progress++;
      this.dwell = 0;
    }
  }

  guidance(position: Vector3, cameraYaw: number) {
    if (!this.target) return 'Survey complete · 3 of 3 · Save a postcard in the field guide';
    const { name, point } = this.target;
    const distance = position.distanceTo(point);
    if (distance <= surveyRadius) return 'Hold position to log ' + name;
    if (Math.hypot(point.x - position.x, point.z - position.z) <= surveyRadius)
      return name + ' · Change to level ' + point.y + ' m and hold here';
    const bearing = Math.atan2(point.x - position.x, position.z - point.z);
    const direction = compassPoints[(Math.round(bearing / (Math.PI / 4)) + 8) % 8];
    const error = Math.atan2(Math.sin(bearing + cameraYaw), Math.cos(bearing + cameraYaw));
    const steer = Math.abs(error) < Math.PI / 10 ? 'Ahead' : error < 0 ? 'Turn left' : 'Turn right';
    return (this.progress + 1) + '/3 · ' + name + ' · ' + Math.round(distance) + ' m ' + direction + ' · ' + steer + ' · Level ' + point.y + ' m';
  }
}

export function createSurveyBeacon() {
  const mesh = new Mesh(new TorusGeometry(2.15, .065, 6, 48), new MeshBasicMaterial({color: 0xffc972}));
  mesh.name = 'Survey waypoint';
  mesh.visible = false;
  return {
    mesh,
    update(survey: RiverSurvey, camera: Camera, active: boolean) {
      mesh.visible = active && Boolean(survey.target);
      if (mesh.visible) {
        mesh.position.copy(survey.target.point);
        mesh.quaternion.copy(camera.quaternion);
      }
    },
  };
}
