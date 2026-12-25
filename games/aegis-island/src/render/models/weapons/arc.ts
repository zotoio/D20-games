import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const O = PAL.olive;

export const arc: WeaponModel = {
  muzzle: [0, 0.02, -0.55],
  sight: [0, 0.108, 0.2],
  support: [0, -0.09, -0.34],
  grip: 0.058,
  build(w, { add, display, mag, slide, turn }) {
    add(w.gun, "body", (k) => {
      // Heavy industrial launcher frame, reinforced grip & stock with hydraulic buffer.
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
      );
      // Heavy thermal-shrouded launcher barrel, cooling collars & ported muzzle crown.
      k.cyl(0.047, 0.052, 0.32, D, [0, 0.02, -0.34], [Math.PI / 2, 0, 0], 22)
        .cyl(0.056, 0.056, 0.056, S, [0, 0.02, -0.49], [Math.PI / 2, 0, 0], 22)
        .cyl(0.058, 0.058, 0.032, O, [0, 0.02, -0.24], [Math.PI / 2, 0, 0], 22)
        .cyl(0.056, 0.056, 0.024, O, [0, 0.02, -0.38], [Math.PI / 2, 0, 0], 22)
        .cyl(0.038, 0.038, 0.014, 0x050506, [0, 0.02, -0.52], [Math.PI / 2, 0, 0], 20);
      // Muzzle vent slots around crown.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.box(0.014, 0.014, 0.022, 0x0a0b0d, [Math.cos(a) * 0.052, 0.02 + Math.sin(a) * 0.052, -0.49], [0, 0, a], 0.002);
      }
      // Side hydraulic pressure conduits & vertical tactical foregrip with knuckle guard.
      for (const s of [-1, 1]) {
        k.cyl(0.008, 0.008, 0.22, G, [s * 0.052, 0.01, -0.29], [Math.PI / 2, 0, 0], 8)
          .box(0.014, 0.022, 0.024, S, [s * 0.05, 0.01, -0.19], undefined, 0.003);
      }
      k.box(0.054, 0.022, 0.11, G, [0, -0.045, -0.34], undefined, 0.006)
        .cyl(0.018, 0.02, 0.105, D, [0, -0.095, -0.34], undefined, 12)
        .box(0.032, 0.052, 0.095, D, [-0.052, 0.06, -0.06], undefined, 0.006);
      // Top ballistic holographic rangefinder sight housing centered at y = 0.108.
      k.box(0.034, 0.018, 0.088, D, [0, 0.072, -0.04], undefined, 0.004)
        .box(0.007, 0.05, 0.066, D, [0.023, 0.106, -0.04], undefined, 0.002)
        .box(0.007, 0.05, 0.066, D, [-0.023, 0.106, -0.04], undefined, 0.002)
        .box(0.052, 0.007, 0.066, G, [0, 0.132, -0.04], undefined, 0.002)
        .box(0.014, 0.034, 0.012, D, [0, 0.088, -0.46])
        // Rear ammo readout bezel on top of receiver.
        .box(0.04, 0.021, 0.012, D, [0, 0.078, 0.035], [-0.22, 0, 0], 0.002);
    });
    // Fluted 6-chamber revolving grenade cylinder with brass-nosed rounds.
    add(
      w.gun,
      "mag",
      (k) => {
        k.cyl(0.068, 0.068, 0.104, G, [0, -0.02, -0.08], [Math.PI / 2, 0, 0], 24)
          .cyl(0.022, 0.022, 0.12, S, [0, -0.02, -0.08], [Math.PI / 2, 0, 0], 12);
        for (let i = 0; i < 6; i++) {
          const a = i * 1.0472;
          k.cyl(0.0175, 0.0175, 0.112, S, [Math.cos(a) * 0.045, -0.02 + Math.sin(a) * 0.045, -0.08], [Math.PI / 2, 0, 0], 12)
            .ball(0.014, PAL.loot, [Math.cos(a) * 0.045, -0.02 + Math.sin(a) * 0.045, -0.132], [1, 1, 0.6], 10);
        }
      },
      mag,
    );
    // Reciprocating hydraulic recoil piston rod on top of barrel shroud.
    add(
      w.gun,
      "slide",
      (k) => k.cyl(0.011, 0.011, 0.16, S, [0, 0.074, -0.25], [Math.PI / 2, 0, 0], 10).box(0.028, 0.016, 0.036, D, [0, 0.074, -0.18], undefined, 0.003),
      slide,
    );
    add(w.holoLens, "lens", (k) => k.box(0.04, 0.044, 0.002, 0xffffff, [0, 0.108, -0.04], undefined, 0.0005));
    // Glowing chamber indicators on revolving drum + ballistic ladder holographic reticle.
    add(
      w.glow.loot,
      "lit",
      (k) => {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.0472;
          k.cyl(0.0065, 0.0065, 0.116, 0xffffff, [Math.cos(a) * 0.045, -0.02 + Math.sin(a) * 0.045, -0.08], [Math.PI / 2, 0, 0], 8);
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
