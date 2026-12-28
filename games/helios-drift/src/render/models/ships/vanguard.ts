import { PAINT } from "../../../content/palette.ts";
import { octagon } from "../../kit.ts";
import { AMBER, bell, clutter, jets, leg, PANE, pane, runningLights, sternFrame, stripe, type ShipShell } from "./parts.ts";

/** A wedge with shoulders. Every face is turned a little away from whoever is shooting. */
export const vanguard: ShipShell = (k, legs, def, glass, extFrame) => {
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
  // Armoured bow ram bumper, sensor array & brass/chrome conduit trim.
  k.of("dark").box(1.36, 0.56, 0.45, PAINT.graphite, [0, 0.45, -18.52], undefined, 0.08);
  k.of("chrome").box(1.1, 0.1, 0.22, PAINT.steel, [0, 0.78, -18.42], undefined, 0.02);
  sternFrame(k, 13.2, { x: 4.8, y0: -0.55, y1: 3.6 }, { w: 3, h: 2.5 }, plate);
  // Multi-pane reflective armoured cockpit glazing rendered with MeshPhysicalMaterial Fresnel glass.
  pane(k, glass).loft([
    { z: -14.2, pts: [[-2.5, 0.95], [2.5, 0.95], [2.3, 1.7], [-2.3, 1.7]] },
    { z: -13, pts: [[-3.26, 1], [3.26, 1], [3.05, 1.9], [-3.05, 1.9]] },
    { z: -11, pts: [[-3.95, 1.05], [3.95, 1.05], [3.75, 1.75], [-3.75, 1.75]] },
  ], PANE, { fore: true, skip: [0, 2] });
  k.of("paint").slab([[-3.1, -1.5], [3.1, -1.5], [3.9, 2.4], [-3.9, 2.4]], 0.36, plate, [0, 2.62, -12.2], [-Math.PI / 2 + 0.12, 0, Math.PI], 0.1);
  k.of("chrome").rod([-2.95, 2.58, -13.65], [2.95, 2.58, -13.65], 0.036, PAINT.steel, 8);
  const fm = extFrame ?? k;
  fm.of("dark");
  // Exterior armoured canopy framing — hidden when seated inside so only the clean interior cockpit mullions frame the vista.
  for (const s of [-1, 1]) {
    fm.rod([s * 2.46, 0.88, -14.26], [s * 2.26, 1.8, -14.22], 0.056, PAINT.graphite, 8);
    fm.rod([s * 1.4, 0.88, -14.26], [s * 1.32, 1.8, -14.22], 0.046, PAINT.graphite, 8);
    fm.rod([s * 2.46, 0.88, -14.26], [s * 3.26, 0.94, -13], 0.064, PAINT.graphite, 8);
    fm.rod([s * 2.26, 1.8, -14.22], [s * 3.05, 1.95, -13], 0.064, PAINT.graphite, 8);
  }
  fm.rod([-2.48, 0.88, -14.26], [2.48, 0.88, -14.26], 0.064, PAINT.graphite, 8);
  fm.rod([-2.28, 1.8, -14.22], [2.28, 1.8, -14.22], 0.064, PAINT.graphite, 8);
  // Stern engineering cowlings, dorsal/ventral stabilizer vanes & recessed thruster collars for strong aft silhouette.
  k.both((s) => {
    k.of("dark").box(1.55, 0.36, 1.4, PAINT.graphite, [s * 3.6, 3.25, 12.6], [0, 0, -s * 0.24], 0.08);
    k.of("chrome").rod([s * 3.4, 2.8, 13.35], [s * 4.5, 2.8, 13.35], 0.045, PAINT.steel, 8);
    k.of("brass").rod([s * 2.6, 3.1, 13.3], [s * 4.2, 3.1, 13.3], 0.032, PAINT.brass, 8);
    k.of("lit", 2.4).box(0.55, 0.06, 0.06, AMBER, [s * 3.5, 3.38, 13.34], undefined, 0);
  });
  // Layered reactive-armour tile courses & chrome fasteners.
  k.both((s) => {
    for (let i = 0; i < 5; i++) {
      k.of("paint").box(0.36, 1.52, 2.9, i % 2 ? plate : body, [s * (4.95 + (i > 0 ? 0.08 : -0.3)), 1.4, -6 + i * 3.1], [0, i === 0 ? s * 0.18 : 0, -s * 0.12], 0.12);
      if (i > 0) k.of("chrome").box(0.05, 0.12, 2.2, PAINT.steel, [s * 5.22, 1.92, -6 + i * 3.1], [0, 0, -s * 0.12], 0.01);
    }
    for (let i = 0; i < 4; i++) k.of("paint").box(2.34, 0.3, 3, i % 2 ? body : plate, [s * 2.7, 3.52 + i * 0.05, -4.6 + i * 3.3], [0, 0, -s * 0.16], 0.1);
    // Heavy armoured weapon shoulders.
    k.of("paint").loft([
      { z: -5.4, pts: octagon(s * 6 - 0.9, s * 6 + 0.9, 0.2, 1.9, 0.5) },
      { z: -3.4, pts: octagon(s * 6 - 1.5, s * 6 + 1.5, -0.4, 2.7, 0.8) },
      { z: 9, pts: octagon(s * 6 - 1.6, s * 6 + 1.6, -0.4, 3, 0.8) },
      { z: 12, pts: octagon(s * 6.1 - 1.55, s * 6.1 + 1.55, -0.2, 3.1, 0.7) },
    ], body);
    k.of("paint").box(0.32, 1.24, 7.1, plate, [s * 7.55, 1.1, 2.6], [0, 0, -s * 0.05], 0.14).box(3.2, 0.26, 4.6, plate, [s * 5.9, 3.02, 3.4], [0, 0, -s * 0.04], 0.1);
    k.of("chrome").rod([s * 7.66, 2.22, -2.5], [s * 7.66, 2.22, 8.2], 0.048, PAINT.steel, 8);
    clutter(k, [s * 5.8, 3.08, 8], [0, 0, 0], 2, 4.2, 12, 41 + s, body);
    // Twin heavy cheek autocannons with chrome hydraulic recoil cylinders & brass cooling rings.
    k.of("dark").box(1.56, 1.74, 2.68, PAINT.graphite, [s * 5.6, 1.1, -5.9], undefined, 0.3);
    for (const y of [0.7, 1.5]) {
      k.of("chrome").cyl(0.115, 0.145, 3.1, PAINT.steel, [s * 5.6, y, -7.25], [Math.PI / 2, 0, 0], 16);
      k.of("dark").cyl(0.21, 0.21, 0.64, PAINT.graphite, [s * 5.6, y, -8.35], [Math.PI / 2, 0, 0], 16);
      k.of("brass").torus(0.175, 0.032, PAINT.brass, [s * 5.6, y, -6.8], undefined, 16, 6).torus(0.165, 0.028, PAINT.brass, [s * 5.6, y, -7.45], undefined, 16, 6);
      k.of("chrome").rod([s * 5.9, y, -5.8], [s * 5.9, y, -7.65], 0.042, PAINT.steel, 8);
    }
    k.of("paint").slab([[-2.6, 0], [1.8, 0], [3.4, 3.05], [1.6, 3.05]], 0.26, plate, [s * 5.4, 2.9, 9.2], [0, -Math.PI / 2, s * -0.36], 0.08);
    jets(k, [s * 3.4, 2.3, -10.4], [0, 0, -s * 0.8], 1.32);
    jets(k, [s * 6.9, 2.6, 10.8], [0, 0, -s * 0.8], 1.32);
    leg(legs, [s * 4.6, -0.5, 8.6], [s * 5.6, -def.gear, 8.8], 0.18);
    leg(legs, [s * 1.6, -0.5, -10.4], [s * 2, -def.gear, -10.8], 0.15);
    k.of("lit", 2.0).box(0.055, 0.075, 3.65, AMBER, [s * 7.73, 1.7, 2.6], undefined, 0);
  });
  stripe(k, [[-3.2, 1.6], [-1.4, 1.6], [-0.6, 2.2], [-2.4, 2.2]], 7.6, PAINT.clay);
  // Belly keel, dorsal armour spine, sensor mast & point-defence turret with reflective optics.
  k.of("paint").box(3, 0.5, 17, PAINT.graphite, [0, -0.75, -1.6], undefined, 0.16).box(2, 1, 12.4, plate, [0, 3.7, 6], undefined, 0.3);
  k.of("gloss").box(1.34, 0.26, 1.64, PAINT.clay, [0, 4.26, 1.6], undefined, 0.08);
  clutter(k, [0, 4.25, 6], [0, 0, 0], 1.6, 9.2, 16, 47, plate);
  k.of("chrome").rod([0, 4.2, -0.4], [0, 6.45, 0.2], 0.08, PAINT.steel, 10).rod([-0.74, 6, 0.1], [0.74, 6, 0.1], 0.04, PAINT.steel, 8).rod([-0.48, 5.4, 0], [0.48, 5.4, 0], 0.036, PAINT.steel, 8);
  k.of("dark").cyl(0.44, 0.54, 0.38, PAINT.graphite, [0, 4.35, 3.6], undefined, 20).box(0.56, 0.42, 0.84, PAINT.slate, [0, 4.62, 3.5], undefined, 0.06);
  k.of("crystal").ball(0.16, 0x162634, [0, 4.86, 3.45], [1, 0.72, 1], 14);
  // Dorsal cooling radiators and point-defence twin barrel on the spine turret.
  k.of("chrome").cyl(0.052, 0.062, 1.45, PAINT.steel, [-0.1, 4.62, 2.52], [Math.PI / 2, 0, 0], 12).cyl(0.052, 0.062, 1.45, PAINT.steel, [0.1, 4.62, 2.52], [Math.PI / 2, 0, 0], 12);
  k.both((s) => {
    k.of("dark").slab([[-1.6, 0], [1.6, 0], [2.1, 0.94], [-0.8, 0.94]], 0.1, PAINT.graphite, [s * 1.2, 4.2, 8.2], [0, -Math.PI / 2, -s * 0.28], 0.03);
    k.of("brass").rod([s * 1.05, 4.22, 6.2], [s * 1.05, 4.22, 10.6], 0.048, PAINT.brass, 8);
  });
  k.of("chrome").cyl(0.16, 0.2, 1.05, PAINT.steel, [0, -0.72, -12.9], [Math.PI / 2, 0, 0], 16);
  k.of("brass").torus(0.19, 0.032, PAINT.brass, [0, -0.72, -13.2], undefined, 16, 6);
  for (const [x, y, z, r] of def.nozzles) bell(k, x, y, z, r, PAINT.graphite);
  runningLights(k, [-7.75, 1.9, -1], [0, 5.2, 12.4]);
};
