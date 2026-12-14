import type {XZ} from './streets.ts';
import type {DrivingLights} from './surfaces.ts';
import type { Airspace } from './airspace.ts';
import type {CityVehicle} from './city-traffic.ts';
import type { RoadVehicle } from './traffic.ts';
import type { Camera, Object3D, Vector3 } from 'three';

// First block: a single ground level. Metres, +Y up, +X east, -Z north.
export interface CollisionBox { center: [number, number, number]; half: [number, number, number]; dynamic?: boolean; tread?:boolean }
export interface Exhibit { id: string; title: string; subtitle: string; body: string; position: [number, number, number]; link?: string; linkLabel?: string }
export type TrafficCar=XZ & {heading?:number};
export interface WorldView {
  airspace: Airspace;
  drivingLights: DrivingLights;
  colliders: CollisionBox[];
  cameraObstacles: Object3D[];
  exhibits: Exhibit[];
  traffic: readonly RoadVehicle[];
  cityTraffic: readonly CityVehicle[];
  prepareView: (camera: Camera) => void;
  refreshReflection: () => void;
  setLowQuality: (low: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setMood: (storm: number) => void;
  update: (time: number, dt: number, player: Vector3, railTime?:number, view?:Vector3, pilot?:Vector3,roadster?:TrafficCar) => void;
}
export const SPAWN: [number, number, number] = [0, 0, 4];
