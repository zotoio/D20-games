import { PAINT } from "../../../content/palette.ts";
import { octagon } from "../../kit.ts";
import { AMBER, bar, bell, clutter, jets, leg, PANE, pane, runningLights, sternFrame, type ShipShell } from "./parts.ts";

/** A needle slung between two engines. */
export const dart: ShipShell = (k, legs, def, glass) => {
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
  // Machined nose pitot sensor probe, thermal nosecone collar & chin strakes.
  k.of("chrome").cyl(0.025, 0.055, 0.85, PAINT.steel, [0, 0.58, -11.8], [Math.PI / 2, 0, 0], 12);
  k.of("dark").cyl(0.11, 0.17, 0.38, PAINT.graphite, [0, 0.58, -11.35], [Math.PI / 2, 0, 0], 14);
  k.of("brass").torus(0.145, 0.018, PAINT.brass, [0, 0.58, -11.16], undefined, 16, 6);
  sternFrame(k, 5, { x: 1.62, y0: -0.3, y1: 2.36 }, { w: 1.5, h: 1.95 }, PAINT.ash);
  // Multi-pane curved reflective canopy glass (rendered with MeshPhysicalMaterial Fresnel glass).
  pane(k, glass).loft(
    [
      { z: -8.32, pts: [[-0.72, 1.12], [0.72, 1.12], [0.64, 1.25], [-0.64, 1.25]] },
      { z: -6.6, pts: [[-1.47, 1.02], [1.47, 1.02], [1.0, 2.3], [-1.0, 2.3]] },
      { z: -4.4, pts: [[-1.65, 1.1], [1.65, 1.1], [1.1, 2.44], [-1.1, 2.44]] },
    ],
    PANE,
    { fore: true, skip: [0] },
  );
  // Sculpted machined canopy frame mullions + raised chrome inner seal beads.
  k.of("dark");
  for (const s of [-1, 1]) {
    bar(k, [s * 0.64, 1.25, -8.32], [s * 1.0, 2.3, -6.6], 0.055, [s * 0.5, 0.8, -0.3], PAINT.graphite);
    bar(k, [s * 1.0, 2.3, -6.6], [s * 1.1, 2.44, -4.4], 0.055, [s * 0.6, 0.8, 0], PAINT.graphite);
    bar(k, [s * 0.72, 1.12, -8.32], [s * 1.47, 1.02, -6.6], 0.055, [s * 0.8, 0.1, -0.5], PAINT.graphite);
    bar(k, [s * 1.47, 1.02, -6.6], [s * 1.65, 1.1, -4.4], 0.055, [s, 0.1, 0], PAINT.graphite);
    bar(k, [s * 1.47, 1.02, -6.6], [s * 1.0, 2.3, -6.6], 0.048, [s * 0.9, 0.35, -0.2], PAINT.graphite);
    bar(k, [s * 1.65, 1.1, -4.4], [s * 1.1, 2.44, -4.4], 0.075, [s * 0.9, 0.35, 0], PAINT.graphite);
  }
  bar(k, [-1.0, 2.3, -6.6], [1.0, 2.3, -6.6], 0.055, [0, 0.9, -0.4], PAINT.graphite);
  bar(k, [-1.1, 2.44, -4.4], [1.1, 2.44, -4.4], 0.075, [0, 1, 0], PAINT.graphite);
  k.of("chrome").rod([-1.0, 2.35, -6.62], [1.0, 2.35, -6.62], 0.016, PAINT.steel, 8).rod([-1.1, 2.49, -4.4], [1.1, 2.49, -4.4], 0.018, PAINT.steel, 8);
  // Layered dorsal spine, avionics dome, comms fin, chrome/brass coolant manifolds, belly armor & gloss livery.
  k.of("gloss").box(0.76, 0.34, 7.5, PAINT.ash, [0, 2.52, 0.6], undefined, 0.12);
  k.of("paint").box(1.56, 0.24, 8.7, PAINT.graphite, [0, -0.46, -1.2], undefined, 0.08);
  k.of("dark").slab([[-1.2, 0], [1.1, 0], [1.7, 0.92], [0.4, 0.92]], 0.095, PAINT.slate, [0, 2.68, 2.5], [0, -Math.PI / 2, 0], 0.03);
  k.of("chrome").box(0.03, 0.72, 0.07, PAINT.steel, [0, 3.12, 3.85], [-0.45, 0, 0], 0.008);
  k.of("chrome").rod([0.24, 2.71, -2.5], [0.24, 2.71, 4.15], 0.046, PAINT.steel, 10);
  k.of("brass").rod([-0.24, 2.71, -2.5], [-0.24, 2.71, 4.15], 0.038, PAINT.brass, 10);
  k.of("dark").cyl(0.24, 0.3, 0.18, PAINT.graphite, [0, 2.74, -2.35], undefined, 16);
  k.of("crystal").ball(0.18, 0x162634, [0, 2.86, -2.35], [1, 0.65, 1], 14);
  k.of("chrome").rod([0, 2.72, -1.4], [0, 3.72, -0.88], 0.025, PAINT.steel, 8).rod([-0.32, 3.46, -0.98], [0.32, 3.46, -0.98], 0.016, PAINT.steel, 6);
  for (const s of [-1, 1]) {
    k.of("gloss").box(0.06, 0.72, 0.54, PAINT.ochre, [s * 1.71, 1.1, -2.9], undefined, 0.015).box(0.06, 0.72, 0.2, PAINT.ochre, [s * 1.72, 1.1, -2.38], undefined, 0.01);
    k.of("chrome").rod([s * 1.74, 1.66, -2.2], [s * 1.74, 1.66, 3.9], 0.024, PAINT.steel, 8);
  }
  clutter(k, [0, 2.7, 1.2], [0, 0, 0], 0.44, 6.2, 12, 3, PAINT.ash);
  clutter(k, [1.74, 1.1, 0.6], [0, 0, -Math.PI / 2], 0.9, 4.6, 11, 5, body);
  clutter(k, [-1.74, 1.1, 0.6], [0, 0, Math.PI / 2], 0.9, 4.6, 11, 6, body);

  k.both((s) => {
    const x = s * 3.6;
    // Sculpted ceramic-white engine pods with beveled armor collars & intake splitter blades.
    k.of("paint").loft([
      { z: -3.2, pts: octagon(x - 0.5, x + 0.5, 0.2, 1.05, 0.3) },
      { z: -2.2, pts: octagon(x - 0.92, x + 0.92, -0.32, 1.52, 0.5) },
      { z: 2.6, pts: octagon(x - 1.0, x + 1.0, -0.42, 1.62, 0.55) },
      { z: 4.3, pts: octagon(x - 0.9, x + 0.9, -0.32, 1.52, 0.5) },
    ], body);
    k.of("dark").box(0.74, 0.62, 0.54, PAINT.ink, [x, 0.62, -3.32], undefined, 0.14);
    k.of("chrome").box(0.78, 0.04, 0.52, PAINT.steel, [x, 0.95, -3.3], undefined, 0.01).box(0.78, 0.04, 0.52, PAINT.steel, [x, 0.3, -3.3], undefined, 0.01);
    for (let i = 0; i < 4; i++) k.of("chrome").box(0.68, 0.028, 0.32, PAINT.steel, [x, 0.42 + i * 0.14, -3.52], [0.3, 0, 0], 0.005);
    k.of("gloss").box(2.06, 0.28, 1.12, PAINT.ochre, [x, 0.6, -0.9], undefined, 0.1);
    k.of("paint").box(0.46, 0.24, 4.5, PAINT.ash, [x, 1.66, 0.6], undefined, 0.08);
    k.of("chrome").rod([x, 1.8, -1.6], [x, 1.8, 3.6], 0.032, PAINT.steel, 8);
    // Outrigger radiator heat-sink fins along each engine pod.
    k.of("dark");
    for (let i = 0; i < 6; i++) k.box(0.28, 0.028, 0.58, PAINT.slate, [x + s * 1.07, 0.28 + i * 0.15, 2.2], [0, 0, -s * 0.2], 0.008);
    clutter(k, [x + s * 1.0, 0.6, 1.2], [0, 0, (-s * Math.PI) / 2], 0.72, 3.2, 9, 11 + s, body);
    bell(k, x, 0.6, 5.3, def.nozzles[0]![3], PAINT.slate);
    // Wing roots, outer strake and canted blade fin with gloss accent cap.
    k.of("paint").slab([[-2.6, 0], [1.9, 0], [3.1, 1.7], [0.9, 1.7]], 0.34, PAINT.ash, [s * 1.5, 0.7, 0.4], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.1);
    k.of("chrome").box(1.9, 0.05, 0.16, PAINT.steel, [s * 2.55, 0.88, -0.8], [0, s * 0.36, 0], 0.015);
    k.of("paint").slab([[-1.9, 0], [1.3, 0], [2.2, 1.96], [1.1, 1.96]], 0.15, PAINT.bone, [s * 4.1, 1.35, 2.6], [0, -Math.PI / 2, 0], 0.04);
    k.of("gloss").box(0.18, 0.36, 0.94, PAINT.ochre, [s * 4.1, 3.14, 4.2], undefined, 0.04);
    k.of("dark").slab([[-1.1, 0], [1.4, 0], [1.8, 0.74], [0.2, 0.74]], 0.095, PAINT.slate, [x + s * 0.95, 0.22, 1.8], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2], 0.03);
    // Twin underwing cannons with fluted chrome barrels, cooling jackets & muzzle brakes.
    k.of("dark").box(0.32, 0.32, 2.25, PAINT.graphite, [s * 1.7, -0.32, -3.7], undefined, 0.08);
    k.of("chrome").cyl(0.058, 0.068, 2.25, PAINT.steel, [s * 1.7, -0.35, -5.22], [Math.PI / 2, 0, 0], 14);
    k.of("brass").torus(0.075, 0.018, PAINT.brass, [s * 1.7, -0.35, -4.85], undefined, 14, 6);
    k.of("dark").cyl(0.105, 0.105, 0.34, PAINT.graphite, [s * 1.7, -0.35, -6.12], [Math.PI / 2, 0, 0], 14);
    jets(k, [s * 0.68, 0.5, -8.9], [0, 0, (-s * Math.PI) / 2], 0.72);
    jets(k, [x + s * 0.7, 1.4, 3.6], [0, 0, -s * 0.7], 0.84);
    leg(legs, [s * 1.2, -0.3, 2.6], [s * 1.9, -def.gear, 3], 0.1);
    k.of("lit", 1.8).box(0.032, 0.055, 1.25, AMBER, [s * 1.73, 0.4, 3.4], undefined, 0);
  });
  // Precision plasma mining lance emitter under the nose with brass focusing coils & chrome rail.
  k.of("chrome").cyl(0.13, 0.19, 0.94, PAINT.steel, [0, -0.5, -7.12], [Math.PI / 2, 0, 0], 16);
  k.of("brass").torus(0.175, 0.032, PAINT.brass, [0, -0.5, -7.28], undefined, 18, 6).torus(0.155, 0.026, PAINT.brass, [0, -0.5, -7.5], undefined, 18, 6);
  k.of("lit", 2.0).cyl(0.08, 0.08, 0.03, 0xffb858, [0, -0.5, -7.6], [Math.PI / 2, 0, 0], 14);
  leg(legs, [0, -0.3, -6.6], [0, -def.gear, -6.9], 0.09);
  runningLights(k, [-4.65, 0.62, -1.6], [0, 2.72, 4.6]);
};
