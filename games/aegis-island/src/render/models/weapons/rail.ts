import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xd2dbe2;
const G = 0x5c6670;
const B = PAL.bone;
const CU = 0xd97d42;
const C = 0x262b30;

export const rail: WeaponModel = {
  muzzle: [0, 0.014, -0.775],
  sight: [0, 0.126, 0.02],
  support: [0, -0.05, -0.2],
  grip: 0.075,
  build(w, { add, display, mag, slide, turn }) {
    // 1. Machined dark gunmetal chassis, cooling radiator fins, muzzle dampener & precision ballistic scope body.
    add(w.gun, "body", (k) => {
      k.profile(
        [
          [-0.25, -0.022], [-0.25, 0.054], [0.19, 0.058], [0.37, 0.032], [0.37, -0.084], [0.32, -0.084],
          [0.18, -0.022], [0.12, -0.032], [0.092, -0.145], [0.045, -0.145], [0.045, -0.038], [-0.11, -0.054],
        ],
        0.054,
        0x323b42,
        [0, 0, 0],
        turn,
        0.007,
      );
      k.box(0.018, 0.005, 0.05, D, [0, -0.068, 0.024], undefined, 0.001)
        .box(0.064, 0.086, 0.036, D, [0, 0.019, -0.84], undefined, 0.005);
      // 7 machined ceramic-steel induction yokes & inner accelerator rail beds.
      for (const y of [0.046, -0.008]) {
        k.box(0.022, 0.009, 0.64, D, [0, y + (y > 0 ? -0.013 : 0.013), -0.51], undefined, 0.002);
      }
      for (let i = 0; i < 7; i++) {
        const z = -0.24 - i * 0.092;
        k.box(0.058, 0.082, 0.023, G, [0, 0.019, z], undefined, 0.006);
      }
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          k.box(0.009, 0.038, 0.013, D, [s * 0.031, 0.014, 0.085 - i * 0.022], undefined, 0.002);
        }
      }
      // Precision high-magnification ballistic scope tube, flared sunshade, magnification ring & cantilever rings.
      k.cyl(0.0225, 0.0225, 0.225, D, [0, 0.104, 0.02], [Math.PI / 2, 0, 0], 22)
        .cyl(0.031, 0.023, 0.068, D, [0, 0.104, -0.105], [Math.PI / 2, 0, 0], 22)
        .cyl(0.027, 0.0225, 0.048, D, [0, 0.104, 0.142], [Math.PI / 2, 0, 0], 22)
        .torus(0.0245, 0.0032, G, [0, 0.104, 0.1], undefined, 20)
        .box(0.026, 0.046, 0.028, G, [0, 0.072, 0.065], undefined, 0.004)
        .box(0.026, 0.046, 0.028, G, [0, 0.072, -0.03], undefined, 0.004)
        // Top-mounted charge/ammo display bezel.
        .box(0.04, 0.021, 0.011, D, [0, 0.142, 0.11], [-0.18, 0, 0], 0.0025);
    });

    // 2. Gleaming polished copper electromagnetic coils, brushed chrome rail edges, turrets, trigger & folded bipod.
    add(w.chrome, "steel", (k) => {
      // Polished copper-anodized induction coil windings between every rail yoke.
      for (let i = 0; i < 7; i++) {
        const z = -0.24 - i * 0.092;
        k.torus(0.036, 0.0068, CU, [0, 0.019, z - 0.042], undefined, 20)
          .torus(0.036, 0.0045, 0xf09b5c, [0, 0.019, z - 0.056], undefined, 20);
      }
      // Precision stainless rail busbars, scope knurled turrets, ring bolts & bipod legs.
      for (const s of [-1, 1]) {
        k.box(0.005, 0.007, 0.64, S, [s * 0.019, 0.047, -0.51], undefined, 0.001)
          .box(0.005, 0.007, 0.64, S, [s * 0.019, -0.009, -0.51], undefined, 0.001)
          .cyl(0.0072, 0.0072, 0.195, S, [s * 0.033, -0.038, -0.38], [Math.PI / 2, 0, 0], 12)
          .cyl(0.0095, 0.0095, 0.016, D, [s * 0.033, -0.038, -0.48], [Math.PI / 2, 0, 0], 12);
      }
      k.cyl(0.0108, 0.0108, 0.018, S, [0, 0.133, 0.02], undefined, 16)
        .cyl(0.0108, 0.0108, 0.018, S, [0.029, 0.104, 0.02], [0, 0, Math.PI / 2], 16)
        .cyl(0.0085, 0.0085, 0.015, S, [-0.028, 0.104, 0.02], [0, 0, Math.PI / 2], 14)
        .torus(0.0265, 0.002, S, [0, 0.104, 0.165], undefined, 20)
        .torus(0.031, 0.0022, S, [0, 0.104, -0.139], undefined, 20)
        .box(0.006, 0.025, 0.006, S, [0, -0.048, 0.032], [-0.28, 0, 0], 0.0015);
    });

    // 3. Clearcoat ceramic-bone magnetic accelerator rail jackets & adjustable cheek piece.
    add(w.paint, "shroud", (k) => {
      for (const y of [0.046, -0.008]) {
        k.box(0.035, 0.018, 0.65, B, [0, y, -0.51], undefined, 0.005);
      }
      k.box(0.059, 0.025, 0.125, B, [0, 0.044, 0.25], [-0.08, 0, 0], 0.007);
    });

    // 4. Carbon-fiber sniper grip, thumbhole cheek inlay & recoil pad.
    add(w.carbon, "carbon", (k) => {
      k.box(0.057, 0.072, 0.046, C, [0, -0.088, 0.068], [-0.2, 0, 0], 0.008)
        .box(0.056, 0.038, 0.12, C, [0, -0.022, 0.25], undefined, 0.007);
    });
    add(w.rubber, "rubber", (k) => {
      k.box(0.052, 0.106, 0.02, 0x16181a, [0, -0.026, 0.373], undefined, 0.005);
    });

    // 5. Heavy brushed-chrome cylindrical capacitor cell magazine with gold/brass terminal rings.
    add(
      w.chrome,
      "mag",
      (k) =>
        k.cyl(0.0285, 0.0285, 0.112, S, [0, -0.064, -0.125], [Math.PI / 2, 0, 0], 20)
          .torus(0.0295, 0.0045, PAL.loot, [0, -0.064, -0.088], undefined, 18)
          .torus(0.0295, 0.0045, PAL.loot, [0, -0.064, -0.162], undefined, 18),
      mag,
    );

    // 6. Reciprocating clearcoat heat-vent shields.
    add(
      w.paint,
      "slide",
      (k) => {
        for (const s of [-1, 1]) k.box(0.011, 0.023, 0.145, B, [s * 0.0335, 0.034, -0.08], undefined, 0.0035);
      },
      slide,
    );

    // 7. Glowing plasma accelerator core + side conduits + precision crosshair reticle.
    add(w.glow.human, "lit", (k) => {
      k.box(0.013, 0.015, 0.62, 0xffffff, [0, 0.019, -0.51])
        .box(0.0026, 0.012, 0.12, 0xffffff, [-0.0315, 0.034, 0.02])
        .box(0.0026, 0.012, 0.12, 0xffffff, [0.0315, 0.034, 0.02])
        .box(0.016, 0.001, 0.001, 0xffffff, [0, 0.104, 0.162])
        .box(0.001, 0.016, 0.001, 0xffffff, [0, 0.104, 0.162])
        .torus(0.005, 0.0008, 0xffffff, [0, 0.104, 0.162], undefined, 18);
    });

    // 8. Curved AR-coated sniper scope ocular + objective glass lenses & display glass.
    add(w.holoLens, "lens", (k) => {
      k.ball(0.022, 0xffffff, [0, 0.104, 0.162], [1, 1, 0.22], 18)
        .ball(0.027, 0xffffff, [0, 0.104, -0.135], [1, 1, 0.22], 18)
        .box(0.036, 0.018, 0.0015, 0xffffff, [0, 0.143, 0.118], [-0.18, 0, 0]);
    });

    display([0, 0.143, 0.117], [-0.18, 0, 0], 0.034, 0.017, "#64f8ff");
  },
};
