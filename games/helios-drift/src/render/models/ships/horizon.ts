import { PAINT } from "../../../content/palette.ts";
import { octagon } from "../../kit.ts";
import { AMBER, bell, clutter, jets, leg, PANE, pane, runningLights, sternFrame, type ShipShell } from "./parts.ts";

/** A glass brow over a lander's legs. */
export const horizon: ShipShell = (k, legs, def) => {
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
  // The brow: glass from knee height to overhead, in ribs of brass.
  pane(k).loft([
    { z: -16.4, pts: [[-2.9, 3.5], [2.9, 3.5], [2.6, 5.1], [-2.6, 5.1]] },
    { z: -14, pts: [[-4.5, 3.6], [4.5, 3.6], [3.7, 6.42], [-3.7, 6.42]] },
    { z: -9.6, pts: [[-4.72, 3.7], [4.72, 3.7], [3.8, 6.56], [-3.8, 6.56]] },
  ], PANE, { fore: true, skip: [0] });
  k.of("metal");
  for (let i = 0; i < 4; i++) {
    const t = i / 3 - 0.5;
    k.rod([t * 5.8, 3.48, -16.45], [t * 5.2, 5.12, -16.42], 0.07, PAINT.brass, 6).rod([t * 5.2, 5.12, -16.42], [t * 7.4, 6.46, -14], 0.07, PAINT.brass, 6).rod([t * 7.4, 6.46, -14], [t * 7.6, 6.6, -9.6], 0.06, PAINT.brass, 6);
  }
  k.both((s) => {
    k.rod([s * 2.9, 3.48, -16.4], [s * 4.54, 3.58, -14], 0.09, PAINT.brass, 6).rod([s * 4.54, 3.58, -14], [s * 4.76, 3.68, -9.6], 0.09, PAINT.brass, 6).rod([s * 2.6, 5.14, -16.4], [s * 3.72, 6.46, -14], 0.08, PAINT.brass, 6);
    for (const z of [-14, -11.8, -9.6]) k.rod([s * (4.52 + (z + 14) * 0.05), 3.6, z], [s * (3.72 + (z + 14) * 0.02), 6.5, z], 0.08, PAINT.brass, 6);
  });
  k.rod([-2.6, 5.14, -16.42], [2.6, 5.14, -16.42], 0.08, PAINT.brass, 6).rod([-2.9, 3.48, -16.45], [2.9, 3.48, -16.45], 0.09, PAINT.brass, 6);
  k.of("paint").box(6.8, 0.5, 2.6, dark, [0, 3.15, -15.2], [0.05, 0, 0], 0.2).box(5.6, 0.16, 3.4, PAINT.ochre, [0, 2.86, -14.4], [0.05, 0, 0], 0.06);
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
    k.of("paint").box(0.2, 1.7, 5.6, body, [s * 4.98, 1.4, 9], undefined, 0.07).box(0.2, 1.9, 5, body, [s * 4.98, 1.6, 15.6], undefined, 0.07).box(0.22, 0.24, 12, PAINT.ochre, [s * 4.99, 2.5, 12], undefined, 0.05);
    // Engine pods on short pylons.
    k.loft([
      { z: 3.6, pts: octagon(s * 6.4 - 0.7, s * 6.4 + 0.7, 0.9, 3.4, 0.4) },
      { z: 5.4, pts: octagon(s * 6.4 - 1.5, s * 6.4 + 1.5, -0.4, 4.7, 0.9) },
      { z: 15, pts: octagon(s * 6.4 - 1.6, s * 6.4 + 1.6, -0.5, 4.9, 0.9) },
      { z: 16.8, pts: octagon(s * 6.4 - 1.5, s * 6.4 + 1.5, -0.4, 4.8, 0.9) },
    ], body);
    k.of("dark").box(1.6, 2.2, 0.8, PAINT.ink, [s * 6.4, 2.15, 4], undefined, 0.3);
    for (let i = 0; i < 5; i++) k.of("metal").box(1.5, 0.05, 0.4, PAINT.steel, [s * 6.4, 1.35 + i * 0.4, 3.6], [0.35, 0, 0], 0.01);
    k.of("paint").box(3.3, 0.5, 1.4, PAINT.ochre, [s * 6.4, 3.4, 7.6], undefined, 0.2).box(1.4, 0.36, 7, dark, [s * 6.4, 4.95, 10.4], undefined, 0.12);
    clutter(k, [s * 7.98, 2.2, 11], [0, 0, (-s * Math.PI) / 2], 2, 6, 12, 61 + s, body);
    clutter(k, [s * 6.4, 5.1, 11], [0, 0, 0], 1, 6, 8, 63 + s, dark);
    // Sensor vanes and thermal radiator blades on the aft engine pods.
    k.of("paint").slab([[-1.6, 0], [1.2, 0], [2.6, 3.6], [1.4, 3.6]], 0.16, body, [s * 4.2, 6.1, 1.6], [0, -Math.PI / 2, -s * 0.5], 0.05);
    k.of("dark").slab([[-2.4, 0], [2.2, 0], [2.8, 1.35], [-1.2, 1.35]], 0.1, 0x26323c, [s * 8.05, 3.3, 12.6], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.03);
    k.of("metal").rod([s * 8.0, 3.3, 10.4], [s * 9.3, 3.3, 11.4], 0.06, PAINT.brass, 6);
    k.of("metal").cyl(0.13, 0.16, 3.4, 0x4a4e52, [s * 3.4, 2.62, -11.8], [Math.PI / 2, 0, 0], 12).of("dark").box(0.6, 0.5, 1.6, PAINT.graphite, [s * 3.4, 2.5, -10.4], undefined, 0.12);
    k.of("metal").cyl(0.2, 0.3, 1, 0x5a5652, [s * 2, 0.2, -9.9], [-Math.PI / 2, 0, 0], 14).torus(0.28, 0.04, PAINT.brass, [s * 2, 0.2, -10], undefined, 18).of("dark").rod([s * 2, 0.2, -9.6], [s * 1.8, 1, -7], 0.16, dark, 10);
    leg(legs, [s * 6.6, -0.4, 7.4], [s * 8.4, -def.gear, 7], 0.2);
    leg(legs, [s * 6.6, -0.4, 14.6], [s * 8.4, -def.gear, 15], 0.2);
    leg(legs, [s * 3, 0, -5.4], [s * 4.4, -def.gear, -6.4], 0.18);
    jets(k, [s * 4.4, 5.8, -8.6], [0, 0, -s * 0.8], 1.3);
    jets(k, [s * 7.4, 4.5, 15.6], [0, 0, -s * 0.7], 1.3);
    k.of("lit", 1.8).box(0.05, 0.07, 8, AMBER, [s * 8.02, 1.2, 10.5], undefined, 0);
  });
  // The dish and the refinery stack.
  k.of("dark").cyl(0.3, 0.4, 0.8, dark, [0, 6.8, -4], undefined, 16);
  k.of("gloss").lathe([[0, 0], [0.7, 0.1], [1.3, 0.38], [1.75, 0.84], [1.7, 0.86], [1.2, 0.44], [0.6, 0.18], [0, 0.1]], PAINT.bone, [0, 7.2, -4], [-0.7, 0.4, 0], 32);
  k.of("metal").rod([0, 7.3, -4], [0.35, 8.3, -4.95], 0.04, PAINT.steel, 6);
  for (const [x, z] of [[-2.4, 2], [-1.6, 2.6]] as const) k.cyl(0.24, 0.28, 1.5, PAINT.rust, [x, 6.9, z], undefined, 14).torus(0.26, 0.05, PAINT.steel, [x, 7.6, z], [Math.PI / 2, 0, 0], 16);
  clutter(k, [0.6, 6.5, -1], [0, 0, 0], 5, 6, 12, 67, body);
  clutter(k, [0, 3.85, 13.5], [0, 0, 0], 6, 11, 20, 69, PAINT.ash);
  for (const [x, y, z, r] of def.nozzles) bell(k, x, y, z, r, dark);
  runningLights(k, [-8.05, 3.4, 5.4], [0, 4.3, 19.6]);
};
