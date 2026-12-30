import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xd2dae2;
const G = 0x5c6670;
const W = 0x3b2f27;
const C = 0x262b30;

export const scatter: WeaponModel = {
  muzzle: [0, 0.014, -0.588],
  sight: [0, 0.105, 0.02],
  support: [0, -0.035, -0.32],
  grip: 0.058,
  build(w, { add, display, slide, turn }) {
    // 1. Machined dark gunmetal heavy breacher receiver, twin bores, heat shield & reflex hood.
    add(w.gun, "body", (k) => {
      k.box(0.068, 0.054, 0.255, G, [0, 0.022, -0.06], undefined, 0.01)
        .box(0.018, 0.005, 0.048, D, [0, -0.064, 0.01], undefined, 0.001);
      for (const x of [-0.017, 0.017]) {
        k.cyl(0.0178, 0.0178, 0.445, D, [x, 0.034, -0.36], [Math.PI / 2, 0, 0], 18)
          .cyl(0.013, 0.013, 0.016, 0x050506, [x, 0.034, -0.584], [Math.PI / 2, 0, 0], 14);
      }
      for (let i = 0; i < 8; i++) {
        k.box(0.073, 0.017, 0.01, D, [0, 0.059, -0.21 - i * 0.035], undefined, 0.002);
      }
      // Side shell saddle bracket, top Picatinny rail & reflex sight hood.
      k.box(0.012, 0.032, 0.144, D, [0.038, 0.018, 0.02], undefined, 0.002)
        .box(0.027, 0.01, 0.185, D, [0, 0.058, 0.01], undefined, 0.002)
        .box(0.048, 0.014, 0.064, D, [0, 0.07, 0.02], undefined, 0.004)
        .box(0.0065, 0.045, 0.054, D, [0.0225, 0.096, 0.02], undefined, 0.002)
        .box(0.0065, 0.045, 0.054, D, [-0.0225, 0.096, 0.02], undefined, 0.002)
        .box(0.05, 0.0065, 0.054, G, [0, 0.118, 0.02], undefined, 0.002)
        .box(0.039, 0.021, 0.011, D, [0, 0.069, 0.055], [-0.24, 0, 0], 0.0025);
    });

    // 2. Gleaming stainless steel breacher choke, barrel clamp, tubular magazine, heat shield, trigger & brass shell heads.
    add(w.chrome, "steel", (k) => {
      k.cyl(0.0155, 0.0155, 0.345, S, [0, -0.008, -0.34], [Math.PI / 2, 0, 0], 16)
        .box(0.047, 0.066, 0.026, S, [0, 0.014, -0.46], undefined, 0.004)
        .box(0.082, 0.05, 0.054, S, [0, 0.034, -0.555], undefined, 0.006)
        .box(0.075, 0.014, 0.325, S, [0, 0.059, -0.34], undefined, 0.003)
        .box(0.007, 0.024, 0.006, S, [0, -0.045, 0.018], [-0.3, 0, 0], 0.0015)
        // Exposed stainless bolt carrier window on right side.
        .box(0.01, 0.022, 0.068, S, [0.033, 0.028, -0.055], undefined, 0.002);
      for (let i = 0; i < 5; i++) {
        const z = -0.034 + i * 0.027;
        k.cyl(0.0115, 0.0115, 0.014, 0xe8bd52, [0.045, -0.004, z], undefined, 14);
      }
    });

    // 3. Glossy crimson shotgun shell hulls + front fiber sight.
    add(w.paint, "shells", (k) => {
      for (let i = 0; i < 5; i++) {
        const z = -0.034 + i * 0.027;
        k.cyl(0.0108, 0.0108, 0.042, 0xb83622, [0.045, 0.022, z], undefined, 14);
      }
      k.box(0.008, 0.018, 0.012, PAL.ember, [0, 0.076, -0.53], undefined, 0.002);
    });

    // 4. Sculpted carbon-composite stock & cheek riser + vulcanized rubber buttpad.
    add(w.carbon, "stock", (k) => {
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
      ).box(0.053, 0.021, 0.112, C, [0, 0.034, 0.24], [-0.14, 0, 0], 0.006);
    });
    add(w.rubber, "rubber", (k) => {
      k.box(0.056, 0.1, 0.02, 0x16181a, [0, -0.05, 0.343], undefined, 0.005);
    });

    // 5. Ergonomic ribbed rubber/carbon pump forend + handstop.
    add(
      w.rubber,
      "slide",
      (k) => {
        k.box(0.068, 0.054, 0.165, W, [0, -0.012, -0.32], undefined, 0.014)
          .box(0.048, 0.026, 0.016, D, [0, -0.044, -0.39], [-0.25, 0, 0], 0.004);
        for (let i = 0; i < 7; i++) k.box(0.073, 0.042, 0.006, 0x181a1c, [0, -0.012, -0.258 - i * 0.021], undefined, 0.002);
      },
      slide,
    );

    // 6. AR-coated reflex sight glass & display glass.
    add(w.holoLens, "lens", (k) => {
      k.box(0.039, 0.037, 0.0024, 0xffffff, [0, 0.096, 0.018], undefined, 0.0005)
        .box(0.035, 0.018, 0.0015, 0xffffff, [0, 0.07, 0.063], [-0.24, 0, 0]);
    });

    // 7. Glowing wide-ring scatter reticle & charge pips.
    add(w.glow.amber, "lit", (k) => {
      k.torus(0.011, 0.0011, 0xffffff, [0, 0.096, 0.019], undefined, 20)
        .box(0.0024, 0.0024, 0.001, 0xffffff, [0, 0.096, 0.019]);
      for (let i = 0; i < 4; i++) k.box(0.0025, 0.02, 0.004, 0xffffff, [-0.035, 0.024, 0.035 - i * 0.012]);
    });

    display([0, 0.07, 0.062], [-0.24, 0, 0], 0.033, 0.017, "#f0c35a");
  },
};
