import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = PAL.steel;
const G = PAL.slate;
const B = PAL.bone;
const T = PAL.humanDeep;

export const rifle: WeaponModel = {
  muzzle: [0, 0.014, -0.55],
  sight: [0, 0.116, 0.16],
  support: [0, -0.035, -0.2],
  grip: 0.058,
  build(w, { add, display, mag, slide, turn }) {
    add(w.gun, "body", (k) => {
      // Sculpted lower & upper receiver profile with ergonomic grip, trigger guard, and flared magwell.
      k.profile(
        [
          [-0.31, -0.014], [-0.31, 0.038], [-0.23, 0.054], [0.11, 0.054], [0.15, 0.032], [0.31, 0.026],
          [0.32, -0.072], [0.275, -0.078], [0.16, -0.022], [0.105, -0.028], [0.08, -0.138], [0.032, -0.138],
          [0.032, -0.034], [-0.025, -0.036], [-0.052, -0.052], [-0.125, -0.046],
        ],
        0.046,
        D,
        [0, 0, 0],
        turn,
        0.006,
      );
      // Machined upper ceramic-composite armor shroud, ventilated M-LOK handguard & cheek-riser stock.
      k.box(0.055, 0.052, 0.21, B, [0, 0.022, -0.165], undefined, 0.008)
        .box(0.058, 0.024, 0.13, B, [0, 0.031, 0.045], undefined, 0.006)
        .box(0.052, 0.062, 0.095, B, [0, -0.024, 0.25], undefined, 0.012)
        .box(0.046, 0.082, 0.018, 0x131517, [0, -0.024, 0.315], undefined, 0.004)
        .box(0.038, 0.012, 0.09, G, [0, 0.026, 0.235], undefined, 0.004);
      // Trigger guard, curved trigger, magwell collar, fire selector & brass deflector.
      k.box(0.016, 0.005, 0.048, D, [0, -0.062, 0.01], undefined, 0.001)
        .box(0.016, 0.03, 0.006, D, [0, -0.048, -0.012], [0.25, 0, 0], 0.001)
        .box(0.006, 0.024, 0.006, S, [0, -0.044, 0.018], [-0.32, 0, 0], 0.001)
        .box(0.048, 0.024, 0.072, G, [0, -0.044, -0.044], undefined, 0.005)
        .box(0.014, 0.014, 0.016, G, [0.029, 0.026, 0.065], [0, 0.4, 0], 0.002);
      // Fluted heavy steel barrel, gas block, and multi-baffle ported compensator muzzle brake.
      k.cyl(0.011, 0.0115, 0.22, S, [0, 0.014, -0.39], [Math.PI / 2, 0, 0], 14)
        .cyl(0.005, 0.005, 0.16, G, [0, 0.036, -0.33], [Math.PI / 2, 0, 0], 8)
        .box(0.024, 0.038, 0.026, G, [0, 0.022, -0.34], undefined, 0.004)
        .box(0.026, 0.028, 0.088, D, [0, 0.014, -0.49], undefined, 0.005)
        .cyl(0.0085, 0.0085, 0.014, 0x050506, [0, 0.014, -0.535], [Math.PI / 2, 0, 0], 12);
      for (let i = 0; i < 3; i++) k.box(0.03, 0.014, 0.009, 0x0b0c0e, [0, 0.014, -0.465 - i * 0.02], undefined, 0.001);
      // Ventilated cooling slots along handguard + full-length Picatinny rail.
      for (let i = 0; i < 6; i++) {
        k.box(0.062, 0.006, 0.014, D, [0, 0.028, -0.245 + i * 0.03], undefined, 0.002)
          .box(0.06, 0.005, 0.012, 0x101214, [0, 0.004, -0.245 + i * 0.03], undefined, 0.001);
      }
      k.box(0.024, 0.012, 0.34, G, [0, 0.061, -0.11], undefined, 0.003);
      for (let i = 0; i < 14; i++) k.box(0.028, 0.006, 0.01, D, [0, 0.069, -0.265 + i * 0.024], undefined, 0.001);
      // Side tactical laser / rangefinder module + side Picatinny rail.
      k.box(0.022, 0.024, 0.088, D, [-0.038, 0.022, -0.22], undefined, 0.004)
        .cyl(0.007, 0.007, 0.016, S, [-0.04, 0.022, -0.268], [Math.PI / 2, 0, 0], 10);
      // Machined holographic optic hood (beveled EOTech-class sci-fi housing) centered on sight [0, 0.116].
      k.box(0.04, 0.024, 0.078, D, [0, 0.082, 0.0], undefined, 0.005)
        .box(0.046, 0.007, 0.064, G, [0, 0.142, 0.0], undefined, 0.002)
        .box(0.007, 0.056, 0.064, D, [0.022, 0.114, 0.0], undefined, 0.002)
        .box(0.007, 0.056, 0.064, D, [-0.022, 0.114, 0.0], undefined, 0.002)
        .box(0.048, 0.012, 0.014, S, [0, 0.082, 0.032], undefined, 0.002)
        // Rear diegetic readout bezel mounted right beneath the optic hood.
        .box(0.038, 0.021, 0.01, D, [0, 0.078, 0.042], [-0.22, 0, 0], 0.002);
      // Fastener pins & teal side trim plates.
      for (const s of [-1, 1]) {
        k.cyl(0.0045, 0.0045, 0.008, S, [s * 0.027, -0.005, 0.08], [0, 0, Math.PI / 2], 6)
          .cyl(0.0045, 0.0045, 0.008, S, [s * 0.027, 0.0, -0.05], [0, 0, Math.PI / 2], 6)
          .box(0.005, 0.014, 0.075, T, [s * 0.029, 0.03, -0.08], undefined, 0.001)
          .box(0.005, 0.01, 0.09, G, [s * 0.028, -0.012, -0.17], undefined, 0.001);
      }
    });
    // Detailed curved magazine with structural ribs, bumper plate, and witness window.
    add(
      w.gun,
      "mag",
      (k) => {
        k.box(0.031, 0.125, 0.058, S, [0, -0.1, -0.038], [0.12, 0, 0], 0.006)
          .box(0.036, 0.016, 0.064, D, [0, -0.164, -0.03], [0.12, 0, 0], 0.004);
        for (let i = 0; i < 3; i++) k.box(0.034, 0.006, 0.056, D, [0, -0.075 - i * 0.026, -0.041 + i * 0.003], [0.12, 0, 0], 0.001);
      },
      mag,
    );
    // Reciprocating bolt carrier & side charging handle.
    add(
      w.gun,
      "slide",
      (k) =>
        k.box(0.014, 0.018, 0.062, S, [0.028, 0.034, 0.042], undefined, 0.003)
          .cyl(0.005, 0.005, 0.024, D, [0.042, 0.036, 0.048], [0, 0, Math.PI / 2], 8),
      slide,
    );
    // AR-coated holographic optic glass pane.
    add(w.holoLens, "lens", (k) => k.box(0.037, 0.046, 0.002, 0xffffff, [0, 0.116, -0.004], undefined, 0.0005));
    // Glowing side energy conduits + floating holographic reticle (center dot + 4 corner ticks at y = 0.116).
    add(w.glow.human, "lit", (k) => {
      for (const s of [-1, 1]) {
        k.box(0.0025, 0.004, 0.14, 0xffffff, [s * 0.0295, 0.014, -0.16])
          .box(0.002, 0.003, 0.04, 0xffffff, [s * 0.029, 0.03, 0.04]);
      }
      // Floating holo reticle inside optic window.
      k.box(0.0022, 0.0022, 0.001, 0xffffff, [0, 0.116, -0.003])
        .box(0.007, 0.0012, 0.001, 0xffffff, [-0.0085, 0.116, -0.003])
        .box(0.007, 0.0012, 0.001, 0xffffff, [0.0085, 0.116, -0.003])
        .box(0.0012, 0.007, 0.001, 0xffffff, [0, 0.1245, -0.003])
        .box(0.0012, 0.007, 0.001, 0xffffff, [0, 0.1075, -0.003]);
    });
    // Live diegetic ammo readout right below the optic hood, facing the player.
    display([0, 0.079, 0.049], [-0.22, 0, 0], 0.033, 0.017, "#5df2e0");
  },
};
