import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xd2dbe2;
const G = 0x5c6670;
const O = PAL.olive;
const C = 0x262b30;

export const arc: WeaponModel = {
  muzzle: [0, 0.014, -0.528],
  sight: [0, 0.140, 0.02],
  support: [0, -0.09, -0.34],
  grip: 0.058,
  build(w, { add, display, mag, slide, turn }) {
    // 1. Machined dark gunmetal heavy barrel shroud, sight housing, rangefinder & muzzle ports.
    add(w.gun, "body", (k) => {
      k.cyl(0.0475, 0.0525, 0.325, D, [0, 0.02, -0.34], [Math.PI / 2, 0, 0], 24)
        .cyl(0.038, 0.038, 0.014, 0x050506, [0, 0.02, -0.522], [Math.PI / 2, 0, 0], 22);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.box(0.014, 0.014, 0.022, 0x0a0b0d, [Math.cos(a) * 0.052, 0.02 + Math.sin(a) * 0.052, -0.49], [0, 0, a], 0.002);
      }
      k.box(0.054, 0.022, 0.11, G, [0, -0.045, -0.34], undefined, 0.006)
        .box(0.033, 0.053, 0.096, D, [-0.052, 0.06, -0.06], undefined, 0.006)
        .box(0.036, 0.018, 0.09, D, [0, 0.072, -0.04], undefined, 0.004)
        .box(0.007, 0.051, 0.068, D, [0.0235, 0.106, -0.04], undefined, 0.0025)
        .box(0.007, 0.051, 0.068, D, [-0.0235, 0.106, -0.04], undefined, 0.0025)
        .box(0.054, 0.007, 0.068, G, [0, 0.132, -0.04], undefined, 0.0025)
        .box(0.014, 0.034, 0.012, D, [0, 0.088, -0.46])
        .box(0.041, 0.022, 0.012, D, [0, 0.078, 0.035], [-0.22, 0, 0], 0.0025);
    });

    // 2. Clearcoat painted olive industrial launcher frame & thermal collars.
    add(w.paint, "shroud", (k) => {
      k.profile(
        [
          [-0.17, -0.052], [-0.19, 0.054], [0.15, 0.062], [0.31, 0.022], [0.31, -0.084], [0.265, -0.084],
          [0.15, -0.022], [0.1, -0.032], [0.076, -0.138], [0.03, -0.138], [0.03, -0.052],
        ],
        0.064,
        O,
        [0, 0, 0],
        turn,
        0.008,
      )
        .cyl(0.059, 0.059, 0.033, O, [0, 0.02, -0.24], [Math.PI / 2, 0, 0], 24)
        .cyl(0.057, 0.057, 0.025, O, [0, 0.02, -0.38], [Math.PI / 2, 0, 0], 24);
    });

    // 3. Brushed stainless muzzle crown, side hydraulic pressure conduits & fittings.
    add(w.chrome, "steel", (k) => {
      k.cyl(0.057, 0.057, 0.058, S, [0, 0.02, -0.49], [Math.PI / 2, 0, 0], 24);
      for (const s of [-1, 1]) {
        k.cyl(0.0085, 0.0085, 0.23, S, [s * 0.052, 0.01, -0.29], [Math.PI / 2, 0, 0], 12)
          .box(0.015, 0.023, 0.025, S, [s * 0.05, 0.01, -0.19], undefined, 0.003);
      }
    });

    // 4. Vertical textured rubber foregrip & carbon stock cheek pad.
    add(w.rubber, "grip", (k) => {
      k.cyl(0.0185, 0.02, 0.108, 0x1a1c1f, [0, -0.095, -0.34], undefined, 16)
        .box(0.052, 0.096, 0.02, 0x151719, [0, -0.03, 0.312], undefined, 0.004);
    });
    add(w.carbon, "carbon", (k) => {
      k.box(0.068, 0.022, 0.1, C, [0, 0.044, 0.21], [-0.14, 0, 0], 0.005);
    });

    // 5. Fluted 6-chamber revolving grenade cylinder (machined gunmetal drum + chrome spindle & brass warheads).
    add(
      w.gun,
      "mag",
      (k) => {
        k.cyl(0.0685, 0.0685, 0.104, G, [0, -0.02, -0.08], [Math.PI / 2, 0, 0], 24);
      },
      mag,
    );
    add(
      w.chrome,
      "mag-brass",
      (k) => {
        k.cyl(0.022, 0.022, 0.122, S, [0, -0.02, -0.08], [Math.PI / 2, 0, 0], 16);
        for (let i = 0; i < 6; i++) {
          const a = i * 1.0472;
          k.cyl(0.0178, 0.0178, 0.112, S, [Math.cos(a) * 0.045, -0.02 + Math.sin(a) * 0.045, -0.08], [Math.PI / 2, 0, 0], 14)
            .ball(0.0145, 0xe8bd52, [Math.cos(a) * 0.045, -0.02 + Math.sin(a) * 0.045, -0.132], [1, 1, 0.6], 12);
        }
      },
      mag,
    );

    // 6. Reciprocating polished chrome hydraulic recoil piston rod.
    add(
      w.chrome,
      "slide",
      (k) => k.cyl(0.0115, 0.0115, 0.165, S, [0, 0.074, -0.25], [Math.PI / 2, 0, 0], 14).box(0.028, 0.016, 0.036, D, [0, 0.074, -0.18], undefined, 0.003),
      slide,
    );

    // 7. AR-coated ballistic sight glass + rangefinder lens + display glass.
    add(w.holoLens, "lens", (k) => {
      k.box(0.041, 0.045, 0.0024, 0xffffff, [0, 0.108, -0.04], undefined, 0.0005)
        .ball(0.014, 0xffffff, [-0.052, 0.06, -0.11], [1, 1, 0.3], 14)
        .box(0.036, 0.018, 0.0015, 0xffffff, [0, 0.079, 0.044], [-0.22, 0, 0]);
    });

    // 8. Glowing chamber indicators + ballistic ladder reticle.
    add(
      w.glow.loot,
      "lit",
      (k) => {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.0472;
          k.cyl(0.0065, 0.0065, 0.116, 0xffffff, [Math.cos(a) * 0.045, -0.02 + Math.sin(a) * 0.045, -0.08], [Math.PI / 2, 0, 0], 10);
        }
      },
      mag,
    );
    add(w.glow.amber, "reticle", (k) => {
      k.box(0.018, 0.0014, 0.001, 0xffffff, [0, 0.114, -0.039])
        .box(0.012, 0.0014, 0.001, 0xffffff, [0, 0.107, -0.039])
        .box(0.007, 0.0014, 0.001, 0xffffff, [0, 0.1, -0.039])
        .box(0.0014, 0.02, 0.001, 0xffffff, [0, 0.107, -0.039]);
    });

    display([0, 0.079, 0.043], [-0.22, 0, 0], 0.034, 0.017, "#f0c35a");
  },
};
