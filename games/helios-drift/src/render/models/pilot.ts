import * as THREE from "three";
import { PAINT, SIGNAL } from "../../content/palette.ts";
import { Kit, octagon } from "../kit.ts";

/** Lengths between joints, in metres. A leg reaches from the hip to the sole. */
export const LIMB = { thigh: 0.44, shin: 0.48, upper: 0.29, fore: 0.27, shoulder: 0.45, neck: 0.55 } as const;

type Part = "hips" | "torso" | "pack" | "head" | "thigh" | "shin" | "upper" | "fore";

const SUIT = PAINT.bone;
const TRIM = PAINT.clay;

/** Each part hangs from the joint it turns about, facing -z. */
const PARTS: Readonly<Record<Part, (k: Kit) => void>> = {
  hips: (k) => {
    k.of("cloth").loft([{ z: -0.13, pts: octagon(-0.15, 0.15, -0.1, 0.1, 0.05) }, { z: 0, pts: octagon(-0.19, 0.19, -0.13, 0.12, 0.05) }, { z: 0.13, pts: octagon(-0.15, 0.15, -0.1, 0.1, 0.05) }], SUIT);
    k.of("dark").box(0.4, 0.06, 0.29, PAINT.slate, [0, 0.1, 0], undefined, 0.02);
    k.of("metal").box(0.09, 0.07, 0.03, PAINT.steel, [0, 0.1, -0.15], undefined, 0.01);
    k.both((s) => k.of("paint").box(0.09, 0.13, 0.13, TRIM, [s * 0.2, 0.05, 0.02], undefined, 0.02));
  },
  torso: (k) => {
    k.of("cloth").cyl(0.17, 0.165, 0.2, SUIT, [0, 0.14, 0], undefined, 14);
    for (const y of [0.09, 0.15, 0.21]) k.of("rubber").torus(0.17, 0.012, PAINT.slate, [0, y, 0], [Math.PI / 2, 0, 0], 18, 6);
    k.of("paint").loft([{ z: -0.17, pts: octagon(-0.15, 0.15, 0.22, 0.44, 0.05) }, { z: -0.1, pts: octagon(-0.21, 0.21, 0.19, 0.5, 0.07) }, { z: 0.12, pts: octagon(-0.21, 0.21, 0.19, 0.51, 0.07) }], SUIT);
    // The chest box, its lamps and the hoses that feed it.
    k.of("dark").box(0.2, 0.13, 0.06, PAINT.graphite, [0, 0.31, -0.18], undefined, 0.02);
    k.of("lit", 3).box(0.05, 0.02, 0.01, SIGNAL.instrument, [-0.05, 0.34, -0.212], undefined, 0).box(0.05, 0.02, 0.01, SIGNAL.resource, [0.03, 0.34, -0.212], undefined, 0);
    k.of("metal").cyl(0.018, 0.018, 0.02, PAINT.steel, [0.06, 0.28, -0.212], [Math.PI / 2, 0, 0], 10);
    k.both((s) => {
      k.of("rubber").pipe([[s * 0.08, 0.27, -0.2], [s * 0.2, 0.22, -0.16], [s * 0.23, 0.26, 0.04], [s * 0.16, 0.3, 0.2]], 0.018, PAINT.slate, 7);
      k.of("paint").box(0.05, 0.32, 0.27, TRIM, [s * 0.15, 0.36, -0.03], undefined, 0.02);
    });
    k.of("metal").torus(0.135, 0.022, PAINT.steel, [0, 0.52, 0], [Math.PI / 2, 0, 0], 24, 8);
  },
  // Life support, with the jets under it.
  pack: (k) => {
    k.of("paint").box(0.36, 0.5, 0.2, PAINT.ash, [0, 0.3, 0.23], undefined, 0.05).box(0.3, 0.16, 0.05, SUIT, [0, 0.42, 0.34], undefined, 0.02);
    k.both((s) => {
      k.of("metal").cyl(0.055, 0.055, 0.4, PAINT.steel, [s * 0.21, 0.31, 0.25], undefined, 12).of("dark").cyl(0.03, 0.055, 0.09, PAINT.graphite, [s * 0.12, 0.02, 0.25], undefined, 12);
      k.of("lit", 5).box(0.03, 0.05, 0.012, SIGNAL.hostile, [s * 0.13, 0.52, 0.335], undefined, 0);
    });
    k.of("lit", 3.4).box(0.2, 0.018, 0.012, SIGNAL.instrument, [0, 0.33, 0.336], undefined, 0);
    k.of("metal").rod([-0.13, 0.5, 0.3], [-0.13, 0.86, 0.33], 0.006, PAINT.steel, 5);
  },
  head: (k) => {
    k.of("gloss").ball(0.17, SUIT, [0, 0.13, 0.015], [1, 1.06, 1.05], 24);
    k.of("dark").ball(0.158, PAINT.graphite, [0, 0.125, -0.028], [0.98, 0.86, 1], 24);
    k.of("crystal").ball(0.156, 0x8a5418, [0, 0.125, -0.038], [0.94, 0.8, 1], 26);
    k.of("paint").box(0.05, 0.03, 0.24, TRIM, [0, 0.306, 0.02], undefined, 0.012);
    k.both((s) => {
      k.of("dark").cyl(0.05, 0.05, 0.05, PAINT.slate, [s * 0.17, 0.13, 0.02], [0, 0, Math.PI / 2], 14);
      k.of("paint").box(0.05, 0.05, 0.1, PAINT.ash, [s * 0.16, 0.23, -0.05], undefined, 0.015).of("lit", 14).cyl(0.018, 0.018, 0.012, 0xfff0d2, [s * 0.16, 0.23, -0.105], [Math.PI / 2, 0, 0], 12);
    });
  },
  thigh: (k) => {
    k.of("cloth").ball(0.1, SUIT, [0, 0, 0], [1, 1, 1.1], 14).cyl(0.1, 0.075, LIMB.thigh - 0.04, SUIT, [0, -LIMB.thigh / 2, 0], undefined, 12);
    k.of("rubber").torus(0.09, 0.011, PAINT.slate, [0, -0.11, 0], [Math.PI / 2, 0, 0], 16, 5);
    k.of("paint").box(0.035, 0.17, 0.12, TRIM, [0.093, -0.23, 0], [0, 0, 0.06], 0.012);
  },
  shin: (k) => {
    k.of("dark").ball(0.078, PAINT.slate, [0, 0, 0], undefined, 12).of("paint").box(0.12, 0.13, 0.05, PAINT.ash, [0, 0, -0.07], undefined, 0.02);
    k.of("cloth").cyl(0.075, 0.07, 0.27, SUIT, [0, -0.17, 0], undefined, 12);
    k.of("paint").cyl(0.082, 0.088, 0.13, PAINT.ash, [0, -0.33, 0], undefined, 12).box(0.13, 0.09, 0.29, PAINT.ash, [0, -0.41, -0.05], undefined, 0.03);
    k.of("rubber").box(0.145, 0.045, 0.32, PAINT.ink, [0, -LIMB.shin + 0.0225, -0.05], undefined, 0.012);
  },
  upper: (k) => {
    k.of("paint").ball(0.095, TRIM, [0, 0.005, 0], [1, 0.95, 1.1], 14).of("cloth").cyl(0.07, 0.058, LIMB.upper - 0.03, SUIT, [0, -LIMB.upper / 2, 0], undefined, 12);
    k.of("lit", 1.6).box(0.006, 0.03, 0.05, SIGNAL.instrument, [0.066, -0.13, 0], undefined, 0);
  },
  fore: (k) => {
    k.of("dark").ball(0.062, PAINT.slate, [0, 0, 0], undefined, 12).of("cloth").cyl(0.06, 0.05, 0.2, SUIT, [0, -0.12, 0], undefined, 12);
    k.of("metal").torus(0.054, 0.012, PAINT.steel, [0, -0.215, 0], [Math.PI / 2, 0, 0], 16, 6);
    k.of("rubber").box(0.075, 0.1, 0.09, PAINT.slate, [0, -LIMB.fore, -0.005], undefined, 0.025).box(0.026, 0.06, 0.03, PAINT.slate, [0, -LIMB.fore + 0.015, -0.055], [0.5, 0, 0], 0.01);
  },
};

export interface PilotRig {
  group: THREE.Group;
  hips: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  /** Comes off to sit down. */
  pack: THREE.Object3D;
  /** Left, then right. */
  legs: { hip: THREE.Object3D; knee: THREE.Object3D }[];
  arms: { shoulder: THREE.Object3D; elbow: THREE.Object3D }[];
  /** Changes with the light the pilot stands in. */
  setMaterial(m: THREE.Material): void;
  dispose(): void;
}

/** The pilot in a suit, feet at the origin, ready to pose. */
export function rigPilot(material: THREE.Material): PilotRig {
  const meshes: THREE.Mesh[] = [];
  const shapes = new Map<Part, THREE.BufferGeometry>();
  const joint = (to: THREE.Object3D, x: number, y: number, part: Part) => {
    let g = shapes.get(part);
    if (!g) {
      const k = new Kit();
      PARTS[part](k);
      shapes.set(part, (g = k.build()));
    }
    const o = new THREE.Object3D();
    o.position.set(x, y, 0);
    o.rotation.order = "YXZ";
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    meshes.push(mesh);
    o.add(mesh);
    to.add(o);
    return o;
  };
  const group = new THREE.Group();
  const hips = joint(group, 0, LIMB.thigh + LIMB.shin, "hips");
  const torso = joint(hips, 0, 0.06, "torso");
  const pack = joint(torso, 0, 0, "pack");
  const head = joint(torso, 0, LIMB.neck, "head");
  const legs = [-1, 1].map((s) => {
    const hip = joint(hips, s * 0.105, 0, "thigh");
    return { hip, knee: joint(hip, 0, -LIMB.thigh, "shin") };
  });
  const arms = [-1, 1].map((s) => {
    const shoulder = joint(torso, s * 0.265, LIMB.shoulder, "upper");
    return { shoulder, elbow: joint(shoulder, 0, -LIMB.upper, "fore") };
  });
  return {
    group,
    hips,
    torso,
    head,
    pack,
    legs,
    arms,
    setMaterial(m) {
      if (meshes[0]!.material !== m) for (const mesh of meshes) mesh.material = m;
    },
    dispose() {
      for (const g of shapes.values()) g.dispose();
    },
  };
}
