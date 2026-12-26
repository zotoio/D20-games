import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { PAINT, SIGNAL } from "../../content/palette.ts";
import { Kit, octagon } from "../kit.ts";
import type { Library } from "../materials.ts";
import { crystal, dim } from "./forms.ts";
import { clutter } from "./ships/parts.ts";

const AMBER = SIGNAL.instrument;

/** The rover's body, front towards -z. Wheels are apart so they can turn. */
export function roverBody(): THREE.BufferGeometry {
  const k = new Kit();
  k.of("dark").box(1.5, 0.3, 3.7, PAINT.slate, [0, 0.72, 0], undefined, 0.06);
  k.of("paint").loft([
    { z: -2.15, pts: octagon(-0.62, 0.62, 0.72, 1.05, 0.12) },
    { z: -1.5, pts: octagon(-0.85, 0.85, 0.68, 1.3, 0.2) },
    { z: 1.9, pts: octagon(-0.85, 0.85, 0.68, 1.25, 0.18) },
  ], PAINT.bone);
  // An open cage, two seats and a pair of racks behind.
  k.of("metal");
  k.both((s) => k.pipe([[s * 0.8, 1.2, -1.2], [s * 0.72, 2.2, -0.55], [s * 0.72, 2.3, 0.55], [s * 0.8, 1.2, 0.95]], 0.045, PAINT.ochre).rod([s * 0.8, 1.25, -1.2], [s * 0.8, 1.25, 0.95], 0.03, PAINT.steel).rod([s * 0.74, 2.25, 0], [s * 0.82, 1.2, 0], 0.03, PAINT.ochre));
  k.rod([-0.72, 2.2, -0.55], [0.72, 2.2, -0.55], 0.04, PAINT.ochre).rod([-0.72, 2.3, 0.55], [0.72, 2.3, 0.55], 0.04, PAINT.ochre);
  k.both((s) => {
    k.of("cloth").box(0.5, 0.12, 0.5, PAINT.clay, [s * 0.38, 1.26, 0.1], undefined, 0.04).box(0.5, 0.62, 0.12, PAINT.clay, [s * 0.38, 1.6, 0.42], [0.16, 0, 0], 0.05);
    k.of("lit", 12).cyl(0.09, 0.09, 0.03, 0xfff0d2, [s * 0.52, 0.98, -2.05], [Math.PI / 2, 0, 0], 14);
    k.of("lit", 4).box(0.2, 0.05, 0.02, SIGNAL.hostile, [s * 0.6, 1.02, 1.93], undefined, 0);
    k.of("paint").box(0.6, 0.62, 0.9, PAINT.ash, [s * 0.42, 1.55, 1.4], undefined, 0.05).of("dark").box(0.62, 0.06, 0.92, PAINT.slate, [s * 0.42, 1.5, 1.4], undefined, 0.02);
    for (const z of [-1.35, 0, 1.35]) k.of("metal").rod([s * 0.7, 0.72, z], [s * 1.12, 0.5, z], 0.05, PAINT.steel).of("paint").box(0.44, 0.05, 0.98, PAINT.ochre, [s * 1.12, 1.06, z], undefined, 0.02);
  });
  k.of("dark").box(1.3, 0.24, 0.3, PAINT.graphite, [0, 1.36, -1.05], [0.3, 0, 0], 0.05).of("lit", 1.4).box(0.5, 0.1, 0.01, AMBER, [0.3, 1.43, -0.92], [-0.4, 0, 0], 0);
  k.of("metal").rod([-0.62, 1.3, 1.75], [-0.62, 3, 1.85], 0.018, PAINT.steel, 5).torus(0.16, 0.02, PAINT.ink, [-0.38, 1.5, -0.72], [0.9, 0, 0], 18);
  return k.build();
}
export const ROVER_WHEELS: readonly (readonly [number, number, number])[] = [[-1.12, 0.5, -1.35], [1.12, 0.5, -1.35], [-1.12, 0.5, 0], [1.12, 0.5, 0], [-1.12, 0.5, 1.35], [1.12, 0.5, 1.35]];
export function roverWheel(): THREE.BufferGeometry {
  const k = new Kit();
  const turn: [number, number, number] = [0, 0, Math.PI / 2];
  k.of("rubber").cyl(0.46, 0.46, 0.34, PAINT.ink, [0, 0, 0], turn, 24);
  for (let i = 0; i < 16; i++) k.at([0, 0, 0], [(i / 16) * Math.PI * 2, 0, 0], () => k.box(0.36, 0.07, 0.09, 0x33302c, [0, 0.47, 0], [0, 0.3, 0], 0.01));
  k.of("metal").cyl(0.27, 0.27, 0.36, PAINT.steel, [0, 0, 0], turn, 16).cyl(0.1, 0.1, 0.4, PAINT.ochre, [0, 0, 0], turn, 10);
  return k.build();
}

/** A ship with its back broken, `length` metres long along z. Cut lines show what its panels hide. */
export function hulk(length: number): THREE.BufferGeometry {
  const k = new Kit();
  const rng = new SeededRng(77);
  const L = length;
  const skin = 0x6b6258;
  k.of("dark").cyl(1.1, 1.1, L, PAINT.graphite, [0, 0, 0], [Math.PI / 2, 0, 0], 10);
  const n = Math.round(L / 4);
  for (let i = 0; i <= n; i++) {
    const z = -L / 2 + (i * L) / n;
    const r = 5 * (0.62 + 0.38 * Math.sin((i / n) * Math.PI));
    k.of("dark").torus(r, 0.2, PAINT.slate, [rng.range(-0.3, 0.3), rng.range(-0.3, 0.3), z], [rng.range(-0.06, 0.06), rng.range(-0.06, 0.06), 0], 16, 5);
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * Math.PI * 2;
      if (i < n && rng.chance(0.62)) k.of("paint").box(r * 0.76, 0.14, (L / n) * rng.range(0.7, 0.98), dim(skin, rng.range(0.6, 1.15)), [Math.cos(a) * r, Math.sin(a) * r, z + L / n / 2], [rng.range(-0.08, 0.08), 0, a + Math.PI / 2 + rng.range(-0.12, 0.12)], 0.03);
      if (j % 2 === 0) k.of("metal").rod([0, 0, z], [Math.cos(a) * r, Math.sin(a) * r, z], 0.07, 0x5a4a3c, 5);
    }
  }
  for (let i = 0; i < 9; i++) {
    const z = rng.range(-L * 0.45, L * 0.45);
    k.of("paint").box(rng.range(1, 2.6), rng.range(1, 2.2), rng.range(1.4, 3.6), dim(skin, rng.range(0.5, 0.9)), [rng.range(-2, 2), rng.range(-2, 2), z], [rng.next(), rng.next(), rng.next()], 0.08);
  }
  // The bridge and one engine still hang on.
  k.of("paint").loft([{ z: -L / 2 - 6, pts: octagon(-1.6, 1.6, -1, 1, 0.5) }, { z: -L / 2 + 1, pts: octagon(-3.4, 3.4, -2, 2.4, 0.9) }], skin);
  k.of("crystal").box(4.4, 0.8, 0.3, 0x0d1012, [0, 1.3, -L / 2 - 2.4], [0.4, 0, 0]);
  k.of("metal").lathe([[1.4, -2], [1.7, -0.5], [2.4, 1.6], [2.3, 1.6], [1.5, -0.6]], 0x4c453d, [1.8, 0.6, L / 2 + 1.6], [Math.PI / 2, 0.3, 0], 20);
  k.of("lit", 4).ball(0.12, AMBER, [0, 5.3, -L * 0.2], undefined, 6);
  clutter(k, [0, 0, 0], [0, 0, 0], 5, L * 0.8, 24, 9, skin);
  return k.build();
}

/** A plate marked for cutting, about a metre across, lying flat. */
export function wreckPanel(): THREE.BufferGeometry {
  const k = new Kit();
  k.of("paint").box(1.1, 0.16, 0.9, 0x7a6d5c, [0, 0, 0], [0.06, 0, 0.1], 0.03).box(0.9, 0.02, 0.06, PAINT.warn, [0, 0.1, 0.26], [0.06, 0, 0.1], 0).box(0.9, 0.02, 0.06, PAINT.warn, [0, 0.1, -0.26], [0.06, 0, 0.1], 0);
  k.of("dark").box(0.5, 0.3, 0.4, PAINT.graphite, [0.1, -0.1, 0], [0, 0.4, 0]);
  k.of("metal").rod([-0.5, 0, 0.3], [-0.7, 0.5, 0.4], 0.02, 0x744a30, 4).rod([0.4, 0, -0.3], [0.6, 0.35, -0.6], 0.02, 0x744a30, 4);
  k.of("lit", 1.6).box(0.12, 0.02, 0.03, AMBER, [-0.3, 0.115, 0], [0.06, 0, 0.1], 0);
  return k.build();
}

/** A drum of supplies and a tank of fuel under a beacon. */
export function cache(): THREE.BufferGeometry {
  const k = new Kit();
  k.of("paint").box(1.3, 0.8, 0.9, PAINT.ochre, [0, 0.45, 0], undefined, 0.06);
  k.of("gloss").cyl(0.36, 0.36, 1.3, PAINT.bone, [0, 1.05, -0.1], [0, 0, Math.PI / 2], 18);
  k.of("dark").box(0.08, 0.9, 0.94, PAINT.slate, [-0.4, 0.46, 0]).box(0.08, 0.9, 0.94, PAINT.slate, [0.4, 0.46, 0]);
  k.of("metal").rod([0.5, 0.8, 0.3], [0.5, 3.4, 0.3], 0.03, PAINT.steel, 6);
  k.of("lit", 10).ball(0.09, SIGNAL.resource, [0.5, 3.45, 0.3], undefined, 8);
  return k.build();
}

/** Loose cargo, half a metre across. Its colour comes from what it is. */
export function chunk(): THREE.BufferGeometry {
  const k = new Kit();
  k.of("crystal", 0.7);
  for (let i = 0; i < 5; i++) crystal(k, [0, 0, 0], [i * 1.3, i * 2.1, i * 0.7], 0.09, 0.32, 5, 0xffffff);
  return k.build();
}

/** Glow of the muzzle and charge cells of a held tool. They sit half a metre from the eye, where more would dazzle. */
const HELD_GLOW = 1.6;

export interface ToolRig {
  group: THREE.Group;
  /** Animated forward slide or plasma focus assembly for subtle recoil/heat motion. */
  slide: THREE.Object3D;
  /** Distance forward along -z from grip origin to barrel muzzle tip. */
  muzzleZ: number;
  dispose(): void;
}

/** Pressurized EVA gloved right hand & forearm sleeve, shown ONLY in first-person view. */
export function fpSleeve(lib: Library): { group: THREE.Group; dispose(): void } {
  const k = new Kit();
  // Pressurized multi-layer cloth forearm with corrugated wrist bellows & locking disconnect collar.
  k.of("cloth")
    .rod([0.022, -0.155, 0.175], [0.138, -0.33, 0.52], 0.062, 0xc9bea8, 16, 0.084)
    .box(0.094, 0.088, 0.112, 0xb8aa90, [0.004, -0.118, 0.112], [0.28, 0, 0], 0.032);
  // Articulated armoured knuckle guard & rubberized grip fingers wrapping around handle.
  k.of("rubber")
    .box(0.086, 0.028, 0.068, PAINT.slate, [0.002, -0.084, 0.088], [0.26, 0, 0], 0.01)
    .box(0.082, 0.068, 0.042, PAINT.graphite, [0.004, -0.128, 0.062], [0.28, 0, 0], 0.014)
    .box(0.03, 0.056, 0.034, PAINT.slate, [-0.042, -0.095, 0.086], [0.42, 0.25, -0.25], 0.01);
  // Corrugated fabric pressure folds along forearm.
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    k.of("rubber").torus(0.065 + t * 0.012, 0.007, PAINT.slate, [0.048 + t * 0.05, -0.195 - t * 0.07, 0.255 + t * 0.135], [0.5, 0.35, 0], 18, 6);
  }
  // Machined anodized wrist disconnect ring + chrome quick-latch & braided umbilical hose.
  k.of("dark").torus(0.066, 0.014, PAINT.slate, [0.034, -0.172, 0.215], [0.5, 0.35, 0], 20, 8);
  k.of("chrome").torus(0.069, 0.006, PAINT.steel, [0.041, -0.181, 0.232], [0.5, 0.35, 0], 20, 6);
  k.of("paint").box(0.034, 0.022, 0.046, PAINT.clay, [0.064, -0.21, 0.31], [0.45, 0.3, -0.35], 0.006);
  k.of("rubber").pipe([[0.022, -0.048, 0.165], [0.056, -0.16, 0.26], [0.105, -0.34, 0.32]], 0.014, PAINT.ink, 8);
  const g = k.build();
  const mesh = new THREE.Mesh(g, lib.prop);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(mesh);
  return { group, dispose: () => g.dispose() };
}

/** Held in the right hand, muzzle towards -z. High-detail industrial Plasma Mining Lance with optics, cooling fins & capacitor cell. */
export function cutterRig(lib: Library): ToolRig {
  const body = new Kit();
  const slideKit = new Kit();
  const optics = new Kit();

  // Heavy machined lower anodized receiver + chamfered ceramic upper cowling + ochre hazard collar.
  body.of("dark").box(0.082, 0.084, 0.38, PAINT.slate, [0, -0.018, -0.015], undefined, 0.018);
  body.of("gloss").box(0.09, 0.068, 0.33, PAINT.bone, [0, 0.028, 0.005], undefined, 0.02);
  body.of("paint").box(0.096, 0.042, 0.115, PAINT.ochre, [0, 0.034, -0.082], undefined, 0.012);
  // Machined rear bulkhead cap with pressure vent & charging status LEDs.
  body.of("dark").box(0.072, 0.072, 0.04, PAINT.graphite, [0, 0.006, 0.185], undefined, 0.012);
  body.of("chrome").cyl(0.016, 0.016, 0.022, PAINT.steel, [0, 0.024, 0.205], [Math.PI / 2, 0, 0], 14);
  body.of("lit", 2.2)
    .box(0.022, 0.006, 0.004, SIGNAL.friendly, [-0.018, 0.046, 0.206], undefined, 0)
    .box(0.022, 0.006, 0.004, AMBER, [0.018, 0.046, 0.206], undefined, 0);

  // Top Picatinny rail + precision optical thermal rangefinder scope with reflective AR lenses.
  body.of("dark").box(0.036, 0.014, 0.22, PAINT.graphite, [0, 0.068, -0.015], undefined, 0.004);
  for (let i = 0; i < 9; i++) body.of("metal").box(0.038, 0.005, 0.012, PAINT.steel, [0, 0.076, 0.075 - i * 0.022], undefined, 0.001);
  // Scope body, twin clamp rings, elevation turret & lens hood.
  body.of("dark")
    .cyl(0.017, 0.017, 0.105, PAINT.graphite, [0, 0.098, -0.045], [Math.PI / 2, 0, 0], 18)
    .cyl(0.022, 0.017, 0.036, PAINT.slate, [0, 0.098, -0.108], [Math.PI / 2, 0, 0], 18)
    .box(0.024, 0.022, 0.016, PAINT.slate, [0, 0.082, -0.012], undefined, 0.003)
    .box(0.024, 0.022, 0.016, PAINT.slate, [0, 0.082, -0.076], undefined, 0.003);
  body.of("chrome")
    .cyl(0.008, 0.008, 0.014, PAINT.steel, [0, 0.118, -0.045], undefined, 12)
    .torus(0.021, 0.003, PAINT.steel, [0, 0.098, -0.125], undefined, 18, 6);
  body.of("lit", 1.8).box(0.012, 0.005, 0.004, SIGNAL.friendly, [0, 0.098, 0.008], undefined, 0);
  // Reflective AR optical glass lenses inside front & rear of scope.
  optics.of("crystal").ball(0.019, 0x0e2a40, [0, 0.098, -0.12], [1, 1, 0.35], 18).ball(0.014, 0x0e2a40, [0, 0.098, 0.004], [1, 1, 0.3], 16);

  // Side cooling heat-sink louvers on both flanks + brass thermal conduit.
  body.both((s) => {
    for (let i = 0; i < 6; i++) {
      body.of("metal").box(0.014, 0.034, 0.012, PAINT.steel, [s * 0.047, 0.012, -0.018 - i * 0.022], [0.22, 0, 0], 0.002);
    }
    body.of("brass").pipe([[s * 0.04, -0.034, 0.06], [s * 0.048, -0.034, -0.08], [s * 0.042, -0.02, -0.22]], 0.006, PAINT.brass, 8);
  });

  // Left-side quick-release Plasma Capacitor Cell with brass retaining rings, clear gauge & amber charge core.
  body.of("dark").cyl(0.029, 0.029, 0.145, PAINT.graphite, [-0.056, -0.014, 0.042], [Math.PI / 2, 0, 0], 18);
  body.of("brass")
    .torus(0.031, 0.0055, PAINT.brass, [-0.056, -0.014, -0.01], undefined, 18, 6)
    .torus(0.031, 0.0055, PAINT.brass, [-0.056, -0.014, 0.095], undefined, 18, 6)
    .cyl(0.022, 0.028, 0.018, PAINT.brass, [-0.056, -0.014, -0.036], [Math.PI / 2, 0, 0], 16);
  body.of("lit", HELD_GLOW).box(0.008, 0.016, 0.098, AMBER, [-0.082, -0.014, 0.042], undefined, 0);
  optics.of("crystal").box(0.006, 0.022, 0.106, 0x162a36, [-0.086, -0.014, 0.042], undefined, 0.002);

  // Ergonomic angled rubberized grip, contoured trigger guard, curved trigger & under-barrel stabilizer.
  body.of("rubber").box(0.054, 0.168, 0.066, PAINT.ink, [0, -0.118, 0.095], [0.3, 0, 0], 0.018);
  body.of("dark")
    .box(0.06, 0.016, 0.072, PAINT.slate, [0, -0.194, 0.118], [0.3, 0, 0], 0.005)
    .box(0.024, 0.01, 0.092, PAINT.graphite, [0, -0.095, 0.018], undefined, 0.003)
    .box(0.024, 0.05, 0.012, PAINT.graphite, [0, -0.072, -0.026], [-0.25, 0, 0], 0.003)
    .box(0.072, 0.066, 0.175, PAINT.slate, [0, -0.028, -0.235], undefined, 0.016);
  body.of("chrome").box(0.008, 0.032, 0.01, PAINT.steel, [0, -0.07, 0.035], [0.35, 0, 0], 0.002);

  // Forward reciprocating Plasma Focusing Lance assembly (animated slight recoil/heat motion on fire).
  slideKit.of("metal").cyl(0.019, 0.026, 0.275, 0x52565a, [0, 0.004, -0.355], [Math.PI / 2, 0, 0], 18);
  slideKit.of("chrome").cyl(0.012, 0.015, 0.29, PAINT.steel, [0, 0.004, -0.365], [Math.PI / 2, 0, 0], 14);
  slideKit.both((s) => {
    slideKit.of("dark").box(0.015, 0.024, 0.235, PAINT.graphite, [s * 0.036, 0.004, -0.345], undefined, 0.005);
    slideKit.of("chrome").rod([s * 0.036, 0.004, -0.215], [s * 0.036, 0.004, -0.49], 0.006, PAINT.steel, 10);
    slideKit.of("brass").box(0.01, 0.012, 0.042, PAINT.brass, [s * 0.036, 0.02, -0.465], undefined, 0.002);
  });
  // Four precision brass induction focusing coils & radial cooling vanes.
  for (const [z, r] of [[-0.265, 0.038], [-0.325, 0.036], [-0.385, 0.033], [-0.445, 0.029]] as const) {
    slideKit.of("brass").torus(r, 0.0065, PAINT.brass, [0, 0.004, z], undefined, 22, 8);
    slideKit.of("dark").torus(r - 0.005, 0.004, PAINT.graphite, [0, 0.004, z + 0.015], undefined, 18, 6);
  }
  // Glowing tungsten plasma emitter core & reflective focusing lens dome at muzzle.
  slideKit.of("lit", HELD_GLOW).cyl(0.012, 0.012, 0.012, 0xffaa42, [0, 0.004, -0.488], [Math.PI / 2, 0, 0], 16);
  const muzzleLens = new Kit();
  muzzleLens.of("crystal").ball(0.017, 0x1c384e, [0, 0.004, -0.494], [1, 1, 0.45], 18);

  const gBody = body.build();
  const gSlide = slideKit.build();
  const gOptics = optics.build();
  const gMuzzleLens = muzzleLens.build();

  const group = new THREE.Group();
  const mBody = new THREE.Mesh(gBody, lib.prop);
  const mOptics = new THREE.Mesh(gOptics, lib.lens);
  const slide = new THREE.Group();
  const mSlide = new THREE.Mesh(gSlide, lib.prop);
  const mMuzzleLens = new THREE.Mesh(gMuzzleLens, lib.lens);
  slide.add(mSlide, mMuzzleLens);
  for (const m of [mBody, mOptics, mSlide, mMuzzleLens]) {
    m.castShadow = false;
    m.receiveShadow = true;
  }
  group.add(mBody, mOptics, slide);
  return {
    group,
    slide,
    muzzleZ: 0.51,
    dispose() {
      for (const g of [gBody, gSlide, gOptics, gMuzzleLens]) g.dispose();
    },
  };
}

/** Held in the right hand, muzzle towards -z. Distinct tactical Pulse Carbine with dual-stage rail barrel & AR optical scope. */
export function pulseRig(lib: Library): ToolRig {
  const body = new Kit();
  const slideKit = new Kit();
  const optics = new Kit();

  // Sleek anodized gunmetal & titanium tactical carbine receiver with chamfered upper shroud.
  body.of("dark").box(0.068, 0.088, 0.42, PAINT.graphite, [0, -0.01, -0.04], undefined, 0.014);
  body.of("paint").box(0.074, 0.052, 0.36, 0x45505a, [0, 0.032, -0.035], undefined, 0.014);
  body.of("gloss").box(0.078, 0.026, 0.14, 0xcfd6dc, [0, 0.04, -0.14], undefined, 0.008);
  // Compact skeletonized buttstock & cheek rest extending aft toward shoulder.
  body.of("dark")
    .box(0.044, 0.028, 0.18, PAINT.slate, [0, 0.028, 0.24], undefined, 0.006)
    .box(0.046, 0.095, 0.034, PAINT.graphite, [0, -0.012, 0.325], undefined, 0.01);
  body.of("rubber").box(0.048, 0.098, 0.018, PAINT.ink, [0, -0.012, 0.344], undefined, 0.006);
  body.of("metal").rod([0, -0.042, 0.16], [0, -0.048, 0.315], 0.01, PAINT.steel, 8);

  // Full-length milled Picatinny upper rail & elevated magnified holographic/optical rifle scope.
  body.of("dark").box(0.034, 0.012, 0.36, PAINT.ink, [0, 0.064, -0.065], undefined, 0.003);
  for (let i = 0; i < 14; i++) body.of("metal").box(0.036, 0.005, 0.012, PAINT.steel, [0, 0.071, 0.095 - i * 0.024], undefined, 0.001);
  // Precision machined tactical scope with cantilevered mount, windage/elevation turrets, and sapphire AR lenses!
  body.of("dark")
    .box(0.024, 0.03, 0.022, PAINT.slate, [0, 0.084, 0.005], undefined, 0.004)
    .box(0.024, 0.03, 0.022, PAINT.slate, [0, 0.084, -0.085], undefined, 0.004)
    .cyl(0.018, 0.018, 0.155, PAINT.graphite, [0, 0.108, -0.045], [Math.PI / 2, 0, 0], 20)
    .cyl(0.025, 0.018, 0.044, PAINT.slate, [0, 0.108, -0.14], [Math.PI / 2, 0, 0], 20)
    .cyl(0.022, 0.018, 0.032, PAINT.slate, [0, 0.108, 0.042], [Math.PI / 2, 0, 0], 20);
  body.of("chrome")
    .cyl(0.009, 0.009, 0.016, PAINT.steel, [0, 0.13, -0.045], undefined, 12)
    .cyl(0.008, 0.008, 0.016, PAINT.steel, [0.022, 0.108, -0.045], [0, 0, Math.PI / 2], 12)
    .torus(0.024, 0.0032, PAINT.steel, [0, 0.108, -0.16], undefined, 20, 6);
  body.of("lit", 2.2).box(0.012, 0.004, 0.004, 0x58e2ff, [0, 0.108, 0.058], undefined, 0);
  optics.of("crystal")
    .ball(0.022, 0x0b2c44, [0, 0.108, -0.154], [1, 1, 0.35], 20)
    .ball(0.019, 0x0b2c44, [0, 0.108, 0.054], [1, 1, 0.3], 18);

  // Detachable forward-canted Pulse Energy Magazine with cyan charge cells & anodized ribs.
  body.of("dark").box(0.046, 0.145, 0.078, PAINT.slate, [0, -0.108, -0.115], [-0.18, 0, 0], 0.008);
  body.of("metal").box(0.05, 0.024, 0.082, PAINT.steel, [0, -0.172, -0.128], [-0.18, 0, 0], 0.004);
  body.both((s) => {
    for (let i = 0; i < 4; i++) {
      body.of("lit", HELD_GLOW).box(0.005, 0.012, 0.046, 0x52dcff, [s * 0.025, -0.075 - i * 0.022, -0.11 - i * 0.004], [-0.18, 0, 0], 0);
    }
  });

  // Ergonomic pistol grip, trigger guard & angled under-barrel foregrip + laser target designator.
  body.of("rubber").box(0.052, 0.165, 0.064, PAINT.ink, [0, -0.118, 0.095], [0.28, 0, 0], 0.016);
  body.of("dark")
    .box(0.024, 0.01, 0.09, PAINT.graphite, [0, -0.094, 0.018], undefined, 0.003)
    .box(0.024, 0.048, 0.012, PAINT.graphite, [0, -0.07, -0.026], [-0.25, 0, 0], 0.003)
    .box(0.044, 0.095, 0.046, PAINT.graphite, [0, -0.086, -0.32], [-0.22, 0, 0], 0.012)
    .box(0.042, 0.032, 0.11, PAINT.slate, [0, -0.046, -0.42], undefined, 0.008);
  body.of("chrome").box(0.008, 0.03, 0.01, PAINT.steel, [0, -0.068, 0.034], [0.35, 0, 0], 0.002);
  optics.of("crystal").ball(0.01, 0x163c50, [0, -0.046, -0.476], [1, 1, 0.4], 14);

  // Ventilated forward barrel handguard shroud with cooling ports & side rail strips.
  body.of("dark").box(0.068, 0.076, 0.25, PAINT.slate, [0, 0.008, -0.36], undefined, 0.014);
  body.both((s) => {
    for (let i = 0; i < 6; i++) {
      body.of("metal").box(0.008, 0.028, 0.016, PAINT.steel, [s * 0.036, 0.018, -0.26 - i * 0.034], undefined, 0.002);
    }
    body.of("lit", HELD_GLOW).box(0.005, 0.008, 0.18, 0x52dcff, [s * 0.035, -0.012, -0.355], undefined, 0);
  });

  // Reciprocating bolt carrier + twin-stage fluted chrome railgun barrel & slotted muzzle brake.
  slideKit.of("chrome")
    .box(0.012, 0.026, 0.09, PAINT.steel, [0.036, 0.018, 0.02], undefined, 0.003)
    .cyl(0.015, 0.018, 0.25, PAINT.steel, [0, 0.014, -0.565], [Math.PI / 2, 0, 0], 18)
    .cyl(0.01, 0.01, 0.22, PAINT.steel, [0, -0.014, -0.54], [Math.PI / 2, 0, 0], 14);
  slideKit.of("dark")
    .box(0.034, 0.044, 0.085, PAINT.graphite, [0, 0.006, -0.665], undefined, 0.006)
    .box(0.038, 0.012, 0.016, PAINT.ink, [0, 0.014, -0.65], undefined, 0.002)
    .box(0.038, 0.012, 0.016, PAINT.ink, [0, 0.014, -0.68], undefined, 0.002);
  slideKit.of("lit", HELD_GLOW).cyl(0.011, 0.011, 0.01, 0x6ce8ff, [0, 0.014, -0.71], [Math.PI / 2, 0, 0], 14);

  const gBody = body.build();
  const gSlide = slideKit.build();
  const gOptics = optics.build();

  const group = new THREE.Group();
  const mBody = new THREE.Mesh(gBody, lib.prop);
  const mOptics = new THREE.Mesh(gOptics, lib.lens);
  const slide = new THREE.Group();
  const mSlide = new THREE.Mesh(gSlide, lib.prop);
  slide.add(mSlide);
  for (const m of [mBody, mOptics, mSlide]) {
    m.castShadow = false;
    m.receiveShadow = true;
  }
  group.add(mBody, mOptics, slide);
  return {
    group,
    slide,
    muzzleZ: 0.72,
    dispose() {
      for (const g of [gBody, gSlide, gOptics]) g.dispose();
    },
  };
}

/** Legacy geometry export retained for compatibility; prefer `cutterRig` / `pulseRig`. */
export function cutter(): THREE.BufferGeometry {
  const k = new Kit();
  k.of("dark").box(0.082, 0.084, 0.38, PAINT.slate, [0, -0.018, -0.015], undefined, 0.018);
  k.of("gloss").box(0.09, 0.068, 0.33, PAINT.bone, [0, 0.028, 0.005], undefined, 0.02);
  k.of("metal").cyl(0.019, 0.026, 0.275, 0x52565a, [0, 0.004, -0.355], [Math.PI / 2, 0, 0], 18);
  return k.build();
}
