import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;

export const rail: WeaponModel = {
  muzzle: [0, 0.019, -0.86],
  sight: [0, 0.104, 0.24],
  support: [0, -0.05, -0.2],
  grip: 0.075,
  build(w, { add, display, mag, slide, turn }) {
    add(w.gun, "body", (k) => {
      // Precision sniper chassis with thumbhole stock, adjustable cheek piece & rear monopod lug.
      k.profile(
        [
          [-0.25, -0.022], [-0.25, 0.054], [0.19, 0.058], [0.37, 0.032], [0.37, -0.084], [0.32, -0.084],
          [0.18, -0.022], [0.12, -0.032], [0.092, -0.145], [0.045, -0.145], [0.045, -0.038], [-0.11, -0.054],
        ],
        0.054,
        0x363f46,
        [0, 0, 0],
        turn,
        0.007,
      );
      k.box(0.058, 0.024, 0.12, B, [0, 0.044, 0.25], [-0.08, 0, 0], 0.006)
        .box(0.05, 0.104, 0.018, 0x111316, [0, -0.026, 0.372], undefined, 0.004)
        .box(0.018, 0.005, 0.05, D, [0, -0.068, 0.024], undefined, 0.001)
        .box(0.006, 0.025, 0.006, S, [0, -0.048, 0.032], [-0.28, 0, 0], 0.001);
      // Twin precision magnetic accelerator rails + inner copper induction guides + muzzle stabiliser.
      for (const y of [0.046, -0.008]) {
        k.box(0.034, 0.018, 0.65, B, [0, y, -0.51], undefined, 0.004)
          .box(0.022, 0.009, 0.63, D, [0, y + (y > 0 ? -0.013 : 0.013), -0.51], undefined, 0.002);
      }
      // 7 electromagnetic induction coils with ceramic bridges & copper windings.
      for (let i = 0; i < 7; i++) {
        const z = -0.24 - i * 0.092;
        k.box(0.056, 0.08, 0.022, G, [0, 0.019, z], undefined, 0.006)
          .torus(0.035, 0.006, PAL.rust, [0, 0.019, z - 0.042], undefined, 16);
      }
      // Forward muzzle dampener clamps & folded bipod legs.
      k.box(0.062, 0.084, 0.034, D, [0, 0.019, -0.84], undefined, 0.005);
      for (const s of [-1, 1]) {
        k.cyl(0.007, 0.007, 0.19, G, [s * 0.032, -0.038, -0.38], [Math.PI / 2, 0, 0], 8);
        // Side radiator cooling fins along receiver.
        for (let i = 0; i < 6; i++) k.box(0.008, 0.036, 0.014, D, [s * 0.031, 0.014, 0.08 - i * 0.024], undefined, 0.002);
      }
      // High-magnification ballistic scope with flared sunshade, windage/elevation turrets & twin mounts.
      k.cyl(0.022, 0.022, 0.22, D, [0, 0.104, 0.02], [Math.PI / 2, 0, 0], 18)
        .cyl(0.03, 0.023, 0.065, D, [0, 0.104, -0.105], [Math.PI / 2, 0, 0], 18)
        .cyl(0.026, 0.022, 0.046, D, [0, 0.104, 0.14], [Math.PI / 2, 0, 0], 18)
        .cyl(0.01, 0.01, 0.016, S, [0, 0.132, 0.02], undefined, 10)
        .cyl(0.01, 0.01, 0.016, S, [0.028, 0.104, 0.02], [0, 0, Math.PI / 2], 10)
        .box(0.024, 0.044, 0.028, G, [0, 0.072, 0.065], undefined, 0.004)
        .box(0.024, 0.044, 0.028, G, [0, 0.072, -0.03], undefined, 0.004)
        // Top-mounted diegetic charge/ammo display bezel above scope.
        .box(0.038, 0.02, 0.01, D, [0, 0.142, 0.11], [-0.18, 0, 0], 0.002);
    });
    // Heavy cylindrical capacitor cell magazine with brass terminal rings.
    add(
      w.gun,
      "mag",
      (k) =>
        k.cyl(0.028, 0.028, 0.11, S, [0, -0.064, -0.125], [Math.PI / 2, 0, 0], 16)
          .torus(0.029, 0.004, PAL.loot, [0, -0.064, -0.088], undefined, 14)
          .torus(0.029, 0.004, PAL.loot, [0, -0.064, -0.162], undefined, 14),
      mag,
    );
    // Reciprocating side heat-vent shroud that kicks back to vent plasma after each shot.
    add(
      w.gun,
      "slide",
      (k) => {
        for (const s of [-1, 1]) k.box(0.01, 0.022, 0.14, B, [s * 0.033, 0.034, -0.08], undefined, 0.003);
      },
      slide,
    );
    // Glowing plasma accelerator core down the rail gap + side energy conduits + ballistic scope reticle.
    add(w.glow.human, "lit", (k) => {
      k.box(0.013, 0.015, 0.62, 0xffffff, [0, 0.019, -0.51])
        .box(0.0025, 0.012, 0.12, 0xffffff, [-0.031, 0.034, 0.02])
        .box(0.0025, 0.012, 0.12, 0xffffff, [0.031, 0.034, 0.02])
        // Precision crosshair reticle inside scope ocular.
        .box(0.016, 0.001, 0.001, 0xffffff, [0, 0.104, 0.162])
        .box(0.001, 0.016, 0.001, 0xffffff, [0, 0.104, 0.162])
        .torus(0.005, 0.0008, 0xffffff, [0, 0.104, 0.162], undefined, 16);
    });
    add(w.holoLens, "lens", (k) => k.cyl(0.021, 0.021, 0.003, 0xffffff, [0, 0.104, 0.16], [Math.PI / 2, 0, 0], 18));
    display([0, 0.143, 0.117], [-0.18, 0, 0], 0.034, 0.017, "#64f8ff");
  },
};
