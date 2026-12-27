import { cloneStaticGlb } from "@demos/render";
import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { SHIPS, type ShipId } from "../../../content/ships/index.ts";
import { Kit } from "../../kit.ts";
import type { Library } from "../../materials.ts";
import { getShipGlb, loadShipGlb } from "../glb.ts";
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

function extractGlbShip(gltf: GLTF, lib: Library): {
  root: THREE.Group;
  hull: THREE.Mesh;
  canopy: THREE.Mesh | null;
  extFrame: THREE.Mesh | null;
  gear: THREE.Mesh | null;
} | null {
  const root = cloneStaticGlb(gltf, { castShadow: true, receiveShadow: true });
  let hull: THREE.Mesh | null = null;
  let canopy: THREE.Mesh | null = null;
  let extFrame: THREE.Mesh | null = null;
  let gear: THREE.Mesh | null = null;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.name.includes("Hull")) hull = o;
    else if (o.name.includes("Canopy")) {
      canopy = o;
      o.material = lib.canopy;
      o.castShadow = false;
      o.receiveShadow = false;
      o.renderOrder = 12;
    } else if (o.name.includes("ExtFrame")) extFrame = o;
    else if (o.name.includes("Gear")) gear = o;
  });
  if (!hull) return null;
  return { root, hull, canopy, extFrame, gear };
}

/** A ship from outside. Uses sculpted Blender GLB when preloaded, with seamless procedural fallback. */
export function buildExterior(id: ShipId, lib: Library): ExteriorModel {
  const def = SHIPS[id];
  const group = new THREE.Group();
  let lastGear = 1;
  let lastWithin = false;
  let disposed = false;

  const cached = getShipGlb(id);
  const glbParts = cached ? extractGlbShip(cached, lib) : null;
  if (glbParts) {
    group.add(glbParts.root);
    return {
      group,
      shell: glbParts.hull,
      canopy: glbParts.canopy,
      setGear: (t) => {
        lastGear = t;
        if (!glbParts.gear) return;
        glbParts.gear.visible = t > 0.02;
        glbParts.gear.position.y = (1 - t) * def.gear;
        glbParts.gear.scale.y = 0.25 + t * 0.75;
      },
      setWithin: (within) => {
        lastWithin = within;
        if (glbParts.canopy) glbParts.canopy.visible = !within;
        if (glbParts.extFrame) glbParts.extFrame.visible = !within;
      },
      dispose: () => {
        disposed = true;
      },
    };
  }

  // Fallback while GLB is still loading on initial boot; hot-swaps once loaded.
  const hull = new Kit();
  const legs = new Kit();
  const glass = new Kit();
  const extFrameKit = new Kit();
  SHELLS[id](hull, legs, def, glass, extFrameKit);
  const fallbackGroup = new THREE.Group();
  const shell = new THREE.Mesh(hull.build(), lib.hull);
  const gear = new THREE.Mesh(legs.build(), lib.prop);
  for (const m of [shell, gear]) m.castShadow = m.receiveShadow = true;
  fallbackGroup.add(shell, gear);
  let canopy: THREE.Mesh | null = null;
  if (!glass.empty) {
    canopy = new THREE.Mesh(glass.build(), lib.canopy);
    canopy.renderOrder = 12;
    fallbackGroup.add(canopy);
  }
  let extFrame: THREE.Mesh | null = null;
  if (!extFrameKit.empty) {
    extFrame = new THREE.Mesh(extFrameKit.build(), lib.hull);
    extFrame.castShadow = extFrame.receiveShadow = true;
    fallbackGroup.add(extFrame);
  }
  group.add(fallbackGroup);

  let swapped: ReturnType<typeof extractGlbShip> = null;
  let fallbackDisposed = false;
  const disposeFallback = () => {
    if (fallbackDisposed) return;
    fallbackDisposed = true;
    fallbackGroup.removeFromParent();
    shell.geometry.dispose();
    gear.geometry.dispose();
    canopy?.geometry.dispose();
    extFrame?.geometry.dispose();
  };

  const applyGear = (t: number) => {
    lastGear = t;
    const g = swapped ? swapped.gear : gear;
    if (!g) return;
    g.visible = t > 0.02;
    g.position.y = (1 - t) * def.gear;
    g.scale.y = 0.25 + t * 0.75;
  };
  const applyWithin = (within: boolean) => {
    lastWithin = within;
    const c = swapped ? swapped.canopy : canopy;
    const ef = swapped ? swapped.extFrame : extFrame;
    if (c) c.visible = !within;
    if (ef) ef.visible = !within;
  };

  const model: ExteriorModel = {
    group,
    shell,
    canopy,
    setGear: applyGear,
    setWithin: applyWithin,
    dispose: () => {
      disposed = true;
      disposeFallback();
    },
  };

  void loadShipGlb(id).then((gltf) => {
    if (disposed || !gltf) return;
    const parts = extractGlbShip(gltf, lib);
    if (!parts) return;
    swapped = parts;
    group.add(parts.root);
    model.shell = parts.hull;
    model.canopy = parts.canopy;
    applyGear(lastGear);
    applyWithin(lastWithin);
    disposeFallback();
  });

  return model;
}
