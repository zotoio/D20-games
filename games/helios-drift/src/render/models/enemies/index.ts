import * as THREE from "three";
import type { EnemyId } from "../../../content/enemies.ts";
import { PAINT, SIGNAL } from "../../../content/palette.ts";
import { Kit, octagon } from "../../kit.ts";
import type { Library } from "../../materials.ts";
import { getWalkerGlb } from "../glb.ts";
import { bell, clutter } from "../ships/parts.ts";

/** Machines come apart into what stands, what aims, what walks, and reflective optical/canopy surfaces. */
export interface EnemyModel {
  body: THREE.BufferGeometry;
  bodyMat?: THREE.Material | THREE.Material[];
  /** Reflective optical sensor domes / lenses on the main body (`lib.lens`). */
  optics?: THREE.BufferGeometry;
  /** Exterior reflective cockpit/bridge canopy glass (`lib.canopy`). */
  canopy?: THREE.BufferGeometry;
  /** Turns to aim, around a point this high. */
  head?: THREE.BufferGeometry;
  headMat?: THREE.Material | THREE.Material[];
  /** Reflective optical sensor domes / lenses on the aiming head (`lib.lens`). */
  headOptics?: THREE.BufferGeometry;
  neck?: number;
  /** One leg, hanging from the hip at the origin, and where the hips are. */
  leg?: {
    upper: THREE.BufferGeometry;
    upperMat?: THREE.Material | THREE.Material[];
    lower: THREE.BufferGeometry;
    lowerMat?: THREE.Material | THREE.Material[];
    hips: readonly (readonly [number, number, number])[];
    thigh: number;
  };
  /** Drive nozzles, for flames. */
  nozzles: readonly (readonly [number, number, number, number])[];
  /** True when geometries/materials belong to the shared GLB cache (skip disposal on career leave). */
  sharedGlb?: boolean;
}

const EYE = SIGNAL.hostile;
const RED = 0x7c2f27;

/** Two hooked wings round a sharp interceptor fuselage with physical reflective canopy & layered armor. */
function raider(): EnemyModel {
  const k = new Kit();
  const can = new Kit();
  k.of("paint").loft(
    [
      { z: -5.6, pts: octagon(-0.18, 0.18, -0.14, 0.14, 0.08) },
      { z: -3.1, pts: octagon(-0.78, 0.78, -0.46, 0.56, 0.28) },
      { z: 0.5, pts: octagon(-1.14, 1.14, -0.62, 0.88, 0.38) },
      { z: 3.5, pts: octagon(-0.82, 0.82, -0.52, 0.72, 0.34) },
    ],
    0x4a433c,
  );
  // Dark recessed cockpit tub behind translucent reflective canopy glass + metallic canopy mullions.
  k.of("dark").box(0.76, 0.36, 2.2, PAINT.ink, [0, 0.64, -1.6], undefined, 0.06);
  k.of("lit", 2.0).box(0.46, 0.08, 0.22, EYE, [0, 0.62, -2.35], [-0.4, 0, 0], 0);
  can.of("crystal").loft(
    [
      { z: -3.25, pts: [[-0.4, 0.5], [0.4, 0.5], [0.3, 0.64], [-0.3, 0.64]] },
      { z: -1.9, pts: [[-0.56, 0.62], [0.56, 0.62], [0.36, 1.06], [-0.36, 1.06]] },
      { z: -0.2, pts: [[-0.6, 0.8], [0.6, 0.8], [0.4, 1.14], [-0.4, 1.14]] },
    ],
    0x24100d,
  );
  // Canopy structural frame mullions & dorsal spine radiator.
  k.of("chrome")
    .rod([0, 0.65, -3.25], [0, 1.07, -1.9], 0.025, PAINT.steel, 6)
    .rod([0, 1.07, -1.9], [0, 1.15, -0.2], 0.028, PAINT.steel, 6);
  k.of("dark").box(0.56, 0.22, 2.6, PAINT.slate, [0, 0.96, 1.5], undefined, 0.06);
  for (let i = 0; i < 6; i++) k.of("metal").box(0.64, 0.04, 0.14, PAINT.steel, [0, 1.08, 0.4 + i * 0.42], undefined, 0.01);
  k.both((s) => {
    k.of("paint").slab([[-1.6, 0], [2.2, 0], [1, 3.6], [-2.6, 4.6], [-1.4, 3]], 0.26, RED, [s * 0.9, 0, 0.9], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.08);
    k.of("gloss").box(1.1, 0.1, 1.6, PAINT.ochre, [s * 2.45, 0.18, 0.85], [0, s * 0.28, 0], 0.025);
    k.of("paint").slab([[-3.8, 0], [0.6, 0], [1.6, 1.9], [-0.6, 1.5]], 0.2, 0x38332f, [s * 4.2, -0.2, -0.4], [0, -Math.PI / 2, s * 0.3], 0.06);
    k.of("chrome").cyl(0.085, 0.105, 3.3, PAINT.steel, [s * 1.9, -0.2, -2.45], [Math.PI / 2, 0, 0], 14);
    k.of("dark").box(0.46, 0.44, 1.9, PAINT.graphite, [s * 1.9, -0.2, -0.8], undefined, 0.1);
    k.of("chrome").torus(0.14, 0.025, PAINT.steel, [s * 1.9, -0.2, -3.9], undefined, 14, 6);
    k.of("lit", 5).box(0.06, 0.05, 0.95, EYE, [s * 0.92, 0.42, -2], [0, s * 0.12, 0], 0);
    bell(k, s * 0.85, 0.05, 3.9, 0.54, 0x38332f);
  });
  clutter(k, [0, 0.82, 1.8], [0, 0, 0], 1, 2.4, 10, 3, RED);
  return { body: k.build(), canopy: can.build(), nozzles: [[-0.85, 0.05, 4, 0.5], [0.85, 0.05, 4, 0.5]] };
}

/** A slab-sided heavy gunship with recessed bridge glass, reactive hull armor & twin forward turrets. */
function corvette(): EnemyModel {
  const k = new Kit();
  const can = new Kit();
  const plate = 0x3e4247;
  k.of("paint").loft(
    [
      { z: -14.2, pts: octagon(-1, 1, -1.6, 0.4, 0.4) },
      { z: -8, pts: octagon(-3.2, 3.2, -2.6, 1.6, 1) },
      { z: 5, pts: octagon(-4, 4, -3, 2.4, 1.2) },
      { z: 12, pts: octagon(-3.2, 3.2, -2.4, 2, 1) },
    ],
    plate,
  );
  k.of("paint").box(4.6, 2, 5.6, 0x50555a, [0, 3, 4.6], undefined, 0.6).box(3.2, 1.2, 3, plate, [0, 4.3, 5.4], undefined, 0.4);
  k.of("dark").box(4.1, 0.5, 0.3, PAINT.ink, [0, 3.4, 1.9], undefined, 0.04).box(2.7, 0.36, 0.3, PAINT.ink, [0, 4.4, 3.96], undefined, 0.04);
  k.of("lit", 1.8).box(3.6, 0.14, 0.06, EYE, [0, 3.28, 2.02], undefined, 0);
  can.of("crystal").box(4.2, 0.52, 0.14, 0x1e0e0c, [0, 3.4, 1.75], undefined, 0.03).box(2.8, 0.38, 0.14, 0x1e0e0c, [0, 4.4, 3.82], undefined, 0.03);
  k.both((s) => {
    k.of("paint").loft(
      [
        { z: -9, pts: octagon(s * 5.6 - 0.7, s * 5.6 + 0.7, -1.2, 0.8, 0.4) },
        { z: -4, pts: octagon(s * 5.4 - 1.3, s * 5.4 + 1.3, -2.2, 1.8, 0.8) },
        { z: 11, pts: octagon(s * 5.2 - 1.3, s * 5.2 + 1.3, -2, 1.6, 0.8) },
      ],
      0x50555a,
    );
    for (let i = 0; i < 4; i++) k.of("gloss").box(0.32, 2.2, 2.6, i % 2 ? RED : plate, [s * 6.75, -0.2, -2 + i * 3], [0, 0, s * 0.08], 0.1);
    k.of("dark").cyl(0.8, 1, 0.7, PAINT.graphite, [s * 4, 2.1, -6], undefined, 16).box(1.3, 0.8, 1.9, PAINT.slate, [s * 4, 2.6, -6.2], undefined, 0.2);
    for (const x of [-0.3, 0.3]) k.of("chrome").cyl(0.1, 0.12, 2.9, PAINT.steel, [s * 4 + x, 2.6, -8], [Math.PI / 2, 0, 0], 12);
    k.of("lit", 4).box(0.06, 0.12, 5, EYE, [s * 3.8, 0.4, -3], [0, s * 0.03, 0], 0);
    bell(k, s * 2, -0.4, 12.6, 1.5, plate);
    bell(k, s * 5.2, -0.2, 11.6, 1, plate);
  });
  k.of("chrome").cyl(0.2, 0.26, 4, PAINT.steel, [0, -2.4, -8], [Math.PI / 2, 0, 0], 14).rod([0.8, 5, 6], [0.8, 8.6, 6.6], 0.08, PAINT.steel, 8);
  k.of("paint").slab([[-3, 0], [2.4, 0], [3.4, 2.8], [1.4, 2.8]], 0.3, RED, [0, 2.2, 9.6], [0, -Math.PI / 2, 0]);
  clutter(k, [0, 2.45, -2], [0, 0, 0], 4, 7, 18, 8, plate);
  return { body: k.build(), canopy: can.build(), nozzles: [[-2, -0.4, 12.9, 1.4], [2, -0.4, 12.9, 1.4], [-5.2, -0.2, 11.9, 0.9], [5.2, -0.2, 11.9, 0.9]] };
}

/** Armored autonomous recon/assault drone with reflective sapphire camera dome & articulated thruster vanes. */
function drone(): EnemyModel {
  const k = new Kit();
  const opt = new Kit();
  k.of("gloss").ball(1.24, 0x8a9092, [0, 0, 0], undefined, 28);
  // Chamfered equatorial & meridian armor ribs + optical lens gimbal housing.
  k.of("dark")
    .torus(1.31, 0.14, PAINT.slate, [0, 0, 0], undefined, 36, 10)
    .torus(1.31, 0.11, PAINT.slate, [0, 0, 0], [0, Math.PI / 2, 0], 36, 10)
    .cyl(0.66, 0.84, 0.54, PAINT.graphite, [0, 0, -1.06], [-Math.PI / 2, 0, 0], 24);
  k.of("chrome").torus(0.64, 0.055, PAINT.steel, [0, 0, -1.32], undefined, 28, 8);
  k.of("lit", 7).torus(0.32, 0.045, EYE, [0, 0, -1.3], undefined, 20, 6).ball(0.18, EYE, [0, 0, -1.3], [1, 1, 0.5], 16);
  // Large curved AR-coated reflective optical dome over crimson sensor iris.
  opt.of("crystal").ball(0.56, 0x0c2438, [0, 0, -1.25], [1, 1, 0.52], 28);

  for (let i = 0; i < 4; i++) {
    k.at([0, 0, 0], [0, 0, Math.PI / 4 + (i * Math.PI) / 2], () => {
      // Exposed chrome hydraulic actuator struts & armored stabilizer fins.
      k.of("chrome").rod([0, 1.08, 0], [0, 2.65, 0.42], 0.075, PAINT.steel, 10);
      k.of("dark").cyl(0.11, 0.11, 0.65, PAINT.graphite, [0, 1.48, 0.12], [-0.25, 0, 0], 12);
      k.of("paint").slab([[-0.54, 0], [0.54, 0], [0.32, 1.65], [-0.74, 1.35]], 0.12, 0x5c6468, [0, 1.92, 0.42], [0, Math.PI / 2, 0], 0.03);
      k.of("gloss").box(0.16, 0.42, 0.54, PAINT.warn, [0, 2.25, 0.42], undefined, 0.03);
    });
  }
  k.both((s) => {
    k.of("chrome").cyl(0.07, 0.09, 1.35, PAINT.steel, [s * 0.36, -0.78, -1.55], [Math.PI / 2, 0, 0], 12);
    k.of("dark").box(0.22, 0.22, 0.55, PAINT.graphite, [s * 0.36, -0.78, -0.95], undefined, 0.04);
  });
  return { body: k.build(), optics: opt.build(), nozzles: [[0, 0, 1.34, 0.44]] };
}

/** High-detail automated Guardian Sentry Turret with hydraulic tripod, recoiling twin autocannons & AR camera dome. */
function sentry(): EnemyModel {
  const base = new Kit();
  // Heavy tripod legs with exposed chrome hydraulic leveling cylinders, anchor claws & power hoses.
  for (let i = 0; i < 3; i++) {
    base.at([0, 0, 0], [0, (i / 3) * Math.PI * 2, 0], () => {
      // Main structural armored leg strut.
      base.of("dark").rod([0, 1.05, 0.24], [0, 0.08, 1.12], 0.095, PAINT.slate, 12);
      base.of("paint").box(0.19, 0.62, 0.18, 0x767c7e, [0, 0.62, 0.62], [0.76, 0, 0], 0.04);
      // Exposed twin chrome hydraulic stabilization piston beside upper leg.
      base.of("dark").rod([0, 1.34, 0.3], [0, 0.88, 0.68], 0.045, PAINT.graphite, 10);
      base.of("chrome").rod([0, 0.94, 0.63], [0, 0.36, 1.04], 0.028, PAINT.steel, 10);
      // Armored articulated foot pad with hydraulic ground-anchor spikes.
      base.of("dark").cyl(0.22, 0.30, 0.12, PAINT.graphite, [0, 0.06, 1.12], undefined, 14);
      base.of("metal").cyl(0.14, 0.18, 0.14, PAINT.steel, [0, 0.14, 1.12], undefined, 12);
      base.of("brass").box(0.08, 0.08, 0.16, PAINT.brass, [0, 0.06, 1.32], undefined, 0.015);
      // Braided rubber hydraulic supply hose.
      base.of("rubber").pipe([[0.09, 1.28, 0.24], [0.16, 0.82, 0.58], [0.11, 0.22, 0.96]], 0.02, PAINT.ink, 8);
    });
  }
  // Ribbed central armored pedestal + triple chrome elevating rams + geared turret azimuth ring.
  base.of("gloss").cyl(0.28, 0.39, 1.08, 0x8d928f, [0, 0.92, 0], undefined, 20);
  base.of("dark").cyl(0.38, 0.36, 0.22, PAINT.graphite, [0, 0.42, 0], undefined, 18);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 3;
    base.of("chrome").cyl(0.036, 0.036, 0.72, PAINT.steel, [Math.cos(a) * 0.32, 1.22, Math.sin(a) * 0.32], undefined, 12);
    base.of("dark").cyl(0.056, 0.056, 0.36, PAINT.slate, [Math.cos(a) * 0.32, 0.96, Math.sin(a) * 0.32], undefined, 12);
  }
  base.of("dark").cyl(0.42, 0.36, 0.22, PAINT.graphite, [0, 1.54, 0], undefined, 24);
  base.of("chrome").torus(0.38, 0.035, PAINT.steel, [0, 1.65, 0], [Math.PI / 2, 0, 0], 28, 8);
  base.of("lit", 3.2).torus(0.36, 0.022, EYE, [0, 1.44, 0], [Math.PI / 2, 0, 0], 24, 6);

  // Armored multi-layered turret head + dorsal heat-sink louvers + radar ear + reflective optical dome + twin autocannons.
  const head = new Kit();
  const hOpt = new Kit();
  head.of("gloss").box(0.72, 0.56, 1.06, 0x909591, [0, 0.02, 0.08], undefined, 0.12);
  head.of("paint")
    .box(1.22, 0.38, 0.62, 0x5c6468, [0, 0.02, 0.12], undefined, 0.08)
    .box(0.74, 0.10, 0.38, PAINT.warn, [0, 0.31, 0.12], undefined, 0.025);
  // Sloped front reactive-armor glacis cheek plates & dorsal cooling radiator fins.
  head.both((s) => {
    head.of("paint").box(0.24, 0.44, 0.38, 0x72797a, [s * 0.32, 0.02, -0.34], [0, -s * 0.35, 0], 0.04);
  });
  for (let i = 0; i < 6; i++) {
    head.of("metal").box(0.56, 0.09, 0.025, PAINT.steel, [0, 0.31, 0.36 + i * 0.048], undefined, 0.005);
  }
  // Recessed armored optical visor shroud + glowing crimson scanner + large curved reflective AR sensor dome!
  head.of("dark").box(0.46, 0.24, 0.16, PAINT.ink, [0, 0.06, -0.44], undefined, 0.03);
  head.of("chrome").torus(0.145, 0.018, PAINT.steel, [0, 0.06, -0.49], undefined, 24, 8);
  head.of("lit", 6.2)
    .box(0.22, 0.042, 0.025, EYE, [0, 0.06, -0.49], undefined, 0)
    .torus(0.085, 0.012, EYE, [0, 0.06, -0.495], undefined, 18, 6);
  hOpt.of("crystal").ball(0.135, 0x0b263c, [0, 0.06, -0.485], [1.18, 0.92, 0.56], 26);

  // Articulated radar targeting dish with chrome tripod feed horn.
  head.of("chrome").rod([-0.46, 0.24, 0.24], [-0.58, 0.72, 0.30], 0.028, PAINT.steel, 10);
  head.of("gloss").lathe([[0, 0], [0.1, 0.02], [0.22, 0.07], [0.28, 0.14], [0.26, 0.15], [0.12, 0.05], [0, 0.03]], PAINT.ash, [-0.58, 0.70, 0.22], [Math.PI / 2 - 0.25, 0.22, 0], 20);
  head.of("brass").cyl(0.025, 0.035, 0.14, PAINT.brass, [-0.58, 0.72, 0.08], [Math.PI / 2 - 0.25, 0.22, 0], 10);

  // Twin heavy recoiling autocannons with perforated cooling shrouds, chrome hydraulic recoil buffers & muzzle brakes.
  head.both((s) => {
    head.of("dark").box(0.28, 0.32, 0.74, PAINT.slate, [s * 0.42, 0, -0.02], undefined, 0.05);
    head.of("brass").box(0.14, 0.18, 0.32, PAINT.brass, [s * 0.56, -0.04, 0.14], undefined, 0.02);
    // Main fluted gun barrel + ventilated shroud + chrome hydraulic recoil cylinder underneath.
    head.of("metal").cyl(0.058, 0.07, 1.38, 0x464c50, [s * 0.40, 0.02, -0.72], [Math.PI / 2, 0, 0], 16);
    head.of("dark").cyl(0.09, 0.095, 0.56, PAINT.graphite, [s * 0.40, 0.02, -0.58], [Math.PI / 2, 0, 0], 16);
    head.of("chrome")
      .cyl(0.024, 0.024, 0.85, PAINT.steel, [s * 0.40, -0.075, -0.62], [Math.PI / 2, 0, 0], 12)
      .torus(0.082, 0.015, PAINT.steel, [s * 0.40, 0.02, -0.88], undefined, 16, 6);
    // Slotted heavy muzzle brake.
    head.of("dark")
      .cyl(0.092, 0.088, 0.26, PAINT.graphite, [s * 0.40, 0.02, -1.34], [Math.PI / 2, 0, 0], 16)
      .box(0.19, 0.045, 0.06, PAINT.ink, [s * 0.40, 0.02, -1.32], undefined, 0.005);
  });

  return { body: base.build(), head: head.build(), headOptics: hOpt.build(), neck: 1.92, nozzles: [] };
}

/** High-detail 4-legged Armored Guardian Walker with multi-layer carapace, AR optical sensor dome & exposed chrome hydraulics. */
function walker(): EnemyModel {
  const body = new Kit();
  const opt = new Kit();

  // Multi-station armored spider-carapace hull in weathered tactical titanium-olive.
  body.of("gloss").loft(
    [
      { z: -1.16, pts: octagon(-0.32, 0.32, 1.24, 1.72, 0.14) },
      { z: -0.54, pts: octagon(-0.62, 0.62, 1.08, 1.98, 0.24) },
      { z: 0.56, pts: octagon(-0.66, 0.66, 1.08, 2.08, 0.26) },
      { z: 1.14, pts: octagon(-0.42, 0.42, 1.2, 1.84, 0.18) },
    ],
    0x6e7b72,
  );
  // Overlapping sloped dorsal armor hood, hazard stripes, and louvered heat-sink reactor deck.
  body.of("paint")
    .box(0.74, 0.22, 1.18, 0x4f5a54, [0, 2.08, 0.16], undefined, 0.06)
    .box(0.76, 0.05, 0.28, PAINT.warn, [0, 2.21, 0.06], undefined, 0.012);
  for (let i = 0; i < 6; i++) {
    body.of("metal").box(0.56, 0.08, 0.032, PAINT.steel, [0, 2.20, 0.32 + i * 0.085], [0.25, 0, 0], 0.005);
  }
  // Sloped armored reactive side skirts, twin rear thruster vents & antenna/sensor mast.
  body.both((s) => {
    body.of("paint").box(0.18, 0.34, 1.08, 0x5c6860, [s * 0.66, 1.62, 0.04], [0, 0, -s * 0.24], 0.04);
    body.of("dark").box(0.16, 0.14, 0.68, PAINT.slate, [s * 0.46, 2.0, 0.22], [0, 0, -s * 0.22], 0.03);
    // Heavy brass & chrome hip gimbal housings on body flanks.
    for (const z of [-0.48, 0.56]) {
      body.of("dark").cyl(0.22, 0.22, 0.18, PAINT.graphite, [s * 0.62, 1.46, z], [0, 0, Math.PI / 2], 16);
      body.of("brass").torus(0.20, 0.025, PAINT.brass, [s * 0.70, 1.46, z], [0, Math.PI / 2, 0], 18, 6);
    }
    // Rear exhaust vents.
    body.of("dark").cyl(0.11, 0.14, 0.24, PAINT.graphite, [s * 0.24, 1.56, 1.18], [Math.PI / 2, 0, 0], 12);
    body.of("lit", 3.0).cyl(0.08, 0.08, 0.04, SIGNAL.instrument, [s * 0.24, 1.56, 1.29], [Math.PI / 2, 0, 0], 10);
  });
  body.of("chrome").rod([0.34, 2.1, 0.64], [0.48, 2.98, 0.86], 0.022, PAINT.steel, 8);
  body.of("lit", 5).ball(0.04, EYE, [0.48, 3.01, 0.86], undefined, 8);

  // Deeply recessed armored optical face pod with curved AR sapphire central sensor dome & stereo rangefinder lenses!
  body.of("dark").box(0.62, 0.26, 0.20, PAINT.ink, [0, 1.58, -1.04], undefined, 0.035);
  body.of("paint").box(0.68, 0.07, 0.26, 0x4f5a54, [0, 1.74, -1.06], [0.16, 0, 0], 0.02);
  body.of("chrome").torus(0.13, 0.018, PAINT.steel, [0, 1.58, -1.12], undefined, 22, 8);
  body.of("lit", 6.5)
    .torus(0.075, 0.014, EYE, [0, 1.58, -1.12], undefined, 18, 6)
    .ball(0.04, EYE, [0, 1.58, -1.125], undefined, 12);
  opt.of("crystal").ball(0.125, 0x0b263c, [0, 1.58, -1.11], [1.05, 0.95, 0.56], 24);
  body.both((s) => {
    body.of("chrome").torus(0.055, 0.01, PAINT.steel, [s * 0.21, 1.58, -1.12], undefined, 16, 6);
    body.of("lit", 5.0).ball(0.028, EYE, [s * 0.21, 1.58, -1.13], undefined, 10);
    opt.of("crystal").ball(0.052, 0x0e2c44, [s * 0.21, 1.58, -1.12], [1, 1, 0.55], 16);
  });

  // Underslung heavy twin-rail autocannon with perforated barrel jacket, chrome recoil pistons & brass ammo feed.
  body.of("dark").box(0.42, 0.34, 0.78, PAINT.graphite, [0, 1.12, -0.34], undefined, 0.06);
  body.of("brass").box(0.18, 0.22, 0.36, PAINT.brass, [0.24, 1.12, -0.26], undefined, 0.025);
  body.both((s) => {
    body.of("metal").cyl(0.046, 0.058, 1.08, 0x454a4e, [s * 0.09, 1.24, -1.05], [Math.PI / 2, 0, 0], 14);
    body.of("chrome").cyl(0.02, 0.02, 0.72, PAINT.steel, [s * 0.09, 1.15, -0.92], [Math.PI / 2, 0, 0], 10);
  });
  body.of("dark").box(0.28, 0.16, 0.38, PAINT.slate, [0, 1.22, -0.96], undefined, 0.03);
  body.of("brass").torus(0.13, 0.022, PAINT.brass, [0, 1.22, -1.36], undefined, 18, 6);

  // Articulated upper femur with chamfered armor carapace, exposed twin chrome hydraulic cylinders & braided cables.
  const upper = new Kit();
  upper.of("dark").ball(0.19, PAINT.slate, [0, 0, 0], undefined, 16);
  upper.of("chrome").torus(0.15, 0.022, PAINT.steel, [0, 0, 0], [0, Math.PI / 2, 0], 18, 6);
  upper.of("gloss").box(0.22, 0.88, 0.26, 0x6e7b72, [0, -0.44, 0], undefined, 0.055);
  upper.of("paint").box(0.25, 0.42, 0.14, 0x4f5a54, [0, -0.34, 0.10], undefined, 0.035);
  // Exposed twin chrome hydraulic pistons & cylinder sleeves on both outer faces of femur!
  upper.both((s) => {
    upper.of("dark").cyl(0.044, 0.044, 0.44, PAINT.graphite, [s * 0.14, -0.26, -0.10], [0.08, 0, 0], 12);
    upper.of("chrome").cyl(0.025, 0.025, 0.74, PAINT.steel, [s * 0.14, -0.46, -0.12], [0.08, 0, 0], 12);
    upper.of("brass").torus(0.048, 0.012, PAINT.brass, [s * 0.14, -0.46, -0.11], [Math.PI / 2, 0, 0], 12, 6);
  });
  upper.of("rubber").pipe([[0.09, -0.06, 0.14], [0.14, -0.44, 0.18], [0.08, -0.84, 0.12]], 0.022, PAINT.ink, 8);
  // Heavy geared knee joint drum with chrome rotor cap & armored knee shield.
  upper.of("dark").cyl(0.15, 0.15, 0.26, PAINT.graphite, [0, -0.88, 0], [0, 0, Math.PI / 2], 16);
  upper.of("chrome").cyl(0.085, 0.085, 0.30, PAINT.steel, [0, -0.88, 0], [0, 0, Math.PI / 2], 14);
  upper.of("paint").box(0.22, 0.22, 0.12, PAINT.warn, [0, -0.88, -0.16], undefined, 0.03);

  // Articulated lower tibia with tapered armor shin, secondary chrome shock piston & splayed 3-toed mechanical claws.
  const lower = new Kit();
  lower.of("dark").rod([0, 0, 0], [0, -0.94, 0], 0.086, PAINT.slate, 12, 0.05);
  lower.of("gloss").box(0.21, 0.56, 0.20, 0x546058, [0, -0.34, 0.02], undefined, 0.045);
  // Exposed chrome shock-absorber piston running down the back of the lower leg.
  lower.of("dark").cyl(0.04, 0.04, 0.36, PAINT.graphite, [0, -0.22, 0.14], [-0.1, 0, 0], 12);
  lower.of("chrome").cyl(0.024, 0.024, 0.68, PAINT.steel, [0, -0.52, 0.11], [-0.1, 0, 0], 12);
  // Ankle gimbal + 3 splayed mechanical claw toes with rubberized traction pads.
  lower.of("dark").cyl(0.095, 0.13, 0.12, PAINT.graphite, [0, -0.91, 0], undefined, 12);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    lower.at([0, -0.93, 0], [0, a, 0], () => {
      lower.of("metal").box(0.075, 0.075, 0.24, PAINT.steel, [0, 0, 0.12], [0.22, 0, 0], 0.015);
      lower.of("rubber").box(0.085, 0.04, 0.12, PAINT.ink, [0, -0.025, 0.22], undefined, 0.01);
    });
  }

  return {
    body: body.build(),
    optics: opt.build(),
    leg: {
      upper: upper.build(),
      lower: lower.build(),
      hips: [
        [-0.64, 1.50, -0.48],
        [0.64, 1.50, -0.48],
        [-0.64, 1.50, 0.56],
        [0.64, 1.50, 0.56],
      ],
      thigh: 0.88,
    },
    nozzles: [],
  };
}

const BUILD: Readonly<Record<EnemyId, () => EnemyModel>> = {
  raider,
  corvette,
  drone,
  sentry,
  walker: () => {
    const glb = getWalkerGlb();
    if (glb) {
      let bodyMesh: THREE.Mesh | null = null;
      let headMesh: THREE.Mesh | null = null;
      let upperMesh: THREE.Mesh | null = null;
      let lowerMesh: THREE.Mesh | null = null;
      glb.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        if (o.name.includes("Body")) bodyMesh = o;
        else if (o.name.includes("Head")) headMesh = o;
        else if (o.name.includes("LegUpper")) upperMesh = o;
        else if (o.name.includes("LegLower")) lowerMesh = o;
      });
      if (bodyMesh && upperMesh && lowerMesh) {
        const bm = bodyMesh as THREE.Mesh;
        const hm = headMesh as THREE.Mesh | null;
        const um = upperMesh as THREE.Mesh;
        const lm = lowerMesh as THREE.Mesh;
        return {
          body: bm.geometry,
          bodyMat: bm.material,
          head: hm?.geometry,
          headMat: hm?.material,
          neck: hm ? 2.02 : undefined,
          leg: {
            upper: um.geometry,
            upperMat: um.material,
            lower: lm.geometry,
            lowerMat: lm.material,
            hips: [
              [-0.64, 1.50, -0.48],
              [0.64, 1.50, -0.48],
              [-0.64, 1.50, 0.56],
              [0.64, 1.50, 0.56],
            ],
            thigh: 0.88,
          },
          nozzles: [],
          sharedGlb: true,
        };
      }
    }
    return walker();
  },
};
export const enemyModel = (id: EnemyId): EnemyModel => BUILD[id]();

export interface EnemyRig {
  group: THREE.Group;
  head: THREE.Object3D | null;
  legs: { hip: THREE.Object3D; knee: THREE.Object3D; phase: number }[];
  model: EnemyModel;
}

/** One of them, ready to pose. Geometry is shared between all of a kind. */
export function rigEnemy(model: EnemyModel, lib: Library): EnemyRig {
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry, to: THREE.Object3D, mat: THREE.Material | THREE.Material[] = lib.prop) => {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = mat !== lib.lens && mat !== lib.canopy;
    to.add(m);
    return m;
  };
  add(model.body, group, model.bodyMat ?? lib.prop);
  if (model.optics) add(model.optics, group, lib.lens);
  if (model.canopy) add(model.canopy, group, lib.canopy);
  let head: THREE.Object3D | null = null;
  if (model.head) {
    head = new THREE.Object3D();
    head.position.y = model.neck!;
    add(model.head, head, model.headMat ?? lib.prop);
    if (model.headOptics) add(model.headOptics, head, lib.lens);
    group.add(head);
  }
  const legs = (model.leg?.hips ?? []).map((h, i) => {
    const hip = new THREE.Object3D();
    hip.position.set(...h);
    hip.rotation.order = "YXZ";
    hip.rotation.y = Math.atan2(h[0], h[2] * 1.5);
    add(model.leg!.upper, hip, model.leg!.upperMat ?? lib.prop);
    const knee = new THREE.Object3D();
    knee.position.y = -model.leg!.thigh;
    add(model.leg!.lower, knee, model.leg!.lowerMat ?? lib.prop);
    hip.add(knee);
    group.add(hip);
    return { hip, knee, phase: i === 0 || i === 3 ? 0 : Math.PI };
  });
  return { group, head, legs, model };
}

export function disposeEnemy(m: EnemyModel): void {
  if (m.sharedGlb) return;
  for (const g of [m.body, m.optics, m.canopy, m.head, m.headOptics, m.leg?.upper, m.leg?.lower]) g?.dispose();
}
