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
  canopy: THREE.Mesh | null;
  /** 0 stowed, 1 down. */
  setGear(t: number): void;
  /** Hides exterior smoked canopy glass when the camera is inside the cockpit. */
  setWithin(within: boolean): void;
  dispose(): void;
}

/** A ship from outside. Its faces only show from the front, so from the cabin the windows look straight out. */
export function buildExterior(id: ShipId, lib: Library): ExteriorModel {
  const def = SHIPS[id];
  const hull = new Kit();
  const legs = new Kit();
  const glass = new Kit();
  const extFrameKit = new Kit();
  SHELLS[id](hull, legs, def, glass, extFrameKit);
  const shell = new THREE.Mesh(hull.build(), lib.hull);
  const gear = new THREE.Mesh(legs.build(), lib.prop);
  for (const m of [shell, gear]) m.castShadow = m.receiveShadow = true;
  const group = new THREE.Group();
  group.add(shell, gear);
  let canopy: THREE.Mesh | null = null;
  if (!glass.empty) {
    canopy = new THREE.Mesh(glass.build(), lib.canopy);
    canopy.renderOrder = 12;
    group.add(canopy);
  }
  let extFrame: THREE.Mesh | null = null;
  if (!extFrameKit.empty) {
    extFrame = new THREE.Mesh(extFrameKit.build(), lib.hull);
    extFrame.castShadow = extFrame.receiveShadow = true;
    group.add(extFrame);
  }
  return {
    group,
    shell,
    canopy,
    setGear: (t) => {
      gear.visible = t > 0.02;
      gear.position.y = (1 - t) * def.gear;
      gear.scale.y = 0.25 + t * 0.75;
    },
    setWithin: (within) => {
      if (canopy) canopy.visible = !within;
      if (extFrame) extFrame.visible = !within;
    },
    dispose: () => {
      shell.geometry.dispose();
      gear.geometry.dispose();
      canopy?.geometry.dispose();
      extFrame?.geometry.dispose();
    },
  };
}
