import * as THREE from "three";
import { SHIPS, type ShipId } from "../../../content/ships/index.ts";
import { Kit } from "../../kit.ts";
import type { Library } from "../../materials.ts";
import { dart } from "./dart.ts";
import { horizon } from "./horizon.ts";
import { mule } from "./mule.ts";
import type { ShipShell } from "./parts.ts";
import { vanguard } from "./vanguard.ts";

const SHELLS: Readonly<Record<ShipId, ShipShell>> = { dart, mule, vanguard, horizon };

export const shellOf = (id: ShipId): ShipShell => SHELLS[id];

export interface ExteriorModel {
  group: THREE.Group;
  shell: THREE.Mesh;
  /** 0 stowed, 1 down. */
  setGear(t: number): void;
  dispose(): void;
}

/** A ship from outside. Its faces only show from the front, so from the cabin the windows look straight out. */
export function buildExterior(id: ShipId, lib: Library): ExteriorModel {
  const def = SHIPS[id];
  const hull = new Kit();
  const legs = new Kit();
  SHELLS[id](hull, legs, def);
  const shell = new THREE.Mesh(hull.build(), lib.hull);
  const gear = new THREE.Mesh(legs.build(), lib.prop);
  for (const m of [shell, gear]) m.castShadow = m.receiveShadow = true;
  const group = new THREE.Group();
  group.add(shell, gear);
  return {
    group,
    shell,
    setGear: (t) => {
      gear.visible = t > 0.02;
      gear.position.y = (1 - t) * def.gear;
      gear.scale.y = 0.25 + t * 0.75;
    },
    dispose: () => {
      shell.geometry.dispose();
      gear.geometry.dispose();
    },
  };
}
