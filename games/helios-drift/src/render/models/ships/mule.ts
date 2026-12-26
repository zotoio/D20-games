import { PAINT } from "../../../content/palette.ts";
import { octagon } from "../../kit.ts";
import { AMBER, bell, clutter, jets, leg, PANE, pane, runningLights, type ShipShell } from "./parts.ts";

/** A warehouse with a wheelhouse at one end and a power station at the other. */
export const mule: ShipShell = (k, legs, def, glass) => {
  const body = 0x9a7d5a;
  const dark = PAINT.slate;
  // The hold: a ribbed industrial box with structural bulkheads.
  k.of("paint").loft([
    { z: -4.5, pts: octagon(-7.3, 7.3, -0.5, 8.7, 1.1, 0.7) },
    { z: 14.3, pts: octagon(-7.3, 7.3, -0.5, 8.7, 1.1, 0.7) },
  ], body, {});
  for (let i = 0; i < 7; i++) {
    const z = -4 + i * 3;
    k.of("dark").loft([{ z: z - 0.24, pts: octagon(-7.62, 7.62, -0.8, 9.02, 1.2, 0.8) }, { z: z + 0.24, pts: octagon(-7.62, 7.62, -0.8, 9.02, 1.2, 0.8) }], dark, {});
  }
  k.both((s) => {
    // Hatches down each side, gloss trim, chrome lock rods and brass/steel fuel manifolds below.
    for (let i = 0; i < 6; i++) {
      const z = -2.5 + i * 3;
      k.of("paint").box(0.15, 5.4, 2.1, i === 2 ? PAINT.clay : body, [s * 7.36, 4.4, z], undefined, 0.05);
      k.of("gloss").box(0.17, 0.52, 1.72, PAINT.bone, [s * 7.38, 6.4, z], undefined, 0.03);
      k.of("chrome").rod([s * 7.51, 2.2, z - 0.7], [s * 7.51, 5.6, z - 0.7], 0.055, PAINT.steel, 8).rod([s * 7.51, 2.2, z + 0.7], [s * 7.51, 5.6, z + 0.7], 0.04, PAINT.steel, 8);
    }
    k.of("brass").rod([s * 7.55, 0.7, -4], [s * 7.55, 0.7, 14], 0.165, PAINT.brass, 12);
    k.of("chrome").rod([s * 7.6, 1.15, -4], [s * 7.6, 1.15, 14], 0.105, PAINT.steel, 12);
    clutter(k, [s * 3.8, 9, 5], [0, 0, 0], 5, 16, 26, 21 + s, body);
    // Gloss ceramic pressurized cryogenic tanks slung over the shoulders with chrome clamp straps & brass relief valves.
    k.of("gloss").cyl(1.16, 1.16, 6.4, PAINT.bone, [s * 8.35, 7.6, 8.5], [Math.PI / 2, 0, 0], 28).ball(1.16, PAINT.bone, [s * 8.35, 7.6, 5.3], [1, 1, 0.6], 24).ball(1.16, PAINT.bone, [s * 8.35, 7.6, 11.7], [1, 1, 0.6], 24);
    for (const z of [6.4, 8.5, 10.6]) {
      k.of("chrome").torus(1.2, 0.085, PAINT.steel, [s * 8.35, 7.6, z], undefined, 24, 6);
      k.of("dark").box(1.4, 0.5, 0.4, dark, [s * 7.6, 6.7, z], undefined, 0.06);
    }
    k.of("brass").cyl(0.14, 0.18, 0.4, PAINT.brass, [s * 8.35, 8.85, 8.5], undefined, 12);
    // Heavy plasma mining booms reach forward from the vestibule.
    k.of("dark").box(1.12, 1.32, 2.44, dark, [s * 5.3, 1, -6.2], undefined, 0.15).box(1.42, 0.72, 1.04, dark, [s * 4.6, 1, -5.2], undefined, 0.1);
    k.of("gloss").box(0.64, 0.64, 6.05, PAINT.ochre, [s * 5.6, 1, -9.6], undefined, 0.12);
    k.of("chrome").cyl(0.34, 0.44, 1.54, PAINT.steel, [s * 5.6, 1, -12.7], [-Math.PI / 2, 0, 0], 20);
    k.of("brass").torus(0.45, 0.072, PAINT.brass, [s * 5.6, 1, -12.4], undefined, 24, 6).torus(0.39, 0.055, PAINT.brass, [s * 5.6, 1, -13], undefined, 24, 6);
    k.of("lit", 2.0).cyl(0.21, 0.21, 0.04, 0xffb04a, [s * 5.6, 1, -13.48], [Math.PI / 2, 0, 0], 18);
    k.of("rubber").pipe([[s * 5.9, 1.3, -6], [s * 6.3, 1.7, -8], [s * 6.0, 1.4, -10.4], [s * 5.8, 1.2, -12]], 0.075, PAINT.ink);
    // Engine block flanks, cooling louvres and heavy hydraulic landing legs.
    k.of("paint").box(1.24, 6.24, 8.05, PAINT.ash, [s * 6.3, 3.4, 18.8], undefined, 0.3);
    for (let i = 0; i < 9; i++) k.of("dark").box(0.13, 4.82, 0.32, PAINT.graphite, [s * 6.96, 3.4, 15.6 + i * 0.78], [0, s * 0.5, 0], 0.02);
    for (const z of [-2.6, 12.6]) leg(legs, [s * 5.8, -0.4, z], [s * 6.9, -def.gear, z], 0.24);
    jets(k, [s * 7.3, 8.6, -4], [0, 0, -s * 0.78], 2);
    jets(k, [s * 7.1, 0, 14], [0, 0, -s * 2.3], 2);
    k.of("lit", 2.2).box(0.055, 0.11, 17.1, AMBER, [s * 7.35, 8, 5], undefined, 0);
  });
  // The forward block. Its port side is open where the ramp comes down.
  const R = def.interior.ramp;
  k.of("paint").box(8.9, 3.1, 11.6, PAINT.bone, [0, 5.75, -10], undefined, 0.3).box(8.4, 0.42, 12, dark, [0, 7.4, -10], undefined, 0.12);
  k.box(0.24, 4.3, 6.3, body, [3.62, 1.9, -7.2], undefined, 0.08).box(7.3, 4.3, 0.24, body, [0, 1.9, -10.3], undefined, 0.08).box(7.3, 0.36, 6.3, dark, [0, -0.35, -7.2], undefined, 0.1);
  k.box(0.2, 4.3, R.at - R.w / 2 + 10.3, body, [-3.6, 1.9, (R.at - R.w / 2 - 10.3) / 2], undefined, 0.06).box(0.2, 4.3, -4.2 - (R.at + R.w / 2), body, [-3.6, 1.9, (R.at + R.w / 2 - 4.2) / 2], undefined, 0.06).box(0.2, 4.1 - R.h, R.w, body, [-3.6, (4.1 + R.h) / 2, R.at], undefined, 0.04);
  k.of("lit", 5).box(0.05, 0.08, 1.6, 0xfff0d4, [-3.74, R.h + 0.2, R.at], undefined, 0);
  k.of("gloss").box(6.4, 3, 0.62, PAINT.ochre, [0, 1.6, -10.6], undefined, 0.2);
  // Panoramic wheelhouse glazing rendered with MeshPhysicalMaterial Fresnel glass.
  pane(k, glass).loft([
    { z: -16.5, pts: [[-3.7, 5], [3.7, 5], [3.5, 6.9], [-3.5, 6.9]] },
    { z: -15.2, pts: [[-4.3, 4.9], [4.3, 4.9], [4.2, 6.9], [-4.2, 6.9]] },
    { z: -12.3, pts: [[-4.52, 5], [4.52, 5], [4.52, 6.7], [-4.52, 6.7]] },
  ], PANE, { fore: true, skip: [0] });
  k.of("dark");
  for (let i = 0; i <= 5; i++) k.rod([-3.75 + i * 1.5, 4.95, -16.56], [-3.55 + i * 1.42, 6.95, -16.56], 0.095, dark, 8);
  k.rod([-3.8, 4.97, -16.56], [3.8, 4.97, -16.56], 0.115, dark, 8).rod([-3.6, 6.92, -16.56], [3.6, 6.92, -16.56], 0.115, dark, 8);
  k.box(7.84, 0.32, 1.64, dark, [0, 4.8, -16], undefined, 0.1).box(7.74, 0.28, 1.74, dark, [0, 7, -16], undefined, 0.1);
  k.of("chrome").rod([-3.7, 7.16, -16.82], [3.7, 7.16, -16.82], 0.036, PAINT.steel, 8);
  k.of("dark").both((s) => k.rod([s * 3.75, 4.97, -16.56], [s * 4.35, 4.92, -15.2], 0.095, dark, 8).rod([s * 3.55, 6.92, -16.56], [s * 4.25, 6.95, -15.2], 0.095, dark, 8).rod([s * 4.35, 4.9, -15.2], [s * 4.25, 7, -15.2], 0.095, dark, 8).rod([s * 4.55, 4.9, -13.7], [s * 4.55, 6.9, -13.7], 0.085, dark, 8));
  k.of("chrome").rod([1.6, 7.6, -9], [1.6, 11.45, -9], 0.075, PAINT.steel, 10).rod([1.6, 10.4, -9.9], [1.6, 10.4, -8.1], 0.042, PAINT.steel, 8);
  k.of("gloss").cyl(0.92, 0.22, 0.42, PAINT.bone, [-1.8, 8.3, -8.4], [0.5, 0, 0], 24);
  k.of("brass").ball(0.11, PAINT.brass, [-1.8, 8.58, -8.56], undefined, 12);
  k.both((s) => k.of("dark").box(0.72, 0.62, 1.44, PAINT.graphite, [s * 5, 6.6, -11.6], undefined, 0.12).box(1.12, 0.32, 0.62, dark, [s * 4.6, 6.4, -11.4]).of("chrome").cyl(0.07, 0.08, 2.25, PAINT.steel, [s * 5, 6.6, -13], [Math.PI / 2, 0, 0], 12));
  clutter(k, [0, 7.6, -9], [0, 0, 0], 6, 8, 16, 27, PAINT.bone);
  // Engineering.
  k.of("paint").loft([
    { z: 14, pts: octagon(-6.2, 6.2, -0.4, 7.2, 1.2, 0.6) },
    { z: 22, pts: octagon(-6.2, 6.2, -0.4, 7.2, 1.2, 0.6) },
    { z: 24.2, pts: octagon(-6.6, 6.6, -0.6, 7.6, 1.6, 1.2) },
  ], PAINT.ash, { aft: true });
  clutter(k, [0, 7.25, 18], [0, 0, 0], 8, 7, 20, 33, PAINT.ash);
  for (let i = 0; i < 5; i++) k.of(i % 2 ? "brass" : "chrome").rod([-3 + i * 1.5, 7.2, 14], [-3 + i * 1.5, 7.5, 24], 0.145, i % 2 ? PAINT.brass : PAINT.steel, 12);
  // Dorsal cargo gantry rails, overhead trolley bridge and caution beacons along the hold roof.
  k.both((s) => {
    k.of("gloss").rod([s * 5.2, 9.25, -4], [s * 5.2, 9.25, 13.8], 0.145, PAINT.ochre, 10);
    for (const z of [-3.5, 5, 13.5]) k.of("dark").box(0.34, 0.48, 0.34, dark, [s * 5.2, 9.0, z], undefined, 0.06);
  });
  k.of("metal").box(10.5, 0.24, 0.56, PAINT.steel, [0, 9.48, 4.8], undefined, 0.04);
  k.of("lit", 5).ball(0.16, AMBER, [-5.2, 9.55, 13.5], undefined, 10).ball(0.16, AMBER, [5.2, 9.55, 13.5], undefined, 10);
  for (const [x, y, z, r] of def.nozzles) bell(k, x, y, z, r, dark);
  k.of("dark").box(6, 1.4, 1.4, PAINT.graphite, [0, 3.4, 24.9], undefined, 0.2);
  runningLights(k, [-7.7, 8.4, -3.4], [0, 7.9, 23.6]);
};
