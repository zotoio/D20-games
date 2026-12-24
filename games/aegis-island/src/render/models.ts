import * as THREE from "three";
import type { EnemyKind } from "../content/enemies.ts";
import type { VehicleKind } from "../content/vehicles.ts";
import { Kit } from "./kit.ts";
import type { MaterialLibrary } from "./materials.ts";
import { PAL } from "./palette.ts";

export type WeaponId = "rifle" | "scatter" | "rail" | "arc";

/** A rig is a group plus named joints the game animates. Forward is -z, matching yaw 0. */
export interface Rig {
  root: THREE.Group;
  joints: Record<string, THREE.Object3D>;
  /** Meshes that swap to the hit-flash material. */
  skin: THREE.Mesh[];
  eyes: THREE.Mesh[];
}

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;

const hdr = (hex: number, k: number) => {
  const m = new THREE.MeshBasicMaterial({ color: hex });
  m.color.multiplyScalar(k);
  return m;
};

/** Poses a two-segment leg hanging along -y so the foot reaches (ty, tz) relative to the hip. */
export function poseLeg(hip: THREE.Object3D, knee: THREE.Object3D, l1: number, l2: number, ty: number, tz: number, bend: 1 | -1): void {
  const d = Math.min(l1 + l2 - 0.001, Math.max(Math.abs(l1 - l2) + 0.01, Math.hypot(ty, tz)));
  const phi = Math.atan2(-tz, -ty);
  const a = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const k = Math.PI - Math.acos((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2));
  hip.rotation.x = phi + a * bend;
  knee.rotation.x = -k * bend;
}

/** Builds every machine, person, vehicle, weapon and prop once, then hands out cheap clones. */
export class ModelFactory {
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

  private geo(key: string, make: (k: Kit) => void): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) {
      const k = new Kit();
      make(k);
      g = k.build();
      this.geos.set(key, g);
    }
    return g;
  }

  private mesh(key: string, mat: THREE.Material, make: (k: Kit) => void, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(key, make), mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    return m;
  }

  private joint(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  // ---- Machines ----------------------------------------------------------

  enemy(kind: EnemyKind): Rig {
    return kind === "drone" ? this.drone() : kind === "mech" ? this.mech() : this.stalker();
  }

  private drone(): Rig {
    const root = new THREE.Group();
    const body = this.joint(root, 0, 0, 0);
    const hull = this.mesh("drone-hull", this.hard, (k) => {
      k.profile([[-0.62, 0.02], [-0.5, 0.2], [-0.1, 0.3], [0.42, 0.24], [0.62, 0.06], [0.5, -0.16], [0.1, -0.24], [-0.4, -0.18]], 0.46, PAL.bone, [0, 0, 0], [0, Math.PI / 2, 0], 0.05);
      k.box(0.6, 0.12, 0.5, D, [0, 0.02, 0.1]).box(0.24, 0.1, 0.7, PAL.aegisDeep, [0, 0.27, 0.05]);
      for (const s of [-1, 1]) {
        k.box(0.62, 0.07, 0.14, G, [s * 0.5, 0.06, -0.28], [0, s * 0.35, 0]).box(0.62, 0.07, 0.14, G, [s * 0.5, 0.06, 0.36], [0, -s * 0.35, 0]);
        k.torus(0.31, 0.045, S, [s * 0.86, 0.08, -0.42], [Math.PI / 2, 0, 0]).torus(0.31, 0.045, S, [s * 0.86, 0.08, 0.5], [Math.PI / 2, 0, 0]);
        k.cyl(0.07, 0.09, 0.14, D, [s * 0.86, 0.06, -0.42]).cyl(0.07, 0.09, 0.14, D, [s * 0.86, 0.06, 0.5]);
        k.cyl(0.035, 0.035, 0.62, D, [s * 0.13, -0.26, -0.34], [Math.PI / 2, 0, 0]).box(0.12, 0.12, 0.3, G, [s * 0.13, -0.25, -0.05]);
      }
      k.cyl(0.012, 0.012, 0.42, D, [0.12, 0.46, 0.34], [0.25, 0, 0]).ball(0.17, D, [0, -0.04, -0.52]);
    });
    body.add(hull);
    const eye = this.mesh("drone-eye", this.glow.calm, (k) => k.ball(0.105, 0xffffff, [0, -0.04, -0.64]).box(0.03, 0.03, 0.36, 0xffffff, [0.29, 0.13, 0.05]).box(0.03, 0.03, 0.36, 0xffffff, [-0.29, 0.13, 0.05]), false);
    body.add(eye);
    const joints: Rig["joints"] = { body };
    [[-0.86, -0.42], [0.86, -0.42], [-0.86, 0.5], [0.86, 0.5]].forEach(([x, z], i) => {
      const r = this.joint(body, x!, 0.1, z!);
      r.add(this.mesh("drone-rotor", this.hard, (k) => k.box(0.52, 0.012, 0.05, D, [0, 0, 0], [0.2, 0, 0]).box(0.05, 0.012, 0.52, D, [0, 0, 0], [0, 0, 0.2]), false));
      joints[`rotor${i}`] = r;
    });
    return { root, joints, skin: [hull], eyes: [eye] };
  }

  private mech(): Rig {
    const root = new THREE.Group();
    const hips = this.joint(root, 0, 1.75, 0);
    const pelvis = this.mesh("mech-pelvis", this.hard, (k) => {
      k.box(0.95, 0.36, 0.6, D, [0, 0, 0], undefined, 0.06).box(0.4, 0.5, 0.5, G, [0, -0.08, -0.06], undefined, 0.05).cyl(0.26, 0.3, 0.3, S, [0, 0.26, 0]);
      for (const s of [-1, 1]) k.cyl(0.2, 0.2, 0.24, S, [s * 0.56, -0.05, 0], [0, 0, Math.PI / 2]);
    });
    hips.add(pelvis);
    const torso = this.joint(hips, 0, 0.42, 0);
    const chest = this.mesh("mech-chest", this.hard, (k) => {
      k.profile([[-0.72, 0.15], [-0.62, 0.72], [-0.2, 1.02], [0.5, 1.0], [0.68, 0.7], [0.6, 0.1], [0.2, -0.05], [-0.4, 0]], 1.3, PAL.bone, [0, 0, 0], [0, Math.PI / 2, 0], 0.07);
      k.box(1.02, 0.34, 0.5, D, [0, 0.42, -0.5], [0.18, 0, 0], 0.05).box(0.6, 0.5, 0.5, G, [0, 0.55, 0.72], undefined, 0.05);
      for (const s of [-1, 1]) {
        k.box(0.42, 0.62, 0.86, PAL.bone, [s * 0.88, 0.78, 0], [0, 0, s * 0.12], 0.08).box(0.44, 0.1, 0.88, PAL.aegisDeep, [s * 0.9, 0.98, 0], [0, 0, s * 0.12]);
        k.cyl(0.11, 0.13, 0.6, D, [s * 0.24, 0.98, 0.62], [-0.3, 0, 0]).box(0.16, 0.05, 0.4, D, [s * 0.36, 0.16, -0.66], [0.3, 0, 0]);
      }
      for (let i = 0; i < 4; i++) k.box(0.42, 0.03, 0.06, S, [0, 0.38 + i * 0.1, 0.98]);
    });
    torso.add(chest);
    const head = this.joint(torso, 0, 1.06, -0.24);
    const skull = this.mesh("mech-head", this.hard, (k) => k.box(0.46, 0.3, 0.5, G, [0, 0.12, 0], undefined, 0.06).box(0.52, 0.08, 0.56, PAL.bone, [0, 0.28, 0.02], undefined, 0.03).cyl(0.014, 0.014, 0.6, D, [0.2, 0.52, 0.2]));
    head.add(skull);
    const eye = this.mesh("mech-eye", this.glow.calm, (k) => k.box(0.34, 0.07, 0.04, 0xffffff, [0, 0.13, -0.26]).box(0.05, 0.3, 0.03, 0xffffff, [0.42, -0.62, -0.47]).box(0.05, 0.3, 0.03, 0xffffff, [-0.42, -0.62, -0.47]), false);
    head.add(eye);
    const armR = this.joint(torso, 1.12, 0.6, 0);
    const cannon = this.mesh("mech-cannon", this.hard, (k) => {
      k.cyl(0.17, 0.17, 0.3, S, [0, 0, 0], [0, 0, Math.PI / 2]).box(0.32, 0.36, 1.0, G, [0.08, -0.26, -0.3], undefined, 0.05).box(0.38, 0.18, 0.7, PAL.bone, [0.08, -0.08, -0.32], undefined, 0.04);
      for (const [x, y] of [[-0.02, -0.2], [0.18, -0.2], [0.08, -0.36]]) k.cyl(0.055, 0.06, 0.95, D, [x!, y!, -1.1], [Math.PI / 2, 0, 0]);
      k.torus(0.16, 0.035, S, [0.08, -0.26, -1.42]);
    });
    armR.add(cannon);
    const armL = this.joint(torso, -1.12, 0.6, 0);
    const claw = this.mesh("mech-claw", this.hard, (k) => {
      k.cyl(0.17, 0.17, 0.3, S, [0, 0, 0], [0, 0, Math.PI / 2]).box(0.26, 0.7, 0.3, G, [-0.06, -0.38, 0], undefined, 0.05).box(0.34, 0.66, 0.42, PAL.bone, [-0.06, -0.92, -0.14], [0.35, 0, 0], 0.06);
      for (let i = -1; i <= 1; i++) k.box(0.08, 0.44, 0.1, D, [-0.06 + i * 0.12, -1.38, -0.34], [0.5, 0, i * 0.12]);
    });
    armL.add(claw);
    const joints: Rig["joints"] = { hips, torso, head, armR, armL };
    const skin = [pelvis, chest, skull, cannon, claw];
    for (const [name, s] of [["L", -1], ["R", 1]] as const) {
      const hip = this.joint(hips, s * 0.62, -0.05, 0);
      const thigh = this.mesh("mech-thigh", this.hard, (k) => k.box(0.32, 0.84, 0.42, PAL.bone, [0, -0.42, 0], undefined, 0.07).box(0.2, 0.7, 0.5, D, [0, -0.42, 0.04], undefined, 0.04).cyl(0.18, 0.18, 0.38, S, [0, -0.86, 0], [0, 0, Math.PI / 2]));
      hip.add(thigh);
      const knee = this.joint(hip, 0, -0.86, 0);
      const shin = this.mesh("mech-shin", this.hard, (k) => {
        k.box(0.26, 0.8, 0.3, G, [0, -0.42, 0.02], undefined, 0.05).box(0.36, 0.7, 0.2, PAL.bone, [0, -0.36, -0.16], [-0.08, 0, 0], 0.06);
        k.box(0.42, 0.14, 0.78, D, [0, -0.86, -0.08], undefined, 0.04).box(0.46, 0.1, 0.24, S, [0, -0.88, -0.42], undefined, 0.03).cyl(0.04, 0.04, 0.6, S, [0, -0.4, 0.22], [0.1, 0, 0]);
      });
      knee.add(shin);
      joints[`hip${name}`] = hip;
      joints[`knee${name}`] = knee;
      skin.push(thigh, shin);
    }
    return { root, joints, skin, eyes: [eye] };
  }

  private stalker(): Rig {
    const root = new THREE.Group();
    const body = this.joint(root, 0, 0.98, 0);
    const hull = this.mesh("stalker-hull", this.hard, (k) => {
      k.profile([[-0.9, 0.06], [-0.72, 0.22], [-0.1, 0.3], [0.6, 0.2], [0.86, 0], [0.6, -0.16], [-0.2, -0.2], [-0.76, -0.12]], 0.42, PAL.graphite, [0, 0, 0], [0, Math.PI / 2, 0], 0.05);
      k.box(0.34, 0.08, 1.0, PAL.bone, [0, 0.29, 0.04], [0.02, 0, 0], 0.03).box(0.12, 0.06, 1.1, PAL.aegisDeep, [0, 0.34, 0.08]);
      for (let i = 0; i < 5; i++) k.box(0.5 - i * 0.04, 0.05, 0.1, S, [0, 0.12, -0.3 + i * 0.22], undefined, 0.02);
      for (const s of [-1, 1]) k.cyl(0.13, 0.13, 0.14, S, [s * 0.27, 0, -0.48], [0, 0, Math.PI / 2]).cyl(0.13, 0.13, 0.14, S, [s * 0.27, 0, 0.5], [0, 0, Math.PI / 2]);
      k.box(0.05, 0.05, 0.7, D, [0, 0.12, 1.1], [0.35, 0, 0]);
    });
    body.add(hull);
    const head = this.joint(body, 0, 0.1, -0.86);
    const skull = this.mesh("stalker-head", this.hard, (k) => k.profile([[-0.36, -0.02], [-0.2, 0.15], [0.12, 0.17], [0.2, 0], [0.06, -0.14], [-0.22, -0.1]], 0.3, PAL.bone, [0, 0, 0], [0, Math.PI / 2, 0], 0.03).box(0.36, 0.05, 0.18, D, [0, 0.02, 0.02]).box(0.04, 0.16, 0.34, D, [0.12, -0.12, -0.16], [0.4, 0, 0]).box(0.04, 0.16, 0.34, D, [-0.12, -0.12, -0.16], [0.4, 0, 0]));
    head.add(skull);
    const eye = this.mesh("stalker-eye", this.glow.calm, (k) => k.box(0.26, 0.035, 0.05, 0xffffff, [0, 0.055, -0.29]).box(0.03, 0.03, 0.8, 0xffffff, [0.24, 0.16, 0.86]).box(0.03, 0.03, 0.8, 0xffffff, [-0.24, 0.16, 0.86]), false);
    head.add(eye);
    const joints: Rig["joints"] = { body, head };
    const skin = [hull, skull];
    [[-1, -0.48], [1, -0.48], [-1, 0.5], [1, 0.5]].forEach(([s, z], i) => {
      const hip = this.joint(body, s! * 0.38, 0, z!);
      const up = this.mesh("stalker-upper", this.hard, (k) => k.box(0.13, 0.56, 0.2, PAL.bone, [0, -0.26, 0], undefined, 0.04).cyl(0.08, 0.08, 0.18, S, [0, -0.55, 0], [0, 0, Math.PI / 2]));
      hip.add(up);
      const knee = this.joint(hip, 0, -0.55, 0);
      const low = this.mesh("stalker-lower", this.hard, (k) => k.box(0.09, 0.56, 0.12, D, [0, -0.27, 0], undefined, 0.03).box(0.11, 0.08, 0.2, S, [0, -0.55, -0.03], undefined, 0.03));
      knee.add(low);
      joints[`hip${i}`] = hip;
      joints[`knee${i}`] = knee;
      skin.push(up, low);
    });
    return { root, joints, skin, eyes: [eye] };
  }

  // ---- People ------------------------------------------------------------

  human(id: string, suit: number, armor: number, accent: THREE.Material, look: { hood?: boolean; pack?: boolean; coat?: boolean; bare?: number; armed?: boolean } = {}): Rig {
    const root = new THREE.Group();
    const hips = this.joint(root, 0, 0.94, 0);
    const dark = 0x25282a;
    const pelvis = this.mesh(`h-pelvis-${id}`, this.cloth, (k) => k.box(0.32, 0.2, 0.21, suit, [0, 0, 0], undefined, 0.06).box(0.35, 0.06, 0.24, dark, [0, 0.09, 0], undefined, 0.02).box(0.09, 0.12, 0.08, dark, [0.19, 0, 0.02], undefined, 0.02).box(0.08, 0.13, 0.09, dark, [-0.19, 0.01, -0.03], undefined, 0.02));
    hips.add(pelvis);
    const torso = this.joint(hips, 0, 0.1, 0);
    const chest = this.mesh(`h-chest-${id}`, this.cloth, (k) => {
      k.capsule(0.155, 0.2, suit, [0, 0.24, 0.01]).box(0.38, 0.34, 0.22, suit, [0, 0.3, 0.01], undefined, 0.09);
      k.box(0.34, 0.3, 0.09, armor, [0, 0.32, -0.12], [-0.06, 0, 0], 0.035).box(0.28, 0.1, 0.07, armor, [0, 0.13, -0.12], undefined, 0.025).box(0.34, 0.34, 0.08, armor, [0, 0.31, 0.13], undefined, 0.03);
      for (let i = -1; i <= 1; i++) k.box(0.075, 0.11, 0.05, dark, [i * 0.095, 0.2, -0.18], undefined, 0.015);
      if (look.pack) k.box(0.3, 0.4, 0.17, PAL.olive, [0, 0.31, 0.25], undefined, 0.05).cyl(0.06, 0.06, 0.34, PAL.rust, [0, 0.55, 0.25], [0, 0, Math.PI / 2]);
      if (look.coat) k.cyl(0.2, 0.29, 0.62, suit, [0, -0.14, 0.02], undefined, 12);
      k.cyl(0.065, 0.075, 0.1, suit, [0, 0.52, 0]);
    });
    torso.add(chest);
    const mark = this.mesh("h-mark", accent, (k) => k.box(0.1, 0.022, 0.012, 0xffffff, [0.08, 0.41, -0.166]).box(0.16, 0.03, 0.012, 0xffffff, [0, 0.42, 0.175]), false);
    torso.add(mark);
    const head = this.joint(torso, 0, 0.6, -0.01);
    const bare = look.bare;
    const skull = this.mesh(`h-head-${id}`, this.cloth, (k) => {
      if (bare !== undefined) {
        k.ball(0.105, bare, [0, 0.1, 0], [0.92, 1.18, 1.05]).box(0.03, 0.05, 0.04, bare, [0, 0.085, -0.11], undefined, 0.012).ball(0.112, dark, [0, 0.135, 0.022], [0.96, 1.02, 1.02]);
        k.box(0.19, 0.04, 0.05, dark, [0, 0.115, -0.092], undefined, 0.015).torus(0.09, 0.03, suit, [0, -0.03, 0], [Math.PI / 2, 0, 0]);
      } else {
        k.ball(0.135, armor, [0, 0.11, 0.01], [0.95, 1.08, 1.08]).box(0.22, 0.08, 0.16, armor, [0, 0.01, -0.05], undefined, 0.03).box(0.06, 0.09, 0.1, dark, [0.13, 0.09, 0.01], undefined, 0.02).box(0.06, 0.09, 0.1, dark, [-0.13, 0.09, 0.01], undefined, 0.02);
      }
      if (look.hood) k.torus(0.13, 0.045, suit, [0, 0.1, 0.015], [0.18, 0, 0]).ball(0.16, suit, [0, 0.12, 0.05], [0.95, 1.05, 0.9]);
    });
    head.add(skull);
    if (bare === undefined) head.add(this.mesh("h-visor", this.glass, (k) => k.ball(0.125, 0xffffff, [0, 0.115, -0.035], [0.88, 0.55, 1])));
    const skin = [pelvis, chest, skull];
    const joints: Rig["joints"] = { hips, torso, head };
    for (const [n, s] of [["L", -1], ["R", 1]] as const) {
      const sh = this.joint(torso, s * 0.235, 0.44, 0);
      const upper = this.mesh(`h-arm-${id}`, this.cloth, (k) => k.capsule(0.058, 0.2, suit, [0, -0.13, 0]).box(0.13, 0.15, 0.15, armor, [0, -0.03, 0], undefined, 0.045));
      const elbow = this.joint(sh, 0, -0.28, 0);
      const fore = this.mesh(`h-fore-${id}`, this.cloth, (k) => k.capsule(0.048, 0.18, suit, [0, -0.12, 0]).box(0.095, 0.15, 0.1, armor, [0, -0.13, 0], undefined, 0.03).ball(0.052, dark, [0, -0.28, 0], [0.9, 1.2, 1]));
      sh.add(upper);
      elbow.add(fore);
      const hip = this.joint(hips, s * 0.095, -0.05, 0);
      const thigh = this.mesh(`h-thigh-${id}`, this.cloth, (k) => k.capsule(0.082, 0.28, suit, [0, -0.2, 0]).box(0.13, 0.2, 0.08, armor, [0, -0.16, -0.055], undefined, 0.03));
      const knee = this.joint(hip, 0, -0.43, 0);
      const shin = this.mesh(`h-shin-${id}`, this.cloth, (k) => k.capsule(0.06, 0.26, suit, [0, -0.2, 0.01]).box(0.11, 0.12, 0.07, armor, [0, -0.02, -0.06], undefined, 0.025).box(0.11, 0.17, 0.13, dark, [0, -0.33, 0], undefined, 0.03).box(0.115, 0.09, 0.27, dark, [0, -0.415, -0.05], undefined, 0.03));
      hip.add(thigh);
      knee.add(shin);
      Object.assign(joints, { [`arm${n}`]: sh, [`elbow${n}`]: elbow, [`hip${n}`]: hip, [`knee${n}`]: knee });
      skin.push(upper, fore, thigh, shin);
    }
    if (look.armed) {
      const g = this.joint(torso, 0.1, 0.3, -0.3);
      g.add(this.mesh("h-rifle", this.hard, (k) => k.box(0.05, 0.1, 0.5, D, [0, 0, 0], undefined, 0.015).box(0.055, 0.04, 0.28, S, [0, 0.06, -0.06], undefined, 0.01).cyl(0.014, 0.014, 0.34, D, [0, 0.015, -0.4], [Math.PI / 2, 0, 0]).box(0.04, 0.16, 0.07, G, [0, -0.11, -0.05], [0.2, 0, 0], 0.01).box(0.045, 0.1, 0.2, G, [0, -0.02, 0.3], undefined, 0.015)));
      joints.gun = g;
    }
    return { root, joints, skin, eyes: [] };
  }

  // ---- Vehicles ----------------------------------------------------------

  vehicle(kind: VehicleKind): Rig {
    return kind === "rover" ? this.rover() : this.skiff();
  }

  private rover(): Rig {
    const root = new THREE.Group();
    const body = this.joint(root, 0, 0, 0);
    const paint = 0x7a7f63;
    const hull = this.mesh("rover-hull", this.hard, (k) => {
      const turn: [number, number, number] = [0, Math.PI / 2, 0];
      k.profile([[-2.05, 0.62], [-2.0, 0.92], [-0.95, 1.08], [-0.75, 0.98], [0.9, 0.98], [1.05, 1.2], [1.95, 1.16], [2.05, 0.68], [1.6, 0.5], [-1.6, 0.48]], 1.36, paint, [0, 0, 0], turn, 0.05);
      k.box(1.2, 0.2, 3.7, D, [0, 0.46, 0], undefined, 0.05).box(1.5, 0.22, 0.2, D, [0, 0.6, -2.1], undefined, 0.05).box(1.5, 0.22, 0.2, D, [0, 0.66, 2.1], undefined, 0.05);
      k.box(0.9, 0.05, 0.7, PAL.bone, [0, 1.09, -1.45], [-0.12, 0, 0], 0.02).box(0.5, 0.08, 0.5, D, [0, 1.1, -1.4], [-0.12, 0, 0], 0.02);
      for (const s of [-1, 1]) {
        k.box(0.5, 0.09, 1.16, paint, [s * 0.98, 1.09, -1.28], undefined, 0.04).box(0.5, 0.09, 1.16, paint, [s * 0.98, 1.12, 1.3], undefined, 0.04);
        k.box(0.5, 0.26, 0.08, paint, [s * 0.98, 0.98, -1.84], [-0.4, 0, 0], 0.03).box(0.5, 0.26, 0.08, paint, [s * 0.98, 1.02, 1.86], [0.4, 0, 0], 0.03);
        k.box(0.24, 0.1, 1.5, D, [s * 0.86, 0.5, 0], undefined, 0.03).box(0.06, 0.4, 1.2, PAL.bone, [s * 0.71, 0.86, 0.06], undefined, 0.02);
        // Roll cage
        const bar = (x: number, y: number, z: number, len: number, rx: number, rz = 0) => k.cyl(0.042, 0.042, len, D, [x, y, z], [rx, 0, rz], 8);
        bar(s * 0.66, 1.42, -0.72, 1.04, 0.42);
        bar(s * 0.66, 1.5, 0.92, 1.02, -0.12);
        bar(s * 0.66, 1.9, 0.14, 1.5, Math.PI / 2);
        bar(s * 0.66, 1.44, 1.3, 1.0, -0.86);
        k.box(0.42, 0.14, 0.5, D, [s * 0.34, 0.92, 0.12], undefined, 0.05).box(0.42, 0.62, 0.13, D, [s * 0.34, 1.24, 0.44], [0.18, 0, 0], 0.05);
        k.box(0.34, 0.28, 0.46, PAL.olive, [s * 0.38, 1.34, 1.55], undefined, 0.05);
        k.cyl(0.16, 0.16, 0.08, S, [s * 0.52, 0.88, -2.03], [Math.PI / 2, 0, 0]);
      }
      for (const z of [-0.6, 0.86]) k.cyl(0.042, 0.042, 1.36, D, [0, 1.9, z], [0, 0, Math.PI / 2], 8);
      k.box(1.1, 0.04, 0.8, G, [0, 1.93, 0.3], undefined, 0.01).box(1.2, 0.2, 0.3, D, [0, 1.06, -0.66], [0.3, 0, 0], 0.05);
      k.cyl(0.012, 0.012, 1.3, D, [0.6, 2.5, 0.9], [0.06, 0, 0], 6);
    });
    body.add(hull);
    body.add(this.mesh("rover-screen", this.pane, (k) => k.box(1.18, 0.03, 0.72, 0xffffff, [0, 1.46, -0.8], [0.42 + Math.PI / 2, 0, 0], 0.01), false));
    const wheelRing = this.joint(body, -0.34, 1.16, -0.42);
    wheelRing.add(this.mesh("rover-steer", this.hard, (k) => k.torus(0.17, 0.02, D, [0, 0, 0], [-0.5, 0, 0]).box(0.3, 0.02, 0.03, S, [0, 0, 0], [-0.5, 0, 0]), false));
    const lamps = this.mesh("rover-lamps", this.glow.off, (k) => k.cyl(0.12, 0.12, 0.03, 0xffffff, [0.52, 0.88, -2.08], [Math.PI / 2, 0, 0]).cyl(0.12, 0.12, 0.03, 0xffffff, [-0.52, 0.88, -2.08], [Math.PI / 2, 0, 0]).box(0.9, 0.06, 0.04, 0xffffff, [0, 1.96, -0.66]), false);
    const tail = this.mesh("rover-tail", this.glow.tail, (k) => k.box(0.24, 0.06, 0.03, 0xffffff, [0.5, 0.9, 2.07]).box(0.24, 0.06, 0.03, 0xffffff, [-0.5, 0.9, 2.07]), false);
    body.add(lamps, tail);
    const turret = this.joint(body, 0, 2.02, 0.3);
    turret.add(this.mesh("rover-ring", this.hard, (k) => k.cyl(0.24, 0.3, 0.12, S, [0, 0, 0], undefined, 18).box(0.1, 0.34, 0.16, G, [0.17, 0.2, 0]).box(0.1, 0.34, 0.16, G, [-0.17, 0.2, 0])));
    const gun = this.joint(turret, 0, 0.3, 0);
    gun.add(this.mesh("rover-gun", this.hard, (k) => {
      k.box(0.2, 0.2, 0.7, D, [0, 0, 0.06], undefined, 0.03).box(0.26, 0.24, 0.3, paint, [0.2, -0.02, 0.1], undefined, 0.03).box(0.5, 0.4, 0.04, paint, [0, 0.03, -0.28], [-0.12, 0, 0], 0.015);
      for (const x of [-0.055, 0.055]) k.cyl(0.03, 0.034, 1.0, G, [x, 0, -0.72], [Math.PI / 2, 0, 0]).cyl(0.045, 0.045, 0.14, D, [x, 0, -1.18], [Math.PI / 2, 0, 0]);
    }));
    const joints: Rig["joints"] = { body, turret, gun, lamps, tail, steer: wheelRing };
    const skin = [hull];
    [[-0.98, -1.28], [0.98, -1.28], [-0.98, 1.3], [0.98, 1.3]].forEach(([x, z], i) => {
      const steer = this.joint(root, x!, 0.48, z!);
      const w = this.mesh("rover-wheel", this.hard, (k) => {
        k.add(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 26), 0x17181a, [0, 0, 0], [0, 0, Math.PI / 2]).cyl(0.27, 0.27, 0.385, S, [0, 0, 0], [0, 0, Math.PI / 2], 16).cyl(0.09, 0.09, 0.42, paint, [0, 0, 0], [0, 0, Math.PI / 2], 8);
        for (let t = 0; t < 18; t++) {
          const a = (t / 18) * Math.PI * 2;
          k.box(0.17, 0.05, 0.1, 0x101112, [t % 2 ? 0.095 : -0.095, Math.cos(a) * 0.485, Math.sin(a) * 0.485], [a, 0, 0], 0.01);
        }
        for (let t = 0; t < 6; t++) {
          const a = (t / 6) * Math.PI * 2;
          k.box(0.4, 0.05, 0.08, D, [0, Math.cos(a) * 0.17, Math.sin(a) * 0.17], [a, 0, 0], 0.01);
        }
      });
      steer.add(w);
      joints[`wheel${i}`] = steer;
      joints[`spin${i}`] = w;
    });
    return { root, joints, skin, eyes: [] };
  }

  private skiff(): Rig {
    const root = new THREE.Group();
    const body = this.joint(root, 0, 0, 0);
    const hull = this.mesh("skiff-hull", this.hard, (k) => {
      const turn: [number, number, number] = [0, Math.PI / 2, 0];
      k.profile([[-2.3, 0.02], [-1.6, 0.26], [-0.5, 0.4], [1.2, 0.42], [1.7, 0.3], [1.8, 0.02], [1.2, -0.16], [-1.4, -0.16]], 0.86, PAL.bone, [0, 0, 0], turn, 0.06);
      k.box(0.5, 0.1, 1.5, D, [0, 0.42, 0.2], undefined, 0.04).box(0.44, 0.16, 0.8, 0x2b2420, [0, 0.52, 0.4], undefined, 0.06).box(0.4, 0.3, 0.12, 0x2b2420, [0, 0.66, 0.84], [0.25, 0, 0], 0.05);
      k.box(0.7, 0.04, 0.9, PAL.humanDeep, [0, 0.35, -1.1], [-0.13, 0, 0], 0.01);
      k.profile([[-0.5, 0], [0.5, 0], [0.55, 0.6], [0.2, 0.62]], 0.05, PAL.humanDeep, [0, 0.4, 1.35], turn, 0.01);
      for (const s of [-1, 1]) {
        k.profile([[-1.1, 0], [-0.7, 0.16], [0.8, 0.16], [1.25, 0], [0.9, -0.16], [-0.7, -0.14]], 0.42, PAL.bone, [s * 0.98, 0.04, 0.25], turn, 0.05);
        k.box(0.5, 0.07, 0.36, D, [s * 0.6, 0.08, -0.3], [0, s * 0.2, 0], 0.02).box(0.5, 0.07, 0.36, D, [s * 0.6, 0.08, 0.8], [0, -s * 0.1, 0], 0.02);
        k.cyl(0.19, 0.14, 0.5, G, [s * 0.98, 0.04, 1.52], [Math.PI / 2, 0, 0], 18).torus(0.18, 0.03, S, [s * 0.98, 0.04, 1.76]);
        k.box(0.2, 0.05, 0.9, PAL.humanDeep, [s * 0.98, 0.21, 0.2], undefined, 0.015).box(0.1, 0.08, 0.5, D, [s * 0.36, 0.2, 0.3], undefined, 0.02);
        k.cyl(0.028, 0.028, 0.5, D, [s * 0.2, 0.66, -0.36], [0.5, 0, s * -0.3], 8).cyl(0.032, 0.032, 0.18, 0x17181a, [s * 0.32, 0.84, -0.26], [0, 0, Math.PI / 2], 8);
      }
      k.box(0.22, 0.22, 0.4, G, [0, -0.12, -1.55], undefined, 0.05).cyl(0.03, 0.03, 0.5, D, [0, -0.14, -1.95], [Math.PI / 2, 0, 0]);
    });
    body.add(hull);
    body.add(this.mesh("skiff-screen", this.pane, (k) => k.box(0.56, 0.02, 0.44, 0xffffff, [0, 0.72, -0.62], [0.8, 0, 0], 0.01), false));
    const pads = this.mesh("skiff-pads", this.glow.human, (k) => {
      for (const s of [-1, 1]) k.box(0.24, 0.02, 1.4, 0xffffff, [s * 0.98, -0.14, 0.2]).cyl(0.13, 0.13, 0.02, 0xffffff, [s * 0.98, 0.04, 1.77], [Math.PI / 2, 0, 0]);
      k.box(0.5, 0.02, 1.8, 0xffffff, [0, -0.17, 0]);
    }, false);
    const lamps = this.mesh("skiff-lamps", this.glow.off, (k) => k.box(0.3, 0.04, 0.05, 0xffffff, [0.28, 0.1, -2.02], [0, 0.3, 0]).box(0.3, 0.04, 0.05, 0xffffff, [-0.28, 0.1, -2.02], [0, -0.3, 0]), false);
    const tail = this.mesh("skiff-tail", this.glow.tail, (k) => k.box(0.5, 0.03, 0.03, 0xffffff, [0, 0.3, 1.74]), false);
    body.add(pads, lamps, tail);
    const turret = this.joint(body, 0, -0.14, -1.7);
    const gun = this.joint(turret, 0, 0, 0);
    return { root, joints: { body, lamps, tail, turret, gun, pads }, skin: [hull], eyes: [] };
  }

  // ---- First-person weapons ----------------------------------------------

  weapon(id: WeaponId): Rig {
    const root = new THREE.Group();
    const joints: Rig["joints"] = { muzzle: this.joint(root, 0, 0, 0), mag: this.joint(root, 0, 0, 0), slide: this.joint(root, 0, 0, 0), ads: this.joint(root, 0, 0, 0) };
    const turn: [number, number, number] = [0, Math.PI / 2, 0];
    const add = (mat: THREE.Material, key: string, make: (k: Kit) => void, to: THREE.Object3D = root) => {
      const m = this.mesh(`w-${id}-${key}`, mat, make, false);
      to.add(m);
      return m;
    };
    // Profiles are drawn with -x as the muzzle direction, then turned to face -z.
    if (id === "rifle") {
      add(this.gun, "body", (k) => {
        k.profile([[-0.3, -0.012], [-0.3, 0.036], [-0.22, 0.052], [0.1, 0.052], [0.14, 0.03], [0.3, 0.024], [0.31, -0.07], [0.27, -0.075], [0.16, -0.02], [0.1, -0.028], [0.075, -0.135], [0.03, -0.135], [0.03, -0.034], [-0.03, -0.036], [-0.05, -0.048], [-0.12, -0.044]], 0.046, PAL.graphite, [0, 0, 0], turn, 0.006);
        k.box(0.054, 0.05, 0.2, PAL.bone, [0, 0.022, -0.16], undefined, 0.008).box(0.056, 0.022, 0.12, PAL.bone, [0, 0.03, 0.05], undefined, 0.006).box(0.05, 0.06, 0.09, PAL.bone, [0, -0.025, 0.25], undefined, 0.012);
        k.cyl(0.0105, 0.0105, 0.2, S, [0, 0.014, -0.39], [Math.PI / 2, 0, 0]).cyl(0.018, 0.018, 0.075, D, [0, 0.014, -0.47], [Math.PI / 2, 0, 0], 12);
        for (let i = 0; i < 5; i++) k.box(0.06, 0.006, 0.014, D, [0, 0.024, -0.235 + i * 0.03], undefined, 0.002);
        k.box(0.022, 0.012, 0.3, G, [0, 0.06, -0.1], undefined, 0.003);
        for (let i = 0; i < 12; i++) k.box(0.026, 0.006, 0.01, D, [0, 0.068, -0.235 + i * 0.024], undefined, 0.001);
        k.box(0.036, 0.03, 0.055, D, [0, 0.086, 0.0], undefined, 0.006).torus(0.02, 0.0045, D, [0, 0.116, -0.012]).torus(0.02, 0.0045, D, [0, 0.116, 0.022]);
        for (const s of [-1, 1]) k.cyl(0.004, 0.004, 0.008, S, [s * 0.026, -0.005, 0.08], [0, 0, Math.PI / 2], 6).cyl(0.004, 0.004, 0.008, S, [s * 0.026, 0.0, -0.05], [0, 0, Math.PI / 2], 6).box(0.004, 0.012, 0.06, PAL.humanDeep, [s * 0.028, 0.03, -0.08], undefined, 0.001);
      });
      add(this.gun, "mag", (k) => k.box(0.03, 0.12, 0.056, PAL.steel, [0, -0.1, -0.035], [0.12, 0, 0], 0.006).box(0.034, 0.014, 0.06, D, [0, -0.162, -0.028], [0.12, 0, 0], 0.004), joints.mag);
      add(this.gun, "slide", (k) => k.box(0.012, 0.012, 0.05, S, [0.032, 0.036, 0.05], undefined, 0.003), joints.slide);
      add(this.glow.human, "lit", (k) => k.box(0.002, 0.004, 0.11, 0xffffff, [0.0285, 0.012, -0.15]).box(0.002, 0.004, 0.11, 0xffffff, [-0.0285, 0.012, -0.15]).box(0.003, 0.003, 0.002, 0xffffff, [0, 0.116, -0.012]));
      joints.muzzle!.position.set(0, 0.014, -0.52);
      joints.ads!.position.set(0, 0.116, 0.16);
    } else if (id === "scatter") {
      add(this.gun, "body", (k) => {
        k.profile([[-0.2, -0.03], [-0.2, 0.05], [0.12, 0.054], [0.16, 0.03], [0.34, 0.0], [0.34, -0.1], [0.3, -0.1], [0.15, -0.03], [0.1, -0.03], [0.07, -0.13], [0.025, -0.13], [0.03, -0.036]], 0.056, 0x3a2f28, [0, 0, 0], turn, 0.007);
        k.box(0.064, 0.05, 0.24, G, [0, 0.022, -0.06], undefined, 0.01);
        k.cyl(0.017, 0.017, 0.42, D, [0.0165, 0.034, -0.36], [Math.PI / 2, 0, 0], 12).cyl(0.017, 0.017, 0.42, D, [-0.0165, 0.034, -0.36], [Math.PI / 2, 0, 0], 12).box(0.076, 0.044, 0.03, S, [0, 0.034, -0.53], undefined, 0.006).box(0.072, 0.012, 0.3, S, [0, 0.058, -0.33], undefined, 0.003);
        for (let i = 0; i < 7; i++) k.box(0.07, 0.016, 0.01, D, [0, 0.058, -0.22 - i * 0.035], undefined, 0.002);
        k.box(0.008, 0.016, 0.01, PAL.ember, [0, 0.074, -0.51]).box(0.024, 0.016, 0.012, D, [0, 0.066, 0.06], undefined, 0.002);
        for (let i = 0; i < 4; i++) k.cyl(0.0105, 0.0105, 0.05, 0x9c4a2a, [0.041, 0.02 - i * 0.0, -0.02 + i * 0.026], [0, 0, 0], 10);
      });
      add(this.gun, "slide", (k) => {
        k.box(0.066, 0.05, 0.15, 0x3a2f28, [0, -0.012, -0.32], undefined, 0.014);
        for (let i = 0; i < 6; i++) k.box(0.07, 0.04, 0.006, D, [0, -0.012, -0.265 - i * 0.022], undefined, 0.002);
      }, joints.slide);
      add(this.glow.loot, "lit", (k) => k.box(0.002, 0.02, 0.004, 0xffffff, [-0.033, 0.024, 0.03]).box(0.002, 0.02, 0.004, 0xffffff, [-0.033, 0.024, 0.02]).box(0.002, 0.02, 0.004, 0xffffff, [-0.033, 0.024, 0.01]));
      joints.muzzle!.position.set(0, 0.034, -0.57);
      joints.ads!.position.set(0, 0.092, 0.2);
    } else if (id === "rail") {
      add(this.gun, "body", (k) => {
        k.profile([[-0.24, -0.02], [-0.24, 0.05], [0.18, 0.056], [0.36, 0.03], [0.36, -0.08], [0.32, -0.08], [0.18, -0.02], [0.12, -0.03], [0.09, -0.14], [0.045, -0.14], [0.045, -0.036], [-0.1, -0.05]], 0.05, 0x384047, [0, 0, 0], turn, 0.007);
        for (const y of [0.044, -0.006]) k.box(0.03, 0.016, 0.62, PAL.bone, [0, y, -0.5], undefined, 0.004).box(0.02, 0.008, 0.6, D, [0, y + (y > 0 ? -0.012 : 0.012), -0.5], undefined, 0.002);
        for (let i = 0; i < 6; i++) k.box(0.052, 0.076, 0.022, G, [0, 0.019, -0.26 - i * 0.095], undefined, 0.006).torus(0.034, 0.005, PAL.rust, [0, 0.019, -0.305 - i * 0.095], undefined, 14);
        k.cyl(0.021, 0.021, 0.2, D, [0, 0.1, 0.02], [Math.PI / 2, 0, 0], 16).cyl(0.028, 0.022, 0.05, D, [0, 0.1, -0.09], [Math.PI / 2, 0, 0], 16).cyl(0.025, 0.021, 0.04, D, [0, 0.1, 0.13], [Math.PI / 2, 0, 0], 16).box(0.02, 0.04, 0.03, G, [0, 0.07, 0.06], undefined, 0.004).box(0.02, 0.04, 0.03, G, [0, 0.07, -0.03], undefined, 0.004);
      });
      add(this.gun, "mag", (k) => k.cyl(0.026, 0.026, 0.09, PAL.steel, [0, -0.062, -0.12], [Math.PI / 2, 0, 0], 14), joints.mag);
      add(this.glow.human, "lit", (k) => k.box(0.012, 0.014, 0.56, 0xffffff, [0, 0.019, -0.5]).box(0.002, 0.012, 0.1, 0xffffff, [-0.028, 0.03, 0.02]));
      add(this.glass, "lens", (k) => k.cyl(0.019, 0.019, 0.004, 0xffffff, [0, 0.1, 0.151], [Math.PI / 2, 0, 0], 16));
      joints.muzzle!.position.set(0, 0.019, -0.84);
      joints.ads!.position.set(0, 0.1, 0.24);
    } else {
      add(this.gun, "body", (k) => {
        k.profile([[-0.16, -0.05], [-0.18, 0.05], [0.14, 0.06], [0.3, 0.02], [0.3, -0.08], [0.26, -0.08], [0.15, -0.02], [0.1, -0.03], [0.075, -0.135], [0.03, -0.135], [0.03, -0.05]], 0.06, PAL.olive, [0, 0, 0], turn, 0.008);
        k.cyl(0.046, 0.05, 0.3, D, [0, 0.02, -0.33], [Math.PI / 2, 0, 0], 20).cyl(0.054, 0.054, 0.05, S, [0, 0.02, -0.47], [Math.PI / 2, 0, 0], 20).cyl(0.056, 0.056, 0.03, PAL.olive, [0, 0.02, -0.24], [Math.PI / 2, 0, 0], 20).cyl(0.036, 0.036, 0.012, 0x050505, [0, 0.02, -0.497], [Math.PI / 2, 0, 0], 18);
        k.box(0.03, 0.05, 0.09, D, [-0.05, 0.06, -0.06], undefined, 0.006).box(0.012, 0.03, 0.01, D, [0, 0.085, -0.44]).box(0.05, 0.02, 0.1, G, [0, -0.045, -0.33], undefined, 0.006).cyl(0.017, 0.019, 0.1, D, [0, -0.09, -0.34], undefined, 12);
      });
      add(this.gun, "mag", (k) => {
        k.cyl(0.066, 0.066, 0.1, G, [0, -0.02, -0.08], [Math.PI / 2, 0, 0], 20);
        for (let i = 0; i < 6; i++) k.cyl(0.017, 0.017, 0.108, PAL.steel, [Math.cos(i * 1.047) * 0.045, -0.02 + Math.sin(i * 1.047) * 0.045, -0.08], [Math.PI / 2, 0, 0], 10);
      }, joints.mag);
      add(this.glow.loot, "lit", (k) => {
        for (let i = 0; i < 6; i++) k.cyl(0.006, 0.006, 0.112, 0xffffff, [Math.cos(i * 1.047) * 0.045, -0.02 + Math.sin(i * 1.047) * 0.045, -0.08], [Math.PI / 2, 0, 0], 8);
      }, joints.mag);
      joints.muzzle!.position.set(0, 0.02, -0.52);
      joints.ads!.position.set(0, 0.105, 0.2);
    }
    // Gloved hands and forearms. The left hand rides on its own joint for reloads.
    const support: [number, number, number] = id === "scatter" ? [0, -0.035, -0.32] : id === "rail" ? [0, -0.05, -0.2] : id === "arc" ? [0, -0.09, -0.34] : [0, -0.035, -0.2];
    const glove = 0x1d1f20;
    const suit = 0x4b5046;
    const hand = (k: Kit, side: 1 | -1) => {
      k.box(0.062, 0.036, 0.09, glove, [0, 0, 0], undefined, 0.016);
      for (let i = 0; i < 4; i++) k.capsule(0.0095, 0.036, glove, [side * -0.032, 0.022, -0.034 + i * 0.022], [0, 0, side * 0.5]).box(0.014, 0.012, 0.016, PAL.olive, [side * -0.022, -0.012, -0.034 + i * 0.022], undefined, 0.004);
      k.capsule(0.011, 0.034, glove, [side * 0.034, 0.018, -0.022], [0.7, 0, side * -0.3]);
      k.cyl(0.036, 0.034, 0.05, PAL.olive, [side * 0.012, -0.022, 0.07], [Math.PI / 2 - 0.45, side * 0.2, 0], 14);
      k.cyl(0.037, 0.056, 0.32, suit, [side * 0.052, -0.098, 0.238], [Math.PI / 2 - 0.45, 0, side * 0.24], 14);
      k.box(0.062, 0.03, 0.13, PAL.humanDeep, [side * 0.04, -0.048, 0.19], [-0.45, side * 0.24, 0], 0.01);
    };
    const left = this.joint(root, support[0], support[1], support[2]);
    left.add(this.mesh("glove-l", this.cloth, (k) => hand(k, -1), false));
    joints.left = left;
    const grip = this.joint(root, 0, -0.088, id === "rail" ? 0.075 : 0.058);
    const right = this.mesh("glove-r", this.cloth, (k) => {
      for (let i = 0; i < 4; i++) k.capsule(0.0098, 0.042, glove, [-0.006, 0.034 - i * 0.021, -0.03], [0, 0, Math.PI / 2]);
      k.box(0.034, 0.086, 0.052, glove, [0.026, 0.0, 0.012], undefined, 0.014).capsule(0.011, 0.034, glove, [-0.024, 0.045, 0.0], [1.2, 0, 0.2]);
      k.cyl(0.034, 0.036, 0.05, PAL.olive, [0.034, -0.03, 0.066], [Math.PI / 2 - 0.35, 0, 0], 14).cyl(0.037, 0.058, 0.32, suit, [0.07, -0.09, 0.238], [Math.PI / 2 - 0.4, 0, 0.22], 14).box(0.06, 0.028, 0.12, PAL.humanDeep, [0.06, -0.05, 0.2], [-0.4, 0.22, 0], 0.01);
    }, false);
    grip.add(right);
    return { root, joints, skin: [], eyes: [] };
  }

  // ---- Props -------------------------------------------------------------

  relay(): Rig {
    const root = new THREE.Group();
    const base = this.mesh("relay-base", this.hard, (k) => {
      k.cyl(1.5, 1.8, 0.5, D, [0, 0.25, 0], undefined, 8).cyl(1.05, 1.2, 0.5, G, [0, 0.7, 0], undefined, 8);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        k.box(0.34, 6.4, 0.5, PAL.bone, [c * 0.86, 3.6, s * 0.86], [0, -a, 0.07], 0.06).box(0.5, 1.6, 0.7, D, [c * 1.15, 1.2, s * 1.15], [0, -a, 0.2], 0.06).box(0.2, 2.4, 0.3, G, [c * 0.62, 7.4, s * 0.62], [0, -a, 0.1], 0.04);
      }
      for (const y of [1.6, 3.4, 5.2]) k.torus(0.86, 0.07, S, [0, y, 0], [Math.PI / 2, 0, 0], 32);
      k.cyl(0.05, 0.12, 5, D, [0, 10.4, 0]);
    });
    root.add(base);
    const core = this.mesh("relay-core", this.glow.core, (k) => k.cyl(0.26, 0.26, 5.6, 0xffffff, [0, 3.7, 0], undefined, 16).ball(0.16, 0xffffff, [0, 12.9, 0]).cyl(1.24, 1.24, 0.05, 0xffffff, [0, 0.95, 0], undefined, 8), false);
    root.add(core);
    const joints: Rig["joints"] = { core };
    for (let i = 0; i < 3; i++) {
      const r = this.joint(root, 0, 2.4 + i * 1.9, 0);
      r.add(this.mesh("relay-ring", this.hard, (k) => {
        k.torus(1.65, 0.07, S, [0, 0, 0], [Math.PI / 2, 0, 0], 48);
        for (let j = 0; j < 3; j++) k.box(0.42, 0.34, 0.26, PAL.aegisDeep, [Math.cos(j * 2.094) * 1.65, 0, Math.sin(j * 2.094) * 1.65], [0, -j * 2.094, 0], 0.05);
      }));
      joints[`ring${i}`] = r;
    }
    const panel = this.joint(root, 0, 0, 2.25);
    panel.add(this.mesh("relay-panel", this.hard, (k) => k.box(0.9, 1.1, 0.4, D, [0, 0.55, 0], undefined, 0.05).box(1.0, 0.1, 0.62, PAL.bone, [0, 1.14, 0.06], [0.5, 0, 0], 0.03)));
    panel.add(this.mesh("relay-screen", this.glow.core, (k) => k.box(0.8, 0.02, 0.44, 0xffffff, [0, 1.2, 0.085], [0.5, 0, 0], 0.005), false));
    return { root, joints, skin: [], eyes: [core, panel.children[1] as THREE.Mesh] };
  }

  terminal(): Rig {
    const root = new THREE.Group();
    root.add(this.mesh("terminal", this.hard, (k) => k.box(0.7, 0.1, 0.5, D, [0, 0.05, 0], undefined, 0.03).box(0.3, 0.95, 0.24, G, [0, 0.52, 0.02], undefined, 0.04).box(0.86, 0.6, 0.1, PAL.bone, [0, 1.3, 0], [-0.2, 0, 0], 0.03).box(0.6, 0.05, 0.3, D, [0, 0.98, -0.2], [0.15, 0, 0], 0.02).cyl(0.012, 0.012, 0.6, D, [0.36, 1.8, 0.06])));
    const screen = this.mesh("terminal-screen", this.glow.loot, (k) => {
      for (let i = 0; i < 5; i++) k.box(0.62 - ((i * 37) % 5) * 0.07, 0.03, 0.01, 0xffffff, [-(((i * 37) % 5) * 0.035), 1.45 - i * 0.075, -0.062 + (i - 2) * 0.0152 + 0.002], [-0.2, 0, 0], 0.002);
    }, false);
    root.add(screen);
    return { root, joints: { screen }, skin: [], eyes: [screen] };
  }

  crate(tier: number): Rig {
    const root = new THREE.Group();
    const c = tier === 3 ? 0x8a7437 : tier === 2 ? PAL.humanDeep : 0x5d6350;
    root.add(this.mesh(`crate-${tier}`, this.hard, (k) => {
      k.box(1.1, 0.5, 0.66, c, [0, 0.29, 0], undefined, 0.05).box(1.16, 0.08, 0.72, D, [0, 0.06, 0], undefined, 0.03);
      for (const s of [-1, 1]) k.box(0.1, 0.56, 0.72, D, [s * 0.4, 0.29, 0], undefined, 0.02).box(0.05, 0.08, 0.28, S, [s * 0.58, 0.36, 0], undefined, 0.02);
    }));
    const lid = this.joint(root, 0, 0.54, 0.33);
    lid.add(this.mesh(`crate-lid-${tier}`, this.hard, (k) => k.box(1.12, 0.16, 0.68, c, [0, 0.07, -0.33], undefined, 0.05).box(0.1, 0.18, 0.72, D, [0.4, 0.07, -0.33], undefined, 0.02).box(0.1, 0.18, 0.72, D, [-0.4, 0.07, -0.33], undefined, 0.02)));
    const lamp = this.mesh("crate-lamp", this.glow.loot, (k) => k.box(0.3, 0.035, 0.02, 0xffffff, [0, 0.47, -0.34]).box(0.3, 0.035, 0.02, 0xffffff, [0, 0.47, 0.34]), false);
    root.add(lamp);
    return { root, joints: { lid }, skin: [], eyes: [lamp] };
  }

  canister(): THREE.Group {
    const root = new THREE.Group();
    root.add(this.mesh("canister", this.hard, (k) => k.cyl(0.32, 0.32, 0.94, PAL.rust, [0, 0.52, 0], undefined, 18).torus(0.33, 0.035, D, [0, 0.16, 0], [Math.PI / 2, 0, 0]).torus(0.33, 0.035, D, [0, 0.88, 0], [Math.PI / 2, 0, 0]).cyl(0.12, 0.2, 0.14, S, [0, 1.05, 0]).box(0.24, 0.2, 0.05, PAL.bone, [0, 0.54, -0.31], undefined, 0.01)));
    root.add(this.mesh("canister-lit", this.glow.aegis, (k) => k.torus(0.325, 0.014, 0xffffff, [0, 0.7, 0], [Math.PI / 2, 0, 0]), false));
    return root;
  }

  pickup(kind: string): THREE.Group {
    const root = new THREE.Group();
    const human = kind === "med" || kind === "cell";
    root.add(this.mesh(`pick-${human}`, this.hard, (k) => k.box(0.3, 0.2, 0.2, human ? PAL.bone : D, [0, 0, 0], undefined, 0.04).box(0.33, 0.05, 0.22, G, [0, 0, 0], undefined, 0.02)));
    root.add(this.mesh("pick-lit", human ? this.glow.human : this.glow.loot, (k) => k.box(0.16, 0.05, 0.215, 0xffffff, [0, 0.055, 0]), false));
    return root;
  }

  pylonGeometry(): { body: THREE.BufferGeometry; eye: THREE.BufferGeometry } {
    return {
      body: this.geo("pylon", (k) => {
        k.cyl(0.75, 1.15, 1.2, D, [0, 0.6, 0], undefined, 6);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          k.box(0.3, 16.6, 0.5, i ? G : PAL.bone, [Math.cos(a) * 0.42, 8.6, Math.sin(a) * 0.42], [0, -a, 0.012], 0.05);
        }
        for (let y = 3; y < 16; y += 3.2) k.cyl(0.5, 0.5, 0.2, S, [0, y, 0], undefined, 6);
      }),
      eye: this.geo("pylon-eye", (k) => k.cyl(0.12, 0.12, 15, 0xffffff, [0, 8.6, 0], undefined, 8)),
    };
  }

  dispose(): void {
    for (const g of this.geos.values()) g.dispose();
    for (const m of [this.hard, this.gun, this.cloth, this.glass, this.pane, this.flash, ...Object.values(this.glow)]) m.dispose();
  }
}
