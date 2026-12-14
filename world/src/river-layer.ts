import type {Object3D} from 'three';

// The phone's 256 px river texture resolves silhouettes, not car interiors,
// clocks or small street props. Its camera sees one extra, opt-in layer.
// Main cameras (including the inspector) always use Three's default layer.
export const RIVER_LAYER=1;
export const WATERLINE=-.55;
export function reflectInRiver(root:Object3D){
  root.traverse(node=>node.layers.enable(RIVER_LAYER));
}
