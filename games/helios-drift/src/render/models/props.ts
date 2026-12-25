import { SeededRng } from "@demos/core";
import type * as THREE from "three";
import { PAINT, SIGNAL } from "../../content/palette.ts";
import { Kit, octagon } from "../kit.ts";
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

/** Held in the right hand, muzzle towards -z. Industrial plasma mining lance with focus coils and capacitor cell. */
export function cutter(): THREE.BufferGeometry {
  const k = new Kit();
  // Machined lower chassis and chamfered two-tone upper shroud.
  k.of("dark").box(0.076, 0.078, 0.36, PAINT.slate, [0, -0.016, -0.02], undefined, 0.016);
  k.of("paint").box(0.084, 0.066, 0.32, PAINT.bone, [0, 0.026, 0.005], undefined, 0.018);
  k.of("paint").box(0.088, 0.036, 0.11, PAINT.ochre, [0, 0.034, -0.075], undefined, 0.01);
  // Top optical rail & compact rangefinder sight.
  k.of("dark").box(0.034, 0.018, 0.19, PAINT.graphite, [0, 0.068, -0.02], undefined, 0.005);
  k.of("metal").box(0.026, 0.024, 0.042, PAINT.steel, [0, 0.082, -0.06], undefined, 0.004);
  k.of("lit", 1.3).box(0.014, 0.008, 0.006, SIGNAL.friendly, [0, 0.082, -0.038], undefined, 0);
  // Side cooling louvers and replaceable capacitor drum with charge strip.
  k.of("dark");
  for (let i = 0; i < 4; i++) k.box(0.09, 0.008, 0.024, PAINT.ink, [0, 0.018 - i * 0.014, -0.01 - i * 0.028], undefined, 0.002);
  k.of("dark").cyl(0.026, 0.026, 0.125, PAINT.graphite, [-0.048, -0.012, 0.045], [Math.PI / 2, 0, 0], 14);
  k.of("metal").torus(0.028, 0.0045, PAINT.brass, [-0.048, -0.012, 0.01], undefined, 14).torus(0.028, 0.0045, PAINT.brass, [-0.048, -0.012, 0.08], undefined, 14);
  k.of("lit", 1.9).box(0.006, 0.014, 0.085, AMBER, [-0.072, -0.012, 0.045], undefined, 0);
  // Ergonomic grip, trigger guard, and under-barrel stabilizer block.
  k.of("dark").box(0.056, 0.16, 0.068, PAINT.graphite, [0, -0.115, 0.095], [0.28, 0, 0], 0.015).box(0.066, 0.062, 0.16, PAINT.slate, [0, -0.026, -0.23], undefined, 0.016);
  // Twin magnetic containment rails flanking the central tungsten focusing barrel & brass induction rings.
  k.of("metal").cyl(0.017, 0.024, 0.25, 0x4c4a48, [0, 0.002, -0.35], [Math.PI / 2, 0, 0], 14);
  k.both((s) => {
    k.of("dark").box(0.012, 0.018, 0.21, PAINT.graphite, [s * 0.032, 0.002, -0.34], undefined, 0.004);
    k.of("metal").rod([s * 0.032, 0.002, -0.22], [s * 0.032, 0.002, -0.455], 0.0055, PAINT.steel, 6);
  });
  k.of("metal").torus(0.034, 0.0065, PAINT.brass, [0, 0.002, -0.28], undefined, 18).torus(0.031, 0.006, PAINT.brass, [0, 0.002, -0.35], undefined, 18).torus(0.027, 0.0055, PAINT.brass, [0, 0.002, -0.415], undefined, 18);
  k.of("lit", 2.2).cyl(0.012, 0.012, 0.01, 0xffb04a, [0, 0.002, -0.476], [Math.PI / 2, 0, 0], 12);
  // Braided umbilical power conduit.
  k.of("rubber").pipe([[0.022, -0.045, 0.165], [0.052, -0.155, 0.255], [0.1, -0.335, 0.3]], 0.015, PAINT.ink, 7);
  // The pressurized glove, locking wrist ring, and sleeve that hold it.
  k.of("cloth").box(0.098, 0.098, 0.118, 0xb9ab92, [0.005, -0.118, 0.115], [0.28, 0, 0], 0.034).rod([0.02, -0.15, 0.17], [0.13, -0.32, 0.5], 0.06, 0xc8bda6, 12, 0.08);
  k.of("metal").torus(0.065, 0.013, PAINT.slate, [0.035, -0.175, 0.22], [0.5, 0.35, 0], 16).torus(0.068, 0.006, PAINT.steel, [0.042, -0.184, 0.236], [0.5, 0.35, 0], 16);
  return k.build();
}
