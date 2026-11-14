import { loadModel } from './load-model.ts';

/** Parses actual exported skin/geometry. GPU image decoding is browser-tested. */
export async function loadCharacter() {
  return loadModel('character');
}
