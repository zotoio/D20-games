import { PAINT } from "../../../content/palette.ts";
import { octagon } from "../../kit.ts";
import { AMBER, bell, clutter, jets, leg, PANE, pane, runningLights, sternFrame, stripe, type ShipShell } from "./parts.ts";

/** A wedge with shoulders. Every face is turned a little away from whoever is shooting. */
export const vanguard: ShipShell = (k, legs, def) => {
  const body = 0x5b6872;
  const plate = 0x46525c;
  k.of("paint").loft([
    { z: -18.4, pts: octagon(-0.7, 0.7, 0.1, 0.8, 0.25, 0.2) },
    { z: -13.3, pts: octagon(-3.1, 3.1, -0.5, 2.1, 0.7, 0.6) },
    { z: -13.1, pts: octagon(-3.2, 3.2, -0.55, 2.85, 0.9, 0.6) },
    { z: -7.2, pts: octagon(-4.8, 4.8, -0.7, 3.1, 1.3, 0.8) },
    { z: 4, pts: octagon(-5, 5, -0.7, 3.5, 1.2, 0.8) },
    { z: 13.15, pts: octagon(-4.8, 4.8, -0.55, 3.6, 1.1, 0.4) },
  ], body, { fore: true, aft: false });
  sternFrame(k, 13.2, { x: 4.8, y0: -0.55, y1: 3.6 }, { w: 3, h: 2.5 }, plate);
  // Slit windows in an armoured brow.
  pane(k).loft([
    { z: -14.2, pts: [[-2.5, 0.95], [2.5, 0.95], [2.3, 1.7], [-2.3, 1.7]] },
    { z: -13, pts: [[-3.26, 1], [3.26, 1], [3.05, 1.9], [-3.05, 1.9]] },
    { z: -11, pts: [[-3.95, 1.05], [3.95, 1.05], [3.75, 1.75], [-3.75, 1.75]] },
  ], PANE, { fore: true, skip: [0, 2] });
  k.of("paint").slab([[-3.1, -1.5], [3.1, -1.5], [3.9, 2.4], [-3.9, 2.4]], 0.34, plate, [0, 2.62, -12.2], [-Math.PI / 2 + 0.12, 0, Math.PI], 0.1);
  k.of("dark");
  // An even number of bars, so none stands in the pilot's line of fire.
  for (let i = 0; i < 4; i++) k.rod([-2.4 + i * 1.6, 0.85, -14.3], [-2.2 + i * 1.467, 1.8, -14.2], 0.07, PAINT.graphite, 6);
  k.rod([-2.5, 0.88, -14.3], [2.5, 0.88, -14.3], 0.1, PAINT.graphite, 6).rod([-2.3, 1.78, -14.2], [2.3, 1.78, -14.2], 0.1, PAINT.graphite, 6);
  k.both((s) => k.rod([s * 2.45, 0.88, -14.3], [s * 3.26, 0.94, -13], 0.1, PAINT.graphite, 6).rod([s * 2.25, 1.78, -14.2], [s * 3.05, 1.95, -13], 0.1, PAINT.graphite, 6));
  // Armour courses, laid like tiles.
  k.both((s) => {
    for (let i = 0; i < 5; i++) k.of("paint").box(0.34, 1.5, 2.9, i % 2 ? plate : body, [s * (4.95 + (i > 0 ? 0.08 : -0.3)), 1.4, -6 + i * 3.1], [0, i === 0 ? s * 0.18 : 0, -s * 0.12], 0.12);
    for (let i = 0; i < 4; i++) k.box(2.3, 0.3, 3, i % 2 ? body : plate, [s * 2.7, 3.52 + i * 0.05, -4.6 + i * 3.3], [0, 0, -s * 0.16], 0.1);
    // Shoulders.
    k.loft([
      { z: -5.4, pts: octagon(s * 6 - 0.9, s * 6 + 0.9, 0.2, 1.9, 0.5) },
      { z: -3.4, pts: octagon(s * 6 - 1.5, s * 6 + 1.5, -0.4, 2.7, 0.8) },
      { z: 9, pts: octagon(s * 6 - 1.6, s * 6 + 1.6, -0.4, 3, 0.8) },
      { z: 12, pts: octagon(s * 6.1 - 1.55, s * 6.1 + 1.55, -0.2, 3.1, 0.7) },
    ], body);
    k.box(0.3, 1.2, 7, plate, [s * 7.55, 1.1, 2.6], [0, 0, -s * 0.05], 0.14).box(3.2, 0.24, 4.6, plate, [s * 5.9, 3.02, 3.4], [0, 0, -s * 0.04], 0.1);
    clutter(k, [s * 5.8, 3.05, 8], [0, 0, 0], 2, 4, 9, 41 + s, body);
    // Twin autocannon in a cheek mount.
    k.of("dark").box(1.5, 1.7, 2.6, PAINT.graphite, [s * 5.6, 1.1, -5.9], undefined, 0.3);
    for (const y of [0.7, 1.5]) k.of("metal").cyl(0.12, 0.15, 3, 0x41464a, [s * 5.6, y, -7.2], [Math.PI / 2, 0, 0], 14).cyl(0.2, 0.2, 0.6, PAINT.graphite, [s * 5.6, y, -8.3], [Math.PI / 2, 0, 0], 14).torus(0.17, 0.03, PAINT.steel, [s * 5.6, y, -6.8], undefined, 16);
    k.of("paint").slab([[-2.6, 0], [1.8, 0], [3.4, 3], [1.6, 3]], 0.26, plate, [s * 5.4, 2.9, 9.2], [0, -Math.PI / 2, s * -0.36], 0.08);
    jets(k, [s * 3.4, 2.3, -10.4], [0, 0, -s * 0.8], 1.3);
    jets(k, [s * 6.9, 2.6, 10.8], [0, 0, -s * 0.8], 1.3);
    leg(legs, [s * 4.6, -0.5, 8.6], [s * 5.6, -def.gear, 8.8], 0.18);
    leg(legs, [s * 1.6, -0.5, -10.4], [s * 2, -def.gear, -10.8], 0.15);
    k.of("lit", 1.8).box(0.05, 0.07, 3.6, AMBER, [s * 7.72, 1.7, 2.6], undefined, 0);
  });
  stripe(k, [[-3.2, 1.6], [-1.4, 1.6], [-0.6, 2.2], [-2.4, 2.2]], 7.6, PAINT.clay);
  // Belly keel, spine and the sensor mast.
  k.of("paint").box(3, 0.5, 17, PAINT.graphite, [0, -0.75, -1.6], undefined, 0.16).box(2, 1, 12.4, plate, [0, 3.7, 6], undefined, 0.3).box(1.3, 0.24, 1.6, PAINT.clay, [0, 4.26, 1.6], undefined, 0.08);
  clutter(k, [0, 4.25, 6], [0, 0, 0], 1.5, 9, 14, 47, plate);
  k.of("metal").rod([0, 4.2, -0.4], [0, 6.4, 0.2], 0.08, PAINT.steel, 8).rod([-0.7, 6, 0.1], [0.7, 6, 0.1], 0.04, PAINT.steel, 6).rod([-0.45, 5.4, 0], [0.45, 5.4, 0], 0.035, PAINT.steel, 6);
  k.of("dark").cyl(0.42, 0.5, 0.36, PAINT.graphite, [0, 4.35, 3.6], undefined, 18).box(0.5, 0.4, 0.8, PAINT.slate, [0, 4.6, 3.5]);
  // Dorsal cooling radiators and point-defence barrel on the spine turret.
  k.of("metal").cyl(0.055, 0.065, 1.35, PAINT.steel, [0, 4.62, 2.55], [Math.PI / 2, 0, 0], 10);
  k.both((s) => {
    k.of("dark").slab([[-1.6, 0], [1.6, 0], [2.1, 0.9], [-0.8, 0.9]], 0.1, PAINT.graphite, [s * 1.2, 4.2, 8.2], [0, -Math.PI / 2, -s * 0.28], 0.03);
  });
  k.of("metal").cyl(0.16, 0.2, 1, 0x5a5652, [0, -0.72, -12.9], [Math.PI / 2, 0, 0], 14);
  for (const [x, y, z, r] of def.nozzles) bell(k, x, y, z, r, PAINT.graphite);
  runningLights(k, [-7.75, 1.9, -1], [0, 5.2, 12.4]);
};
