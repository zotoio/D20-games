import type * as THREE from "three";
import type { Vec3 } from "../../../content/units.ts";
import type { Kit } from "../../kit.ts";
import type { Workshop } from "../workshop.ts";

export interface WeaponParts {
  /** Adds a piece to the weapon, or to one of its moving parts. */
  add(mat: THREE.Material, key: string, make: (k: Kit) => void, to?: THREE.Object3D): void;
  mag: THREE.Object3D;
  slide: THREE.Object3D;
  /** Profiles are drawn with -x as the muzzle direction. This turns them to face -z. */
  turn: Vec3;
}

/** How a first-person weapon is built and held. Distances are metres from the grip, with -z forward. */
export interface WeaponModel {
  muzzle: Vec3;
  /** Where the eye goes when aiming. */
  sight: Vec3;
  /** Where the left hand rests. */
  support: Vec3;
  /** How far back the right hand sits. */
  grip: number;
  build(w: Workshop, parts: WeaponParts): void;
}
