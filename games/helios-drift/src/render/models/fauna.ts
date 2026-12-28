import { createContactShadowMesh, SharedContactShadow } from "@demos/render";
import * as THREE from "three";
import type { FaunaDef, FaunaKind } from "../../content/biomes/types.ts";
import { Kit, octagon, type P3 } from "../kit.ts";
import type { Library } from "../materials.ts";
import { crystal, dim } from "./forms.ts";

/** Shared across simultaneous terrestrial fauna rigs; freed when the last rig releases. */
const faunaShadows = new SharedContactShadow(0.42);

/** Shared geometry blueprint for one biome wildlife species. */
export interface FaunaSpecies {
  kind: FaunaKind;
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
function skyray(def: FaunaDef): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.52);
  const body = new Kit();
  const eyes = new Kit();

  // Streamlined hydrodynamic dorsal carapace & tapered ventral keel facing -z.
  body.of("chitin").loft(
    [
      { z: -1.15, pts: octagon(-0.1, 0.1, -0.05, 0.08, 0.04) },
      { z: -0.68, pts: octagon(-0.34, 0.34, -0.14, 0.22, 0.1) },
      { z: 0.05, pts: octagon(-0.46, 0.46, -0.18, 0.28, 0.13) },
      { z: 0.72, pts: octagon(-0.3, 0.3, -0.12, 0.19, 0.09) },
      { z: 1.25, pts: octagon(-0.08, 0.08, -0.05, 0.08, 0.03) },
    ],
    color,
  );
  // Sculpted dorsal armored spine ridge & cephalic sensory lobes.
  for (let i = 0; i < 6; i++) {
    const z = -0.58 + i * 0.28;
    const w = 0.16 - Math.abs(i - 2.2) * 0.022;
    body.of("chitin").box(w, 0.07, 0.2, accent, [0, 0.27 - Math.abs(i - 2) * 0.022, z], [-0.08, 0, 0], 0.025);
    body.of("lit", 3.6).box(w * 0.55, 0.02, 0.11, glow, [0, 0.31 - Math.abs(i - 2) * 0.022, z], undefined, 0);
  }
  body.both((s) => {
    // Swept cephalic horns / sensor fins framing the nose.
    body.of("chitin").slab([[0, 0], [0.16, 0.04], [0.22, 0.44], [0.06, 0.38]], 0.05, accent, [s * 0.18, 0.04, -1.05], [Math.PI / 2, 0, s > 0 ? -0.35 : 0.35], 0.014);
    body.of("lit", 3.2).box(0.03, 0.02, 0.42, glow, [s * 0.24, -0.12, -0.2], [0, s * 0.15, 0], 0);
    // Reflective jewel-like biological eye domes on anterior brow.
    eyes.of("crystal").ball(0.065, 0x0b1f30, [s * 0.22, 0.11, -0.82], [0.85, 0.72, 1.15], 16);
  });

  // Articulated left & right 2-segment cambered manta wings lofted along span for smooth organic aerodynamics.
  const makeWing = (side: 1 | -1) => {
    const inner = new Kit();
    const outer = new Kit();
    // Helper: cambered airfoil cross-section in local (x=chord, y=thickness) lofted along local z, then rotated so span runs along x.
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
      inner.of("chitin").loft(
        [
          { z: 0.0, pts: airfoil(-0.62 * side, 0.68 * side, 0.095, 0.03) },
          { z: 0.34, pts: airfoil(-0.56 * side, 0.62 * side, 0.082, 0.04) },
          { z: 0.68, pts: airfoil(-0.48 * side, 0.52 * side, 0.066, 0.036) },
          { z: 1.02, pts: airfoil(-0.38 * side, 0.42 * side, 0.048, 0.026) },
        ],
        color,
      );
    });
    // Leading-edge curved muscle spar & flush dorsal bioluminescent rib veins strictly inside the chord.
    inner.of("chitin").pipe([[0, 0.02, -0.58], [side * 0.52, 0.038, -0.49], [side * 1.0, 0.02, -0.37]], 0.032, accent, 8);
    for (let i = 0; i < 3; i++) {
      const z0 = -0.26 + i * 0.22;
      const z1 = -0.14 + i * 0.16;
      inner.of("lit", 2.0).pipe([[side * 0.10, 0.072, z0], [side * 0.52, 0.072, (z0 + z1) * 0.5], [side * 0.92, 0.046, z1]], 0.011, glow, 6);
    }
    outer.at([0, 0, 0], [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0], () => {
      outer.of("chitin").loft(
        [
          { z: 0.0, pts: airfoil(-0.36 * side, 0.41 * side, 0.046, 0.024) },
          { z: 0.36, pts: airfoil(-0.18 * side, 0.44 * side, 0.034, 0.018) },
          { z: 0.72, pts: airfoil(0.02 * side, 0.46 * side, 0.022, 0.012) },
          { z: 1.02, pts: airfoil(0.22 * side, 0.44 * side, 0.010, 0.006) },
        ],
        accent,
      );
    });
    outer.of("chitin").pipe([[0, 0.015, -0.34], [side * 0.48, 0.018, -0.12], [side * 0.96, 0.006, 0.22]], 0.02, dark, 8);
    outer.of("lit", 2.2).pipe([[side * 0.06, 0.042, 0.02], [side * 0.42, 0.034, 0.14], [side * 0.76, 0.020, 0.28]], 0.009, glow, 6);
    return { inner: inner.build(), outer: outer.build() };
  };
  const left = makeWing(-1);
  const right = makeWing(1);

  // Twin undulating trailing tail ribbons with glowing spine bead tips.
  const tail = new Kit();
  tail.of("chitin").rod([0, 0.02, 0], [0, 0, 1.35], 0.042, dark, 8, 0.012);
  tail.both((s) => {
    tail.of("chitin").pipe([[s * 0.04, 0, 0], [s * 0.14, 0.03, 0.58], [s * 0.08, -0.02, 1.25]], 0.018, accent, 6);
    tail.of("lit", 4.0).ball(0.032, glow, [s * 0.08, -0.02, 1.28], undefined, 8);
  });

  return {
    kind: "skyray",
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
function crawler(def: FaunaDef): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.55);
  const body = new Kit();
  const eyes = new Kit();

  // Faceted hexagonal armored cephalothorax + segmented tail abdomen elevated at y ~ 0.48m.
  body.of("chitin").loft(
    [
      { z: -0.68, pts: octagon(-0.18, 0.18, 0.34, 0.56, 0.08) },
      { z: -0.22, pts: octagon(-0.38, 0.38, 0.30, 0.68, 0.14) },
      { z: 0.34, pts: octagon(-0.42, 0.42, 0.32, 0.72, 0.15) },
      { z: 0.78, pts: octagon(-0.24, 0.24, 0.36, 0.60, 0.10) },
    ],
    color,
  );
  // Overlapping translucent-sheen crystal dorsal spires growing organically from the carapace!
  body.of("crystal");
  crystal(body, [0, 0.66, 0.08], [0.18, 0.2, 0.05], 0.12, 0.52, 6, accent);
  crystal(body, [-0.17, 0.62, 0.26], [0.34, -0.4, 0.38], 0.085, 0.38, 5, accent);
  crystal(body, [0.18, 0.62, 0.24], [0.32, 0.5, -0.36], 0.085, 0.40, 5, accent);
  crystal(body, [0, 0.58, -0.24], [-0.26, 0.1, 0], 0.08, 0.32, 5, color);
  // Bioluminescent energy core seams between carapace plates.
  for (const z of [-0.28, 0.04, 0.36]) {
    body.of("lit", 3.4).box(0.56, 0.03, 0.035, glow, [0, 0.50, z], undefined, 0);
  }
  // Curved sensory mandibles & 4 glossy reflective sapphire ocelli eyes!
  body.both((s) => {
    body.of("chitin").pipe([[s * 0.14, 0.42, -0.62], [s * 0.28, 0.38, -0.88], [s * 0.16, 0.35, -1.04]], 0.032, dark, 8);
    eyes.of("crystal")
      .ball(0.058, 0x0b2238, [s * 0.13, 0.50, -0.68], [1, 1, 0.85], 16)
      .ball(0.036, 0x0b2238, [s * 0.22, 0.48, -0.62], [1, 1, 0.85], 12);
    body.of("lit", 3.2).ball(0.022, glow, [s * 0.13, 0.50, -0.73], undefined, 8);
  });

  // Articulated 2-segment faceted crystalline legs (3 per side).
  const upper = new Kit();
  upper.of("chitin").ball(0.075, dark, [0, 0, 0], undefined, 10);
  upper.of("chitin").rod([0, 0, 0], [0, -0.34, 0], 0.055, color, 6, 0.04);
  upper.of("crystal").box(0.08, 0.22, 0.09, accent, [0, -0.17, -0.02], undefined, 0.02);
  const lower = new Kit();
  lower.of("chitin").ball(0.05, dark, [0, 0, 0], undefined, 10);
  lower.of("crystal").rod([0, 0, 0], [0, -0.44, 0], 0.042, accent, 6, 0.016);
  lower.of("lit", 2.8).ball(0.024, glow, [0, -0.43, 0], undefined, 8);

  const tail = new Kit();
  tail.of("chitin").loft(
    [
      { z: 0, pts: octagon(-0.18, 0.18, -0.08, 0.1, 0.06) },
      { z: 0.42, pts: octagon(-0.1, 0.1, -0.05, 0.07, 0.03) },
    ],
    dark,
  );
  tail.of("lit", 3.8).ball(0.05, glow, [0, 0.02, 0.45], undefined, 10);

  return {
    kind: "crawler",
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
function beetle(def: FaunaDef): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.55);
  const body = new Kit();
  const eyes = new Kit();

  // Heavy domed dark chassis + twin parted iridescent elytra armor wing-cases over glowing thermal core!
  body.of("dark").loft(
    [
      { z: -0.78, pts: octagon(-0.24, 0.24, 0.28, 0.56, 0.10) },
      { z: -0.34, pts: octagon(-0.46, 0.46, 0.24, 0.72, 0.16) },
      { z: 0.38, pts: octagon(-0.54, 0.54, 0.24, 0.80, 0.18) },
      { z: 0.88, pts: octagon(-0.30, 0.30, 0.30, 0.62, 0.12) },
    ],
    dark,
  );
  // Glowing dorsal thermal fissure exposed along spine between parted armored elytra shells!
  body.of("lit", 4.5).box(0.11, 0.10, 0.96, glow, [0, 0.74, 0.18], undefined, 0.02);
  body.both((s) => {
    // Parted armored iridescent elytra carapace domes.
    body.of("chitin").ball(0.42, color, [s * 0.25, 0.62, 0.20], [0.76, 0.64, 1.48], 20);
    body.of("chitin").box(0.18, 0.08, 0.78, accent, [s * 0.46, 0.52, 0.18], [0, 0, -s * 0.38], 0.025);
    // Glowing ventral thermal-vent gill slits.
    for (let i = 0; i < 3; i++) {
      body.of("lit", 3.2).box(0.03, 0.04, 0.14, glow, [s * 0.51, 0.38, -0.1 + i * 0.26], undefined, 0);
    }
    // Articulated pincer mandibles + glossy compound eyes.
    body.of("chitin").pipe([[s * 0.16, 0.36, -0.74], [s * 0.30, 0.34, -0.96], [s * 0.12, 0.36, -1.12]], 0.04, accent, 8);
    eyes.of("crystal").ball(0.068, 0x0c1824, [s * 0.22, 0.48, -0.72], [0.9, 0.85, 1.0], 16);
  });
  // Armored pronotum head shield & swept dorsal rhinoceros crest horn.
  body.of("chitin").ball(0.32, accent, [0, 0.52, -0.52], [1.18, 0.76, 0.92], 18);
  body.of("chitin").pipe([[0, 0.58, -0.64], [0, 0.70, -0.94], [0, 0.90, -1.06]], 0.048, accent, 8);
  body.of("lit", 3.6).ball(0.036, glow, [0, 0.92, -1.06], undefined, 10);

  // Heavy 2-segment armored beetle legs.
  const upper = new Kit();
  upper.of("chitin").ball(0.08, dark, [0, 0, 0], undefined, 10).box(0.11, 0.34, 0.11, accent, [0, -0.17, 0], undefined, 0.03);
  const lower = new Kit();
  lower.of("chitin").ball(0.065, dark, [0, 0, 0], undefined, 10).rod([0, 0, 0], [0, -0.40, 0], 0.055, color, 8, 0.024);

  return {
    kind: "beetle",
    body: body.build(),
    eyes: eyes.build(),
    legs: {
      upper: upper.build(),
      lower: lower.build(),
      hips: [
        [-0.44, 0.40, -0.42, -1, -0.5],
        [0.44, 0.40, -0.42, 1, 0.5],
        [-0.50, 0.40, 0.04, -1, 0],
        [0.50, 0.40, 0.04, 1, 0],
        [-0.44, 0.40, 0.48, -1, 0.5],
        [0.44, 0.40, 0.48, 1, -0.5],
      ],
      thigh: 0.34,
    },
  };
}

/** Graceful vaulted 4-legged Bioluminescent Canopy/Dusk Strider (~2.2m tall). */
function strider(def: FaunaDef): FaunaSpecies {
  const { color, accent, glow } = def;
  const dark = dim(color, 0.52);
  const body = new Kit();
  const eyes = new Kit();

  // Sleek 7-station contoured quadruped torso: deep tapered chest keel, slim waist, arched muscular hindquarters.
  body.of("chitin").loft(
    [
      { z: -0.82, pts: octagon(-0.15, 0.15, 1.12, 1.44, 0.08) },
      { z: -0.52, pts: octagon(-0.29, 0.29, 0.94, 1.56, 0.13) },
      { z: -0.14, pts: octagon(-0.30, 0.30, 0.96, 1.52, 0.13) },
      { z: 0.22, pts: octagon(-0.23, 0.23, 1.04, 1.46, 0.11) },
      { z: 0.56, pts: octagon(-0.28, 0.28, 1.00, 1.52, 0.12) },
      { z: 0.84, pts: octagon(-0.20, 0.20, 1.06, 1.44, 0.09) },
      { z: 1.02, pts: octagon(-0.09, 0.09, 1.14, 1.34, 0.04) },
    ],
    color,
  );
  // Sculpted organic dorsal spine ridge + sweeping bioluminescent lateral flank stripes (no boxy bricks).
  body.of("chitin").pipe([[0, 1.54, -0.58], [0, 1.60, -0.20], [0, 1.50, 0.22], [0, 1.55, 0.58], [0, 1.38, 0.92]], 0.052, accent, 10);
  body.both((s) => {
    body.of("chitin").ball(0.21, color, [s * 0.20, 1.16, -0.44], [0.76, 1.12, 1.18], 16);
    body.of("chitin").ball(0.22, color, [s * 0.19, 1.18, 0.54], [0.78, 1.15, 1.24], 16);
    body.of("lit", 2.6).pipe(
      [[s * 0.26, 1.36, -0.50], [s * 0.28, 1.32, -0.10], [s * 0.23, 1.30, 0.30], [s * 0.24, 1.34, 0.66]],
      0.016,
      glow,
      6,
    );
  });

  // Graceful S-curved swan neck, sculpted stag head with swept bioluminescent antler tines & jewel eyes.
  const head = new Kit();
  const hEyes = new Kit();
  head.of("chitin").pipe([[0, -0.04, 0.04], [0, 0.22, -0.16], [0, 0.50, -0.24], [0, 0.72, -0.34]], 0.095, color, 14);
  head.of("chitin").pipe([[0, 0.02, 0.09], [0, 0.30, -0.08], [0, 0.60, -0.18]], 0.046, accent, 10);
  // Tapered elongated cranial snout + refined jawline.
  head.of("chitin").loft(
    [
      { z: -0.26, pts: octagon(-0.13, 0.13, 0.62, 0.84, 0.06) },
      { z: -0.44, pts: octagon(-0.14, 0.14, 0.60, 0.82, 0.06) },
      { z: -0.66, pts: octagon(-0.08, 0.08, 0.60, 0.74, 0.04) },
      { z: -0.78, pts: octagon(-0.045, 0.045, 0.61, 0.69, 0.02) },
    ],
    color,
  );
  head.both((s) => {
    // Sweeping bifurcated bioluminescent antlers + delicate swept ear-fins.
    head.of("chitin").pipe([[s * 0.07, 0.82, -0.34], [s * 0.19, 1.04, -0.20], [s * 0.30, 1.24, -0.02], [s * 0.26, 1.38, 0.12]], 0.022, accent, 8);
    head.of("chitin").pipe([[s * 0.19, 1.04, -0.20], [s * 0.32, 1.12, -0.26], [s * 0.38, 1.22, -0.18]], 0.014, accent, 6);
    head.of("lit", 3.2).ball(0.030, glow, [s * 0.26, 1.40, 0.13], undefined, 10);
    head.of("lit", 2.8).ball(0.022, glow, [s * 0.39, 1.23, -0.18], undefined, 8);
    head.of("chitin").pipe([[s * 0.10, 0.78, -0.30], [s * 0.22, 0.86, -0.18]], 0.024, dark, 6);
    hEyes.of("crystal").ball(0.046, 0x0b2234, [s * 0.125, 0.73, -0.49], [0.82, 0.9, 1.1], 16);
  });

  // Counter-balancing tapered plumed tail.
  const tail = new Kit();
  tail.of("chitin").pipe([[0, 0, 0], [0, -0.08, 0.38], [0, -0.04, 0.76], [0, 0.06, 1.08]], 0.044, dark, 10);
  tail.of("chitin").ball(0.068, accent, [0, 0.06, 1.06], [0.65, 0.9, 1.8], 12);
  tail.of("lit", 3.0).ball(0.036, glow, [0, 0.07, 1.14], undefined, 10);

  // 4 sculpted athletic digitigrade legs reaching cleanly from y=1.10 to y=0 with muscular thigh, hock & cloven hoof.
  const upper = new Kit();
  upper.of("chitin").ball(0.115, color, [0, 0, 0], [0.88, 1.05, 1.15], 14).pipe([[0, 0, 0], [0, -0.26, 0.04], [0, -0.52, -0.02]], 0.062, color, 10);
  upper.of("chitin").ball(0.056, accent, [0, -0.52, -0.02], undefined, 10);
  const lower = new Kit();
  lower.of("chitin").pipe([[0, 0, -0.02], [0, -0.28, 0.03], [0, -0.54, -0.01]], 0.036, dark, 10);
  lower.of("chitin").cyl(0.028, 0.056, 0.075, accent, [0, -0.56, -0.02], undefined, 12);

  return {
    kind: "strider",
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

export function buildFaunaSpecies(def: FaunaDef): FaunaSpecies {
  switch (def.kind) {
    case "skyray":
      return skyray(def);
    case "crawler":
      return crawler(def);
    case "beetle":
      return beetle(def);
    case "strider":
      return strider(def);
  }
}

export function rigFauna(species: FaunaSpecies, lib: Library): FaunaRig {
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry, to: THREE.Object3D, mat: THREE.Material = lib.fauna) => {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = mat === lib.fauna;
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
    // Soft ambient occlusion ground contact shadow grounds terrestrial wildlife firmly on alien terrain.
    const rx = species.kind === "strider" ? 0.65 : 0.72;
    const rz = species.kind === "strider" ? 1.08 : 0.96;
    const sh = faunaShadows.retain();
    const shadow = createContactShadowMesh(sh.geo, sh.mat, rx, rz, 0.03);
    group.add(shadow);
    releaseShadow = () => faunaShadows.release();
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
