import * as THREE from "three";
import { Kit } from "../kit.ts";
import type { MaterialLibrary } from "../materials.ts";
import { PAL } from "../palette.ts";

/** A rig is a group plus named joints the game animates. Forward is -z, matching yaw 0. */
export interface Rig {
  root: THREE.Group;
  joints: Record<string, THREE.Object3D>;
  /** Meshes that swap to the hit-flash material. */
  skin: THREE.Mesh[];
  eyes: THREE.Mesh[];
}

const hdr = (hex: number, k: number) => {
  const m = new THREE.MeshBasicMaterial({ color: hex });
  m.color.multiplyScalar(k);
  return m;
};

/** The materials and the parts cache every model is built from. Each part is built once and shared by all copies. */
export class Workshop {
  readonly hard: THREE.MeshStandardMaterial;
  readonly gun: THREE.MeshStandardMaterial;
  readonly cloth: THREE.MeshStandardMaterial;
  readonly pane = new THREE.MeshStandardMaterial({ color: 0x9fb8b4, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.2, depthWrite: false });
  readonly glass = new THREE.MeshStandardMaterial({ color: 0x0c1518, roughness: 0.06, metalness: 0.6 });
  readonly flash = hdr(0xffd9c0, 1.6);
  readonly glow = {
    aegis: hdr(PAL.aegis, 5),
    core: hdr(PAL.aegis, 1.35),
    calm: hdr(0xffa24a, 2.6),
    hot: hdr(0xfff0dc, 9),
    human: hdr(PAL.human, 3),
    loot: hdr(PAL.loot, 3),
    warm: hdr(0xffe2b8, 6),
    tail: hdr(0xff2a16, 2.2),
    off: new THREE.MeshStandardMaterial({ color: 0x181b1d, roughness: 0.3 }),
  };
  private readonly geos = new Map<string, THREE.BufferGeometry>();

  constructor(lib: MaterialLibrary) {
    this.hard = lib.hardSurface("body", 0.9);
    this.gun = lib.hardSurface("gun", 3.2);
    this.cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  }

  geo(key: string, make: (k: Kit) => void): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) {
      const k = new Kit();
      make(k);
      g = k.build();
      this.geos.set(key, g);
    }
    return g;
  }

  mesh(key: string, mat: THREE.Material, make: (k: Kit) => void, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(key, make), mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    return m;
  }

  joint(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  dispose(): void {
    for (const g of this.geos.values()) g.dispose();
    for (const m of [this.hard, this.gun, this.cloth, this.glass, this.pane, this.flash, ...Object.values(this.glow)]) m.dispose();
  }
}
