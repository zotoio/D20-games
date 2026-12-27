import { PAINT } from "../../../content/palette.ts";
import { octagon } from "../../kit.ts";
import { AMBER, bell, clutter, jets, leg, PANE, pane, runningLights, sternFrame, type ShipShell } from "./parts.ts";

/** A glass brow over a lander's legs. */
export const horizon: ShipShell = (k, legs, def, glass, extFrame) => {
  const body = 0xd2ccbe;
  const dark = PAINT.slate;
  // Upper deck: bridge, lab, quarters. Beside the companionway the starboard side is left open.
  const well = { from: -6.2, to: 2 };
  k.of("paint").loft([
    { z: -14.3, pts: octagon(-4.3, 4.3, 2.75, 3.6, 0.3, 0.7) },
    { z: -14.1, pts: octagon(-4.4, 4.4, 2.6, 6.3, 0.7, 0.8) },
    { z: -8, pts: octagon(-4.6, 4.6, 2.5, 6.5, 0.9, 0.8) },
    { z: well.from, pts: octagon(-4.62, 4.62, 2.5, 6.5, 0.9, 0.8) },
  ], body, { fore: true });
  k.loft([
    { z: well.from, pts: octagon(-4.62, 3.74, 2.5, 6.5, 0.9, 0.05) },
    { z: well.to, pts: octagon(-4.7, 3.74, 2.6, 6.4, 0.9, 0.05) },
  ], body, { skip: [1, 2] });
  k.loft([
    { z: well.to, pts: octagon(-4.7, 4.7, 2.6, 6.4, 1, 0.6) },
    { z: 3, pts: octagon(-4.7, 4.7, 2.6, 6.4, 1, 0.6) },
    { z: 6.4, pts: octagon(-4.4, 4.4, 2.8, 5.4, 0.9, 0.4) },
  ], body, { aft: true });
  // Panoramic glass greenhouse brow rendered with MeshPhysicalMaterial Fresnel glass & polished brass ribs.
  pane(k, glass).loft([
    { z: -16.44, pts: [[-2.92, 3.5], [2.92, 3.5], [2.62, 5.12], [-2.62, 5.12]] },
    { z: -14, pts: [[-4.55, 3.6], [4.55, 3.6], [3.74, 6.45], [-3.74, 6.45]] },
    { z: -9.6, pts: [[-4.76, 3.7], [4.76, 3.7], [3.84, 6.58], [-3.84, 6.58]] },
  ], PANE, { fore: true, skip: [0] });
  const fm = extFrame ?? k;
  fm.of("brass");
  for (const t of [-0.5, -0.34, 0.34, 0.5]) {
    const r = Math.abs(t) > 0.4 ? 0.054 : 0.036;
    fm.rod([t * 5.8, 3.48, -16.47], [t * 5.2, 5.12, -16.44], r, PAINT.brass, 10)
      .rod([t * 5.2, 5.12, -16.44], [t * 7.4, 6.48, -14], r, PAINT.brass, 10)
      .rod([t * 7.4, 6.48, -14], [t * 7.6, 6.62, -9.6], r * 0.9, PAINT.brass, 10);
  }
  fm.both((s) => {
    fm.rod([s * 2.9, 3.48, -16.42], [s * 4.54, 3.58, -14], 0.068, PAINT.brass, 10)
      .rod([s * 4.54, 3.58, -14], [s * 4.76, 3.68, -9.6], 0.068, PAINT.brass, 10)
      .rod([s * 2.6, 5.14, -16.42], [s * 3.72, 6.48, -14], 0.062, PAINT.brass, 10);
    for (const z of [-14, -11.8, -9.6]) fm.rod([s * (4.54 + (z + 14) * 0.05), 3.6, z], [s * (3.74 + (z + 14) * 0.02), 6.52, z], 0.058, PAINT.brass, 10);
  });
  fm.rod([-2.6, 5.14, -16.44], [2.6, 5.14, -16.44], 0.058, PAINT.brass, 10).rod([-2.9, 3.48, -16.47], [2.9, 3.48, -16.47], 0.062, PAINT.brass, 10);
  k.of("paint").box(6.8, 0.52, 2.64, dark, [0, 3.15, -15.2], [0.05, 0, 0], 0.2);
  k.of("gloss").box(5.65, 0.18, 3.45, PAINT.ochre, [0, 2.86, -14.4], [0.05, 0, 0], 0.06);
  // Lower deck: suits, refinery, cargo and garage.
  k.of("paint").loft([
    { z: -7.4, pts: octagon(-2.8, 2.8, 0.2, 2.6, 0.2, 0.7) },
    { z: well.from, pts: octagon(-4, 3.74, -0.45, 3, 0.2, 0.7) },
  ], PAINT.ash, { fore: true });
  k.loft([
    { z: well.from, pts: octagon(-4, 3.74, -0.45, 3, 0.2, 0.05) },
    { z: well.to, pts: octagon(-4.2, 3.74, -0.5, 3, 0.2, 0.05) },
  ], PAINT.ash, { skip: [1, 2] });
  k.loft([
    { z: well.to, pts: octagon(-4.2, 4.2, -0.5, 3, 0.2, 0.7) },
    { z: 5, pts: octagon(-4.4, 4.4, -0.5, 3, 0.2, 0.7) },
    { z: 5.4, pts: octagon(-4.95, 4.95, -0.5, 3.2, 0.6, 0.6) },
    { z: 20.1, pts: octagon(-4.95, 4.95, -0.4, 3.75, 0.8, 0.35) },
  ], PAINT.ash, {});
  sternFrame(k, 20.15, { x: 4.95, y0: -0.4, y1: 3.75 }, { w: 3.4, h: 2.9 }, body);
  // The stair tower on the starboard side.
  k.of("paint").loft([
    { z: well.from - 0.5, pts: octagon(3.74, 5.2, 0, 5.6, 0.3) },
    { z: well.from - 0.1, pts: octagon(3.74, 5.6, -0.4, 6.1, 0.4) },
    { z: well.to + 0.1, pts: octagon(3.74, 5.6, -0.4, 6.1, 0.4) },
    { z: well.to + 0.5, pts: octagon(3.74, 5.2, 0, 5.6, 0.3) },
  ], body, { fore: true, aft: true, skip: [4, 5, 6] });
  k.both((s) => {
    k.of("paint").box(0.22, 1.72, 5.6, body, [s * 4.98, 1.4, 9], undefined, 0.07).box(0.22, 1.92, 5, body, [s * 4.98, 1.6, 15.6], undefined, 0.07);
    k.of("gloss").box(0.24, 0.26, 12.1, PAINT.ochre, [s * 4.99, 2.5, 12], undefined, 0.05);
    k.of("chrome").rod([s * 5.05, 2.9, 6.2], [s * 5.05, 2.9, 18.4], 0.045, PAINT.steel, 8);
    // Engine pods on short pylons with chrome intake vanes.
    k.of("paint").loft([
      { z: 3.6, pts: octagon(s * 6.4 - 0.7, s * 6.4 + 0.7, 0.9, 3.4, 0.4) },
      { z: 5.4, pts: octagon(s * 6.4 - 1.5, s * 6.4 + 1.5, -0.4, 4.7, 0.9) },
      { z: 15, pts: octagon(s * 6.4 - 1.6, s * 6.4 + 1.6, -0.5, 4.9, 0.9) },
      { z: 16.8, pts: octagon(s * 6.4 - 1.5, s * 6.4 + 1.5, -0.4, 4.8, 0.9) },
    ], body);
    k.of("dark").box(1.64, 2.24, 0.84, PAINT.ink, [s * 6.4, 2.15, 4], undefined, 0.3);
    for (let i = 0; i < 6; i++) k.of("chrome").box(1.52, 0.045, 0.42, PAINT.steel, [s * 6.4, 1.25 + i * 0.36, 3.58], [0.35, 0, 0], 0.01);
    k.of("gloss").box(3.34, 0.52, 1.44, PAINT.ochre, [s * 6.4, 3.4, 7.6], undefined, 0.2);
    k.of("paint").box(1.44, 0.38, 7.1, dark, [s * 6.4, 4.95, 10.4], undefined, 0.12);
    clutter(k, [s * 7.98, 2.2, 11], [0, 0, (-s * Math.PI) / 2], 2, 6.2, 14, 61 + s, body);
    clutter(k, [s * 6.4, 5.1, 11], [0, 0, 0], 1.1, 6.2, 10, 63 + s, dark);
    // Sensor vanes and thermal radiator blades on the aft engine pods.
    k.of("paint").slab([[-1.6, 0], [1.2, 0], [2.6, 3.65], [1.4, 3.65]], 0.17, body, [s * 4.2, 6.1, 1.6], [0, -Math.PI / 2, -s * 0.5], 0.05);
    k.of("dark").slab([[-2.4, 0], [2.2, 0], [2.8, 1.4], [-1.2, 1.4]], 0.1, 0x26323c, [s * 8.05, 3.3, 12.6], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.03);
    k.of("brass").rod([s * 8.0, 3.3, 10.4], [s * 9.3, 3.3, 11.4], 0.065, PAINT.brass, 8);
    k.of("chrome").cyl(0.13, 0.16, 3.45, PAINT.steel, [s * 3.4, 2.62, -11.8], [Math.PI / 2, 0, 0], 14).of("dark").box(0.62, 0.52, 1.64, PAINT.graphite, [s * 3.4, 2.5, -10.4], undefined, 0.12);
    k.of("chrome").cyl(0.2, 0.3, 1.04, PAINT.steel, [s * 2, 0.2, -9.9], [-Math.PI / 2, 0, 0], 16);
    k.of("brass").torus(0.28, 0.044, PAINT.brass, [s * 2, 0.2, -10.02], undefined, 20, 6).torus(0.24, 0.032, PAINT.brass, [s * 2, 0.2, -10.3], undefined, 20, 6);
    k.of("dark").rod([s * 2, 0.2, -9.6], [s * 1.8, 1, -7], 0.16, dark, 10);
    leg(legs, [s * 6.6, -0.4, 7.4], [s * 8.4, -def.gear, 7], 0.2);
    leg(legs, [s * 6.6, -0.4, 14.6], [s * 8.4, -def.gear, 15], 0.2);
    leg(legs, [s * 3, 0, -5.4], [s * 4.4, -def.gear, -6.4], 0.18);
    jets(k, [s * 4.4, 5.8, -8.6], [0, 0, -s * 0.8], 1.32);
    jets(k, [s * 7.4, 4.5, 15.6], [0, 0, -s * 0.7], 1.32);
    k.of("lit", 2.0).box(0.055, 0.075, 8.1, AMBER, [s * 8.03, 1.2, 10.5], undefined, 0);
  });
  // High-gain parabolic deep-space comms dish with chrome tripod feed horn, brass collector & refinery stacks.
  k.of("dark").cyl(0.32, 0.44, 0.84, dark, [0, 6.8, -4], undefined, 18);
  k.of("gloss").lathe([[0, 0], [0.7, 0.1], [1.32, 0.38], [1.78, 0.86], [1.72, 0.88], [1.2, 0.44], [0.6, 0.18], [0, 0.1]], PAINT.bone, [0, 7.2, -4], [-0.7, 0.4, 0], 36);
  k.of("chrome").rod([0, 7.3, -4], [0.35, 8.32, -4.96], 0.042, PAINT.steel, 8).rod([-0.7, 7.62, -4.2], [0.35, 8.32, -4.96], 0.024, PAINT.steel, 6).rod([0.85, 7.55, -4.35], [0.35, 8.32, -4.96], 0.024, PAINT.steel, 6);
  k.of("brass").ball(0.11, PAINT.brass, [0.35, 8.32, -4.96], undefined, 14);
  for (const [x, z] of [[-2.4, 2], [-1.6, 2.6]] as const) {
    k.of("metal").cyl(0.24, 0.28, 1.54, PAINT.rust, [x, 6.9, z], undefined, 16);
    k.of("chrome").torus(0.26, 0.052, PAINT.steel, [x, 7.6, z], [Math.PI / 2, 0, 0], 18, 6);
    k.of("brass").torus(0.27, 0.036, PAINT.brass, [x, 6.85, z], [Math.PI / 2, 0, 0], 18, 6);
  }
  clutter(k, [0.6, 6.5, -1], [0, 0, 0], 5, 6.2, 15, 67, body);
  clutter(k, [0, 3.85, 13.5], [0, 0, 0], 6, 11.2, 24, 69, PAINT.ash);
  for (const [x, y, z, r] of def.nozzles) bell(k, x, y, z, r, dark);
  runningLights(k, [-8.05, 3.4, 5.4], [0, 4.3, 19.6]);
};
