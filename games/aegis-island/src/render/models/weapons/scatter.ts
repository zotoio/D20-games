import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const W = 0x3b2f27;

export const scatter: WeaponModel = {
  muzzle: [0, 0.034, -0.59],
  sight: [0, 0.096, 0.2],
  support: [0, -0.035, -0.32],
  grip: 0.058,
  build(w, { add, display, slide, turn }) {
    add(w.gun, "body", (k) => {
      // Heavy breacher receiver & ergonomic stock with cheek riser and rubber buttpad.
      k.profile(
        [
          [-0.21, -0.032], [-0.21, 0.052], [0.13, 0.056], [0.17, 0.032], [0.34, 0.002],
          [0.34, -0.102], [0.295, -0.102], [0.15, -0.032], [0.1, -0.032], [0.072, -0.135],
          [0.026, -0.135], [0.03, -0.038],
        ],
        0.058,
        W,
        [0, 0, 0],
        turn,
        0.007,
      );
      k.box(0.066, 0.052, 0.25, G, [0, 0.022, -0.06], undefined, 0.01)
        .box(0.052, 0.02, 0.11, D, [0, 0.034, 0.24], [-0.14, 0, 0], 0.006)
        .box(0.054, 0.098, 0.018, 0x121315, [0, -0.05, 0.342], undefined, 0.005)
        // Trigger guard & trigger.
        .box(0.018, 0.005, 0.048, D, [0, -0.064, 0.01], undefined, 0.001)
        .box(0.007, 0.024, 0.006, S, [0, -0.045, 0.018], [-0.3, 0, 0], 0.001);
      // Twin heavy bores, under-barrel tubular magazine + barrel clamp, serrated breacher muzzle brake.
      for (const x of [-0.017, 0.017]) {
        k.cyl(0.0175, 0.0175, 0.44, D, [x, 0.034, -0.36], [Math.PI / 2, 0, 0], 14)
          .cyl(0.013, 0.013, 0.016, 0x050506, [x, 0.034, -0.582], [Math.PI / 2, 0, 0], 12);
      }
      k.cyl(0.015, 0.015, 0.34, G, [0, -0.008, -0.34], [Math.PI / 2, 0, 0], 12)
        .box(0.046, 0.064, 0.024, S, [0, 0.014, -0.46], undefined, 0.004)
        .box(0.08, 0.048, 0.052, S, [0, 0.034, -0.555], undefined, 0.006)
        // Perforated heat shield over twin barrels.
        .box(0.074, 0.014, 0.32, S, [0, 0.059, -0.34], undefined, 0.003);
      for (let i = 0; i < 8; i++) {
        k.box(0.072, 0.017, 0.01, D, [0, 0.059, -0.21 - i * 0.035], undefined, 0.002);
      }
      // Side 5-shell tactical saddle (brass bases + crimson hulls).
      k.box(0.012, 0.032, 0.142, D, [0.038, 0.018, 0.02], undefined, 0.002);
      for (let i = 0; i < 5; i++) {
        const z = -0.034 + i * 0.027;
        k.cyl(0.0105, 0.0105, 0.042, 0xa83624, [0.045, 0.022, z], undefined, 10)
          .cyl(0.0112, 0.0112, 0.014, PAL.loot, [0.045, -0.004, z], undefined, 10);
      }
      // Top rail + machined low-profile reflex holographic sight housing at y = 0.096.
      k.box(0.026, 0.01, 0.18, D, [0, 0.058, 0.01], undefined, 0.002)
        .box(0.046, 0.014, 0.062, D, [0, 0.07, 0.02], undefined, 0.004)
        .box(0.006, 0.044, 0.052, D, [0.022, 0.096, 0.02], undefined, 0.002)
        .box(0.006, 0.044, 0.052, D, [-0.022, 0.096, 0.02], undefined, 0.002)
        .box(0.048, 0.006, 0.052, G, [0, 0.118, 0.02], undefined, 0.002)
        // Rear diegetic shell counter housing.
        .box(0.038, 0.02, 0.01, D, [0, 0.069, 0.055], [-0.24, 0, 0], 0.002)
        // Front fibre-optic post backup.
        .box(0.008, 0.018, 0.012, PAL.ember, [0, 0.076, -0.53]);
    });
    // Ribbed ergonomic pump forend + handstop.
    add(
      w.gun,
      "slide",
      (k) => {
        k.box(0.068, 0.054, 0.165, W, [0, -0.012, -0.32], undefined, 0.014)
          .box(0.048, 0.026, 0.016, D, [0, -0.044, -0.39], [-0.25, 0, 0], 0.004);
        for (let i = 0; i < 7; i++) k.box(0.072, 0.042, 0.006, D, [0, -0.012, -0.258 - i * 0.021], undefined, 0.002);
      },
      slide,
    );
    add(w.holoLens, "lens", (k) => k.box(0.038, 0.036, 0.002, 0xffffff, [0, 0.096, 0.018], undefined, 0.0005));
    // Glowing wide-ring holographic scatter reticle + side shell charge strips.
    add(w.glow.amber, "lit", (k) => {
      k.torus(0.011, 0.0011, 0xffffff, [0, 0.096, 0.019], undefined, 18)
        .box(0.0024, 0.0024, 0.001, 0xffffff, [0, 0.096, 0.019]);
      for (let i = 0; i < 4; i++) k.box(0.0025, 0.02, 0.004, 0xffffff, [-0.0345, 0.024, 0.035 - i * 0.012]);
    });
    display([0, 0.07, 0.062], [-0.24, 0, 0], 0.033, 0.017, "#f0c35a");
  },
};
