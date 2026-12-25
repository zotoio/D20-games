import { PAINT } from "../../../content/palette.ts";
import { octagon } from "../../kit.ts";
import { AMBER, bar, bell, clutter, jets, leg, PANE, pane, runningLights, sternFrame, type ShipShell } from "./parts.ts";

/** A needle slung between two engines. */
export const dart: ShipShell = (k, legs, def) => {
  const body = PAINT.bone;
  k.of("paint").loft(
    [
      { z: -11.4, pts: octagon(-0.1, 0.1, 0.5, 0.66, 0.05) },
      { z: -9.4, pts: octagon(-0.52, 0.52, 0.16, 1.02, 0.24, 0.2) },
      { z: -6.85, pts: octagon(-1.36, 1.36, -0.3, 1.72, 0.55, 0.45) },
      { z: -6.7, pts: octagon(-1.4, 1.4, -0.32, 2.2, 0.62, 0.45) },
      { z: -3.6, pts: octagon(-1.66, 1.66, -0.42, 2.42, 0.62, 0.5) },
      { z: 2, pts: octagon(-1.72, 1.72, -0.44, 2.46, 0.6, 0.5) },
      { z: 5, pts: octagon(-1.62, 1.62, -0.3, 2.36, 0.5, 0.3) },
    ],
    body,
    { fore: true, aft: false },
  );
  sternFrame(k, 5, { x: 1.62, y0: -0.3, y1: 2.36 }, { w: 1.5, h: 1.95 }, PAINT.ash);
  // The canopy: a faceted blister with ribs over it.
  pane(k).loft(
    [
      { z: -8.3, pts: [[-0.7, 1.12], [0.7, 1.12], [0.62, 1.24], [-0.62, 1.24]] },
      { z: -6.6, pts: [[-1.44, 1.02], [1.44, 1.02], [0.98, 2.28], [-0.98, 2.28]] },
      { z: -4.4, pts: [[-1.62, 1.1], [1.62, 1.1], [1.08, 2.42], [-1.08, 2.42]] },
    ],
    PANE,
    { fore: true, skip: [0] },
  );
  k.of("dark");
  for (const s of [-1, 1]) {
    bar(k, [s * 0.62, 1.24, -8.3], [s * 0.98, 2.28, -6.6], 0.05, [s * 0.5, 0.8, -0.3], PAINT.graphite);
    bar(k, [s * 0.98, 2.28, -6.6], [s * 1.08, 2.42, -4.4], 0.05, [s * 0.6, 0.8, 0], PAINT.graphite);
    bar(k, [s * 0.7, 1.12, -8.3], [s * 1.44, 1.02, -6.6], 0.05, [s * 0.8, 0.1, -0.5], PAINT.graphite);
    bar(k, [s * 1.44, 1.02, -6.6], [s * 1.62, 1.1, -4.4], 0.05, [s, 0.1, 0], PAINT.graphite);
    bar(k, [s * 1.44, 1.02, -6.6], [s * 0.98, 2.28, -6.6], 0.045, [s * 0.9, 0.35, -0.2], PAINT.graphite);
    bar(k, [s * 1.62, 1.1, -4.4], [s * 1.08, 2.42, -4.4], 0.07, [s * 0.9, 0.35, 0], PAINT.graphite);
  }
  bar(k, [-0.98, 2.28, -6.6], [0.98, 2.28, -6.6], 0.05, [0, 0.9, -0.4], PAINT.graphite);
  bar(k, [-1.08, 2.42, -4.4], [1.08, 2.42, -4.4], 0.07, [0, 1, 0], PAINT.graphite);
  // Spine, dorsal comms fin, manifold pipes, belly and livery.
  k.of("paint").box(0.7, 0.34, 7.4, PAINT.ash, [0, 2.52, 0.6], undefined, 0.12).box(1.5, 0.24, 8.6, PAINT.graphite, [0, -0.46, -1.2], undefined, 0.08);
  k.of("dark").slab([[-1.2, 0], [1.1, 0], [1.7, 0.85], [0.4, 0.85]], 0.09, PAINT.slate, [0, 2.68, 2.5], [0, -Math.PI / 2, 0], 0.03);
  k.of("metal").rod([0.24, 2.7, -2.5], [0.24, 2.7, 4.1], 0.045, PAINT.steel, 8).rod([-0.24, 2.7, -2.5], [-0.24, 2.7, 4.1], 0.035, PAINT.brass, 8);
  k.of("metal").rod([0, 2.72, -1.4], [0, 3.65, -0.9], 0.025, PAINT.steel, 6).rod([-0.28, 3.42, -1.0], [0.28, 3.42, -1.0], 0.016, PAINT.steel, 6);
  for (const s of [-1, 1]) k.box(0.05, 0.7, 0.5, PAINT.ochre, [s * 1.69, 1.1, -2.9]).box(0.05, 0.7, 0.18, PAINT.ochre, [s * 1.7, 1.1, -2.4]);
  clutter(k, [0, 2.7, 1.2], [0, 0, 0], 0.4, 6, 9, 3, PAINT.ash);
  clutter(k, [1.72, 1.1, 0.6], [0, 0, -Math.PI / 2], 0.9, 4.6, 9, 5, body);
  clutter(k, [-1.72, 1.1, 0.6], [0, 0, Math.PI / 2], 0.9, 4.6, 9, 6, body);

  k.both((s) => {
    const x = s * 3.6;
    // Engine pods.
    k.of("paint").loft([
      { z: -3.2, pts: octagon(x - 0.5, x + 0.5, 0.2, 1.05, 0.3) },
      { z: -2.2, pts: octagon(x - 0.92, x + 0.92, -0.32, 1.52, 0.5) },
      { z: 2.6, pts: octagon(x - 1.0, x + 1.0, -0.42, 1.62, 0.55) },
      { z: 4.3, pts: octagon(x - 0.9, x + 0.9, -0.32, 1.52, 0.5) },
    ], body);
    k.of("dark").box(0.72, 0.6, 0.5, PAINT.ink, [x, 0.62, -3.3], undefined, 0.14);
    k.of("metal");
    for (let i = 0; i < 4; i++) k.box(0.66, 0.03, 0.3, PAINT.steel, [x, 0.42 + i * 0.14, -3.5], [0.3, 0, 0], 0.005);
    k.of("paint").box(2.04, 0.26, 1.1, PAINT.ochre, [x, 0.6, -0.9], undefined, 0.1).box(0.4, 0.22, 4.4, PAINT.ash, [x, 1.66, 0.6], undefined, 0.08);
    // Outrigger radiator heat-sink fins along each engine pod.
    k.of("dark");
    for (let i = 0; i < 5; i++) k.box(0.24, 0.03, 0.52, PAINT.slate, [x + s * 1.06, 0.32 + i * 0.16, 2.2], [0, 0, -s * 0.2], 0.008);
    clutter(k, [x + s * 1.0, 0.6, 1.2], [0, 0, (-s * Math.PI) / 2], 0.7, 3, 7, 11 + s, body);
    bell(k, x, 0.6, 5.3, def.nozzles[0]![3], PAINT.slate);
    // Wing roots, outer strake and a canted blade fin.
    k.of("paint").slab([[-2.6, 0], [1.9, 0], [3.1, 1.7], [0.9, 1.7]], 0.32, PAINT.ash, [s * 1.5, 0.7, 0.4], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.1);
    k.slab([[-1.9, 0], [1.3, 0], [2.2, 1.9], [1.1, 1.9]], 0.14, PAINT.bone, [s * 4.1, 1.35, 2.6], [0, -Math.PI / 2, 0], 0.04);
    k.box(0.16, 0.34, 0.9, PAINT.ochre, [s * 4.1, 3.1, 4.2], undefined, 0.04);
    k.of("dark").slab([[-1.1, 0], [1.4, 0], [1.8, 0.72], [0.2, 0.72]], 0.09, PAINT.slate, [x + s * 0.95, 0.22, 1.8], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.03);
    // Guns under the roots.
    k.of("dark").box(0.3, 0.3, 2.2, PAINT.graphite, [s * 1.7, -0.32, -3.7], undefined, 0.08);
    k.of("metal").cyl(0.06, 0.07, 2.2, 0x4a4e52, [s * 1.7, -0.35, -5.2], [Math.PI / 2, 0, 0], 12).cyl(0.1, 0.1, 0.3, PAINT.graphite, [s * 1.7, -0.35, -6.1], [Math.PI / 2, 0, 0], 12);
    jets(k, [s * 0.68, 0.5, -8.9], [0, 0, (-s * Math.PI) / 2], 0.7);
    jets(k, [x + s * 0.7, 1.4, 3.6], [0, 0, -s * 0.7], 0.8);
    leg(legs, [s * 1.2, -0.3, 2.6], [s * 1.9, -def.gear, 3], 0.1);
    k.of("lit", 1.6).box(0.03, 0.05, 1.2, AMBER, [s * 1.73, 0.4, 3.4], undefined, 0);
  });
  // The cutting head under the nose.
  k.of("metal").cyl(0.14, 0.2, 0.9, 0x5a5652, [0, -0.5, -7.1], [Math.PI / 2, 0, 0], 14).torus(0.17, 0.03, PAINT.brass, [0, -0.5, -7.3], undefined, 18);
  leg(legs, [0, -0.3, -6.6], [0, -def.gear, -6.9], 0.09);
  runningLights(k, [-4.65, 0.62, -1.6], [0, 2.72, 4.6]);
};
