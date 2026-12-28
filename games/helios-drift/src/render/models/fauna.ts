import { createContactShadowMesh, SharedContactShadow } from "@demos/render";
import * as THREE from "three";
import type { FaunaDef, FaunaKind } from "../../content/biomes/types.ts";
import { Kit, octagon, type P3 } from "../kit.ts";
import type { Library } from "../materials.ts";
import { crystal, dim } from "./forms.ts";

/** Shared across simultaneous terrestrial fauna rigs; freed when the last rig releases. */
const faunaShadows = new SharedContactShadow(0.42);

/** Segment / ring budgets. Full is for close-up; lite keeps web frames light past ~50 m. */
function seg(lite: boolean, full: number, far: number): number {
  return lite ? far : full;
}

/** Shared geometry blueprint for one biome wildlife species. */
export interface FaunaSpecies {
  kind: FaunaKind;
  /** True when this is the distant low-detail build. */
  lite: boolean;
  body: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  /** Articulated wings (left/right inner & outer panels) for aerial sky-rays. */
  wings?: {
    innerL: THREE.BufferGeometry;
    outerL: THREE.BufferGeometry;
    innerR: THREE.BufferGeometry;
    outerR: THREE.BufferGeometry;
    tail: THREE.BufferGeometry;
    rootX: number;
    outerX: number;
    tailZ: number;
  };
  /** Articulated legs + optional head/tail for surface creatures. */
  legs?: {
    upper: THREE.BufferGeometry;
    lower: THREE.BufferGeometry;
    hips: readonly (readonly [x: number, y: number, z: number, side: 1 | -1, yaw: number])[];
    thigh: number;
  };
  tail?: { geo: THREE.BufferGeometry; pos: P3 };
  head?: { geo: THREE.BufferGeometry; eyes?: THREE.BufferGeometry; pos: P3 };
}

export interface FaunaRig {
  group: THREE.Group;
  kind: FaunaKind;
  wings?: {
    inL: THREE.Object3D;
    outL: THREE.Object3D;
    inR: THREE.Object3D;
    outR: THREE.Object3D;
    tail: THREE.Object3D;
  };
  legs?: { hip: THREE.Object3D; knee: THREE.Object3D; side: 1 | -1; baseYaw: number; phase: number }[];
  tail?: THREE.Object3D;
  head?: THREE.Object3D;
  /** Releases a retained contact-shadow ref when this terrestrial rig goes away. */
  dispose(): void;
}

/** Graceful undulating bioluminescent Sky-Ray / Manta Glider (~3.8m wingspan). */
function skyray(def: FaunaDef, lite: boolean): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.52);
  const body = new Kit();
  const eyes = new Kit();
  const b = (n: number, f: number) => seg(lite, n, f);
  const p = (n: number, f: number) => seg(lite, n, f);

  body.of("chitin").loft(
    [
      { z: -1.18, pts: octagon(-0.08, 0.08, -0.04, 0.07, 0.03) },
      { z: -0.92, pts: octagon(-0.22, 0.22, -0.1, 0.16, 0.07) },
      { z: -0.58, pts: octagon(-0.36, 0.36, -0.15, 0.24, 0.11) },
      { z: -0.12, pts: octagon(-0.46, 0.46, -0.18, 0.29, 0.13) },
      { z: 0.28, pts: octagon(-0.44, 0.44, -0.17, 0.27, 0.12) },
      { z: 0.72, pts: octagon(-0.3, 0.3, -0.12, 0.19, 0.09) },
      { z: 1.05, pts: octagon(-0.16, 0.16, -0.07, 0.12, 0.05) },
      { z: 1.28, pts: octagon(-0.06, 0.06, -0.04, 0.07, 0.025) },
    ],
    color,
  );
  const ridge = lite ? 4 : 8;
  for (let i = 0; i < ridge; i++) {
    const z = -0.62 + i * (1.2 / Math.max(1, ridge - 1));
    const w = 0.17 - Math.abs(i - ridge * 0.4) * 0.018;
    body.of("chitin").box(w, 0.065, 0.16, accent, [0, 0.275 - Math.abs(i - ridge * 0.4) * 0.018, z], [-0.07, 0, 0], 0.02);
    body.of("lit", 3.8).box(w * 0.5, 0.018, 0.09, glow, [0, 0.315 - Math.abs(i - ridge * 0.4) * 0.018, z], undefined, 0);
  }
  if (!lite) {
    for (let i = 0; i < 5; i++) {
      const z = -0.5 + i * 0.28;
      body.of("chitin").box(0.52, 0.012, 0.028, dim(accent, 0.75), [0, 0.2, z], undefined, 0.004);
    }
  }
  body.both((s) => {
    body.of("chitin").slab([[0, 0], [0.17, 0.04], [0.24, 0.48], [0.05, 0.4]], 0.045, accent, [s * 0.18, 0.04, -1.08], [Math.PI / 2, 0, s > 0 ? -0.35 : 0.35], 0.012);
    body.of("lit", 3.4).box(0.028, 0.018, 0.48, glow, [s * 0.25, -0.12, -0.18], [0, s * 0.15, 0], 0);
    if (!lite) body.of("chitin").pipe([[s * 0.12, 0.08, -0.9], [s * 0.2, 0.14, -0.7], [s * 0.16, 0.1, -0.4]], 0.012, dim(accent, 0.85), p(8, 5));
    eyes.of("crystal").ball(0.068, 0x0b1f30, [s * 0.22, 0.12, -0.84], [0.85, 0.72, 1.15], b(22, 12));
    body.of("lit", 2.8).ball(0.018, glow, [s * 0.22, 0.12, -0.9], undefined, b(10, 6));
  });

  const makeWing = (side: 1 | -1) => {
    const inner = new Kit();
    const outer = new Kit();
    const airfoil = (lead: number, trail: number, thick: number, camber: number): [number, number][] => {
      const mid = (lead + trail) * 0.45;
      return [
        [lead, camber * 0.15],
        [lead * 0.65 + mid * 0.35, thick * 0.78 + camber],
        [mid, thick + camber],
        [trail * 0.55 + mid * 0.45, thick * 0.52 + camber * 0.6],
        [trail, 0],
        [trail * 0.55 + mid * 0.45, -thick * 0.24 + camber * 0.25],
        [mid, -thick * 0.42 + camber * 0.15],
        [lead * 0.65 + mid * 0.35, -thick * 0.34 + camber * 0.1],
      ];
    };
    inner.at([0, 0, 0], [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0], () => {
      const rings = lite
        ? [
            { z: 0.0, pts: airfoil(-0.62 * side, 0.68 * side, 0.095, 0.03) },
            { z: 0.5, pts: airfoil(-0.5 * side, 0.55 * side, 0.07, 0.036) },
            { z: 1.02, pts: airfoil(-0.38 * side, 0.42 * side, 0.048, 0.026) },
          ]
        : [
            { z: 0.0, pts: airfoil(-0.62 * side, 0.68 * side, 0.095, 0.03) },
            { z: 0.26, pts: airfoil(-0.58 * side, 0.64 * side, 0.088, 0.038) },
            { z: 0.52, pts: airfoil(-0.52 * side, 0.58 * side, 0.076, 0.04) },
            { z: 0.78, pts: airfoil(-0.44 * side, 0.48 * side, 0.058, 0.032) },
            { z: 1.02, pts: airfoil(-0.38 * side, 0.42 * side, 0.048, 0.026) },
          ];
      inner.of("chitin").loft(rings, color);
    });
    inner.of("chitin").pipe([[0, 0.02, -0.58], [side * 0.52, 0.038, -0.49], [side * 1.0, 0.02, -0.37]], 0.032, accent, p(10, 6));
    const veins = lite ? 2 : 5;
    for (let i = 0; i < veins; i++) {
      const z0 = -0.3 + i * 0.14;
      const z1 = -0.16 + i * 0.12;
      inner.of("lit", 2.2).pipe([[side * 0.08, 0.074, z0], [side * 0.5, 0.074, (z0 + z1) * 0.5], [side * 0.92, 0.048, z1]], 0.01, glow, p(7, 5));
    }
    outer.at([0, 0, 0], [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0], () => {
      const rings = lite
        ? [
            { z: 0.0, pts: airfoil(-0.36 * side, 0.41 * side, 0.046, 0.024) },
            { z: 0.5, pts: airfoil(-0.08 * side, 0.45 * side, 0.028, 0.014) },
            { z: 1.02, pts: airfoil(0.22 * side, 0.44 * side, 0.01, 0.006) },
          ]
        : [
            { z: 0.0, pts: airfoil(-0.36 * side, 0.41 * side, 0.046, 0.024) },
            { z: 0.28, pts: airfoil(-0.22 * side, 0.43 * side, 0.038, 0.02) },
            { z: 0.56, pts: airfoil(-0.06 * side, 0.45 * side, 0.028, 0.014) },
            { z: 0.8, pts: airfoil(0.1 * side, 0.45 * side, 0.018, 0.01) },
            { z: 1.02, pts: airfoil(0.22 * side, 0.44 * side, 0.01, 0.006) },
          ];
      outer.of("chitin").loft(rings, accent);
    });
    outer.of("chitin").pipe([[0, 0.015, -0.34], [side * 0.48, 0.018, -0.12], [side * 0.96, 0.006, 0.22]], 0.02, dark, p(10, 6));
    outer.of("lit", 2.4).pipe([[side * 0.06, 0.042, 0.02], [side * 0.42, 0.034, 0.14], [side * 0.76, 0.02, 0.28]], 0.009, glow, p(7, 5));
    return { inner: inner.build(), outer: outer.build() };
  };
  const left = makeWing(-1);
  const right = makeWing(1);

  const tail = new Kit();
  tail.of("chitin").rod([0, 0.02, 0], [0, 0, 1.4], 0.04, dark, p(12, 7), 0.012);
  tail.both((s) => {
    tail.of("chitin").pipe([[s * 0.04, 0, 0], [s * 0.15, 0.03, 0.55], [s * 0.09, -0.02, 1.28]], 0.016, accent, p(8, 5));
    tail.of("lit", 4.2).ball(0.034, glow, [s * 0.09, -0.02, 1.3], undefined, b(12, 7));
    if (!lite) tail.of("lit", 2.2).ball(0.016, glow, [s * 0.12, 0.02, 0.7], undefined, b(8, 5));
  });

  return {
    kind: "skyray",
    lite,
    body: body.build(),
    eyes: eyes.build(),
    wings: {
      innerL: left.inner,
      outerL: left.outer,
      innerR: right.inner,
      outerR: right.outer,
      tail: tail.build(),
      rootX: 0.36,
      outerX: 1.0,
      tailZ: 1.18,
    },
  };
}

/** Faceted iridescent 6-legged Crystalline Crawler with dorsal prism crystal cluster & glowing ocelli. */
function crawler(def: FaunaDef, lite: boolean): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.55);
  const body = new Kit();
  const eyes = new Kit();
  const b = (n: number, f: number) => seg(lite, n, f);
  const p = (n: number, f: number) => seg(lite, n, f);

  body.of("chitin").loft(
    [
      { z: -0.72, pts: octagon(-0.14, 0.14, 0.36, 0.54, 0.06) },
      { z: -0.48, pts: octagon(-0.28, 0.28, 0.32, 0.62, 0.11) },
      { z: -0.18, pts: octagon(-0.4, 0.4, 0.3, 0.7, 0.14) },
      { z: 0.14, pts: octagon(-0.43, 0.43, 0.31, 0.72, 0.15) },
      { z: 0.46, pts: octagon(-0.36, 0.36, 0.34, 0.66, 0.13) },
      { z: 0.82, pts: octagon(-0.2, 0.2, 0.38, 0.58, 0.08) },
    ],
    color,
  );
  body.of("crystal");
  crystal(body, [0, 0.68, 0.08], [0.18, 0.2, 0.05], 0.12, 0.55, lite ? 5 : 7, accent);
  crystal(body, [-0.17, 0.64, 0.26], [0.34, -0.4, 0.38], 0.085, 0.4, lite ? 4 : 6, accent);
  crystal(body, [0.18, 0.64, 0.24], [0.32, 0.5, -0.36], 0.085, 0.42, lite ? 4 : 6, accent);
  if (!lite) {
    crystal(body, [-0.08, 0.6, -0.12], [-0.2, 0.35, 0.15], 0.06, 0.28, 5, color);
    crystal(body, [0.1, 0.58, 0.42], [0.15, -0.2, 0.1], 0.055, 0.24, 5, accent);
  }
  for (const z of lite ? [-0.2, 0.28] : [-0.36, -0.08, 0.2, 0.44]) {
    body.of("lit", 3.6).box(0.58, 0.028, 0.032, glow, [0, 0.5, z], undefined, 0);
  }
  if (!lite) {
    for (let i = 0; i < 4; i++) {
      body.of("chitin").box(0.62, 0.01, 0.02, dim(accent, 0.7), [0, 0.42, -0.4 + i * 0.28], undefined, 0.002);
    }
  }
  body.both((s) => {
    body.of("chitin").pipe([[s * 0.14, 0.42, -0.64], [s * 0.3, 0.38, -0.9], [s * 0.16, 0.34, -1.08]], 0.03, dark, p(10, 6));
    if (!lite) body.of("chitin").pipe([[s * 0.1, 0.48, -0.58], [s * 0.22, 0.52, -0.78]], 0.016, accent, p(7, 5));
    eyes.of("crystal")
      .ball(0.06, 0x0b2238, [s * 0.13, 0.52, -0.7], [1, 1, 0.85], b(20, 12))
      .ball(0.038, 0x0b2238, [s * 0.23, 0.5, -0.64], [1, 1, 0.85], b(16, 10));
    body.of("lit", 3.4).ball(0.024, glow, [s * 0.13, 0.52, -0.75], undefined, b(10, 6));
  });

  const upper = new Kit();
  upper.of("chitin").ball(0.078, dark, [0, 0, 0], undefined, b(14, 8));
  upper.of("chitin").rod([0, 0, 0], [0, -0.34, 0], 0.055, color, p(10, 6), 0.04);
  upper.of("crystal").box(0.085, 0.24, 0.095, accent, [0, -0.17, -0.02], undefined, 0.018);
  if (!lite) upper.of("lit", 2.0).box(0.04, 0.16, 0.02, glow, [0.04, -0.17, -0.05], undefined, 0);
  const lower = new Kit();
  lower.of("chitin").ball(0.052, dark, [0, 0, 0], undefined, b(12, 8));
  lower.of("crystal").rod([0, 0, 0], [0, -0.44, 0], 0.042, accent, p(10, 6), 0.016);
  lower.of("lit", 3.0).ball(0.026, glow, [0, -0.43, 0], undefined, b(10, 6));

  const tail = new Kit();
  tail.of("chitin").loft(
    [
      { z: 0, pts: octagon(-0.18, 0.18, -0.08, 0.1, 0.06) },
      { z: 0.22, pts: octagon(-0.14, 0.14, -0.06, 0.08, 0.045) },
      { z: 0.45, pts: octagon(-0.08, 0.08, -0.04, 0.06, 0.025) },
    ],
    dark,
  );
  tail.of("lit", 4.0).ball(0.052, glow, [0, 0.02, 0.48], undefined, b(14, 8));

  return {
    kind: "crawler",
    lite,
    body: body.build(),
    eyes: eyes.build(),
    legs: {
      upper: upper.build(),
      lower: lower.build(),
      hips: [
        [-0.36, 0.44, -0.36, -1, -0.55],
        [0.36, 0.44, -0.36, 1, 0.55],
        [-0.42, 0.44, 0.02, -1, 0],
        [0.42, 0.44, 0.02, 1, 0],
        [-0.36, 0.44, 0.42, -1, 0.55],
        [0.36, 0.44, 0.42, 1, -0.55],
      ],
      thigh: 0.34,
    },
    tail: { geo: tail.build(), pos: [0, 0.46, 0.76] },
  };
}

/** Heavy armored 6-legged Thermal-Vent Carapace Beetle with glowing molten core & curved rhino horn. */
function beetle(def: FaunaDef, lite: boolean): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.55);
  const body = new Kit();
  const eyes = new Kit();
  const b = (n: number, f: number) => seg(lite, n, f);
  const p = (n: number, f: number) => seg(lite, n, f);

  body.of("dark").loft(
    [
      { z: -0.82, pts: octagon(-0.2, 0.2, 0.3, 0.54, 0.08) },
      { z: -0.55, pts: octagon(-0.36, 0.36, 0.26, 0.66, 0.13) },
      { z: -0.22, pts: octagon(-0.48, 0.48, 0.24, 0.74, 0.16) },
      { z: 0.18, pts: octagon(-0.54, 0.54, 0.24, 0.8, 0.18) },
      { z: 0.55, pts: octagon(-0.46, 0.46, 0.26, 0.74, 0.15) },
      { z: 0.92, pts: octagon(-0.26, 0.26, 0.32, 0.6, 0.1) },
    ],
    dark,
  );
  body.of("lit", 4.8).box(0.1, 0.1, 1.02, glow, [0, 0.76, 0.16], undefined, 0.02);
  if (!lite) {
    for (let i = 0; i < 6; i++) {
      body.of("chitin").box(0.04, 0.03, 0.12, accent, [0, 0.7, -0.35 + i * 0.18], undefined, 0.008);
    }
  }
  body.both((s) => {
    body.of("chitin").ball(0.42, color, [s * 0.25, 0.62, 0.2], [0.76, 0.64, 1.48], b(28, 14));
    body.of("chitin").box(0.18, 0.08, 0.78, accent, [s * 0.46, 0.52, 0.18], [0, 0, -s * 0.38], 0.022);
    if (!lite) {
      body.of("chitin").box(0.06, 0.04, 0.5, dim(accent, 0.8), [s * 0.38, 0.72, 0.15], [0, 0, -s * 0.2], 0.01);
      for (let i = 0; i < 4; i++) body.of("lit", 2.6).box(0.02, 0.015, 0.08, glow, [s * 0.4, 0.78, -0.15 + i * 0.2], undefined, 0);
    }
    for (let i = 0; i < (lite ? 2 : 4); i++) {
      body.of("lit", 3.4).box(0.028, 0.038, 0.12, glow, [s * 0.52, 0.38, -0.15 + i * 0.22], undefined, 0);
    }
    body.of("chitin").pipe([[s * 0.16, 0.36, -0.74], [s * 0.32, 0.34, -0.98], [s * 0.12, 0.36, -1.14]], 0.038, accent, p(10, 6));
    eyes.of("crystal").ball(0.07, 0x0c1824, [s * 0.22, 0.5, -0.74], [0.9, 0.85, 1.0], b(22, 12));
    if (!lite) eyes.of("crystal").ball(0.035, 0x0c1824, [s * 0.3, 0.46, -0.68], [0.9, 0.85, 1], b(14, 8));
  });
  body.of("chitin").ball(0.32, accent, [0, 0.52, -0.52], [1.18, 0.76, 0.92], b(24, 14));
  body.of("chitin").pipe([[0, 0.58, -0.64], [0, 0.72, -0.96], [0, 0.94, -1.1]], 0.046, accent, p(12, 7));
  body.of("lit", 3.8).ball(0.038, glow, [0, 0.96, -1.1], undefined, b(14, 8));
  if (!lite) body.of("chitin").box(0.28, 0.06, 0.12, dim(accent, 0.85), [0, 0.42, -0.7], undefined, 0.015);

  const upper = new Kit();
  upper.of("chitin").ball(0.082, dark, [0, 0, 0], undefined, b(14, 8)).box(0.115, 0.36, 0.115, accent, [0, -0.18, 0], undefined, 0.028);
  if (!lite) upper.of("lit", 2.2).box(0.04, 0.2, 0.02, glow, [0.05, -0.18, 0.04], undefined, 0);
  const lower = new Kit();
  lower.of("chitin").ball(0.068, dark, [0, 0, 0], undefined, b(12, 8)).rod([0, 0, 0], [0, -0.42, 0], 0.052, color, p(12, 7), 0.022);
  lower.of("chitin").box(0.06, 0.04, 0.08, accent, [0, -0.42, 0.02], undefined, 0.01);

  return {
    kind: "beetle",
    lite,
    body: body.build(),
    eyes: eyes.build(),
    legs: {
      upper: upper.build(),
      lower: lower.build(),
      hips: [
        [-0.44, 0.4, -0.42, -1, -0.5],
        [0.44, 0.4, -0.42, 1, 0.5],
        [-0.5, 0.4, 0.04, -1, 0],
        [0.5, 0.4, 0.04, 1, 0],
        [-0.44, 0.4, 0.48, -1, 0.5],
        [0.44, 0.4, 0.48, 1, -0.5],
      ],
      thigh: 0.34,
    },
  };
}

/** Graceful vaulted 4-legged Bioluminescent Canopy/Dusk Strider (~2.2m tall). */
function strider(def: FaunaDef, lite: boolean): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.52);
  const body = new Kit();
  const eyes = new Kit();
  const b = (n: number, f: number) => seg(lite, n, f);
  const p = (n: number, f: number) => seg(lite, n, f);

  const rings = lite
    ? [
        { z: -0.82, pts: octagon(-0.15, 0.15, 1.12, 1.44, 0.08) },
        { z: -0.3, pts: octagon(-0.3, 0.3, 0.96, 1.54, 0.13) },
        { z: 0.3, pts: octagon(-0.26, 0.26, 1.02, 1.48, 0.12) },
        { z: 0.84, pts: octagon(-0.2, 0.2, 1.06, 1.44, 0.09) },
        { z: 1.02, pts: octagon(-0.09, 0.09, 1.14, 1.34, 0.04) },
      ]
    : [
        { z: -0.84, pts: octagon(-0.12, 0.12, 1.14, 1.42, 0.06) },
        { z: -0.62, pts: octagon(-0.24, 0.24, 1.0, 1.52, 0.11) },
        { z: -0.36, pts: octagon(-0.3, 0.3, 0.94, 1.56, 0.13) },
        { z: -0.08, pts: octagon(-0.3, 0.3, 0.96, 1.52, 0.13) },
        { z: 0.2, pts: octagon(-0.24, 0.24, 1.04, 1.46, 0.11) },
        { z: 0.48, pts: octagon(-0.28, 0.28, 1.0, 1.52, 0.12) },
        { z: 0.74, pts: octagon(-0.22, 0.22, 1.05, 1.46, 0.1) },
        { z: 0.94, pts: octagon(-0.14, 0.14, 1.1, 1.38, 0.06) },
        { z: 1.06, pts: octagon(-0.07, 0.07, 1.16, 1.32, 0.03) },
      ];
  body.of("chitin").loft(rings, color);
  body.of("chitin").pipe([[0, 1.54, -0.58], [0, 1.62, -0.2], [0, 1.52, 0.22], [0, 1.56, 0.58], [0, 1.4, 0.94]], 0.05, accent, p(14, 8));
  if (!lite) {
    for (let i = 0; i < 6; i++) {
      const z = -0.55 + i * 0.28;
      body.of("chitin").box(0.48, 0.012, 0.025, dim(accent, 0.7), [0, 1.22, z], undefined, 0.003);
    }
  }
  body.both((s) => {
    body.of("chitin").ball(0.22, color, [s * 0.2, 1.16, -0.44], [0.76, 1.12, 1.18], b(22, 12));
    body.of("chitin").ball(0.23, color, [s * 0.19, 1.18, 0.54], [0.78, 1.15, 1.24], b(22, 12));
    body.of("lit", 2.8).pipe(
      [[s * 0.26, 1.38, -0.52], [s * 0.3, 1.34, -0.1], [s * 0.24, 1.32, 0.3], [s * 0.26, 1.36, 0.68]],
      0.015,
      glow,
      p(8, 5),
    );
    if (!lite) {
      body.of("lit", 2.0).pipe([[s * 0.22, 1.28, -0.4], [s * 0.24, 1.26, 0.1], [s * 0.2, 1.28, 0.5]], 0.008, glow, p(6, 5));
      body.of("chitin").box(0.08, 0.14, 0.22, accent, [s * 0.28, 1.08, -0.2], [0, 0, s * 0.15], 0.015);
    }
  });

  const head = new Kit();
  const hEyes = new Kit();
  head.of("chitin").pipe([[0, -0.04, 0.04], [0, 0.22, -0.16], [0, 0.5, -0.24], [0, 0.74, -0.36]], 0.09, color, p(16, 10));
  head.of("chitin").pipe([[0, 0.02, 0.09], [0, 0.3, -0.08], [0, 0.6, -0.18]], 0.044, accent, p(12, 8));
  head.of("chitin").loft(
    lite
      ? [
          { z: -0.26, pts: octagon(-0.13, 0.13, 0.62, 0.84, 0.06) },
          { z: -0.55, pts: octagon(-0.1, 0.1, 0.6, 0.78, 0.05) },
          { z: -0.78, pts: octagon(-0.045, 0.045, 0.61, 0.69, 0.02) },
        ]
      : [
          { z: -0.24, pts: octagon(-0.12, 0.12, 0.64, 0.84, 0.05) },
          { z: -0.4, pts: octagon(-0.14, 0.14, 0.6, 0.83, 0.06) },
          { z: -0.56, pts: octagon(-0.1, 0.1, 0.6, 0.78, 0.045) },
          { z: -0.7, pts: octagon(-0.06, 0.06, 0.6, 0.72, 0.03) },
          { z: -0.8, pts: octagon(-0.04, 0.04, 0.61, 0.68, 0.018) },
        ],
    color,
  );
  head.both((s) => {
    head.of("chitin").pipe([[s * 0.07, 0.82, -0.34], [s * 0.2, 1.06, -0.18], [s * 0.32, 1.28, 0], [s * 0.28, 1.42, 0.14]], 0.02, accent, p(10, 6));
    head.of("chitin").pipe([[s * 0.2, 1.06, -0.18], [s * 0.34, 1.14, -0.28], [s * 0.4, 1.26, -0.16]], 0.013, accent, p(8, 5));
    if (!lite) head.of("chitin").pipe([[s * 0.28, 1.28, 0], [s * 0.36, 1.34, 0.08], [s * 0.34, 1.4, 0.18]], 0.01, accent, p(6, 5));
    head.of("lit", 3.4).ball(0.032, glow, [s * 0.28, 1.44, 0.15], undefined, b(12, 7));
    head.of("lit", 3.0).ball(0.024, glow, [s * 0.41, 1.27, -0.16], undefined, b(10, 6));
    head.of("chitin").pipe([[s * 0.1, 0.78, -0.3], [s * 0.24, 0.88, -0.16]], 0.022, dark, p(8, 5));
    hEyes.of("crystal").ball(0.048, 0x0b2234, [s * 0.125, 0.74, -0.5], [0.82, 0.9, 1.1], b(20, 12));
    if (!lite) hEyes.of("crystal").ball(0.022, 0x0b2234, [s * 0.16, 0.7, -0.56], [0.9, 0.9, 1], b(12, 8));
  });

  const tail = new Kit();
  tail.of("chitin").pipe([[0, 0, 0], [0, -0.08, 0.38], [0, -0.04, 0.78], [0, 0.08, 1.12]], 0.042, dark, p(14, 8));
  tail.of("chitin").ball(0.07, accent, [0, 0.08, 1.1], [0.65, 0.9, 1.8], b(16, 10));
  tail.of("lit", 3.2).ball(0.038, glow, [0, 0.09, 1.18], undefined, b(12, 7));
  if (!lite) {
    tail.both((s) => tail.of("chitin").pipe([[s * 0.02, 0.02, 0.5], [s * 0.06, 0.04, 0.9], [s * 0.04, 0.06, 1.08]], 0.012, accent, p(7, 5)));
  }

  const upper = new Kit();
  upper.of("chitin").ball(0.12, color, [0, 0, 0], [0.88, 1.05, 1.15], b(18, 12)).pipe([[0, 0, 0], [0, -0.26, 0.04], [0, -0.52, -0.02]], 0.06, color, p(14, 8));
  upper.of("chitin").ball(0.058, accent, [0, -0.52, -0.02], undefined, b(14, 8));
  if (!lite) upper.of("chitin").box(0.08, 0.2, 0.1, dim(accent, 0.85), [0.02, -0.22, 0.02], undefined, 0.012);
  const lower = new Kit();
  lower.of("chitin").pipe([[0, 0, -0.02], [0, -0.28, 0.03], [0, -0.56, -0.01]], 0.034, dark, p(14, 8));
  lower.of("chitin").cyl(0.028, 0.058, 0.08, accent, [0, -0.58, -0.02], undefined, b(16, 10));
  if (!lite) lower.of("chitin").box(0.05, 0.03, 0.07, accent, [0, -0.6, 0.02], undefined, 0.008);

  return {
    kind: "strider",
    lite,
    body: body.build(),
    eyes: eyes.build(),
    head: { geo: head.build(), eyes: hEyes.build(), pos: [0, 1.34, -0.74] },
    tail: { geo: tail.build(), pos: [0, 1.26, 0.94] },
    legs: {
      upper: upper.build(),
      lower: lower.build(),
      hips: [
        [-0.25, 1.08, -0.46, -1, 0],
        [0.25, 1.08, -0.46, 1, 0],
        [-0.24, 1.08, 0.54, -1, 0],
        [0.24, 1.08, 0.54, 1, 0],
      ],
      thigh: 0.52,
    },
  };
}

export function buildFaunaSpecies(def: FaunaDef, lite = false): FaunaSpecies {
  switch (def.kind) {
    case "skyray":
      return skyray(def, lite);
    case "crawler":
      return crawler(def, lite);
    case "beetle":
      return beetle(def, lite);
    case "strider":
      return strider(def, lite);
  }
}

export function rigFauna(species: FaunaSpecies, lib: Library): FaunaRig {
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry, to: THREE.Object3D, mat: THREE.Material = lib.fauna) => {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = mat === lib.fauna && !species.lite;
    to.add(m);
    return m;
  };
  add(species.body, group);
  if (species.eyes.attributes.position && species.eyes.attributes.position.count > 0) add(species.eyes, group, lib.lens);

  let wings: FaunaRig["wings"];
  if (species.wings) {
    const w = species.wings;
    const inL = new THREE.Object3D();
    inL.position.set(-w.rootX, 0.04, 0);
    add(w.innerL, inL);
    const outL = new THREE.Object3D();
    outL.position.set(-w.outerX, 0, 0);
    add(w.outerL, outL);
    inL.add(outL);

    const inR = new THREE.Object3D();
    inR.position.set(w.rootX, 0.04, 0);
    add(w.innerR, inR);
    const outR = new THREE.Object3D();
    outR.position.set(w.outerX, 0, 0);
    add(w.outerR, outR);
    inR.add(outR);

    const tail = new THREE.Object3D();
    tail.position.set(0, 0.02, w.tailZ);
    add(w.tail, tail);

    group.add(inL, inR, tail);
    wings = { inL, outL, inR, outR, tail };
  }

  let head: THREE.Object3D | undefined;
  if (species.head) {
    head = new THREE.Object3D();
    head.position.set(...species.head.pos);
    add(species.head.geo, head);
    if (species.head.eyes) add(species.head.eyes, head, lib.lens);
    group.add(head);
  }

  let tail: THREE.Object3D | undefined;
  if (species.tail) {
    tail = new THREE.Object3D();
    tail.position.set(...species.tail.pos);
    add(species.tail.geo, tail);
    group.add(tail);
  }

  let legs: FaunaRig["legs"];
  let releaseShadow: (() => void) | null = null;
  if (species.legs) {
    const lDef = species.legs;
    legs = lDef.hips.map(([x, y, z, side, yaw], i) => {
      const hip = new THREE.Object3D();
      hip.position.set(x, y, z);
      hip.rotation.order = "YXZ";
      hip.rotation.y = yaw;
      add(lDef.upper, hip);
      const knee = new THREE.Object3D();
      knee.position.y = -lDef.thigh;
      add(lDef.lower, knee);
      hip.add(knee);
      group.add(hip);
      return { hip, knee, side, baseYaw: yaw, phase: (i % 2) * Math.PI + Math.floor(i / 2) * 1.1 };
    });
    if (!species.lite) {
      const rx = species.kind === "strider" ? 0.65 : 0.72;
      const rz = species.kind === "strider" ? 1.08 : 0.96;
      const sh = faunaShadows.retain();
      const shadow = createContactShadowMesh(sh.geo, sh.mat, rx, rz, 0.03);
      group.add(shadow);
      releaseShadow = () => faunaShadows.release();
    }
  }

  let disposed = false;
  return {
    group,
    kind: species.kind,
    wings,
    legs,
    tail,
    head,
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseShadow?.();
    },
  };
}

export function disposeFaunaSpecies(s: FaunaSpecies): void {
  const geos: (THREE.BufferGeometry | undefined)[] = [
    s.body,
    s.eyes,
    s.wings?.innerL,
    s.wings?.outerL,
    s.wings?.innerR,
    s.wings?.outerR,
    s.wings?.tail,
    s.legs?.upper,
    s.legs?.lower,
    s.tail?.geo,
    s.head?.geo,
    s.head?.eyes,
  ];
  for (const g of geos) g?.dispose();
}
