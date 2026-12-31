import { PAL } from "../../palette.ts";
import type { WeaponModel } from "./model.ts";

const D = PAL.graphite;
const S = 0xcfd7de;
const G = 0x5d6770;
const B = PAL.bone;
const T = PAL.humanDeep;
const C = 0x262b30;

/** Local Y of the holographic reticle and the ADS eye joint — keep these equal. */
export const RIFLE_ADS_Y = 0.132;

export const rifle: WeaponModel = {
  muzzle: [0, 0.014, -0.539],
  // Must match the holographic reticle local Y so ADS lifts the optic onto the camera firing axis.
  sight: [0, RIFLE_ADS_Y, 0.02],
  support: [0, -0.035, -0.2],
  grip: 0.058,
  build(w, { add, display, mag, slide, turn }) {
    // 1. Machined dark gunmetal upper/lower receiver, rails, optic housing & laser module.
    add(w.gun, "body", (k) => {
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
      // Trigger guard, magwell flare, brass deflector, dust cover & forward assist.
      k.box(0.016, 0.005, 0.048, D, [0, -0.062, 0.01], undefined, 0.001)
        .box(0.016, 0.03, 0.006, D, [0, -0.048, -0.012], [0.25, 0, 0], 0.001)
        .box(0.049, 0.026, 0.074, G, [0, -0.044, -0.044], undefined, 0.005)
        .box(0.014, 0.016, 0.018, G, [0.029, 0.026, 0.065], [0, 0.4, 0], 0.002)
        .cyl(0.006, 0.007, 0.022, G, [0.029, 0.014, 0.092], [0.2, 0.55, 0], 10);
      // Full-length machined Picatinny rail + 15 cross-slot lugs.
      k.box(0.025, 0.012, 0.35, G, [0, 0.061, -0.105], undefined, 0.003);
      for (let i = 0; i < 15; i++) {
        k.box(0.029, 0.006, 0.01, D, [0, 0.069, -0.268 + i * 0.0235], undefined, 0.0012);
      }
      // Side M-LOK rail mount & tactical PEQ laser/rangefinder box.
      k.box(0.023, 0.025, 0.092, D, [-0.038, 0.022, -0.22], undefined, 0.004)
        .box(0.01, 0.012, 0.038, G, [-0.048, 0.028, -0.195], undefined, 0.002)
        // Ported muzzle brake outer shroud & recessed bore cavity.
        .box(0.027, 0.029, 0.09, D, [0, 0.014, -0.49], undefined, 0.005)
        .cyl(0.0085, 0.0085, 0.014, 0x050506, [0, 0.014, -0.536], [Math.PI / 2, 0, 0], 14);
      for (let i = 0; i < 3; i++) {
        k.box(0.031, 0.013, 0.009, 0x090b0d, [0, 0.014, -0.464 - i * 0.02], undefined, 0.001);
      }
      // Sleek low-profile beveled EOTech-class armored holographic optic frame.
      k.box(0.038, 0.018, 0.078, D, [0, 0.078, 0.0], undefined, 0.0045)
        .box(0.042, 0.0055, 0.064, G, [0, 0.132, 0.0], undefined, 0.002)
        .box(0.0055, 0.052, 0.062, D, [0.0205, 0.106, 0.0], undefined, 0.002)
        .box(0.0055, 0.052, 0.062, D, [-0.0205, 0.106, 0.0], undefined, 0.002)
        .box(0.04, 0.005, 0.009, G, [0, 0.127, 0.029], undefined, 0.0018)
        // Windage & brightness buttons on optic side.
        .cyl(0.004, 0.004, 0.007, G, [0.024, 0.09, 0.004], [0, 0, Math.PI / 2], 10)
        .cyl(0.004, 0.004, 0.007, G, [-0.024, 0.09, 0.004], [0, 0, Math.PI / 2], 10)
        // Rear diegetic readout bezel + hood lip.
        .box(0.038, 0.021, 0.01, D, [0, 0.076, 0.041], [-0.22, 0, 0], 0.0025);
      // Ventilated handguard cooling ports.
      for (let i = 0; i < 6; i++) {
        k.box(0.063, 0.006, 0.014, D, [0, 0.028, -0.245 + i * 0.03], undefined, 0.002)
          .box(0.061, 0.005, 0.012, 0x0e1013, [0, 0.004, -0.245 + i * 0.03], undefined, 0.001);
      }
    });

    // 2. Gleaming brushed chrome/stainless fluted barrel, gas block, pins, fasteners, trigger & optic clamps.
    add(w.chrome, "steel", (k) => {
      k.cyl(0.0112, 0.0118, 0.23, S, [0, 0.014, -0.39], [Math.PI / 2, 0, 0], 18)
        .cyl(0.0052, 0.0052, 0.17, S, [0, 0.036, -0.33], [Math.PI / 2, 0, 0], 12)
        .box(0.024, 0.038, 0.028, 0xaab4bc, [0, 0.022, -0.34], undefined, 0.004)
        // Barrel cooling flutes & chrome compensator baffle edges.
        .torus(0.0125, 0.0022, S, [0, 0.014, -0.31], undefined, 16)
        .torus(0.0125, 0.0022, S, [0, 0.014, -0.435], undefined, 16)
        // Curved stainless trigger, optic cross-bolt & laser emitter collar.
        .box(0.006, 0.024, 0.006, S, [0, -0.044, 0.018], [-0.32, 0, 0], 0.0015)
        .box(0.049, 0.012, 0.014, S, [0, 0.082, 0.032], undefined, 0.0025)
        .cyl(0.0075, 0.0075, 0.018, S, [-0.04, 0.022, -0.268], [Math.PI / 2, 0, 0], 14)
        // Front backup folding iron sight post.
        .box(0.012, 0.016, 0.014, S, [0, 0.078, -0.295], undefined, 0.002);
      // Receiver takedown pins, hex bolts & upper rail bevel rails.
      for (const s of [-1, 1]) {
        k.cyl(0.0048, 0.0048, 0.01, S, [s * 0.027, -0.005, 0.08], [0, 0, Math.PI / 2], 10)
          .cyl(0.0048, 0.0048, 0.01, S, [s * 0.027, 0.0, -0.05], [0, 0, Math.PI / 2], 10)
          .cyl(0.0038, 0.0038, 0.01, S, [s * 0.028, 0.032, -0.14], [0, 0, Math.PI / 2], 10)
          .box(0.004, 0.005, 0.2, S, [s * 0.0285, 0.044, -0.165], undefined, 0.001)
          .box(0.004, 0.007, 0.095, 0x9aa5ae, [s * 0.0285, -0.012, -0.17], undefined, 0.001);
      }
    });

    // 3. Clearcoat satin ceramic-composite armor shroud, teal trim accents & cheek piece.
    add(w.paint, "shroud", (k) => {
      k.box(0.056, 0.052, 0.212, B, [0, 0.022, -0.165], undefined, 0.009)
        .box(0.059, 0.024, 0.132, B, [0, 0.031, 0.045], undefined, 0.007)
        .box(0.053, 0.062, 0.095, B, [0, -0.024, 0.25], undefined, 0.012);
      for (const s of [-1, 1]) {
        k.box(0.0055, 0.015, 0.078, T, [s * 0.0295, 0.03, -0.08], undefined, 0.0015);
      }
    });

    // 4. 2x2 twill carbon-fiber ergonomic cheek riser, angled foregrip & pistol grip inlays.
    add(w.carbon, "carbon", (k) => {
      k.box(0.04, 0.013, 0.095, C, [0, 0.027, 0.235], undefined, 0.004)
        .box(0.048, 0.076, 0.04, C, [0, -0.086, 0.056], [-0.24, 0, 0], 0.008)
        .box(0.032, 0.026, 0.092, C, [0, -0.022, -0.2], [0.16, 0, 0], 0.006);
    });

    // 5. Stippled vulcanized rubber recoil buttpad.
    add(w.rubber, "rubber", (k) => {
      k.box(0.047, 0.084, 0.02, 0x16181a, [0, -0.024, 0.316], undefined, 0.005);
    });

    // 6. Detailed magazine (carbon body + gunmetal ribs + chrome witness bullets).
    add(
      w.carbon,
      "mag",
      (k) => {
        k.box(0.031, 0.125, 0.058, C, [0, -0.1, -0.038], [0.12, 0, 0], 0.006);
      },
      mag,
    );
    add(
      w.gun,
      "mag-trim",
      (k) => {
        k.box(0.037, 0.017, 0.065, D, [0, -0.164, -0.03], [0.12, 0, 0], 0.004);
        for (let i = 0; i < 3; i++) {
          k.box(0.035, 0.006, 0.057, G, [0, -0.075 - i * 0.026, -0.041 + i * 0.003], [0.12, 0, 0], 0.001);
        }
      },
      mag,
    );

    // 7. Reciprocating chrome bolt carrier & knurled charging handle.
    add(
      w.chrome,
      "slide",
      (k) =>
        k.box(0.015, 0.019, 0.064, S, [0.028, 0.034, 0.042], undefined, 0.003)
          .cyl(0.0052, 0.0052, 0.026, D, [0.043, 0.036, 0.048], [0, 0, Math.PI / 2], 12)
          .cyl(0.007, 0.007, 0.01, S, [0.054, 0.036, 0.048], [0, 0, Math.PI / 2], 12),
      slide,
    );

    // 8. AR-coated physical reflex glass lens + curved rangefinder lens + protective display glass.
    add(w.holoLens, "lens", (k) => {
      k.box(0.036, 0.035, 0.0024, 0xffffff, [0, RIFLE_ADS_Y, -0.004], undefined, 0.0005)
        .ball(0.0068, 0xffffff, [-0.04, 0.022, -0.275], [1, 1, 0.35], 14)
        .box(0.035, 0.018, 0.0015, 0xffffff, [0, 0.079, 0.05], [-0.22, 0, 0]);
    });

    // 9. Glowing side conduits + crisp floating holographic reticle.
    add(w.glow.human, "lit", (k) => {
      for (const s of [-1, 1]) {
        k.box(0.0026, 0.0042, 0.14, 0xffffff, [s * 0.03, 0.014, -0.16])
          .box(0.0022, 0.003, 0.04, 0xffffff, [s * 0.0295, 0.03, 0.04]);
      }
      k.box(0.0022, 0.0022, 0.001, 0xffffff, [0, RIFLE_ADS_Y, -0.003])
        .box(0.0065, 0.0012, 0.001, 0xffffff, [-0.008, RIFLE_ADS_Y, -0.003])
        .box(0.0065, 0.0012, 0.001, 0xffffff, [0.008, RIFLE_ADS_Y, -0.003])
        .box(0.0012, 0.0065, 0.001, 0xffffff, [0, RIFLE_ADS_Y + 0.008, -0.003])
        .box(0.0012, 0.0065, 0.001, 0xffffff, [0, RIFLE_ADS_Y - 0.008, -0.003]);
    });

    display([0, 0.079, 0.049], [-0.22, 0, 0], 0.033, 0.017, "#5df2e0");
  },
};
