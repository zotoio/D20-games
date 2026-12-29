import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** Clean bevelled square glass block so cells lock onto a strict grid without visual gaps. */
export function crystalGeometry(): THREE.BufferGeometry {
  const geo = new RoundedBoxGeometry(1, 1, 0.62, 3, 0.13);
  geo.computeVertexNormals();
  return geo;
}

export function crystalCoreGeometry(): THREE.BufferGeometry {
  const geo = new RoundedBoxGeometry(0.62, 0.62, 0.42, 2, 0.1);
  geo.computeVertexNormals();
  return geo;
}

export function bevelBarGeometry(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(1.06, 0.022, 0.022);
}
