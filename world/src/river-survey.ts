import { Mesh, MeshBasicMaterial, RingGeometry, TorusGeometry, Vector3, type Camera } from 'three';

const landmarks = [
  { name: 'Wabash Bridge', point: new Vector3(31, 36, -30) },
  { name: 'River Steps', point: new Vector3(16, 58, -43) },
  { name: 'Launch tower overlook', point: new Vector3(90, 82, -26) },
];
const surveyRadius = 5, dwellTime = .65, hoverSpeed = 1.2;
// E and W are also controls. Spell out the heading to avoid implying a key press.
const compassPoints = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];

export class RiverSurvey {
  progress = 0;
  private dwell = 0;
  get fraction(){return this.dwell/dwellTime;}

  get target() { return landmarks[this.progress]; }

  reset() {
    this.progress = 0;
    this.dwell = 0;
  }

  sample(position: Vector3, dt: number, speed=0) {
    if (!this.target) return;
    const inside = position.distanceToSquared(this.target.point) <= surveyRadius ** 2;
    this.dwell = inside && speed<=hoverSpeed ? this.dwell + Math.max(0, Math.min(dt, .1)) : 0;
    if (this.dwell + 1e-8 >= dwellTime) {
      this.progress++;
      this.dwell = 0;
    }
  }

  guidance(position: Vector3, cameraYaw: number, closingSpeed=0) {
    if (!this.target) return 'Survey complete · 3 of 3 · Save a postcard in the field guide';
    const { point } = this.target;
    const distance = position.distanceTo(point);
    if (distance <= surveyRadius) return this.dwell?'Hold position · '+Math.floor(100*this.fraction)+'%':'Release controls to hover';
    // Include reaction time and the released-stick coast in SurveyFlight.
    // At boost the cue is visible roughly 12 m before the centre.
    if(Math.abs(point.y-position.y)<surveyRadius&&distance<closingSpeed*(.30+1/5.4))
      return 'Brake now · release to hover';
    if (Math.hypot(point.x - position.x, point.z - position.z) <= surveyRadius)
      return 'Set '+point.y+' m and hold here';
    const bearing = Math.atan2(point.x - position.x, position.z - point.z);
    const direction = compassPoints[(Math.round(bearing / (Math.PI / 4)) + 8) % 8];
    const error = Math.atan2(Math.sin(bearing + cameraYaw), Math.cos(bearing + cameraYaw));
    const steer = Math.abs(error) < Math.PI / 10 ? 'Ahead' : error < 0 ? 'Turn left' : 'Turn right';
    return steer+' · '+direction+' · '+point.y+' m';
  }
}

export function createSurveyBeacon() {
  const mesh = new Mesh(new TorusGeometry(2.15, .065, 6, 48), new MeshBasicMaterial({color: 0xffc972}));
  mesh.name = 'Survey waypoint';
  mesh.visible = false;
  const meter=new Mesh(new RingGeometry(1.87,2.09,80,1,Math.PI*.5),new MeshBasicMaterial({color:0x76ffd7,toneMapped:false}));
  mesh.add(meter);
  return {
    mesh,
    update(survey: RiverSurvey, camera: Camera, active: boolean) {
      mesh.visible = active && Boolean(survey.target);
      if (mesh.visible) {
        mesh.position.copy(survey.target.point);
        mesh.quaternion.copy(camera.quaternion);
        meter.visible=survey.fraction>0;
        if(meter.visible)meter.geometry.setDrawRange(0,6*Math.ceil(80*survey.fraction));
      }
    },
  };
}
